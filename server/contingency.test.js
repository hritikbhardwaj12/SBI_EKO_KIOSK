// Tests for the closure contingency agent. Run: node --test contingency.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./contingency');
const { kmBetween } = require('./agents');

// Tuesday 8 Dec 2026, 11:00 IST (inside opening hours)
const NOW = Date.UTC(2026, 11, 8, 11, 0) - 5.5 * 3600 * 1000;
const min = m => new Date(NOW - m * 60000).toISOString();

const home = { id: 'HOME', name: 'Home CSP', status: 'OPEN', statusReason: null, holidays: [], coordinates: { lat: 28.4947, lng: 77.0892 }, address: 'Sector 14', operatorName: 'Asha', operatorPhone: '+91 90000 00001', lastSeenAt: min(5) };
const near = { id: 'NEAR', name: 'Near CSP', status: 'OPEN', address: 'Sector 15', operatorName: 'Ravi', operatorPhone: '+91 90000 00002', operatingHours: '09:00 AM – 07:00 PM', operatingDays: 'Monday – Saturday', coordinates: { lat: 28.4960, lng: 77.0900 } };
const far = { id: 'FAR', name: 'Far CSP', status: 'OPEN', address: 'Sector 40', operatorName: 'Meena', operatorPhone: '+91 90000 00003', coordinates: { lat: 28.5300, lng: 77.1300 } };
const closedOne = { id: 'CLOSED1', name: 'Closed one', status: 'OPEN', coordinates: { lat: 28.4950, lng: 77.0895 } };

const pending = (id, csp, type = 'Cash Deposit', amount = 5000, createdMin = 20) => ({
  id, targetCspId: csp, customerName: 'Ramesh Kumar', serviceType: type, status: 'PENDING_OPERATOR_VERIFICATION',
  createdAt: min(createdMin), details: { total: amount, customerId: '9000000001', accountNo: '123456789012' }, auditTrail: []
});
const freeCash = () => 50000;
const notes = () => { const out = []; return { out, notify: (db, n) => out.push(n) }; };
const db = (csps, serviceRequests, extra = {}) => Object.assign({ csps, serviceRequests, notifications: [], closureLog: [] }, extra);

// ---- Diagnosis: why is it closed? ----
test('a closed CSP with a stated reason is explained at once', () => {
  const csp = Object.assign({}, home, { status: 'TEMPORARILY_UNAVAILABLE', statusReason: 'Power cut in the building' });
  const d = C.diagnose(db([csp], []), csp, NOW);
  assert.equal(d.kind, 'CLOSED');
  assert.equal(d.explained, true);
  assert.equal(d.category, 'POWER');
});

test('a holiday today counts as a planned, explained closure', () => {
  const csp = Object.assign({}, home, { status: 'CLOSED', statusReason: null, holidays: ['2026-12-08'] });
  const d = C.diagnose(db([csp], []), csp, NOW);
  assert.equal(d.explained, true);
  assert.equal(d.category, 'PLANNED');
});

test('an open CSP whose operator has been silent for an hour during opening hours is "not online"', () => {
  const csp = Object.assign({}, home, { lastSeenAt: min(75) });
  const d = C.diagnose(db([csp], []), csp, NOW);
  assert.equal(d.kind, 'NOT_ONLINE');
  assert.equal(d.explained, false);
  assert.ok(d.offlineMin >= 60);
});

test('silence outside opening hours is not treated as a fault', () => {
  const csp = Object.assign({}, home, { lastSeenAt: min(600) });
  const night = NOW + 9 * 3600 * 1000; // 20:00 IST
  assert.equal(C.diagnose(db([csp], []), csp, night), null);
});

test('no reason and no long silence: nothing is wrong yet', () => {
  const csp = Object.assign({}, home, { status: 'CLOSED', statusReason: null });
  const d = C.diagnose(db([csp], []), csp, NOW);
  assert.equal(d.explained, false);
});

// ---- Running the agent: options and the one-hour rule ----
test('an unexplained closure offers the three choices only after the one-hour wait', () => {
  const csp = Object.assign({}, home, { status: 'CLOSED', statusReason: null, lastSeenAt: min(90) });
  const r = pending('R1', 'HOME');
  const store = db([csp, near, far], [r]);
  const { out, notify } = notes();
  // First pass starts the episode; nothing is offered yet
  C.runContingency(store, NOW, freeCash, kmBetween, notify);
  assert.equal(r.contingency, undefined);
  // An hour later the agent offers the choices
  C.runContingency(store, NOW + 61 * 60000, freeCash, kmBetween, notify);
  assert.equal(r.contingency.state, 'OFFERED');
  assert.equal(out.length, 1);
  assert.equal(out[0].type, 'CSP_CLOSED_OPTIONS');
  assert.ok(out[0].message.includes('Near CSP'));
});

test('an explained closure offers the choices immediately, with the reason', () => {
  const csp = Object.assign({}, home, { status: 'TEMPORARILY_UNAVAILABLE', statusReason: 'Network down' });
  const r = pending('R2', 'HOME');
  const { out, notify } = notes();
  C.runContingency(db([csp, near], [r]), NOW, freeCash, kmBetween, notify);
  assert.equal(r.contingency.state, 'OFFERED');
  assert.equal(r.contingency.cause, 'SYSTEM');
  assert.ok(out[0].message.includes('Network down'));
  assert.ok(out[0].message.includes('Recommended'));
});

