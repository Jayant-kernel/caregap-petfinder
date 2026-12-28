'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../../demo/funds.js');
const {create, quote, commit} = globalThis.Funds;

function fixture(seed) {
  let value = seed >>> 0;
  const pick = n => {
    value = (Math.imul(value,1664525)+1013904223) >>> 0;
    return Math.floor(value/4294967296*n);
  };
  function shuffle(array) {
    for (let i=array.length-1;i>0;i--) {
      const k=pick(i+1);
      [array[i],array[k]]=[array[k],array[i]];
    }
    return array;
  }
  const urgency = shuffle([true,true,true,false,false,false,false,false]);
  const gaps = shuffle([500,805,1200,1575,2000,2400,3000,4095]);
  const cases = [...gaps,2000,2000].map((g,i)=>({
    id:'c'+i, need:5000, funded:5000-g, reason:'Fictional care '+i,
    urgent:urgency[i] ?? false, closed:false, ageDays:i===9 ? 8 : pick(8)
  }));
  const flags = () => shuffle(Array.from({length:10},(_,i)=>i<5));
  const acceptsLower = flags(), pool = flags();
  const regular = shuffle([500,500,750,850,1000,1000,1000,1250,1500,2000]).map((amount,i)=>({
    target:cases[pick(8)].id, amount, acceptsLower:acceptsLower[i], pool:pool[i], flexible:true
  }));
  return {cases, offers:[{target:'c8',amount:1000,close:true},{target:'c9',amount:1000},...regular]};
}

const total = values => values.reduce((a,b)=>a+b,0);
const remaining = c => c.closed || c.ageDays>7 ? 0 : Math.max(0,c.need-c.funded);
function run({cases,offers},cap,choice,reconsider) {
  const state=create(cases,cap);
  const r={attempts:offers.length,offered:total(offers.map(o=>o.amount)),poolChoices:0,
    accepted:0,reduced:0,unavailable:0,oversized:0,closedDuringReview:0,direct:0,match:0};
  for (const donor of offers) {
    const pool = (choice==='pool' && donor.flexible) || (choice==='mixed' && donor.pool);
    if (pool) r.poolChoices++;
    const target = pool ? 'pool' : donor.target;
    const before = state.cases.map(c=>target==='pool'||c.id===target ? remaining(c) : 0);
    const limit = total(before);
    const original = JSON.stringify(state);
    let amount = donor.amount;
    if (amount>limit) {
      assert.throws(()=>quote(state,target,amount),limit?/exceeds/:/No verified/);
      assert.equal(JSON.stringify(state),original);
      if (!limit) {r.unavailable++;continue;}
      if (!reconsider || !donor.acceptsLower) {r.oversized++;continue;}
      // The synthetic donor selects the lower amount, then sees a fresh review.
      amount = limit;
    }
    const offer = quote(state,target,amount);
    assert.equal(JSON.stringify(state),original);
    assert.equal(offer.target,target);
    assert.equal(offer.amount,amount);
    assert.equal(offer.match,Math.min(amount,cap-r.match,limit-amount));
    if (donor.close) {
      state.cases.find(c=>c.id===target).closed=true;
      const afterClose = JSON.stringify(state);
      assert.throws(()=>commit(state,offer),/changed/);
      assert.equal(JSON.stringify(state),afterClose);
      r.closedDuringReview++;
      continue;
    }
    const receipt=commit(state,offer);
    const entries=receipt.allocations;
    assert.equal(new Set(entries.map(a=>a.id)).size,entries.length);
    assert.equal(total(entries.map(a=>a.amount)),amount+offer.match);
    assert.equal(total(receipt.sponsorShares),offer.match);
    let urgentUsed=0;
    entries.forEach((a,i)=>{
      const idx=state.cases.findIndex(c=>c.id===a.id);
      assert.ok(idx>=0 && Number.isSafeInteger(a.amount) && a.amount>0 && a.amount<=before[idx]);
      assert.equal(remaining(state.cases[idx]),before[idx]-a.amount);
      const s=receipt.sponsorShares[i];
      assert.ok(Number.isSafeInteger(s) && s>=0 && s<=a.amount);
      if (state.cases[idx].urgent) urgentUsed+=a.amount;
    });
    const urgentNeed=total(before.map((n,i)=>state.cases[i].urgent?n:0));
    assert.equal(urgentUsed,Math.min(amount+offer.match,urgentNeed));
    r.accepted++;
    r.reduced+=Number(amount<donor.amount);
    r.direct+=amount;
    r.match+=offer.match;
    assert.ok(state.sponsor>=0 && state.sponsor===cap-r.match);
    assert.throws(()=>commit(state,offer),/already used/);
    assert.equal(state.receipts.length,r.accepted);
  }
  const live=state.cases.filter(c=>!c.closed && c.ageDays<=7);
  const eligibleIds=new Set(live.map(c=>c.id));
  r.eligible=live.length;
  r.urgent=live.filter(c=>c.urgent).length;
  r.opening=total(cases.map(c=>eligibleIds.has(c.id)?remaining(c):0));
  r.completed=live.filter(c=>c.funded===c.need).length;
  r.unmet=total(live.map(remaining));
  r.urgentUnmet=total(live.filter(c=>c.urgent).map(remaining));
  r.unused=state.sponsor;
  r.rejected=r.unavailable+r.oversized+r.closedDuringReview;
  assert.equal(r.accepted+r.rejected,r.attempts);
  assert.equal(r.direct+r.match+r.unmet,r.opening);
  assert.ok(state.cases.every(c=>c.funded<=c.need));
  return r;
}

