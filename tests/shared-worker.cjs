'use strict'
const sharedRequire = require('node:module').createRequire(require.resolve('../shared/package.json'))
const assert = require('node:assert/strict')
const {Miniflare} = sharedRequire('miniflare')
const {build} = require('../shared/worker/build.cjs')
const {mkdtempSync,rmSync} = require('node:fs')
const {tmpdir} = require('node:os')
const {join} = require('node:path')

function roomBytes(dir) {
  const {DatabaseSync} = require('node:sqlite')
  const files = require('node:fs').readdirSync(dir, {recursive:true})
  const databases = files.filter(name => name.endsWith('.sqlite'))
  const sizes = []
  for (const name of databases) {
    const db = new DatabaseSync(join(dir, name), {readOnly:true})
    try {
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='room'").get()) {
        sizes.push(...db.prepare('SELECT length(CAST(body AS BLOB)) AS bytes FROM room').all())
      }
    } finally { db.close() }
  }
  assert.equal(sizes.length, 1)
  return sizes[0].bytes
}

async function browserCheck(host,origin,dir) {
  const usage = {requests:0, api:0, responseBytes:0}
  const {chromium,devices} = require('playwright')
  const decode = sharedRequire('jsqr')
  const browser = await chromium.launch({channel:'chrome',timeout:12000})
  try {
    const owner = await browser.newPage()
    const phone = await browser.newPage(devices['Pixel 7'])
    const second = await browser.newPage()
    for (const page of [owner,phone,second]) {
      page.setDefaultTimeout(host ? 6000 : 20000)
      if (!host) continue
      await page.route('**/*',async route=>{
        const req = route.request()
        if (!req.url().startsWith(origin+'/')) return route.abort()
        const response = await host.dispatchFetch(req.url(),{
          method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer() || undefined
        })
        const body = Buffer.from(await response.arrayBuffer())
        usage.requests++
        usage.responseBytes += body.length
        if (new URL(req.url()).pathname.startsWith('/api/')) usage.api++
        await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body})
      })
    }
    await owner.goto(origin)
    await owner.click('#start')
    await owner.click('#pets a[href$="/luna"]')
    await owner.locator('#qr').waitFor()
    const image = await owner.locator('#qr').evaluate(async img=>{
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = img.naturalWidth
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img,0,0)
      return {size:canvas.width,pixels:Array.from(ctx.getImageData(0,0,canvas.width,canvas.height).data)}
    })
    const decoded = decode(Uint8ClampedArray.from(image.pixels),image.size,image.size)
    assert.equal(decoded?.data,await owner.inputValue('#link'))
    assert.equal(new URL(decoded.data).origin,origin)
    await phone.goto(decoded.data)
    await phone.locator('#name').filter({hasText:'Luna'}).waitFor()
    assert.equal(await phone.isVisible('#tools'),false)
    await phone.click('#review')
    await phone.locator('#confirm').waitFor()
    if (host) console.log('Local usage through unconfirmed review', {...usage, roomBytes:roomBytes(dir)})
    await phone.click('#confirm')
    await phone.locator('#funded').filter({hasText:'RM46 of RM80'}).waitFor()
    await owner.click('#refresh')
    await owner.locator('#sponsor').filter({hasText:'RM0 '}).waitFor()
    await phone.click('[data-refund]')
    await phone.locator('#sponsor').filter({hasText:'RM6 '}).waitFor()
    console.log('PASS hosted QR decoded, mobile browser gift, owner refresh, refund')
    if (host) console.log('Local usage including confirmation and refund', {...usage, roomBytes:roomBytes(dir)})
    await owner.click('#refresh')
    await owner.locator('#funded').filter({hasText:'RM30 of RM80'}).waitFor()
    // Keep the single-donor measurements above comparable to the release report.
    await second.goto(decoded.data)
    for (const donor of [phone,second]) {
      await donor.click('#review')
      await donor.locator('#terms').filter({hasText:'RM6 from the sponsor'}).waitFor()
    }
    await phone.click('#confirm')
    await phone.locator('#sponsor').filter({hasText:'RM0 '}).waitFor()
    await second.click('#confirm')
    await second.locator('#error').filter({hasText:'Review a new quote'}).waitFor()
    assert.equal(await second.isVisible('#history'),false)
    await owner.click('#refresh')
    await owner.locator('#funded').filter({hasText:'RM46 of RM80'}).waitFor()
    await phone.click('[data-refund]')
    await phone.locator('#sponsor').filter({hasText:'RM6 '}).waitFor()
    await owner.click('#refresh')
    await owner.locator('#funded').filter({hasText:'RM30 of RM80'}).waitFor()
    await owner.locator('#sponsor').filter({hasText:'RM6 '}).waitFor()
    console.log('PASS two donor sessions, stale confirmation refused, balances restored')
    await owner.locator('#plan-reserve').filter({hasText:'RM71.88'}).waitFor()
    await owner.fill('#plan-cost','80')
    await owner.locator('#plan-reserve').filter({hasText:'RM143.76'}).waitFor()
    await owner.fill('#plan-cost','40')
    await owner.locator('#plan-reserve').filter({hasText:'RM71.88'}).waitFor()
    assert.equal(await second.isVisible('#planning'),false)
    console.log('PASS shelter forecast recalculates and stays private')
  } finally { await browser.close() }
}

