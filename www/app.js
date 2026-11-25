// UI + storage. Data lives on the phone in IndexedDB (no 5 MB limit), saved one month per record
// so a tap rewrites only this month, not years of history. Google Sheet is an optional copy.
const KEY = 'pigmy-v1'; // old localStorage key (v1.0/1.1), migrated once and left untouched
const db = { customers: [], entries: [], deposits: [], settings: { commission: 3, lang: 'en-IN', sheetUrl: '', agent: '' } };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rs = n => '₹' + Number(n).toLocaleString('en-IN');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const localToday = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in phone's timezone
const native = !!window.Capacitor?.isNativePlatform?.();
const P = window.Capacitor?.Plugins || {};
const PAGE = 200; // rows drawn at once; keeps every tap instant with 500+ shops

let tab = 'today', search = '', status = 'pending', area = '', limit = PAGE;
const dayInput = $('#day');
dayInput.value = localToday();
dayInput.onchange = () => { limit = PAGE; render(); };
const day = () => dayInput.value || localToday();
const allStats = () => stats(db.entries, db.customers, day(), db.settings.commission, db.deposits);

// ---------- Storage (IndexedDB) ----------
let idb, saveTimer;
const dirty = new Set();
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = tx => new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
const meta = () => ({ customers: db.customers, deposits: db.deposits, settings: db.settings });

async function load() {
  const open = indexedDB.open('pigmy', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  idb = await req(open);
  const st = idb.transaction('kv').objectStore('kv');
  const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
  const kv = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
  if (kv.meta) {
    Object.assign(db, kv.meta);
    db.entries = keys.filter(k => k.startsWith('m:')).flatMap(k => kv[k]);
  } else if (localStorage.getItem(KEY)) {
    Object.assign(db, JSON.parse(localStorage.getItem(KEY)));
    db.entries = db.entries.map(({ cid, date, amt, imported }) => (imported ? { cid, date, amt, imported } : { cid, date, amt }));
    await writeAll();
  }
  db.deposits ||= [];
  navigator.storage?.persist?.();
  reindex();
}

// Mark what changed; written 300 ms later (and immediately when the app goes to background).
function save(month) {
  dirty.add(month ? 'm:' + month : 'meta');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}
async function flush() {
  clearTimeout(saveTimer);
  if (!dirty.size || !idb) return;
  const keys = [...dirty]; dirty.clear();
  try {
    const tx = idb.transaction('kv', 'readwrite'), st = tx.objectStore('kv');
    for (const k of keys) {
      if (k === 'meta') { st.put(meta(), 'meta'); continue; }
      const rows = db.entries.filter(e => e.date.startsWith(k.slice(2)));
      rows.length ? st.put(rows, k) : st.delete(k);
    }
    await done(tx);
  } catch (e) {
    keys.forEach(k => dirty.add(k));
    toast('⚠️ Could not save! ' + (e?.message || e) + ' Take a backup now.');
  }
}
// Bulk changes (import, restore, delete): rewrite everything in one all-or-nothing transaction.
async function writeAll() {
  dirty.clear();
  const tx = idb.transaction('kv', 'readwrite'), st = tx.objectStore('kv');
  st.clear();
  st.put(meta(), 'meta');
  const byMonth = {};
  for (const e of db.entries) (byMonth[e.date.slice(0, 7)] ||= []).push(e);
  for (const m in byMonth) st.put(byMonth[m], 'm:' + m);
  await done(tx);
}
document.addEventListener('visibilitychange', () => document.hidden && flush());
P.App?.addListener('pause', flush);

// date -> (cid -> entry), so "is this shop done today?" is instant even with years of entries
let dayIdx = new Map();
function reindex() {
  dayIdx = new Map();
  for (const e of db.entries) {
    if (!dayIdx.has(e.date)) dayIdx.set(e.date, new Map());
    dayIdx.get(e.date).set(e.cid, e);
  }
}
const entryFor = (cid, date) => dayIdx.get(date)?.get(cid);

// One entry per customer per day; amount 0 removes it.
function setEntry(cid, date, amt) {
  const old = entryFor(cid, date);
  if (old && amt > 0) old.amt = amt;
  else if (old) { db.entries.splice(db.entries.indexOf(old), 1); dayIdx.get(date).delete(cid); }
  else if (amt > 0) {
    const e = { cid, date, amt };
    db.entries.push(e);
    if (!dayIdx.has(date)) dayIdx.set(date, new Map());
    dayIdx.get(date).set(cid, e);
  }
  save(date.slice(0, 7));
}

function collect(cid) {
  const c = db.customers.find(x => x.id === cid), d = day();
  setEntry(cid, d, c.daily);
  render();
  toast(`${c.name} ${rs(c.daily)} ✓`, () => { setEntry(cid, d, 0); render(); });
}

function toast(msg, undo) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(msg)}</span>`;
  if (undo) {
    const b = document.createElement('button');
    b.textContent = 'UNDO';
    b.onclick = () => { t.remove(); undo(); };
    t.append(b);
  }
  document.body.append(t); setTimeout(() => t.remove(), undo ? 4000 : 3000);
}

// WhatsApp etc. In the APK, navigating to an outside URL hands it to Android.
const openExt = url => (native ? (location.href = url) : open(url));
const whatsapp = (text, phone = '') => {
  phone = phone.replace(/\D/g, '').replace(/^0/, '');
  openExt(`https://wa.me/${phone.length === 10 ? '91' + phone : phone}?text=${encodeURIComponent(text)}`);
};

