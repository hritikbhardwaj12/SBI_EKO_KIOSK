/**
 * AI Form Assistant
 *
 * Three jobs, all advisory. Nothing here blocks a customer or changes a request.
 *  1. Customer: checks each field as it is typed and says what looks wrong (validateFields).
 *  2. Customer: fills the form from the customer's own last request of the same kind (autofillFor).
 *  3. Operator: compares the request with earlier transactions on the same account, and flags names,
 *     mobile numbers or accounts that do not match the record (historyCheck). The operator re-verifies.
 *
 * Rules and string matching only. No language model is used.
 */

const ACCOUNT_RE = /^\d{9,18}$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const NAME_MIN = 2;
const NAME_MATCH_MIN = 0.6;     // name similarity below this is a mismatch
const RTGS_MIN = 200000;        // the form's stated RTGS minimum
const NOTE_STEP = 100;          // cash withdrawals are normally in multiples of ₹100

const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const digits = s => String(s || '').replace(/\D/g, '');
const mask = s => { const d = digits(s); return d.length > 4 ? '…' + d.slice(-4) : d; };
const kindOf = serviceType => {
  const t = String(serviceType || '').toLowerCase();
  if (t.startsWith('cash deposit')) return 'deposit';
  if (t.startsWith('cash withdrawal')) return 'withdrawal';
  if (t.startsWith('money transfer')) return 'transfer';
  if (t.includes('account')) return 'account';
  return 'other';
};

// ---- name matching: "RAMESH K" matches "RAMESH KUMAR"; order and case do not matter ----
function nameTokens(name) {
  return String(name || '').toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter(Boolean);
}
function nameSimilarity(a, b) {
  const A = nameTokens(a), B = nameTokens(b);
  if (!A.length || !B.length) return 0;
  const used = new Set();
  let matches = 0;
  for (const x of A) {
    const j = B.findIndex((y, idx) => !used.has(idx) && (y === x || (x.length === 1 && y[0] === x) || (y.length === 1 && x[0] === y)));
    if (j >= 0) { used.add(j); matches++; }
  }
  return matches / Math.max(A.length, B.length);
}

