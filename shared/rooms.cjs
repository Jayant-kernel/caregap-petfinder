'use strict'
const randomUUID = () => crypto.randomUUID()
require('../demo/funds.js')
const {Funds} = globalThis
const intake = require('./intake.js')

const sponsorCap = 600
const day = 86400000
const changed = 'The funding details changed. Review a new quote before confirming.'
const idPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

class InputError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
function requireThat(ok, status, message) {
  if (!ok) throw new InputError(status, message)
}
function checkAmount(n) {
  requireThat(Number.isSafeInteger(n) && n > 0 && n <= 99999999, 400,
    'Use a positive amount up to RM999999.99 in whole sen.')
}
function label(value, max) {
  requireThat(typeof value === 'string' && value.trim() && value.length <= max &&
    !/[\x00-\x1f\x7f]/.test(value), 400, 'Enter a short name and care item.')
  return value.trim()
}
function billRef(raw) {
  const ref=typeof raw==='string'?raw.trim().normalize('NFKC').toUpperCase():''
  requireThat(/^[A-Z0-9][A-Z0-9:./_-]{1,59}$/.test(ref),400,'Enter a fictional issuer and bill reference (2–60 characters).')
  return ref
}
function checkBill(state,ref,except) {
  requireThat(!state.cases.some(c=>c.id!==except&&c.billRef===ref),409,'This bill reference is already in the room.')
}
function quoteSignature(quote) {
  return JSON.stringify([quote.target,quote.amount,quote.match,quote.allocations,quote.purposes,quote.sponsorShares])
}
function initialRoom(client, now) {
  const profile={Age:5,Gender:1,MaturitySize:2,FurLength:1,Vaccinated:1,Dewormed:1,Sterilized:2,Health:1}
  const cases = [
    {id:'milo', name:'Milo', reason:'Kitten food', Type:2, need:4000, funded:2800, urgent:false, ageDays:1, intake:profile},
    {id:'luna', name:'Luna', reason:'Follow-up visit', Type:1, need:8000, funded:3000, urgent:true, ageDays:0,
      intake:{...profile,Age:24,Gender:2,MaturitySize:3,Health:2}},
    {id:'bean', name:'Bean', reason:'Food and bedding', Type:2, need:3000, funded:1000, urgent:false, ageDays:3,
      intake:{...profile,Age:14,Gender:2,FurLength:2}}
  ].map(c=>({...c, intake:intake.validate(c.intake,c.Type),billRef:'DEMO:'+c.id.toUpperCase(),
    opening:c.funded, closed:false, verified:now-c.ageDays*day}))
  return {owner:client, revision:0, state:Funds.create(cases,sponsorCap), gifts:[]}
}

function issueReview(room, client, quote, now, budget) {
  // Keep a short, bounded record of the exact terms shown to each donor.
  const minute = 60000
  const recent = (room.reviews || []).filter(r=>now < (r.expiresAt ?? r.at+10*minute))
  const count = recent.filter(r=>r.client===client && now-r.at < minute).length
  requireThat(count<30 && recent.length<500,429,'Review limit reached. Try again in one minute.')
  const requestId = randomUUID()
  const expiresAt = Math.min(now+10*minute,budget?.end ?? Infinity)
  recent.push({requestId, client, at:now, expiresAt, revision:room.revision, ...budget?.binding,
    target:quote.target, amount:quote.amount, match:quote.match,signature:quoteSignature(quote)})
  room.reviews = recent
  return {quote:{...quote, requestId, expiresAt, ...(budget && {
    revision:room.revision, period:budget.binding.period, availableSen:budget.available
  })}}
}

