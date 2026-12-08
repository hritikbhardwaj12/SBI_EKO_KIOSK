// Tests for the AI form assistant. Run: node --test form_assist.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateFields, autofillFor, historyCheck, nameSimilarity } = require('./form_assist');

const req = (id, serviceType, customerName, details, status = 'COMPLETED') =>
  ({ id, serviceType, customerName, status, createdAt: new Date().toISOString(), details });
const fields = issues => issues.map(i => i.field + ':' + i.severity);

// ---- names ----
test('names match regardless of case, order and initials', () => {
  assert.equal(nameSimilarity('Ramesh Kumar', 'KUMAR ramesh'), 1);
  assert.equal(nameSimilarity('Ramesh K', 'Ramesh Kumar') >= 0.6, true);
  assert.ok(nameSimilarity('Ramesh Kumar', 'Rahul Sharma') < 0.6);
});

// ---- field checks ----
test('a valid deposit form has no errors', () => {
  const issues = validateFields('Cash Deposit', { accountNo: '123456789012', amount: 5000 }, 'Ramesh Kumar');
  assert.equal(issues.filter(i => i.severity === 'error').length, 0);
});

test('account numbers must be digits only and 9 to 18 long', () => {
  assert.ok(fields(validateFields('Cash Withdrawal', { accountNo: '12AB5678', amount: 500 }, 'Ramesh Kumar')).includes('account:error'));
  assert.ok(fields(validateFields('Cash Withdrawal', { accountNo: '12345', amount: 500 }, 'Ramesh Kumar')).includes('account:error'));
  assert.equal(validateFields('Cash Withdrawal', { accountNo: '1234567890', amount: 500 }, 'Ramesh Kumar').filter(i => i.field === 'account').length, 0);
});

test('a withdrawal that is not in multiples of ₹100 gets a warning', () => {
  const issues = validateFields('Cash Withdrawal', { accountNo: '123456789012', amount: 1550 }, 'Ramesh Kumar');
  assert.ok(issues.some(i => i.field === 'amount' && i.severity === 'warning'));
});

test('RTGS below the stated minimum is an error, NEFT is not', () => {
  const rtgs = validateFields('Money Transfer (RTGS)', { mode: 'RTGS', amount: 150000, debitAccount: '123456789012', beneficiaryAccount: '998877665544' }, 'Ramesh');
  assert.ok(rtgs.some(i => i.field === 'amount' && i.severity === 'error'));
  const neft = validateFields('Money Transfer (NEFT)', { mode: 'NEFT', amount: 150000, beneficiaryAccount: '998877665544', ifsc: 'SBIN0001234', beneficiaryName: 'A B' }, 'Ramesh');
  assert.equal(neft.filter(i => i.severity === 'error').length, 0);
});

test('an IFSC that does not look right is an error', () => {
  const issues = validateFields('Money Transfer (NEFT)', { mode: 'NEFT', amount: 5000, ifsc: 'SBI1234', beneficiaryAccount: '998877665544', beneficiaryName: 'A B' }, 'Ramesh');
  assert.ok(issues.some(i => i.field === 'ifsc' && i.severity === 'error'));
});

test('a beneficiary account equal to the sender account is flagged', () => {
  const issues = validateFields('Money Transfer (NEFT)', { mode: 'NEFT', amount: 5000, debitAccount: '123456789012', beneficiaryAccount: '123456789012', ifsc: 'SBIN0001234', beneficiaryName: 'A B' }, 'Ramesh');
  assert.ok(issues.some(i => i.field === 'beneficiaryAccount' && i.severity === 'warning'));
});

test('a single-word name gets a warning, a name with digits gets an error', () => {
  assert.ok(validateFields('Cash Deposit', { accountNo: '123456789012', amount: 100 }, 'Ramesh').some(i => i.field === 'name' && i.severity === 'warning'));
  assert.ok(validateFields('Cash Deposit', { accountNo: '123456789012', amount: 100 }, 'Ramesh 2').some(i => i.field === 'name' && i.severity === 'error'));
});

// ---- autofill ----
test('autofill uses only the customer\'s own last request of the same kind', () => {
  const db = { serviceRequests: [
    req('R1', 'Cash Withdrawal', 'Ramesh Kumar', { customerId: '9876543210', accountNo: '111122223333', total: 2000 }),
    req('R2', 'Money Transfer (NEFT)', 'Ramesh Kumar', { customerId: '9876543210', debitAccount: '111122223333', beneficiaryName: 'Sita', ifsc: 'SBIN0001234', beneficiaryAccount: '556677885544', total: 9000 }),
    req('R3', 'Cash Withdrawal', 'Other Person', { customerId: '9000000000', accountNo: '999988887777', total: 500 })
  ]};
  const a = autofillFor(db, '9876543210', 'Cash Withdrawal');
  assert.equal(a.found, true);
  assert.equal(a.fromRequest, 'R1');
  assert.equal(a.fields.accountNo, '111122223333');
  assert.equal(a.fields.name, 'Ramesh Kumar');
  assert.equal(a.lastAmount, 2000);
  // Another customer's data is never returned
  assert.ok(!JSON.stringify(a).includes('999988887777'));
  assert.ok(!JSON.stringify(a).includes('Other Person'));
});

test('autofill for a customer with no history says so, and fills nothing', () => {
  const a = autofillFor({ serviceRequests: [] }, '9876543210', 'Cash Deposit');
  assert.equal(a.found, false);
  assert.deepEqual(a.fields, {});
});

