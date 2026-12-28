'use strict'
const http = require('node:http')
const {isIPv4} = require('node:net')
const {networkInterfaces} = require('node:os')
const {randomUUID} = require('node:crypto')
const {mkdirSync, readFileSync} = require('node:fs')
const {join} = require('node:path')
const {openRooms, InputError, idPattern} = require('./rooms.cjs')
const {budgetAssets} = require('./budget-assets.cjs')
const budget = budgetAssets(readFileSync(join(__dirname,'../funding-lab/index.html'),'utf8'))

const files = new Map([['/', 'index.html'], ['/ui.js','ui.js'], ['/ui.css','ui.css'],['/intake.js','intake.js']])
for (const file of ['index.html','app.js','art.js','style.css','model.js','predict.js','funds.js']) {
  files.set('/demo/'+file, '../demo/'+file)
}
const types = {html:'text/html', js:'text/javascript', css:'text/css'}
const actions = new Set(['add','close','verify','intake','review','gift','refund'])
async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw new InputError(415,'Send JSON only.')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 4096) throw new InputError(413,'Request too large.')
    chunks.push(chunk)
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString())
    if (data && typeof data==='object' && !Array.isArray(data)) return data
  } catch {}
  throw new InputError(400,'Expected a JSON object.')
}

function qrImage(url) {
  const qr = require('qrcode-generator')(0,'M')
  qr.addData(url)
  qr.make()
  return 'data:image/svg+xml;base64,'+Buffer.from(qr.createSvgTag(6,24)).toString('base64')
}

async function start({port=0, file=':memory:', now=Date.now, lan, sponsorApprover, afterReserve}={}) {
  if (lan && (!isIPv4(lan) || !/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|127\.0\.0\.2$)/.test(lan)))
    throw new Error('Choose a private IPv4 address.')
  if (lan && file!==':memory:') throw new Error('Wi-Fi demos need a fresh in-memory room.')
  const rooms = openRooms(file, now, {sponsorApprover, afterReserve})
  let url, lanUrl
  const servers = []
  async function handle(req,res) {
    const remote = req.socket.localAddress===lan
    const origin = remote ? lanUrl : url
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; object-src 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'")
    function json(status, data) {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(data))
    }
    try {
      if ('http://'+req.headers.host!==origin || (req.method==='POST' && req.headers.origin!==origin))
        throw new InputError(403,'Use the local CareGap address.')
      const path = req.url.split('?')[0]
      if (remote && path==='/') throw new InputError(403,'Open the campaign link from the shelter.')
      const page = /^\/r\/[a-z0-9-]+\/[a-z0-9-]+$/.test(path)
      if (req.method==='GET' && budget.has(path)) {
        res.writeHead(200,{'Content-Type':types[path.split('.').pop()]+'; charset=utf-8'})
        res.end(budget.get(path))
        return
      }
      if (req.method==='GET' && (page || files.has(path))) {
        const name = page ? 'index.html' : files.get(path)
        const content = readFileSync(join(__dirname,name))
        res.writeHead(200,{'Content-Type':types[name.split('.').pop()]+'; charset=utf-8'})
        res.end(content)
        return
      }
      const route = path.match(/^\/api\/rooms(?:\/([a-z0-9-]+)(?:\/([a-z]+))?)?$/)
      if (!route) throw new InputError(404,'Check the campaign link.')
      const [, id, command] = route
      const action = !id ? 'start' : command || 'read'
      if ((id && !idPattern.test(id)) || (command && !actions.has(command)))
        throw new InputError(404,'Check the room or action.')
      if (req.method!==(action==='read'?'GET':'POST')) throw new InputError(405,'Wrong method.')
      if (remote && !['read','review','gift','refund'].includes(action))
        throw new InputError(403,'Only the shelter computer can manage campaigns.')
      const data = action==='read' ? {} : await body(req)
      // Keep owner and donor identity out of share URLs and API responses.
      const cookie = (remote?'caregap_donor_':'caregap_')+req.socket.localPort
      let client = req.headers.cookie?.split(/;\s*/).find(v=>v.startsWith(cookie+'='))?.slice(cookie.length+1)
      if (!client || !idPattern.test(client)) {
        client = randomUUID()
        res.setHeader('Set-Cookie',cookie+'='+client+'; HttpOnly; Path=/api/rooms; SameSite=Strict; Max-Age=2592000')
      }
      const state = rooms.run(id,client,action,data)
      if (lanUrl) {
        state.shareOrigin = lanUrl
        if (state.owner && action==='read') {
          const pet = state.cases.find(c=>c.id===req.headers['x-caregap-pet'])
          if (pet) state.qr = qrImage(lanUrl+'/r/'+id+'/'+pet.id)
        }
      }
      json(200,state)
    } catch (error) {
      if (error instanceof InputError) json(error.status,{error:error.message})
      else {
        console.error(error)
        json(500,{error:'Could not complete the request. Refresh to check your receipts.'})
      }
    }
  }
  async function listen(address, port) {
    const server = http.createServer(handle)
    await new Promise((resolve,reject)=>{
      server.once('error',reject)
      server.listen(port,address,resolve)
    })
    servers.push(server)
    return 'http://'+address+':'+server.address().port
  }
  async function close() {
    await Promise.all(servers.map(server=>new Promise(resolve=>{
      server.close(resolve)
      server.closeAllConnections()
    })))
    rooms.close()
  }
  try {
    url = await listen('127.0.0.1',port)
    if (lan) lanUrl = await listen(lan,port)
    return {url,lanUrl,close, createLinked:rooms.createLinked, approve:rooms.approve, report:rooms.report}
  } catch (error) {
    await close()
    throw error
  }
}

if (require.main===module) {
  const linked = process.argv[2]==='--linked' && process.argv.length===3
  const lan = process.argv[2]==='--wifi' ? process.argv[3] : undefined
  if (!linked && process.argv.length>2 && (!lan || !Object.values(networkInterfaces()).flat().some(i=>!i.internal && i.address===lan)))
    throw new Error('Use --linked or --wifi followed by the private IPv4 address of this computer.')
  const file = lan || linked ? ':memory:' : join(__dirname,'data','rooms.sqlite')
  if (!lan && !linked) mkdirSync(join(__dirname,'data'), {recursive:true})
  start({port:4173,file,lan,sponsorApprover:linked ? 'demo-approver' : undefined})
    .then(host=>{
      if (linked) {
        const sponsorId = 'demo-sponsor'
        const first = host.createLinked(randomUUID(),sponsorId)
        const second = host.createLinked(randomUUID(),sponsorId)
        host.approve({sponsorId, period:second.period, approvalId:'demo-approval', capSen:600})
        console.log('Two fictional shelters share RM6 for '+second.period+'. Links expire when stopped.')
        for (const {room} of [first,second]) console.log(host.url+'/r/'+room+'/luna')
        return
      }
      console.log('Open the shelter at '+host.url+' (Ctrl+C to stop)')
      if (lan) console.log('Wi-Fi session. Use fictional details. Rooms expire when stopped.')
    })
    .catch(error=>{console.error(error.message); process.exitCode=1})
}
module.exports = {start}
