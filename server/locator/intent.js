// IntentParser: extracts structured customer goals, constraints, and follow-ups
// from natural-language requests, reusing session preferences when appropriate.

const { clockToMinutes, DAY_NAMES, DAY_INDEX, istParts } = require('./status');
const { RADII } = require('./search');

const WEEKDAY_RE = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i;

function parseIntent(text, mem = {}, nowMs = Date.now()) {
  const t = String(text || '').toLowerCase();
  const prevPrefs = mem.preferences || {};

  const intent = {
    wantOpen: false,
    atMinutes: null,
    targetDay: null,
    targetDayName: null,
    alternative: false,
    compare: false,
    wantDetails: false,
    radiusKm: null,
    area: null,
    resetCriteria: false,
    dateAmbiguous: false
  };

  // 1. 6-digit PIN code
  const pin = t.match(/\b(\d{6})\b/);
  if (pin) intent.area = pin[1];

  // 2. Time constraints ("after 6 PM", "past 18:00", "at 7:30 PM", "till 8 PM")
  const timeMatch = t.match(/\b(?:after|past|beyond|till|until|around|at)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/);
  let explicitTime = false;
  if (timeMatch) {
    const m = clockToMinutes(timeMatch[1]);
    if (m != null) {
      intent.atMinutes = m;
      explicitTime = true;
    }
  }

  // 3. Specific day ("on Sunday", "tomorrow", "today")
  const p = istParts(nowMs);
  let explicitDay = false;
  if (/\btoday\b/.test(t)) {
    intent.targetDay = p.weekdayIndex;
    intent.targetDayName = p.weekday;
    explicitDay = true;
  } else if (/\btomorrow\b/.test(t)) {
    intent.targetDay = (p.weekdayIndex + 1) % 7;
    intent.targetDayName = DAY_NAMES[intent.targetDay];
    explicitDay = true;
  } else {
    const dayMatch = t.match(WEEKDAY_RE);
    if (dayMatch) {
      intent.targetDay = DAY_INDEX[dayMatch[1].toLowerCase()];
      intent.targetDayName = DAY_NAMES[intent.targetDay];
      explicitDay = true;
    }
  }

  // Handle follow-up clarification response like "today" or "tomorrow" when pending
  if (mem.pendingClarification && mem.pendingClarification.type === 'time_day' && explicitDay && !explicitTime) {
    intent.atMinutes = mem.pendingClarification.atMinutes;
    explicitTime = true;
  }

  // Detect if user asks e.g. "open after 6 PM" when current time is already past that time and no day was specified
  if (explicitTime && !explicitDay && p.minutes >= intent.atMinutes) {
    intent.dateAmbiguous = true;
  }

  // 4. Operational status constraint
  if (/\b(any status|show all|all csps|even if closed|including closed)\b/.test(t)) {
    intent.resetCriteria = true;
  } else if (!explicitTime && /\bopen\b|operational|operating|running|working/.test(t) && !/\bclosed\b/.test(t)) {
    intent.wantOpen = true;
  }

  // 5. Alternative / rejection ("The nearest CSP is closed", "show me another one")
  if (/\b(another|alternative|other one|different|next one|skip)\b|is closed|was closed|nearest.*closed/.test(t)) {
    intent.alternative = true;
  }

  // 6. Comparison ("compare", "three CSPs", "top 3")
  if (/\b(compare|comparison|three|3|several|top\s*3|options)\b/.test(t)) {
    intent.compare = true;
  }

  // 7. Details / feedback request
  if (/\b(details|phone|contact|hours|timing|timings|services|rating|ratings|reviews|feedback)\b/.test(t)) {
    intent.wantDetails = true;
  }

  // 8. Explicit radius ("within 5 km", "in 10 kilometers")
  const km = t.match(/(\d+(?:\.\d+)?)\s*(?:km|kilomet)/);
  if (km) {
    const fits = RADII.filter(r => r <= Number(km[1]));
    intent.radiusKm = fits.length ? Math.max(...fits) : RADII[0];
  }

  // 9. Area / locality / landmark extraction when no PIN was given
  if (!intent.area) {
    const sector = t.match(/\b(sector\s*\d+)\b/);
    const near = t.match(/\b(?:in|at|near|around|close to|opposite|by)\s+([a-z0-9][a-z0-9\s\-]{1,45})/);
    if (sector) {
      intent.area = sector[1].trim();
    } else if (near) {
      let candidate = near[1]
        .replace(/\b(now|today|tomorrow|right now|please|currently|open|operational|that is.*|which is.*)$/i, '')
        .trim();
      if (candidate && !/^(me|my|my location|here|the|a|an|any|your|this|area|city|locality|pin|pincode)\b/i.test(candidate)) {
        // Avoid treating pure time expressions like "at 6 pm" as an area
        if (!/^\d{1,2}(?::\d{2})?\s*(?:am|pm)?$/i.test(candidate)) {
          intent.area = candidate;
        }
      }
    }
  }

  // 10. Carry over prior criteria when customer changes only radius, asks for an alternative, or switches area
  const isCriteriaChange = /\b(open now|right now|after|past|sunday|monday|tuesday|wednesday|thursday|friday|saturday|any status|all csps)\b/.test(t);
  const isFollowUp = intent.alternative || (!isCriteriaChange && (intent.radiusKm != null || intent.area != null) && !intent.resetCriteria);
  if (isFollowUp && !intent.resetCriteria) {
    if (!intent.wantOpen && intent.atMinutes == null && intent.targetDay == null) {
      intent.wantOpen = !!prevPrefs.wantOpen;
      intent.atMinutes = prevPrefs.atMinutes ?? null;
      intent.targetDay = prevPrefs.targetDay ?? null;
      intent.targetDayName = prevPrefs.targetDayName ?? null;
    }
  }

  return intent;
}

module.exports = { parseIntent };