// ---- operator history check ----
test('a new account is reported as new, with no warning', () => {
  const r = req('N1', 'Cash Deposit', 'Ramesh Kumar', { customerId: '9876543210', accountNo: '123456789012' }, 'PENDING_OPERATOR_VERIFICATION');
  const c = historyCheck({ serviceRequests: [r] }, r);
  assert.equal(c.status, 'OK');
  assert.equal(c.issues[0].kind, 'NEW_ACCOUNT');
});

test('a name that differs from the account record is flagged for re-verification', () => {
  const earlier = req('E1', 'Cash Deposit', 'Ramesh Kumar', { customerId: '9876543210', accountNo: '123456789012' });
  const now = req('N2', 'Cash Withdrawal', 'Rahul Sharma', { customerId: '9876543210', accountNo: '123456789012' }, 'PENDING_OPERATOR_VERIFICATION');
  const c = historyCheck({ serviceRequests: [earlier, now] }, now);
  assert.equal(c.status, 'CHECK');
  assert.ok(c.issues.some(i => i.kind === 'NAME_MISMATCH'));
  assert.ok(!c.issues.some(i => i.message.includes('123456789012')), 'the full account number must not be shown');
});

test('a different mobile number on the same account is flagged', () => {
  const earlier = req('E2', 'Cash Deposit', 'Ramesh Kumar', { customerId: '9111111111', accountNo: '123456789012' });
  const now = req('N3', 'Cash Withdrawal', 'Ramesh Kumar', { customerId: '9222222222', accountNo: '123456789012' }, 'PENDING_OPERATOR_VERIFICATION');
  const c = historyCheck({ serviceRequests: [earlier, now] }, now);
  assert.ok(c.issues.some(i => i.kind === 'MOBILE_MISMATCH'));
});

test('a mobile number used earlier with another name is flagged', () => {
  const earlier = req('E3', 'Cash Deposit', 'Sita Devi', { customerId: '9333333333', accountNo: '555555555555' });
  const now = req('N4', 'Cash Withdrawal', 'Ramesh Kumar', { customerId: '9333333333', accountNo: '123456789012' }, 'PENDING_OPERATOR_VERIFICATION');
  const c = historyCheck({ serviceRequests: [earlier, now] }, now);
  assert.ok(c.issues.some(i => i.kind === 'MOBILE_NAME_MISMATCH'));
});

test('a matching account, name and mobile gives OK', () => {
  const earlier = req('E4', 'Cash Deposit', 'Ramesh Kumar', { customerId: '9876543210', accountNo: '123456789012' });
  const now = req('N5', 'Cash Withdrawal', 'Ramesh K', { customerId: '9876543210', accountNo: '123456789012' }, 'PENDING_OPERATOR_VERIFICATION');
  const c = historyCheck({ serviceRequests: [earlier, now] }, now);
  assert.equal(c.status, 'OK');
  assert.equal(c.issues.length, 0);
});

// ---- Typos and own-history comparison (the case where the typed name and account differ from the record) ----
const { checkAgainstOwnHistory, compareWithRecord, nameDiff } = require('./form_assist');
test('a one-letter name typo is a TYPO, not a different person', () => {
  assert.equal(nameDiff('Test Persn', 'Test Person'), 'TYPO');
  assert.equal(nameDiff('test person', 'Test Person'), 'SAME');
  assert.equal(nameDiff('Other Person', 'Test Person'), 'DIFFERENT');
});

test('the customer is pointed at the name and account fields that differ from their last request', () => {
  const db = { serviceRequests: [
    req('P1', 'Cash Deposit', 'Test Person', { customerId: '9876500001', accountNo: '123456789012', total: 5000 }, 'COMPLETED')
  ]};
  const issues = checkAgainstOwnHistory(db, '9876500001', 'Cash Deposit', { name: 'Test Persn', accountNo: '123456789013' });
  const fields = issues.map(i => i.field);
  assert.ok(fields.includes('name'));
  assert.ok(fields.includes('accountNo'));
  assert.ok(issues.find(i => i.field === 'name').message.includes('Test Person'));
});

test('exactly matching details give no own-history issues', () => {
  const db = { serviceRequests: [
    req('P2', 'Cash Deposit', 'Test Person', { customerId: '9876500001', accountNo: '123456789012', total: 5000 }, 'COMPLETED')
  ]};
  assert.equal(checkAgainstOwnHistory(db, '9876500001', 'Cash Deposit', { name: 'Test Person', accountNo: '123456789012' }).length, 0);
});

test('the operator sees a field-by-field comparison with the typo and the account difference', () => {
  const earlier = req('E9', 'Cash Deposit', 'Test Person', { customerId: '9876500001', accountNo: '123456789012', total: 5000 }, 'COMPLETED');
  const now = req('N9', 'Cash Deposit', 'Test Persn', { customerId: '9876500001', accountNo: '123456789013', total: 10000 }, 'PENDING_OPERATOR_VERIFICATION');
  const rows = compareWithRecord({ serviceRequests: [earlier, now] }, now);
  const name = rows.find(r => r.field === 'Name');
  assert.equal(name.match, false);
  assert.equal(name.note, 'Possible typo');
  const acc = rows.find(r => r.field === 'Account number');
  assert.equal(acc.match, false);
});
