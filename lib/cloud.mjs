import {randomInt,randomUUID,randomBytes,createHash} from 'node:crypto'
export const hosted = Boolean(process.env.VERCEL || process.env.UPSTASH_REDIS_REST_URL)
async function redis(...args) {
  const response = await fetch(process.env.UPSTASH_REDIS_REST_URL, {
    method:'POST',headers:{Authorization:'Bearer '+process.env.UPSTASH_REDIS_REST_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify(args),cache:'no-store'
  })
  const data=await response.json()
  if(!response.ok || data.error) throw Error('Account storage unavailable')
  return data.result
}
const digest=value=>createHash('sha256').update(value).digest('hex')
export async function issue(email,ip) {
  const code=String(randomInt(1000000)).padStart(6,'0')
  const script=`local count=redis.call('INCR',KEYS[1])
  if count==1 then redis.call('EXPIRE',KEYS[1],600) end
  if count>20 or not redis.call('SET',KEYS[2],'1','EX',60,'NX') then return 0 end
  redis.call('SET',KEYS[3],ARGV[1],'EX',600)
  redis.call('DEL',KEYS[4])
  return 1`
  if(await redis('EVAL',script,4,'ip:'+digest(ip),'wait:'+email,'otp:'+email,'tries:'+email,code))return code
}
export async function redeem(email,code) {
  if(typeof code!=='string'||!/^\d{6}$/.test(code))return
  const token=randomBytes(32).toString('hex')
  const script=`local value=redis.call('GET',KEYS[1])
  if not value then return 0 end
  local count=redis.call('INCR',KEYS[2])
  redis.call('EXPIRE',KEYS[2],600)
  if count>5 or value~=ARGV[1] then return 0 end
  redis.call('DEL',KEYS[1],KEYS[2])
  redis.call('SET',KEYS[3],ARGV[2],'EX',86400)
  return 1`
  const user={email,device:'Device '+randomBytes(3).toString('hex').toUpperCase()}
  if(await redis('EVAL',script,3,'otp:'+email,'tries:'+email,'session:'+digest(token),code,JSON.stringify(user)))return token
}
export async function lookup(token) {
  if(token)return JSON.parse(await redis('GET','session:'+digest(token)))
}
export async function revoke(token) {
  if(token)await redis('DEL','session:'+digest(token))
}
export async function messages(email,message) {
  const key='messages:'+digest(email)
  if(message)await redis('EVAL',"redis.call('RPUSH',KEYS[1],ARGV[1]); return redis.call('LTRIM',KEYS[1],-100,-1)",1,key,JSON.stringify(message))
  return (await redis('LRANGE',key,0,-1)).map(value=>JSON.parse(value))
}
async function storage(path,body) {
  const base=process.env.SUPABASE_URL+'/storage/v1'
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY
  const response=await fetch(base+path,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'})
  if(!response.ok)throw Error('File storage unavailable')
  return response.json()
}
export async function cloudInbox(req,res,email) {
  const room=digest(email)
  const {id,name}=req.query
  if(req.method==='POST' && req.headers['x-localdrop']==='prepare' && typeof name==='string' && name.length && name.length<=255 && !/[\\/\x00-\x1f]/.test(name)) {
    const object=randomUUID()+'_'+Buffer.from(name).toString('base64url')
    const signed=await storage('/object/upload/sign/localdrop/'+room+'/'+object,{})
    return res.json({url:process.env.SUPABASE_URL+'/storage/v1'+signed.url})
  }
  if(req.method==='GET' && id===undefined) {
    const items=[]
    for(let offset=0;;offset+=100) {
      const rows=await storage('/object/list/localdrop',{prefix:room,limit:100,offset,sortBy:{column:'created_at',order:'desc'}})
      for(const row of rows) items.push({id:row.name,name:Buffer.from(row.name.slice(37),'base64url').toString(),size:Number(row.metadata?.size??0),time:Date.parse(row.created_at)})
      if(rows.length<100)break
    }
    return res.json(items)
  }
  if(req.method==='GET' && typeof id==='string' && /^[a-f0-9-]{36}_[A-Za-z0-9_-]+$/.test(id)) {
    const signed=await storage('/object/sign/localdrop/'+room+'/'+id,{expiresIn:60})
    const url=new URL(process.env.SUPABASE_URL+'/storage/v1'+signed.signedURL)
    url.searchParams.set('download',Buffer.from(id.slice(37),'base64url').toString())
    return res.redirect(302,url.href)
  }
  return res.status(400).end()
}
