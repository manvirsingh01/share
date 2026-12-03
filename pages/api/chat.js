import {session,chat} from '../../lib/accounts.mjs'
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  const user=await session(req)
  if(!user)return res.status(401).end()
  if(req.method==='GET')return res.json(await chat(user.email))
  const text=req.body?.text
  if(req.method!=='POST'||req.headers['x-localdrop']!=='chat'||typeof text!=='string'||!text.trim()||text.length>2000)return res.status(400).end()
  res.json(await chat(user.email,{text:text.trim(),device:user.device,time:Date.now()}))
}
