'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {randomUUID} = require('node:crypto')
const {mkdtempSync, rmSync} = require('node:fs')
const {join} = require('node:path')
const {tmpdir} = require('node:os')
const {DatabaseSync} = require('node:sqlite')
const {start} = require('../shared/server.cjs')
const {openRooms} = require('../shared/rooms.cjs')

const dec = '2026-12', jan = '2027-01'
const midnight = Date.parse('2026-12-31T16:00:00Z')
const minute = 60000
const luna = {target:'luna',amount:1000}
const approval = (sponsorId='a',period=dec,capSen=600) =>
  ({sponsorId,period,approvalId:sponsorId+'-'+period,capSen})
const terms = ({revision, quote:{target,amount,match,requestId}}) =>
  ({revision,target,amount,match,requestId})
const funded = state => state.cases.find(c=>c.id==='luna').funded

async function setup(t) {
  const dir = mkdtempSync(join(tmpdir(),'caregap-sponsor-'))
  const file = join(dir,'rooms.sqlite')
  let now = Date.UTC(2026,11,25), host
  const options = {file,now:()=>now,sponsorApprover:'approver'}
  async function restart() {
    const port = host ? Number(new URL(host.url).port) : 0
    if (host) await host.close()
    host = await start({...options,port})
  }
  t.after(async()=>{
    if (host) await host.close()
    rmSync(dir,{recursive:true,force:true})
  })
  await restart()
  function browser(room,client=randomUUID()) {
    return async (action='',data={},status=200)=>{
      const path = '/api/rooms'+(room ? '/'+room : '')+(action ? '/'+action : '')
      const cookie = 'caregap_'+new URL(host.url).port+'='+client
      const headers = {cookie,origin:host.url,connection:'close','content-type':'application/json'}
      const response = await fetch(host.url+path, action || !room
        ? {headers,method:'POST',body:JSON.stringify(data)} : {headers})
      const result = await response.json()
      if (status===null) return {status:response.status,result}
      assert.equal(response.status,status,JSON.stringify(result))
      if (status!==200) assert.deepEqual(Object.keys(result),['error'])
      return result
    }
  }
  function linked(sponsorId='a') {
    const owner = randomUUID()
    const {room} = host.createLinked(owner,sponsorId)
    return {room,owner:browser(room,owner),donor:browser(room)}
  }
  return {file,options,linked,browser,restart,at:time=>{now=time},
    approve:record=>host.approve(record),report:(id='a',period=dec)=>host.report(id,period)}
}

for (const order of [[0,1],[1,0]]) {
  test('linked contention, arrival order '+order.join(' then '),async t=>{
    const {linked,approve,report,browser,restart} = await setup(t)
    approve(approval())
    approve(approval('b'))
    const rooms = [linked(),linked()]
    const donors = order.map(i=>rooms[i].donor)
    const offers = await Promise.all(donors.map(d=>d('review',luna)))
    for (const {quote,revision} of offers) {
      assert.equal(quote.match,600)
      assert.equal(quote.availableSen,600)
      assert.equal(quote.period,dec)
      assert.equal(quote.revision,revision)
    }
    const results = await Promise.all(donors.map((d,i)=>d('gift',terms(offers[i]),null)))
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
    const winner = results.findIndex(r=>r.status===200), loser = 1-winner
    assert.deepEqual(Object.keys(results[loser].result),['error'])
    await restart()
    assert.equal(funded(await donors[winner]()),4600)
    const unchanged = await donors[loser]()
    assert.equal(funded(unchanged),3000)
    assert.equal(unchanged.revision,0)
    assert.deepEqual(unchanged.receipts,[])
    assert.equal(unchanged.sponsor,0)
    const other = linked('b').donor
    const paid = await other('gift',terms(await other('review',luna)))
    assert.equal(paid.receipt.id,'CG-001')
    assert.equal(paid.receipt.match,600)
    await other('refund',{id:'CG-001'})
    assert.equal(report('b').availableSen,600)
    assert.equal(report().usedSen,600)
    const isolated = await browser()(null,{sponsorId:'a',capSen:9999})
    assert.equal(isolated.sponsor,600)
    assert.equal(isolated.period,undefined)
    const fresh = terms(await donors[loser]('review',luna))
    assert.equal(fresh.match,0)
    assert.equal(funded(await donors[loser]('gift',fresh)),4000)
    await donors[loser]('refund',{id:'CG-001'})
    assert.equal(report().version,1)
    assert.equal(report().netSen,600)
  })
}

