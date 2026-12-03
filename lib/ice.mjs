import {createHmac,randomUUID} from 'node:crypto'

export function iceServers(env=process.env,now=Date.now()){
  const servers=[{urls:'stun:stun.l.google.com:19302'}]
  const urls=(env.TURN_URLS||'').split(',').map(url=>url.trim()).filter(Boolean)
  if(!urls.length || !env.TURN_SHARED_SECRET)return servers
  if(urls.some(url=>!/^turns?:[^\s]+$/.test(url)))throw Error('Invalid TURN_URLS')
  const username=Math.floor(now/1000)+3600+':'+randomUUID()
  const credential=createHmac('sha1',env.TURN_SHARED_SECRET).update(username).digest('base64')
  return [...servers,{urls,username,credential}]
}
