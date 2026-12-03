import {session} from '../../lib/accounts.mjs'
import {iceServers} from '../../lib/ice.mjs'

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  if(req.method!=='GET')return res.status(405).end()
  if(!await session(req))return res.status(401).end()
  return res.json({iceServers:iceServers()})
}
