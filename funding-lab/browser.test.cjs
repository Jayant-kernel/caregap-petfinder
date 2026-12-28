'use strict';
const assert=require('node:assert/strict');
const { chromium }=require('node:module').createRequire(require.resolve('../tests/package.json'))('playwright');
const { pathToFileURL }=require('node:url');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  for(const width of [390,1280]){
   const p=await browser.newPage({viewport:{width,height:900},offline:true});
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
   assert.match(await p.locator('#comparison').innerText(),/RM76.50/);
   assert.match(await p.locator('#comparison').innerText(),/RM106.50/);
   assert.match(await p.locator('#net').innerText(),/RM76.50/);
   for(const [key,value] of [['combined_downside','−RM54.05'],['small_refund','RM64.50'],['no_sponsor','RM56.50']]){
    await p.selectOption('#scenario',key);
    assert.match(await p.locator('#net').innerText(),new RegExp(value.replace('.','\\.')));
   }
   await p.locator('details:not(#custom) summary').click();
   assert.match(await p.locator('#trace').innerText(),/CG-010/);
   await p.locator('#custom summary').click();
   await p.fill('#gifts','6');
   await p.fill('#gap','14.37');
   await p.fill('#cap','20.01');
   await p.getByRole('button',{name:'Replay this month'}).click();
   assert.match(await p.locator('#net').innerText(),/RM41.91/);
   assert.match(await p.locator('#trace').innerText(),/RM2.53/);
   assert.match(await p.locator('#pool-comparison').innerText(),/5 \/ 15/);
   await p.locator('#pool-count').fill('2');
   assert.match(await p.locator('#pool-comparison').innerText(),/RM92.50/);
   assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
   assert.deepEqual(errors,[]);
   await p.close();
  }
 }finally{await browser.close();}
 console.log('Funding lab · desktop/mobile browser checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
