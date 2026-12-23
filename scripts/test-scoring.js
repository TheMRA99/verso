#!/usr/bin/env node
// Checks the reward engine in index.html against hand-worked figures. Run: npm test
var fs = require('fs'), path = require('path'), assert = require('assert');
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var src = html.slice(html.indexOf('function scoreCard('), html.indexOf('V.createApp({'));
var api = new Function(src + 'return {scoreCard:scoreCard,allocate:allocate};')();
var cards = JSON.parse(fs.readFileSync(path.join(root, 'cards.json'), 'utf8')).cards;
function card(id) { var c = cards.find(function (x) { return x.id === id; }); assert(c, id); return c; }
function pay(id, cat, amt, bonus) { return api.scoreCard(card(id), cat, amt, bonus).reward; }
function split(ids, budget) {
  var rows = api.allocate(ids.map(card), budget), o = { rows: rows, total: 0 };
  rows.forEach(function (r) { o.total += r.reward; o[r.cat] = r; });
  o.total = Math.round(o.total * 100) / 100; return o;
}

// one purchase
assert.strictEqual(pay('citi-cashback', 'dining', 500), 30);
assert.strictEqual(pay('citi-cashback', 'dining', 2000), 81.33);        // 80 cap, then 0.2%
assert.strictEqual(pay('citi-cashback', 'dining', 500, false), 1);      // minimum missed: 0.2%
assert.strictEqual(pay('trust-card', 'dining', 300, false), 3);         // not the chosen category
assert.strictEqual(pay('ocbc-nxt', 'dining', 500, false), 2.5);         // own base rate, 0.5%

// a month across cards
var s = split(['trust-card', 'hsbc-advance'], { dining: 300 });
assert.strictEqual(s.dining.card.id, 'hsbc-advance');                   // Trust needs S$2,000 a month
assert.strictEqual(s.total, 4.5);
s = split(['trust-card'], { dining: 2000, groceries: 500 });
assert.strictEqual(s.rows.filter(function (r) { return r.choose; }).length, 1); // one bonus category only
assert(s.total < 110, 'quarterly S$250 cap is about S$83 a month, got ' + s.total);
s = split(['citi-cashback'], { dining: 1000, groceries: 1000 });
assert(s.total <= 82, 'S$80 cap is shared across categories, got ' + s.total);
assert.deepStrictEqual(split(['youtrip'], { dining: 100 }).rows, []);

// every card, every category
cards.forEach(function (c) {
  if (c.pick) assert(Object.keys(c.caps).length > c.pick, c.id + ': pick needs capped bonus categories');
  if (c.capPer) assert(['quarter', 'year'].indexOf(c.capPer) >= 0, c.id);
  Object.keys(c.rates).forEach(function (cat) {
    var prev = 0;
    [0, 1, 50, 999.99, 1000, 5000, 1e5].forEach(function (amt) {
      var r = api.scoreCard(c, cat, amt), id = c.id + '/' + cat + '/' + amt;
      assert(isFinite(r.reward) && r.reward >= prev - 0.011, id + ' fell or is not a number');
      assert(r.reward <= amt * r.rate / 100 + 0.011, id + ' pays above its rate');
      assert(api.scoreCard(c, cat, amt, false).reward <= r.reward + 0.011, id + ' base beats bonus');
      prev = r.reward;
    });
  });
});
console.log('scoring ok: ' + cards.length + ' cards');