// ---------- Helpers for big lists ----------
const COLORS = ['#0f766e', '#7c3aed', '#c2410c', '#1d4ed8', '#be185d', '#4d7c0f', '#a16207', '#0369a1'];
const colorOf = s => COLORS[[...String(s)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORS.length];
const avatar = c => `<div class="av" style="background:${colorOf(c.area || c.name)}">${esc([...c.name][0] || '?').toUpperCase()}</div>`;
const areas = () => [...new Set(db.customers.map(c => c.area).filter(Boolean))].sort();
// Visit order: shops with a number first (1, 2, 3…), then the rest in the order they were added.
const routeOrder = () => db.customers.map((c, i) => [c, i])
  .sort((a, b) => (+a[0].order || 1e9) - (+b[0].order || 1e9) || a[1] - b[1]).map(x => x[0]);
const matches = (c, q) => !q || `${c.name} ${c.shop} ${c.acc} ${c.area}`.toLowerCase().includes(q);
const sub = c => [c.shop, c.acc && '#' + c.acc, c.area].filter(Boolean).map(esc).join(' · ');
const moreBtn = n => (n > 0 ? `<div class="more"><button class="ghost" onclick="limit+=PAGE;render()">Show ${Math.min(n, PAGE)} more (${n} left)</button></div>` : '');
const areaChips = () => {
  const list = areas();
  return list.length ? `<div class="chips">${['', ...list].map(a =>
    `<button class="${a === area ? 'on' : ''}" onclick="area=${esc(JSON.stringify(a))};limit=PAGE;render()">${a ? esc(a) : 'All areas'}</button>`).join('')}</div>` : '';
};

// ---------- Tabs ----------
const views = {
  today() {
    const d = day(), s = allStats(), q = search.toLowerCase();
    const inArea = routeOrder().filter(c => !area || c.area === area);
    const shown = inArea.filter(c => matches(c, q));
    const doneList = shown.filter(c => entryFor(c.id, d)), pending = shown.filter(c => !entryFor(c.id, d));
    const list = status === 'pending' ? pending : status === 'done' ? doneList : shown;
    const lastSafe = Math.max(db.settings.lastSync || 0, db.settings.lastBackup || 0);
    const needBackup = db.entries.length && Date.now() - lastSafe > 86400000;
    const pct = db.customers.length ? Math.round((s.todayCount / db.customers.length) * 100) : 0;
    const areaDone = area ? inArea.filter(c => entryFor(c.id, d)).length : 0;
    return `
      ${needBackup ? `<div class="card warnbox" onclick="tab='settings';render()">⚠️ Not backed up ${lastSafe ? 'since ' + new Date(lastSafe).toLocaleDateString() : 'yet'}. Tap to back up now.</div>` : ''}
      <div class="card hero">
        <div class="row">
          <div class="grow"><div class="mut">Collected ${d === localToday() ? 'today' : d}</div><div class="big">${rs(s.todayTotal)}</div></div>
          <div style="text-align:right"><div class="mid">${s.todayCount} / ${db.customers.length}</div><div class="mut">shops</div></div>
        </div>
        <div class="bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
        <div class="row mut info"><span class="grow">💵 Cash in hand <b>${rs(s.cashInHand)}</b></span>${s.depositedToday ? `<span>🏦 ${rs(s.depositedToday)} deposited</span>` : ''}${area ? `<span>${esc(area)}: ${areaDone}/${inArea.length}</span>` : ''}</div>
        ${db.customers.length ? `<div class="row" style="margin-top:10px">
          <button class="ghost grow" onclick="askDeposit()">🏦 Bank deposit</button>
          <button class="ghost grow" onclick="shareDay()">📤 Share list</button></div>` : ''}
      </div>
      ${db.customers.length ? `<div class="tools">
        <input id="q" type="search" placeholder="🔍 Search name, shop, account, area" value="${esc(search)}">
        <div class="seg" role="tablist">
          ${[['pending', `To collect ${pending.length}`], ['done', `Done ${doneList.length}`], ['all', `All ${shown.length}`]].map(([k, l]) =>
            `<button role="tab" aria-selected="${status === k}" class="${status === k ? 'on' : ''}" onclick="status='${k}';limit=PAGE;render()">${l}</button>`).join('')}
        </div>
        ${areaChips()}
      </div>` : ''}
      <div class="card list">
        ${!db.customers.length ? `<div class="empty"><p>No customers yet.</p><button onclick="editCustomer()">+ Add first customer</button>
          <p>Have old records? <a href="#" onclick="tab='settings';render();return false">Import them in Settings</a>.</p></div>` : ''}
        ${db.customers.length && !list.length ? `<div class="empty">${status === 'pending' && !q ? '🎉 All shops collected here!' : 'No shops match.'}</div>` : ''}
        ${list.slice(0, limit).map(c => {
          const e = entryFor(c.id, d);
          return e ? `
          <div class="cust done">
            ${avatar(c)}
            <div class="grow" onclick="showCustomer('${c.id}')"><div class="name">✓ ${esc(c.name)}</div><div class="mut">${sub(c)}</div></div>
            <span class="paid">${rs(e.amt)}</span>
            <button class="ghost icon" onclick="askAmount('${c.id}')" aria-label="Edit amount for ${esc(c.name)}">✏️</button>
          </div>` : `
          <div class="cust">
            ${avatar(c)}
            <div class="grow" onclick="showCustomer('${c.id}')"><div class="name">${esc(c.name)}</div><div class="mut">${sub(c)}</div></div>
            <button class="ghost icon" onclick="askAmount('${c.id}')" aria-label="Other amount for ${esc(c.name)}">✏️</button>
            <button class="collect" onclick="collect('${c.id}')" aria-label="Collect ${rs(c.daily)} from ${esc(c.name)}">+${rs(c.daily)}</button>
          </div>`;
        }).join('')}
        ${moreBtn(list.length - limit)}
      </div>`;
  },

  customers() {
    const s = allStats(), q = search.toLowerCase();
    const list = routeOrder().filter(c => (!area || c.area === area) && matches(c, q));
    return `
      <button onclick="editCustomer()" style="width:100%;margin-bottom:8px">+ Add customer</button>
      <div class="tools">
        <input id="q" type="search" placeholder="🔍 Search ${db.customers.length} customers" value="${esc(search)}">
        ${areaChips()}
      </div>
      <p class="mut">Set an <b>Area</b> and <b>Visit order</b> on each shop (Edit) to sort the Today list the way he walks.</p>
      <div class="card list">
        ${list.slice(0, limit).map(c => `
          <div class="cust" onclick="showCustomer('${c.id}')">
            ${avatar(c)}
            <div class="grow"><div class="name">${c.order ? `<span class="pill">${esc(c.order)}</span> ` : ''}${esc(c.name)}</div><div class="mut">${sub(c)} · daily ${rs(c.daily)}</div></div>
            <div style="text-align:right"><div class="paid">${rs(s.byCust[c.id].total)}</div><div class="mut">balance</div></div>
          </div>`).join('') || '<div class="empty">No customers.</div>'}
        ${moreBtn(list.length - limit)}
      </div>`;
  },

  reports() {
    const d = day(), s = allStats();
    const last = lastNDays(db.entries, d, 30);
    const max = Math.max(1, ...last.map(x => x.amt));
    const deps = [...db.deposits].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
    const capped = (arr, fn, empty) => (arr.slice(0, 20).map(fn).join('') || `<p class="mut">${empty}</p>`) +
      (arr.length > 20 ? `<p class="mut">…and ${arr.length - 20} more</p>` : '');
    return `
      <div class="grid" style="margin-bottom:12px">
        <div class="card hero"><div class="mut">Today</div><div class="big">${rs(s.todayTotal)}</div></div>
        <div class="card"><div class="mut">This month</div><div class="mid">${rs(s.monthTotal)}</div></div>
        <div class="card"><div class="mut">My commission (${db.settings.commission}%)</div><div class="mid">${rs(s.commission)}</div></div>
        <div class="card"><div class="mut">Avg per working day</div><div class="mid">${rs(s.avgPerDay)}</div></div>
        <div class="card"><div class="mut">💵 Cash in hand</div><div class="mid">${rs(s.cashInHand)}</div></div>
        <div class="card"><div class="mut">All customers' balance</div><div class="mid">${rs(s.grandTotal)}</div></div>
      </div>
      <div class="card">
        <div class="mut" style="margin-bottom:8px">Last 30 days</div>
        <div class="bars">${last.map(x => `<div title="${x.date}: ${rs(x.amt)}" style="height:${(x.amt / max) * 100}%"></div>`).join('')}</div>
        <div class="row mut"><span class="grow">${last[0].date.slice(5)}</span><span>${last[29].date.slice(5)}</span></div>
      </div>
      <div class="card list"><p><b>⏳ Maturing in next 30 days</b></p>
        ${capped(s.maturing, m => `<div class="cust" onclick="showCustomer('${m.c.id}')"><span class="grow">${esc(m.c.name)}<div class="mut">${m.date} · ${rs(s.byCust[m.c.id].total)}</div></span><span class="pill ${m.left < 0 ? 'warn' : ''}">${m.left < 0 ? 'matured' : m.left + ' days'}</span></div>`, 'None. (Set start date + months on a customer to track this.)')}
      </div>
      <div class="card list"><p><b>🏆 Top savers this month</b></p>
        ${capped(s.top, b => `<div class="cust"><span class="grow">${esc(b.c.name)}</span><span class="paid">${rs(b.month)}</span></div>`, 'No collections yet.')}
      </div>
      <div class="card list"><p><b>⚠️ Not paid for 3+ days</b> <span class="mut">(${s.irregular.length})</span></p>
        ${capped(s.irregular, b => `<div class="cust" onclick="showCustomer('${b.c.id}')"><span class="grow">${esc(b.c.name)}<div class="mut">${sub(b.c)}</div></span><span class="pill warn">${b.last ? `last ${b.last}` : 'no entries yet'}</span></div>`, 'Everyone is regular 👍')}
      </div>
      <div class="card list"><p><b>🏦 Bank deposits</b></p>
        ${deps.map(x => `<div class="cust"><span class="grow">${x.date}</span><span class="paid">${rs(x.amt)}</span><button class="ghost icon" aria-label="Delete deposit" onclick="delDeposit('${x.id}')">✕</button></div>`).join('') || '<p class="mut">None yet.</p>'}
      </div>
      <button onclick="downloadMonth()" style="width:100%">⬇️ Month sheet (Excel)</button>`;
  },

  settings() {
    const st = db.settings;
    return `
      <div class="card">
        <b>📥 Add old records</b>
        <p class="mut">Easiest: enter each shop's <b>balance till now</b> from his book. Either type it in when adding a customer, or fill a template in Excel / Google Sheets, save it as <b>CSV</b>, and import it here.</p>
        <div class="row"><button class="ghost grow" onclick="template('balance')">Template: balances</button><button class="ghost grow" onclick="template('daily')">Template: daily history</button></div>
        <button style="width:100%;margin-top:10px" onclick="$('#imp').click()">Import CSV file</button>
        <input type="file" id="imp" accept=".csv,text/csv,text/comma-separated-values,text/plain" hidden onchange="importFile(this.files[0]);this.value=''">
      </div>
      <div class="card">
        <label for="s-agent">Agent name (shown on receipts)</label><input id="s-agent" value="${esc(st.agent)}">
        <label for="s-com">Commission %</label><input id="s-com" type="number" step="0.1" value="${st.commission}">
        <label for="s-lang">Voice language</label>
        <select id="s-lang">
          <option value="en-IN" ${st.lang === 'en-IN' ? 'selected' : ''}>English (India)</option>
          <option value="kn-IN" ${st.lang === 'kn-IN' ? 'selected' : ''}>ಕನ್ನಡ (Kannada)</option>
          <option value="hi-IN" ${st.lang === 'hi-IN' ? 'selected' : ''}>हिन्दी (Hindi)</option>
        </select>
        <button onclick="saveSettings()" style="margin-top:12px">Save</button>
      </div>
      <div class="card">
        <b>☁️ Google Sheet backup</b>
        <p class="mut">Paste the Web App URL from the Apps Script setup (see README). Data is copied to your own Google Sheet.</p>
        <input id="s-url" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(st.sheetUrl)}">
        <div class="row" style="margin-top:10px"><button onclick="saveSettings()" class="ghost">Save URL</button><button onclick="syncSheet()">Sync now</button></div>
        <p class="mut">${st.lastSync ? 'Last synced: ' + new Date(st.lastSync).toLocaleString() : 'Never synced'}</p>
      </div>
      <div class="card">
        <b>💾 Backup file</b>
        <p class="mut">Save it to WhatsApp (send to yourself) or Google Drive. Restore it on a new phone.</p>
        <div class="row" style="margin-top:10px">
          <button class="ghost grow" onclick="backup()">Save backup</button>
          <button class="ghost grow" onclick="$('#restore').click()">Restore</button>
          <input type="file" id="restore" accept=".json,application/json" hidden onchange="restore(this.files[0]);this.value=''">
        </div>
        <p class="mut">${st.lastBackup ? 'Last backup: ' + new Date(st.lastBackup).toLocaleString() : ''}</p>
        <p class="mut">${db.customers.length} customers · ${db.entries.length.toLocaleString('en-IN')} entries stored</p>
      </div>`;
  },
};

function render() {
  const y = scrollY;
  $('#view').innerHTML = views[tab]();
  scrollTo(0, y);
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#mic').hidden = tab !== 'today';
  const q = $('#q');
  if (q) q.oninput = e => { search = e.target.value; limit = PAGE; render(); const n = $('#q'); n.focus(); n.setSelectionRange(99, 99); };
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  if (tab !== b.dataset.tab) { tab = b.dataset.tab; limit = PAGE; scrollTo(0, 0); }
  render();
});

