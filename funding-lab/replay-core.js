'use strict';
// Shared Node/browser implementation. Amounts are integer sen.
(() => {
  const {create, quote, commit, refund: reverse, gap: openGap} = globalThis.Funds;
  const GIFT = 1000, NEED = 4000, FPX = 125, TAX = 10, HOURLY = 1500;
  const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
  function check(condition) {
    if (!condition) throw Error('Replay did not reconcile.');
  }
  function replay({gifts=10, gap=2000, cap=5000, hours=2, hosting=0, refund=null}={}) {
    if (![gifts, gap, cap, hours, hosting].every(n => Number.isSafeInteger(n) && n >= 0)
        || gifts > 1000 || gap < GIFT || gap > NEED
        || (refund !== null && (!Number.isInteger(refund) || refund < 1 || refund > gifts))) {
      throw new RangeError('Check the count, eligible opening gap, costs and refund position.');
    }
    const staff = HOURLY * hours, fees = gifts * (FPX + TAX), costs = staff + fees + hosting;
    if (!Number.isSafeInteger(costs)) throw new RangeError('Unsafe total');
    const cases = Array.from({length:gifts}, (_, i) => ({
      id:'request-' + (i + 1), reason:'Food', need:NEED, funded:NEED-gap,
      urgent:false, ageDays:1, closed:false
    }));
    const state = create(cases, cap);
    for (const c of cases) {
      const receipt = commit(state, quote(state, c.id, GIFT));
      check(receipt.allocations.length === 1 && receipt.allocations[0].id === c.id &&
        receipt.allocations[0].amount === GIFT + receipt.match);
      check(receipt.sponsorShares.length === 1 && receipt.sponsorShares[0] === receipt.match);
      check(state.sponsor >= 0);
    }
    if (refund !== null) {
      const id = state.receipts[refund - 1].id;
      const once = reverse(state, id);
      check(reverse(state, id) === once);
    }
    const receipts = state.receipts.map(({id,target,amount,match,refunded}, i) => {
      const remaining_gap = openGap(state.cases[i]);
      check(gap - remaining_gap === (refunded ? 0 : amount + match));
      return {id,target,amount,match,refunded,remaining_gap};
    });
    const undone = receipts.filter(r => r.refunded), live = receipts.filter(r => !r.refunded);
    const direct = sum(live, 'amount'), sponsor = sum(live, 'match'), gross = direct + sponsor;
    check(cap - state.sponsor === sponsor);
    check(sum(state.cases, 'funded') - sum(cases, 'funded') === gross);
    return {gifts,gap,cap,hours,hosting,refund,direct,sponsor,unused:state.sponsor,
      donor_reversed:sum(undone,'amount'),match_reversed:sum(undone,'match'),gross,fees,staff,
      inference:0,costs,net:gross-costs,receipts};
  }
  function breakEven({gap,cap,hours,hosting}) {
    const at = gifts => replay({gap,cap,hours,hosting,gifts}).net;
    let previous = at(0);
    if (previous >= 0) return {gifts:0,previous:null,net:previous};
    for (let gifts=1;gifts<=1000;gifts++) {
      const net=at(gifts);
      if (net>=0) return {gifts,previous,net};
      previous=net;
    }
    return null;
  }
  // Fixed inventory and gift stream, with donor-approved pool participation.
  // Earmarked gifts arrive first. The pool gifts are opt-in, never redirected.
  function comparePool(pooled) {
    if(!Number.isInteger(pooled)||pooled<0||pooled>10) throw new RangeError('Choose 0–10 pool gifts.');
    const cases=Array.from({length:15},(_,i)=>({
      id:'animal-'+(i+1),reason:'Food',need:4000,funded:2800,urgent:false,ageDays:1,closed:false
    }));
    const state=create(cases,5000);
    const earmarked=10-pooled;
    for(let i=0;i<10;i++) {
      const target=i<earmarked?cases[i].id:'pool';
      commit(state,quote(state,target,GIFT));
    }
    const receipts=state.receipts.map(({id,target,amount,match,allocations,sponsorShares})=>
      ({id,target,amount,match,allocations,sponsorShares}));
    const direct=sum(receipts,'amount'),sponsor=sum(receipts,'match'),gross=direct+sponsor;
    const remaining=state.cases.map(c=>({id:c.id,gap:openGap(c)}));
    const unmet=sum(remaining,'gap');
    check(gross+unmet===18000);
    check(direct===10000 && sponsor+state.sponsor===5000);
    return {pooled,earmarked,direct,sponsor,gross,unused:state.sponsor,unmet,
      completed:remaining.filter(c=>c.gap===0).length,
      reached:remaining.filter(c=>c.gap<1200).length,
      costs:4350,net:gross-4350,receipts,remaining};
  }
  const api=Object.freeze({replay,breakEven,comparePool});
  if(typeof module!=='undefined')module.exports=api;
  else globalThis.FundingReplay=api;
})();
