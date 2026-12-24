/* FeeYaad UI. User text always goes in through textContent. */
(function () {
  'use strict';
  var C = window.FeeCore;
  var KEY = 'feeyaad.v1', DEMO_KEY = 'feeyaad.demo', BACKUP_KEY = 'feeyaad.lastBackup';
  var COLORS = ['#4f46e5', '#0e7490', '#b45309', '#be185d', '#15803d', '#7c3aed', '#c2410c', '#1d4ed8'];
  var STATUS_TXT = { paid: 'Paid', pending: 'Due', overdue: 'Late', inactive: 'Left' };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function h(tag, a, kids) {
    var el = document.createElement(tag);
    if (a) Object.keys(a).forEach(function (k) {
      var v = a[k]; if (v == null || v === false) return;
      if (k === 'text') el.textContent = v; else if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  var tt; function toast(m) { var t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(function () { t.hidden = true; }, 2600); }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    var ta = h('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } finally { ta.remove(); } return Promise.resolve();
  }
  function colorFor(id) { var n = 0; for (var i = 0; i < id.length; i++) n = (n * 31 + id.charCodeAt(i)) >>> 0; return COLORS[n % COLORS.length]; }
  function initials(name) { var p = name.trim().split(/\s+/); return ((p[0] || '').charAt(0) + (p[1] ? p[1].charAt(0) : '')).toUpperCase() || '?'; }
  function openWa(phone, text) { var w = window.open(C.waLink(C.normalizePhone(phone), text), '_blank', 'noopener'); if (!w) location.href = C.waLink(C.normalizePhone(phone), text); }

  /* ---------- state ---------- */
  var state, today = new Date(), month = C.monthKey(today), filter = 'all';
  function load() { try { state = C.cleanState(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { state = C.cleanState(null); } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Save nahi hua: phone ki storage full ho sakti hai.'); } }
  function isDemo() { return localStorage.getItem(DEMO_KEY) === '1'; }
  function student(id) { return state.students.filter(function (s) { return s.id === id; })[0]; }
  function hasSetup() { return state.students.length > 0 || !!state.settings.name; }

  /* ---------- screens ---------- */
  function render() {
    var setup = hasSetup();
    $('#welcome').hidden = setup; $('#app').hidden = !setup;
    $('#demoBar').hidden = !isDemo();
    $('#acadName').textContent = state.settings.name || 'Fees ka hisaab';
    if (!setup) return;
    var dueDay = state.settings.dueDay;
    $('#monthLabel').textContent = C.monthLabel(month, true);
    var s = C.summary(state.students, state.payments, month, today, dueDay);
    $('#sCollected').textContent = C.money(s.collected);
    $('#sExpected').textContent = '/ ' + C.money(s.expected);
    var pct = Math.round(s.rate * 100);
    $('#sBarFill').style.width = pct + '%'; $('#sBar').setAttribute('aria-valuenow', pct);
    $('#sRate').textContent = s.paid + ' of ' + s.active + ' students paid · fees ' + dueDay + ' tareekh tak';
    $('#cPaid').textContent = s.paid; $('#cPending').textContent = s.pending; $('#cOverdue').textContent = s.overdue;
    $('#sOutstanding').textContent = C.money(s.outstanding);
    $('#remindAll').disabled = !(s.pending + s.overdue);

    // batches
    var batches = {}; state.students.forEach(function (st) { if (st.batch) batches[st.batch] = 1; });
    var sel = $('#batchFilter'), cur = sel.value, names = Object.keys(batches).sort();
    sel.textContent = ''; sel.appendChild(h('option', { value: '', text: 'All batches' }));
    names.forEach(function (b) { sel.appendChild(h('option', { value: b, text: b })); });
    sel.value = batches[cur] ? cur : ''; sel.hidden = !names.length;
    var dl = $('#batches'); dl.textContent = ''; names.forEach(function (b) { dl.appendChild(h('option', { value: b })); });

    renderList();
  }

  function rowsForMonth() {
    var q = $('#search').value.trim().toLowerCase(), b = $('#batchFilter').value, dueDay = state.settings.dueDay;
    var order = { overdue: 0, pending: 1, paid: 2, inactive: 3 };
    return state.students.map(function (st) {
      return { st: st, status: C.status(st, state.payments, month, today, dueDay), bal: C.balance(st, state.payments, month) };
    }).filter(function (r) {
      if (r.status === 'inactive' && filter !== 'all') return false;
      if (r.status === 'inactive' && month < r.st.start) return false;
      if (filter === 'unpaid' && !(r.status === 'pending' || r.status === 'overdue')) return false;
      if (filter === 'overdue' && r.status !== 'overdue') return false;
      if (filter === 'paid' && r.status !== 'paid') return false;
      if (filter === 'pending' && r.status !== 'pending') return false;
      if (b && r.st.batch !== b) return false;
      if (q && (r.st.name + ' ' + r.st.batch + ' ' + r.st.parent).toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, c) { return order[a.status] - order[c.status] || c.bal - a.bal || a.st.name.localeCompare(c.st.name); });
  }

  function renderList() {
    var list = $('#list'), rows = rowsForMonth(); list.textContent = '';
    $$('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-filter') === filter || (filter === 'pending' && t.getAttribute('data-filter') === 'unpaid'))); });
    rows.forEach(function (r) {
      var st = r.st, owed = Math.max(0, r.bal);
      var amt = r.status === 'paid' ? (r.bal < 0 ? 'Advance ' + C.money(-r.bal) : C.money(C.feeFor(st, month))) : (r.status === 'inactive' ? '' : C.money(owed));
      var av = h('span', { class: 'av', 'aria-hidden': 'true', text: initials(st.name) }); av.style.background = colorFor(st.id);
      var sub = [st.batch, st.parent].filter(Boolean).join(' · ') || (st.phone ? st.phone : 'WhatsApp number nahi');
      var acts = null;
      if (r.status === 'pending' || r.status === 'overdue') {
        acts = h('div', { class: 'i-acts' }, [
          h('button', { type: 'button', class: 'btn ghost paidbtn', text: '✓ Fees mili', onclick: function (e) { e.stopPropagation(); openPay(st.id); } }),
          h('button', { type: 'button', class: 'btn wa', text: 'Reminder', onclick: function (e) { e.stopPropagation(); remind(st.id); } })
        ]);
      }
      var li = h('li', { class: 'item', tabindex: '0', role: 'button', 'aria-label': st.name + ', ' + STATUS_TXT[r.status] + (owed && r.status !== 'paid' ? ', ' + C.money(owed) + ' baqi' : ''),
        onclick: function () { openDetail(st.id); }, onkeydown: function (e) { if (e.key === 'Enter' && e.target === li) openDetail(st.id); } }, [
        av,
        h('p', { class: 'i-name', text: st.name }),
        h('div', { class: 'i-right' }, [h('span', { class: 'i-amt', text: amt }), h('span', { class: 'chip ' + r.status, text: STATUS_TXT[r.status] })]),
        h('p', { class: 'i-sub', text: sub }),
        acts
      ]);
      list.appendChild(li);
    });
    var empty = $('#empty');
    if (!state.students.length) { empty.hidden = false; empty.textContent = 'Abhi koi student nahi. "+ Student" dabayein.'; }
    else if (!rows.length) { empty.hidden = false; empty.textContent = filter === 'paid' ? 'Is mahine abhi kisi ne fees nahi di.' : (filter === 'all' ? 'Koi nateeja nahi.' : 'Waah! Is list mein koi nahi. 🎉'); }
    else empty.hidden = true;
  }

  /* ---------- dialogs ---------- */
  function openDlg(id) { var d = $(id); if (!d.open) d.showModal(); return d; }
  $$('dialog').forEach(function (d) {
    d.addEventListener('click', function (e) { if (e.target === d || (e.target.closest && e.target.closest('[data-close]'))) d.close(); });
  });
  function setErrs(form, errs) {
    $$('[data-err]', form).forEach(function (p) { p.textContent = errs[p.getAttribute('data-err')] || ''; });
    $$('input', form).forEach(function (i) { i.classList.toggle('bad', !!errs[i.name]); });
  }

  // student add / edit
  var editingId = null;
  function openStudent(id) {
    editingId = id || null;
    var f = $('#fStudent'), st = id ? student(id) : null; setErrs(f, {});
    $('#stTitle').textContent = st ? 'Student edit karein' : 'Naya student';
    f.name.value = st ? st.name : ''; f.parent.value = st ? st.parent : ''; f.phone.value = st ? st.phone : '';
    f.fee.value = st ? C.feeFor(st, month > st.start ? month : st.start) || st.fees[st.fees.length - 1].fee : (state.settings.defaultFee || '');
    f.start.value = st ? st.start : month; f.batch.value = st ? st.batch : '';
    $('#feeNote').hidden = !st; $('#feeNote').textContent = st ? 'Fees badli to nayi fees ' + C.monthLabel(month, true) + ' se lagegi. Pichle mahine waise hi rahenge.' : '';
    openDlg('#dlgStudent'); setTimeout(function () { f.name.focus(); }, 50);
  }
  $('#fStudent').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, r = C.validateStudent({ name: f.name.value, parent: f.parent.value, phone: f.phone.value, fee: f.fee.value, start: f.start.value, batch: f.batch.value }, month);
    setErrs(f, r.errors); if (!r.ok) return;
    var v = r.value;
    if (editingId) {
      var st = student(editingId);
      st.name = v.name; st.parent = v.parent; st.phone = v.phone; st.batch = v.batch;
      if (v.start !== st.start) {
        var atStart = st.fees[0].fee;
        st.fees.forEach(function (x) { if (x.from <= v.start) atStart = x.fee; });
        st.fees = [{ from: v.start, fee: atStart }].concat(st.fees.filter(function (x) { return x.from > v.start; }));
        st.start = v.start;
        if (st.end && st.end < st.start) st.end = st.start;
      }
      var from = month > st.start ? month : st.start;
      if (C.feeFor(st, from) !== v.fee) {
        st.fees = st.fees.filter(function (x) { return x.from !== from; });
        st.fees.push({ from: from, fee: v.fee }); st.fees.sort(function (a, b) { return a.from < b.from ? -1 : 1; });
        if (st.fees[0].from > st.start) st.fees[0].from = st.start;
      }
      toast('Save ho gaya.');
    } else {
      state.students.push({ id: C.uid(), name: v.name, parent: v.parent, phone: v.phone, batch: v.batch, start: v.start, end: null, fees: [{ from: v.start, fee: v.fee }] });
      toast(v.name + ' add ho gaya.');
    }
    save(); $('#dlgStudent').close(); render();
    if (editingId && $('#dlgDetail').open) openDetail(editingId);
  });

  // payment
  var payingId = null;
  function openPay(id) {
    payingId = id; var st = student(id), f = $('#fPay'); setErrs(f, {});
    var bal = C.balance(st, state.payments, month), fee = C.feeFor(st, month) || st.fees[st.fees.length - 1].fee;
    var dues = C.unpaidMonths(st, state.payments, month);
    $('#payWho').textContent = st.name + (bal > 0 ? ' — baqi ' + C.money(bal) + (dues.length ? ' (' + C.monthsText(dues) + ')' : '') : ' — koi baqaya nahi (advance le rahe hain)');
    f.amount.value = bal > 0 ? bal : fee;
    var tk = C.dateKey(today); f.date.value = C.monthKey(today) === month ? tk : (month < C.monthKey(today) ? month + '-' + String(state.settings.dueDay).padStart(2, '0') : tk);
    f.method.value = 'cash'; $$('input[name=method]', f).forEach(function (r) { r.checked = r.value === 'cash'; });
    var q = $('#payQuick'); q.textContent = '';
    var opts = {}; if (bal > 0) opts['Poora baqi ' + C.money(bal)] = bal; opts['1 mahina ' + C.money(fee)] = fee;
    if (bal > fee && Math.round(bal / 2) !== fee) opts['Aadha ' + C.money(Math.round(bal / 2))] = Math.round(bal / 2);
    Object.keys(opts).forEach(function (k) { q.appendChild(h('button', { type: 'button', text: k, onclick: function () { f.amount.value = opts[k]; } })); });
    openDlg('#dlgPay');
  }
  $('#fPay').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, checked = $('input[name=method]:checked', f);
    var r = C.validatePayment({ amount: f.amount.value, date: f.date.value, method: checked ? checked.value : 'cash' });
    setErrs(f, r.errors); if (!r.ok) return;
    state.counter += 1;
    var p = { id: C.uid(), sid: payingId, amount: r.value.amount, date: r.value.date, method: r.value.method, no: C.receiptNo(state.counter) };
    state.payments.push(p); save();
    $('#dlgPay').close(); render();
    showReceipt(p);
    if ($('#dlgDetail').open) openDetail(payingId);
  });
  function showReceipt(p) {
    var st = student(p.sid), after = C.balance(st, state.payments, C.monthKey(today) > p.date.slice(0, 7) ? C.monthKey(today) : p.date.slice(0, 7));
    var text = C.receiptText(state.settings, st, p, after), phone = C.normalizePhone(st.phone);
    $('#rcText').textContent = text;
    var send = $('#rcSend');
    if (phone) { send.hidden = false; send.href = C.waLink(phone, text); } else send.hidden = true;
    $('#rcCopy').onclick = function () { copy(text).then(function () { toast('Receipt copy ho gayi.'); }); };
    openDlg('#dlgReceipt');
  }

  // reminder
  function remind(id) {
    var st = student(id), text = C.reminderText(state.settings, st, state.payments, month, today);
    if (!C.normalizePhone(st.phone)) {
      copy(text).then(function () { toast('WhatsApp number nahi hai. Message copy ho gaya, khud paste kar dein.'); });
      return false;
    }
    openWa(st.phone, text); return true;
  }
  $('#remindAll').addEventListener('click', function () {
    var ql = $('#qList'); ql.textContent = '';
    var rows = state.students.map(function (st) { return { st: st, status: C.status(st, state.payments, month, today, state.settings.dueDay), bal: C.balance(st, state.payments, month) }; })
      .filter(function (r) { return (r.status === 'pending' || r.status === 'overdue') && r.bal > 0; })
      .sort(function (a, b) { return (a.status === 'overdue' ? 0 : 1) - (b.status === 'overdue' ? 0 : 1) || b.bal - a.bal; });
    $('#qTitle').textContent = 'Reminders (' + rows.length + ')';
    rows.forEach(function (r) {
      var li = h('li', null, [
        h('div', { class: 'q-t' }, [h('b', { text: r.st.name }), h('span', { class: 'small', text: C.money(r.bal) + ' · ' + STATUS_TXT[r.status] + (C.normalizePhone(r.st.phone) ? '' : ' · number nahi') })])
      ]);
      li.appendChild(h('button', { type: 'button', class: 'btn wa sm', text: C.normalizePhone(r.st.phone) ? 'WhatsApp' : 'Copy', onclick: function () { remind(r.st.id); li.classList.add('sent'); } }));
      ql.appendChild(li);
    });
    openDlg('#dlgQueue');
  });

  // detail
  function openDetail(id) {
    var st = student(id); if (!st) return;
    var body = $('#dtBody'); body.textContent = '';
    $('#dtName').textContent = st.name;
    var stt = C.status(st, state.payments, month, today, state.settings.dueDay), bal = C.balance(st, state.payments, month);
    body.appendChild(h('div', { class: 'dt-top' }, [
      h('div', null, [h('div', { class: 'small', text: bal < 0 ? 'Advance' : 'Baqi (' + C.monthLabel(month, true) + ' tak)' }), h('div', { class: 'big', text: C.money(Math.abs(bal)) })]),
      h('span', { class: 'chip ' + stt, text: STATUS_TXT[stt] })
    ]));
    var fee = C.feeFor(st, month) || st.fees[st.fees.length - 1].fee;
    body.appendChild(h('p', { class: 'dt-meta', text: [C.money(fee) + ' / mahina', 'shuru ' + C.monthLabel(st.start, true), st.end ? 'aakhri mahina ' + C.monthLabel(st.end, true) : null, st.batch, st.parent, st.phone].filter(Boolean).join(' · ') }));
    var dues = C.unpaidMonths(st, state.payments, month);
    if (dues.length) {
      body.appendChild(h('p', { class: 'dt-h', text: 'Baqi mahine' }));
      body.appendChild(h('div', { class: 'dues' }, dues.map(function (u) { return h('span', { class: 'chip ' + (stt === 'overdue' ? 'overdue' : 'pending'), text: C.monthLabel(u.month, true) + ' · ' + C.money(u.owed) }); })));
    }
    var acts = h('div', { class: 'dt-acts' });
    acts.appendChild(h('button', { type: 'button', class: 'btn ok' + (bal > 0 ? '' : ' full'), text: '✓ Fees mili', onclick: function () { openPay(id); } }));
    if (bal > 0) acts.appendChild(h('button', { type: 'button', class: 'btn wa', text: 'Reminder', onclick: function () { remind(id); } }));
    body.appendChild(acts);

    var pays = state.payments.filter(function (p) { return p.sid === id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    body.appendChild(h('p', { class: 'dt-h', text: 'Payments (' + pays.length + ')' }));
    if (!pays.length) body.appendChild(h('p', { class: 'small', text: 'Abhi koi payment nahi.' }));
    else body.appendChild(h('ul', { class: 'hist' }, pays.map(function (p) {
      return h('li', null, [
        h('span', null, [h('b', { text: C.money(p.amount) }), ' · ' + p.date.split('-').reverse().join('-') + ' · ' + C.METHODS[p.method] + ' · ' + p.no]),
        h('span', null, [
          h('button', { type: 'button', class: 'link', text: 'Receipt', onclick: function () { showReceipt(p); } }), ' ',
          h('button', { type: 'button', class: 'del', 'aria-label': 'Delete payment ' + p.no, text: '×', onclick: function () {
            if (!confirm('Yeh payment (' + C.money(p.amount) + ', ' + p.no + ') delete karein?')) return;
            state.payments = state.payments.filter(function (x) { return x.id !== p.id; }); save(); render(); openDetail(id);
          } })
        ])
      ]);
    })));

    var more = h('div', { class: 'dt-more' }, [
      h('button', { type: 'button', class: 'link', text: 'Edit', onclick: function () { openStudent(id); } }),
      st.end ? h('button', { type: 'button', class: 'link', text: 'Wapas active karein', onclick: function () { st.end = null; save(); render(); openDetail(id); } })
        : h('button', { type: 'button', class: 'link', text: 'Chhor diya (' + C.monthLabel(month, true) + ' aakhri)', onclick: function () {
          if (!confirm(st.name + ' ki fees ' + C.monthLabel(month, true) + ' ke baad band? Purana baqaya rahega.')) return;
          st.end = month < st.start ? st.start : month; save(); render(); openDetail(id);
        } }),
      h('button', { type: 'button', class: 'link danger', text: 'Delete', onclick: function () {
        if (!confirm(st.name + ' aur us ki saari payments hamesha ke liye delete karein?')) return;
        state.students = state.students.filter(function (x) { return x.id !== id; });
        state.payments = state.payments.filter(function (x) { return x.sid !== id; });
        save(); $('#dlgDetail').close(); render(); toast('Delete ho gaya.');
      } })
    ]);
    body.appendChild(more);
    openDlg('#dlgDetail');
  }

  // settings
  function openSettings() {
    var f = $('#fSettings'), s = state.settings;
    f.name.value = s.name; f.teacher.value = s.teacher; f.payDetails.value = s.payDetails; f.dueDay.value = s.dueDay; f.defaultFee.value = s.defaultFee;
    var lb = localStorage.getItem(BACKUP_KEY);
    $('#lastBackup').textContent = 'Data sirf is phone par hai. ' + (lb ? 'Aakhri backup: ' + lb + '.' : 'Abhi tak koi backup nahi liya.');
    openDlg('#dlgSettings');
  }
  $('#fSettings').addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target;
    state.settings = C.cleanState({ settings: { name: f.name.value, teacher: f.teacher.value, payDetails: f.payDetails.value, dueDay: f.dueDay.value, defaultFee: f.defaultFee.value } }).settings;
    save(); $('#dlgSettings').close(); render(); toast('Settings save ho gayi.');
  });
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type })), a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  $('#doBackup').addEventListener('click', function () {
    download('feeyaad-backup-' + C.dateKey(new Date()) + '.json', C.backupText(state), 'application/json');
    localStorage.setItem(BACKUP_KEY, new Date().toLocaleDateString('en-GB')); openSettings(); toast('Backup file download ho gayi. Isay sambhal kar rakhein.');
  });
  $('#doCsv').addEventListener('click', function () { download('feeyaad-' + month + '.csv', '\ufeff' + C.csv(state, month, today), 'text/csv'); });
  $('#doRestore').addEventListener('change', function (e) {
    var file = e.target.files[0]; e.target.value = ''; if (!file) return;
    var rd = new FileReader();
    rd.onload = function () {
      var st = C.parseBackup(String(rd.result));
      if (!st) { toast('Yeh FeeYaad ki backup file nahi lagti.'); return; }
      if (!confirm('Backup se ' + st.students.length + ' students aur ' + st.payments.length + ' payments wapas laayein? Abhi wala data us se badal jayega.')) return;
      state = st; localStorage.removeItem(DEMO_KEY); save(); $('#dlgSettings').close(); render(); toast('Backup wapas aa gaya.');
    };
    rd.readAsText(file);
  });
  $('#wipe').addEventListener('click', function () {
    if (!confirm('Is phone se SAB students aur payments mitaa dein? Backup ke baghair wapas nahi aayega.')) return;
    state = C.cleanState(null); localStorage.removeItem(DEMO_KEY); save(); $('#dlgSettings').close(); render();
  });

  /* ---------- demo ---------- */
  function demoState() {
    var m0 = C.monthKey(today), m1 = C.addMonths(m0, -1), m2 = C.addMonths(m0, -2), day = function (m, d) { return m + '-' + String(d).padStart(2, '0'); };
    var td = Math.min(today.getDate(), 28);
    var S = function (id, name, parent, batch, fee, start) { return { id: id, name: name, parent: parent, phone: '', batch: batch, start: start, end: null, fees: [{ from: start, fee: fee }] }; };
    var students = [
      S('d1', 'Ali Raza', 'Imran sahab', 'Class 8', 3000, m2), S('d2', 'Fatima Noor', 'Noor sahiba', 'Class 8', 3000, m2),
      S('d3', 'Hamza Khan', 'Khan sahab', 'Class 9', 3500, m2), S('d4', 'Ayesha Tariq', 'Tariq sahab', 'Class 9', 3500, m1),
      S('d5', 'Usman Ali', 'Ali sahab', 'Class 10', 4000, m2), S('d6', 'Zainab Bibi', 'Bibi sahiba', 'Class 10', 4000, m0)
    ];
    var P = function (sid, amount, date, method, i) { return { id: 'p' + i, sid: sid, amount: amount, date: date, method: method, no: C.receiptNo(i) }; };
    var payments = [
      P('d1', 3000, day(m2, 5), 'cash', 1), P('d1', 3000, day(m1, 6), 'easypaisa', 2), P('d1', 3000, day(m0, Math.min(3, td)), 'jazzcash', 3),
      P('d2', 3000, day(m2, 8), 'cash', 4), P('d2', 3000, day(m1, 9), 'cash', 5),
      P('d3', 3500, day(m2, 4), 'bank', 6),
      P('d4', 3500, day(m1, 10), 'easypaisa', 7), P('d4', 3500, day(m0, Math.min(2, td)), 'easypaisa', 8),
      P('d5', 4000, day(m2, 7), 'cash', 9), P('d5', 4000, day(m1, 7), 'cash', 10), P('d5', 2000, day(m0, Math.min(4, td)), 'cash', 11)
    ];
    return C.cleanState({ settings: { name: 'Bright Academy', teacher: 'Miss Sana', payDetails: 'Easypaisa 03XX XXXXXXX (Sana)', dueDay: 10, defaultFee: 3000 }, students: students, payments: payments, counter: 11 });
  }

  /* ---------- events ---------- */
  $('#start').addEventListener('click', function () { openSettings(); });
  $('#tryDemo').addEventListener('click', function () { state = demoState(); localStorage.setItem(DEMO_KEY, '1'); save(); render(); toast('Example academy load ho gayi.'); });
  $('#clearDemo').addEventListener('click', function () {
    if (!confirm('Example data hata kar apna data shuru karein?')) return;
    state = C.cleanState(null); localStorage.removeItem(DEMO_KEY); save(); render(); openSettings();
  });
  $('#openSettings').addEventListener('click', openSettings);
  $('#addStudent').addEventListener('click', function () { openStudent(null); });
  $('#prevMonth').addEventListener('click', function () { month = C.addMonths(month, -1); render(); });
  $('#nextMonth').addEventListener('click', function () { month = C.addMonths(month, 1); render(); });
  $$('.tab').forEach(function (t) { t.addEventListener('click', function () { filter = t.getAttribute('data-filter'); renderList(); }); });
  $$('.h-chip').forEach(function (t) { t.addEventListener('click', function () { filter = t.getAttribute('data-filter'); renderList(); $('.tools').scrollIntoView({ behavior: 'smooth', block: 'start' }); }); });
  $('#search').addEventListener('input', renderList);
  $('#batchFilter').addEventListener('change', renderList);
  window.addEventListener('storage', function (e) { if (e.key === KEY) { load(); render(); } });

  load(); render();
})();
