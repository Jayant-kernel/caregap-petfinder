'use strict';
require('../docs/funds.js');
const {create, gap, quote, commit, refund} = globalThis.Funds;
const test = require('node:test');
const assert = require('node:assert/strict');
const pet = (id, attrs = {}) => ({id, name: id, need: 2000, funded: 800,
  urgent: false, closed: false, ageDays: 7, probability: 0.2, ...attrs});
const state = () => create([pet('A')], 600);

test('changing care purpose cancels consent and receipts keep the original purpose', () => {
  const s = state();
  s.cases[0].reason = 'Food';
  const q = quote(s, 'A', 100);
  s.cases[0].reason = 'Bedding';
  rejectsUnchanged(s, () => commit(s, q));
  const r = commit(s, quote(s, 'pool', 100));
  s.cases[0].reason = 'Other';
  assert.deepEqual(r.purposes, ['Bedding']);
  assert.throws(() => {r.purposes[0] = 'Other'});
  assert.deepEqual(refund(s, r.id).purposes, ['Bedding']);
});

function rejectsUnchanged(s, attempt) {
  const previous = structuredClone(s);
  assert.throws(attempt, Error);
  assert.deepEqual(s, previous);
}

test('confirmed gifts and caps reconcile, duplicate confirmations and refunds are safe', () => {
  for (const [available, gift, funded, remaining] of [
    [600, 1000, 2000, 400], [0, 1000, 1800, 0], [600, 100, 1000, 500],
    [200, 300, 1300, 0], [600, 1200, 2000, 600], [600, 1, 802, 599]
  ]) {
    const s = create([pet('A')], available);
    const before = structuredClone(s);
    const offer = quote(s, 'A', gift);
    assert.deepEqual(s, before);
    const receipt = commit(s, offer);
    assert.equal(s.cases[0].funded, funded);
    assert.equal(s.sponsor, remaining);
    assert.equal(receipt.match, available - remaining);
    assert.deepEqual(receipt.allocations, [{id: 'A', amount: funded - 800}]);
    rejectsUnchanged(s, () => commit(s, offer));
    s.cases[0].closed = true;
    const reversed = refund(s, receipt.id);
    assert.ok(reversed.refunded);
    assert.equal(refund(s, receipt.id), reversed);
    assert.equal(s.sponsor, available);
    assert.equal(s.cases[0].funded, 800);
  }
});

test('rejects invalid monetary values, stale and closed cases, malformed and duplicate IDs', () => {
  const s = state();
  for (const value of [0, -1, 0.1, 1201, 1300, NaN, Infinity, '10', 2**53])
    rejectsUnchanged(s, () => quote(s, 'A', value));
  for (const attrs of [{ageDays: 8}, {closed: true}, {funded: 2200}, {funded: 2000}]) {
    Object.assign(s.cases[0], pet('A', attrs));
    assert.equal(gap(s.cases[0]), 0);
    rejectsUnchanged(s, () => quote(s, 'pool', 1));
  }
  assert.throws(() => create([pet('pool')], 0));
  assert.throws(() => create([pet('A'), pet('A')], 10));
  assert.throws(() => create([pet('A', {ageDays: -1})], 5));
  rejectsUnchanged(s, () => quote(s, 'unknown', 100));
  rejectsUnchanged(s, () => refund(s, 'unknown'));
});

test('abandoning a quote has no effect, changed, copied and replayed quotes cannot settle', () => {
  const s = state();
  const offer = quote(s, 'A', 100);
  assert.deepEqual(s, state());
  rejectsUnchanged(s, () => commit(s, {...offer, amount: 99}));
  assert.throws(() => {offer.allocations[0].amount = 11});
  const other = state();
  rejectsUnchanged(other, () => commit(other, offer));
  s.cases[0].closed = true;
  rejectsUnchanged(s, () => commit(s, offer));
  s.cases[0].closed = false;
  rejectsUnchanged(s, () => commit(s, offer));
  const one = quote(s, 'A', 10);
  const two = quote(s, 'A', 10);
  refund(s, commit(s, one).id);
  rejectsUnchanged(s, () => commit(s, two));
});

