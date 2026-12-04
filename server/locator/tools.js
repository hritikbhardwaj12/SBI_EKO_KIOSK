// ToolRegistry for the CSP Locator Agent.
// Every tool validates its input, runs deterministic code, and returns facts only.
// Tools that mutate search state are marked STATEFUL and are never served from the per-turn cache.

const {
  cspStatus, openAtMinute, isOpenOnWeekday, istParts,
  clockToMinutes, fmtClock, parseWeekday, formatOperatingHours, LABEL
} = require('./status');
const { haversineKm, round2, sortRank, sortByDistance } = require('./distance');
const { resolveAreaQuery, round5 } = require('./location');
const { RADII, MAX_RADIUS, searchNearby, filterByStatus, filterByRadius } = require('./search');

const STATEFUL = new Set([
  'search_csp_by_area',
  'search_csp_by_location',
  'filter_csp_by_distance',
  'filter_csp_by_operating_status',
  'sort_csp_results',
  'expand_search_radius'
]);

const ok = value => ({ ok: true, value });
const bad = error => ({ ok: false, error });
const isStr = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.length <= max;

const TOOLS = {};
function tool(name, description, schema, validate, run) {
  TOOLS[name] = { name, description, input_schema: schema, validate, run };
}

function findCsp(ctx, cspId) {
  return ctx.deps.csps().find(c => c.id === cspId || c.cspCode === cspId) || null;
}

const noInput = { type: 'object', properties: {}, additionalProperties: false };
const cspIdSchema = {
  type: 'object',
  properties: { cspId: { type: 'string', description: 'CSP id, e.g. GGN-CSP-01' } },
  required: ['cspId'],
  additionalProperties: false
};
const cspIdValidate = input => isStr(input.cspId, 1, 40)
  ? ok({ cspId: input.cspId.trim() })
  : bad('cspId is required (1-40 characters)');

// 1. get_current_datetime
tool(
  'get_current_datetime',
  'Current date, weekday and time in India (IST). Call this before judging whether a CSP is open.',
  noInput,
  () => ok({}),
  (_, ctx) => {
    const p = istParts(ctx.nowMs);
    ctx.now = p;
    return { date: p.date, weekday: p.weekday, time: fmtClock(p.minutes), minutes: p.minutes, timezone: p.timezone };
  }
);

// 2. get_user_location
tool(
  'get_user_location',
  'Whether the customer location is known, and how it was obtained (GPS or an area name).',
  noInput,
  () => ok({}),
  (_, ctx) => {
    ctx.locationChecked = true;
    return ctx.location
      ? { available: true, approximate: !!ctx.location.approx, source: ctx.location.source }
      : { available: false, reason: 'No location yet. Ask for a PIN code, locality or landmark, or for location access.' };
  }
);

// 3. search_csp_by_area
tool(
  'search_csp_by_area',
  'Find an area by PIN code, locality, sector, city or landmark when GPS is not available. Sets the search origin to the centre of matching CSPs; the result is approximate.',
  {
    type: 'object',
    properties: { query: { type: 'string', description: 'PIN code, locality, sector, city or landmark', minLength: 2, maxLength: 60 } },
    required: ['query'],
    additionalProperties: false
  },
  input => isStr(input.query, 2, 60) ? ok({ query: input.query.trim() }) : bad('query must be 2-60 characters'),
  (input, ctx) => {
    const csps = ctx.deps.csps();
    const res = resolveAreaQuery(csps, input.query);
    if (!res.found) return { found: 0, message: `No CSP matched "${input.query}".` };
    ctx.location = { lat: res.origin.lat, lng: res.origin.lng, approx: true, source: `area "${input.query}"` };
    return { found: res.found, origin: { lat: round5(res.origin.lat), lng: round5(res.origin.lng) }, approximate: true };
  }
);

// 4. search_csp_by_location
tool(
  'search_csp_by_location',
  'Find CSPs within a radius of the customer location (2, 5 or 10 km). Needs a location first.',
  {
    type: 'object',
    properties: { radiusKm: { type: 'number', enum: RADII } },
    required: ['radiusKm'],
    additionalProperties: false
  },
  input => RADII.includes(input.radiusKm) ? ok({ radiusKm: input.radiusKm }) : bad('radiusKm must be 2, 5 or 10'),
  (input, ctx) => {
    if (!ctx.location) return { error: 'no_location', message: 'A location is needed first.' };
    const csps = ctx.deps.csps();
    const pool = searchNearby(csps, ctx.location, input.radiusKm, ctx.exclude, ctx.nowMs);
    ctx.pool = pool;
    ctx.candidates = pool.slice();
    ctx.radiusKm = input.radiusKm;
    ctx.searched = true;
    ctx.filtered = false;
    ctx.sorted = false;
    return { count: pool.length, radiusKm: input.radiusKm, rejectedSkipped: ctx.exclude.size };
  }
);

