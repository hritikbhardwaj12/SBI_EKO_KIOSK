// Tests for the CSP Locator Agent covering all 20 required scenarios.
// Run with: node --test server/locator/locator.test.js

const test = require('node:test');
const assert = require('node:assert/strict');

const status = require('./status');
const tools = require('./tools');
const agent = require('./agent');
const dataset = require('./dataset');
const { JsonCspRepository } = require('./repository');

// Fixed clock: Tuesday 1 Dec 2026, 14:00 in India (08:30 UTC)
const NOW = Date.UTC(2026, 11, 1, 8, 30);
const ORIGIN = { lat: 28.4947, lng: 77.0892 };

function kmNorth(km) { return ORIGIN.lat + km / 111.2; }
function csp(id, km, extra) {
  return Object.assign({
    id,
    cspCode: 'CODE-' + id,
    name: `Test CSP ${id}`,
    lat: kmNorth(km),
    lng: ORIGIN.lng,
    address: 'Test address',
    locality: 'Test',
    city: 'Gurugram',
    pincode: '122002',
    landmark: '',
    phone: '+91 00000 00000',
    operatingHours: '09:00 AM – 06:00 PM',
    operatingDays: 'Monday – Sunday',
    sundayOpen: true,
    holidays: [],
    specialSchedules: {},
    status: 'OPEN',
    statusReason: null,
    lastVerifiedAt: new Date(NOW - 30 * 60 * 1000).toISOString(),
    lastUpdated: new Date(NOW - 30 * 60 * 1000).toISOString(),
    services: ['Cash Deposit', 'Cash Withdrawal'],
    mock: true
  }, extra || {});
}

function deps(list) {
  return {
    csps: () => list,
    feedbackSummary: id => ({
      cspId: id, count: 1, average: 4.5, recent: [],
      note: 'Feedback does not change official status.'
    })
  };
}

const run = (list, message, extra) => agent.handleMessage(Object.assign({
  sessionId: 'test-' + Math.random(),
  message,
  location: ORIGIN,
  radiusKm: 2,
  deps: deps(list),
  nowMs: NOW,
  forceRules: true
}, extra || {}));

// ---------- Deterministic Status & Schedule Logic ----------
test('12. parses single, multiple intervals, and per-weekday schedules', () => {
  assert.deepEqual(status.parseIntervals('09:00 AM – 06:00 PM'), [{ open: 540, close: 1080 }]);
  assert.deepEqual(status.parseIntervals(['09:00 AM – 01:00 PM', '02:00 PM – 07:00 PM']),
    [{ open: 540, close: 780 }, { open: 840, close: 1140 }]);
  assert.equal(status.parseIntervals(null), null);
  assert.equal(status.parseIntervals('garbage'), null);

  // Mid-day break (1:30 PM = 810 mins) should be CLOSED between intervals
  const splitCsp = csp('S', 1, { operatingHours: ['09:00 AM – 01:00 PM', '02:00 PM – 07:00 PM'] });
  const at1330 = Date.UTC(2026, 11, 1, 8, 0); // 13:30 IST
  assert.equal(status.cspStatus(splitCsp, at1330).code, 'CLOSED');
  assert.equal(status.cspStatus(splitCsp, NOW).code, 'OPEN'); // 14:00 IST
});

test('parses working days including sundayOpen and per-weekday schedules', () => {
  assert.deepEqual([...status.parseDays('Monday – Saturday', false)].sort(), [1, 2, 3, 4, 5, 6]);
  assert.ok(status.parseDays('Monday – Saturday', true).has(0));
  assert.equal(status.parseDays(null, false), null);

  const weekly = csp('W', 1, {
    operatingHours: { tuesday: '10:00 AM – 05:00 PM', sunday: null },
    sundayOpen: false
  });
  assert.equal(status.cspStatus(weekly, NOW).code, 'OPEN');
  assert.equal(status.isOpenOnWeekday(weekly, NOW, 0), 'NO');
});