function benchmark(count=64) {
  const batches=Array.from({length:count},(_,i)=>fixture(194+i));
  const rows=[];
  for (const cap of [0,600,5000]) for (const choice of ['direct','mixed','pool']) {
    const pair=batches.map(({cases,offers})=>{
      const reverse=[...offers.slice(0,2),...offers.slice(2).reverse()];
      return [offers,reverse].map(sequence=>[false,true].map(accept=>
        run({cases,offers:sequence},cap,choice,accept)));
    });
    for (const index of [0,1]) {
      const selected=pair.flatMap(p=>p.map(sequence=>sequence[index]));
      const sum=Object.fromEntries(Object.keys(selected[0]).map(k=>[k,total(selected.map(v=>v[k]))]));
      const paired=pair.flatMap(p=>p.map(seq=>seq[0].unmet-seq[index].unmet));
      rows.push({cap,choice,lowerQuote:Boolean(index),...sum,
        orderChangesUnmet:pair.filter(p=>p[0][index].unmet!==p[1][index].unmet).length,
        lessUnmet:paired.filter(n=>n>0).length,sameUnmet:paired.filter(n=>n===0).length,
        moreUnmet:paired.filter(n=>n<0).length});
    }
  }
  return {scope:'Synthetic stress only. All monetary totals in MYR sen. No live data.',
    seed:194, batches:count,ordersPerBatch:2,rows};
}

module.exports={run,fixture,benchmark};
if (require.main===module) {
  const results=benchmark();
  fs.writeFileSync(path.join(__dirname,'results.json'),JSON.stringify(results,null,2)+'\n');
  console.log('cap choice retry accepted rejected reduced direct match complete unmet urgentUnmet orderChanges less same more');
  for (const row of results.rows) {
    const {cap,choice,lowerQuote,accepted,rejected,reduced,direct,match,completed,unmet,
      urgentUnmet,orderChangesUnmet,lessUnmet,sameUnmet,moreUnmet}=row;
    console.log(cap,choice,+lowerQuote,accepted,rejected,reduced,direct,match,completed,unmet,
      urgentUnmet,orderChangesUnmet,lessUnmet,sameUnmet,moreUnmet);
  }
}