// Resolve completed requests before consulting the current period or quote expiry.
function completedGift(room, client, data) {
  const {requestId, revision, target, amount, match} = data
  requireThat(typeof requestId==='string' && idPattern.test(requestId),400,'Missing gift reference.')
  if (room.sponsorId) {
    const fields = ['requestId','revision','target','amount','match']
    requireThat(Object.keys(data).every(key=>fields.includes(key)),409,changed)
  }
  const old = room.gifts.find(g=>g.requestId===requestId)
  if (!old) return null
  const receipt = room.state.receipts.find(r=>r.id===old.id)
  requireThat(old.client===client && old.revision===revision && receipt.target===target &&
    receipt.amount===amount && receipt.match===match,409,changed)
  return {receipt}
}

function apply(room, client, action, data, now, budget) {
  const {state, gifts, owner} = room
  const {target, amount, revision, match, requestId} = data
  if (action === 'read') return {}
  if (budget && action==='review')
    requireThat(Object.keys(data).every(key=>key==='target' || key==='amount'),400,'Review the target and amount only.')
  if (['add','verify','close','intake'].includes(action)) {
    requireThat(owner === client,403,'Only the shelter browser can manage requests.')
  }
  if (action === 'add') {
    requireThat(state.cases.length < 50,409,'This demo room has reached 50 requests.')
    const {need, Type, urgent} = data
    checkAmount(need)
    requireThat([1,2].includes(Type) && typeof urgent === 'boolean',400,'Choose a valid pet and priority.')
    const name = label(data.name,40)
    const reason = label(data.reason,100)
    const ref = billRef(data.billRef)
    checkBill(state,ref)
    const normalize = value=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')
    const duplicate = state.cases.some(c=>!c.closed && c.Type===Type &&
      normalize(c.name)===normalize(name) && normalize(c.reason)===normalize(reason))
    requireThat(!duplicate,409,'This open request already exists. Check the campaign list.')
    const id = randomUUID()
    state.cases.push({id, name, reason,billRef:ref,
      need, Type, urgent, opening:0, funded:0, ageDays:0, verified:now, closed:false})
    room.revision++
    return {pet:id}
  }
  if (action === 'refund') {
    requireThat(Object.keys(data).length===1 && Object.hasOwn(data,'id'),400,'Choose a full refund by receipt ID.')
    const gift = gifts.find(g=>g.id===data.id && g.client===client)
    requireThat(gift,403,'Choose a gift from this browser.')
    const receipt = state.receipts.find(r=>r.id===gift.id)
    if (receipt.refunded) return {receipt}
    // The engine's credit is temporary. A late reversal belongs to the original period.
    if (budget) state.sponsor = 0
    const reversed = Funds.refund(state,gift.id)
    if (budget && receipt.match) budget.reverse(receipt)
    room.revision++
    return {receipt:reversed}
  }
  if (action === 'gift') {
    const review = room.reviews?.find(r=>r.requestId===requestId)
    requireThat(review && review.client===client && review.target===target &&
      review.amount===amount && review.match===match && review.revision===revision &&
      revision===room.revision && now>=review.at && now<(review.expiresAt ?? review.at+600000) &&
      (!budget || Object.entries(budget.binding).every(([key,value])=>review[key]===value)),409,changed)
  }
  const pet = state.cases.find(c=>c.id===target)
  if (action==='close' || action==='verify' || action==='intake') {
    requireThat(pet,404,'This request does not exist.')
    requireThat(!pet.closed,409,'This request is closed.')
    if (action==='close') pet.closed = true
    else if (action==='intake') {
      try {pet.intake=intake.validate(data.intake,pet.Type)}
      catch(error){throw new InputError(400,error.message)}
    }
    else {
      const ref=pet.billRef||billRef(data.billRef)
      if(data.billRef!==undefined) requireThat(billRef(data.billRef)===ref,409,'The original bill reference cannot be changed.')
      checkBill(state,ref,pet.id)
      pet.billRef=ref
      pet.verified = now
      pet.ageDays = 0
    }
    room.revision++
    return {}
  }
  requireThat(action==='review' || action==='gift',404,'Unknown action.')
  requireThat(target==='pool'||pet,404,'This request does not exist.')
  checkAmount(amount)
  const limit=target==='pool'?state.cases.reduce((sum,c)=>sum+Funds.gap(c),0):Funds.gap(pet)
  requireThat(limit>0,409,'No verified, open need remains for this request.')
  requireThat(amount<=limit,409,'The gift exceeds the remaining need. Enter a smaller amount.')
  requireThat(gifts.length<1000,409,'This room has reached its simulated gift limit.')
  // A pool is an explicit destination. Recompute its exact allocations, including
  // expiry-driven changes that may not affect the revision or total matched.
  const quote = Funds.quote(state,target,amount)
  if (action==='review') return issueReview(room,client,quote,now,budget)
  const approved=room.reviews.find(r=>r.requestId===requestId)
  requireThat(match===quote.match && approved.signature===quoteSignature(quote),409,changed)
  if (budget && match) budget.reserve(match)
  let receipt = Funds.commit(state,quote)
  const gift = {id:receipt.id,client,revision,requestId}
  if (budget) {
    receipt = {...receipt, ...budget.binding, requestId}
    state.receipts[state.receipts.length-1] = receipt
    gift.signature = approved.signature
    gift.binding = budget.binding
    if (match) budget.debit(receipt)
  }
  gifts.push(gift)
  room.revision++
  return {receipt}
}

