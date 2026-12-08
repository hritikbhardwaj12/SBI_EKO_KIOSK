const test = require('node:test');
const assert = require('node:assert/strict');
const { interpret, ruleInterpret, parseAmount, parseAccount, parseName } = require('./zero_ui');

test('the example phrases from the brief map to the right intent', () => {
  const cases = [
    ['I want to withdraw ₹2,000.', 'WITHDRAW'],
    ['I want to deposit money.', 'DEPOSIT'],
    ['Find the nearest CSP.', 'FIND_CSP'],
    ['Show me CSPs that are currently open.', 'OPEN_NOW'],
    ['Help me fill out the withdrawal form.', 'WITHDRAW'],
    ['Check my transaction status.', 'CHECK_STATUS'],
    ['I want to register a complaint.', 'COMPLAINT'],
    ['I want to open a savings account.', 'OPEN_ACCOUNT'],
    ['I want to send money by NEFT.', 'TRANSFER'],
    ['What documents do I need?', 'HELP_QUESTION'],
    ['What services do you have?', 'SERVICES'],
    ['exit', 'EXIT'],
    ['blah blah blah', 'UNKNOWN']
  ];
  for (const [text, want] of cases) {
    assert.equal(ruleInterpret(text).intent, want, text);
  }
});

test('Hindi, Devanagari and romanised Hindi phrases are understood', () => {
  assert.equal(ruleInterpret('मुझे ₹2000 निकालने हैं').intent, 'WITHDRAW');
  assert.equal(ruleInterpret('पैसे जमा करने हैं').intent, 'DEPOSIT');
  assert.equal(ruleInterpret('नजदीकी केंद्र कहां है').intent, 'FIND_CSP');
  assert.equal(ruleInterpret('अभी कौन से केंद्र खुले हैं').intent, 'OPEN_NOW');
  assert.equal(ruleInterpret('मेरी पर्ची की स्थिति देखें').intent, 'CHECK_STATUS');
  assert.equal(ruleInterpret('mujhe paise nikalne hain').intent, 'WITHDRAW');
  assert.equal(ruleInterpret('खाता खोलना है').intent, 'OPEN_ACCOUNT');
});

test('amounts are read from digits, suffixes, Hindi numerals and words', () => {
  assert.equal(parseAmount('withdraw 2000'), 2000);
  assert.equal(parseAmount('withdraw ₹2,000'), 2000);
  assert.equal(parseAmount('withdraw 2k'), 2000);
  assert.equal(parseAmount('two thousand five hundred'), 2500);
  assert.equal(parseAmount('दो हज़ार'), 2000);
  assert.equal(parseAmount('पाँच सौ रुपये'), 500);
  assert.equal(parseAmount('one lakh'), 100000);
  assert.equal(parseAmount('२००० निकालने हैं'), 2000);
});

test('plain number words without a multiplier are not taken as an amount', () => {
  assert.equal(parseAmount('I want to do a withdrawal'), 0);
  assert.equal(parseAmount('one more question'), 0);
});

test('account numbers are not mistaken for amounts', () => {
  const text = 'withdraw 2000 from account 123456789012';
  assert.equal(parseAmount(text), 2000);
  assert.equal(parseAccount(text), '123456789012');
  assert.equal(parseAccount('withdraw 2000'), null);
});

test('a spoken name is captured', () => {
  assert.equal(parseName('my name is Ravi Kumar and account 123456789'), 'Ravi Kumar');
  assert.equal(parseName('mera naam Sunita hai'), 'Sunita');
  assert.equal(parseName('मेरा नाम है सुनीता'), 'सुनीता');
});

test('interpret without an AI key uses rules only and keeps the slots', async () => {
  const out = await interpret({ message: 'I want to withdraw ₹2,000', lang: 'en', env: {} });
  assert.equal(out.intent, 'WITHDRAW');
  assert.equal(out.slots.amount, 2000);
  assert.equal(out.source, 'rules');
});

test('an unknown language code falls back to English', async () => {
  const out = await interpret({ message: 'deposit', lang: 'xx', env: {} });
  assert.equal(out.lang, 'en');
});

test('a valid AI classification is used, and account numbers are masked before sending', async () => {
  let sent = null;
  const fetchFn = async (url, opts) => {
    sent = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ content: [{ type: 'text', text: '{"intent":"DEPOSIT","amount":500}' }] }) };
  };
  const out = await interpret({
    message: 'my account 123456789012 wants to put in 500', lang: 'en',
    env: { PRIMARY_AI_KEY: 'test' }, fetchFn
  });
  assert.equal(out.intent, 'DEPOSIT');
  assert.equal(out.source, 'ai');
  assert.equal(out.slots.amount, 500);
  assert.ok(!sent.messages[0].content.includes('123456789012'));
  assert.ok(sent.messages[0].content.includes('[ACCOUNT]'));
});

test('an invented AI intent is ignored and rules decide', async () => {
  const fetchFn = async () => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: '{"intent":"DELETE_ALL"}' }] }) });
  const out = await interpret({ message: 'I want to deposit money', env: { PRIMARY_AI_KEY: 'k' }, fetchFn });
  assert.equal(out.intent, 'DEPOSIT');
});

test('an AI failure or timeout falls back to rules without throwing', async () => {
  const fetchFn = async () => { throw new Error('network down'); };
  const out = await interpret({ message: 'find the nearest csp', env: { PRIMARY_AI_KEY: 'k' }, fetchFn });
  assert.equal(out.intent, 'FIND_CSP');
  assert.equal(out.source, 'rules');
});
