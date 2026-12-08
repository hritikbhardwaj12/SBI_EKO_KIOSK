// Shared SBI-style Deposit / Pay-in slip renderer (used by customer.html and operator.html)
(function () {
  const DENOMS = [500, 200, 100, 50, 20, 10, 5];

  // Labels come from the customer page's translations (T) when it is loaded; otherwise the English text is used
  function L(key, en) { return typeof T === 'function' ? T(key) : en; }

  function inr(n) { return Number(n || 0).toLocaleString('en-IN'); }

  function boxes(text, count) {
    const chars = String(text || '').replace(/\D/g, '').padEnd(count, ' ').slice(0, count).split('');
    return '<div class="sl-boxes">' + chars.map(c => `<span>${c.trim()}</span>`).join('') + '</div>';
  }

  // Total of notes + coins from a notes map {500: 2, 100: 3} and coins rupee value
  function calcTotal(notes, coins) {
    let t = Number(coins || 0);
    DENOMS.forEach(d => { t += d * Number((notes || {})[d] || 0); });
    return t;
  }

  // req: service request object, csp: CSP object (optional)
  function renderDepositSlip(req, csp) {
    const d = req.details || {};
    const notes = d.notes || {};
    const total = d.total != null ? d.total : calcTotal(notes, d.coins);
    const dt = new Date(req.createdAt || Date.now());
    const dateStr = dt.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const rows = DENOMS.map(n => {
      const c = Number(notes[n] || 0);
      return `<tr><td>${n} x</td><td>${c || ''}</td><td class="r">${c ? inr(n * c) : ''}</td></tr>`;
    }).join('');
    const coins = Number(d.coins || 0);
    return `
<div class="sl-slip">
  <div class="sl-title">${L('sl_deposit_title', 'DEPOSIT / PAY IN SLIP')}</div>
  <div class="sl-head">
    <div class="sl-bank"><span class="sl-logo"></span><b>${L('sl_bank', 'State Bank of India')}</b></div>
    <div class="sl-date">${L('sl_date', 'Date:')} <b>${dateStr}</b></div>
  </div>
  <div class="sl-line"><b>${L('sl_branch', 'Branch :')}</b> ${csp ? csp.name : ''}</div>
  <div class="sl-small">${L('sl_acc_no', 'SB/CA/RD/OD/CC/TL/DL A/c No./Credit Card No.')}</div>
  ${boxes(d.accountNo, 15)}
  <div class="sl-line"><b>${L('sl_name', 'Name')}</b> <span class="sl-fill">${req.customerName || ''}</span></div>
  <div class="sl-line"><b>${L('sl_mobile', 'Tel. No./Mobile No.')}</b> <span class="sl-fill">${req.customerPhone || ''}</span></div>
  <div class="sl-line"><b>${L('sl_amount', 'Amount')}</b> <span class="sl-amt">&#8377; ${inr(total)}</span></div>

  <table class="sl-tbl">
    <tr class="sl-dark"><td colspan="3">${L('sl_cash_deposit', 'CASH DEPOSIT')}</td></tr>
    <tr class="sl-hd"><td>${L('sl_notes', 'Notes')}</td><td>${L('sl_no', 'No.')}</td><td class="r">&#8377;</td></tr>
    ${rows}
    <tr><td>${L('sl_coins', 'Coins')}</td><td></td><td class="r">${coins ? inr(coins) : ''}</td></tr>
    <tr class="sl-total"><td colspan="2" class="r">${L('sl_total', 'Total')}</td><td class="r">${inr(total)}</td></tr>
  </table>

  <div class="sl-foot">
    <div class="sl-box">${L('sl_txn_id', 'Transaction ID')}<br><b>${req.id}</b><br><small>${L('sl_swo', 'SWO / Passing Officer:')} ${csp ? csp.operatorName : ''}</small></div>
    <div class="sl-sign">${L('sl_depositor_sign', 'Signature of Depositor')}</div>
  </div>
  <div class="sl-tf">${L('sl_toll', 'SBI toll free, 24 Hours Call Centre No. 18004253800, 1800112211')}</div>
</div>`;
  }

  // Amount in words, Indian system (e.g. 125000 -> "One Lakh Twenty Five Thousand Rupees Only")
  function words(n) {
    n = Math.floor(Number(n) || 0);
    if (n === 0) return 'Zero Rupees Only';
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = x => x < 20 ? ones[x] : tens[Math.floor(x / 10)] + (x % 10 ? ' ' + ones[x % 10] : '');
    const three = x => (x >= 100 ? ones[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
    const parts = [];
    [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand']].forEach(([v, name]) => {
      if (n >= v) { parts.push(three(Math.floor(n / v)) + ' ' + name); n %= v; }
    });
    if (n > 0) parts.push(three(n));
    return parts.join(' ') + ' Rupees Only';
  }

  // SBI "Savings Bank Withdrawal" form
  function renderWithdrawSlip(req, csp) {
    const d = req.details || {};
    const dt = new Date(req.createdAt || Date.now());
    const dateStr = dt.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const amt = Number(d.amount || d.total || 0);
    return `
<div class="sl-slip">
  <div class="sl-title">${L('sl_withdraw_title', 'SAVINGS BANK WITHDRAWAL')}</div>
  <div class="sl-title" style="font-size:12px;font-weight:400">&#2348;&#2330;&#2340; &#2348;&#2376;&#2306;&#2325; &#2310;&#2361;&#2352;&#2339; &#2347;&#2377;&#2352;&#2381;&#2350;</div>
  <div class="sl-head">
    <div class="sl-bank"><span class="sl-logo"></span><b>${L('sl_sbi', 'SBI')}</b></div>
    <div class="sl-date">${L('sl_date', 'Date:')} <b>${dateStr}</b></div>
  </div>
  <div class="sl-line"><b>${L('sl_branch', 'Branch :')}</b> ${csp ? csp.name : ''}</div>
  <div class="sl-line"><b>${L('sl_holders', 'Name of the Account Holder(s):')}</b> <span class="sl-fill">${req.customerName || ''}</span></div>
  <div class="sl-small">${L('sl_acct_number', 'Account Number')}</div>
  ${boxes(d.accountNo, 15)}
  <div class="sl-small" style="margin-top:6px">${L('sl_not_cheque', 'THIS FORM IS NOT A CHEQUE. PAYABLE TO ACCOUNT HOLDER(S) ONLY.')}</div>
  <div class="sl-line"><b>${L('sl_pay_self', 'Please pay to self only. Rupees:')}</b> <span class="sl-fill" style="min-width:55%">${words(amt)}</span></div>
  <div class="sl-line">${L('sl_debit_self', 'And debit the amount to my above Savings Bank Account')} <span class="sl-amt">&#8377; ${inr(amt)}</span></div>
  <div class="sl-line"><b>${L('sl_mobile_no', 'Mobile No:')}</b> ${req.customerPhone || ''}</div>
  <div class="sl-foot">
    <div class="sl-box">${L('sl_txn_id', 'Transaction ID')}<br><b>${req.id}</b><br><small>${L('sl_passing', 'Passing Officer:')} ${csp ? csp.operatorName : ''}</small></div>
    <div class="sl-sign">${L('sl_holder_sign', 'Signature of the Account Holder(s)')}</div>
  </div>
  <div class="sl-tf">${L('sl_not_negot', 'Not negotiable. For office use: OVD Type / OVD No. to be filled by the operator.')}</div>
</div>`;
  }

  // Account opening application summary (documents are shown to the operator in person, never uploaded)
  function renderAccountSlip(req, csp) {
    const d = req.details || {};
    const dt = new Date(req.createdAt || Date.now());
    const dateStr = dt.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const row = (k, v) => `<tr><td style="width:42%"><b>${k}</b></td><td>${v || '-'}</td></tr>`;
    return `
<div class="sl-slip">
  <div class="sl-title">${L('sl_acct_title', 'ACCOUNT OPENING APPLICATION')}</div>
  <div class="sl-head">
    <div class="sl-bank"><span class="sl-logo"></span><b>${L('sl_bank', 'State Bank of India')}</b></div>
    <div class="sl-date">${L('sl_date', 'Date:')} <b>${dateStr}</b></div>
  </div>
  <div class="sl-line"><b>${L('sl_branch_csp', 'Branch / CSP :')}</b> ${csp ? csp.name : ''}</div>
  <table class="sl-tbl">
    <tr class="sl-dark"><td colspan="2">${L('sl_applicant', 'APPLICANT DETAILS')}</td></tr>
    ${row(L('sl_acct_type', 'Account type'), d.acctType)}
    ${row(L('sl_name', 'Name'), req.customerName)}
    ${row(L('sl_dob', 'Date of birth'), d.dob)}
    ${row(L('sl_mobile_otp', 'Mobile (OTP verified)'), req.customerPhone)}
    ${row(L('sl_email', 'Email'), d.email)}
    ${row(L('sl_address', 'Address'), d.address)}
    ${row(L('sl_nominee', 'Nominee'), d.nominee)}
    <tr class="sl-dark"><td colspan="2">${L('sl_kyc', 'KYC DOCUMENTS (originals to be shown to CSP)')}</td></tr>
    ${row(L('sl_id_proof', 'Identity proof'), (d.idType || '') + (d.idMasked ? ' &middot; ' + d.idMasked : ''))}
    ${row(L('sl_addr_proof', 'Address proof'), d.addrProof)}
    ${row(L('sl_pan', 'PAN / Form 60'), d.form60 ? L('sl_form60', 'Form 60 (no PAN)') : d.panMasked)}
    ${row(L('sl_photos', 'Photographs'), L('sl_photos_val', '1-2 passport size photos to be carried'))}
  </table>
  <div class="sl-foot">
    <div class="sl-box">${L('sl_app_id', 'Application ID')}<br><b>${req.id}</b><br><small>${L('sl_status_pending', 'Status: pending CSP verification')}<br>${L('sl_operator', 'Operator:')} ${csp ? csp.operatorName : ''}</small></div>
    <div class="sl-sign">${L('sl_sign_applicant', 'Signature of Applicant')}</div>
  </div>
  <div class="sl-tf">${L('sl_acct_foot', 'Account opens after the CSP operator verifies your original documents and biometric/KYC.')}</div>
</div>`;
  }

  function boxesAny(text, count) {
    const chars = String(text || '').toUpperCase().padEnd(count, ' ').slice(0, count).split('');
    return '<div class="sl-boxes">' + chars.map(c => `<span>${c.trim()}</span>`).join('') + '</div>';
  }

  // SBI "Application for RTGS / NEFT Remittance"
  function renderRemitSlip(req, csp) {
    const d = req.details || {};
    const dt = new Date(req.createdAt || Date.now());
    const dateStr = dt.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const amt = Number(d.amount || d.total || 0);
    const tick = on => `<span class="sl-tick">${on ? '&#10003;' : ''}</span>`;
    return `
<div class="sl-slip">
  <div class="sl-title">${L('sl_remit_title', 'Application for RTGS / NEFT Remittance')}</div>
  <div class="sl-head">
    <div class="sl-bank"><span class="sl-logo"></span><b>${L('sl_bank', 'State Bank of India')}</b></div>
    <div class="sl-date">${tick(d.mode === 'NEFT')} NEFT &nbsp; ${tick(d.mode === 'RTGS')} RTGS<br>${L('sl_date', 'Date:')} <b>${dateStr}</b></div>
  </div>
  <div class="sl-line"><b>${L('sl_branch', 'Branch :')}</b> ${csp ? csp.name : ''}</div>
  <div class="sl-line">${L('sl_remit_sum', 'Please remit the sum of')} <b>&#8377; ${inr(amt)}</b> (${words(amt)})</div>
  <div class="sl-line">${L('sl_by_debit', 'By debiting my account No.')} <span class="sl-fill" style="min-width:35%">${d.debitAccount || ''}</span> ${L('sl_by_way', 'by way of:')} <b>${d.payBy || ''}</b></div>
  <div class="sl-line"><b>${L('sl_ben_name', 'Name of Beneficiary')}</b> <span class="sl-fill">${d.beneficiaryName || ''}</span></div>
  <div class="sl-line"><b>${L('sl_ben_bank', 'Beneficiary Bank & Branch')}</b> <span class="sl-fill" style="min-width:50%">${d.beneficiaryBank || ''}</span></div>
  <div class="sl-small">${L('sl_ifsc', 'IFSC Code')}</div>
  ${boxesAny(d.ifsc, 11)}
  <div class="sl-small">${L('sl_ben_acc', 'Beneficiary Account Number')}</div>
  ${boxesAny(d.beneficiaryAccount, 18)}
  <table class="sl-tbl">
    <tr><td>${L('sl_remit_amt', 'Remittance Amount')}</td><td class="r">&#8377; ${inr(amt)}</td></tr>
    <tr><td>${L('sl_remit_charge', 'Remittance Charge')}</td><td class="r">${L('sl_charge_val', 'As applicable (CSP will confirm)')}</td></tr>
    <tr class="sl-total"><td>${L('sl_total_ex', 'Total (excluding charges)')}</td><td class="r">&#8377; ${inr(amt)}</td></tr>
  </table>
  <div class="sl-line"><b>${L('sl_applicant_name', 'Name of Applicant')}</b> <span class="sl-fill">${req.customerName || ''}</span></div>
  <div class="sl-line"><b>${L('sl_address', 'Address')}</b> <span class="sl-fill">${d.address || ''}</span></div>
  <div class="sl-line"><b>${L('sl_mobile_no2', 'Mobile No.')}</b> ${req.customerPhone || ''}</div>
  <div class="sl-foot">
    <div class="sl-box">${L('sl_txn_id', 'Transaction ID')}<br><b>${req.id}</b><br><small>${L('sl_utr', 'UTR No & Date: to be filled by CSP')}<br>${L('sl_passing', 'Passing Officer:')} ${csp ? csp.operatorName : ''}</small></div>
    <div class="sl-sign">${L('sl_sign_customer', 'Signature of Customer / Applicant')}</div>
  </div>
  <div class="sl-tf">${L('sl_tc', 'I have read and understood the T&C of RTGS / NEFT remittance.')}</div>
</div>`;
  }

  const isRemit = r => /^money transfer/i.test(r.serviceType || '');
  const isWithdraw = r => /^cash withdrawal/i.test(r.serviceType || '');
  const isDeposit = r => /^cash deposit/i.test(r.serviceType || '');
  const isOpenAcc = r => /^new account opening/i.test(r.serviceType || '');
  // true when the request has a printable slip
  function hasSlip(r) {
    const d = r.details || {};
    return (isDeposit(r) && !!d.notes) || (isWithdraw(r) && Number(d.amount || d.total) > 0) || (isOpenAcc(r) && !!d.acctType) || (isRemit(r) && !!d.beneficiaryAccount);
  }

  // Escape every string so names typed by customers cannot inject HTML into the operator's page
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function clean(o) {
    if (typeof o === 'string') return esc(o);
    if (Array.isArray(o)) return o.map(clean);
    if (o && typeof o === 'object') { const r = {}; Object.keys(o).forEach(k => { r[k] = clean(o[k]); }); return r; }
    return o;
  }
  function renderSlip(req, csp) {
    req = clean(req); csp = csp ? clean(csp) : csp;
    if (isOpenAcc(req)) return renderAccountSlip(req, csp);
    if (isRemit(req)) return renderRemitSlip(req, csp);
    return isWithdraw(req) ? renderWithdrawSlip(req, csp) : renderDepositSlip(req, csp);
  }

  const css = `
.sl-slip{background:#fff;color:#111;border:1.5px solid #333;border-radius:6px;padding:16px;max-width:520px;margin:0 auto;font-family:Arial,sans-serif;font-size:13px}
.sl-title{text-align:center;font-weight:700;font-size:16px;margin-bottom:10px}
.sl-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.sl-bank{display:flex;align-items:center;gap:8px;font-size:15px}
.sl-logo{width:24px;height:24px;border-radius:50%;background:#111;display:inline-block;position:relative}
.sl-logo:after{content:"";position:absolute;left:10px;top:12px;width:4px;height:12px;background:#111;border-radius:0 0 3px 3px;transform:translateY(-4px)}
.sl-line{margin:7px 0}
.sl-fill{border-bottom:1px solid #444;display:inline-block;min-width:60%;padding:0 4px}
.sl-amt{border:1px solid #444;padding:3px 10px;display:inline-block;min-width:110px;margin-left:6px}
.sl-small{font-size:10px;margin-top:8px}
.sl-boxes{display:flex;margin:3px 0 4px}
.sl-boxes span{flex:1;border:1px solid #333;margin-left:-1px;height:22px;text-align:center;line-height:22px;font-size:12px}
.sl-tbl{width:100%;border-collapse:collapse;margin-top:12px}
.sl-tbl td{border:1px solid #333;padding:5px 8px}
.sl-tbl .r{text-align:right}
.sl-dark td{background:#111;color:#fff;text-align:center;font-weight:700}
.sl-hd td{text-align:center;font-weight:500}
.sl-total td{font-weight:700}
.sl-foot{display:flex;justify-content:space-between;align-items:flex-end;margin-top:14px;gap:10px}
.sl-box{border:1px solid #333;padding:6px 10px;font-size:12px;min-width:200px}
.sl-sign{font-size:12px}
.sl-tick{display:inline-block;width:16px;height:16px;border:1.5px solid #333;text-align:center;line-height:14px;font-size:13px;vertical-align:middle}
.sl-tf{font-size:10px;text-align:center;margin-top:10px;color:#555}
@media print{body *{visibility:hidden}.sl-print,.sl-print *{visibility:visible}.sl-print{position:absolute;left:0;top:0;width:100%}}
`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  window.SlipLib = { renderSlip, calcTotal, DENOMS, hasSlip, words, esc };
})();
