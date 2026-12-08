// AgentMemoryService: lightweight ephemeral conversational memory.
// Stores search location briefly in memory (never written to disk) and tracks
// previous radius, rejected CSPs, last displayed results, and active search preferences.

const SESSION_TTL_MS = 30 * 60 * 1000;   // conversation memory lasts 30 minutes
const LOCATION_TTL_MS = 15 * 60 * 1000;  // shared GPS location expires after 15 minutes

const sessions = new Map();

function pruneExpired(now) {
  for (const [id, s] of sessions) {
    if (now - s.updated > SESSION_TTL_MS) sessions.delete(id);
  }
}

function getSession(sessionId, now = Date.now()) {
  pruneExpired(now);
  const sid = String(sessionId || 'anon').slice(0, 64);
  if (!sessions.has(sid)) {
    sessions.set(sid, {
      lastRecommended: null,
      lastResults: [],
      rejectedIds: [],
      lastRadius: 2,
      location: null,
      locationAt: 0,
      preferences: {
        wantOpen: false,
        atMinutes: null,
        targetDay: null,
        compare: false
      },
      pendingClarification: null,
      turnCount: 0,
      updated: now
    });
  }
  const m = sessions.get(sid);
  m.updated = now;
  return m;
}

function getValidLocation(mem, now = Date.now()) {
  if (!mem.location) return null;
  if (now - mem.locationAt >= LOCATION_TTL_MS) {
    mem.location = null;
    mem.locationAt = 0;
    return null;
  }
  return Object.assign({}, mem.location);
}

function updateMemory(mem, { location, recommended, results, radiusKm, rejectedIds, preferences, pendingClarification }, now = Date.now()) {
  if (location) {
    mem.location = {
      lat: location.lat,
      lng: location.lng,
      approx: !!location.approx,
      source: location.source
    };
    mem.locationAt = now;
  }
  if (recommended !== undefined && recommended !== null) {
    mem.lastRecommended = recommended;
  }
  if (Array.isArray(results)) {
    mem.lastResults = results.map(r => r.id);
  }
  if (Array.isArray(rejectedIds)) {
    mem.rejectedIds = [...new Set(rejectedIds)];
  }
  if (radiusKm != null) {
    mem.lastRadius = radiusKm;
  }
  if (preferences) {
    mem.preferences = Object.assign({}, mem.preferences, preferences);
  }
  if (pendingClarification !== undefined) {
    mem.pendingClarification = pendingClarification;
  }
  mem.turnCount = (mem.turnCount || 0) + 1;
  mem.updated = now;
}

module.exports = {
  sessions,
  getSession,
  getValidLocation,
  updateMemory,
  SESSION_TTL_MS,
  LOCATION_TTL_MS
};
