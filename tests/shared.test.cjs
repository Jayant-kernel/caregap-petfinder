'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {mkdtempSync, rmSync} = require('node:fs')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {start} = require('../shared/server.cjs')

const day = 86400000
const luna = {target:'luna', amount:1000}
const terms = ({revision, quote:{target, amount, match, requestId}}) =>
  ({revision, target, amount, match, requestId})

async function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'caregap-'))
  let now = Date.UTC(2026,11,25), host, room
  async function restart() {
    if (host) await host.close()
    host = await start({port:host ? Number(new URL(host.url).port) : 0, file:join(dir, 'test.sqlite'), now:()=>now})
  }
  t.after(async () => {
    if (host) await host.close()
    rmSync(dir, {recursive:true, force:true})
  })
  await restart()
  function browser() {
    let cookie = ''
    return async (action='', data={}, status=200) => {
      const path = '/api/rooms' + (action==='start' ? '' : '/' + room + (action ? '/'+action : ''))
      const headers = {connection:'close', cookie, origin:host.url, 'content-type':'application/json'}
      const response = await fetch(host.url+path, action
        ? {headers,method:'POST',body:JSON.stringify(data)} : {headers})
      cookie = response.headers.get('set-cookie')?.split(';')[0] || cookie
      const result = await response.json()
      if (status===null) return {status:response.status, result}
      assert.equal(response.status, status, JSON.stringify(result))
      if (status !== 200) assert.ok(result.error)
      return result
    }
  }
  const owner = browser(), a = browser(), b = browser()
  room = (await owner('start')).room
  return {owner,a,b,room,restart,advance:n=>{now+=n*day}}
}

test('two reviews compete for RM6, loser must approve a new match, retries and refunds settle once', async t => {
  const {a,b,restart} = await setup(t)
  const donors = [a,b]
  const offers = await Promise.all(donors.map(async client=>terms(await client('review',luna))))
  assert.deepEqual(offers.map(o=>o.match),[600,600])
  const wins = await Promise.all(donors.map((c,i)=>c('gift',offers[i],null)))
  assert.deepEqual(wins.map(r=>r.status).sort(),[200,409])
  const i = wins.findIndex(r=>r.status===200)
  const winner = donors[i], other = donors[1-i]
  await other('gift',offers[1-i],409)
  const receipt = wins[i].result.receipt
  assert.equal(receipt.match,600)
  await restart()
  assert.equal((await winner('gift',offers[i])).receipt.id,receipt.id)
  await winner('gift',{...offers[i],amount:700},409)
  await other('gift',offers[i],409)
  const next = terms(await other('review',luna))
  assert.equal(next.match,0)
  const final = await other('gift',next)
  assert.equal(final.cases.find(c=>c.id==='luna').funded,5600)
  assert.equal(final.sponsor,0)
  assert.equal(final.receipts.length,1)
  await other('refund',{id:receipt.id},403)
  const reverted = await winner('refund',{id:receipt.id})
  assert.equal(reverted.sponsor,600)
  assert.equal((await winner('refund',{id:receipt.id})).revision,reverted.revision)
  assert.equal((await winner('gift',offers[i])).receipt.refunded,true)
  const restored = await other('refund',{id:final.receipt.id})
  assert.equal(restored.cases.find(c=>c.id==='luna').funded,3000)
  assert.equal(restored.sponsor,600)
})

test('fresh session resolves an added request after restart, owner closure cancels checkout', async t=>{
  const {owner,a,restart,room} = await setup(t)
  const item = {name:'Taro',reason:'Bedding',billRef:'DEMO:TARO',need:1200,Type:2,urgent:false}
  await a('add',item,403)
  const {pet} = await owner('add',item)
  await restart()
  const view = await a()
  assert.equal(view.owner,false)
  assert.equal(view.room,room)
  assert.equal(view.cases.find(c=>c.id===pet).name,'Taro')
  assert.equal((await owner()).owner,true)
  const gift = terms(await a('review',{target:pet,amount:1000}))
  assert.equal(gift.match,200)
  await a('close',{target:pet},403)
  await a('verify',{target:pet},403)
  await owner('close',{target:pet})
  await a('gift',gift,409)
  await a('review',{target:pet,amount:1},409)
  await owner('verify',{target:pet},409)
  assert.equal((await a()).sponsor,600)
  assert.deepEqual((await a()).receipts,[])
})