test('reservation rollback, durable replay and donor-only receipt access',async t=>{
  const {linked,approve,report,options,restart,browser} = await setup(t)
  approve(approval())
  const {room,donor,owner} = linked()
  const client = randomUUID()
  const d = browser(room,client)
  const offer = terms(await d('review',luna))
  const interrupted = openRooms(options.file,options.now,{...options,afterReserve(){
    throw Error('interrupted after reservation')
  }})
  try {
    assert.throws(()=>interrupted.run(room,client,'gift',offer),/interrupted after reservation/)
  } finally { interrupted.close() }
  await restart()
  assert.equal(report().availableSen,600)
  assert.equal(report().version,0)
  assert.equal((await d()).revision,0)
  assert.equal(funded(await d()),3000)
  const results = await Promise.all([d('gift',offer),d('gift',offer)])
  assert.deepEqual(results[0].receipt,results[1].receipt)
  assert.equal(results[0].revision,1)
  await restart()
  await donor('gift',offer,409)
  await d('gift',{...offer,amount:999},409)
  await d('gift',{...offer,match:0},409)
  await donor('refund',{id:'CG-001'},403)
  await d('refund',{id:'CG-001',amount:50},400)
  assert.equal((await owner()).receipts.length,0)
  assert.equal((await d()).receipts.length,1)
  assert.equal(report().grossSen,600)
  assert.equal(report().version,1)
  const db = new DatabaseSync(options.file)
  try {
    assert.deepEqual({...db.prepare('SELECT kind,sen FROM sponsor_journal').get()},{kind:'debit',sen:600})
    db.prepare('UPDATE sponsor_journal SET sen=599').run()
    assert.throws(()=>report(),/ledger mismatch/)
    assert.throws(()=>approve(approval()),/ledger mismatch/)
  } finally { db.close() }
})

