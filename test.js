// Run: node test.js
const assert = require('assert');
const L = require('./www/logic.js');

const customers = [
  { id: 'a', name: 'Ravi', shop: 'Ravi Kirana', acc: '101' },
  { id: 'b', name: 'Suresh', shop: 'Sri Ganesh Hotel', acc: '102' },
  { id: 'c', name: 'ರಮೇಶ್', shop: 'ಬೇಕರಿ', acc: '103' },
];

assert.strictEqual(L.toAsciiDigits('೨೦೦'), '200');
assert.deepStrictEqual(L.parseVoice('Ravi 200 Suresh hotel ₹150', customers).map(x => [x.cid, x.amt]), [['a', 200], ['b', 150]]);
assert.deepStrictEqual(L.parseVoice('ganesh 1500 rupees', customers).map(x => [x.cid, x.amt]), [['b', 1500]]);
assert.deepStrictEqual(L.parseVoice('ರಮೇಶ್ ೧೦೦ ರೂಪಾಯಿ', customers).map(x => [x.cid, x.amt]), [['c', 100]]);
assert.strictEqual(L.parseVoice('Ravi ₹1,500', customers)[0].amt, 1500);
assert.strictEqual(L.parseVoice('Unknown guy 50', customers)[0].cid, null);
assert.strictEqual(L.parseVoice('account 102 300', customers)[0].cid, 'b');

const entries = [
  { cid: 'a', date: '2026-11-20', amt: 100 },
  { cid: 'a', date: '2026-11-22', amt: 100 },
  { cid: 'b', date: '2026-11-22', amt: 50 },
  { cid: 'b', date: '2026-10-31', amt: 500 },
];
const s = L.stats(entries, customers, '2026-11-22', 3);
assert.strictEqual(s.todayTotal, 150);
assert.strictEqual(s.todayCount, 2);
assert.strictEqual(s.monthTotal, 250);
assert.strictEqual(s.grandTotal, 750);
assert.strictEqual(s.commission, 7.5);
assert.strictEqual(s.avgPerDay, 125);
assert.deepStrictEqual(s.irregular.map(b => b.c.id), ['c']);
assert.strictEqual(s.byCust.b.total, 550);

const csv = L.monthSheetCSV(entries, customers, '2026-11').split('\n');
assert.strictEqual(csv.length, 5); // header + 3 customers + total
assert.ok(csv[1].endsWith('"200","200"'));
assert.ok(csv[4].includes('"250"'));

assert.strictEqual(L.lastNDays(entries, '2026-11-22', 3).map(d => d.amt).join(), '100,0,150');
console.log('all tests passed');

// ---- history import, opening balance, cash in hand, maturity ----
assert.strictEqual(L.normDate('5/3/2026'), '2026-03-05');
assert.strictEqual(L.normDate('22-11-26'), '2026-11-22');
assert.strictEqual(L.normDate('2026-1-9'), '2026-01-09');
assert.strictEqual(L.normDate('hello'), '');
assert.deepStrictEqual(L.parseCSV('a,"b, c"\r\n"say ""hi""",2\n'), [['a', 'b, c'], ['say "hi"', '2']]);

let n = 0; const id = () => 'n' + n++;
const imp = L.importRows(L.parseCSV(
  'Date,Account,Name,Amount\n01/11/2026,101,Ravi,"1,000"\n02/11/2026,999,New Shop,50\nbad,101,Ravi,20\n'), customers, id);
assert.strictEqual(imp.added.length, 1);
assert.strictEqual(imp.added[0].acc, '999');
assert.deepStrictEqual(imp.entries.map(e => [e.cid, e.date, e.amt]), [['a', '2026-11-01', 1000], [imp.added[0].id, '2026-11-02', 50]]);
assert.deepStrictEqual(imp.skipped, [4]);
assert.strictEqual(customers.length, 3); // input not mutated

const bal = L.importRows(L.parseCSV('Name,Account,Balance till now\nRavi,101,12000\nGita,,500'), customers, id);
assert.strictEqual(bal.customers.find(c => c.id === 'a').opening, 12000);
assert.strictEqual(bal.added[0].opening, 500);
assert.throws(() => L.importRows([['foo', 'bar']], customers, id));

const withOpen = [{ ...customers[0], opening: 1000, start: '2025-12-10', months: 12 }, customers[1], customers[2]];
const s2 = L.stats([...entries, { cid: 'a', date: '2026-01-01', amt: 70, imported: true }], withOpen, '2026-11-22', 3,
  [{ date: '2026-11-22', amt: 100 }]);
assert.strictEqual(s2.byCust.a.total, 1270);
assert.strictEqual(s2.grandTotal, 1820);
assert.strictEqual(s2.cashInHand, 650); // 750 app-entered - 100 deposited
assert.strictEqual(s2.depositedToday, 100);
assert.deepStrictEqual(s2.maturing.map(m => [m.c.id, m.date, m.left]), [['a', '2026-12-10', 18]]);
console.log('import tests passed');

// ---- same-name shops: don't guess ----
const twins = [...customers, { id: 'd', name: 'Ravi', shop: 'Ravi Tea Stall', acc: '104' }];
assert.strictEqual(L.parseVoice('Ravi 100', twins)[0].cid, null);
assert.strictEqual(L.parseVoice('Ravi tea 100', twins)[0].cid, 'd');
assert.strictEqual(L.parseVoice('Ravi kirana 100', twins)[0].cid, 'a');

// ---- scale: 600 shops x 365 days (~190k entries) must stay fast ----
const big = Array.from({ length: 600 }, (_, i) => ({ id: 'c' + i, name: 'Shop' + i, acc: String(1000 + i), opening: 500 }));
const bigE = [];
for (let d = 0; d < 365; d++) {
  const date = new Date(Date.parse('2026-11-22') - d * 86400000).toISOString().slice(0, 10);
  for (const c of big) if ((d + Number(c.acc)) % 9) bigE.push({ cid: c.id, date, amt: 100 });
}
let t0 = Date.now();
const bs = L.stats(bigE, big, '2026-11-22', 3, []);
L.lastNDays(bigE, '2026-11-22', 30);
const sheet = L.monthSheetCSV(bigE, big, '2026-11');
const csv2 = 'Date,Account,Name,Amount\n' + bigE.slice(0, 50000).map(e => `${e.date},${1000 + Number(e.cid.slice(1))},x,${e.amt}`).join('\n');
const bigImp = L.importRows(L.parseCSV(csv2), big, id);
L.parseVoice('Shop599 100 account 1234 50', big);
const ms = Date.now() - t0;
assert.strictEqual(bs.byCust.c0.total, 500 + bigE.filter(e => e.cid === 'c0').length * 100);
assert.strictEqual(sheet.split('\n').length, 602);
assert.strictEqual(bigImp.added.length, 0);
assert.strictEqual(bigImp.entries.length, 50000);
assert.ok(ms < 3000, `scale test too slow: ${ms}ms`);
console.log(`scale test passed: ${bigE.length} entries in ${ms}ms`);