test('open, closing soon and closed by the clock (India time)', () => {
  assert.equal(status.cspStatus(csp('a', 1), NOW).code, 'OPEN');                    // 14:00
  const at1745 = Date.UTC(2026, 11, 1, 12, 15);                                     // 17:45 IST
  assert.equal(status.cspStatus(csp('a', 1), at1745).code, 'CLOSING_SOON');
  const at1900 = Date.UTC(2026, 11, 1, 13, 30);                                     // 19:00 IST
  assert.equal(status.cspStatus(csp('a', 1), at1900).code, 'CLOSED');
});

test('11. holiday closed and special holiday hours', () => {
  const closedHol = status.cspStatus(csp('h1', 1, { holidays: ['2026-12-01'] }), NOW);
  assert.equal(closedHol.code, 'CLOSED');
  assert.match(closedHol.detail, /holiday/i);

  const specialHol = status.cspStatus(csp('h2', 1, {
    holidays: [{ date: '2026-12-01', name: 'Special Bank Day', closed: false, operatingHours: '10:00 AM – 01:00 PM' }]
  }), NOW); // 14:00 IST > 13:00
  assert.equal(specialHol.code, 'CLOSED');
  assert.match(specialHol.detail, /Special Bank Day/);
});

test('10. missing operating hours give UNKNOWN, never open', () => {
  assert.equal(status.cspStatus(csp('u', 1, { operatingHours: null }), NOW).code, 'UNKNOWN');
});

test('schedule decides over a database OPEN flag', () => {
  const s = status.cspStatus(csp('d', 1, { operatingDays: 'Sunday – Sunday', sundayOpen: false }), NOW);
  assert.equal(s.code, 'CLOSED');
});

test('20. stale CSP verification timestamp is flagged cleanly', () => {
  const staleIso = new Date(NOW - 10 * 24 * 60 * 60 * 1000).toISOString();
  const s = status.cspStatus(csp('st', 1, { lastVerifiedAt: staleIso, lastUpdated: staleIso }), NOW);
  assert.equal(s.code, 'OPEN');
  assert.equal(s.stale, true);
  assert.match(s.freshnessNote, /days ago/i);
});

test('open at a given time and open on Sunday', () => {
  assert.equal(status.openAtMinute(csp('x', 1, { operatingHours: '09:00 AM – 10:00 PM' }), NOW, 18 * 60), 'YES');
  assert.equal(status.openAtMinute(csp('x', 1, { operatingHours: '09:00 AM – 06:00 PM' }), NOW, 18 * 60), 'NO');
  assert.equal(status.openAtMinute(csp('x', 1, { operatingHours: null }), NOW, 18 * 60), 'UNKNOWN');
  assert.equal(status.isOpenOnWeekday(csp('sun', 1, { operatingDays: 'Monday – Saturday', sundayOpen: false }), NOW, 0), 'NO');
  assert.equal(status.isOpenOnWeekday(csp('sun2', 1, { operatingDays: 'Monday – Sunday', sundayOpen: true }), NOW, 0), 'YES');
});

test('haversine distance is sensible', () => {
  assert.equal(tools.round2(tools.haversineKm(ORIGIN, { lat: kmNorth(1), lng: ORIGIN.lng })), 1);
  assert.equal(tools.haversineKm(ORIGIN, ORIGIN), 0);
});

// ---------- Intent & Tools ----------
test('intent parser handles open now, time, Sunday, compare, PIN, sector, and landmark', () => {
  assert.equal(agent.ruleIntent('Is there any CSP open right now?', {}, NOW).wantOpen, true);
  assert.equal(agent.ruleIntent('Find a CSP that is open after 6 PM', {}, NOW).atMinutes, 18 * 60);
  assert.equal(agent.ruleIntent('Find a CSP open on Sunday', {}, NOW).targetDay, 0);
  assert.equal(agent.ruleIntent('The nearest CSP is closed. Find another one.', {}, NOW).alternative, true);
  assert.equal(agent.ruleIntent('Find three CSPs near me and compare them', {}, NOW).compare, true);
  assert.equal(agent.ruleIntent('Find CSPs within 5 km', {}, NOW).radiusKm, 5);
  assert.equal(agent.ruleIntent('Find a CSP in PIN 122002', {}, NOW).area, '122002');
  assert.equal(agent.ruleIntent('Find a CSP in sector 24', {}, NOW).area, 'sector 24');
  assert.equal(agent.ruleIntent('Find a CSP near Cyber Hub', {}, NOW).area, 'cyber hub');
  assert.equal(agent.ruleIntent('Find a CSP near my location', {}, NOW).area, null);
});