// ---------- Dialogs ----------
const dlg = $('#dlg');
function openDlg(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
function closeDlg() { dlg.close(); render(); }

function askAmount(cid) {
  const c = db.customers.find(x => x.id === cid), e = entryFor(cid, day());
  openDlg(`
    <b>${esc(c.name)}</b> <span class="mut">${day()}</span>
    <label for="amt">Amount (0 = remove)</label>
    <input id="amt" type="number" inputmode="numeric" value="${e ? e.amt : c.daily}">
    <div class="row" style="margin-top:12px"><button class="ghost grow" onclick="closeDlg()">Cancel</button>
    <button class="grow" onclick="setEntry('${cid}', day(), Math.max(0, +$('#amt').value || 0)); closeDlg()">Save</button></div>`);
  $('#amt').select();
}

function editCustomer(cid) {
  const c = db.customers.find(x => x.id === cid) || { name: '', shop: '', phone: '', acc: '', area, daily: 100, opening: 0, start: '', months: '', order: '' };
  openDlg(`
    <b>${cid ? 'Edit' : 'New'} customer</b>
    <label for="c-name">Name *</label><input id="c-name" value="${esc(c.name)}">
    <label for="c-shop">Shop name</label><input id="c-shop" value="${esc(c.shop)}">
    <div class="grid">
      <div><label for="c-acc">Pigmy account no.</label><input id="c-acc" value="${esc(c.acc)}"></div>
      <div><label for="c-daily">Usual daily ₹</label><input id="c-daily" type="number" inputmode="numeric" value="${c.daily}"></div>
      <div><label for="c-area">Area / street</label><input id="c-area" list="area-list" value="${esc(c.area)}"></div>
      <div><label for="c-order">Visit order no.</label><input id="c-order" type="number" inputmode="numeric" placeholder="e.g. 12" value="${esc(c.order)}"></div>
    </div>
    <datalist id="area-list">${areas().map(a => `<option value="${esc(a)}">`).join('')}</datalist>
    <label for="c-phone">Phone (for WhatsApp receipt)</label><input id="c-phone" type="tel" value="${esc(c.phone)}">
    <label for="c-open">Balance till now (from old book, before using this app)</label><input id="c-open" type="number" inputmode="numeric" value="${c.opening || 0}">
    <div class="grid">
      <div><label for="c-start">Account start date</label><input id="c-start" type="date" value="${esc(c.start)}"></div>
      <div><label for="c-months">Term (months)</label><input id="c-months" type="number" inputmode="numeric" placeholder="e.g. 12" value="${esc(c.months)}"></div>
    </div>
    <div class="row" style="margin-top:14px">
      ${cid ? `<button class="danger" onclick="deleteCustomer('${cid}')">Delete</button>` : ''}
      <button class="ghost grow" onclick="closeDlg()">Cancel</button>
      <button class="grow" onclick="saveCustomer('${cid || ''}')">Save</button>
    </div>`);
}

function saveCustomer(cid) {
  const v = id => $(id).value.trim();
  if (!v('#c-name')) return toast('Name is required');
  const acc = v('#c-acc');
  const clash = acc && db.customers.find(x => x.acc === acc && x.id !== cid);
  if (clash && !confirm(`Account ${acc} is already used by ${clash.name}. Save anyway?`)) return;
  const data = {
    name: v('#c-name'), shop: v('#c-shop'), acc, phone: v('#c-phone'), area: v('#c-area'),
    order: Math.max(0, +v('#c-order') || 0) || '', daily: Math.max(0, +v('#c-daily') || 0),
    opening: Math.max(0, +v('#c-open') || 0), start: v('#c-start'), months: Math.max(0, +v('#c-months') || 0) || '',
  };
  const old = db.customers.find(x => x.id === cid);
  if (old) Object.assign(old, data); else db.customers.push({ id: uid(), ...data });
  save(); closeDlg();
}

async function deleteCustomer(cid) {
  const n = db.entries.filter(e => e.cid === cid).length;
  if (!confirm(`Delete this customer and their ${n} collection entries? This cannot be undone.`)) return;
  db.customers = db.customers.filter(c => c.id !== cid);
  db.entries = db.entries.filter(e => e.cid !== cid);
  reindex(); await writeAll(); closeDlg();
}

function showCustomer(cid) {
  const c = db.customers.find(x => x.id === cid);
  const s = allStats().byCust[cid];
  const mine = db.entries.filter(e => e.cid === cid).sort((a, b) => b.date.localeCompare(a.date));
  const monthDays = mine.filter(e => e.date.startsWith(day().slice(0, 7))).length;
  openDlg(`
    <div class="row">${avatar(c)}<div class="grow"><b>${esc(c.name)}</b><div class="mut">${sub(c)}${c.phone ? ' · ' + esc(c.phone) : ''}</div></div>
      <button class="ghost" onclick="editCustomer('${cid}')">Edit</button></div>
    <div class="grid" style="margin:12px 0">
      <div class="card hero"><div class="mut">Total balance</div><div class="mid">${rs(s.total)}</div></div>
      <div class="card"><div class="mut">This month (${monthDays} days)</div><div class="mid">${rs(s.month)}</div></div>
    </div>
    ${c.opening ? `<p class="mut">Includes ${rs(c.opening)} from the old book.</p>` : ''}
    ${c.start && c.months ? `<p class="mut">Started ${c.start} · ${c.months} months · matures <b>${maturityDate(c)}</b></p>` : ''}
    ${c.phone ? `<button style="width:100%;margin-bottom:10px" onclick="receipt('${cid}')">📲 Send WhatsApp receipt</button>` : ''}
    <div style="max-height:40vh;overflow:auto">
      ${mine.slice(0, 120).map(e => `<div class="cust"><span class="grow">${e.date}${e.imported ? ' <span class="mut">(old)</span>' : ''}</span><span class="paid">${rs(e.amt)}</span></div>`).join('') || '<p class="mut">No collections yet.</p>'}
      ${mine.length > 120 ? `<p class="mut">Showing latest 120 of ${mine.length}. Full history is in the month sheet.</p>` : ''}
    </div>
    <button class="ghost" style="width:100%;margin-top:10px" onclick="closeDlg()">Close</button>`);
}

function receipt(cid) {
  const c = db.customers.find(x => x.id === cid);
  const e = entryFor(cid, day());
  const msg = `Pigmy receipt\n${c.name} (A/c ${c.acc})\nDate: ${day()}\nPaid today: ${rs(e ? e.amt : 0)}\nTotal balance: ${rs(allStats().byCust[cid].total)}\n- ${db.settings.agent || 'Pigmy agent'}`;
  whatsapp(msg, c.phone);
}

async function shareDay() {
  const d = day(), s = allStats();
  const lines = routeOrder().filter(c => entryFor(c.id, d)).map(c => `${c.acc || '-'}  ${c.name}  ${rs(entryFor(c.id, d).amt)}`);
  if (!lines.length) return toast('Nothing collected on ' + d);
  const text = `Pigmy collection ${d}\n${db.settings.agent || ''}\n\n${lines.join('\n')}\n\nShops: ${lines.length}\nTOTAL: ${rs(s.todayTotal)}`;
  // 500 lines is too long for a wa.me link; the share sheet takes any length.
  if (native && P.Share) P.Share.share({ title: 'Pigmy collection ' + d, text }).catch(() => {});
  else whatsapp(text);
}

function askDeposit() {
  const s = allStats();
  openDlg(`
    <b>🏦 Cash deposited to bank</b> <span class="mut">${day()}</span>
    <p class="mut">Cash in hand now: ${rs(s.cashInHand)}</p>
    <label for="dep">Amount deposited</label>
    <input id="dep" type="number" inputmode="numeric" value="${Math.max(0, s.cashInHand)}">
    <div class="row" style="margin-top:12px"><button class="ghost grow" onclick="closeDlg()">Cancel</button>
    <button class="grow" onclick="addDeposit()">Save</button></div>`);
  $('#dep').select();
}
function addDeposit() {
  const amt = +$('#dep').value || 0;
  if (amt <= 0) return toast('Enter an amount');
  db.deposits.push({ id: uid(), date: day(), amt });
  save(); toast(`Deposit ${rs(amt)} saved`); closeDlg();
}
function delDeposit(id) {
  if (!confirm('Delete this deposit entry?')) return;
  db.deposits = db.deposits.filter(d => d.id !== id); save(); render();
}

// ---------- Import old records ----------
function template(kind) {
  const csv = kind === 'balance'
    ? 'Name,Account,Shop,Area,Phone,Daily,Balance till now\nRavi,101,Ravi Kirana,Main Road,9876543210,200,15400\n'
    : 'Date,Account,Name,Amount\n01-11-2026,101,Ravi,200\n02-11-2026,101,Ravi,200\n';
  saveFile(`pigmy-template-${kind}.csv`, '﻿' + csv, 'text/csv');
}

async function importFile(file) {
  if (!file) return;
  try {
    const res = importRows(parseCSV(await file.text()), db.customers, uid);
    window._import = res;
    const opened = res.customers.filter(c => c.opening).length;
    openDlg(`
      <b>Import ${esc(file.name)}</b>
      <p>• New customers: <b>${res.added.length}</b><br>• Customers with balance till now: <b>${opened}</b><br>
      • Daily entries: <b>${res.entries.length.toLocaleString('en-IN')}</b> (${rs(res.entries.reduce((a, e) => a + e.amt, 0))})</p>
      ${res.skipped.length ? `<p class="mut">⚠️ ${res.skipped.length} rows skipped (bad date/amount): ${res.skipped.slice(0, 15).join(', ')}${res.skipped.length > 15 ? '…' : ''}</p>` : ''}
      <p class="mut">Entries for the same shop + date replace what's already in the app.</p>
      <div class="row"><button class="ghost grow" onclick="closeDlg()">Cancel</button><button class="grow" onclick="applyImport()">Import</button></div>`);
  } catch (err) { toast('Import failed: ' + err.message); }
}
async function applyImport() {
  const r = window._import;
  const key = e => e.cid + '|' + e.date;
  const incoming = new Set(r.entries.map(key));
  db.customers = r.customers;
  db.entries = db.entries.filter(e => !incoming.has(key(e))).concat(r.entries);
  reindex();
  try { await writeAll(); toast('Imported ✓'); } catch (e) { toast('⚠️ Import not saved: ' + e.message); }
  closeDlg();
}

// ---------- Voice ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
$('#mic').onclick = async () => {
  if (!db.customers.length) return toast('Add customers first');
  if (native && P.SpeechRecognition) {
    try {
      const perm = await P.SpeechRecognition.requestPermissions();
      if (perm.speechRecognition !== 'granted') return toast('Allow microphone to use voice');
      const r = await P.SpeechRecognition.start({ language: db.settings.lang, maxResults: 1, popup: true, partialResults: false });
      if (r.matches?.length) confirmVoice(r.matches[0]);
    } catch (e) { toast('Voice error: ' + (e.message || e)); }
    return;
  }
  if (!SR) return toast('Voice not supported here.');
  const r = new SR();
  r.lang = db.settings.lang; r.interimResults = false;
  r.onstart = () => $('#mic').classList.add('live');
  r.onend = () => $('#mic').classList.remove('live');
  r.onerror = e => toast('Voice error: ' + e.error);
  r.onresult = ev => confirmVoice(ev.results[0][0].transcript);
  r.start();
};

function confirmVoice(text) {
  // Prefer shops in the selected area, so "Ravi" means the Ravi on today's street.
  const pool = area ? db.customers.filter(c => c.area === area) : db.customers;
  const items = parseVoice(text, pool).map(it => (it.cid || !area || !it.name ? it : { ...it, cid: matchCustomer(it.name, db.customers)?.id ?? null }));
  window._voice = items;
  const opts = routeOrder().map(c => [c.id, `${c.name}${c.shop ? ' · ' + c.shop : ''}${c.acc ? ' #' + c.acc : ''}`]);
  openDlg(`
    <div class="mut">Heard: “${esc(text)}”</div>
    ${!items.length ? '<p>No amount heard. Try: <b>Ravi 200</b> or <b>account 102 300</b></p>' : ''}
    ${items.map((it, i) => `
      <div class="cust">
        <select id="v-c${i}" class="grow" aria-label="Customer"><option value="">❓ ${esc(it.name || 'who?')} – pick shop</option>
          ${opts.map(([id, l]) => `<option value="${id}" ${id === it.cid ? 'selected' : ''}>${esc(l)}</option>`).join('')}
        </select>
        <input id="v-a${i}" type="number" aria-label="Amount" value="${it.amt}" style="width:96px">
      </div>`).join('')}
    <div class="row" style="margin-top:12px"><button class="ghost grow" onclick="closeDlg()">Cancel</button>
    ${items.length ? `<button class="grow" onclick="applyVoice()">Save ${day()}</button>` : ''}</div>`);
}

function applyVoice() {
  let n = 0;
  window._voice.forEach((_, i) => {
    const cid = $('#v-c' + i).value, amt = +$('#v-a' + i).value || 0;
    if (cid) { setEntry(cid, day(), amt); n++; }
  });
  toast(`Saved ${n} entr${n === 1 ? 'y' : 'ies'}`); closeDlg();
}

// ---------- Settings, export, sync ----------
function saveSettings() {
  const st = db.settings;
  if ($('#s-agent')) { st.agent = $('#s-agent').value.trim(); st.commission = +$('#s-com').value || 0; st.lang = $('#s-lang').value; }
  st.sheetUrl = $('#s-url').value.trim();
  save(); toast('Saved'); render();
}

// Browser: normal download. APK: write to cache, then Android's share sheet (WhatsApp, Drive, Files…).
async function saveFile(name, text, type) {
  if (native && P.Filesystem && P.Share) {
    try {
      const { uri } = await P.Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
      await P.Share.share({ title: name, url: uri });
      return true;
    } catch (e) {
      if (!/cancel/i.test(e.message || '')) toast('Could not share file: ' + (e.message || e));
      return false;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  return true;
}
function downloadMonth() {
  const m = day().slice(0, 7);
  saveFile(`pigmy-${m}.csv`, '﻿' + monthSheetCSV(db.entries, routeOrder(), m), 'text/csv'); // BOM so Excel shows Kannada
}
// Backup v2 stores entries as [cid, date, amt, imported] rows: less than half the size of v1.
async function backup() {
  const data = { v: 2, ...meta(), e: db.entries.map(x => [x.cid, x.date, x.amt, x.imported ? 1 : 0]) };
  if (await saveFile(`pigmy-backup-${localToday()}.json`, JSON.stringify(data), 'application/json')) {
    db.settings.lastBackup = Date.now(); save(); render();
  }
}
async function restore(file) {
  try {
    const data = JSON.parse(await file.text());
    const entries = data.v === 2 ? data.e.map(([cid, date, amt, imp]) => (imp ? { cid, date, amt, imported: true } : { cid, date, amt })) : data.entries;
    if (!Array.isArray(data.customers) || !Array.isArray(entries)) throw 0;
    if (!confirm(`Replace all data on this phone with backup (${data.customers.length} customers, ${entries.length} entries)?`)) return;
    db.customers = data.customers; db.entries = entries; db.deposits = data.deposits || []; db.settings = { ...db.settings, ...data.settings };
    reindex(); await writeAll(); toast('Restored'); render();
  } catch { toast('Not a valid backup file'); }
}

async function syncSheet() {
  const url = db.settings.sheetUrl;
  if (!/^https:\/\/script\.google\.com\//.test(url)) return toast('Paste a valid Apps Script URL first');
  toast('Syncing…');
  const s = allStats();
  const byId = Object.fromEntries(db.customers.map(c => [c.id, c]));
  const body = {
    customers: db.customers.map(c => [c.acc, c.name, c.shop, c.phone, c.daily, c.opening || 0, s.byCust[c.id].total]),
    entries: [...db.entries].sort((a, b) => a.date.localeCompare(b.date))
      .map(e => [e.date, byId[e.cid]?.acc || '', byId[e.cid]?.name || '?', e.amt]),
  };
  try {
    // text/plain avoids a CORS preflight, which Apps Script can't answer
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    db.settings.lastSync = Date.now(); save(); render();
    toast(`Synced ${j.entries} entries to Google Sheet ✓`);
  } catch (err) { toast('Sync failed: ' + (err.message || 'no internet?')); }
}

// Android back button: close a dialog, else go to Today, else leave the app.
P.App?.addListener('backButton', () => {
  if (dlg.open) closeDlg();
  else if (tab !== 'today') { tab = 'today'; render(); }
  else flush().finally(() => P.App.exitApp());
});

if (!native && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
load().then(render).catch(e => { $('#view').innerHTML = `<div class="card warnbox">Could not open storage: ${esc(e?.message || e)}</div>`; });
