import {randomInt,randomBytes,createHash} from 'node:crypto'
export const hosted = Boolean(process.env.VERCEL || process.env.UPSTASH_REDIS_REST_URL)
export async function redis(...args) {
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
