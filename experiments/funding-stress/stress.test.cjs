'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {run, fixture, benchmark} = require('./stress.cjs');
const {replay} = require('../../funding-lab/replay.cjs');

const make = (id, need, urgent=false, ageDays=0) => ({
  id, need, urgent, ageDays, closed:false, funded:0, reason:'Fictional need'
});
const donor = (target, amount, acceptsLower=false, pool=false) => ({
  target, amount, acceptsLower, pool
});

test('same ten offers reproduce the prior settlement replay', () => {
  for (const gap of [1200,2000]) {
    const cases = Array.from({length:10}, (_,i)=>make(String(i),gap));
    const offers = cases.map(c=>donor(c.id,1000));
    const old = replay({gap});
    const row = run({cases,offers},5000,'direct',false);
    assert.equal(row.accepted,10);
    assert.equal(row.direct,old.direct);
    assert.equal(row.match,old.sponsor);
    assert.equal(row.unmet,10*gap-old.gross);
  }
});

test('partial consent requires a new quote, never changes the target', () => {
  const cases = [make('kitten',520),make('dog',1400,true)];
  for (const mode of [false,true]) for (const yes of [false,true]) {
    const row = run({cases,offers:[donor('kitten',800,yes)]},600,'direct',mode);
    assert.equal(row.direct,mode && yes ? 520 : 0);
    assert.equal(row.match,0);
    assert.equal(row.urgentUnmet,1400);
    assert.equal(row.reduced,Number(mode && yes));
    assert.equal(row.rejected,Number(!(mode && yes)));
  }
});

test('only explicit opt-in reaches urgent pool, with exact sen', () => {
  const cases = [make('kitten',1200),make('dog',1400,true)];
  const offers = [donor('kitten',1000,false,true)];
  const chosen = run({cases,offers},600,'mixed',false);
  const strict = run({cases,offers},600,'direct',false);
  assert.equal(chosen.urgentUnmet,0);
  assert.equal(chosen.match,600);
  assert.equal(strict.urgentUnmet,1400);
  assert.equal(strict.match,200);
});

test('stale request and closure at review leave all money untouched', () => {
  const cases = [make('old',1400,true,8),make('closing',2000),make('other',1000)];
  const offers = [donor('old',1000,true),{...donor('closing',1000,true),close:true}];
  const row = run({cases,offers},5000,'direct',true);
  assert.deepEqual([row.unavailable,row.closedDuringReview,row.direct,row.match,row.unmet],
                   [1,1,0,0,1000]);
});

test('same donor amounts, allocation depends on order', () => {
  const cases = [make('wide',1600),make('small',1200)];
  const offers = [donor('small',1000),donor('wide',1000)];
  const first = run({cases,offers},600,'direct',false);
  const reverse = run({cases,offers:offers.toReversed()},600,'direct',false);
  assert.equal(first.completed,1);
  assert.equal(reverse.completed,1);
  assert.equal(first.match,reverse.match);
  // On a shared target, the different first gift changes how much can still fit.
  const repeat = [donor('wide',1000),donor('wide',600)];
  assert.equal(run({cases,offers:repeat},600,'direct',false).direct,1000);
  assert.equal(run({cases,offers:repeat.toReversed()},600,'direct',false).direct,600);
});

test('a smaller gift can crowd out a larger offer, even without a sponsor', () => {
  const cases = [make('kitten',700),make('dog',900)];
  const offers = [donor('kitten',1000,true),donor('dog',1000,false,true)];
  const strict = run({cases,offers},0,'mixed',false);
  const revised = run({cases,offers},0,'mixed',true);
  assert.deepEqual([strict.accepted,strict.direct,strict.unmet],[1,1000,600]);
  assert.deepEqual([revised.accepted,revised.direct,revised.unmet],[1,700,900]);
});

test('matched fixture replay is deterministic and structurally balanced', () => {
  assert.deepEqual(fixture(194),fixture(194));
  assert.deepEqual(benchmark(2),benchmark(2));
  for (const row of benchmark(2).rows) {
    assert.equal(row.attempts,48);
    assert.equal(row.closedDuringReview,4);
    assert.equal(row.accepted+row.rejected,row.attempts);
    assert.equal(row.poolChoices,{direct:0,mixed:20,pool:40}[row.choice]);
    assert.ok(row.completed<=row.eligible);
    assert.equal(row.direct+row.match+row.unmet,row.opening);
  }
});
