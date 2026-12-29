// Exercise the Pages subpath locally. Use --live only after publishing.
'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const fs=require('node:fs')
const path=require('node:path')
const http=require('node:http')
const {once}=require('node:events')
const folder=path.join(__dirname,'..','docs')
const assets=['index.html','style.css','model.js','predict.js','app.js','funds.js','art.js']
const prefix='/caregap-petfinder/'
const live=process.argv.includes('--live')
const expected=require('../experiments/build/synthetic.json')[0]
const bytes=name=>fs.readFileSync(path.join(folder,name))

async function main(){
  let server, browser
  let origin='https://jayant-kernel.github.io'
  try{
    if(!live){
      server=http.createServer((req,res)=>{
        const name=req.url===prefix?'index.html':req.url.slice(prefix.length)
        if(!req.url.startsWith(prefix)||!assets.includes(name)){
          res.writeHead(404);res.end();return
        }
        const mime=name.endsWith('.css')?'text/css':name.endsWith('.js')?'text/javascript':'text/html'
        res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'})
        res.end(bytes(name))
      }).listen(0,'127.0.0.1')
      await once(server,'listening')
      origin='http://127.0.0.1:'+server.address().port
    }
    const url=origin+prefix
    browser=await chromium.launch({channel:'chrome'})
    const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'})
    page.setDefaultTimeout(7000)
    const problems=[], seen=new Set(), checks=[]
    page.on('pageerror',e=>problems.push(e.message))
    await page.route('**/*',route=>{
      const request=route.request()
      const target=request.url().split('#')[0]
      if(request.method()==='GET' && (target===url||assets.some(n=>target===url+n)))return route.continue()
      problems.push(target)
      return route.abort()
    })
    page.on('response',r=>{
      const name=r.url().split('#')[0].slice(url.length)||'index.html'
      seen.add(name)
      checks.push((async()=>{
        assert.equal(r.status(),200,name)
        assert((await r.body()).equals(bytes(name)),name+' differs from release')
      })().catch(e=>problems.push(e.message)))
    })
    await page.goto(url+'#shelter')
    const shared=page.getByRole('link',{name:'Open shared shelter demo'})
    assert.equal(await shared.count(),1,'Missing shared shelter link')
    assert.equal(await shared.getAttribute('href'),'https://caregap-shared.jayantmcom.workers.dev/')
    assert.equal(await shared.getAttribute('target'),'_blank')
    assert.equal(await shared.getAttribute('rel'),'noopener noreferrer')
    assert(await shared.isVisible())
    await Promise.all(checks)
    assert.deepEqual(problems,[])
    assert.deepEqual(seen,new Set(assets))
    assert.match(await page.innerText('#estimate'),/RM71\.88/)
    const p=await page.evaluate(pet=>forecast(pet),expected)
    for(const key of ['baseline','probability'])assert(Math.abs(p[key]-expected[key])<1e-10)
    await page.goto(url+'#give')
    await page.click('#pool')
    await page.fill('#amount','60')
    await page.click('#review')
    await page.click('#confirm')
    await page.click('#history')
    await page.waitForSelector('[data-refund]')
    assert.equal(page.url(),url+'#activity')
    assert.equal(await page.locator('.receipts .source').count(),3)
    await page.click('[data-refund]')
    await page.click('#refund')
    assert.match(await page.innerText('#app'),/RM6 sponsor funds left/)
    await Promise.all(checks)
    assert.deepEqual(problems,[])
    console.log('PASS',url,'anonymous, 7 exact files, forecast, pool, receipt, refund')
  }finally{
    if(browser)await browser.close()
    if(server)server.close()
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
