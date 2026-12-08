// AgentOrchestrator: coordinates IntentParser, AgentMemoryService, AgentPlanner,
// ToolRegistry, deterministic evaluation, FallbackHandler, and grounded reply composition.

const { fmtClock, formatOperatingHours, openAtMinute, istParts } = require('./status');
const { sortRank, buildComparisonSummary, RADII } = require('./search');
const { cleanCoordinates } = require('./location');
const { getSession, getValidLocation, updateMemory } = require('./memory');
const { parseIntent } = require('./intent');
const { MAX_STEPS, runRules, runSecondary, runPrimary } = require('./planner');
const fallback = require('./fallback');

const isOpenish = c => c.status.code === 'OPEN' || c.status.code === 'CLOSING_SOON';

function cleanMessage(m) {
  if (typeof m !== 'string') return null;
  const t = m.replace(/[\u0000-\u001f]/g, ' ').trim();
  return t.length && t.length <= 300 ? t : null;
}

function cleanRadius(r) {
  const n = Number(r);
  return RADII.includes(n) ? n : 2;
}

function toPublic(c, ctx) {
  const raw = c._raw;
  const s = c.status;
  return {
    id: raw.id,
    cspCode: raw.cspCode || raw.id,
    name: raw.name,
    distanceKm: c.distanceKm,
    status: {
      code: s.code,
      label: s.label,
      detail: s.detail,
      stale: !!s.stale,
      freshnessNote: s.freshnessNote || null,
      closesAt: s.closesAt != null ? fmtClock(s.closesAt) : null,
      opensAt: s.opensAt != null ? fmtClock(s.opensAt) : null
    },
    operatingHours: formatOperatingHours(raw.operatingHours),
    operatingDays: raw.operatingDays || null,
    address: raw.address,
    locality: raw.locality || null,
    city: raw.city || null,
    pincode: raw.pincode || null,
    landmark: raw.landmark || null,
    phone: raw.phone || null,
    lastUpdated: raw.lastVerifiedAt || raw.lastUpdated || null,
    services: raw.services || [],
    mock: !!raw.mock,
    lat: raw.lat,
    lng: raw.lng,
    // Learned from confirmed reports: explains a lower rank. The official status is unchanged.
    reportCount: c.reportCount || 0,
    reportNote: c.reportPenalty ? 'Several customers reported this CSP as closed recently, and our team confirmed the reports. It is ranked lower. Its official status is unchanged.' : null,
    feedback: ctx.enrichedFeedback.get(raw.id) || ctx.deps.feedbackSummary(raw.id)
  };
}

function buildRecommendationReason(rec, list, ctx) {
  const I = ctx.intent;
  if (I.atMinutes != null) {
    const dayLabel = I.targetDayName || 'today';
    return `Recommended because it operates past ${fmtClock(I.atMinutes)} (${dayLabel}) and is the nearest matching option within ${ctx.radiusKm} km.`;
  }
  if (I.targetDay != null && !I.wantOpen) {
    return `Recommended because it operates on ${I.targetDayName}s and is the closest matching CSP within ${ctx.radiusKm} km.`;
  }
  if (isOpenish(rec)) {
    const skippedCloserClosed = ctx.pool.some(
      p => p.id !== rec.id && p.distanceKm < rec.distanceKm && !isOpenish(p)
    );
    if (skippedCloserClosed) {
      return `Recommended because closer CSP(s) are currently closed or unavailable, and this is the nearest open CSP within ${ctx.radiusKm} km.`;
    }
    return `Recommended because it is open and the closest open CSP within ${ctx.radiusKm} km.`;
  }
  return `No open CSP was found within ${ctx.radiusKm} km, so this is the nearest option. Please check its status before traveling.`;
}

function checkDateAmbiguity(ctx, list) {
  if (!ctx.intent.dateAmbiguous || ctx.intent.atMinutes == null || !ctx.pool.length) {
    return null;
  }
  const p = istParts(ctx.nowMs);
  const tomorrowIdx = (p.weekdayIndex + 1) % 7;
  const todayMatches = ctx.pool.filter(c => openAtMinute(c._raw, ctx.nowMs, ctx.intent.atMinutes, p.weekdayIndex) === 'YES');
  const tomorrowMatches = ctx.pool.filter(c => openAtMinute(c._raw, ctx.nowMs, ctx.intent.atMinutes, tomorrowIdx) === 'YES');
  if (todayMatches.length !== tomorrowMatches.length) {
    return fallback.handleAmbiguousTimeClarification(ctx.intent, p);
  }
  return null;
}

