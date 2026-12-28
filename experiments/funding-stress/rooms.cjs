'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {DatabaseSync} = require('node:sqlite')
const {openRooms} = require('../../shared/rooms.cjs')
const {fixture, run} = require('./stress.cjs')
const frozen = require('./results.json')
const {Funds} = globalThis
const cap = 600, fee = 135, hourly = 1500
const sum = (items, value) => items.reduce((total,x) => total + value(x),0)

// Only the fixture loader writes SQL. All subsequent operations go through openRooms.
function withRooms(check) {
  const dir = fs.mkdtempSync(join(tmpdir(),'caregap-stress-'))
  const file = join(dir,'rooms.sqlite')
  let now = Date.UTC(2026,11,28), rooms
  function restart() {
    rooms?.close()
    rooms = openRooms(file, () => now)
  }
  try {
    const setup = new DatabaseSync(file)
    try { setup.exec('PRAGMA journal_mode=WAL') } finally { setup.close() }
    restart()
    function seed(cases) {
      const {room,sponsor} = rooms.run(null,'owner','start',{})
      assert.equal(sponsor,cap)
      const initial = cases.map(c => ({...c, name:c.id, Type:2, billRef:'TEST:'+c.id.toUpperCase(),
        opening:c.funded, verified:now-c.ageDays*86400000}))
      const db = new DatabaseSync(file)
      try {
        const load = db.prepare("UPDATE rooms SET body=json_set(body,'$.state.cases',json(?)) WHERE id=?")
        assert.equal(load.run(JSON.stringify(initial),room).changes,1)
      } finally { db.close() }
      return (client,action,data={}) => rooms.run(room,client,action,data)
    }
    return check({seed,restart,advance:ms => { now += ms }})
  } finally {
    rooms?.close()
    fs.rmSync(dir,{recursive:true,force:true})
  }
}

function replay(db, {cases,offers}, choice, lowerQuote) {
  const room = db.seed(cases)
  const engine = Funds.create(cases,cap)
  const gifts = []
  const r = {attempts:offers.length, offered:sum(offers,o=>o.amount), poolChoices:0,
    accepted:0, reduced:0, unavailable:0, oversized:0, closedDuringReview:0, direct:0, match:0}
  const read = () => room('owner','read')
  function reject(client,action,data,message) {
    const before = read()
    assert.throws(() => room(client,action,data),{status:409,message})
    assert.deepEqual(read(),before)
  }
  for (const [i,offer] of offers.entries()) {
    const client = 'donor'+i
    const pool = choice==='pool' ? offer.flexible : choice==='mixed' && offer.pool
    if (pool) r.poolChoices++
    const target = pool ? 'pool' : offer.target
    const limit = sum(engine.cases,c=>target==='pool'||c.id===target ? Funds.gap(c) : 0)
    let amount = offer.amount
    if (amount>limit) {
      reject(client,'review',{target,amount},limit ? /exceeds/ : /No verified/)
      if (!limit) { r.unavailable++; continue }
      if (!lowerQuote || !offer.acceptsLower) { r.oversized++; continue }
      amount = limit
    }
    const {revision,quote} = room(client,'review',{target,amount})
    const {requestId,expiresAt,...terms} = quote
    const expected = Funds.quote(engine,target,amount)
    assert.deepEqual(terms,expected)
    const data = {requestId,revision,target,amount,match:quote.match}
    if (offer.close) {
      room('owner','close',{target})
      engine.cases.find(c=>c.id===target).closed = true
      reject(client,'gift',data,/changed/)
      r.closedDuringReview++
      continue
    }
    const settled = room(client,'gift',data)
    assert.deepEqual(settled.receipt,Funds.commit(engine,expected))
    assert.deepEqual(room(client,'gift',data),settled)
    assert.equal(settled.sponsor,engine.sponsor)
    assert.deepEqual(settled.cases.map(c=>c.funded),engine.cases.map(c=>c.funded))
    gifts.push({client,id:settled.receipt.id})
    r.accepted++
    r.reduced += Number(amount<offer.amount)
  }
  const final = read()
  const live = final.cases.filter(c=>!c.closed && c.ageDays<=7)
  r.direct = sum(final.cases,c=>c.support.donor)
  r.match = sum(final.cases,c=>c.support.match)
  r.eligible = live.length
  r.urgent = live.filter(c=>c.urgent).length
  r.opening = sum(live,c=>c.need-c.support.opening)
  r.completed = live.filter(c=>c.need===c.funded).length
  r.unmet = sum(live,c=>c.need-c.funded)
  r.urgentUnmet = sum(live.filter(c=>c.urgent),c=>c.need-c.funded)
  r.unused = final.sponsor
  r.rejected = r.closedDuringReview+r.unavailable+r.oversized
  assert.equal(r.direct+r.match+r.unmet,r.opening)
  assert.equal(r.match+r.unused,cap)
  assert.deepEqual(r,run({cases,offers},cap,choice,lowerQuote))

  // Keep reversals outside the paired settlement totals.
  db.restart()
  assert.deepEqual(read(),final)
  for (const {client,id} of gifts) {
    const refunded = room(client,'refund',{id})
    assert.deepEqual(refunded.receipt,Funds.refund(engine,id))
    assert.equal(refunded.sponsor,engine.sponsor)
    assert.deepEqual(refunded.cases.map(c=>c.funded),engine.cases.map(c=>c.funded))
    assert.deepEqual(room(client,'refund',{id}),refunded)
  }
  const restored = read()
  assert.equal(restored.sponsor,cap)
  assert.deepEqual(restored.cases.map(c=>c.funded),cases.map(c=>c.funded))
  return r
}

