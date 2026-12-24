// Single-session simulator. No payment credentials, external calls or persistence.
(() => {
  'use strict';
  const quotes = new WeakMap();
  const changed = 'The funding details changed. Review a new quote before confirming.';

  function sen(n) {
    if (!Number.isSafeInteger(n) || n < 0)
      throw new Error('Use a non-negative amount with at most two decimal places.');
    return n;
  }

  function gap(c) {
    if (typeof c.closed !== 'boolean' || !Number.isSafeInteger(c.ageDays) || c.ageDays < 0)
      throw new Error('Check the request status and days since verification.');
    const due = Math.max(0, sen(c.need) - sen(c.funded));
    return c.closed || c.ageDays > 7 ? 0 : due;
  }

  function check(cases, sponsor) {
    const seen = new Set();
    sen(sponsor);
    for (const c of cases) {
      if (typeof c.id !== 'string' || !c.id.trim() || c.id === 'pool' || seen.has(c.id))
        throw new Error('Each request needs a unique identifier.');
      seen.add(c.id);
      if (typeof c.urgent !== 'boolean') throw new Error('Check the shelter urgency selection.');
      gap(c);
    }
  }

  function create(cases, sponsor) {
    check(cases, sponsor);
    return { cases: cases.map(c => ({...c})), sponsor, receipts: [] };
  }

  // Within a priority tier every case gets equal shares up to its need.
  // Allocate spare sen in list order. Recompute if a small gap fills early.
  function split(cases, total) {
    const allocations = [];
    for (const urgent of [true, false]) {
      const rows = cases.filter(c => c.urgent === urgent && gap(c) > 0)
        .map(c => ({id: c.id, cap: gap(c), amount: 0}));
      let active = rows;
      while (total && active.length) {
        const share = Math.floor(total / active.length);
        const extra = share === 0 ? total : 0;
        active.forEach((row, i) => {
          const add = Math.min(row.cap - row.amount, share + (i < extra ? 1 : 0));
          row.amount += add;
          total -= add;
        });
        active = active.filter(row => row.amount < row.cap);
      }
      for (const {id, amount} of rows) {
        if (amount) allocations.push(Object.freeze({id, amount}));
      }
    }
    if (total) throw new Error('The requested amount cannot be allocated.');
    return Object.freeze(allocations);
  }

  // Attribute the match in proportion to each approved allocation. Use exact
  // products even when two safe integer amounts multiply beyond Number precision.
  function attributeMatch(allocations, match, total) {
    const denominator = BigInt(total);
    const fractions = [];
    const shares = allocations.map(({amount}, index) => {
      const product = BigInt(amount) * BigInt(match);
      fractions.push({index, remainder: Number(product % denominator)});
      return Number(product / denominator);
    });
    const spare = match - shares.reduce((sum, n) => sum + n, 0);
    // Award remaining sen by largest remainder, breaking ties in allocation order.
    fractions.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
    for (let i = 0; i < spare; i++) shares[fractions[i].index]++;
    return Object.freeze(shares);
  }

  // Snapshot the approved terms, including every pool recipient, before settlement.
  function terms(state) {
    check(state.cases, state.sponsor);
    return JSON.stringify([
      state.sponsor, state.receipts.map(r => [r.id, r.refunded]),
      state.cases.map(c => [c.id, c.name, c.reason, c.need, c.funded, c.closed, c.ageDays, c.urgent])
    ]);
  }

  function quote(state, target, amount) {
    if (!sen(amount)) throw new Error('Enter a gift of at least RM0.01.');
    const snapshot = terms(state);
    const cases = state.cases.filter(c => target === 'pool' || target === c.id);
    const limit = cases.reduce((sum, c) => sen(sum + gap(c)), 0);
    if (!limit) throw new Error('No verified, open need remains for this selection.');
    if (amount > limit) throw new Error('The gift exceeds the remaining need. Enter a smaller amount.');
    const match = Math.min(amount, state.sponsor, limit - amount);
    const allocations = split(cases, amount + match);
    const purposes = Object.freeze(allocations.map(a => cases.find(c => c.id === a.id).reason || 'Care'));
    const sponsorShares = attributeMatch(allocations, match, amount + match);
    const offer = Object.freeze({target, amount, match, allocations, purposes, sponsorShares});
    quotes.set(offer, {state, snapshot});
    return offer;
  }

  function commit(state, offer) {
    const consent = quotes.get(offer);
    if (consent?.state !== state) throw new Error('This quote is invalid or already used.');
    quotes.delete(offer);
    if (consent.snapshot !== terms(state)) throw new Error(changed);
    const id = 'CG-' + String(state.receipts.length + 1).padStart(3, '0');
    const receipt = Object.freeze({...offer, id, refunded: false});
    for (const a of receipt.allocations) state.cases.find(c => c.id === a.id).funded += a.amount;
    state.sponsor -= receipt.match;
    state.receipts.push(receipt);
    return receipt;
  }

  function refund(state, id) {
    const index = state.receipts.findIndex(r => r.id === id);
    if (index < 0) throw new Error('Choose an existing receipt.');
    const receipt = state.receipts[index];
    if (receipt.refunded) return receipt;
    check(state.cases, state.sponsor);
    const sponsor = sen(state.sponsor + receipt.match);
    const changes = receipt.allocations.map(a => {
      const c = state.cases.find(c => c.id === a.id);
      if (!c || c.funded < a.amount)
        throw new Error('Balances changed. Reconcile this receipt before refunding.');
      return {c, amount: a.amount};
    });
    for (const {c, amount} of changes) c.funded -= amount;
    state.sponsor = sponsor;
    state.receipts[index] = Object.freeze({...receipt, refunded: true});
    return state.receipts[index];
  }

  globalThis.Funds = Object.freeze({create, gap, quote, commit, refund});
})();
