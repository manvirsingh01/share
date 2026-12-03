import * as cloud from './cloud.mjs'
import {createHash, randomBytes, randomInt} from 'node:crypto'

const state = globalThis.localdropAccounts ??= {codes:new Map(), sessions:new Map(), requests:new Map(), messages:new Map()}
export const roomKey = email => createHash('sha256').update(email).digest('hex')
export function session(req) {
  if(cloud.hosted)return cloud.lookup(req.cookies.localdrop)

  const token = req.cookies.localdrop
  const entry = state.sessions.get(token)
  if (entry?.expires > Date.now()) return entry
  state.sessions.delete(token)
}
export function newCode(email, ip) {
  if(cloud.hosted)return cloud.issue(email,ip)

  const now = Date.now()
  for (const map of [state.codes,state.requests,state.sessions]) {
    for (const [key,value] of map) if (value.expires <= now) map.delete(key)
  }
  const attempts = state.requests.get(ip) ?? {count:0,expires:now+600000}
  if (attempts.count >= 20 || state.codes.get(email)?.sent > now-60000) return
  attempts.count++
  state.requests.set(ip,attempts)
  const code = String(randomInt(1000000)).padStart(6,'0')
  state.codes.set(email,{code,sent:now,expires:now+600000,tries:0})
  return code
}
export function verify(email,code) {
  if(cloud.hosted)return cloud.redeem(email,code)

  const entry=state.codes.get(email)
  if (!entry || entry.expires<=Date.now() || ++entry.tries>5 || entry.code!==code) return
  state.codes.delete(email)
  const token=randomBytes(32).toString('hex')
  state.sessions.set(token,{email,device:'Device '+token.slice(0,4).toUpperCase(),expires:Date.now()+86400000})
  return token
}
export function signOut(req) {
  if(cloud.hosted)return cloud.revoke(req.cookies.localdrop)
state.sessions.delete(req.cookies.localdrop)}
export function chat(email,message) {
  if(cloud.hosted)return cloud.messages(email,message)

  const messages=state.messages.get(email) ?? []
  if(message) {
    messages.push(message)
    if(messages.length>100) messages.shift()
    state.messages.set(email,messages)
  }
  return messages
}