function benchmark() {
  const {seed,batches,ordersPerBatch} = frozen
  const rows = [], costs = []
  withRooms(db => {
    for (const choice of ['direct','mixed','pool']) {
      const pair = [false,true].map(lowerQuote => {
        const runs = []
        for (let i=0;i<batches;i++) {
          const {cases,offers} = fixture(seed+i)
          for (const sequence of [offers,[...offers.slice(0,2),...offers.slice(2).reverse()]]) {
            try {
              runs.push(replay(db,{cases,offers:sequence},choice,lowerQuote))
            } catch (error) {
              throw Error(`seed ${seed+i}, ${choice}, lowerQuote=${lowerQuote}, reverse=${sequence!==offers}`,{cause:error})
            }
          }
        }
        return runs
      })
      const [a,b] = pair.map((runs,index) => {
        const totals = Object.fromEntries(Object.keys(runs[0]).map(k=>[k,sum(runs,r=>r[k])]))
        const changes = runs.map((r,i)=>pair[0][i].unmet-r.unmet)
        return {cap,choice,lowerQuote:Boolean(index),...totals,
          orderChangesUnmet:runs.filter((r,i)=>i%2 && runs[i-1].unmet!==r.unmet).length,
          lessUnmet:changes.filter(v=>v>0).length,sameUnmet:changes.filter(v=>v===0).length,
          moreUnmet:changes.filter(v=>v<0).length}
      })
      rows.push(a,b)
      const extraSettled = b.accepted-a.accepted, addedSen = a.unmet-b.unmet
      const extraFeesSen = extraSettled*fee, afterFeesSen = addedSen-extraFeesSen
      const minutes = afterFeesSen*60/(hourly*batches*ordersPerBatch)
      costs.push({choice,extraSettled,extraCompleted:b.completed-a.completed,addedSen,extraFeesSen,
        afterFeesSen,breakEvenMinutesPerSequence:Number(minutes.toFixed(2))})
    }
  })
  assert.deepEqual(rows,frozen.rows.filter(row=>row.cap===cap))
  return {scope:'Synthetic isolated SQLite rooms. Monetary amounts in MYR sen. Costs are projected.',
    seed,batches,ordersPerBatch,feeSen:fee,hourlySen:hourly,rows,costs}
}

module.exports = {withRooms,replay,benchmark}
if (require.main===module) {
  const result = benchmark()
  fs.writeFileSync(join(__dirname,'rooms.json'),JSON.stringify(result,null,2)+'\n')
  console.table(result.costs)
}