test('invalid tool input is rejected, not executed', () => {
  const ctx = {
    nowMs: NOW, deps: deps([]), cache: new Map(), activity: [], exclude: new Set(),
    pool: [], candidates: [], expansions: [], enrichedDetails: new Map(), enrichedFeedback: new Map()
  };
  assert.equal(tools.execute('search_csp_by_location', { radiusKm: 99 }, ctx).ok, false);
  assert.equal(tools.execute('search_csp_by_location', {}, ctx).ok, false);
  assert.equal(tools.execute('no_such_tool', {}, ctx).ok, false);
  assert.equal(tools.execute('check_csp_open_status', { cspId: 'a', atTime: 'banana' }, ctx).ok, false);
});

test('read-only tools are served from the per-turn cache', () => {
  const ctx = {
    nowMs: NOW, deps: deps([]), cache: new Map(), activity: [], exclude: new Set(),
    pool: [], candidates: [], expansions: [], enrichedDetails: new Map(), enrichedFeedback: new Map()
  };
  tools.execute('get_current_datetime', {}, ctx);
  const again = tools.execute('get_current_datetime', {}, ctx);
  assert.equal(again.cached, true);
});

// ---------- Agent End-to-End Scenarios (1 through 20) ----------
test('1 & 6. CSP search with GPS when nearest CSP is open', async () => {
  const list = [csp('A', 0.4), csp('B', 1.2)];
  const r = await run(list, 'Find the nearest CSP to me');
  assert.equal(r.recommended, 'A');
  assert.equal(r.location.approximate, false);
  assert.match(r.recommendationReason, /closest open CSP/i);
});

test('2 & 16. CSP search without GPS / geolocation unavailable asks for area', async () => {
  const r = await agent.handleMessage({
    sessionId: 'nl-' + Math.random(),
    message: 'Find a CSP near me',
    deps: deps([csp('P', 1)]),
    nowMs: NOW,
    forceRules: true
  });
  assert.equal(r.needLocation, true);
  assert.match(r.reply, /PIN code|locality|landmark/i);
});

test('3. CSP search using PIN code', async () => {
  const list = [csp('P', 1, { pincode: '122002', locality: 'Sector 24' })];
  const r = await agent.handleMessage({
    sessionId: 'pin-' + Math.random(),
    message: 'Find a CSP in PIN 122002',
    deps: deps(list),
    nowMs: NOW,
    forceRules: true
  });
  assert.equal(r.recommended, 'P');
  assert.equal(r.location.approximate, true);
  assert.match(r.reply, /approximate/i);
});

test('4. CSP search using a landmark', async () => {
  const list = [csp('L', 1, { landmark: 'Near Cyber Hub Gate 2', locality: 'DLF Cyber City' })];
  const r = await agent.handleMessage({
    sessionId: 'lm-' + Math.random(),
    message: 'Find a CSP near Cyber Hub',
    deps: deps(list),
    nowMs: NOW,
    forceRules: true
  });
  assert.equal(r.recommended, 'L');
  assert.equal(r.location.approximate, true);
});

test('5. nearest CSP is closed -> recommends further open CSP', async () => {
  const list = [csp('A', 0.5, { status: 'CLOSED', statusReason: 'Operator on leave' }), csp('B', 1.2)];
  const r = await run(list, 'Which CSP is the closest and currently open?');
  assert.equal(r.recommended, 'B');
  assert.equal(r.results[0].id, 'B');
  assert.match(r.recommendationReason, /closer CSP.*closed/i);
});

