// Deterministic CSP OperatingHoursService.
// The AI never decides open or closed. It only reads the results of these functions.

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_INDEX = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, wednesday: 3, wed: 3,
  thursday: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6
};
const DEFAULT_ZONE = 'Asia/Kolkata';
const CLOSING_SOON_MINUTES = 30;
const STALE_THRESHOLD_MS = Number(process.env.CSP_STALE_HOURS || 72) * 60 * 60 * 1000;

const LABEL = {
  OPEN: 'Open',
  CLOSING_SOON: 'Closing soon',
  CLOSED: 'Closed',
  TEMPORARILY_UNAVAILABLE: 'Temporarily unavailable',
  UNKNOWN: 'Status unknown'
};

// Current date, weekday and minute-of-day in the CSP's timezone (default IST)
function istParts(nowMs, timeZone = DEFAULT_ZONE) {
  const parts = {};
  new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone || DEFAULT_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(nowMs)).forEach(p => { parts[p.type] = p.value; });
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const weekdayIndex = new Date(date + 'T00:00:00Z').getUTCDay();
  return {
    date,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: DAY_NAMES[weekdayIndex],
    weekdayIndex,
    timezone: timeZone || DEFAULT_ZONE
  };
}

// "6 PM", "6:30 pm", "18:00", "09:00 AM" -> minutes after midnight, or null
function clockToMinutes(text) {
  const m = String(text || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ap = (m[3] || '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

// 1080 -> "6:00 PM"
function fmtClock(minutes) {
  const h = Math.floor(minutes / 60) % 24;
  const m = String(minutes % 60).padStart(2, '0');
  return `${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

function parseWeekday(name) {
  if (name == null) return null;
  if (typeof name === 'number' && Number.isInteger(name) && name >= 0 && name <= 6) return name;
  const key = String(name).trim().toLowerCase();
  return DAY_INDEX[key] !== undefined ? DAY_INDEX[key] : null;
}

// "09:00 AM – 07:00 PM" or array of intervals -> [{open, close}] or null
function parseIntervals(hours) {
  if (!hours) return null;
  if (typeof hours === 'object' && !Array.isArray(hours)) return null;
  const list = Array.isArray(hours) ? hours : [hours];
  const out = [];
  for (const s of list) {
    const parts = String(s).split(/\s*[–-]\s*/);
    if (parts.length !== 2) continue;
    const open = clockToMinutes(parts[0]);
    const close = clockToMinutes(parts[1]);
    if (open == null || close == null || close <= open) continue;
    out.push({ open, close });
  }
  return out.length ? out.sort((a, b) => a.open - b.open) : null;
}

// "Monday – Saturday" (+ sundayOpen flag) -> Set of weekday indexes, or null if missing/unreadable
function parseDays(text, sundayOpen) {
  if (!text) return null;
  const parts = String(text).toLowerCase().split(/\s*[–-]\s*/);
  const a = DAY_INDEX[parts[0].trim()];
  const b = parts.length > 1 ? DAY_INDEX[parts[1].trim()] : a;
  if (a === undefined || b === undefined) return null;
  const days = new Set();
  for (let d = a; ; d = (d + 1) % 7) {
    days.add(d);
    if (d === b) break;
  }
  if (sundayOpen) days.add(0);
  return days;
}

function isWeeklySchedule(hours) {
  return !!hours && typeof hours === 'object' && !Array.isArray(hours);
}

// Resolve holiday or special schedule for a specific YYYY-MM-DD date
function matchHolidayOrSpecial(csp, isoDate) {
  const special = csp.specialSchedules && csp.specialSchedules[isoDate];
  if (special) {
    if (special.closed) return { matched: true, closed: true, name: special.name || 'Special schedule' };
    return { matched: true, closed: false, hours: special.operatingHours || special, name: special.name || 'Special schedule' };
  }
  for (const h of (csp.holidays || [])) {
    if (typeof h === 'string' && h === isoDate) {
      return { matched: true, closed: true, name: 'Holiday' };
    }
    if (h && typeof h === 'object' && h.date === isoDate) {
      if (h.closed === false && h.operatingHours) {
        return { matched: true, closed: false, hours: h.operatingHours, name: h.name || 'Holiday hours' };
      }
      return { matched: true, closed: true, name: h.name || 'Holiday' };
    }
  }
  return { matched: false };
}

// Resolve intervals and open-day flag for a given weekdayIndex (and optional isoDate)
function resolveScheduleForDay(csp, weekdayIndex, isoDate) {
  if (isoDate) {
    const hs = matchHolidayOrSpecial(csp, isoDate);
    if (hs.matched) {
      if (hs.closed) return { isClosedHoliday: true, holidayName: hs.name, intervals: null };
      const intervals = parseIntervals(hs.hours);
      return { isSpecialHours: true, holidayName: hs.name, intervals };
    }
  }

  if (isWeeklySchedule(csp.operatingHours)) {
    const key = DAY_KEYS[weekdayIndex];
    const dayVal = csp.operatingHours[key];
    if (dayVal === null || dayVal === false || /^closed$/i.test(String(dayVal || '').trim())) {
      return { isDayOff: true, intervals: null };
    }
    if (dayVal === undefined) {
      return { missing: true, intervals: null };
    }
    const intervals = parseIntervals(dayVal);
    return intervals ? { intervals } : { missing: true, intervals: null };
  }

  const intervals = parseIntervals(csp.operatingHours);
  const days = parseDays(csp.operatingDays || csp.workingDays, csp.sundayOpen);
  if (!intervals || !days) return { missing: true, intervals: null };
  if (!days.has(weekdayIndex)) return { isDayOff: true, intervals: null };
  return { intervals };
}

function checkFreshness(csp, nowMs) {
  const ts = csp.lastVerifiedAt || csp.lastUpdated;
  if (!ts) return { stale: true, ageHours: null, note: 'Verification timestamp is missing.' };
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) return { stale: true, ageHours: null, note: 'Verification timestamp is invalid.' };
  const ageMs = Math.max(0, nowMs - ms);
  const ageHours = Math.round(ageMs / (60 * 60 * 1000));
  const stale = ageMs > STALE_THRESHOLD_MS;
  return {
    stale,
    ageHours,
    note: stale ? `Data last verified ${Math.round(ageHours / 24)} days ago; confirm hours before visiting.` : null
  };
}

function formatOperatingHours(hours) {
  if (!hours) return null;
  if (Array.isArray(hours)) return hours.join(', ');
  if (typeof hours === 'object') {
    const entries = DAY_KEYS
      .filter(k => hours[k] !== undefined)
      .map(k => `${k.slice(0, 3).toUpperCase()}: ${hours[k] ? (Array.isArray(hours[k]) ? hours[k].join(', ') : hours[k]) : 'Closed'}`);
    return entries.length ? entries.join(' · ') : null;
  }
  return String(hours);
}

function result(code, detail, extra) {
  return Object.assign({ code, label: LABEL[code], detail }, extra || {});
}

// Full status of a CSP right now. Operator-set CLOSED / TEMPORARILY_UNAVAILABLE win; then holidays;
// then the schedule decides, even if the database says OPEN.
function cspStatus(csp, nowMs) {
  const freshness = checkFreshness(csp, nowMs);
  if (csp.status === 'TEMPORARILY_UNAVAILABLE') {
    return result('TEMPORARILY_UNAVAILABLE', csp.statusReason || 'Temporarily unavailable right now.', {
      stale: freshness.stale, freshnessNote: freshness.note
    });
  }
  if (csp.status === 'CLOSED') {
    return result('CLOSED', csp.statusReason || 'Closed right now.', {
      stale: freshness.stale, freshnessNote: freshness.note
    });
  }
  if (csp.status === 'UNKNOWN') {
    return result('UNKNOWN', csp.statusReason || 'Operational status is unknown.', {
      stale: freshness.stale, freshnessNote: freshness.note
    });
  }

  const p = istParts(nowMs, csp.timezone);
  const sched = resolveScheduleForDay(csp, p.weekdayIndex, p.date);

  if (sched.isClosedHoliday) {
    return result('CLOSED', `Closed today (${sched.holidayName.toLowerCase()}).`, {
      stale: freshness.stale, freshnessNote: freshness.note
    });
  }
  if (sched.missing || !sched.intervals) {
    if (sched.isDayOff) {
      return result('CLOSED', `Not open on ${p.weekday}s.`, {
        stale: freshness.stale, freshnessNote: freshness.note
      });
    }
    return result('UNKNOWN', 'Operating hours are not available, so it cannot be confirmed as open.', {
      stale: freshness.stale, freshnessNote: freshness.note
    });
  }

  const current = sched.intervals.find(i => p.minutes >= i.open && p.minutes < i.close);
  const specialPrefix = sched.isSpecialHours ? `${sched.holidayName}: ` : '';
  if (current) {
    const left = current.close - p.minutes;
    return left <= CLOSING_SOON_MINUTES
      ? result('CLOSING_SOON', `${specialPrefix}Closes at ${fmtClock(current.close)}.`, {
          closesAt: current.close, stale: freshness.stale, freshnessNote: freshness.note
        })
      : result('OPEN', `${specialPrefix}Open until ${fmtClock(current.close)}.`, {
          closesAt: current.close, stale: freshness.stale, freshnessNote: freshness.note
        });
  }

  const next = sched.intervals.find(i => i.open > p.minutes);
  return next
    ? result('CLOSED', `${specialPrefix}Opens at ${fmtClock(next.open)}.`, {
        opensAt: next.open, stale: freshness.stale, freshnessNote: freshness.note
      })
    : result('CLOSED', `${specialPrefix}Closed for the day.`, {
        stale: freshness.stale, freshnessNote: freshness.note
      });
}

// Would this CSP be open at a given clock minute (and optional weekday index)? Returns 'YES', 'NO' or 'UNKNOWN'.
function openAtMinute(csp, nowMs, minute, weekdayIndexOverride = null) {
  if (csp.status === 'TEMPORARILY_UNAVAILABLE' || csp.status === 'CLOSED') return 'NO';
  if (csp.status === 'UNKNOWN') return 'UNKNOWN';
  const p = istParts(nowMs, csp.timezone);
  const targetDay = weekdayIndexOverride != null ? weekdayIndexOverride : p.weekdayIndex;
  const isoDate = weekdayIndexOverride == null || weekdayIndexOverride === p.weekdayIndex ? p.date : null;
  const sched = resolveScheduleForDay(csp, targetDay, isoDate);
  if (sched.isClosedHoliday || sched.isDayOff) return 'NO';
  if (sched.missing || !sched.intervals) return 'UNKNOWN';
  return sched.intervals.some(i => minute >= i.open && minute < i.close) ? 'YES' : 'NO';
}

// Would this CSP be open on a given weekday (0=Sunday..6=Saturday)? Returns 'YES', 'NO' or 'UNKNOWN'.
function isOpenOnWeekday(csp, nowMs, weekdayIndex) {
  if (csp.status === 'TEMPORARILY_UNAVAILABLE' || csp.status === 'CLOSED') return 'NO';
  if (csp.status === 'UNKNOWN') return 'UNKNOWN';
  const p = istParts(nowMs, csp.timezone);
  const isoDate = weekdayIndex === p.weekdayIndex ? p.date : null;
  const sched = resolveScheduleForDay(csp, weekdayIndex, isoDate);
  if (sched.isClosedHoliday || sched.isDayOff) return 'NO';
  if (sched.missing || !sched.intervals) return 'UNKNOWN';
  return 'YES';
}

module.exports = {
  DAY_NAMES,
  DAY_INDEX,
  istParts,
  clockToMinutes,
  fmtClock,
  parseWeekday,
  parseIntervals,
  parseDays,
  checkFreshness,
  formatOperatingHours,
  cspStatus,
  openAtMinute,
  isOpenOnWeekday,
  CLOSING_SOON_MINUTES,
  STALE_THRESHOLD_MS,
  LABEL
};