test('expiry is checked at confirmation, even without intervening writes',async t=>{
  const {owner,a,advance} = await setup(t)
  advance(7)
  const gift = terms(await a('review',luna))
  advance(1)
  await a('gift',gift,409)
  assert.equal((await a()).sponsor,600)
  await owner('verify',{target:'luna'})
  await a('gift',gift,409)
  const updated = await a('gift',terms(await a('review',luna)))
  assert.equal(updated.sponsor,0)
})

test('int sen, finite gap, campaign isolation and unchanged terms',async t=>{
  const {owner,a} = await setup(t)
  for (const amount of [-1,0,0.5,'100',null,1e20]) await a('review',{...luna,amount},400)
  await a('review',{target:'milo',amount:1201},409)
  assert.equal((await a('review',{target:'pool',amount:1})).quote.target,'pool')
  await owner('add',{name:'',reason:'',need:1,Type:2,urgent:true},400)
  const gift = terms(await a('review',{target:'milo',amount:1000}))
  await a('gift',{...gift,match:600},409)
  assert.equal((await a('gift',gift)).sponsor,400)
  await a('review',{target:'milo',amount:1},409)
  assert.equal((await owner('start')).sponsor,600)
  assert.equal((await owner()).sponsor,400)
})

test('24 concurrent offers, one gift, repeated acknowledgements, closure and a late reversal reconcile',async t=>{
  const {owner,a,b} = await setup(t)
  const target = 'milo'
  const offers = await Promise.all(Array.from({length:24},async ()=>
    terms(await a('review',{target,amount:1000}))))
  const results = await Promise.all(offers.map(data=>a('gift',data,null)))
  assert.equal(results.filter(r=>r.status===409).length,23)
  const accepted = results.findIndex(r=>r.status===200)
  assert.ok(accepted>=0)
  const id = results[accepted].result.receipt.id
  const retries = await Promise.all(Array.from({length:8},()=>a('gift',offers[accepted])))
  assert.ok(retries.every(state=>state.receipts.length===1 && state.receipt.id===id))
  const summary = state=>state.cases.find(c=>c.id===target).support
  assert.deepEqual(summary(await owner()),{opening:2800,donor:1000,match:200,active:1,reversed:0})
  assert.equal(summary(await b()),undefined)
  await owner('close',{target})
  await Promise.all(Array.from({length:8},()=>a('refund',{id})))
  const view = await owner()
  assert.deepEqual(summary(view),{opening:2800,donor:0,match:0,active:0,reversed:1})
  assert.equal(view.sponsor,600)
  assert.equal(view.cases.find(c=>c.id===target).closed,true)
  await b('review',{target,amount:1},409)
})

test('review references belong to one donor and one offer for ten minutes',async t=>{
  const {a,b,advance,restart}=await setup(t)
  const {quote,revision}=await a('review',luna)
  const offer={...quote,revision}
  await b('gift',offer,409)
  await a('gift',{...offer,amount:1100},409)
  await restart()
  advance(10/1440)
  await a('gift',offer,409)
  assert.equal((await a()).sponsor,600)
  assert.equal((await a()).receipts.length,0)
})

test('duplicate active campaigns and excess reviews are bounded without blocking refunds',async t=>{
  const {owner,a,b,advance}=await setup(t)
  const item={name:'  LUNA ',reason:'follow-up   visit',billRef:'DEMO:NEW-LUNA',Type:1,need:8000,urgent:true}
  await owner('add',item,409)
  const first=await a('review',luna)
  const paid=await a('gift',{...first.quote,revision:first.revision})
  for(let i=1;i<30;i++) await a('review',luna)
  await a('review',luna,429)
  await b('review',luna)
  await a('refund',{id:paid.receipt.id})
  advance(1/1440)
  await a('review',luna)
  await owner('close',{target:'luna'})
  await owner('add',item)
})

