'use strict'
// Run from the workspace root. Every browser gets an independent cookie jar.
const assert = require('node:assert/strict')
const {chromium,firefox,webkit} = require('playwright')
const {start} = require('../shared/server.cjs')

async function exercise(engine, url) {
  const browser = await engine.launch(engine===chromium ? {channel:'chrome'} : {})
  try {
    const errors = []
    const pages = await Promise.all([1360,390,320].map(width=>browser.newPage({viewport:{width,height:840}})))
    const [owner,a,b] = pages
    for (const page of pages) {
      page.setDefaultTimeout(5000)
      page.on('pageerror',e=>errors.push(e.message))
      page.on('request',req=>{if (!req.url().startsWith(url+'/')) errors.push('Unexpected URL '+req.url())})
    }
    const shows = (page,selector,part)=>page.locator(selector).filter({hasText:part}).waitFor()
    const fits = async page=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    async function audit(page,name) {
      await fits(page)
      if (engine!==chromium) return
      if (!await page.evaluate(()=>!!window.axe)) await page.evaluate(require('axe-core').source)
      const findings = await page.evaluate(async ()=>(await axe.run()).violations.map(v=>v.id))
      assert.deepEqual(findings,[],name+' accessibility checks: '+findings.join(', '))
      if (process.argv.includes('--capture')) {
        await page.screenshot({path:'evidence/shared-'+name+'.png',fullPage:true})
      }
    }
    await owner.goto(url)
    await owner.click('#start')
    await shows(owner,'#name','Milo')
    await owner.fill('#add [name=name]','Taro')
    await owner.fill('#add [name=reason]','Bedding & food')
    await owner.fill('#add [name=need]','12')
    await owner.fill('#add [name=billRef]','DEMO:TARO')
    await owner.locator('#add button').last().click()
    await shows(owner,'#name','Taro')
    const share = await owner.inputValue('#link')
    assert.equal(share,owner.url())
    await a.goto(share)
    await shows(a,'#name','Taro')
    await shows(a,'#reason','Bedding & food')
    await shows(a,'#role','Donor')
    assert.equal(await a.isVisible('#tools'),false)
    await audit(a,'taro')
    await a.click('#review')
    await shows(a,'#terms','RM2 from the sponsor')
    await owner.click('#close')
    await shows(owner,'#status','Closed')
    await a.click('#confirm')
    await shows(a,'#error','Review')
    await shows(a,'#status','Closed')
    assert.equal(await a.isVisible('#give'),false)
    assert.equal(await a.isVisible('#history'),false)
    await b.goto(share)
    await shows(b,'#status','Closed')
    await shows(b,'#sponsor','RM6 ')
    await fits(b)

    await Promise.all([a,b].map(async p=>{
      await p.click('#pets a[href$="/luna"]')
      await shows(p,'#name','Luna')
      await p.fill('#amount','10')
      await p.click('#review')
      await shows(p,'#terms','RM6 from the sponsor')
      await fits(p)
    }))
    await audit(b,'review')
    const results = await Promise.all([a,b].map(async p=>{
      const response = p.waitForResponse(r=>r.url().endsWith('/gift'))
      await p.click('#confirm')
      return (await response).status()
    }))
    const winner = results[0]===200 ? a : b
    const other = winner===a ? b : a
    assert.deepEqual(results.sort(),[200,409])
    await shows(winner,'#receipts','RM10 gift + RM6 sponsor')
    await shows(other,'#error','Review')
    assert.equal(await other.isVisible('#history'),false)
    assert.equal(await other.isVisible('#confirm'),false)
    await shows(other,'#sponsor','RM0 ')
    await other.click('#review')
    await shows(other,'#terms','RM0 from the sponsor')
    await other.click('#confirm')
    await shows(other,'#receipts','RM10 gift + RM0 sponsor')
    await owner.click('#pets a[href$="/luna"]')
    await shows(owner,'#breakdown','RM30 already covered + RM20 in gifts + RM6 in matches = RM56')
    await audit(owner,'shelter')
    await winner.reload()
    await shows(winner,'#funded','RM56 of RM80')
    assert.equal(await winner.locator('[data-refund]').count(),1)
    await audit(winner,'receipt')
    for (const p of [winner,other]) {
      await p.click('[data-refund]')
      await shows(p,'#receipts','Refunded')
      await fits(p)
    }
    await owner.click('#refresh')
    await shows(owner,'#funded','RM30 of RM80')
    await shows(owner,'#counts','Refunded · 2')
    await shows(owner,'#sponsor','RM6 ')
    await b.goto(share.replace(/[^/]+$/,'unlisted'))
    await shows(b,'#error','not found')
    assert.equal(await b.isVisible('#campaign'),false)
    if (engine===chromium) {
      // Before delivery, then after settlement with the acknowledgement lost.
      await a.goto(owner.url())
      await shows(a,'#name','Luna')
      for (const delivered of [false,true]) {
        await a.click('#review')
        await a.route('**/gift',async route=>{
          if (delivered) assert.equal((await route.fetch()).status(),200)
          await route.abort()
        },{times:1})
        await a.click('#confirm')
        await shows(a,'#error','Check your receipts')
        await shows(a,'#funded',delivered ? 'RM46 of RM80' : 'RM30 of RM80')
        assert.equal(await a.locator('[data-refund]').count(),delivered ? 1 : 0)
      }
      await a.click('[data-refund]')
      await shows(a,'#sponsor','RM6 ')
      await shows(a,'#funded','RM30 of RM80')
      console.log('PASS undelivered gift and lost acknowledgement')
    }
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),browser.version(),'1360/390/320 px, Taro link + closure, Luna shared match + stale consent, RM56 -> RM30, invalid link')
  } finally {
    await browser.close()
  }
}

;(async()=>{
  const host = await start()
  try {
    for (const engine of process.argv.includes('--all') ? [chromium,firefox,webkit] : [chromium])
      await exercise(engine,host.url)
  } finally { await host.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
