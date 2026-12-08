// Tests for the OTP service, including the demo mode (MOCK_OTP_ENABLED=true).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const MODULE = path.join(__dirname, 'sms_otp.js');

// Load a fresh copy of the module with the given environment variables.
function load(env) {
  const saved = {};
  for (const k of ['MOCK_OTP_ENABLED', 'RENDER', 'NODE_ENV', 'SMS_PROVIDER_URL', 'HOSTED_DEMO_MODE']) saved[k] = process.env[k];
  for (const k of Object.keys(saved)) delete process.env[k];
  Object.assign(process.env, env);
  delete require.cache[MODULE];
  try {
    return require(MODULE);
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  }
}

test('demo mode: any valid number gets the fixed code 123456', async () => {
  const svc = load({ MOCK_OTP_ENABLED: 'true' });
  assert.equal(svc.DEMO, true);
  const r = await svc.requestOtp('9000000001');
  assert.equal(r.ok, true);
  assert.equal(r.demo, true);
  assert.equal(r.devOtp, undefined);
  assert.equal(svc.checkOtp('9000000001', '123456').ok, true);
});

test('demo mode: a wrong code is still refused', async () => {
  const svc = load({ MOCK_OTP_ENABLED: 'true' });
  await svc.requestOtp('9000000002');
  assert.equal(svc.checkOtp('9000000002', '000000').ok, false);
});

test('demo mode is refused on Render', () => {
  assert.throws(() => load({ MOCK_OTP_ENABLED: 'true', RENDER: 'true' }), /refused on hosted or production/);
});

test('demo mode on Render needs HOSTED_DEMO_MODE=true', async () => {
  const svc = load({ MOCK_OTP_ENABLED: 'true', HOSTED_DEMO_MODE: 'true', RENDER: 'true' });
  assert.equal(svc.DEMO, true);
  const r = await svc.requestOtp('9000000004');
  assert.equal(r.demo, true);
  assert.equal(svc.checkOtp('9000000004', '123456').ok, true);
});

test('demo mode is refused when NODE_ENV is production', () => {
  assert.throws(() => load({ MOCK_OTP_ENABLED: 'true', NODE_ENV: 'production' }), /refused on hosted or production/);
});

test('without demo mode the fixed code is not accepted', async () => {
  const svc = load({});
  assert.equal(svc.DEMO, false);
  const r = await svc.requestOtp('9000000003');
  assert.equal(r.ok, true);
  assert.equal(r.demo, false);
  // A random code is issued; 123456 is accepted only by chance (1 in 900000).
  const result = svc.checkOtp('9000000003', '123456');
  if (result.ok) assert.fail('123456 accepted outside demo mode (1-in-900000 chance); rerun');
});
