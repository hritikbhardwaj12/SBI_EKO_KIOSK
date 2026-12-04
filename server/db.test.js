// Tests for encryption at rest. Run: node --test db.test.js
// Each test works on a copy of db.js in a temporary folder, so the real data.json is never touched.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SRC = path.join(__dirname, 'db.js');
const savedKey = process.env.DATA_KEY;
const KEY_A = 'a'.repeat(64);
const KEY_B = 'b'.repeat(64);

function freshCopy() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbtest-'));
  fs.copyFileSync(SRC, path.join(dir, 'db.js'));
  return { dir, file: path.join(dir, 'data.json'), load: () => require(path.join(dir, 'db.js')) };
}

test.afterEach(() => {
  if (savedKey === undefined) delete process.env.DATA_KEY; else process.env.DATA_KEY = savedKey;
});

test('data is written encrypted: no customer names or CSP names appear in the file', () => {
  process.env.DATA_KEY = KEY_A;
  const t = freshCopy();
  const db = t.load();
  db.saveDb({ csps: [{ name: 'Eko SBI Grahak Seva Kendra' }], customer: 'Ramesh Kumar 9000000001' });
  const onDisk = fs.readFileSync(t.file, 'utf8');
  assert.ok(onDisk.includes('aes-256-gcm-v1'));
  assert.ok(!onDisk.includes('Ramesh'));
  assert.ok(!onDisk.includes('Grahak'));
  assert.ok(!onDisk.includes('9000000001'));
});

test('round trip: what is saved is what is read back', () => {
  process.env.DATA_KEY = KEY_A;
  const db = freshCopy().load();
  const data = { csps: [{ id: 'GGN-CSP-01', openingFloat: 20000 }], note: 'संदेश ✓' };
  db.saveDb(data);
  assert.deepEqual(db.getDb(), data);
});

test('a plain-text file from before encryption is still read, and is encrypted on the next save', () => {
  process.env.DATA_KEY = KEY_A;
  const t = freshCopy();
  fs.writeFileSync(t.file, JSON.stringify({ csps: [{ id: 'OLD' }] }));
  const db = t.load();
  assert.deepEqual(db.getDb(), { csps: [{ id: 'OLD' }] });
  db.saveDb(db.getDb());
  assert.ok(fs.readFileSync(t.file, 'utf8').includes('aes-256-gcm-v1'));
});

test('the wrong key is refused instead of silently returning seed data', () => {
  process.env.DATA_KEY = KEY_A;
  const t = freshCopy();
  t.load().saveDb({ csps: [{ id: 'REAL' }] });
  process.env.DATA_KEY = KEY_B;
  assert.throws(() => t.load().getDb());
  // and the file itself is unchanged
  process.env.DATA_KEY = KEY_A;
  assert.deepEqual(t.load().getDb(), { csps: [{ id: 'REAL' }] });
});

test('without DATA_KEY the database cannot be read or written', () => {
  process.env.DATA_KEY = KEY_A;
  const t = freshCopy();
  t.load().saveDb({ csps: [] });
  delete process.env.DATA_KEY;
  assert.throws(() => t.load().getDb(), /DATA_KEY is not set/);
  assert.throws(() => t.load().saveDb({ csps: [] }), /DATA_KEY is not set/);
});

test('a passphrase (not 64 hex characters) also works as a key', () => {
  process.env.DATA_KEY = 'my long passphrase for the kiosk data';
  const db = freshCopy().load();
  db.saveDb({ ok: true });
  assert.deepEqual(db.getDb(), { ok: true });
});

test('a tampered file is rejected', () => {
  process.env.DATA_KEY = KEY_A;
  const t = freshCopy();
  t.load().saveDb({ csps: [{ id: 'X' }] });
  const env = JSON.parse(fs.readFileSync(t.file, 'utf8'));
  env.data = Buffer.from('{"csps":[{"id":"HACKED"}]}').toString('base64');
  fs.writeFileSync(t.file, JSON.stringify(env));
  assert.throws(() => t.load().getDb());
});