test('the offer names only open CSPs, nearest first, with full details', () => {
  const csp = Object.assign({}, home, { status: 'CLOSED', statusReason: 'Staff leave' });
  const r = pending('R3', 'HOME');
  const store = db([csp, near, far, closedOne], [r]);
  store.csps.find(c => c.id === 'CLOSED1').status = 'CLOSED';
  const { notify } = notes();
  C.runContingency(store, NOW, freeCash, kmBetween, notify);
  const names = r.contingency.options.map(o => o.name);
  assert.deepEqual(names, ['Near CSP', 'Far CSP']);
  const first = r.contingency.options[0];
  assert.equal(first.address, 'Sector 15');
  assert.equal(first.phone, '+91 90000 00002');
  assert.equal(first.operatorName, 'Ravi');
});

test('a withdrawal is only offered to CSPs that can pay it now', () => {
  const csp = Object.assign({}, home, { status: 'CLOSED', statusReason: 'Staff leave' });
  const r = pending('R4', 'HOME', 'Cash Withdrawal', 20000);
  const cash = c => (c.id === 'NEAR' ? 1000 : 50000);
  const { notify } = notes();
  C.runContingency(db([csp, near, far], [r]), NOW, cash, kmBetween, notify);
  assert.deepEqual(r.contingency.options.map(o => o.name), ['Far CSP']);
});

// ---- The customer's choice ----
function offeredStore() {
  const csp = Object.assign({}, home, { status: 'CLOSED', statusReason: 'Power cut' });
  const r = pending('R5', 'HOME');
  const store = db([csp, near, far], [r]);
  const { out, notify } = notes();
  C.runContingency(store, NOW, freeCash, kmBetween, notify);
  return { store, r, out, notify };
}

test('MOVE reassigns the request and sends the full details of the new CSP', () => {
  const { store, r, out, notify } = offeredStore();
  const res = C.applyChoice(store, r, 'MOVE', 'NEAR', freeCash, NOW + 5 * 60000, notify, null);
  assert.equal(res.ok, true);
  assert.equal(r.targetCspId, 'NEAR');
  assert.equal(r.movedFrom, 'HOME');
  assert.equal(r.contingency.state, 'MOVED');
  const assigned = out.find(n => n.type === 'CSP_ASSIGNED');
  assert.ok(assigned);
  assert.ok(assigned.message.includes('Near CSP'));
  assert.ok(assigned.message.includes('Sector 15'));
  assert.ok(assigned.message.includes('+91 90000 00002'));
  assert.ok(assigned.message.includes('Ravi'));
  assert.ok(assigned.message.includes('09:00 AM'));
});

test('MOVE to a CSP that was not offered is refused', () => {
  const { store, r, notify } = offeredStore();
  const res = C.applyChoice(store, r, 'MOVE', 'CLOSED1', freeCash, NOW, notify, null);
  assert.equal(res.ok, false);
  assert.equal(r.targetCspId, 'HOME');
});

test('WAIT keeps the request at this CSP and promises a notice when it opens', () => {
  const { store, r, notify, out } = offeredStore();
  const res = C.applyChoice(store, r, 'WAIT', null, freeCash, NOW, notify, null);
  assert.equal(res.ok, true);
  assert.equal(r.targetCspId, 'HOME');
  assert.equal(r.contingency.state, 'WAITING');
  assert.ok(out.some(n => n.type === 'CSP_WAITING'));
});

test('CANCEL rejects the request and tells the customer', () => {
  const { store, r, notify, out } = offeredStore();
  const res = C.applyChoice(store, r, 'CANCEL', null, freeCash, NOW, notify, null);
  assert.equal(res.ok, true);
  assert.equal(r.status, 'REJECTED');
  assert.equal(r.cancelledByCustomer, true);
  assert.ok(out.some(n => n.type === 'REQUEST_CANCELLED'));
});

test('a choice can only be made once', () => {
  const { store, r, notify } = offeredStore();
  C.applyChoice(store, r, 'WAIT', null, freeCash, NOW, notify, null);
  const again = C.applyChoice(store, r, 'CANCEL', null, freeCash, NOW, notify, null);
  assert.equal(again.ok, false);
  assert.equal(r.status, 'PENDING_OPERATOR_VERIFICATION');
});

// ---- Learning and resolution ----
test('the recommendation follows this CSP\'s own closure history', () => {
  const past = [{ cspId: 'HOME', durationMin: 25, endedAt: min(60 * 24) }, { cspId: 'HOME', durationMin: 30, endedAt: min(60 * 48) }];
  assert.equal(C.recommendFor(db([home], [], { closureLog: past }), home, NOW).choice, 'WAIT');
  const long = [{ cspId: 'HOME', durationMin: 180, endedAt: min(60 * 24) }];
  assert.equal(C.recommendFor(db([home], [], { closureLog: long }), home, NOW).choice, 'MOVE');
  assert.equal(C.recommendFor(db([home], [], {}), home, NOW).choice, 'MOVE');
});

test('when the CSP opens again, waiting customers are told and the closure is logged', () => {
  const { store, r, notify, out } = offeredStore();
  C.applyChoice(store, r, 'WAIT', null, freeCash, NOW, notify, null);
  const open = Object.assign(store.csps.find(c => c.id === 'HOME'), { status: 'OPEN', statusReason: null });
  C.runContingency(store, NOW + 40 * 60000, freeCash, kmBetween, notify);
  assert.equal(r.contingency.state, 'RESOLVED');
  assert.ok(out.some(n => n.type === 'CSP_OPEN_AGAIN'));
  assert.equal(store.closureLog.length, 1); // the closure itself, with its length
  assert.ok(store.closureLog.some(e => e.durationMin === 40));
});
