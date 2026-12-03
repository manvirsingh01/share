import {session,roomKey} from '../../lib/accounts.mjs'
import {hosted,redis} from '../../lib/cloud.mjs'
import {createHash} from 'node:crypto'

const rooms=globalThis.localdropPeers ??= new Map()
const windowMs=30000
export default async function peers(req,res){
  res.setHeader('Cache-Control','no-store')
  const user=await session(req)
  if(!user)return res.status(401).end()
  if(req.method!=='POST'||req.headers['x-localdrop']!=='peers')return res.status(403).end()
  const {name,to,signal,tab}=req.body??{}
  if(typeof name!=='string'||!name.trim()||name.length>64||!/^\w{24}$/.test(tab))return res.status(400).end()
  const id=createHash('sha256').update(user.email+':'+tab).digest('hex')
  const room='peers:'+roomKey(user.email), now=Date.now()
  const outgoing=to!==undefined
  if(outgoing && (typeof to!=='string'||!/^[a-f0-9]{64}$/.test(to)||to===id||(!/^[0-9a-f]{24}$/.test(signal?.transfer)||!['offer','answer','candidate','decline'].includes(signal?.type))||typeof signal.sdp!=='string'||signal.sdp.length>32000))return res.status(400).end()
  const event=outgoing?{from:id,name,signal:{transfer:signal.transfer,type:signal.type,sdp:signal.sdp}}:null
  if(hosted){
    const script=`local dead=redis.call('ZRANGEBYSCORE',KEYS[1],'-inf',ARGV[1]-30000)
    for _,peer in ipairs(dead) do redis.call('HDEL',KEYS[2],peer) end
    redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ARGV[1]-30000)
    redis.call('ZADD',KEYS[1],ARGV[1],ARGV[2])
    redis.call('HSET',KEYS[2],ARGV[2],ARGV[3])
    redis.call('EXPIRE',KEYS[1],35)
    redis.call('EXPIRE',KEYS[2],35)
    if ARGV[4]~='' then
      if not redis.call('ZSCORE',KEYS[1],ARGV[4]) then return false end
      redis.call('RPUSH',KEYS[3],ARGV[5])
      redis.call('LTRIM',KEYS[3],-128,-1)
      redis.call('EXPIRE',KEYS[3],30)
      return 1
    end
    local events=redis.call('LRANGE',KEYS[3],0,-1)
    redis.call('DEL',KEYS[3])
    return {redis.call('HGETALL',KEYS[2]),events}`
    const result=await redis('EVAL',script,3,room,room+':names',room+':'+(to||id),String(now),id,name,to||'',JSON.stringify(event))
    if(outgoing)return res.status(result?200:409).json({})
    const [pairs,events]=result, devices=[]
    for(let i=0;i<pairs.length;i+=2)if(pairs[i]!==id)devices.push({id:pairs[i],name:pairs[i+1]})
    return res.json({id,devices,events:events.map(JSON.parse)})
  }
  for(const [key,members] of rooms){
    for(const [peer,record] of members)if(record.time<now-windowMs)members.delete(peer)
    if(!members.size)rooms.delete(key)
  }
  const members=rooms.get(room)??new Map()
  rooms.set(room,members)
  const record={name,time:now,events:members.get(id)?.events??[]}
  members.set(id,record)
  if(outgoing){
    const target=members.get(to)
    if(!target)return res.status(409).end()
    target.events.push(event)
    target.events=target.events.slice(-128)
    return res.json({})
  }
  res.json({id,devices:Array.from(members,([id,{name}])=>({id,name})).filter(peer=>peer.id!==id),events:record.events.splice(0)})
}
