// The hosted demo seed must contain only fictional data.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const demo = require('./demo_seed');
const { validMobile } = require('./sms_otp');

const FAKE_PHONE = /^\+91 90000 \d{5}$/;   // 90000 xxxxx: reserved for demos here

test('demo seed: every operator and customer phone is a fictional 90000 0000x number', () => {
  const phones = [
    ...demo.csps.map(c => c.operatorPhone),
    ...demo.serviceRequests.map(r => r.customerPhone)
  ];
  assert.ok(phones.length > 0);
  for (const p of phones) assert.match(p, FAKE_PHONE, p);
});

test('demo seed: CSP and customer names are marked fictional', () => {
  for (const c of demo.csps) {
    assert.match(c.name, /DEMO/, c.name);
    assert.match(c.operatorName, /^Demo Operator/, c.operatorName);
  }
  for (const r of demo.serviceRequests) assert.match(r.customerName, /^Demo Customer/, r.customerName);
});

test('demo seed: fictional phone numbers are valid for the OTP form', () => {
  for (const r of demo.serviceRequests) {
    const digits = r.customerPhone.replace(/\D/g, '').slice(-10);
    assert.equal(validMobile(digits), true, digits);
  }
});

test('demo seed: has the collections the app reads', () => {
  for (const k of ['csps', 'serviceRequests', 'feedbackList', 'auditLogs', 'userLocation']) {
    assert.ok(k in demo, k);
  }
});
