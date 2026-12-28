'use strict'
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {withRooms, replay, benchmark} = require('./rooms.cjs')

test('an oversized amount needs fresh consent, an expired quote cannot move money', () => {
  const cases = [{id:'c0', need:1000, funded:480, reason:'Fictional care', closed:false, urgent:true, ageDays:0}]
  const offers = [{target:'c0', amount:800, acceptsLower:true}]
  withRooms(db => {
    const first = replay(db, {cases,offers}, 'direct', false)
    const fresh = replay(db, {cases,offers}, 'direct', true)
    assert.deepEqual([first.accepted, first.unmet, fresh.reduced, fresh.direct, fresh.unmet], [0,520,1,520,0])
    const room = db.seed(cases)
    const before = room('owner','read')
    const {quote,revision} = room('donor','review',{target:'c0',amount:260})
    const {requestId,target,amount,match} = quote
    db.advance(600000)
    db.restart()
    assert.throws(() => room('donor','gift',{requestId,target,amount,match,revision}), {status:409, message:/changed/})
    assert.deepEqual(room('owner','read'), before)
  })
})

test('all six RM6 SQLite rows match the frozen engine totals and recorded cost comparison', () => {
  const result = benchmark()
  assert.equal(result.rows.length,6)
  assert.deepEqual(result,require('./rooms.json'))
})
