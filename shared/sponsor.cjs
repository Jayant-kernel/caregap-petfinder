'use strict'

// Malaysia uses UTC+08:00 year-round for the modern calendar used by the demo.
const offset = 8 * 3600000
function month(now) {
  const local = new Date(now + offset)
  const period = local.toISOString().slice(0, 7)
  const end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - offset
  return {period, end}
}

function validId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value)
}

function check(condition) {
  if (!condition) throw Error('Sponsor ledger mismatch')
}

function add(a, b) {
  const sum = a + b
  check(Number.isSafeInteger(sum) && sum >= 0)
  return sum
}

function openLedger(db, {sponsorApprover, afterReserve}, requireThat, reconcile) {
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS sponsor_room(
      roomId TEXT PRIMARY KEY REFERENCES rooms(id), sponsorId TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sponsor_rooms ON sponsor_room(sponsorId);
    CREATE TABLE IF NOT EXISTS sponsor_period(
      sponsorId TEXT NOT NULL, period TEXT NOT NULL,
      approvalId TEXT NOT NULL, approvedAt TEXT NOT NULL, approvedBy TEXT NOT NULL,
      capSen INTEGER NOT NULL CHECK(capSen BETWEEN 0 AND 9007199254740991),
      usedSen INTEGER NOT NULL DEFAULT 0 CHECK(usedSen BETWEEN 0 AND capSen),
      version INTEGER NOT NULL DEFAULT 0 CHECK(version BETWEEN 0 AND 9007199254740991),
      PRIMARY KEY(sponsorId,period), UNIQUE(sponsorId,approvalId)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sponsor_journal(
      roomId TEXT NOT NULL REFERENCES sponsor_room(roomId), receiptId TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('debit','reversal')),
      sponsorId TEXT NOT NULL, period TEXT NOT NULL, approvalId TEXT NOT NULL,
      sen INTEGER NOT NULL CHECK(sen BETWEEN 1 AND 9007199254740991), eventAt TEXT NOT NULL,
      PRIMARY KEY(roomId,receiptId,kind),
      FOREIGN KEY(sponsorId,period) REFERENCES sponsor_period(sponsorId,period)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sponsor_entries ON sponsor_journal(sponsorId,period);
  `)
  const assign = db.prepare('INSERT INTO sponsor_room VALUES (?,?)')
  const assignment = db.prepare('SELECT sponsorId FROM sponsor_room WHERE roomId=?')
  const get = db.prepare('SELECT * FROM sponsor_period WHERE sponsorId=? AND period=?')
  const insert = db.prepare(`INSERT INTO sponsor_period
    (sponsorId,period,approvalId,approvedAt,approvedBy,capSen) VALUES (?,?,?,?,?,?)`)
  const reserve = db.prepare(`UPDATE sponsor_period SET usedSen=usedSen+?, version=version+1
    WHERE sponsorId=? AND period=? AND approvalId=? AND version=? AND ?>0 AND usedSen<=capSen-?`)
  const release = db.prepare(`UPDATE sponsor_period SET usedSen=usedSen-?, version=version+1
    WHERE sponsorId=? AND period=? AND approvalId=? AND usedSen>=?`)
  const append = db.prepare('INSERT INTO sponsor_journal VALUES (?,?,?,?,?,?,?,?)')
  const rooms = db.prepare(`SELECT roomId,body FROM sponsor_room JOIN rooms ON id=roomId
    WHERE sponsorId=?`)
  const entries = db.prepare('SELECT * FROM sponsor_journal WHERE sponsorId=?')
  const periods = db.prepare('SELECT * FROM sponsor_period WHERE sponsorId=?')

  function approve(now, {sponsorId, period, approvalId, capSen}) {
    requireThat(validId(sponsorApprover),403,'Only the simulated sponsor approver can approve a limit.')
    requireThat(validId(sponsorId) && validId(approvalId) && typeof period==='string' &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(period) && Number.isSafeInteger(capSen) && capSen >= 0,
      400,'Invalid sponsor approval.')
    const previous = get.get(sponsorId,period)
    if (previous) {
      requireThat(previous.approvalId === approvalId && previous.approvedBy === sponsorApprover &&
        previous.capSen === capSen,409,'This sponsor period already has an approval.')
    } else {
      requireThat(period === month(now).period,409,'Approve the current month only.')
      requireThat(!periods.all(sponsorId).some(p=>p.approvalId===approvalId),409,'Approval already used.')
      insert.run(sponsorId,period,approvalId,new Date(now).toISOString(),sponsorApprover,capSen)
    }
    return report(now,sponsorId,period)
  }

  function bind(roomId, sponsorId) {
    requireThat(validId(sponsorId),400,'Invalid sponsor.')
    assign.run(roomId,sponsorId)
  }

  function budget(roomId, room, now) {
    const sponsorId = assignment.get(roomId)?.sponsorId
    check(sponsorId === room.sponsorId)
    if (!sponsorId) return null
    const {period, end} = month(now)
    const row = get.get(sponsorId,period)
    const binding = {sponsorId, period, approvalId:row?.approvalId ?? null, version:row?.version ?? null}
    const available = row ? row.capSen - row.usedSen : 0
    function journal(receipt, kind) {
      append.run(roomId,receipt.id,kind,sponsorId,receipt.period,receipt.approvalId,
        receipt.match,new Date(now).toISOString())
    }
    return {
      binding, end, available,
      reserve(match) {
        const result = reserve.run(match,sponsorId,period,binding.approvalId,binding.version,match,match)
        requireThat(result.changes===1,409,'The funding details changed. Review a new quote before confirming.')
        afterReserve?.()
      },
      debit(receipt) { journal(receipt,'debit') },
      reverse(receipt) {
        const {match, period, approvalId} = receipt
        check(release.run(match,sponsorId,period,approvalId,match).changes===1)
        journal(receipt,'reversal')
      }
    }
  }

  // Rebuild both sides independently from the persisted room bodies and journal.
  // Only this sponsor's rooms participate, including closed months.
  function report(now, sponsorId, period) {
    const totals = new Map(periods.all(sponsorId).map(row=>[row.period,{
      ...row, grossSen:0, reversedSen:0, netSen:0, activeSen:0, events:0
    }]))
    const expected = new Map()
    for (const {roomId,body} of rooms.all(sponsorId)) {
      const room = JSON.parse(body)
      check(room.sponsorId===sponsorId && room.state.sponsor===0)
      reconcile(room.state,room.gifts)
      for (const receipt of room.state.receipts) {
        check(receipt.sponsorId===sponsorId)
        if (!receipt.match) continue
        const row = totals.get(receipt.period)
        check(row && row.approvalId===receipt.approvalId)
        const key = roomId+'/'+receipt.id+'/'
        expected.set(key+'debit',receipt)
        if (receipt.refunded) expected.set(key+'reversal',receipt)
        else row.activeSen = add(row.activeSen,receipt.match)
      }
    }
    for (const entry of entries.all(sponsorId)) {
      const key = entry.roomId+'/'+entry.receiptId+'/'+entry.kind
      const receipt = expected.get(key)
      check(receipt && receipt.match===entry.sen && receipt.period===entry.period &&
        receipt.approvalId===entry.approvalId)
      expected.delete(key)
      const row = totals.get(entry.period)
      const field = entry.kind==='debit' ? 'grossSen' : 'reversedSen'
      row[field] = add(row[field],entry.sen)
      row.events++
    }
    check(expected.size===0)
    for (const row of totals.values()) {
      row.netSen = row.grossSen - row.reversedSen
      check(row.netSen===row.usedSen && row.activeSen===row.usedSen &&
        row.usedSen>=0 && row.usedSen<=row.capSen && row.events===row.version)
    }
    const row = totals.get(period)
    const availableSen = row && month(now).period===period ? row.capSen-row.usedSen : 0
    if (!row) return {sponsorId,period,availableSen, grossSen:0,reversedSen:0,netSen:0}
    const {activeSen, events, ...summary} = row
    return {...summary,availableSen}
  }
  return {bind, budget, approve, report}
}

module.exports = {openLedger}
