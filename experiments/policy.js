// Synthetic allocation stress test. Run with node experiments/policy.js
'use strict';
require('../docs/funds.js');
const {create, gap, quote, commit} = globalThis.Funds;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

let seed = 194;
const draw = max => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return Math.floor(max * seed / 2**32);
};

const scenarios = Array.from({length: 256}, (_, index) => ({
  cases: Array.from({length: 20}, (_, i) => {
    const need = 1000 + draw(9001);
    return {id: String(i), name: 'Example ' + i, need, funded: draw(need),
      urgent: draw(4) === 0, closed: draw(10) === 0, ageDays: draw(10),
      probability: draw(101) / 100};
  }),
  gifts: Array.from({length: 4}, () => 500 + draw(3501)),
  sponsor: index % 2 === 0 ? 0 : 6000
}));
const sum = (cases, f) => cases.reduce((a, c) => a + f(c), 0);
const orders = {
  firstCome: () => 0,
  largestGap: (a, b) => gap(b) - gap(a),
  probability: (a, b) => b.probability - a.probability,
  urgentSmallest: (a, b) => Number(b.urgent) - Number(a.urgent) || gap(a) - gap(b)
};

function allocate(state, policy, gift) {
  if (policy === 'urgentEqual' || policy === 'equal') {
    // Run actual demo code for both, ignoring urgency only for the equal baseline.
    const scratch = create(state.cases.map(c => ({...c, urgent: policy === 'urgentEqual' && c.urgent})), state.sponsor);
    commit(scratch, quote(scratch, 'pool', gift));
    state.cases.forEach((c,i) => c.funded = scratch.cases[i].funded);
    state.sponsor = scratch.sponsor;
  } else {
    const match = Math.min(gift, state.sponsor, sum(state.cases, gap) - gift);
    let left = gift + match;
    state.sponsor -= match;
    for (const c of [...state.cases].sort(orders[policy])) {
      const add = Math.min(left, gap(c));
      c.funded += add;
      left -= add;
    }
    assert.equal(left, 0);
  }
}

function evaluate(policy) {
  let residual = 0, urgentResidual = 0, eligible = 0, covered = 0, untouched = 0;
  let urgent = 0, skipped = 0, largest = 0, spent = 0;
  for (const {cases, gifts, sponsor} of scenarios) {
    const s = create(cases, sponsor);
    const streaks = cases.map(() => 0);
    const twice = new Set();
    let giftsUsed = 0;
    for (const proposed of gifts) {
      const gift = Math.min(proposed, sum(s.cases, gap));
      if (!gift) continue;
      const before = s.cases.map(c => c.funded);
      giftsUsed += gift;
      allocate(s, policy, gift);
      s.cases.forEach((c, i) => {
        assert(c.funded >= before[i] && c.funded <= c.need);
        if (c.urgent && gap(c) && c.funded === before[i]) {
          if (++streaks[i] >= 2) twice.add(i);
        } else streaks[i] = 0;
      });
    }
    const budget = giftsUsed + sponsor - s.sponsor;
    const gains = s.cases.map((c, i) => c.funded - cases[i].funded);
    assert.equal(gains.reduce((a,b) => a+b, 0), budget);
    spent += budget;
    largest += budget ? Math.max(...gains) / budget : 0;
    skipped += twice.size;
    s.cases.forEach((c,i) => {
      if (!gap(cases[i])) {
        assert.equal(gains[i], 0);
        return;
      }
      eligible++;
      if (!gap(c)) covered++;
      if (!gains[i]) untouched++;
      residual += gap(c);
      if (c.urgent) {
        urgent++;
        urgentResidual += gap(c);
      }
    });
  }
  return {spent, residual, urgentResidual, eligible, covered, untouched, urgent, skipped,
    meanLargestShare: Number((largest / scenarios.length).toFixed(4))};
}
const policies = Object.keys(orders).concat('equal', 'urgentEqual');
const results = Object.fromEntries(policies.map(k => [k, evaluate(k)]));
for (const row of Object.values(results)) {
  assert.equal(row.spent, results.firstCome.spent);
  assert.equal(row.residual, results.firstCome.residual);
  assert.equal(row.eligible, results.firstCome.eligible);
}
console.table(results);
fs.writeFileSync(path.join(__dirname, 'policy-results.json'),
  JSON.stringify({synthetic: true, seed: 194, scenarios: scenarios.length, currency: 'sen', results}, null, 2) + '\n');
