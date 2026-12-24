// Browser-level checks for the local demo. This cannot measure screen-reader speech.
const {chromium,firefox,webkit}=require('playwright')
const axe=require('axe-core')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const url=pathToFileURL('docs/index.html').href
const engine=process.argv.includes('--firefox')?firefox:process.argv.includes('--webkit')?webkit:chromium
const failures=[]
const states=[]
function check(condition,label){if(!condition)failures.push(label)}
async function exercise(browser,width){
  const p=await browser.newPage({viewport:{width,height:width===320?650:900},offline:true,reducedMotion:'reduce'})
  p.on('pageerror',e=>failures.push(e.message))
  p.on('request',r=>{if(/^https?:/.test(r.url()))failures.push('Unexpected network request')})
  p.setDefaultTimeout(6000)
  await p.goto(url)
  await p.evaluate(axe.source)
  const attr=(sel,key)=>p.locator(sel).getAttribute(key)
  const click=sel=>p.locator(sel).click()
  const press=key=>p.keyboard.press(key)
  async function tabTo(selector) {
    const trace=[]
    for(let n=0;n<36;n++){
      if(await p.evaluate(s=>document.activeElement.matches(s),selector))return
      trace.push(await p.evaluate(()=>document.activeElement.id||document.activeElement.outerHTML.slice(0,30)))
      await press(selector.startsWith('nav')?'Shift+Tab':'Tab')
    }
    throw Error(engine.name()+' keyboard cannot reach '+selector+' from '+trace.slice(0,12).join(', '))
  }
  async function enter(sel){await tabTo(sel);await press('Enter')}
  async function scan(name){
    const result=await p.evaluate(async()=>{
      const report=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})
      const summarize=r=>({rule:r.id,targets:r.nodes.map(n=>n.target.join(' '))})
      const dialog=document.querySelector('dialog[open]')
      const page=dialog||document.documentElement
      // Independent contrast check for opaque inks on known solid surfaces.
      // The floating tag may overlay art, so use black below the pale tag as a lower bound.
      const rgb=s=>s.match(/[\d.]+/g).map(Number)
      const light=channels=>channels.slice(0,3).reduce((l,c,i)=>{
        const v=c/255
        return l+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
      },0)
      const ratios=[]
      for(const el of page.querySelectorAll('[data-pet] span:last-child,.tag,.info b,.info h2,.recipient small,.recipient b,#reset,#review:not(:disabled),#close')){
        if(!el.getClientRects().length)continue
        let parent=el, bg
        while(parent){
          bg=rgb(getComputedStyle(parent).backgroundColor)
          if(bg.length===3||bg[3]>0)break
          parent=parent.parentElement
        }
        const fg=light(rgb(getComputedStyle(el).color))
        const back=light(bg.map(v=>v*(bg[3]??1)))
        ratios.push((Math.max(fg,back)+.05)/(Math.min(fg,back)+.05))
      }
      return {minContrast:ratios.length?Math.min(...ratios):null,passes:report.passes.length,violations:report.violations.map(summarize),
        manual:report.incomplete.map(summarize),overflow:Math.max(0,page.scrollWidth-page.clientWidth)}
    })
    check(!result.violations.length,name+' axe: '+JSON.stringify(result.violations))
    check(result.overflow<=1,name+' overflow '+result.overflow+'px')
    if(result.minContrast!==null)check(result.minContrast>=4.5,name+' low contrast '+result.minContrast)
    if(await p.locator('#modal').isVisible())check(await p.getByRole('button',{name:'Close',exact:true}).count()===1,'Named Close button')
    states.push({width,name,...result})
  }
  await scan('donor')
  for(const hash of ['give','shelter','activity']){
    await press('Tab')
    if(hash==='give' && await p.evaluate(()=>document.activeElement.matches('.brand')))await press('Tab')
    check(await p.evaluate(h=>document.activeElement.matches('nav a') && document.activeElement.hash==='#'+h,hash),'Tab navigation '+hash)
  }
  await tabTo('#amount')
  await press('Control+a');await p.keyboard.type('13')
  check(await attr('#amount','aria-invalid')==='true','Gift must announce invalid')
  check((await attr('#amount','aria-describedby')||'').split(' ').includes('preview'),'Gift error must be associated')
  await scan('invalid amount')
  await press('Control+a');await p.keyboard.type('10')
  check(await attr('#amount','aria-invalid')!=='true','Correcting amount clears error')
  await enter('#review')
  await p.getByRole('dialog',{name:'Review your gift'}).waitFor()
  await scan('review')
  await press('Escape')
  await p.waitForSelector('#modal',{state:'hidden'})
  check(await p.evaluate(()=>document.activeElement.id==='review'),'Review must regain focus')
  await enter('#review')
  await enter('#confirm')
  await p.getByRole('dialog',{name:'Gift recorded'}).waitFor()
  await scan('recorded')
  await enter('#history')
  await p.waitForSelector('[data-refund]')
  check(await p.getByRole('button',{name:/Refund gift.*CG-001/i}).count()===1,'Refund name needs receipt number')
  await scan('receipt')
  await enter('[data-refund]')
  await scan('reverse')
  await enter('#refund')
  await p.getByText('Refunded',{exact:true}).waitFor()
  assert.equal(await p.evaluate(()=>state.sponsor),600)
  await enter('nav a[href="#shelter"]')
  await p.waitForSelector('#add')
  for(const name of ['Milo','Luna','Bean']){
    check(await p.getByRole('button',{name:new RegExp('Edit.*'+name)}).count()===1,'Edit name needs '+name)
  }
  await scan('planner')
  await p.fill('#cost','-1')
  check(await attr('#cost','aria-invalid')==='true','Weekly cost must announce invalid')
  await p.fill('#cost','40')
  await p.fill('#override','4')
  check(await attr('#override','aria-invalid')==='true','Override must announce invalid')
  await p.fill('#override','')
  await click('#brief')
  await scan('sponsor draft')
  await press('Escape')
  await click('#add')
  await scan('new request')
  await p.fill('[name=name]','A'.repeat(24))
  await p.fill('[name=reason]','B'.repeat(40))
  await p.fill('[name=need]','0')
  await click('#editor button')
  check(await p.evaluate(()=>document.activeElement.name==='need'),'Focus the incorrect weekly need')
  check(await attr('[name=need]','aria-describedby')==='invalid','Weekly need error description missing')
  await p.fill('[name=need]','999999.99')
  await click('#editor button')
  await p.waitForSelector('[data-edit=new3]')
  await click('nav a[href="#give"]')
  await click('[data-pet=new3]')
  await click('#max')
  await scan('long request')
  check(await p.locator('#amount').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Gift digits clipped')
  await click('#review')
  await scan('long review')
  await press('Escape')
  await click('#pool')
  await click('#max')
  check(await p.isEnabled('#review'),'Maximum shared gift must be valid')
  await scan('pool')
  assert.equal(await p.inputValue('#amount'),'1000081.99')
  await click('#review')
  await click('#confirm')
  await p.getByRole('dialog',{name:'Gift recorded'}).waitFor()
  assert.deepEqual(await p.evaluate(()=>[state.sponsor,state.receipts.at(-1).amount,
    state.cases.reduce((s,c)=>s+Funds.gap(c),0)]),[600,100008199,0])
  await p.close()
}
;(async()=>{
 const b=await engine.launch(engine===chromium?{channel:'chrome'}:{})
 try {
   for(const w of [320,1360]) await exercise(b,w)
   fs.mkdirSync('evidence',{recursive:true})
   const out={browser:engine.name(),version:b.version(),axe:axe.version,states,failures}
   fs.writeFileSync('evidence/accessibility-'+engine.name()+'.json',JSON.stringify(out,null,2)+'\n')
   console.log(engine.name(),b.version(),states.length,'states;',states.reduce((n,s)=>n+s.violations.length,0),'automated violations')
   if(failures.length)throw Error([...new Set(failures)].join(' / '))
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
