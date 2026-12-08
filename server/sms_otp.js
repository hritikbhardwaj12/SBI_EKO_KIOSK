// Mobile OTP service.
//
// MODE "mock" (default): no SMS is sent. The OTP is printed in the server console and also
//   returned to the page as `devOtp`, so you can test. NEVER use this mode in production.
// MODE "live": set SMS_PROVIDER_URL and SMS_PROVIDER_KEY from your SMS provider. In India,
//   transactional OTP SMS needs DLT registration (sender ID + approved template); providers such
//   as MSG91, Twilio or Fast2SMS handle this. The request body in sendSms() is a placeholder:
//   adapt it to your provider's documented API.

const crypto = require('crypto');

const PROVIDER_URL = process.env.SMS_PROVIDER_URL || '';
const PROVIDER_KEY = process.env.SMS_PROVIDER_KEY || '';
const MODE = PROVIDER_URL ? 'live' : 'mock';

// DEMO mode (MOCK_OTP_ENABLED=true): any valid number gets the fixed code DEMO_OTP, and no SMS is sent.
// On a hosted server (Render sets RENDER; NODE_ENV=production) it also needs HOSTED_DEMO_MODE=true,
// which is set only on the separate demo service. Without it the module refuses to load.
const DEMO = process.env.MOCK_OTP_ENABLED === 'true';
const HOSTED = !!(process.env.RENDER || process.env.NODE_ENV === 'production');
if (DEMO && HOSTED && process.env.HOSTED_DEMO_MODE !== 'true') {
  throw new Error('MOCK_OTP_ENABLED is refused on hosted or production servers unless HOSTED_DEMO_MODE=true (demo service only).');
}
const DEMO_OTP = '123456';

const OTP_TTL_MS = 5 * 60 * 1000;     // OTP valid for 5 minutes
const RESEND_GAP_MS = 30 * 1000;      // 30 seconds between sends
const MAX_ATTEMPTS = 5;               // wrong tries before the OTP is voided
const MAX_SENDS_PER_HOUR = 5;

const pending = new Map();            // mobile -> { hash, exp, attempts, sentAt }
const sendLog = new Map();            // mobile -> [timestamps]

const hash = (mobile, otp) => crypto.createHash('sha256').update(mobile + ':' + otp).digest('hex');

function validMobile(m) { return /^[6-9]\d{9}$/.test(String(m || '')); }   // Indian mobile numbers

async function sendSms(mobile, otp) {
  const res = await fetch(PROVIDER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + PROVIDER_KEY },
    body: JSON.stringify({ to: '91' + mobile, message: `${otp} is your SBI Eko Kiosk OTP. Valid for 5 minutes. Do not share it.` })
  });
  if (!res.ok) throw new Error('SMS provider error ' + res.status);
}

async function requestOtp(mobile) {
  if (!validMobile(mobile)) return { ok: false, status: 400, error: 'Enter a valid 10-digit Indian mobile number.' };
  const now = Date.now();
  const prev = pending.get(mobile);
  if (prev && now - prev.sentAt < RESEND_GAP_MS) {
    return { ok: false, status: 429, error: 'Please wait ' + Math.ceil((RESEND_GAP_MS - (now - prev.sentAt)) / 1000) + 's before requesting another OTP.' };
  }
  const recent = (sendLog.get(mobile) || []).filter(t => now - t < 3600000);
  if (recent.length >= MAX_SENDS_PER_HOUR) return { ok: false, status: 429, error: 'Too many OTP requests. Try again in an hour.' };

  const otp = DEMO ? DEMO_OTP : String(crypto.randomInt(100000, 1000000));
  try {
    if (DEMO) console.log(`[DEMO OTP] ${mobile}: ${otp}`);
    else if (MODE === 'live') await sendSms(mobile, otp);
    else console.log(`[MOCK OTP] ${mobile}: ${otp}`);
  } catch (e) { return { ok: false, status: 502, error: 'Could not send SMS. Try again.' }; }

  pending.set(mobile, { hash: hash(mobile, otp), exp: now + OTP_TTL_MS, attempts: 0, sentAt: now });
  recent.push(now); sendLog.set(mobile, recent);
  return { ok: true, demo: DEMO, devOtp: !DEMO && MODE === 'mock' ? otp : undefined };
}

function checkOtp(mobile, otp) {
  const rec = pending.get(mobile);
  if (!rec || Date.now() > rec.exp) { pending.delete(mobile); return { ok: false, error: 'OTP expired. Request a new one.' }; }
  rec.attempts++;
  if (rec.attempts > MAX_ATTEMPTS) { pending.delete(mobile); return { ok: false, error: 'Too many wrong attempts. Request a new OTP.' }; }
  const a = Buffer.from(rec.hash), b = Buffer.from(hash(mobile, String(otp || '')));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, error: 'Incorrect OTP.' };
  pending.delete(mobile);
  return { ok: true };
}

module.exports = { requestOtp, checkOtp, validMobile, MODE, DEMO, DEMO_OTP };