function compose(ctx, modelText, stopReason) {
  if (ctx.dbError) {
    return Object.assign(fallback.handleDatabaseError(ctx), {
      recommendationReason: null,
      comparison: [],
      clarification: null
    });
  }
  if (!ctx.location) {
    return Object.assign(fallback.handleNoLocation(ctx.intent), {
      recommendationReason: null,
      comparison: [],
      clarification: null
    });
  }

  const filteredOut = ctx.candidates.length === 0 && ctx.pool.length > 0;
  const list = sortRank(filteredOut ? ctx.pool : ctx.candidates);
  const rec = list.find(isOpenish) || list[0] || null;

  if (!rec) {
    return Object.assign(fallback.handleNoResults(ctx), {
      recommendationReason: null,
      comparison: [],
      clarification: null
    });
  }

  const reason = buildRecommendationReason(rec, list, ctx);
  const clarification = checkDateAmbiguity(ctx, list);
  const comparison = ctx.intent.compare ? buildComparisonSummary(list, 3) : [];

  const lines = [];
  lines.push(`Best option: ${rec._raw.name} (${rec._raw.id}), ${rec.distanceKm} km away. Status: ${rec.status.label}. ${rec.status.detail}`);
  lines.push(reason);

  if (rec.status.stale && rec.status.freshnessNote) {
    lines.push(rec.status.freshnessNote);
  }
  if (ctx.exclude.size) {
    lines.push('I skipped the CSP(s) you marked as closed or rejected.');
  }
  if (ctx.expansions.length) {
    lines.push(`I widened the search from ${ctx.expansions[0].from} km to ${ctx.expansions[ctx.expansions.length - 1].to} km because nothing suitable was nearby.`);
  }
  if (ctx.location.approx) {
    lines.push(`Searched around ${ctx.location.source}. This is approximate because GPS was not used.`);
  }
  if (ctx.intent.atMinutes != null) {
    const dayStr = ctx.intent.targetDayName || 'today';
    lines.push(`Showing CSPs open at ${fmtClock(ctx.intent.atMinutes)} (${dayStr}).`);
  } else if (ctx.intent.targetDayName && !ctx.intent.wantOpen) {
    lines.push(`Showing CSPs operating on ${ctx.intent.targetDayName}.`);
  }
  if (clarification && clarification.clarificationPrompt) {
    lines.push(clarification.clarificationPrompt);
  }

  if (comparison.length > 1) {
    lines.push(
      'Comparison of top options: ' +
      comparison.map(c => `#${c.rank} ${c.name} (${c.distanceKm} km, ${c.status}, ${c.operatingHours})`).join('; ') + '.'
    );
  } else {
    const others = list.filter(x => x !== rec).slice(0, 3);
    if (others.length) {
      lines.push('Other options: ' + others.map(o => `${o._raw.name} (${o.distanceKm} km, ${o.status.label.toLowerCase()})`).join('; ') + '.');
    }
  }

  if (stopReason === 'max_steps' && !modelText) {
    lines.push('Note: Search reached the step limit and returned the best matches found so far.');
  }

  // Only trust modelText if the AI actually ran tools (so it didn't hallucinate without facts)
  const useModelText = modelText && ctx.activity.length > 0 && !clarification;
  const text = useModelText ? modelText : lines.join(' ');

  return {
    needLocation: false,
    recommended: rec._raw.id,
    recommendationReason: reason,
    comparison,
    clarification,
    results: list.slice(0, 5).map(x => toPublic(x, ctx)),
    text
  };
}

function selectProvider(forceRules) {
  if (forceRules) return null;
  const pref = String(process.env.AI_PROVIDER || 'auto').toLowerCase();
  if (pref === 'rules') return null;
  if (pref === 'primary' && process.env.PRIMARY_AI_KEY) return 'primary';
  if (pref === 'secondary' && process.env.SECONDARY_AI_KEY) return 'secondary';
  if (process.env.PRIMARY_AI_KEY) return 'primary';
  if (process.env.SECONDARY_AI_KEY) return 'secondary';
  return null;
}