test('changes to pooled destinations and funding conditions require new consent', () => {
  for (const change of [s => s.cases[0].closed = true, s => s.cases.reverse(),
    s => s.cases[1].ageDays++, s => s.cases[1].urgent = true,
    s => s.cases[1].funded++, s => s.sponsor--]) {
    const s = create([pet('A'), pet('B')], 600);
    const offer = quote(s, 'pool', 10);
    change(s);
    rejectsUnchanged(s, () => commit(s, offer));
  }
});

test('split redistributes at caps before awarding odd sen', () => {
  const s = create([pet('A', {funded: 1999}), pet('B'), pet('C'), pet('D')], 0);
  assert.deepEqual(quote(s, 'pool', 10).allocations.map(x => x.amount), [1, 3, 3, 3]);
});

test('pool prioritizes urgent cases, skips closed and stale, refund checks all lines first', () => {
  const s = create([pet('A'), pet('B', {urgent:true, need: 810}), pet('C'),
    pet('D', {urgent: true, ageDays: 8}), pet('E', {closed: true})], 23);
  const receipt = commit(s, quote(s, 'pool', 100));
  assert.deepEqual(receipt.allocations, [{id: 'B', amount: 10}, {id: 'A', amount: 57}, {id: 'C', amount: 56}]);
  s.cases[2].funded = 0;
  rejectsUnchanged(s, () => refund(s, receipt.id));
  s.cases[2].funded = 856;
  refund(s, receipt.id);
  assert.deepEqual(s.cases.map(c => c.funded), [800, 800, 800, 800, 800]);
});

test('match is proportional, immutable through refund and exact for a tied sen', () => {
  const s = create([pet('Milo'), pet('Luna', {urgent:true, need:5800}), pet('Bean')], 600);
  const offer = quote(s, 'pool', 6000);
  assert.deepEqual(offer.allocations.map(a => a.amount), [5000, 800, 800]);
  assert.deepEqual(offer.sponsorShares, [454, 73, 73]);
  assert.throws(() => {offer.sponsorShares[0]++});
  const receipt = commit(s, offer);
  assert.equal(receipt.sponsorShares, offer.sponsorShares);
  assert.equal(refund(s, receipt.id).sponsorShares, offer.sponsorShares);
  assert.equal(s.sponsor, 600);
  assert.deepEqual(quote(s, 'pool', 1).sponsorShares, [1]);
  const tied = create([pet('A'), pet('B')], 1);
  assert.deepEqual(quote(tied, 'pool', 1).sponsorShares, [1, 0]);
  assert.deepEqual(quote(tied, 'pool', 2400).sponsorShares, [0, 0]);
  // Two identical odd gaps. A 1:1 split leaves exactly one sen to break the tie.
  const need = 2**52 - 1;
  const large = create(['A', 'B'].map(id => pet(id, {funded: 0, need})), need);
  assert.deepEqual(quote(large, 'pool', need).sponsorShares, [2**51, 2**51 - 1]);
});

test('all small pools match an independent one-sen round robin', () => {
  let count = 0;
  for (let i = 0; i < 625; i++) {
    const cases = Array.from({length: 4}, (_, k) => pet(String(k), {
      funded: 0, need: Math.floor(i / 5**k) % 5, urgent: i % 2 === 0 && k < 2
    }));
    const total = cases.reduce((sum,c) => sum + c.need, 0);
    for (let gift = 1; gift <= total; gift++) {
      const s = create(cases, i % 4);
      const expected = cases.map(c => ({...c}));
      let available = gift + Math.min(gift, i % 4, total - gift);
      for (const priority of [true, false]) {
        const tier = expected.filter(c => c.urgent === priority);
        while (available && tier.some(c => c.funded < c.need)) {
          for (const c of tier) if (available && c.funded < c.need) {
            c.funded++;
            available--;
          }
        }
      }
      const r = commit(s, quote(s, 'pool', gift));
      assert.equal(r.sponsorShares.reduce((sum, n) => sum + n, 0), r.match);
      r.allocations.forEach(({amount}, index) => {
        const ideal = amount * r.match / (r.amount + r.match);
        assert([Math.floor(ideal), Math.ceil(ideal)].includes(r.sponsorShares[index]));
      });
      assert.deepEqual(s.cases, expected);
      count++;
    }
  }
  assert.equal(count, 5000);
});
