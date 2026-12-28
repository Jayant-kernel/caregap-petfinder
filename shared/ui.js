'use strict'

const $ = id => document.getElementById(id)
const say = (id, value) => { $(id).textContent = value }
const money = sen => 'RM' + (sen / 100).toFixed(sen % 100 ? 2 : 0)
const route = location.pathname.match(/^\/r\/([\w-]+)\/([\w-]+)$/)
const room = route?.[1], target = route?.[2]
const api = '/api/rooms' + (room ? '/' + room : '')
const link = (id, pet) => '/r/' + encodeURIComponent(id) + '/' + encodeURIComponent(pet)
let pending, busy = false

// Capture only the original template. Text entered by rescuers must stay verbatim.
const captions = {
  'Language':'Bahasa',
  'CareGap · Shared care fund':'CareGap · Dana penjagaan bersama',
  'Local demo · Simulated gifts only':'Demo tempatan · Simulasi sumbangan sahaja',
  'Shared demo · Simulated gifts only':'Demo bersama · Simulasi sumbangan sahaja',
  'Shared care fund':'Dana penjagaan bersama',
  'Help close a':'Bantu cukupkan',
  'care gap.':'dana penjagaan.',
  'Start a fictional shelter, choose a pet and open its link in a private window. Both windows share one RM6 sponsor budget.':
    'Mulakan demo pusat perlindungan, pilih haiwan dan buka pautannya dalam tetingkap peribadi. Kedua-dua tetingkap berkongsi dana penaja sebanyak RM6.',
  'Start a shelter demo':'Mulakan demo pusat perlindungan',
  'Each demo starts fresh. Save a campaign link to return to it in this browser.':
    'Setiap demo bermula dari awal. Simpan pautan kempen untuk membukanya semula dalam pelayar ini.',
  'Use fictional details only. Each demo lasts seven days. Anyone with a link can view the campaigns.':
    'Gunakan butiran rekaan sahaja. Setiap demo berlangsung selama tujuh hari. Sesiapa yang mempunyai pautan boleh melihat kempen.',
  'Refresh balances':'Kemas kini baki',
  'Choose a campaign':'Pilih kempen',
  'Weekly funding progress':'Kemajuan kutipan mingguan',
  'Give to':'Sumbang untuk',
  'Where should the gift go?':'Ke manakah sumbangan ini harus disalurkan?',
  'This pet only':'Haiwan ini sahaja',
  'Shared fund · review every share':'Dana bersama · semak setiap bahagian',
  'Gift amount (RM)':'Jumlah sumbangan (RM)',
  'Review gift':'Semak sumbangan',
  'Review this simulated gift':'Semak simulasi sumbangan ini',
  'Confirm simulated gift':'Sahkan simulasi sumbangan',
  'Change amount':'Ubah jumlah',
  'The sponsor matches up to your gift, the remaining need and the shared budget. No real money changes hands.':
    'Penaja memadankan sumbangan anda setakat baki keperluan dan baki dana penaja. Tiada wang sebenar dipindahkan.',
  'Scan to open this campaign on the same Wi-Fi':'Imbas untuk membuka kempen ini pada rangkaian Wi-Fi yang sama',
  'Scan to open this campaign in another browser':'Imbas untuk membuka kempen ini dalam pelayar lain',
  'Campaign link':'Pautan kempen',
  'Copy link':'Salin pautan',
  'Your simulated receipts for this pet and shared gifts':'Resit simulasi anda untuk haiwan ini dan dana bersama',
  'Shelter tools':'Alat pusat perlindungan',
  'Where the support came from':'Sumber dana',
  'Recheck the care need after seven days. Close a campaign when the request ends. Closure is permanent.':
    'Semak semula keperluan selepas tujuh hari. Tutup kempen apabila permohonan tamat. Kempen yang ditutup tidak boleh dibuka semula.',
  'Mark checked today':'Tandakan disemak hari ini',
  'Close campaign':'Tutup kempen',
  'Add a campaign':'Tambah kempen',
  'Use fictional details only. Everyone with a link can see all campaigns in this demo.':
    'Gunakan butiran rekaan sahaja. Sesiapa yang mempunyai pautan boleh melihat semua kempen dalam demo ini.',
  'Pet name':'Nama haiwan',
  'Weekly care item':'Keperluan penjagaan mingguan',
  'Weekly need (RM)':'Kos mingguan (RM)',
  'Fictional issuer and bill reference':'Rujukan pengeluar dan bil rekaan',
  'Animal':'Haiwan',
  'Cat':'Kucing',
  'Dog':'Anjing',
  'Mark urgent':'Tandakan sebagai mendesak',
  'Create checked campaign':'Cipta kempen yang telah disemak',
  'Fictional cases · Stored locally':'Kes rekaan · Disimpan pada komputer ini',
  'Fictional cases · Temporary campaigns':'Kes rekaan · Kempen sementara',
  'Independent planner demo ↗':'Demo perancang berasingan (bahasa Inggeris) ↗',
  'Sponsor budget lab ↗':'Makmal dana penaja (bahasa Inggeris) ↗',
  'Shelter reserve · independent of checkout':'Rizab pusat perlindungan · berasingan daripada sumbangan',
  'Plan the next care reserve for this room':'Rancang rizab penjagaan seterusnya untuk demo ini',
  'Use the recorded intake fields for open, recently checked requests. One animal per request. Saving intake never changes a care gap or moves money.':
    'Gunakan maklumat kemasukan bagi permohonan terbuka yang baru disemak. Seekor haiwan bagi setiap permohonan. Menyimpan maklumat tidak mengubah baki atau memindahkan wang.',
  'Age in months':'Umur dalam bulan','Sex':'Jantina','Choose':'Pilih','Male':'Jantan','Female':'Betina','Mixed':'Campuran',
  'Adult size':'Saiz dewasa','Small':'Kecil','Medium':'Sederhana','Large':'Besar','Extra large':'Sangat besar',
  'Fur length':'Panjang bulu','Short':'Pendek','Long':'Panjang','Vaccinated':'Divaksin',
  'Yes':'Ya','No':'Tidak','Unknown':'Tidak diketahui','Dewormed':'Diberi ubat cacing',
  'Sterilized':'Dimandulkan','Health':'Kesihatan','Healthy':'Sihat','Minor issue':'Masalah ringan','Serious issue':'Masalah serius',
  'Save intake for this request':'Simpan maklumat kemasukan untuk permohonan ini',
  'Weekly planning cost per listing (RM)':'Kos perancangan mingguan setiap haiwan (RM)',
  'Reserve method':'Kaedah rizab','Boosted trees':'Model pokok berperingkat','Age and species rule':'Peraturan umur dan spesies',
  'Save fictional sponsor draft':'Simpan draf penaja rekaan',
  'Historical waiting-time proxy. Shelter staff decide urgency and verify actual costs. A sponsor draft does not commit the shared budget.':
    'Anggaran tempoh menunggu berdasarkan data sejarah. Kakitangan menentukan keutamaan dan menyemak kos sebenar. Draf penaja tidak mengikat dana bersama.'
}
const errors = {
  'Review limit reached. Try again in one minute.':'Had semakan dicapai. Cuba lagi dalam satu minit.',
  'This open request already exists. Check the campaign list.':'Permohonan ini masih dibuka. Semak senarai kempen.',
  'This bill reference is already in the room.':'Rujukan bil ini sudah ada dalam demo.',
  'Enter a fictional issuer and bill reference (2–60 characters).':'Masukkan rujukan pengeluar dan bil rekaan (2–60 aksara).',
  'The original bill reference cannot be changed.':'Rujukan bil asal tidak boleh diubah.',
  'Enter valid intake fields for one animal.':'Masukkan maklumat kemasukan yang sah untuk seekor haiwan.',
  'Enter a valid weekly care cost.':'Masukkan kos penjagaan mingguan yang sah.',
  'This room has reached its simulated storage limit.':'Demo ini telah mencapai had penyimpanan simulasi.',
  'The funding details changed. Review a new quote before confirming.':'Butiran dana telah berubah. Semak semula jumlah sebelum mengesahkan.',
  'No verified, open need remains for this request.':'Tiada lagi keperluan yang disahkan dan masih dibuka untuk permohonan ini.',
  'The gift exceeds the remaining need. Enter a smaller amount.':'Sumbangan melebihi baki keperluan. Masukkan jumlah yang lebih kecil.',
  'Use a positive amount up to RM999999.99 in whole sen.':'Masukkan jumlah antara RM0.01 hingga RM999999.99.',
  'Enter a positive RM amount with up to six digits and two decimal places.':'Masukkan jumlah RM positif sehingga enam digit dan dua tempat perpuluhan.',
  'Enter a short name and care item.':'Masukkan nama ringkas dan keperluan penjagaan.',
  'Only the shelter browser can manage requests.':'Hanya pelayar pusat perlindungan boleh mengurus permohonan.',
  'Only the shelter computer can manage campaigns.':'Hanya komputer pusat perlindungan boleh mengurus kempen.',
  'This demo room has reached 50 requests.':'Demo ini telah mencapai had 50 permohonan.',
  'Choose a valid pet and priority.':'Pilih haiwan dan keutamaan yang sah.',
  'Choose a gift from this browser.':'Pilih sumbangan daripada pelayar ini.',
  'Missing gift reference.':'Rujukan sumbangan tiada.',
  'This request does not exist.':'Permohonan ini tidak ditemui.',
  'This request is closed.':'Permohonan ini telah ditutup.',
  'This room has reached its simulated gift limit.':'Had simulasi sumbangan telah dicapai.',
  'Review the target and amount only.':'Semak penerima dan jumlah sahaja.',
  'This room does not exist. Check the link.':'Demo ini tidak ditemui. Semak pautan.',
  'This demo has expired.':'Tempoh demo ini telah tamat.',
  'Campaign not found. Check the link with the shelter.':'Kempen tidak ditemui. Semak pautan dengan pusat perlindungan.',
  'Invalid campaign link. Ask the shelter for a new link.':'Pautan kempen tidak sah. Minta pautan baharu daripada pusat perlindungan.',
  'Check the link.':'Semak pautan.',
  'Check the room or action.':'Semak pautan kempen.',
  'This campaign is unavailable.':'Kempen ini tidak tersedia.'
}
const language = $('language')
try { if (localStorage.getItem('caregap-language') === 'ms') language.value = 'ms' } catch {}
const t = (english,malay) => language.value === 'ms' ? malay : english
const template = []
const walker = document.createTreeWalker(document, NodeFilter.SHOW_TEXT)
while (walker.nextNode()) {
  const node = walker.currentNode
  const original = node.data
  const key = original.trim()
  if (Object.hasOwn(captions,key))
    template.push(()=>{node.data = t(original,original.replace(key,captions[key]))})
}
for (const node of document.querySelectorAll('[aria-label], [alt]')) {
  const attr = node.hasAttribute('alt') ? 'alt' : 'aria-label'
  const key = node.getAttribute(attr)
  if (Object.hasOwn(captions,key)) template.push(()=>node.setAttribute(attr,t(key,captions[key])))
}
function translate() {
  document.documentElement.lang = t('en','ms-MY')
  for (const update of template) update()
}
translate()
const purpose = pet => t(pet.reason, ({
  milo:'Makanan anak kucing', luna:'Lawatan susulan', bean:'Makanan dan alas tidur'
})[pet.id] || pet.reason)
function errorText(message) {
  const suffix = ' Check your receipts before reviewing another gift.'
  const original = message.endsWith(suffix) ? message.slice(0,-suffix.length) : message
  const translated = errors[original] || 'Permintaan gagal. Muat semula dan semak resit sebelum mencuba lagi.'
  return t(message,translated + (original !== message && errors[original] ? ' Semak resit sebelum membuat sumbangan lain.' : ''))
}
let currentState, lastError
language.onchange = () => {
  try { localStorage.setItem('caregap-language',language.value) } catch {}
  translate()
  if (currentState) {
    const quote = pending
    render(currentState)
    if (quote) showReview(quote,false)
  }
  say('notice','')
  if (lastError) say('error',errorText(lastError))
}


