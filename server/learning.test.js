// Tests for what the agents learn from history and how they choose another approach.
// Run: node --test learning.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { sortRank } = require('./locator/distance');
const { allCsps } = require('./locator/dataset');
const { usualAmountCheck } = require('./form_assist');
const agents = require('./agents');

const NOW = Date.parse('2026-12-03T10:00:00+05:30');
const iso = ms => new Date(ms).toISOString();

// ---- Locator: confirmed reports lower the rank, official status is untouched ----
const cand = (id, code, km, penalty) => ({ id, status: { code }, distanceKm: km, reportPenalty: penalty ? 1 : 0, _raw: { id } });

test('a CSP with confirmed "closed" reports ranks below an equally open one, above unknown ones', () => {
  const list = [cand('REPORTED', 'OPEN', 0.5, 1), cand('CLEAN', 'OPEN', 1.5, 0), cand('UNKNOWN', 'UNKNOWN', 0.2, 0)];
  assert.deepEqual(sortRank(list).map(c => c.id), ['CLEAN', 'REPORTED', 'UNKNOWN']);
});

test('reports must be confirmed and recent to count', () => {
  const db = { csps: [{ id: 'A', name: 'A', coordinates: { lat: 28.4, lng: 77.0 }, operatingHours: null, status: 'OPEN' }], locatorFeedback: [
    { cspId: 'A', type: 'CLOSED', status: 'CONFIRMED', createdAt: iso(NOW - 2 * 86400e3), reviewedAt: iso(NOW - 86400e3) },
    { cspId: 'A', type: 'CLOSED', status: 'PENDING_REVIEW', createdAt: iso(NOW - 3600e3) },
    { cspId: 'A', type: 'HOURS_WRONG', status: 'CONFIRMED', createdAt: iso(NOW - 3600e3) },
    { cspId: 'A', type: 'CLOSED', status: 'CONFIRMED', createdAt: iso(NOW - 30 * 86400e3), reviewedAt: iso(NOW - 30 * 86400e3) }
  ]};
  const csp = allCsps(db).find(c => c.id === 'A');
  assert.equal(csp.confirmedClosedReports, 1);
});

// ---- Form assistant: learns the customer's usual amount ----
const hist = (amounts) => ({ serviceRequests: amounts.map((a, i) => ({
  id: 'H' + i, serviceType: 'Cash Withdrawal', status: 'COMPLETED', details: { customerId: '9876543210', total: a } })) });

test('warns when an amount is far above the customer\'s usual one', () => {
  const w = usualAmountCheck(hist([2000, 2500, 2000]), '9876543210', 'Cash Withdrawal', 9000);
  assert.ok(w && w.severity === 'warning' && w.message.includes('usual'));
});

test('no warning for a normal amount, or with too little history', () => {
  assert.equal(usualAmountCheck(hist([2000, 2500, 2000]), '9876543210', 'Cash Withdrawal', 2600), null);
  assert.equal(usualAmountCheck(hist([2000, 2500]), '9876543210', 'Cash Withdrawal', 90000), null);
  assert.equal(usualAmountCheck(hist([2000, 2500, 2000]), '9000000000', 'Cash Withdrawal', 90000), null);
});

// ---- Cash agent: estimates the wait from the recent deposit pace ----
const cspA = { id: 'A', name: 'A', status: 'OPEN', coordinates: { lat: 28.4947, lng: 77.0892 } };

test('estimates cash return time from deposits in the last two hours', () => {
  const db = { serviceRequests: [
    { id: 'D1', targetCspId: 'A', serviceType: 'Cash Deposit', status: 'COMPLETED', completedAt: iso(NOW - 30 * 60000), details: { total: 12000 } }
  ]};
  // ₹12,000 over the 120-minute window is ₹100 a minute, so ₹5,000 short takes 50 minutes
  assert.equal(agents.estimateCashMinutes(db, cspA, 5000, NOW), 50);
});

test('no estimate when there have been no recent deposits', () => {
  assert.equal(agents.estimateCashMinutes({ serviceRequests: [] }, cspA, 5000, NOW), null);
});

// ---- Cash agent: another approach when a held withdrawal runs late ----
test('suggests the nearest open CSP that has enough cash, never a closed one', () => {
  const db = { csps: [
    cspA,
    { id: 'NEAR-CLOSED', name: 'Near closed', status: 'CLOSED', coordinates: { lat: 28.4950, lng: 77.0895 } },
    { id: 'FAR-OK', name: 'Far ok', status: 'OPEN', coordinates: { lat: 28.5200, lng: 77.1200 } },
    { id: 'NEAR-LOW', name: 'Near low cash', status: 'OPEN', coordinates: { lat: 28.4960, lng: 77.0900 } }
  ]};
  const cashMap = { 'FAR-OK': 50000, 'NEAR-LOW': 1000, 'NEAR-CLOSED': 90000 };
  const r = { serviceType: 'Cash Withdrawal', details: { total: 9000 } };
  const alt = agents.alternativeFor(db, r, cspA, c => cashMap[c.id] || 0);
  assert.equal(alt.csp.id, 'FAR-OK');
});

test('an overdue held withdrawal gets a notice naming the alternative, sent once', () => {
  const held = { id: 'W9', targetCspId: 'A', customerName: 'Ramesh', serviceType: 'Cash Withdrawal', status: 'WAITING_FOR_CASH',
    createdAt: iso(NOW - 75 * 60000), details: { total: 9000, customerId: '9876543210' }, auditTrail: [] };
  const db = { csps: [cspA, { id: 'B', name: 'Nearby CSP', status: 'OPEN', coordinates: { lat: 28.5000, lng: 77.0950 } }],
    serviceRequests: [held], notifications: [] };
  const n1 = agents.notifyOverdue(db, NOW, () => 50000);
  const n2 = agents.notifyOverdue(db, NOW, () => 50000);
  assert.equal(n1, 1);
  assert.equal(n2, 0);
  assert.equal(held.alternativeCspId, 'B');
  assert.ok(db.notifications[0].message.includes('Nearby CSP'));
});