// Independently rebuild coverage from original support and unrefunded receipts.
// Reject the entire transaction if the stored balances no longer agree.
function reconcile(state, linkedGifts) {
  const gifts = linkedGifts && new Map(linkedGifts.map(g=>[g.id,g]))
  if (gifts && (gifts.size!==state.receipts.length || gifts.size!==linkedGifts.length ||
      new Set(linkedGifts.map(g=>g.requestId)).size!==gifts.size)) throw Error('Gift mapping mismatch')
  const support = new Map(state.cases.map(c=>[c.id,
    {opening:c.opening, donor:0, match:0, active:0, reversed:0}]))
  let used = 0
  for (const r of state.receipts) {
    if (!Number.isSafeInteger(r.amount) || r.amount<=0 || !Number.isSafeInteger(r.match) ||
        r.match<0 || r.match>r.amount || !Number.isSafeInteger(r.amount+r.match) ||
        typeof r.refunded!=='boolean' || r.sponsorShares.length!==r.allocations.length ||
        r.purposes.length!==r.allocations.length) throw Error('Receipt totals mismatch')
    if (gifts) {
      const gift = gifts.get(r.id)
      if (!gift || gift.requestId!==r.requestId || gift.signature!==quoteSignature(r) ||
          (gift.binding && Object.entries(gift.binding).some(([key,value])=>r[key]!==value)))
        throw Error('Gift mapping mismatch')
      gifts.delete(r.id)
    }
    let total=0,matched=0
    const seen=new Set()
    for(const [i,a] of r.allocations.entries()) {
      const line=support.get(a.id),share=r.sponsorShares[i]
      if(!line||seen.has(a.id)||!Number.isSafeInteger(a.amount)||a.amount<=0||
         !Number.isSafeInteger(share)||share<0||share>a.amount) throw Error('Receipt allocation mismatch')
      seen.add(a.id);total+=a.amount;matched+=share
      if(r.refunded)line.reversed++
      else {
        line.active++;line.donor+=a.amount-share;line.match+=share
      }
    }
    if(total!==r.amount+r.match || matched!==r.match)throw Error('Receipt totals mismatch')
    if(!r.refunded)used+=matched
  }
  for (const c of state.cases) {
    const {opening,donor,match} = support.get(c.id)
    if (![opening,c.funded,c.need].every(n=>Number.isSafeInteger(n) && n>=0) ||
        opening+donor+match!==c.funded || c.funded>c.need)
      throw new Error('Campaign balance mismatch')
  }
  if (!linkedGifts && (used+state.sponsor!==sponsorCap || state.sponsor<0))
    throw new Error('Sponsor balance mismatch')
  return support
}

