'use strict'
const $ = id => document.getElementById(id)
const app = $('app'), modal = $('modal')
const esc = s => String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const rm = n => 'RM'+(n/100).toFixed(n%100 ? 2 : 0)
const pct = x => (100*x).toFixed(1)+'%'
const sum = (list,fn) => list.reduce((s,x)=>s+fn(x),0)
function sen(raw, gift=false) {
  // A shared gift may span several six-digit care requests.
  if (gift) {
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(raw)) throw Error('Enter a gift with up to two decimal places.')
    return Math.round(Number(raw)*100)
  }
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(raw)) throw Error('Use up to six digits and two decimal places.')
  return Math.round(Number(raw)*100)
}
const profile = {Type:2, Age:5, Quantity:1, Gender:1, MaturitySize:2, FurLength:1, Vaccinated:1, Dewormed:1, Sterilized:2, Health:1}
const fixtures = [
  {...profile,id:'milo',name:'Milo',reason:'Kitten food',need:4000,funded:2800,ageDays:1,urgent:false,closed:false},
  {...profile,id:'luna',name:'Luna',reason:'Follow-up visit',Type:1,Age:24,Gender:2,MaturitySize:3,Health:2,need:8000,funded:3000,ageDays:0,urgent:true,closed:false},
  {...profile,id:'bean',name:'Bean',reason:'Food and bedding',Age:14,Gender:2,FurLength:2,need:3000,funded:1000,ageDays:3,urgent:false,closed:false}
]
let state, selected, pool, amount, weekly, useML, override, buffered
const find = id => state.cases.find(c=>c.id===id)
const art = (c,full) => portrait(c.Type===1?'dog':c.id==='bean'?'bean':'cat',full)
const avatar = c => '<span class="face">'+art(c,false)+'</span>'
const status = c => c.closed?'Closed':c.ageDays>7?'Check expired':!Funds.gap(c)?'Funded':c.urgent?'Urgent':'Open'
function reset() {
  state=Funds.create(fixtures,600)
  selected='milo'; pool=false; amount='10'; weekly='40'; useML=true; override=''; buffered=false
  draw()
}
function dialog(title,content) {
  modal.innerHTML=`<div class="line"><h2 id="title">${title}</h2><button class="close" aria-label="Close" id="close">×</button></div>${content}`
  $('close').onclick=()=>modal.close()
  if(!modal.open) modal.showModal()
  else $('close').focus()
}
function draw() {
  const page=['shelter','activity'].includes(location.hash.slice(1))?location.hash.slice(1):'give'
  for (const link of document.querySelectorAll('nav a')) {
    if(link.hash==='#'+page) link.setAttribute('aria-current','page')
    else link.removeAttribute('aria-current')
  }
  if(page==='give') give()
  else if(page==='shelter') shelter()
  else activity()
}
function sourceLine(q,i,showName=false) {
  if(q.allocations.length<2) return ''
  const {id,amount}=q.allocations[i], sponsor=q.sponsorShares[i]
  const name=showName?'<b>'+esc(find(id).name)+'</b> · ':''
  return `<small class="source">${name}Gift ${rm(amount-sponsor)} + sponsor ${rm(sponsor)}</small>`
}
function destinations(q) {
  return q.allocations.map((a,i)=>`<div class="line recipient">${avatar(find(a.id))}<div><b>${esc(find(a.id).name)}</b><small>${esc(q.purposes[i])}</small>${sourceLine(q,i)}</div><strong>${rm(a.amount)}</strong></div>`).join('')
}
function give() {
  const c=find(selected), gap=Funds.gap(c)
  const open=sum(state.cases,Funds.gap)
  app.innerHTML=`
  <div class="heading"><div><div class="over">Weekly care fund</div><h1>Help ${pool?'the whole <em>shelter.</em>':'<em>'+esc(c.name)+'</em> this week.'}</h1></div>
  <span class="badge">Demo · No charges</span></div>
  <div class="grid"><section aria-label="Care requests">
    <div class="tabs">${state.cases.map(p=>`<button data-pet="${p.id}" aria-pressed="${!pool && p.id===selected}">${avatar(p)}<span>${esc(p.name)}</span></button>`).join('')}</div>
    ${pool?`<div class="card pool"><h2>${rm(open)} in open needs</h2><p>Urgent requests come first. Each priority group shares equally until its needs are met. Extra sen go in listing order.</p>${state.cases.map(p=>`<div class="line recipient">${avatar(p)}<div><b>${esc(p.name)}</b><small>${status(p)} · ${esc(p.reason)}</small></div><strong>${rm(Funds.gap(p))}</strong></div>`).join('')}</div>`:
    `<article class="profile card"><div class="scene">${art(c,true)}<span class="tag">${status(c)} · ${c.ageDays?c.ageDays+'d since check':'Checked today'}</span></div>
    <div class="info"><div class="line"><h2>${esc(c.reason)}</h2><b>${gap?rm(gap)+' left':status(c)}</b></div>
    <progress aria-label="Weekly funding for ${esc(c.name)}" aria-valuetext="${rm(c.funded)} covered of ${rm(c.need)}" value="${c.funded}" max="${c.need}"></progress>
    <div class="line small"><span>${rm(c.funded)} covered of ${rm(c.need)}</span><span>${Math.floor(100*c.funded/c.need)}%</span></div>${gap?'<button class="text" id="share">↓ Save a request card</button>':''}</div></article>`}
  </section>
  <form class="card checkout" id="gift" aria-labelledby="gift-heading" novalidate>
    <h2 id="gift-heading">Plan your gift</h2>
    <div class="toggle"><button type="button" aria-pressed="${!pool}" id="single">One pet</button><button type="button" aria-pressed="${pool}" id="pool">Shared fund</button></div>
    <label for="amount">Your gift<span class="sr-only"> in Malaysian ringgit</span></label>
    <div class="money"><b>RM</b><input type="text" id="amount" inputmode="decimal" value="${esc(amount)}" autocomplete="off" aria-describedby="limit preview"><button type="button" class="text" id="max">Give max</button></div>
    <small id="limit">Up to ${rm(pool?open:gap)} for ${pool?'the shared fund':esc(c.name)}</small>
    <div class="choices">${[2,5,10,20].map(v=>`<button type="button" data-value="${v}" ${v*100>(pool?open:gap)?'disabled':''}>RM${v}</button>`).join('')}</div>
    <div class="match"><div class="line"><b>Sponsor match</b><strong id="matched"></strong></div><small>${state.sponsor?'1:1 up to the open need · '+rm(state.sponsor)+' available':'Budget used up. Only your gift will be counted.'}</small></div>
    <div id="preview" role="status" aria-atomic="true"></div>
    <button class="primary" id="review">Review gift <span aria-hidden="true">→</span></button>
    <small class="center">Simulated checkout · No payment details</small>
  </form></div>`
  app.querySelectorAll('[data-pet]').forEach(b=>b.onclick=()=>{selected=b.dataset.pet;pool=false;give();app.querySelector('[data-pet][aria-pressed=true]').focus()})
  for (const id of ['single','pool']) $(id).onclick=()=>{pool=id==='pool';give();$(id).focus()}
  if($('share')) $('share').onclick=()=>saveCard(c)
  const quote=()=>Funds.quote(state,pool?'pool':selected,sen(amount,true))
  function preview() {
    amount=$('amount').value
    $('amount').parentElement.classList.toggle('long-amount',amount.length>7)
    app.querySelectorAll('[data-value]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.value===+amount)))
    try {
      const q=quote()
      $('amount').removeAttribute('aria-invalid')
      $('matched').textContent='+ '+rm(q.match)
      $('preview').innerHTML=`<div class="line"><span class="sr-only">Sponsor adds ${rm(q.match)}.</span><b>Total for ${pool?'the shelter':esc(c.name)}</b><strong>${rm(q.amount+q.match)}</strong></div>`+
        q.allocations.map((_,i)=>sourceLine(q,i,true)).join('')
      $('review').disabled=false
    } catch(e) {
      $('amount').setAttribute('aria-invalid','true')
      $('matched').textContent='—'
      $('preview').innerHTML='<span class="error">'+esc(e.message)+'</span>'
      $('review').disabled=true
    }
  }
  $('amount').oninput=preview
  for(const b of app.querySelectorAll('[data-value]')) b.onclick=()=>{$('amount').value=b.dataset.value;preview()}
  $('max').onclick=()=>{$('amount').value=String((pool?open:gap)/100);preview()}
  $('gift').onsubmit=e=>{e.preventDefault();preview();if(!$('review').disabled)review(quote())}
  preview()
}
function saveCard(c) {
  // The PNG is a labelled snapshot with original artwork.
  const img=new Image()
  img.onload=()=>{
    const canvas=document.createElement('canvas')
    canvas.width=1240;canvas.height=1170
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#faf9f3';ctx.fillRect(0,0,1240,1170)
    ctx.drawImage(img,0,0,1240,710)
    ctx.fillStyle='#153e35';ctx.font='bold 42px Arial'
    ctx.fillText('CareGap   /   Weekly care fund',64,788)
    ctx.font='76px Georgia'
    ctx.fillText('Help '+c.name+' this week',64,896,1100)
    ctx.font='44px Arial'
    ctx.fillText(c.reason+'  ·  '+rm(Funds.gap(c))+' left',64,984,1100)
    ctx.fillStyle='#596a63';ctx.font='32px Arial'
    ctx.fillText('Demo only. Fictional request at time of export. No real donations.',64,1102,1100)
    const a=document.createElement('a')
    a.href=canvas.toDataURL('image/png')
    a.download='caregap-'+c.id+'-demo.png';a.click()
  }
  img.onerror=()=>dialog('Card unavailable','<p>Unable to render this illustration. Your request is unchanged.</p>')
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(art(c,true).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="620" height="355" '))
}
function breakdown(q) {
  return `<p>${q.target==='pool'?'Shared fund':'One pet'} · Simulated MYR</p>${destinations(q)}
  <div class="line summary"><span>Your gift ${rm(q.amount)} + sponsor ${rm(q.match)}</span><b>${rm(q.amount+q.match)}</b></div>`
}
function review(q) {
  dialog('Review your gift',breakdown(q)+`<p>Confirm only these destinations. The sponsor will have ${rm(state.sponsor-q.match)} left.</p>
  <button class="primary" id="confirm">Confirm simulated gift</button>
  <details><summary>Test a change at checkout</summary>
    <button id="adopt">Close ${esc(find(q.allocations[0].id).name)}’s case</button>
    <button id="fail">Simulate failed payment</button>
  </details>`)
  // A failed payment or a changed request rebuilds the page behind the dialog.
  const opener=$('review')
  modal.addEventListener('close',()=>{
    if(modal.open || opener.isConnected || !$('review'))return
    const fallback=app.querySelector('[data-pet][aria-pressed=true]') || $('pool')
    const next=$('review').disabled ? fallback : $('review')
    next.focus()
  },{once:true})
  $('confirm').onclick=()=>{
    try {
      const r=Funds.commit(state,q)
      draw()
      dialog('Gift recorded',breakdown(r)+`<p>${r.id} · ${rm(state.sponsor)} left in sponsor funds. No money was collected.</p>
        <button id="history" class="primary">View receipts</button>`)
      $('history').onclick=()=>{modal.close();location.hash='activity'}
    } catch(e) { cancel(e.message) }
  }
  $('adopt').onclick=()=>{find(q.allocations[0].id).closed=true;$('confirm').click()}
  $('fail').onclick=()=>cancel('Payment failed in this simulation.')
}
function cancel(message) {
  draw()
  dialog('No gift recorded',`<p>${esc(message)}</p><p>Nothing charged or redirected. Sponsor funds remaining <b>${rm(state.sponsor)}</b>.</p><button id="back" class="primary">Choose again</button>`)
  $('back').onclick=()=>modal.close()
}
function activity() {
  const rows=[...state.receipts].reverse()
  app.innerHTML=`<div class="heading"><div><div class="over">Session history</div><h1>Gift receipts</h1></div><b>${rm(state.sponsor)} sponsor funds left</b></div>
  <section class="receipts">${rows.map(r=>`<article class="card"><div class="line"><h2>${r.id}</h2><b>${r.refunded?'Refunded':'Simulated'}</b></div>
  ${breakdown(r)}${r.refunded?'<small>Gift reversed and match restored.</small>':'<button data-refund="'+r.id+'" aria-label="Refund gift '+r.id+'">Refund gift</button>'}</article>`).join('')||'<div class="card"><h2>No gifts yet</h2><p>Simulate a gift to see its recipients and refund options.</p><a tabindex="0" href="#give">Choose a pet →</a></div>'}</section>`
  for(const b of app.querySelectorAll('[data-refund]')) b.onclick=()=>{
    const id=b.dataset.refund
    dialog('Reverse '+id+'?', '<p>All allocations will be reversed and the match will return to the sponsor.</p><button class="primary" id="refund">Confirm refund</button>')
    $('refund').onclick=()=>{Funds.refund(state,id);modal.close();draw();app.focus()}
  }
}
function shelter() {
  app.innerHTML=`<div class="heading"><div><div class="over">Shelter planner</div><h1>Plan the next month.</h1></div>
  <button id="add" class="primary compact">+ Add request</button></div>
  <div class="grid"><section class="card"><div class="line"><h2>This week</h2><b>${rm(sum(state.cases,Funds.gap))} open</b></div>
  <p>Only open requests checked within seven days can receive gifts. Forecasts never set priority.</p>
  ${state.cases.map(c=>`<div class="line recipient">${avatar(c)}<div><b>${esc(c.name)}</b><small>${status(c)} · ${rm(c.funded)} of ${rm(c.need)}</small>
  <small>${c.closed||c.ageDays>7?'Excluded from plan':pct(forecast(c)[useML?'probability':'baseline'])+' chance of waiting past day 30'}</small></div>
  <button data-edit="${c.id}" aria-label="Edit request for ${esc(c.name)}">Edit</button></div>`).join('')}
  <p>Sponsor budget remaining <b>${rm(state.sponsor)}</b></p><a tabindex="0" href="#give">Preview as a donor →</a></section>
  <section class="card plan"><h2>Day 30 reserve</h2><p>For the first week after day 30, assuming these listings all start today.</p>
  <div class="toggle"><button id="ml" aria-pressed="${useML}">Boosted trees</button><button id="rule" aria-pressed="${!useML}">Simple rule</button></div>
  <label>Weekly cost per listing (RM)<input id="cost" inputmode="decimal" value="${esc(weekly)}"></label>
  <label>Manual count override (optional)<input id="override" placeholder="Use estimate" inputmode="numeric" value="${esc(override)}"></label>
  <label class="extra"><input id="extra" type="checkbox" ${buffered?'checked':''}> Plan for one extra listing, capped at open listings</label>
  <div id="estimate" role="status" aria-atomic="true"></div>
  <button id="brief" class="primary">Draft a sponsor request</button>
  <details><summary>How reliable is this?</summary><p>We tested 2,634 historical PetFinder.my listings from 1,119 rescuers unseen during training. Average count error was 0.697 listings for boosted trees and 0.727 for the age and species rule.</p><p>Tree probabilities were less well calibrated overall. For rescuers with one listing, trees underestimated the waiting rate by 2.61 percentage points. These groups span different dates. Adjust the plan using local costs and intake information. This forecast cannot predict donations or medical needs.</p></details></section></div>`
  function estimate() {
    $('brief').disabled=true
    for(const field of [$('cost'),$('override')]){
      field.removeAttribute('aria-invalid')
      field.removeAttribute('aria-describedby')
    }
    weekly=$('cost').value;override=$('override').value
    const rows=state.cases.filter(c=>!c.closed && c.ageDays<=7).map(forecast)
    const n=sum(rows,p=>useML?p.probability:p.baseline),other=sum(rows,p=>useML?p.baseline:p.probability)
    const extra=$('extra')
    extra.disabled=Boolean(override)||!rows.length
    if(extra.disabled) extra.checked=false
    buffered=extra.checked
    let field=$('override')
    try {
      if(override && (!/^\d+$/.test(override)||+override>rows.length))throw Error('Enter a whole count between 0 and '+rows.length+'.')
      const count=override?+override:Math.min(n+Number(buffered),rows.length)
      field=$('cost')
      const total=Math.round(sen(weekly)*count)
      $('estimate').innerHTML=`<div class="match"><small>${override?'Manual':extra.checked?'Buffered':'Estimated'} reserve</small><h2>${rm(total)}</h2>
      ${extra.checked?'<small>Base '+rm(Math.round(sen(weekly)*n))+' · Scenario only, not a confidence bound</small>':''}
      <p>${override?'Using '+esc(override)+'. ':''}Estimated ${n.toFixed(2)} of ${rows.length} listings still waiting.</p><small>${useML?'Simple rule':'Boosted trees'} · ${other.toFixed(2)} listings</small></div>`
      $('brief').disabled=total<2
      $('brief').onclick=()=>{
        const cap=Math.floor(total/2)
        const note=[
          'CareGap · Week five sponsorship request',
          'Fictional planning exercise. No payment or commitment.',
          '',
          'Would you match gifts for verified care in the first week after day 30?',
          'We propose a one-to-one match up to '+rm(cap)+' across '+rows.length+' listings.',
          'If donors provide '+rm(total-cap)+' and the match is used in full, we could cover '+rm(total)+' of care.',
          '',
          'Planning assumptions',
          'Expected listings still waiting · '+n.toFixed(2)+' ('+(useML?'boosted trees':'age and species rule')+')',
          'Alternative estimate · '+other.toFixed(2)+' ('+(useML?'age and species rule':'boosted trees')+')',
          (override?'Manual count · '+override:extra.checked?'Includes up to one extra listing, capped at open listings. This is a scenario.':'The calculation uses the unrounded estimate.'),
          'Week five cost per listing · '+rm(sen(weekly)),
          'The shelter would verify each need again before accepting gifts.',
          'Unused sponsor capacity expires. This proposal does not change the current budget.',
          'Historical PetFinder.my adoption data cannot establish future costs or donations.'
        ].join('\n')
        dialog('Sponsor request','<p class="note">'+esc(note)+'</p><button class="primary" id="saveBrief">Save draft as text</button>')
        $('saveBrief').onclick=()=>{
          const a=document.createElement('a')
          a.download='caregap-sponsor-draft.txt'
          a.href=URL.createObjectURL(new Blob([note],{type:'text/plain;charset=utf-8'}))
          a.click()
          setTimeout(()=>URL.revokeObjectURL(a.href),2000)
        }
      }
    } catch(e) {
      field.setAttribute('aria-invalid','true')
      field.setAttribute('aria-describedby','estimate')
      $('estimate').innerHTML='<p class="error">'+esc(e.message)+'</p>'
    }
  }
  $('extra').onchange=estimate
  $('override').oninput=$('cost').oninput=estimate
  estimate()
  for(const id of ['ml','rule']) $(id).onclick=()=>{useML=id==='ml';shelter();$(id).focus()}
  $('add').onclick=()=>edit()
  for(const b of app.querySelectorAll('[data-edit]')) b.onclick=()=>edit(find(b.dataset.edit))
}
function edit(existing) {
  const c=existing||{...profile,name:'',reason:'',need:2000,funded:0,ageDays:0}
  const options={Type:['Dog','Cat'],Gender:['Male','Female','Mixed'],MaturitySize:['Small','Medium','Large','Extra large'],FurLength:['Short','Medium','Long'],Vaccinated:['Yes','No','Unknown'],Dewormed:['Yes','No','Unknown'],Sterilized:['Yes','No','Unknown'],Health:['Healthy','Minor issue','Serious issue']}
  const fixed=existing&&state.receipts.some(r=>r.allocations.some(a=>a.id===c.id))
  dialog(existing?'Edit request':'New request',`<p>Use fictional information only. Changes last until reset or reload.</p>
  <form id="editor"><div class="fields">
  <label>Pet name<input name="name" required maxlength="24" ${fixed?'readonly':''} value="${esc(c.name)}"></label>
  <label>Care item<input name="reason" required maxlength="40" ${fixed?'readonly':''} value="${esc(c.reason)}"></label>
  <label>Weekly need (RM)<input name="need" inputmode="decimal" required value="${c.need/100}"></label>
  <label>Covered (RM)<input name="funded" inputmode="decimal" required value="${c.funded/100}" ${existing?'readonly':''}></label>
  <label>Days since check<input name="ageDays" type="number" min="0" max="365" required value="${c.ageDays}"></label>
  <label>Age in months<input name="Age" type="number" min="0" max="255" required value="${c.Age}"></label>
  ${Object.entries(options).map(([key,opts])=>`<label>${({MaturitySize:'Adult size',FurLength:'Fur length',Type:'Species'})[key]||key}<select name="${key}">${opts.map((o,i)=>`<option value="${i+1}" ${c[key]===i+1?'selected':''}>${o}</option>`).join('')}</select></label>`).join('')}
  <label><input type="checkbox" name="urgent" ${c.urgent?'checked':''}> Urgent</label>
  <label><input type="checkbox" name="closed" ${c.closed?'checked':''}> Closed</label>
  </div><p class="error" role="alert" id="invalid"></p><button class="primary">Save request</button></form>`)
  $('editor').onsubmit=e=>{
    e.preventDefault()
    const d=Object.fromEntries(new FormData(e.target))
    const fields=e.target.elements
    for(const input of e.target.querySelectorAll('[aria-invalid]')){
      input.removeAttribute('aria-invalid')
      input.removeAttribute('aria-describedby')
    }
    let field='name'
    try {
      const p={...c,id:c.id||'new'+state.cases.length,name:d.name.trim(),reason:d.reason.trim(),urgent:!!d.urgent,closed:!!d.closed}
      if(!p.name)throw Error('Enter a pet name.')
      if(state.cases.some(x=>x.id!==p.id && x.name.toLowerCase()===p.name.toLowerCase()))throw Error('Use a distinct pet name to keep receipts clear.')
      field='reason'
      if(!p.reason)throw Error('Enter a care item.')
      field='need'
      p.need=sen(d.need)
      if(!p.need)throw Error('Enter a positive weekly need.')
      field='funded'
      p.funded=sen(d.funded)
      if(p.funded>p.need){
        field=existing?'need':'funded'
        throw Error('Weekly need must be at least as large as the covered amount.')
      }
      for(const key of [...Object.keys(options),'Age','ageDays'])p[key]=Number(d[key])
      forecast(p)
      if(existing) Object.assign(existing,p)
      else state.cases.push(p)
      override=''
      modal.close();draw();app.focus()
    } catch(err) {
      const input=fields.namedItem(field)
      input.setAttribute('aria-invalid','true')
      input.setAttribute('aria-describedby','invalid')
      $('invalid').textContent=err.message
      input.focus()
    }
  }
}
$('reset').onclick=()=>{
  dialog('Reset this demo?', '<p>Discard session gifts, edits and added requests.</p><button class="primary" id="restart">Reset demo</button>')
  $('restart').onclick=()=>{modal.close();reset();app.focus()}
}
$('how').onclick=()=>dialog('How CareGap works','<p>Pick one pet or let the shelter split a shared gift. Urgent requests go first. Requests expire after seven days without a new check.</p><p>One sponsor matches up to your gift, the budget left and the remaining need. Confirm only after you see the recipients. Try closing a request at checkout to see how your gift is protected.</p><p>The planner uses PetFinder.my Adoption Prediction data. The model estimates how many listings may still be waiting after 30 days. All cases and payments are simulated. Reloading clears this session.</p>')
window.onhashchange=()=>{modal.close();draw();app.focus();window.scrollTo(0,0)}
reset()
