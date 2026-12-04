// CspSearchService: deterministic search, enrichment, filtering, and comparison builders.

const { cspStatus, openAtMinute, isOpenOnWeekday, formatOperatingHours } = require('./status');
const { haversineKm, round2, sortRank, sortByDistance, filterByRadius } = require('./distance');

const RADII = [2, 5, 10];
const MAX_RADIUS = 10;

// Learned from confirmed customer reports: two or more confirmed "closed" reports push an open CSP down the ranking
const REPORT_PENALTY_AT = 2;
function enrichCsp(csp, distanceKm, nowMs) {
  const reported = (csp.confirmedClosedReports || 0) >= REPORT_PENALTY_AT;
  return {
    id: csp.id,
    cspCode: csp.cspCode || csp.id,
    name: csp.name,
    distanceKm,
    status: cspStatus(csp, nowMs),
    reportPenalty: reported ? 1 : 0,
    reportCount: csp.confirmedClosedReports || 0,
    _raw: csp
  };
}

function searchNearby(csps, origin, radiusKm, excludeSet, nowMs) {
  return csps
    .filter(c => !excludeSet || !excludeSet.has(c.id))
    .map(c => ({ c, d: round2(haversineKm(origin, c)) }))
    .filter(x => x.d <= radiusKm)
    .map(x => enrichCsp(x.c, x.d, nowMs))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

function filterByStatus(pool, { mode, atMinutes, weekdayIndex }, nowMs) {
  if (mode === 'open_now') {
    return pool.filter(c => {
      const openNow = c.status.code === 'OPEN' || c.status.code === 'CLOSING_SOON';
      if (!openNow) return false;
      if (weekdayIndex != null) {
        return isOpenOnWeekday(c._raw, nowMs, weekdayIndex) === 'YES';
      }
      return true;
    });
  }
  if (mode === 'open_at') {
    return pool.filter(c => openAtMinute(c._raw, nowMs, atMinutes, weekdayIndex) === 'YES');
  }
  if (mode === 'open_on_day') {
    return pool.filter(c => isOpenOnWeekday(c._raw, nowMs, weekdayIndex) === 'YES');
  }
  return pool.slice();
}

function buildComparisonSummary(list, limit = 3) {
  return list.slice(0, limit).map((c, idx) => ({
    rank: idx + 1,
    id: c.id,
    name: c.name,
    distanceKm: c.distanceKm,
    status: c.status.label,
    statusCode: c.status.code,
    operatingHours: formatOperatingHours(c._raw.operatingHours) || 'Not available',
    operatingDays: c._raw.operatingDays || 'Not available',
    stale: !!c.status.stale
  }));
}

module.exports = {
  RADII,
  MAX_RADIUS,
  enrichCsp,
  searchNearby,
  filterByStatus,
  filterByRadius,
  sortRank,
  sortByDistance,
  buildComparisonSummary
};