test('7. all nearby CSPs are closed -> reports honestly and gives nearest alternative', async () => {
  const list = [
    csp('A', 0.5, { status: 'CLOSED' }),
    csp('B', 1.1, { status: 'TEMPORARILY_UNAVAILABLE' })
  ];
  const r = await run(list, 'Find a CSP open right now');
  assert.equal(r.radiusKm, 10);
  assert.match(r.reply, /No open CSP was found/i);
  assert.equal(r.results.length, 2);
});

test('8 & 9. no CSP in initial 2 km radius widens to 5 km and explains change', async () => {
  const list = [csp('C', 3.5)];
  const r = await run(list, 'Find a CSP open right now');
  assert.equal(r.expanded, true);
  assert.equal(r.radiusKm, 5);
  assert.equal(r.recommended, 'C');
  assert.match(r.reply, /widened the search from 2 km to 5 km/);
});

test('nothing within 10 km gives a clear message, not a guess', async () => {
  const r = await run([csp('F', 30)], 'Find the nearest CSP');
  assert.equal(r.recommended, null);
  assert.equal(r.radiusKm, 10);
  assert.match(r.reply, /No CSP found within 10 km/);
});

test('13. customer asks for multiple alternatives in sequence without repeating rejected ones', async () => {
  const sid = 'alt-' + Math.random();
  const list = [csp('A', 0.4), csp('B', 1.0), csp('C', 1.5)];
  const first = await agent.handleMessage({ sessionId: sid, message: 'Find the nearest CSP', location: ORIGIN, radiusKm: 2, deps: deps(list), nowMs: NOW, forceRules: true });
  assert.equal(first.recommended, 'A');
  const second = await agent.handleMessage({ sessionId: sid, message: 'The nearest CSP is closed. Find another one.', location: ORIGIN, radiusKm: 2, deps: deps(list), nowMs: NOW, forceRules: true });
  assert.equal(second.recommended, 'B');
  const third = await agent.handleMessage({ sessionId: sid, message: 'Show me another one', location: ORIGIN, radiusKm: 2, deps: deps(list), nowMs: NOW, forceRules: true });
  assert.equal(third.recommended, 'C');
  assert.ok(!third.results.some(x => x.id === 'A' || x.id === 'B'));
});

test('14. customer changes search criteria and compares 3 CSPs', async () => {
  const sid = 'chg-' + Math.random();
  const list = [
    csp('A', 0.5, { operatingHours: '09:00 AM – 05:00 PM' }),
    csp('B', 1.0, { operatingHours: '09:00 AM – 08:00 PM' }),
    csp('C', 3.5, { operatingHours: '10:00 AM – 09:00 PM' })
  ];
  const r1 = await agent.handleMessage({ sessionId: sid, message: 'Find a CSP open after 6 PM', location: ORIGIN, radiusKm: 2, deps: deps(list), nowMs: NOW, forceRules: true });
  assert.equal(r1.recommended, 'B');
  const r2 = await agent.handleMessage({ sessionId: sid, message: 'Find three CSPs within 5 km and compare them (any status)', location: ORIGIN, deps: deps(list), nowMs: NOW, forceRules: true });
  assert.equal(r2.radiusKm, 5);
  assert.equal(r2.comparison.length, 3);
  assert.match(r2.reply, /Comparison of top options/i);
});

test('10b. CSP with missing hours is labelled unknown, never treated as open', async () => {
  const r = await run([csp('U', 0.5, { operatingHours: null })], 'Find a CSP open right now');
  assert.equal(r.radiusKm, 10);
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].status.code, 'UNKNOWN');
  assert.match(r.reply, /No open CSP was found/);
});

test('15. database unavailable does not crash the agent', async () => {
  const broken = { csps: () => { throw new Error('database unavailable'); }, feedbackSummary: () => ({}) };
  const r = await agent.handleMessage({ sessionId: 'db-' + Math.random(), message: 'Find the nearest CSP', location: ORIGIN, radiusKm: 2, deps: broken, nowMs: NOW, forceRules: true });
  assert.ok(typeof r.reply === 'string');
  assert.match(r.reply, /temporarily unavailable/i);
  assert.ok(r.activity.some(a => a.status === 'error'));
});

