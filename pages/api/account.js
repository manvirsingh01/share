import {newCode,verify,session,signOut} from '../../lib/accounts.mjs'
export default async function account(req,res) {
  res.setHeader('Cache-Control','no-store')
  if(req.method==='GET') return res.json({email:(await session(req))?.email ?? null})
  if(req.method!=='POST'||req.headers['x-localdrop']!=='account') return res.status(403).end()
  const {action,email:input,code}=req.body ?? {}
  const cookie='; Path=/; HttpOnly; SameSite=Strict'+((process.env.VERCEL || process.env.COOKIE_SECURE==='true')?'; Secure':'')
  if(action==='logout') {
    await signOut(req)
    res.setHeader('Set-Cookie','localdrop=; Max-Age=0'+cookie)
    return res.json({})
  }
  const email=typeof input==='string'?input.trim().toLowerCase():''
  if(email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||/[,;<>]/.test(email)) return res.status(400).json({error:'Enter a valid email address.'})
  if(action==='verify') {
    const token=await verify(email,code)
    if(!token)return res.status(401).json({error:'Incorrect or expired code.'})
    res.setHeader('Set-Cookie','localdrop='+token+'; Max-Age=86400'+cookie)
    return res.json({email})
  }
  if(action!=='send')return res.status(400).end()
  if(!process.env.RESEND_API_KEY||!process.env.EMAIL_FROM)return res.status(503).json({error:'Configure email delivery on the host first.'})
  const otp=await newCode(email,(process.env.VERCEL && req.headers['x-vercel-forwarded-for']) || req.socket.remoteAddress)
  if(!otp)return res.status(429).json({error:'Please wait before requesting another code.'})
  try {
    const sent=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.EMAIL_FROM,to:[email],subject:'Your Localdrop sign-in code',text:'Your code is '+otp+'. It expires in 10 minutes.'})})
    if(!sent.ok)throw Error()
    return res.json({})
  }catch{return res.status(502).json({error:'Email delivery failed. Check the host email configuration and retry in a minute.'})}
}