// 5. calculate_distance
tool(
  'calculate_distance',
  'Straight-line distance in km from the customer location to one CSP.',
  cspIdSchema,
  cspIdValidate,
  (input, ctx) => {
    const csp = findCsp(ctx, input.cspId);
    if (!csp) return { error: 'unknown_csp' };
    if (!ctx.location) return { error: 'no_location' };
    return { cspId: csp.id, distanceKm: round2(haversineKm(ctx.location, csp)) };
  }
);

// 6. get_csp_operating_hours
tool(
  'get_csp_operating_hours',
  'Operating hours, working days and holiday schedule of one CSP.',
  cspIdSchema,
  cspIdValidate,
  (input, ctx) => {
    const csp = findCsp(ctx, input.cspId);
    if (!csp) return { error: 'unknown_csp' };
    const formatted = formatOperatingHours(csp.operatingHours);
    return {
      cspId: csp.id,
      operatingHours: formatted,
      rawOperatingHours: csp.operatingHours || null,
      operatingDays: csp.operatingDays || null,
      sundayOpen: !!csp.sundayOpen,
      holidays: csp.holidays || [],
      timezone: csp.timezone || 'Asia/Kolkata',
      note: formatted ? null : 'Operating hours are missing, so the status is unknown.'
    };
  }
);

// 7. check_csp_open_status
tool(
  'check_csp_open_status',
  'Whether one CSP is open now, on a specific weekday (e.g. Sunday), or at a given time, decided by schedule, holidays and operator status.',
  {
    type: 'object',
    properties: {
      cspId: { type: 'string' },
      atTime: { type: 'string', description: 'Optional clock time such as "6 PM" or "18:00"' },
      day: { type: 'string', description: 'Optional weekday name such as "Sunday"' }
    },
    required: ['cspId'],
    additionalProperties: false
  },
  input => {
    const base = cspIdValidate(input);
    if (!base.ok) return base;
    let atMinutes;
    if (input.atTime !== undefined) {
      atMinutes = clockToMinutes(input.atTime);
      if (atMinutes == null) return bad('atTime must be a clock time such as "6 PM"');
    }
    let weekdayIndex;
    if (input.day !== undefined) {
      weekdayIndex = parseWeekday(input.day);
      if (weekdayIndex == null) return bad('day must be a weekday name such as "Sunday"');
    }
    return ok({ cspId: base.value.cspId, atMinutes, weekdayIndex, day: input.day });
  },
  (input, ctx) => {
    const csp = findCsp(ctx, input.cspId);
    if (!csp) return { error: 'unknown_csp' };
    if (input.atMinutes != null) {
      const v = openAtMinute(csp, ctx.nowMs, input.atMinutes, input.weekdayIndex ?? null);
      return { cspId: csp.id, openAt: fmtClock(input.atMinutes), day: input.day || 'today', answer: v };
    }
    if (input.weekdayIndex != null) {
      const v = isOpenOnWeekday(csp, ctx.nowMs, input.weekdayIndex);
      return { cspId: csp.id, day: input.day, openOnDay: v };
    }
    const s = cspStatus(csp, ctx.nowMs);
    return { cspId: csp.id, code: s.code, label: s.label, detail: s.detail, stale: !!s.stale, freshnessNote: s.freshnessNote || null };
  }
);

// 8. filter_csp_by_distance
tool(
  'filter_csp_by_distance',
  'Keep only the CSPs within a smaller radius than the current search (2, 5 or 10 km).',
  {
    type: 'object',
    properties: { radiusKm: { type: 'number', enum: RADII } },
    required: ['radiusKm'],
    additionalProperties: false
  },
  input => RADII.includes(input.radiusKm) ? ok({ radiusKm: input.radiusKm }) : bad('radiusKm must be 2, 5 or 10'),
  (input, ctx) => {
    ctx.candidates = filterByRadius(ctx.pool, input.radiusKm);
    return { count: ctx.candidates.length, radiusKm: input.radiusKm };
  }
);

// 9. filter_csp_by_operating_status
tool(
  'filter_csp_by_operating_status',
  'Keep CSPs open now (open_now), open at a given time (open_at with atTime, optional day), open on a given weekday (open_on_day with day), or any (any). Unknown status is never treated as open.',
  {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['open_now', 'open_at', 'open_on_day', 'any'] },
      atTime: { type: 'string' },
      day: { type: 'string' }
    },
    required: ['mode'],
    additionalProperties: false
  },
  input => {
    if (!['open_now', 'open_at', 'open_on_day', 'any'].includes(input.mode)) {
      return bad('mode must be open_now, open_at, open_on_day or any');
    }
    let weekdayIndex = null;
    if (input.day !== undefined) {
      weekdayIndex = parseWeekday(input.day);
      if (weekdayIndex == null) return bad('day must be a weekday name such as "Sunday"');
    }
    if (input.mode === 'open_at') {
      const m = clockToMinutes(input.atTime);
      if (m == null) return bad('open_at needs atTime, a clock time such as "6 PM"');
      return ok({ mode: 'open_at', atTime: input.atTime, atMinutes: m, weekdayIndex, day: input.day || null });
    }
    if (input.mode === 'open_on_day') {
      if (weekdayIndex == null) return bad('open_on_day needs day, e.g. "Sunday"');
      return ok({ mode: 'open_on_day', weekdayIndex, day: input.day });
    }
    return ok({ mode: input.mode, weekdayIndex, day: input.day || null });
  },
  (input, ctx) => {
    ctx.candidates = filterByStatus(ctx.pool, input, ctx.nowMs);
    ctx.filtered = true;
    ctx.sorted = false;
    return { count: ctx.candidates.length, mode: input.mode, day: input.day || null };
  }
);

