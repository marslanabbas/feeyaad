/* FeeYaad core: pure logic for monthly fee tracking. No DOM. Used by the page and node tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FeeCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LIVE_URL = 'https://marslanabbas.github.io/feeyaad/';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var METHODS = { cash: 'Cash', jazzcash: 'JazzCash', easypaisa: 'Easypaisa', bank: 'Bank transfer', other: 'Other' };

  function str(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 200); }
  function num(v) {
    if (typeof v === 'string') v = v.replace(/,/g, '').trim();
    if (v === '' || v == null) return NaN;
    var n = Number(v); return isFinite(n) && n >= 0 ? Math.round(n) : NaN;
  }
  function money(n) { var neg = n < 0; n = Math.abs(Math.round(n || 0)); return (neg ? '−' : '') + 'Rs ' + n.toLocaleString('en-US'); }

  /* ---- months: "YYYY-MM" strings compare correctly as text ---- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function monthKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function dateKey(d) { return monthKey(d) + '-' + pad(d.getDate()); }
  function isMonth(k) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(k)); }
  function isDate(k) { return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(k)); }
  function addMonths(k, n) {
    var y = +k.slice(0, 4), m = +k.slice(5, 7) - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + pad(m + 1);
  }
  function monthLabel(k, long) { var s = MONTHS[+k.slice(5, 7) - 1]; return long ? s + ' ' + k.slice(0, 4) : s; }
  function monthsFromTo(a, b) { var out = []; for (var k = a; k <= b && out.length < 600; k = addMonths(k, 1)) out.push(k); return out; }

  /* ---- phone ---- */
  function normalizePhone(s) {
    var d = String(s == null ? '' : s).replace(/\D/g, '');
    if (d.indexOf('0092') === 0) d = d.slice(2);
    if (d.length === 11 && d.indexOf('03') === 0) d = '92' + d.slice(1);
    else if (d.length === 10 && d.charAt(0) === '3') d = '92' + d;
    return /^923\d{9}$/.test(d) ? d : null;
  }
  function waLink(phone92, text) { return 'https://wa.me/' + (phone92 || '') + '?text=' + encodeURIComponent(text); }

  /* ---- students ---- */
  function feeFor(st, month) {
    if (month < st.start || (st.end && month > st.end)) return 0;
    var fee = 0;
    (st.fees || []).forEach(function (f) { if (f.from <= month) fee = f.fee; });
    return fee;
  }
  function activeIn(st, month) { return month >= st.start && (!st.end || month <= st.end); }
  function billedMonths(st, upto) {
    var last = st.end && st.end < upto ? st.end : upto;
    return last < st.start ? [] : monthsFromTo(st.start, last);
  }
  function dueUpto(st, upto) { return billedMonths(st, upto).reduce(function (a, m) { return a + feeFor(st, m); }, 0); }
  function paidUpto(st, payments, upto) {
    return payments.reduce(function (a, p) { return p.sid === st.id && p.date.slice(0, 7) <= upto ? a + p.amount : a; }, 0);
  }
  function balance(st, payments, upto) { return dueUpto(st, upto) - paidUpto(st, payments, upto); }

  /* Unpaid months, oldest first: payments clear the oldest month first. */
  function unpaidMonths(st, payments, upto) {
    var paid = paidUpto(st, payments, upto), out = [];
    billedMonths(st, upto).forEach(function (m) {
      var fee = feeFor(st, m);
      if (!fee) return;
      if (paid >= fee) { paid -= fee; return; }
      out.push({ month: m, owed: fee - paid }); paid = 0;
    });
    return out;
  }

  /* status of a student for a month, as seen on "today" */
  function status(st, payments, month, today, dueDay) {
    var bal = balance(st, payments, month);
    if (!activeIn(st, month)) return bal > 0 ? 'overdue' : 'inactive';
    if (bal <= 0) return 'paid';
    var tk = monthKey(today), late = tk > month || (tk === month && today.getDate() > dueDay);
    var older = unpaidMonths(st, payments, month).some(function (u) { return u.month < month; });
    return late || older ? 'overdue' : 'pending';
  }

  function summary(students, payments, month, today, dueDay) {
    var s = { expected: 0, collected: 0, outstanding: 0, active: 0, paid: 0, pending: 0, overdue: 0 };
    students.forEach(function (st) {
      var stt = status(st, payments, month, today, dueDay);
      if (stt === 'inactive') return;
      if (activeIn(st, month)) { s.active++; s.expected += feeFor(st, month); }
      s[stt]++;
      s.outstanding += Math.max(0, balance(st, payments, month));
    });
    payments.forEach(function (p) { if (p.date.slice(0, 7) === month) s.collected += p.amount; });
    s.rate = s.active ? s.paid / s.active : 0;
    return s;
  }

  function validateStudent(raw, month) {
    var e = {}, name = str(raw.name, 60), fee = num(raw.fee), start = raw.start || month;
    if (!name) e.name = 'Naam likhein.';
    if (isNaN(fee) || fee <= 0) e.fee = 'Mahana fees Rs mein likhein (sirf number).';
    var phone = str(raw.phone, 20), p92 = phone ? normalizePhone(phone) : '';
    if (phone && !p92) e.phone = 'Sahi WhatsApp number likhein, jaise 0300 1234567.';
    if (!isMonth(start)) e.start = 'Kis mahine se? Mahina chunein.';
    return { ok: !Object.keys(e).length, errors: e, value: { name: name, parent: str(raw.parent, 60), phone: phone, batch: str(raw.batch, 40), fee: fee, start: start } };
  }

  function validatePayment(raw) {
    var e = {}, amount = num(raw.amount);
    if (isNaN(amount) || amount <= 0) e.amount = 'Raqam Rs mein likhein.';
    if (!isDate(raw.date)) e.date = 'Tareekh chunein.';
    var method = METHODS[raw.method] ? raw.method : 'cash';
    return { ok: !Object.keys(e).length, errors: e, value: { amount: amount, date: raw.date, method: method } };
  }

  /* ---- messages ---- */
  function monthsText(list) {
    var names = list.map(function (u) { return monthLabel(u.month, list.length > 1 && list[0].month.slice(0, 4) !== list[list.length - 1].month.slice(0, 4)); });
    if (names.length <= 1) return names.join('');
    return names.slice(0, -1).join(', ') + ' aur ' + names[names.length - 1];
  }

  function reminderText(settings, st, payments, month, today) {
    var dueDay = settings.dueDay || 10;
    var bal = balance(st, payments, month), list = unpaidMonths(st, payments, month);
    var stt = status(st, payments, month, today, dueDay);
    var hello = 'Assalam o Alaikum' + (st.parent ? ' ' + st.parent : '') + '!';
    var from = settings.name ? settings.name + ' ki taraf se' : '';
    var L = [hello];
    if (stt === 'overdue') {
      L.push((from ? from + ' ' : '') + 'yaad-dehani: ' + st.name + ' ki ' + monthsText(list) + ' ki fees *' + money(bal) + '* abhi baqi hai.');
      L.push('Meharbani karke jald ada kar dein.');
    } else {
      L.push((from ? from + ' ' : '') + 'yaad-dehani: ' + st.name + ' ki ' + monthsText(list) + ' ki fees *' + money(bal) + '* ' + dueDay + ' ' + monthLabel(month) + ' tak ada karni hai.');
    }
    if (settings.payDetails) L.push('Payment: ' + settings.payDetails);
    L.push('Payment ho jaye to bata dein. Shukriya!' + (settings.teacher ? ' — ' + settings.teacher : ''));
    return L.join('\n');
  }

  function receiptText(settings, st, payment, balAfter) {
    var L = ['✅ *Fees mil gayi — shukriya!*'];
    if (settings.name) L.push(settings.name);
    L.push('Receipt no: ' + payment.no);
    L.push('Student: ' + st.name);
    L.push('Raqam: ' + money(payment.amount) + ' (' + METHODS[payment.method] + ')');
    L.push('Tareekh: ' + payment.date.split('-').reverse().join('-'));
    L.push(balAfter > 0 ? 'Baqi: ' + money(balAfter) : (balAfter < 0 ? 'Advance: ' + money(-balAfter) : 'Baqi: kuch nahi'));
    if (settings.teacher) L.push('— ' + settings.teacher);
    return L.join('\n');
  }

  function receiptNo(n) { return 'FY-' + String(n).padStart(4, '0'); }

  /* ---- backup ---- */
  function cleanState(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var s = raw.settings || {};
    var settings = { name: str(s.name, 60), teacher: str(s.teacher, 60), payDetails: str(s.payDetails, 200), dueDay: Math.min(28, Math.max(1, Math.round(Number(s.dueDay)) || 10)), defaultFee: isNaN(num(s.defaultFee)) ? '' : num(s.defaultFee) };
    var students = (Array.isArray(raw.students) ? raw.students : []).filter(function (x) { return x && x.id && isMonth(x.start) && str(x.name, 60); }).map(function (x) {
      return { id: String(x.id).slice(0, 40), name: str(x.name, 60), parent: str(x.parent, 60), phone: str(x.phone, 20), batch: str(x.batch, 40), start: x.start, end: isMonth(x.end) ? x.end : null,
        fees: (Array.isArray(x.fees) ? x.fees : []).filter(function (f) { return f && isMonth(f.from) && num(f.fee) >= 0; }).map(function (f) { return { from: f.from, fee: num(f.fee) }; }).sort(function (a, b) { return a.from < b.from ? -1 : 1; }) };
    }).filter(function (x) { return x.fees.length; });
    var ids = {}; students.forEach(function (x) { ids[x.id] = 1; });
    var payments = (Array.isArray(raw.payments) ? raw.payments : []).filter(function (p) { return p && ids[p.sid] && isDate(p.date) && num(p.amount) > 0; }).map(function (p) {
      return { id: String(p.id || uid()).slice(0, 40), sid: String(p.sid), amount: num(p.amount), date: p.date, method: METHODS[p.method] ? p.method : 'cash', no: str(p.no, 20) };
    });
    return { v: 1, settings: settings, students: students, payments: payments, counter: Math.max(Number(raw.counter) || 0, payments.length) };
  }
  function parseBackup(text) {
    try { var raw = JSON.parse(text); if (!raw || raw.app !== 'feeyaad') return null; return cleanState(raw); } catch (e) { return null; }
  }
  function backupText(state) { return JSON.stringify(Object.assign({ app: 'feeyaad', saved: new Date().toISOString() }, state)); }

  function csv(state, month, today) {
    var rows = [['Name', 'Parent', 'WhatsApp', 'Batch', 'Fee this month', 'Balance', 'Status']];
    state.students.forEach(function (st) {
      rows.push([st.name, st.parent, st.phone, st.batch, feeFor(st, month), balance(st, state.payments, month), status(st, state.payments, month, today, state.settings.dueDay)]);
    });
    return rows.map(function (r) { return r.map(function (c) { c = String(c); if (/^[=+\-@]/.test(c)) c = "'" + c; return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n');
  }

  var n = 0;
  function uid() { return Date.now().toString(36) + (++n).toString(36) + Math.random().toString(36).slice(2, 6); }

  return {
    LIVE_URL: LIVE_URL, METHODS: METHODS, money: money, num: num, str: str,
    monthKey: monthKey, dateKey: dateKey, addMonths: addMonths, monthLabel: monthLabel, monthsFromTo: monthsFromTo, isMonth: isMonth,
    normalizePhone: normalizePhone, waLink: waLink,
    feeFor: feeFor, activeIn: activeIn, dueUpto: dueUpto, paidUpto: paidUpto, balance: balance, unpaidMonths: unpaidMonths,
    status: status, summary: summary, validateStudent: validateStudent, validatePayment: validatePayment,
    reminderText: reminderText, receiptText: receiptText, receiptNo: receiptNo, monthsText: monthsText,
    cleanState: cleanState, parseBackup: parseBackup, backupText: backupText, csv: csv, uid: uid
  };
});