// ---- 1. Field checks as the customer types ----
// Input is the form's own values. Returns a list of { field, severity, message }.
function validateFields(serviceType, details = {}, customerName = '') {
  const issues = [];
  const kind = kindOf(serviceType);
  const add = (field, severity, message) => issues.push({ field, severity, message });

  const name = String(customerName || '').trim();
  if (name && name.length < NAME_MIN) add('name', 'error', 'The name is too short.');
  if (name && /[^A-Za-z .'-]/.test(name)) add('name', 'error', 'The name should contain letters only.');
  if (name && nameTokens(name).length === 1) add('name', 'warning', 'Enter the full name as it is in the bank account.');

  const acc = details.accountNo || details.debitAccount;
  if (acc !== undefined && acc !== '' && (kind === 'deposit' || kind === 'withdrawal' || kind === 'transfer')) {
    const d = String(acc).replace(/\s/g, '');
    if (!/^\d+$/.test(d)) add('account', 'error', 'The account number should contain digits only.');
    else if (!ACCOUNT_RE.test(d)) add('account', 'error', 'The account number should be 9 to 18 digits.');
  }
  if (kind === 'transfer') {
    if (details.mode === 'RTGS' && !details.debitAccount) add('debitAccount', 'error', 'RTGS needs your SBI account number.');
    if (details.mode === 'RTGS' && Number(details.amount) > 0 && Number(details.amount) < RTGS_MIN) {
      add('amount', 'error', `RTGS needs at least ${inr(RTGS_MIN)}. Use NEFT for a smaller amount.`);
    }
    if (details.beneficiaryAccount && details.debitAccount &&
        digits(details.beneficiaryAccount) === digits(details.debitAccount)) {
      add('beneficiaryAccount', 'warning', 'The beneficiary account is the same as your account. Check it.');
    }
    if (details.beneficiaryAccount && !ACCOUNT_RE.test(digits(details.beneficiaryAccount))) {
      add('beneficiaryAccount', 'error', 'The beneficiary account should be 9 to 18 digits.');
    }
    if (details.ifsc && !IFSC_RE.test(String(details.ifsc).toUpperCase())) {
      add('ifsc', 'error', 'The IFSC should look like SBIN0001234: four letters, a 0, then six characters.');
    }
    if (!details.beneficiaryName) add('beneficiaryName', 'warning', 'Enter the beneficiary name.');
  }
  if (kind === 'deposit' || kind === 'withdrawal' || kind === 'transfer') {
    const amount = Number(details.amount || details.total || 0);
    if (details.amount !== undefined && details.amount !== '' && !(amount > 0)) {
      add('amount', 'error', 'Enter an amount greater than zero.');
    }
    if (kind === 'withdrawal' && amount > 0 && amount % NOTE_STEP !== 0) {
      add('amount', 'warning', `Withdrawals are usually in multiples of ${inr(NOTE_STEP)}. Check the amount.`);
    }
  }
  return issues;
}

// ---- Learned from the customer's own history: an amount far above their usual one ----
// Needs at least 3 earlier requests of the same kind on this mobile number. Warns, never blocks.
const USUAL_FACTOR = 3;
function usualAmountCheck(db, mobile, serviceType, amount) {
  const kind = kindOf(serviceType);
  if (!mobile || !(amount > 0) || !['deposit', 'withdrawal', 'transfer'].includes(kind)) return null;
  const past = (db.serviceRequests || [])
    .filter(r => r.details && r.details.customerId === mobile && kindOf(r.serviceType) === kind && r.status !== 'REJECTED')
    .map(r => Number((r.details.total || r.details.amount) || 0))
    .filter(x => x > 0);
  if (past.length < 3) return null;
  const s = past.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  const med = s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  if (amount > USUAL_FACTOR * med) {
    return { field: 'amount', severity: 'warning',
      message: `This amount is much larger than your usual ${kind} of about ${inr(med)}. Check it before you continue.` };
  }
  return null;
}

// ---- 2. Autofill from the customer's own history (never another customer's data) ----
function autofillFor(db, mobile, serviceType) {
  const kind = kindOf(serviceType);
  const mine = (db.serviceRequests || [])
    .filter(r => r.details && r.details.customerId === mobile && r.status !== 'REJECTED')
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  if (!mine.length) return { found: false, fields: {}, note: 'No earlier requests on this mobile number yet.' };
  const same = mine.find(r => kindOf(r.serviceType) === kind) || mine[0];
  const d = same.details || {};
  const fields = {};
  if (same.customerName && same.customerName !== 'Customer') fields.name = same.customerName;
  if (d.accountNo) fields.accountNo = d.accountNo;
  if (d.debitAccount) fields.debitAccount = d.debitAccount;
  if (d.beneficiaryName) fields.beneficiaryName = d.beneficiaryName;
  if (d.beneficiaryBank) fields.beneficiaryBank = d.beneficiaryBank;
  if (d.ifsc) fields.ifsc = d.ifsc;
  if (d.beneficiaryAccount) fields.beneficiaryAccount = d.beneficiaryAccount;
  if (d.address) fields.address = d.address;
  return {
    found: true,
    fromRequest: same.id,
    fromServiceType: same.serviceType,
    fields,
    // Last amount is shown as a hint only; the customer types the amount
    lastAmount: Number(d.total || d.amount || 0) || null,
    note: `Filled from your last ${same.serviceType} request.`
  };
}

// ---- 3. Operator: check this request against earlier transactions on the same account ----
function accountOf(r) {
  const d = r.details || {};
  return digits(d.accountNo || d.debitAccount || '');
}
function historyCheck(db, request) {
  const issues = [];
  const acc = accountOf(request);
  const mobile = (request.details && request.details.customerId) || null;
  const others = (db.serviceRequests || []).filter(r => r.id !== request.id && r.status !== 'REJECTED');

  if (acc) {
    const sameAcc = others.filter(r => accountOf(r) === acc);
    if (!sameAcc.length) {
      issues.push({ kind: 'NEW_ACCOUNT', severity: 'info', message: `No earlier transaction on account ${mask(acc)}. Verify the details on the form.` });
    }
    const typos = sameAcc.filter(r => nameDiff(r.customerName, request.customerName) === 'TYPO');
    if (typos.length) {
      const names = [...new Set(typos.map(r => r.customerName))].join(', ');
      issues.push({ kind: 'NAME_TYPO', field: 'name', severity: 'warning',
        message: `The name "${request.customerName}" differs by a letter or two from the earlier record "${names}" on account ${mask(acc)}. Possible typo, check the spelling.` });
    }
    const wrongName = sameAcc.filter(r => nameDiff(r.customerName, request.customerName) === 'DIFFERENT');
    if (wrongName.length) {
      const names = [...new Set(wrongName.map(r => r.customerName))].join(', ');
      issues.push({ kind: 'NAME_MISMATCH', field: 'name', severity: 'warning',
        message: `Account ${mask(acc)} was used before under the name ${names}. This request says "${request.customerName}". Re-verify the account holder.` });
    }
    const wrongMobile = sameAcc.filter(r => mobile && r.details && r.details.customerId && r.details.customerId !== mobile);
    if (wrongMobile.length) {
      issues.push({ kind: 'MOBILE_MISMATCH', field: 'mobile', severity: 'warning',
        message: `Account ${mask(acc)} was used before from a different mobile number. Re-verify the customer's mobile.` });
    }
  }
  if (mobile) {
    const sameMobile = others.filter(r => r.details && r.details.customerId === mobile);
    const otherNames = [...new Set(sameMobile.filter(r => nameSimilarity(r.customerName, request.customerName) < NAME_MATCH_MIN).map(r => r.customerName))];
    if (otherNames.length) {
      issues.push({ kind: 'MOBILE_NAME_MISMATCH', field: 'name', severity: 'warning',
        message: `This mobile number was used before with the name ${otherNames.join(', ')}. This request says "${request.customerName}". Re-verify the customer.` });
    }
  }
  const worst = issues.some(i => i.severity === 'warning') ? 'CHECK' : 'OK';
  return { status: worst, accountMasked: acc ? mask(acc) : null, issues, comparison: compareWithRecord(db, request) };
}

// ---- Typos: one or two letters different in the same word (e.g. BHADWAJ / BHARDWAJ) ----
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[m][n];
}
// SAME: equal (ignoring case, spacing and initials). TYPO: same words but a letter or two differs. DIFFERENT: otherwise.
function nameDiff(current, previous) {
  const A = nameTokens(current), B = nameTokens(previous);
  if (!A.length || !B.length) return 'DIFFERENT';
  if (nameSimilarity(current, previous) === 1) return 'SAME';
  if (A.length === B.length && A.every((x, i) => x === B[i] || (x.length >= 4 && B[i].length >= 4 && levenshtein(x, B[i]) <= 2))) return 'TYPO';
  return 'DIFFERENT';
}

// The same kind of request, this customer's most recent one (never another customer's data)
function latestOwnOfKind(db, mobile, serviceType) {
  const kind = kindOf(serviceType);
  return (db.serviceRequests || [])
    .filter(r => r.details && r.details.customerId === mobile && r.status !== 'REJECTED' && kindOf(r.serviceType) === kind && r.customerName !== 'Customer')
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] || null;
}