function openRooms(file, clock=Date.now, options={}) {
  const {DatabaseSync} = require('node:sqlite')
  const db = new DatabaseSync(file)
  db.exec('PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, body TEXT NOT NULL)')
  const select = db.prepare('SELECT body FROM rooms WHERE id=?')
  const insert = db.prepare('INSERT INTO rooms(id,body) VALUES (?,?)')
  const update = db.prepare('UPDATE rooms SET body=? WHERE id=?')
  const ledger = require('./sponsor.cjs').openLedger(db,options,requireThat,reconcile)
  const store = {select,insert,update,ledger}
  function transaction(readOnly, operation) {
    db.exec(readOnly ? 'BEGIN' : 'BEGIN IMMEDIATE')
    try {
      const result = operation(clock())
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return {
    run:(id,client,action,data)=>transaction(action==='read',now=>runRoom(store,now,id,client,action,data)),
    // Trusted local capabilities. HTTP callers never supply a binding or approval.
    createLinked:(client,sponsorId)=>transaction(false,now=>{
      requireThat(typeof sponsorId==='string' && sponsorId,400,'Invalid sponsor.')
      return runRoom(store,now,null,client,'start',{},sponsorId)
    }),
    approve:approval=>transaction(false,now=>ledger.approve(now,approval)),
    report:(sponsorId,period)=>transaction(true,now=>ledger.report(now,sponsorId,period)),
    close:()=>db.close()
  }
}

function runRoom({select,insert,update,ledger}, now, id, client, action, data, sponsorId) {
      const creating = action==='start'
      if (creating && !id) id = randomUUID()
      const row = select.get(id)
      requireThat(!creating || !row,409,'This room already exists.')
      requireThat(creating || row,404,'This room does not exist. Check the link.')
      const room = creating ? initialRoom(client,now) : JSON.parse(row.body)
      const {state, gifts} = room
      if (sponsorId) {
        room.sponsorId = sponsorId
        state.sponsor = 0
        insert.run(id,JSON.stringify(room))
        ledger.bind(id,sponsorId)
      }
      const replay = action==='gift' && completedGift(room,client,data)
      const budget = ledger?.budget(id,room,now)
      if (room.sponsorId && !budget) throw Error('Missing sponsor ledger')
      if (budget) {
        if (state.sponsor!==0) throw Error('Unexpected local sponsor balance')
        if (action==='refund') reconcile(state,gifts)
        state.sponsor = budget.available
      }
      for (const c of state.cases) c.ageDays = Math.max(0,Math.floor((now-c.verified)/day))
      const before = room.revision
      const extra = creating ? {pet:'milo'} : replay || apply(room,client,action,data,now,budget)
      if (budget) state.sponsor = 0
      const support = reconcile(state,budget && gifts)
      if (creating || room.revision!==before || action==='review') {
        const body=JSON.stringify(room)
        // Leave storage headroom for safe reversals and status changes. A rejected
        // growth operation is rolled back by both the SQLite and Worker adapters.
        const limit=['refund','close','verify'].includes(action)?900000:800000
        requireThat(new TextEncoder().encode(body).length<=limit,409,'This room has reached its simulated storage limit.')
        if(creating && !sponsorId)insert.run(id,body)
        else update.run(body,id)
      }
      const mine = new Set(gifts.filter(g=>g.client===client).map(g=>g.id))
      const summary = budget && ledger.report(now,room.sponsorId,budget.binding.period)
      const result = {room:id, revision:room.revision, owner:room.owner===client,
        cases:state.cases.map(({opening,verified,billRef,intake,...c})=>
          room.owner===client ? {...c,billRef,intake,support:support.get(c.id)} : c),
        sponsor:summary ? summary.availableSen : state.sponsor,
        ...(summary && {period:summary.period}),
        receipts:state.receipts.filter(r=>mine.has(r.id)), ...extra}
      return result
}
module.exports = {openRooms, runRoom, InputError, idPattern}
