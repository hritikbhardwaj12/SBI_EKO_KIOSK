// LocationService: validates GPS coordinates and resolves PIN codes, localities, sectors, and landmarks.

const round5 = n => Math.round(n * 1e5) / 1e5;
const avg = xs => xs.reduce((a, b) => a + b, 0) / xs.length;

function cleanCoordinates(loc) {
  if (!loc || typeof loc !== 'object') return null;
  const lat = Number(loc.lat);
  const lng = Number(loc.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return null;
  }
  return { lat, lng };
}

function normalizeText(v) {
  return String(v || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Matches an area query (6-digit PIN, sector, locality, landmark, address, or city)
 * against the available CSPs and returns matched CSPs + approximate centroid.
 */
function resolveAreaQuery(csps, query) {
  const raw = String(query || '').trim();
  const qLower = raw.toLowerCase();
  const qNorm = normalizeText(raw);
  const tokens = qNorm.split(' ').filter(t => t.length >= 2);

  // Exact PIN code match first
  if (/^\d{6}$/.test(raw)) {
    const pinMatches = csps.filter(c => String(c.pincode || '').trim() === raw);
    if (pinMatches.length) {
      return {
        found: pinMatches.length,
        matches: pinMatches,
        origin: { lat: round5(avg(pinMatches.map(m => m.lat))), lng: round5(avg(pinMatches.map(m => m.lng))) }
      };
    }
  }

  // Substring match across structured & descriptive location fields
  let matches = csps.filter(c =>
    c.pincode === raw ||
    [c.locality, c.landmark, c.address, c.city, c.name].some(f => {
      if (!f) return false;
      const s = String(f).toLowerCase();
      return s.includes(qLower) || normalizeText(s).includes(qNorm);
    })
  );

  // Multi-token fallback (e.g., "U Block Market" or "Cyber Hub Gate")
  if (!matches.length && tokens.length > 1) {
    matches = csps.filter(c => {
      const hay = normalizeText([c.locality, c.landmark, c.address, c.city, c.name, c.pincode].filter(Boolean).join(' '));
      return tokens.every(t => hay.includes(t));
    });
  }

  if (!matches.length) {
    return { found: 0, matches: [], origin: null };
  }

  const origin = {
    lat: round5(avg(matches.map(m => m.lat))),
    lng: round5(avg(matches.map(m => m.lng)))
  };
  return { found: matches.length, matches, origin };
}

module.exports = {
  cleanCoordinates,
  resolveAreaQuery,
  round5
};
