// Pure logic (no DOM) so it can be tested with `node test.js`.
const KN_DIGITS = '೦೧೨೩೪೫೬೭೮೯';

function toAsciiDigits(s) {
  return s.replace(/[೦-೯]/g, d => KN_DIGITS.indexOf(d));
}

function words(s) {
  return s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}

// Best customer for a spoken name: most matching words (name, shop, account no., area).
// Two shops tied (e.g. two "Ravi"s) -> null, so the agent picks instead of a silent wrong guess.
function matchCustomer(spoken, customers) {
  const said = words(spoken);
  let best = null, bestScore = 0, tie = false;
  for (const c of customers) {
    const keys = words(`${c.name} ${c.shop || ''} ${c.acc || ''} ${c.area || ''}`);
    // shortcut: prefix match only (no phonetic matching), upgrade if names get misheard often
    const score = keys.filter(k => said.some(w => w === k || (w.length > 2 && k.startsWith(w)))).length;
    if (score > bestScore) { best = c; bestScore = score; tie = false; }
    else if (score && score === bestScore) tie = true;
  }
  return tie ? null : best;
}

// "Ravi 200 Suresh kirana 150" -> [{name:'ravi', cid, amt:200}, ...]
function parseVoice(text, customers) {
  const clean = toAsciiDigits(text)
    .replace(/(\d),(?=\d)/g, '$1') // "1,500" -> "1500"
    .replace(/[₹,]/g, ' ')
    .replace(/\b(rs|rupees?|rupaye?)\b|ರೂಪಾಯಿ|ರೂ/gi, ' ');
  const out = [];
  let buf = [];
  for (const t of clean.split(/\s+/).filter(Boolean)) {
    // number right after "account" is the account no., not the amount
    if (/^\d+$/.test(t) && !/^(account|acc|khata|ಖಾತೆ)$/i.test(buf[buf.length - 1] || '')) {
      const name = buf.join(' ');
      const c = name ? matchCustomer(name, customers) : null;
      out.push({ name, cid: c ? c.id : null, amt: Number(t) });
      buf = [];
    } else buf.push(t);
  }
  return out;
}

const sum = arr => arr.reduce((a, e) => a + e.amt, 0);

// One pass over all entries: stays fast with 500+ shops x years of history.
function stats(entries, customers, today, commissionPct, deposits = []) {
  const month = today.slice(0, 7);
  const byCust = {};
  for (const c of customers) byCust[c.id] = { c, total: c.opening || 0, month: 0, last: '' };
  let todayTotal = 0, todayCount = 0, monthTotal = 0, all = 0, appEntered = 0;
  const monthDays = new Set();
  for (const e of entries) {
    all += e.amt;
    if (!e.imported) appEntered += e.amt;
    const inMonth = e.date.startsWith(month);
    if (inMonth) { monthTotal += e.amt; monthDays.add(e.date); }
    if (e.date === today) { todayTotal += e.amt; todayCount++; }
    const b = byCust[e.cid];
    if (!b) continue;
    b.total += e.amt;
    if (inMonth) b.month += e.amt;
    if (e.date > b.last) b.last = e.date;
  }
  const list = Object.values(byCust);
  const days = monthDays.size;

  return {
    todayTotal,
    todayCount,
    monthTotal,
    grandTotal: all + customers.reduce((a, c) => a + (c.opening || 0), 0),
    // imported history was already handed to the bank, so only app-entered collections count
    cashInHand: appEntered - sum(deposits),
    depositedToday: sum(deposits.filter(d => d.date === today)),
    maturing: customers.filter(c => c.start && c.months)
      .map(c => ({ c, date: maturityDate(c), left: daysBetween(today, maturityDate(c)) }))
      .filter(m => m.left <= 30).sort((a, b) => a.left - b.left),
    commission: Math.round(monthTotal * commissionPct) / 100,
    avgPerDay: days ? Math.round(monthTotal / days) : 0,
    top: [...list].sort((a, b) => b.month - a.month).filter(b => b.month > 0).slice(0, 5),
    // missed 3+ days in a row (or never paid)
    irregular: list.filter(b => !b.last || daysBetween(b.last, today) >= 3),
    byCust,
  };
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

function lastNDays(entries, today, n) {
  const byDate = new Map();
  for (const e of entries) byDate.set(e.date, (byDate.get(e.date) || 0) + e.amt);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.parse(today) - i * 86400000).toISOString().slice(0, 10);
    out.push({ date: d, amt: byDate.get(d) || 0 });
  }
  return out;
}