function sen(raw) {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0)
    throw Error('Enter a positive RM amount with up to six digits and two decimal places.')
  return Math.round(Number(raw) * 100)
}

async function request(action = '', data) {
  const response = await fetch(api + action, data ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  } : {cache:'no-store', headers:{'X-CareGap-Pet':target}})
  const result = await response.json()
  if (!response.ok) {
    const error = Error(result.error || 'This campaign is unavailable.')
    error.status = response.status
    throw error
  }
  return result
}

function notify(id, message) {
  say(id, message)
  $(id).focus()
}

async function run(task) {
  if (busy) return
  busy = true
  language.disabled = true
  lastError = null
  say('error', '')
  say('notice', '')
  document.querySelector('main').setAttribute('aria-busy', 'true')
  try {
    await task()
  } catch (error) {
    lastError = error.message
    notify('error',errorText(lastError))
  } finally {
    busy = false
    language.disabled = false
    document.querySelector('main').removeAttribute('aria-busy')
  }
}

function allocationRows(quote) {
  return quote.allocations.map((a,i)=>{
    const pet=currentState.cases.find(c=>c.id===a.id)
    const row=document.createElement('div')
    row.className='allocation-row'
    const heading=document.createElement('strong')
    heading.textContent=(pet?.name||a.id)+' · '+money(a.amount)
    const details=document.createElement('small')
    const match=quote.sponsorShares[i]
    const item=pet&&pet.reason===quote.purposes[i]?purpose(pet):quote.purposes[i]
    details.textContent=item+' · '+money(a.amount-match)+t(' gift + ',' sumbangan + ')+money(match)+t(' sponsor',' penaja')
    row.append(heading,details)
    return row
  })
}
function receiptRow(receipt, pet) {
  const row = document.createElement('div')
  row.className = 'row'
  const text = document.createElement('p')
  text.textContent = receipt.id + ' · ' + (receipt.target==='pool'?t('Shared fund','Dana bersama'):purpose(pet)) + ' · ' + money(receipt.amount) +
    t(' gift + ',' sumbangan + ') + money(receipt.match) + t(' sponsor',' penaja') +
    (receipt.period ? ' · '+receipt.period : '') +
    (receipt.refunded ? t(' · Refunded',' · Dikembalikan') : '')
  row.append(text)
  if(receipt.target==='pool') {
    const lines=document.createElement('div')
    lines.className='stack'
    lines.append(...allocationRows(receipt))
    row.append(lines)
  }
  if (!receipt.refunded) {
    const refund = document.createElement('button')
    refund.textContent = t('Refund ','Pulangkan ') + receipt.id
    refund.dataset.refund = receipt.id
    refund.onclick = () => change('refund', {id:receipt.id}, receipt.id + t(' refunded. Gift and match reversed.',' telah dipulangkan. Sumbangan dan dana penaja dikembalikan.'))
    row.append(refund)
  }
  return row
}

