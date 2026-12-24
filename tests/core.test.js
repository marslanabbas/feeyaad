const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const ali = { id: 'a', name: 'Ali', parent: 'Imran sahab', phone: '0300 1234567', batch: 'Class 8', start: '2026-10', end: null, fees: [{ from: '2026-10', fee: 3000 }] };
const settings = { name: 'Bright Academy', teacher: 'Miss Sana', payDetails: 'Easypaisa 0300 1112223', dueDay: 10 };
const d = (s) => new Date(s + 'T12:00:00');

test('months: add, label, ranges cross the year', () => {
  assert.equal(C.addMonths('2026-12', 1), '2027-01');
  assert.equal(C.addMonths('2027-01', -1), '2026-12');
  assert.equal(C.addMonths('2026-05', -17), '2024-12');
  assert.deepEqual(C.monthsFromTo('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.equal(C.monthLabel('2026-12', true), 'Dec 2026');
  assert.equal(C.monthKey(d('2026-12-24')), '2026-12');
});

test('fee per month follows start, end and fee changes', () => {
  const st = Object.assign({}, ali, { end: '2027-02', fees: [{ from: '2026-10', fee: 3000 }, { from: '2027-01', fee: 3500 }] });
  assert.equal(C.feeFor(st, '2026-09'), 0);
  assert.equal(C.feeFor(st, '2026-12'), 3000);
  assert.equal(C.feeFor(st, '2027-01'), 3500);
  assert.equal(C.feeFor(st, '2027-03'), 0);
  assert.equal(C.dueUpto(st, '2027-05'), 3000 * 3 + 3500 * 2);
});

test('balance and unpaid months: oldest month is cleared first', () => {
  const pays = [{ sid: 'a', amount: 3000, date: '2026-10-05' }, { sid: 'a', amount: 1000, date: '2026-12-02' }];
  assert.equal(C.balance(ali, pays, '2026-12'), 9000 - 4000);
  assert.deepEqual(C.unpaidMonths(ali, pays, '2026-12'), [{ month: '2026-11', owed: 2000 }, { month: '2026-12', owed: 3000 }]);
  // a payment dated later does not count when looking at an earlier month
  assert.equal(C.balance(ali, pays, '2026-11'), 3000);
});

test('status: paid, pending before due day, overdue after it or with old dues', () => {
  const paidAll = [{ sid: 'a', amount: 9000, date: '2026-12-01' }];
  assert.equal(C.status(ali, paidAll, '2026-12', d('2026-12-24'), 10), 'paid');
  const upToNov = [{ sid: 'a', amount: 6000, date: '2026-11-01' }];
  assert.equal(C.status(ali, upToNov, '2026-12', d('2026-12-05'), 10), 'pending');
  assert.equal(C.status(ali, upToNov, '2026-12', d('2026-12-11'), 10), 'overdue');
  assert.equal(C.status(ali, [{ sid: 'a', amount: 3000, date: '2026-10-01' }], '2026-12', d('2026-12-05'), 10), 'overdue');
  assert.equal(C.status(ali, [], '2026-09', d('2026-12-05'), 10), 'inactive');
  const left = Object.assign({}, ali, { end: '2026-11' });
  assert.equal(C.status(left, [], '2026-12', d('2026-12-05'), 10), 'overdue'); // left but still owes
  assert.equal(C.status(left, [{ sid: 'a', amount: 6000, date: '2026-11-01' }], '2026-12', d('2026-12-05'), 10), 'inactive');
});

test('advance payment shows as paid and negative balance', () => {
  const pays = [{ sid: 'a', amount: 12000, date: '2026-10-01' }];
  assert.equal(C.balance(ali, pays, '2026-12'), -3000);
  assert.equal(C.status(ali, pays, '2026-12', d('2026-12-20'), 10), 'paid');
});

test('month summary: expected, collected, outstanding, counts', () => {
  const sara = { id: 's', name: 'Sara', start: '2026-12', fees: [{ from: '2026-12', fee: 2500 }] };
  const pays = [{ sid: 'a', amount: 6000, date: '2026-11-03' }, { sid: 's', amount: 2500, date: '2026-12-04' }];
  const s = C.summary([ali, sara], pays, '2026-12', d('2026-12-24'), 10);
  assert.equal(s.expected, 5500);
  assert.equal(s.collected, 2500);
  assert.equal(s.outstanding, 3000);
  assert.equal(s.active, 2); assert.equal(s.paid, 1); assert.equal(s.overdue, 1); assert.equal(s.rate, 0.5);
});

test('student and payment validation', () => {
  const bad = C.validateStudent({ name: '', fee: 'abc', phone: '123' }, '2026-12');
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.name && bad.errors.fee && bad.errors.phone);
  const ok = C.validateStudent({ name: ' Ali ', fee: '3,000', phone: '' }, '2026-12');
  assert.equal(ok.ok, true); assert.equal(ok.value.fee, 3000); assert.equal(ok.value.start, '2026-12');
  assert.equal(C.validatePayment({ amount: '0', date: '2026-12-01' }).ok, false);
  assert.equal(C.validatePayment({ amount: '500', date: '2026-13-01' }).ok, false);
  assert.equal(C.validatePayment({ amount: '500', date: '2026-12-01', method: 'hack' }).value.method, 'cash');
});

test('reminder text: polite, months, amount, payment details; overdue wording', () => {
  const pays = [{ sid: 'a', amount: 3000, date: '2026-10-05' }];
  const t = C.reminderText(settings, ali, pays, '2026-12', d('2026-12-24'));
  for (const s of ['Assalam o Alaikum Imran sahab', 'Bright Academy', 'Ali', 'Nov aur Dec', 'Rs 6,000', 'abhi baqi', 'Easypaisa 0300 1112223', 'Miss Sana'])
    assert.ok(t.includes(s), 'missing ' + s + '\n' + t);
  const t2 = C.reminderText(settings, ali, [{ sid: 'a', amount: 6000, date: '2026-11-01' }], '2026-12', d('2026-12-03'));
  assert.ok(t2.includes('10 Dec tak'), t2);
  assert.equal(C.monthsText([{ month: '2026-12' }, { month: '2027-01' }]), 'Dec 2026 aur Jan 2027');
});

test('receipt text with balance or advance', () => {
  const p = { no: C.receiptNo(12), amount: 3000, method: 'jazzcash', date: '2026-12-24' };
  const t = C.receiptText(settings, ali, p, 3000);
  for (const s of ['FY-0012', 'Ali', 'Rs 3,000 (JazzCash)', '24-12-2026', 'Baqi: Rs 3,000']) assert.ok(t.includes(s), s);
  assert.ok(C.receiptText(settings, ali, p, 0).includes('Baqi: kuch nahi'));
  assert.ok(C.receiptText(settings, ali, p, -500).includes('Advance: Rs 500'));
});

test('backup round-trips and junk is rejected or cleaned', () => {
  const state = C.cleanState({ settings, students: [ali], payments: [{ id: 'p1', sid: 'a', amount: 3000, date: '2026-10-05', method: 'cash', no: 'FY-0001' }], counter: 1 });
  const back = C.parseBackup(C.backupText(state));
  assert.deepEqual(back, state);
  assert.equal(C.parseBackup('{"students":[]}'), null);
  assert.equal(C.parseBackup('not json'), null);
  const cleaned = C.cleanState({ students: [{ id: 'x', name: 'X', start: 'bad', fees: [] }], payments: [{ sid: 'nobody', amount: 5, date: '2026-01-01' }], settings: { dueDay: 99 } });
  assert.equal(cleaned.students.length, 0); assert.equal(cleaned.payments.length, 0); assert.equal(cleaned.settings.dueDay, 28);
});

test('CSV export escapes commas and formula-looking cells', () => {
  const st = Object.assign({}, ali, { name: 'Ali, Jr', parent: '=HYPERLINK("x")' });
  const out = C.csv({ settings, students: [st], payments: [] }, '2026-12', d('2026-12-24'));
  assert.ok(out.includes('"Ali, Jr"'));
  assert.ok(out.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(out.split('\n')[1].endsWith(',3000,9000,overdue'));
});

test('phone normalisation and WhatsApp link', () => {
  assert.equal(C.normalizePhone('0300-1234567'), '923001234567');
  assert.equal(C.normalizePhone('12345'), null);
  assert.equal(C.waLink('923001234567', 'a b'), 'https://wa.me/923001234567?text=a%20b');
});