// ---- Customer: compare what they are typing with their own earlier request, and point at the field ----
// Returns issues with field keys: 'name' or 'accountNo'. The form maps these keys to its inputs.
function checkAgainstOwnHistory(db, mobile, serviceType, typed = {}) {
  const prev = latestOwnOfKind(db, mobile, serviceType);
  if (!prev) return [];
  const issues = [];
  const prevName = prev.customerName || '';
  const typedName = String(typed.name || '').trim();
  if (typedName) {
    const diff = nameDiff(typedName, prevName);
    if (diff === 'TYPO') {
      issues.push({ field: 'name', severity: 'warning',
        message: `Check the spelling of the name. Your earlier request says "${prevName}", and this one says "${typedName}".` });
    } else if (diff === 'DIFFERENT') {
      issues.push({ field: 'name', severity: 'warning',
        message: `This name is different from your earlier request, which says "${prevName}". Check it is the account holder's name.` });
    }
  }
  const prevAcc = digits(prev.details && (prev.details.accountNo || prev.details.debitAccount));
  const typedAcc = digits(typed.accountNo);
  if (prevAcc && typedAcc && typedAcc !== prevAcc) {
    issues.push({ field: 'accountNo', severity: 'warning',
      message: `This account number is different from your earlier request, which ends ${mask(prevAcc)}. Check the account number.` });
  }
  return issues;
}

// ---- Operator: the request against the most recent earlier record, field by field, for highlighting ----
function compareWithRecord(db, request) {
  const acc = accountOf(request);
  const mobile = (request.details && request.details.customerId) || null;
  const others = (db.serviceRequests || []).filter(r => r.id !== request.id && r.status !== 'REJECTED')
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const byAcc = acc ? others.find(r => accountOf(r) === acc) : null;
  const byMobile = mobile ? others.find(r => r.details && r.details.customerId === mobile) : null;
  const rows = [];
  const nameRef = byAcc || byMobile;
  if (nameRef) {
    const diff = nameDiff(request.customerName, nameRef.customerName);
    rows.push({ field: 'Name', current: request.customerName, previous: nameRef.customerName, match: diff === 'SAME', note: diff === 'TYPO' ? 'Possible typo' : null });
  }
  if (byMobile && acc) {
    const prevAcc = accountOf(byMobile);
    if (prevAcc) rows.push({ field: 'Account number', current: acc, previous: prevAcc, match: acc === prevAcc, note: acc === prevAcc ? null : 'Different from this mobile number\'s earlier account' });
  }
  return rows;
}

module.exports = { validateFields, autofillFor, historyCheck, usualAmountCheck, checkAgainstOwnHistory, compareWithRecord, nameDiff, levenshtein, nameSimilarity, kindOf, mask, NAME_MATCH_MIN };