function render(state) {
  const pet = state.cases.find(c => c.id === target)
  if (!pet || state.room !== room) {
    $('campaign').hidden = true
    throw Error('Campaign not found. Check the link with the shelter.')
  }
  currentState = state
  pending = null
  const remaining = pet.need - pet.funded
  const paused = pet.closed ? t('Closed','Ditutup') : pet.ageDays > 7 ? t('Check expired','Semakan tamat tempoh') : !remaining ? t('Funded','Dana mencukupi') : ''
  document.title = pet.name + ' · CareGap'
  say('role', state.owner ? t('Shelter view','Paparan pusat perlindungan') : t('Donor view','Paparan penyumbang'))
  $('pets').replaceChildren(...state.cases.map(c => {
    const a = document.createElement('a')
    a.href = link(room, c.id)
    a.textContent = c.name
    if (c.id === target) a.setAttribute('aria-current', 'page')
    return a
  }))
  // The only markup comes from the bundled illustration, never from user input.
  $('picture').innerHTML = portrait(pet.Type === 1 ? 'dog' : pet.id === 'bean' ? 'bean' : 'cat', true)
  say('name', pet.name)
  say('reason', purpose(pet))
  say('status', paused || (pet.urgent ? t('Urgent','Mendesak') : t('Open','Dibuka')))
  say('remaining', money(remaining) + (paused && remaining ? t(' uncovered',' belum dibiayai') : t(' left',' lagi diperlukan')))
  say('funded', money(pet.funded) + t(' of ',' daripada ') + money(pet.need) + t(' covered',' telah dikumpulkan'))
  $('progress').max = pet.need
  $('progress').value = pet.funded
  say('checked', t('Shelter check · ','Semakan pusat perlindungan · ') +
    (pet.ageDays === 0 ? t('today','hari ini') : pet.ageDays === 1 ? t('yesterday','semalam') : pet.ageDays + t(' days ago',' hari lalu')))
  say('recipient', pet.name)
  say('sponsor', money(state.sponsor) + (state.period
    ? t(' left across this sponsor’s campaigns in ',' baki untuk semua kempen penaja ini pada ') + state.period
    : t(' sponsor funds left across all campaigns in this demo.',' baki dana penaja untuk semua kempen dalam demo ini.')))
  $('give').hidden = !!paused
  suggestAmount()
  $('paused').hidden = !paused
  say('paused', paused + t('. This campaign cannot accept gifts.','. Kempen ini tidak dapat menerima sumbangan.'))
  $('offer').hidden = true
  $('link').value = (state.shareOrigin || location.origin) + link(room, target)
  if (state.qr) $('qr').src = state.qr
  $('qr').hidden = !state.owner || !state.shareOrigin || !$('qr').hasAttribute('src')
  say('copyNote', state.hosted
    ? t('Share this campaign link. The demo expires seven days after creation.','Kongsi pautan kempen ini. Demo tamat tujuh hari selepas dicipta.')
    : state.shareOrigin
    ? t('Use the same trusted Wi-Fi. This link expires when the server stops.','Gunakan Wi-Fi dipercayai yang sama. Pautan tamat apabila pelayan dihentikan.')
    : t('Open in another browser on this computer while the local server is running.','Buka dalam pelayar lain pada komputer ini semasa pelayan tempatan berjalan.'))
  $('tools').hidden = !state.owner
  say('manage', t('Manage ','Urus kempen ') + pet.name)
  $('verify').disabled = $('close').disabled = pet.closed
  if (state.owner) {
    const {opening, donor, match, active, reversed} = pet.support
    say('breakdown', money(opening) + t(' already covered + ',' dana asal + ') + money(donor) +
      t(' in gifts + ',' sumbangan + ') + money(match) + t(' in matches = ',' padanan penaja = ') + money(pet.funded))
    say('counts', t('Current gifts · ','Sumbangan aktif · ') + active + t('   /   Refunded · ','   /   Dikembalikan · ') + reversed)
    $('current-bill').value=pet.billRef||''
    $('current-bill').readOnly=!!pet.billRef
    $('current-bill').disabled=pet.closed
    renderPlan(pet)
  }
  $('planning').hidden=!state.owner
  const receipts = state.receipts.filter(r => r.target === target || r.target==='pool')
  $('history').hidden = !receipts.length
  $('receipts').replaceChildren(...receipts.reverse().map(r => receiptRow(r, pet)))
  $('campaign').hidden = false
}