test('18. invalid AI-generated tool arguments are rejected and AI recovers cleanly', async () => {
  const prevKey = process.env.ANTHROPIC_API_KEY;
  const prevPref = process.env.AI_PROVIDER;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.AI_PROVIDER = 'claude';

  let callCount = 0;
  const mockFetch = async () => {
    callCount++;
    if (callCount === 1) {
      // Model tries an invalid radiusKm = 99
      return {
        ok: true,
        json: async () => ({
          content: [{ type: 'tool_use', id: 'tu1', name: 'search_csp_by_location', input: { radiusKm: 99 } }]
        })
      };
    }
    if (callCount === 2) {
      // Model corrects itself after receiving the validation error
      return {
        ok: true,
        json: async () => ({
          content: [
            { type: 'tool_use', id: 'tu2', name: 'get_current_datetime', input: {} },
            { type: 'tool_use', id: 'tu3', name: 'search_csp_by_location', input: { radiusKm: 2 } }
          ]
        })
      };
    }
    return {
      ok: true,
      json: async () => ({
        content: [{ type: 'text', text: 'Test CSP A (0.4 km) is open right now.' }]
      })
    };
  };

  try {
    const r = await agent.handleMessage({
      sessionId: 'ai-bad-arg-' + Math.random(),
      message: 'Find the nearest CSP',
      location: ORIGIN,
      radiusKm: 2,
      deps: deps([csp('A', 0.4)]),
      nowMs: NOW,
      fetchFn: mockFetch
    });
    assert.equal(r.mode, 'ai-claude');
    assert.equal(r.recommended, 'A');
    assert.equal(r.activity[0].status, 'error');
    assert.match(r.activity[0].detail, /Invalid input/i);
    assert.equal(r.activity[2].status, 'done');
  } finally {
    if (prevKey === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = prevKey;
    if (prevPref === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = prevPref;
  }
});

test('19. agent stops safely at maximum iteration limit and returns deterministic results', async () => {
  const prevKey = process.env.ANTHROPIC_API_KEY;
  const prevPref = process.env.AI_PROVIDER;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.AI_PROVIDER = 'claude';

  // Mock AI keeps calling get_user_location indefinitely
  const loopingFetch = async () => ({
    ok: true,
    json: async () => ({
      content: [{ type: 'tool_use', id: 'loop', name: 'get_user_location', input: {} }]
    })
  });

  try {
    const r = await agent.handleMessage({
      sessionId: 'ai-loop-' + Math.random(),
      message: 'Find the nearest CSP',
      location: ORIGIN,
      radiusKm: 2,
      deps: deps([csp('A', 0.4)]),
      nowMs: NOW,
      maxSteps: 3,
      fetchFn: loopingFetch
    });
    assert.equal(r.stopReason, 'max_steps');
    assert.equal(r.recommended, 'A');
    assert.ok(r.activity.length <= 10);
  } finally {
    if (prevKey === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = prevKey;
    if (prevPref === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = prevPref;
  }
});

test('unknown area asks for another search instead of location access', async () => {
  const r = await agent.handleMessage({
    sessionId: 'nf-' + Math.random(),
    message: 'Find a CSP in Atlantis',
    deps: deps([csp('P', 1)]),
    nowMs: NOW,
    forceRules: true
  });
  assert.equal(r.needLocation, true);
  assert.match(r.reply, /could not find/);
});

test('dataset + repository provide 30 CSPs (10 live + 20 labelled mock)', () => {
  const repo = new JsonCspRepository(() => ({
    csps: [{
      id: 'L1', name: 'Live', coordinates: { lat: 28.5, lng: 77.1 }, address: 'x',
      area: 'x', pincode: '122002', operatingHours: '09:00 AM – 06:00 PM',
      operatingDays: 'Monday – Saturday', status: 'OPEN'
    }]
  }));
  const all = repo.listAll();
  assert.equal(all.length, 21);
  const mocks = all.filter(c => c.mock);
  assert.equal(mocks.length, 20);
  assert.ok(mocks.every(c => c.name.startsWith('MOCK')));
});
