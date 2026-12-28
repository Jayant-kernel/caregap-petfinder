'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {replay, scenarios, breakEven,comparePool} = require('./replay.cjs');
const fs=require('node:fs');
const path=require('node:path');
const reference = require(fs.existsSync(path.join(__dirname,'../candidate/economics.json'))
  ? '../candidate/economics.json' : '../experiments/economics.json').scenarios;

test('RM12 gaps constrain the same ten donations to RM20 matched', () => {
  const small = replay({gap: 1200});
  const large = replay({gap: 2000});
  assert.deepEqual(small.receipts.map(r => r.match), Array(10).fill(200));
  assert.deepEqual(large.receipts.map(r => r.match), [...Array(5).fill(1000), ...Array(5).fill(0)]);
  for (const r of [small, large]) {
    assert.equal(new Set(r.receipts.map(x => x.target)).size, 10);
    assert.equal(r.direct, 10000);
    assert.equal(r.costs, 4350);
  }
  assert.deepEqual([small.unused, small.gross, small.net], [3000, 12000, 7650]);
  assert.deepEqual([large.unused, large.gross, large.net], [0, 15000, 10650]);
});

test('all twelve legacy projection inputs agree with the actual simulator in integer sen', () => {
  const results = scenarios();
  for (const [name, {fpx}] of Object.entries(reference)) {
    for (const field of ['gifts', 'cap', 'direct', 'sponsor', 'gross', 'fees', 'hosting', 'staff',
                         'costs', 'net', 'donor_reversed', 'match_reversed']) {
      assert.equal(results[name][field], fpx[field], name + ' ' + field);
    }
  }
});

test('refund releases its own match only and leaves the original fees', () => {
  for (const [gap, refund, sponsor, net] of [[1200,1,1800,6450], [2000,1,4000,8650], [2000,10,5000,9650]]) {
    const r = replay({gap, refund});
    assert.deepEqual([r.direct, r.sponsor, r.fees, r.net], [9000, sponsor, 1350, net]);
    assert.equal(r.receipts.filter(x => x.refunded).length, 1);
    assert.equal(r.receipts[refund-1].remaining_gap, gap);
  }
});

test('one sen at the sponsor boundary, full gaps and cap exhaustion', () => {
  assert.deepEqual(replay({cap:1001,gifts:3}).receipts.map(r=>r.match), [1000,1,0]);
  assert.equal(replay({gap:1000}).unused, 5000);
  assert.equal(replay({gifts:0}).net, -3000);
  const custom=replay({gifts:6,gap:1437,cap:2001});
  assert.deepEqual(custom.receipts.map(r=>r.match),[437,437,437,437,253,0]);
  assert.equal(custom.net,4191);
});

test('staff time is an economic cost even when there is no hosting bill', () => {
  assert.equal(replay({hours:6, gap:1200}).net, 1650);
  assert.equal(replay({hours:6, cap:0}).net, -350);
  assert.equal(replay({gifts:3, cap:0, hosting:5000}).net, -5405);
  assert.deepEqual(breakEven({cap:0}), {gifts:4, previous:-405, net:460});
  assert.deepEqual(breakEven({cap:0, hours:6}), {gifts:11, previous:-350, net:515});
  assert.equal(breakEven({cap:0, hosting:5000}).gifts, 10);
  assert.equal(breakEven({gap:1200}).gifts, 3);
  assert.equal(breakEven({gap:2000}).gifts, 2);
});

test('reject impossible, fractional and over-budget inputs', () => {
  for (const params of [{gap:999},{gap:4001},{gifts:true},{gifts:1001},{cap:-1},{hours:1.5},
                        {hosting:Infinity},{refund:11},{refund:0},{gifts:0,refund:1}]) {
    assert.throws(() => replay(params));
  }
});

test('same 15 requests and 10 gifts: donor-approved pool uses more of the pledge but closes fewer cases',()=>{
 const expected=[[0,2000,10,10,7650],[2,3600,8,15,9250],[5,5000,5,15,10650],[10,5000,0,15,10650]];
 for(const [count,sponsor,completed,reached,net] of expected){
  const r=comparePool(count);
  assert.deepEqual([r.sponsor,r.completed,r.reached,r.net],[sponsor,completed,reached,net]);
  assert.equal(r.direct,10000);
  assert.equal(r.gross+r.unmet,18000);
  assert.equal(r.receipts.filter(x=>x.target==='pool').length,count);
 }
 assert.throws(()=>comparePool(11));
});