test('pool shows the exact three allocations, competes for the same sponsor cap and reverses every share',async t=>{
  const {owner,a,b,restart}=await setup(t)
  const offer=await a('review',{target:'pool',amount:6000})
  assert.deepEqual(offer.quote.allocations.map(r=>[r.id,r.amount]),[['luna',5000],['milo',800],['bean',800]])
  assert.deepEqual(offer.quote.sponsorShares,[454,73,73])
  const other=terms(await b('review',luna))
  const confirmed=await a('gift',terms(offer))
  assert.equal(confirmed.sponsor,0)
  await b('gift',other,409)
  const snapshot=await owner()
  assert.deepEqual(snapshot.cases.map(c=>[c.id,c.support.donor,c.support.match]),[
    ['milo',727,73],['luna',4546,454],['bean',727,73]])
  await restart()
  assert.equal((await a('gift',terms(offer))).receipt.id,confirmed.receipt.id)
  await owner('close',{target:'luna'})
  const before=await a('refund',{id:confirmed.receipt.id})
  assert.equal(before.sponsor,600)
  const reversed=await owner()
  assert.deepEqual(reversed.cases.map(c=>[c.funded,c.support.donor,c.support.match,c.support.reversed]),[
    [2800,0,0,1],[3000,0,0,1],[1000,0,0,1]])
  assert.equal(reversed.cases.find(c=>c.id==='luna').closed,true)
})

test('pool review becomes stale when a recipient expires even if the amount and match are identical',async t=>{
  const {owner,a,advance}=await setup(t)
  advance(5-2/1440)
  const before=await a('review',{target:'pool',amount:5500})
  assert.ok(before.quote.allocations.some(c=>c.id==='bean'))
  assert.equal(before.quote.match,600)
  advance(3/1440)
  const after=await a('review',{target:'pool',amount:5500})
  assert.equal(after.revision,before.revision)
  assert.equal(after.quote.match,before.quote.match)
  assert.ok(!after.quote.allocations.some(c=>c.id==='bean'))
  await a('gift',terms(before),409)
  assert.equal((await owner()).sponsor,600)
  assert.equal((await a('gift',terms(after))).sponsor,0)
})

test('fictional bill reference is owner-only, unique across closed requests and immutable',async t=>{
  const {owner,a}=await setup(t)
  const item={name:'Taro',reason:'Bedding',need:1200,Type:2,urgent:false}
  await owner('add',item,400)
  await owner('add',{...item,billRef:'demo:milo'},409)
  const {pet}=await owner('add',{...item,billRef:'DEMO:104'})
  assert.equal((await owner()).cases.find(c=>c.id===pet).billRef,'DEMO:104')
  assert.equal((await a()).cases.find(c=>c.id===pet).billRef,undefined)
  await owner('verify',{target:pet,billRef:'DEMO:105'},409)
  await owner('close',{target:pet})
  await owner('add',{...item,name:'Other',billRef:' demo:104 '},409)
  await owner('add',{...item,billRef:'DEMO:105'})
})

test('room planner uses real recorded intake; incomplete intake blocks a draft and cannot affect settlement',async t=>{
  const {owner,a}=await setup(t)
  require('../demo/model.js')
  require('../demo/predict.js')
  const {plan}=require('../shared/intake.js')
  const projected=s=>plan(s.cases,4000,true,globalThis.forecast)
  const baseline=projected(await owner())
  assert.equal(baseline.estimate,7188)
  const item={name:'Suri',reason:'Recovery food',billRef:'DEMO:SURI',need:2875,Type:2,urgent:false}
  const {pet}=await owner('add',item)
  const incomplete=projected(await owner())
  assert.equal(incomplete.estimate,7188)
  assert.equal(incomplete.missing,1)
  assert.equal(incomplete.cap,null)
  const intake={Age:17,Gender:1,MaturitySize:2,FurLength:3,Vaccinated:3,Dewormed:1,Sterilized:1,Health:2}
  await a('intake',{target:pet,intake},403)
  await owner('intake',{target:pet,intake:{...intake,Age:361}},400)
  const actual=await owner('intake',{target:pet,intake})
  const filled=projected(actual)
  assert.equal(filled.estimate,9277)
  assert.equal(filled.cap,4638)
  assert.equal(actual.sponsor,600)
  assert.equal(actual.cases.find(c=>c.id===pet).funded,0)
  assert.equal((await a()).cases.find(c=>c.id===pet).intake,undefined)
  assert.equal(plan(actual.cases,5000,true,forecast).estimate,11596)
  assert.equal(plan(actual.cases,4000,false,forecast).estimate,9429)
})