// Customer x day matrix for one month: the collection sheet agents hand to the bank.
function monthSheetCSV(entries, customers, month) {
  const [y, m] = month.split('-').map(Number);
  const nDays = new Date(y, m, 0).getDate();
  const q = v => `"${String(v).replace(/"/g, '""')}"`;
  const head = ['Account', 'Name', 'Shop', ...Array.from({ length: nDays }, (_, i) => i + 1), 'Month total', 'Grand total'];
  const rows = [head.map(q).join(',')];
  const dayTotals = Array(nDays).fill(0);
  const byCid = new Map();
  for (const e of entries) {
    if (!byCid.has(e.cid)) byCid.set(e.cid, []);
    byCid.get(e.cid).push(e);
  }
  for (const c of customers) {
    const mine = byCid.get(c.id) || [];
    const cells = Array(nDays).fill('');
    for (const e of mine) if (e.date.startsWith(month)) {
      const d = Number(e.date.slice(8)) - 1;
      cells[d] = (Number(cells[d]) || 0) + e.amt;
      dayTotals[d] += e.amt;
    }
    const mt = cells.reduce((a, v) => a + (Number(v) || 0), 0);
    rows.push([c.acc || '', c.name, c.shop || '', ...cells, mt, sum(mine) + (c.opening || 0)].map(q).join(','));
  }
  rows.push(['', 'TOTAL', '', ...dayTotals, dayTotals.reduce((a, b) => a + b, 0), ''].map(q).join(','));
  return rows.join('\n');
}

function maturityDate(c) {
  const d = new Date(c.start + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + Number(c.months));
  return d.toISOString().slice(0, 10);
}

// Accepts 2026-11-22, 22-11-2026, 22/11/26, 22.11.2026. Returns '' if not a date.
function normDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/); // Indian day-first order
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

// Old records -> customers + entries. Columns are found by header name, any order, any subset:
// Name, Account, Shop, Phone, Area, Daily, Balance (till now), Date, Amount.
function importRows(rows, customers, uid) {
  const head = rows[0].map(h => h.toLowerCase().trim());
  const col = (...names) => head.findIndex(h => names.some(n => h.includes(n)));
  const ix = {
    name: col('name'), acc: col('account', 'acc', 'a/c'), shop: col('shop'), phone: col('phone', 'mobile'),
    area: col('area', 'route', 'street', 'line'),
    daily: col('daily'), bal: col('balance', 'opening'), date: col('date'), amt: col('amount', 'amt', 'paid'),
  };
  if (ix.name < 0 && ix.acc < 0) throw new Error('Need a "Name" or "Account" column in the first row');
  const custs = customers.map(c => ({ ...c }));
  const byAcc = new Map(custs.filter(c => c.acc).map(c => [c.acc, c]));
  const byName = new Map(custs.map(c => [c.name.toLowerCase(), c]));
  const added = [], entries = [], skipped = [];
  const num = v => Number(String(v || '').replace(/[₹,\s]/g, ''));
  rows.slice(1).forEach((r, i) => {
    const get = k => (ix[k] >= 0 ? (r[ix[k]] || '').trim() : '');
    const name = get('name'), acc = get('acc');
    if (!name && !acc) return skipped.push(i + 2);
    let c = acc ? byAcc.get(acc) : byName.get(name.toLowerCase());
    if (!c) {
      c = { id: uid(), name: name || 'A/c ' + acc, shop: get('shop'), acc, phone: get('phone'), area: get('area'), daily: num(get('daily')) || 100, opening: 0 };
      custs.push(c); added.push(c);
      if (acc) byAcc.set(acc, c);
      byName.set(c.name.toLowerCase(), c);
    }
    if (ix.bal >= 0 && get('bal')) c.opening = num(get('bal')) || 0;
    if (ix.date >= 0 || ix.amt >= 0) {
      const date = normDate(get('date')), amt = num(get('amt'));
      if (date && amt > 0) entries.push({ cid: c.id, date, amt, imported: true });
      else if (get('date') || get('amt')) skipped.push(i + 2);
    }
  });
  return { customers: custs, added, entries, skipped };
}

if (typeof module !== 'undefined') {
  module.exports = { toAsciiDigits, matchCustomer, parseVoice, stats, lastNDays, monthSheetCSV, daysBetween, normDate, parseCSV, importRows, maturityDate };
}