async function check() {
  const script = await build()
  const dir = mkdtempSync(join(tmpdir(),'caregap-worker-'))
  const origin = 'https://caregap.example'
  const open = (source=script)=>new Miniflare({
    modules:true, script:source, compatibilityDate:'2026-08-06',
    durableObjects:{ROOMS:{className:'Campaign',useSQLite:true}}, durableObjectsPersist:dir
  })
  let host = open()
  try {
    const browser = ()=>{
      let cookie = ''
      return async (path,body,expected=200)=>{
        const headers = {cookie,origin,'content-type':'application/json','x-caregap-pet':'luna'}
        const response = await host.dispatchFetch(origin+path,body?
          {method:'POST',headers,body:JSON.stringify(body)}:{headers})
        const newCookie = response.headers.get('set-cookie')
        if (newCookie) {
          assert.match(newCookie,/Secure/)
          cookie = newCookie.split(';')[0]
        }
        const data = await response.json()
        if (expected!==null) assert.equal(response.status,expected,JSON.stringify(data))
        return {status:response.status,...data}
      }
    }
    await browserCheck(host,origin,dir)
    const shelter = browser(), first = browser(), second = browser()
    const root = '/api/rooms'
    const wrongOrigin = await host.dispatchFetch(origin+root,{method:'POST',
      headers:{origin:'https://other.example','content-type':'application/json'},body:'{}'})
    assert.equal(wrongOrigin.status,403)
    await shelter(root,{name:'x'.repeat(4096)},413)
    const created = await shelter(root,{})
    const path = root+'/'+created.room
    const view = await shelter(path)
    assert.ok(view.owner && view.qr)
    assert.equal(view.shareOrigin,origin)
    assert.equal((await first(path)).owner,false)
    await first(path+'/close',{target:'luna'},403)
    const donors = [first,second]
    const review = async client=>{
      const {quote,revision} = await client(path+'/review',{target:'luna',amount:1000})
      return {...quote,revision}
    }
    const offers = await Promise.all(donors.map(review))
    const results = await Promise.all(donors.map((client,i)=>client(path+'/gift',offers[i],null)))
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
    const winner = results.findIndex(r=>r.status===200)
    const other = donors[1-winner]
    const next = await review(other)
    assert.equal(next.match,0)
    await other(path+'/gift',next)
    await host.dispose()
    host = open()
    const after = await shelter(path)
    assert.equal(after.sponsor,0)
    assert.equal(after.cases.find(c=>c.id==='luna').funded,5600)
    assert.equal((await donors[winner](path+'/gift',offers[winner])).receipts.length,1)
    await other(path+'/refund',{id:results[winner].receipt.id},403)
    for(const client of donors) {
      const {receipts} = await client(path)
      await client(path+'/refund',{id:receipts[0].id})
    }
    assert.equal((await shelter(path)).sponsor,600)
    const pooled=await first(path+'/review',{target:'pool',amount:6000})
    assert.deepEqual(pooled.quote.sponsorShares,[454,73,73])
    const receipt=await first(path+'/gift',{...pooled.quote,revision:pooled.revision})
    assert.equal(receipt.sponsor,0)
    await first(path+'/refund',{id:receipt.receipt.id})
    assert.equal((await shelter(path)).sponsor,600)
    const newCase=await shelter(path+'/add',{name:'Suri',reason:'Recovery food',need:2875,Type:2,urgent:false,billRef:'DEMO:SURI'})
    const intake={Age:17,Gender:1,MaturitySize:2,FurLength:3,Vaccinated:3,Dewormed:1,Sterilized:1,Health:2}
    await first(path+'/intake',{target:newCase.pet,intake},403)
    const planned=await shelter(path+'/intake',{target:newCase.pet,intake})
    assert.equal(planned.cases.find(c=>c.id===newCase.pet).intake.Age,17)
    assert.equal((await first(path)).cases.find(c=>c.id===newCase.pet).intake,undefined)
    const lab=await host.dispatchFetch(origin+'/funding/index.html')
    assert.equal(lab.status,200)
    assert.match(await lab.text(),/funding\/script-3\.js/)
    // Run the actual alarm on a short-lived test room, without changing the production TTL.
    await host.dispose()
    const shortLived = script.replace(/var maxAge = 7 \* day;/,'var maxAge = 200;')
    assert.notEqual(shortLived,script)
    host = open(shortLived)
    const expiring = await shelter(root,{})
    await new Promise(resolve=>setTimeout(resolve,800))
    await shelter(root+'/'+expiring.room,undefined,404)
    console.log('PASS HTTPS, origin and size limits, owner QR, permissions, competing gifts, persistence, retry, refunds, alarm cleanup')
  } finally {
    await host.dispose()
    rmSync(dir,{recursive:true,force:true})
  }
}
async function main() {
  if (!process.argv[2]) return check()
  const origin = process.argv[2]
  assert.match(origin,/^https:\/\/caregap-shared\.[a-z0-9-]+\.workers\.dev$/)
  await browserCheck(null,origin)
  console.log('Verified public deployment at',origin)
}
main().catch(e=>{console.error(e);process.exitCode=1})