test('approval authority, expiry, later campaigns and zero-match consent',async t=>{
  const {linked,approve,report,options,at} = await setup(t)
  const {donor,owner} = linked()
  const noAuthority = openRooms(options.file,options.now)
  try {
    assert.throws(()=>noAuthority.approve(approval()),{status:403})
  } finally { noAuthority.close() }
  for (const cap of [-1,0.5,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>approve(approval('a',dec,cap)),{status:400})
  assert.throws(()=>approve(approval('a',jan)),{status:409})
  await donor('review',{...luna,capSen:600},400)
  const unapproved = terms(await donor('review',luna))
  assert.equal(unapproved.match,0)
  approve(approval())
  await donor('gift',unapproved,409)
  const abandoned = await donor('review',luna)
  at(abandoned.quote.expiresAt)
  await donor('gift',terms(abandoned),409)
  assert.equal(report().usedSen,0)
  const {pet} = await owner('add',{name:'Taro',reason:'Food',billRef:'DEMO:TARO',need:1200,Type:2,urgent:false})
  const offer = terms(await donor('review',{target:pet,amount:1000}))
  assert.equal(offer.match,200)
  await donor('gift',offer)
  assert.equal(approve(approval()).availableSen,400)
  assert.throws(()=>approve(approval('a',dec,800)),{status:409})
  assert.throws(()=>approve({...approval(),approvalId:'new'}),{status:409})
  assert.equal((await linked().donor()).sponsor,400)
  const zero = linked('zero').donor
  approve(approval('zero',dec,0))
  assert.equal(terms(await zero('review',luna)).match,0)
})

test('pool expiry and closure invalidate consent, exact reversal restores shared availability once',async t=>{
  const {linked,approve,report,at} = await setup(t)
  approve(approval())
  const {donor,owner} = linked()
  const pool = {target:'pool',amount:6000}
  const equalTotal = {target:'pool',amount:5500}
  const expiry = Date.UTC(2026,11,30)
  at(expiry-1)
  const stale = await donor('review',equalTotal)
  at(expiry)
  const current = await donor('review',equalTotal)
  assert.equal(current.quote.match,stale.quote.match)
  assert.notDeepEqual(current.quote.allocations,stale.quote.allocations)
  await donor('gift',terms(stale),409)
  await owner('close',{target:'luna'})
  await donor('gift',terms(current),409)
  assert.equal(report().version,0)
  const clean = linked()
  const offer = await clean.donor('review',pool)
  assert.deepEqual(offer.quote.allocations,[
    {id:'luna',amount:5000},{id:'milo',amount:800},{id:'bean',amount:800}
  ])
  assert.deepEqual(offer.quote.sponsorShares,[454,73,73])
  const {receipt} = await clean.donor('gift',terms(offer))
  await clean.owner('close',{target:'luna'})
  const replies = await Promise.all([1,2].map(()=>clean.donor('refund',{id:receipt.id})))
  for (const state of replies) {
    assert.equal(state.revision,3)
    assert.equal(state.sponsor,600)
    assert.equal(state.cases.find(c=>c.id==='luna').closed,true)
    assert.deepEqual(state.cases.map(c=>c.funded),[2800,3000,1000])
  }
  assert.equal(report().version,2)
  assert.equal(report().reversedSen,600)
  const another = linked().donor
  await another('gift',terms(await another('review',luna)))
  assert.equal(report().grossSen,1200)
  assert.equal(report().netSen,600)
})

test('Malaysia midnight expires consent and unused capacity, including a period with no approval',async t=>{
  const {linked,approve,report,at} = await setup(t)
  at(midnight-2*minute)
  approve(approval())
  const {donor} = linked()
  const gift = terms(await donor('review',{target:'milo',amount:1000}))
  assert.equal((await donor('gift',gift)).sponsor,400)
  const before = await donor('review',luna)
  assert.equal(before.quote.expiresAt,midnight)
  at(midnight)
  assert.equal((await donor()).period,jan)
  assert.equal((await donor()).sponsor,0)
  assert.equal(report().availableSen,0)
  assert.throws(()=>approve(approval('b')), {status:409})
  approve(approval('a',jan))
  assert.equal((await donor()).sponsor,600)
  await donor('gift',terms(before),409)
  assert.equal(report('a',jan).usedSen,0)
})

test('late refund and retry preserve the current period, original receipt and journal',async t=>{
  const {linked,approve,report,at,restart,file} = await setup(t)
  at(midnight-minute)
  approve(approval())
  const {donor} = linked()
  const first = terms(await donor('review',luna))
  const december = await donor('gift',first)
  at(midnight)
  assert.deepEqual((await donor('gift',first)).receipt,december.receipt)
  approve(approval('a',jan))
  const next = terms(await donor('review',{target:'milo',amount:1000}))
  const january = await donor('gift',next)
  assert.equal(january.sponsor,400)
  await restart()
  const before = report('a',jan)
  for (let i=0;i<2;i++) {
    const state = await donor('refund',{id:'CG-001'})
    assert.equal(state.revision,3)
    assert.equal(funded(state),3000)
    assert.equal(state.sponsor,400)
  }
  await restart()
  const retry = await donor('gift',first)
  assert.equal(retry.receipt.refunded,true)
  assert.equal(retry.receipt.period,dec)
  assert.equal(retry.revision,3)
  assert.deepEqual(report('a',jan),before)
  assert.equal(report().netSen,0)
  assert.equal(report().availableSen,0)
  assert.equal(report().version,2)
  const db = new DatabaseSync(file)
  try {
    const entries = db.prepare('SELECT period,kind,sen,eventAt FROM sponsor_journal ORDER BY rowid').all()
    assert.deepEqual(entries.map(e=>[e.period,e.kind,e.sen]),[
      [dec,'debit',600],[jan,'debit',200],[dec,'reversal',600]
    ])
    assert.equal(entries[2].eventAt,new Date(midnight).toISOString())
  } finally {db.close()}
  assert.equal((await donor('refund',{id:'CG-002'})).sponsor,600)
})