async function handleMessage({ sessionId, message, location, radiusKm, deps, nowMs, forceRules, fetchFn, maxSteps }) {
  const text = cleanMessage(message);
  if (!text) return { error: 'Please type a message of up to 300 characters.' };

  const clockNow = nowMs || Date.now();
  const mem = getSession(sessionId, clockNow);
  const intent = parseIntent(text, mem, clockNow);
  const gps = cleanCoordinates(location);

  const rejected = new Set(mem.rejectedIds || []);
  if (intent.alternative && mem.lastRecommended) {
    rejected.add(mem.lastRecommended);
  }

  const ctx = {
    nowMs: clockNow,
    now: null,
    location: null,
    locationChecked: false,
    areaTried: false,
    radiusKm: cleanRadius(radiusKm || mem.lastRadius),
    exclude: rejected,
    pool: [],
    candidates: [],
    searched: false,
    filtered: false,
    sorted: false,
    expansions: [],
    enrichedDetails: new Map(),
    enrichedFeedback: new Map(),
    dbError: false,
    intent,
    deps,
    cache: new Map(),
    activity: []
  };

  // Location precedence: explicit area in message -> fresh GPS in request -> recent memory location
  if (!intent.area) {
    if (gps) {
      ctx.location = { lat: gps.lat, lng: gps.lng, approx: false, source: 'your location' };
    } else {
      const rememberedLoc = getValidLocation(mem, clockNow);
      if (rememberedLoc) ctx.location = rememberedLoc;
    }
  }
  if (intent.radiusKm) ctx.radiusKm = intent.radiusKm;

  let stopReason;
  let modelText = null;
  let mode = 'rules';
  const stepCap = maxSteps || MAX_STEPS;
  const provider = selectProvider(forceRules);

  if (provider) {
    try {
      const opts = { fetchFn: fetchFn || fetch, maxSteps: stepCap };
      const r = provider === 'primary'
        ? await runPrimary(ctx, text, mem, opts)
        : await runSecondary(ctx, text, mem, opts);
      modelText = r.text;
      stopReason = r.stop;
      mode = provider === 'primary' ? 'ai-primary' : 'ai-secondary';

      // If AI hit max_steps or ended without running search when location was available, finish deterministically
      if ((stopReason === 'max_steps' || (!ctx.searched && ctx.location)) && !ctx.dbError) {
        const fallbackReason = runRules(ctx, stepCap);
        if (stopReason !== 'max_steps') stopReason = fallbackReason;
      }
    } catch (_e) {
      mode = 'rules (model unavailable)';
      stopReason = runRules(ctx, stepCap);
    }
  } else {
    stopReason = runRules(ctx, stepCap);
  }

  if (ctx.activity.some(a => a.status === 'error' && /database|unavailable/i.test(a.detail || ''))) {
    ctx.dbError = true;
  }

  const out = compose(ctx, modelText, stopReason);

  updateMemory(mem, {
    location: ctx.location,
    recommended: out.recommended,
    results: out.results,
    radiusKm: ctx.radiusKm,
    rejectedIds: [...ctx.exclude],
    preferences: {
      wantOpen: intent.wantOpen,
      atMinutes: intent.atMinutes,
      targetDay: intent.targetDay,
      targetDayName: intent.targetDayName,
      compare: intent.compare
    },
    pendingClarification: out.clarification
      ? { type: 'time_day', atMinutes: intent.atMinutes }
      : null
  }, clockNow);

  return {
    reply: out.text,
    needLocation: !!out.needLocation,
    needClarification: !!(out.clarification && out.clarification.needClarification),
    recommended: out.recommended,
    recommendationReason: out.recommendationReason || null,
    comparison: out.comparison || [],
    results: out.results,
    radiusKm: ctx.radiusKm,
    expanded: ctx.expansions.length > 0,
    expansions: ctx.expansions,
    activity: ctx.activity,
    location: ctx.location ? { approximate: !!ctx.location.approx, source: ctx.location.source } : null,
    mode,
    stopReason
  };
}

module.exports = {
  handleMessage,
  compose,
  toPublic,
  selectProvider
};
