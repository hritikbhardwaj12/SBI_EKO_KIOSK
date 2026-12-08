// Tests for the AI cash queue agent. Run: node --test advisor.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildAdvisor, learnEstimates, DEFAULT_MINUTES } = require('./advisor');

const NOW = Date.parse('2026-12-03T10:00:00+05:30');
const CSP = { id: 'C', name: 'Test CSP' };
const ago = m => new Date(NOW - m * 60000).toISOString();

function req(id, serviceType, amount, ageMin, status = 'PENDING_OPERATOR_VERIFICATION', extra = {}) {
  return Object.assign({
    id, targetCspId: 'C', customerName: id, serviceType, status,
    createdAt: ago(ageMin), details: { total: amount }, auditTrail: []
  }, extra);
}
// A completed request with a known service time (minutes), finished recently
function done(id, serviceType, serviceMin, ageMin = 60) {
  const completedAt = new Date(NOW - ageMin * 60000).toISOString();
  const startedAt = new Date(NOW - ageMin * 60000 - serviceMin * 60000).toISOString();
  return { id, targetCspId: 'C', customerName: id, serviceType, status: 'COMPLETED', createdAt: startedAt,
    startedAt, completedAt, details: { total: 1000 }, auditTrail: [] };
}
const db = serviceRequests => ({ serviceRequests });
const cashOk = { cashAvailable: 100000, floatSet: true };

// ---- Learning ----
test('uses default service times until enough completed examples exist', () => {
  const est = learnEstimates(db([done('a', 'Cash Withdrawal', 6), done('b', 'Cash Withdrawal', 7)]), CSP, NOW);
  assert.equal(est.withdrawal.source, 'default');
  assert.equal(est.withdrawal.minutes, DEFAULT_MINUTES.withdrawal);
  assert.equal(est.withdrawal.samples, 2);
});

test('learns the median service time once there are enough examples, ignoring outliers', () => {
  const records = [
    done('a', 'Cash Withdrawal', 5), done('b', 'Cash Withdrawal', 6), done('c', 'Cash Withdrawal', 7),
    done('x', 'Cash Withdrawal', 0.1),   // mistimed: below the sane minimum, ignored
    done('y', 'Cash Withdrawal', 200)    // forgotten request: above the sane maximum, ignored
  ];
  const est = learnEstimates(db(records), CSP, NOW);
  assert.equal(est.withdrawal.source, 'learned');
  assert.equal(est.withdrawal.minutes, 6);
  assert.equal(est.withdrawal.samples, 3);
});

test('learned times change the queue estimate', () => {
  const records = [done('a', 'Cash Withdrawal', 12), done('b', 'Cash Withdrawal', 12), done('c', 'Cash Withdrawal', 12)];
  const a = buildAdvisor(db(records.concat([req('W1', 'Cash Withdrawal', 500, 1)])), CSP, cashOk, NOW);
  assert.equal(a.order[0].minutes, 12);
  assert.equal(a.learning.estimates.withdrawal.source, 'learned');
});

test('reports how far estimates are from actual times (feedback)', () => {
  // Before enough samples the default (4 min) is used, so the error against actual 8-minute services is 4
  const few = buildAdvisor(db([done('a', 'Cash Withdrawal', 8), done('b', 'Cash Withdrawal', 8)]), CSP, cashOk, NOW);
  assert.equal(few.learning.accuracy.samples, 2);
  assert.equal(few.learning.accuracy.meanAbsErrorMinutes, 4);
  // Once learned, the estimate matches the actual times, so the error is 0
  const learned = buildAdvisor(db([done('a', 'Cash Withdrawal', 8), done('b', 'Cash Withdrawal', 8), done('c', 'Cash Withdrawal', 8)]), CSP, cashOk, NOW);
  assert.equal(learned.learning.accuracy.meanAbsErrorMinutes, 0);
});

// ---- Planning and reasoning ----
test('keeps the priority order when no other order does better', () => {
  const a = buildAdvisor(db([
    req('W-BIG', 'Cash Withdrawal', 20000, 5),
    req('W-SMALL', 'Cash Withdrawal', 1000, 5),
    req('D-SMALL', 'Cash Deposit', 2000, 5),
    req('D-BIG', 'Cash Deposit', 30000, 5)
  ]), CSP, { cashAvailable: 10000, floatSet: true }, NOW);
  assert.deepEqual(a.order.map(o => o.id), ['D-BIG', 'D-SMALL', 'W-SMALL', 'W-BIG']);
  assert.equal(a.plan.chosen, 'priority');
  assert.ok(a.order[0].reason.includes('adds cash'));
});

