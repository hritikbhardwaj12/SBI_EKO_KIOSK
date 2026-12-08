// DistanceService: deterministic geospatial distance calculations and ranking.

const round2 = n => Math.round(n * 100) / 100;

function haversineKm(a, b) {
  const R = 6371;
  const rad = x => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Ranking used for recommendations: open first, then unknown, temporarily unavailable, closed; nearest first
const TIER = { OPEN: 0, CLOSING_SOON: 0, UNKNOWN: 1, TEMPORARILY_UNAVAILABLE: 2, CLOSED: 3 };

// A reported CSP sorts after the unreported ones in its own status tier, but before any lower tier
function rankKey(c) { return TIER[c.status.code] + 0.5 * (c.reportPenalty || 0); }
function sortRank(list) {
  return list.slice().sort((a, b) =>
    (rankKey(a) - rankKey(b)) || (a.distanceKm - b.distanceKm)
  );
}

function sortByDistance(list) {
  return list.slice().sort((a, b) => a.distanceKm - b.distanceKm);
}

function filterByRadius(list, radiusKm) {
  return list.filter(c => c.distanceKm <= radiusKm);
}

module.exports = {
  haversineKm,
  round2,
  sortRank,
  sortByDistance,
  filterByRadius,
  TIER
};