let proposal
function renderPlan(pet) {
  say('intake-title',t('Intake for ','Maklumat kemasukan untuk ')+pet.name)
  $('intake-form').hidden=pet.closed
  for(const name of Object.keys(RoomIntake.bounds)) {
    $('intake-form').elements[name].value=pet.intake?.[name]??''
  }
  calculatePlan()
}
function calculatePlan() {
  if(!currentState?.owner)return
  proposal=null
  $('save-plan').disabled=true
  $('plan-list').replaceChildren()
  say('plan-error','')
  try {
    const raw=$('plan-cost').value.trim()
    if(!/^\d{1,6}(\.\d{1,2})?$/.test(raw))throw Error('Enter a valid weekly care cost.')
    const weekly=Math.round(Number(raw)*100),model=$('plan-method').value==='trees'
    const result=RoomIntake.plan(currentState.cases,weekly,model,forecast)
    say('plan-reserve',money(result.estimate)+(result.missing?t(' · Partial estimate',' · Anggaran separa'):t(' projected reserve',' rizab dianggarkan')))
    say('plan-count',result.count.toFixed(2)+t(' expected still waiting out of ',' dijangka masih menunggu daripada ')+result.included.length+
      t(' with intake. Missing intake: ',' dengan maklumat kemasukan. Maklumat tiada: ')+result.missing)
    for(const c of result.included) {
      const row=document.createElement('p')
      row.textContent=c.name+' · '+(100*c.probability).toFixed(1)+'% '+t('trees','model pokok')+' · '+(100*c.baseline).toFixed(1)+'% '+t('rule','peraturan')
      $('plan-list').append(row)
    }
    say('plan-sponsor',result.complete
      ? t('Draft sponsor limit: ','Had penaja draf: ')+money(result.cap)+t(' (half of reserve, rounded down).',' (separuh rizab, dibundarkan ke bawah).')
      : t('Complete intake for all eligible requests before drafting a limit.','Lengkapkan maklumat bagi semua permohonan yang layak sebelum membuat draf had.'))
    if(result.complete&&result.cap>0) {
      proposal={weekly,method:$('plan-method').value,result}
      $('save-plan').disabled=false
    }
  } catch(error) {
    say('plan-reserve','')
    say('plan-count','')
    say('plan-sponsor','')
    say('plan-error',errorText(error.message))
  }
}
for(const id of ['plan-cost','plan-method'])$(id).oninput=calculatePlan
$('intake-form').onsubmit=event=>{
  event.preventDefault()
  const values={}
  for(const name of Object.keys(RoomIntake.bounds)){
    const raw=event.target.elements[name].value
    values[name]=raw===''?null:Number(raw)
  }
  change('intake',{target,intake:values},t('Intake saved. No funding changed.','Maklumat disimpan. Dana tidak berubah.'))
}
$('save-plan').onclick=()=>{
  if(!proposal)return
  const {weekly,method,result}=proposal
  const lines=['CareGap · Fictional sponsor draft','No commitment or payment.',
    'Reserve method: '+method,'Weekly cost: '+money(weekly),
    'Expected count: '+result.count.toFixed(3)+' of '+result.included.length,
    'Projected reserve: '+money(result.estimate),'Proposed cap: '+money(result.cap),
    'Balance now: '+money(currentState.sponsor)+' (unchanged)',
    'Verify eligible needs again before collecting.']
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url;a.download='CareGap-sponsor-draft.txt';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}