// 10. sort_csp_results
tool(
  'sort_csp_results',
  'Order the current results. "recommended" puts open CSPs first, then nearest. "distance" is nearest first.',
  {
    type: 'object',
    properties: { by: { type: 'string', enum: ['recommended', 'distance'] } },
    required: ['by'],
    additionalProperties: false
  },
  input => ['recommended', 'distance'].includes(input.by) ? ok({ by: input.by }) : bad('by must be recommended or distance'),
  (input, ctx) => {
    ctx.candidates = input.by === 'distance' ? sortByDistance(ctx.candidates) : sortRank(ctx.candidates);
    ctx.sorted = true;
    return { count: ctx.candidates.length, by: input.by };
  }
);

// 11. expand_search_radius
tool(
  'expand_search_radius',
  'Widen the search to a bigger radius (5 or 10 km) because nothing suitable was found. Must be larger than the current radius.',
  {
    type: 'object',
    properties: { toKm: { type: 'number', enum: RADII } },
    required: ['toKm'],
    additionalProperties: false
  },
  input => RADII.includes(input.toKm) ? ok({ toKm: input.toKm }) : bad('toKm must be 2, 5 or 10'),
  (input, ctx) => {
    if (input.toKm <= ctx.radiusKm) return { error: 'not_larger', message: `Current radius is already ${ctx.radiusKm} km.` };
    if (input.toKm > MAX_RADIUS) return { error: 'too_large' };
    const from = ctx.radiusKm;
    ctx.expansions.push({ from, to: input.toKm });
    ctx.radiusKm = input.toKm;
    ctx.searched = false;
    ctx.filtered = false;
    ctx.sorted = false;
    return { from, to: input.toKm };
  }
);

// 12. get_csp_details
tool(
  'get_csp_details',
  'Full information about one CSP: address, landmark, phone, hours, services, freshness and current status.',
  cspIdSchema,
  cspIdValidate,
  (input, ctx) => {
    const csp = findCsp(ctx, input.cspId);
    if (!csp) return { error: 'unknown_csp' };
    const s = cspStatus(csp, ctx.nowMs);
    const details = {
      id: csp.id,
      cspCode: csp.cspCode || csp.id,
      name: csp.name,
      address: csp.address,
      locality: csp.locality || null,
      city: csp.city || null,
      pincode: csp.pincode || null,
      landmark: csp.landmark || null,
      phone: csp.phone || null,
      operatingHours: formatOperatingHours(csp.operatingHours),
      operatingDays: csp.operatingDays || null,
      services: csp.services || [],
      status: { code: s.code, label: s.label, detail: s.detail, stale: !!s.stale, freshnessNote: s.freshnessNote || null },
      lastVerifiedAt: csp.lastVerifiedAt || csp.lastUpdated || null,
      mock: !!csp.mock
    };
    ctx.enrichedDetails.set(csp.id, details);
    return details;
  }
);

// 13. get_customer_feedback
tool(
  'get_customer_feedback',
  'Customer ratings and recent comments for one CSP. Feedback never changes the official status.',
  cspIdSchema,
  cspIdValidate,
  (input, ctx) => {
    const fb = ctx.deps.feedbackSummary(input.cspId);
    ctx.enrichedFeedback.set(input.cspId, fb);
    return fb;
  }
);

const TOOL_NAMES = Object.keys(TOOLS);

function definitions() {
  return TOOL_NAMES.map(n => ({ name: n, description: TOOLS[n].description, input_schema: TOOLS[n].input_schema }));
}

// Runs one tool with validation, duplicate prevention and error capture
function execute(name, rawInput, ctx) {
  const t = TOOLS[name];
  if (!t) return { ok: false, error: `Unknown tool "${name}".` };
  const v = t.validate(rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? rawInput : {});
  if (!v.ok) return { ok: false, error: `Invalid input for ${name}: ${v.error}` };
  const key = name + ':' + JSON.stringify(v.value);
  if (!STATEFUL.has(name) && ctx.cache.has(key)) return { ok: true, data: ctx.cache.get(key), cached: true };
  let data;
  try {
    data = t.run(v.value, ctx);
  } catch (e) {
    return { ok: false, error: `${name} failed: ${e.message}` };
  }
  if (!STATEFUL.has(name)) ctx.cache.set(key, data);
  return { ok: true, data };
}

module.exports = {
  TOOLS,
  TOOL_NAMES,
  definitions,
  execute,
  sortRank,
  haversineKm,
  round2,
  RADII,
  MAX_RADIUS,
  LABEL
};