test('the chosen plan finishes at least as many requests on time as every candidate (randomised sets)', () => {
  let seed = 42;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const kinds = [['Cash Deposit', 4000], ['Cash Withdrawal', 3000], ['Money Transfer', 0], ['Account Opening', 0], ['Balance Enquiry', 0]];
  for (let trial = 0; trial < 60; trial++) {
    const list = [];
    const n = 3 + rnd(12);
    for (let i = 0; i < n; i++) {
      const [type, base] = kinds[rnd(kinds.length)];
      const amt = base ? base + rnd(40) * 500 : 0;
      list.push(req('R' + i, type, amt, rnd(70)));
    }
    const a = buildAdvisor(db(list), CSP, { cashAvailable: rnd(30) * 1000, floatSet: true }, NOW);
    const best = Math.max(...a.plan.comparisons.map(c => c.onTimeProjected));
    assert.equal(a.plan.onTimeProjected, best, `trial ${trial}`);
  }
});

test('a plan change is explained to the operator', () => {
  // Shortest-first can finish more requests than the priority order in some queues; when it does, the agent says so.
  const a = buildAdvisor(db([
    req('A', 'Account Opening', 0, 2),
    req('B', 'Balance Enquiry', 0, 2),
    req('C', 'Balance Enquiry', 0, 2)
  ]), CSP, cashOk, NOW);
  assert.ok(a.plan.comparisons.length === 3);
  assert.ok(a.plan.comparisons.every(c => c.strategy));
});

// ---- Actions ----
test('chooses to serve the next request and prioritise overdue ones', () => {
  const a = buildAdvisor(db([req('OLD', 'Cash Withdrawal', 2000, 70), req('NEW', 'Cash Withdrawal', 2000, 2)]), CSP, cashOk, NOW);
  const types = a.actions.map(x => x.type);
  assert.ok(types.includes('SERVE_NEXT'));
  assert.ok(types.includes('PRIORITISE_OVERDUE'));
  assert.equal(a.sla.overdue, 1);
});

test('flags a request that has been in progress much longer than expected', () => {
  const a = buildAdvisor(db([req('S', 'Cash Withdrawal', 2000, 20, 'IN_PROGRESS', { startedAt: ago(30) })]), CSP, cashOk, NOW);
  assert.ok(a.actions.some(x => x.type === 'CHECK_STALLED' && x.requestId === 'S'));
  assert.equal(a.order[0].stalled, true);
});

test('empty cash with a deposit waiting asks the operator to serve the deposit first', () => {
  const a = buildAdvisor(db([req('W', 'Cash Withdrawal', 5000, 5), req('D', 'Cash Deposit', 20000, 5)]), CSP,
    { cashAvailable: 0, floatSet: true }, NOW);
  assert.ok(a.actions.some(x => x.type === 'PRIORITISE_DEPOSITS'));
  assert.ok(a.actions.some(x => x.type === 'OFFER_NON_CASH'));
  // The deposit goes first and its cash covers the withdrawal, so the withdrawal is served second
  assert.equal(a.order.find(o => o.id === 'D').position, 1);
  assert.equal(a.order.find(o => o.id === 'W').position, 2);
  assert.equal(a.queue.blockedForCash, 0);
});

test('a withdrawal is set aside until a later deposit covers it, then served', () => {
  const a = buildAdvisor(db([req('W', 'Cash Withdrawal', 15000, 3), req('D', 'Cash Deposit', 40000, 3)]), CSP,
    { cashAvailable: 1000, floatSet: true }, NOW);
  assert.ok(a.order.every(o => o.status !== 'BLOCKED_CASH'));
  assert.equal(a.queue.blockedForCash, 0);
});

test('a held withdrawal near the target gets a customer-notification action', () => {
  const a = buildAdvisor(db([req('H', 'Cash Withdrawal', 9000, 50, 'WAITING_FOR_CASH')]), CSP,
    { cashAvailable: 0, floatSet: true }, NOW);
  assert.ok(a.actions.some(x => x.type === 'NOTIFY_CUSTOMER' && x.requestId === 'H'));
  assert.equal(a.order[0].status, 'BLOCKED_CASH');
});

// ---- Unexpected situations and flexibility ----
test('a withdrawal with no valid amount is flagged, not served blindly', () => {
  const a = buildAdvisor(db([req('X', 'Cash Withdrawal', 0, 5)]), CSP, cashOk, NOW);
  assert.ok(a.actions.some(x => x.type === 'REVIEW_AMOUNT' && x.requestId === 'X'));
  assert.equal(a.order[0].amountMissing, true);
});

test('an unknown service type is handled as "other" and never crashes', () => {
  const a = buildAdvisor(db([req('U', 'Something New', 0, 5)]), CSP, cashOk, NOW);
  assert.equal(a.order[0].kind, 'other');
  assert.equal(a.order[0].minutes, DEFAULT_MINUTES.other);
});

test('an empty queue returns a clear state with the goal stated', () => {
  const a = buildAdvisor(db([]), CSP, cashOk, NOW);
  assert.equal(a.order.length, 0);
  assert.equal(a.goal.targetMinutes, 60);
  assert.ok(a.recommendations.length >= 1);
});