function change(action, data, message) {
  run(async () => {
    render(await request('/' + action, data))
    notify('notice', message)
  })
}

function suggestAmount() {
  if(!currentState)return
  const pooled=$('gift-target').value==='pool'
  const pet=currentState.cases.find(c=>c.id===target)
  say('recipient',pooled?t('the shared fund','dana bersama'):pet?.name||'')
  const available=currentState.cases.filter(c=>(pooled||c.id===target)&&!c.closed&&c.ageDays<=7)
    .reduce((sum,c)=>sum+Math.max(c.need-c.funded,0),0)
  const maximum=Math.min(available,99999999)
  say('gift-limit',t('Verified open need: ','Baki keperluan disahkan: ')+money(available))
  let amount
  try{amount=sen($('amount').value)}catch{}
  $('use-remaining').hidden=!(maximum>0&&amount>maximum)
  say('use-remaining',t('Choose a smaller gift of ','Pilih sumbangan lebih kecil sebanyak ')+money(maximum))
  $('use-remaining').onclick=()=>{
    $('amount').value=(maximum/100).toFixed(2)
    suggestAmount()
    $('amount').focus()
  }
}
$('gift-target').onchange=suggestAmount
$('amount').oninput=suggestAmount

$('start').onclick = () => run(async () => {
  const state = await request('', {})
  location.assign(link(state.room, state.pet))
})
$('add').onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const form = new FormData(event.target)
    const state = await request('/add', {
      name:form.get('name').trim(), reason:form.get('reason').trim(),
      billRef:form.get('billRef').trim(),need:sen(form.get('need')), Type:Number(form.get('Type')), urgent:form.has('urgent')
    })
    location.assign(link(room, state.pet))
  })
}
$('close').onclick = () => change('close', {target}, t('Campaign closed. This link still shows its final status.','Kempen ditutup. Pautan ini masih menunjukkan status terakhir kempen.'))
$('verify').onclick = () => change('verify', {target,billRef:$('current-bill').value}, t('Care need checked today.','Keperluan penjagaan telah disemak hari ini.'))
$('refresh').onclick = () => run(async () => {
  render(await request())
  notify('notice', t('Balances refreshed. Review any gift again before confirming.','Baki dikemas kini. Semak semula sumbangan sebelum mengesahkan.'))
})
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('link').value)
    const copied = t('Link copied. ','Pautan disalin. ')
    if (!$('copyNote').textContent.startsWith(copied)) say('copyNote',copied + $('copyNote').textContent)
  } catch {
    $('link').select()
    say('copyNote', t('Select Copy from your browser menu to copy this link.','Pilih Salin daripada menu pelayar untuk menyalin pautan ini.'))
  }
}
$('give').onsubmit = event => {
  event.preventDefault()
  run(async () => {
    let state
    try {
      state = await request('/review', {target:$('gift-target').value==='pool'?'pool':target, amount:sen($('amount').value)})
    } catch (error) {
      // The campaign can also close before the donor reaches the review step.
      if (error.status === 409) render(await request())
      throw error
    }
    render(state)
    showReview({...state.quote,revision:state.revision},true)
  })
}
function showReview(quote,focus) {
  pending = quote
  const {amount, match} = quote
  const balance = quote.period ? ' ' + money(quote.availableSen) +
    t(' available across linked campaigns at review · ',' tersedia untuk kempen berkaitan semasa semakan · ') + quote.period +
    t(' · Expires at ',' · Tamat pada ') + new Date(quote.expiresAt).toLocaleTimeString('en-GB',{
      timeZone:'Asia/Kuala_Lumpur',hour12:false
    }) + t(' Malaysia time.',' waktu Malaysia.') : ''
  say('terms',money(amount) + t(' from you + ',' daripada anda + ') + money(match) + t(' from the sponsor.',' daripada penaja.') + balance)
  const pooled=quote.target==='pool'
  say('recipient',pooled?t('the shared fund','dana bersama'):$('name').textContent)
  say('total',money(amount + match) + t(' for ',' untuk ') + (pooled?t('the shared fund','dana bersama'):$('name').textContent + ' · ' + $('reason').textContent))
  $('allocations').hidden=!pooled
  $('allocations').replaceChildren(...(pooled?allocationRows(quote):[]))
  $('give').hidden = true
  $('offer').hidden = false
  if (focus) $('reviewTitle').focus()
}
$('edit').onclick = () => {
  if (busy) return
  pending = null
  $('offer').hidden = true
  $('give').hidden = false
  $('amount').focus()
}
$('confirm').onclick = () => run(async () => {
  if (!pending) return
  try {
    const {target,amount,match,revision,requestId}=pending
    const state = await request('/gift', {target,amount,match,revision,requestId})
    render(state)
    notify('notice', t('Simulated gift recorded · ','Simulasi sumbangan direkodkan · ') + state.receipt.id + ' · ' +
      money(state.receipt.amount) + t(' gift + ',' sumbangan + ') + money(state.receipt.match) + t(' sponsor.',' penaja.'))
  } catch (error) {
    // Invalidate the quote even if a follow-up refresh fails.
    pending = null
    $('offer').hidden = true
    try { render(await request()) }
    catch { throw Error('Unable to verify the gift. Refresh and check your receipts before trying again.') }
    throw Error(error.message + ' Check your receipts before reviewing another gift.')
  }
})

if (location.pathname === '/') {
  $('sample').innerHTML = portrait('cat', true)
  $('welcome').hidden = false
} else if (route) {
  run(async () => {
    say('notice', t('Loading campaign...','Memuatkan kempen...'))
    try { render(await request()) }
    finally { say('notice', '') }
  })
} else {
  lastError = 'Invalid campaign link. Ask the shelter for a new link.'
  notify('error',errorText(lastError))
}
