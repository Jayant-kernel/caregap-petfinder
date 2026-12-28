import {DurableObject} from 'cloudflare:workers'
import rooms from '../rooms.cjs'
import encoder from 'qrcode-generator'
import html from '../index.html'
import css from '../ui.css'
import ui from '../ui.js?text'
import intake from '../intake.js?text'
import budgetHelper from '../budget-assets.cjs'
import budgetHtml from '../../funding-lab/index.html'
import art from '../../demo/art.js?text'
import planner from '../../demo/index.html'
import app from '../../demo/app.js?text'
import model from '../../demo/model.js?text'
import predict from '../../demo/predict.js?text'
import funds from '../../demo/funds.js?text'
import style from '../../demo/style.css'

const {idPattern,InputError,runRoom} = rooms
const files = new Map([
  ['/ui.css',css],['/ui.js',ui],['/intake.js',intake],['/demo/index.html',planner],['/demo/art.js',art],
  ['/demo/app.js',app],['/demo/model.js',model],['/demo/predict.js',predict],
  ['/demo/funds.js',funds],['/demo/style.css',style]
])
for(const [name,asset] of budgetHelper.budgetAssets(budgetHtml))files.set(name,asset)
const page = html.replace('Local demo','Shared demo').replace('Stored locally','Temporary campaigns')
  .replace('on the same Wi-Fi','in another browser')
  .replace('Each demo starts fresh. Save a campaign link to return to it in this browser.',
    'Use fictional details only. Each demo lasts seven days. Anyone with a link can view the campaigns.')
const headers = {
  'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'"
}
const json = (data,status=200)=>Response.json(data,{status,headers})
const fail = (message,status)=>json({error:message},status)
const day = 86400000
const maxAge = 7*day

async function parse(request) {
  if (request.headers.get('content-type')?.split(';')[0]!=='application/json')
    throw new InputError(415,'Send JSON only.')
  const reader = request.body?.getReader()
  if (!reader) throw new InputError(400,'Expected a JSON object.')
  const bytes = new Uint8Array(4096)
  let used = 0
  for (;;) {
    const {value,done} = await reader.read()
    if (done) break
    if (used+value.length>bytes.length) throw new InputError(413,'Request too large.')
    bytes.set(value,used)
    used+=value.length
  }
  try {
    const data = JSON.parse(new TextDecoder().decode(bytes.subarray(0,used)))
    if (data && typeof data==='object' && !Array.isArray(data)) return data
  } catch {}
  throw new InputError(400,'Expected a JSON object.')
}

export default {
  async fetch(request,env) {
    const {origin,pathname} = new URL(request.url)
    if (!origin.startsWith('https://')) return fail('Use HTTPS.',403)
    if (request.method==='GET') {
      const isPage = pathname==='/' || /^\/r\/[a-z0-9-]+\/[a-z0-9-]+$/.test(pathname)
      if (isPage || files.has(pathname)) {
        const type = isPage || pathname.endsWith('.html') ? 'text/html' :
          pathname.endsWith('.css') ? 'text/css' : 'text/javascript'
        return new Response(isPage?page:files.get(pathname),{headers:{...headers,'Content-Type':type+'; charset=utf-8'}})
      }
    }
    const route = pathname.match(/^\/api\/rooms(?:\/([a-z0-9-]+)(?:\/([a-z]+))?)?$/)
    if (!route || (route[1] && !idPattern.test(route[1]))) return fail('Check the link.',404)
    const action = !route[1]?'start':route[2]||'read'
    if (!['read','start','add','verify','close','intake','review','gift','refund'].includes(action))
      return fail('Check the action.',404)
    if (request.method!==(action==='read'?'GET':'POST')) return fail('Wrong method.',405)
    if (request.method==='POST' && request.headers.get('origin')!==origin) return fail('Check the origin.',403)
    const key = '__Host-caregap'
    let client = request.headers.get('cookie')?.split(/;\s*/).find(x=>x.startsWith(key+'='))?.slice(key.length+1)
    const fresh = !client || !idPattern.test(client)
    if (fresh) client = crypto.randomUUID()
    const id = route[1] || crypto.randomUUID()
    try {
      const data = action==='read'?{}:await parse(request)
      const stub = env.ROOMS.get(env.ROOMS.idFromName(id))
      const response = await stub.fetch('https://room.internal/',{method:'POST',body:JSON.stringify({
        id,client,action,data,origin,pet:request.headers.get('x-caregap-pet')
      })})
      const result = new Response(response.body,response)
      if (fresh) result.headers.set('Set-Cookie',key+'='+client+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=604800')
      return result
    } catch (e) {
      if (e instanceof InputError) return fail(e.message,e.status)
      return fail('Service unavailable. Check receipts before retrying.',503)
    }
  }
}

export class Campaign extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env)
    const sql = ctx.storage.sql
    sql.exec('CREATE TABLE IF NOT EXISTS room (id TEXT PRIMARY KEY, body TEXT, expires INTEGER)')
    this.store = {
      select:{get:id=>sql.exec('SELECT body,expires FROM room WHERE id=?',id).toArray()[0]},
      insert:{run:(id,body)=>sql.exec('INSERT INTO room VALUES (?,?,?)',id,body,Date.now()+maxAge)},
      update:{run:(body,id)=>sql.exec('UPDATE room SET body=? WHERE id=?',body,id)}
    }
  }
  async alarm() {
    this.ctx.storage.sql.exec('DELETE FROM room')
  }
  async fetch(request) {
    const {id,client,action,data,origin,pet} = await request.json()
    try {
      const now = Date.now()
      const row = this.store.select.get(id)
      if (row && row.expires<=now) return fail('This demo has expired.',410)
      if (action==='start') await this.ctx.storage.setAlarm(now+maxAge)
      const state = this.ctx.storage.transactionSync(()=>runRoom(this.store,now,id,client,action,data))
      state.shareOrigin = origin
      state.hosted = true
      if (state.owner && action==='read' && state.cases.some(c=>c.id===pet)) {
        const qr = encoder(0,'M')
        qr.addData(origin+'/r/'+id+'/'+pet)
        qr.make()
        state.qr = 'data:image/svg+xml;base64,'+btoa(qr.createSvgTag(6,24))
      }
      return json(state)
    } catch(e) {
      if (e instanceof InputError) return fail(e.message,e.status)
      return fail('Unable to verify the balance. Check receipts before retrying.',503)
    }
  }
}
