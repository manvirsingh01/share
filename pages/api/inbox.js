import {hosted,cloudInbox} from '../../lib/cloud.mjs'
import { mkdir, readdir, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { createReadStream, createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

export const config = { api: { bodyParser: false, responseLimit: false } }
import {session,roomKey} from '../../lib/accounts.mjs'
export default async function inbox(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const user=await session(req)
  if(!user)return res.status(401).end()
  if(hosted)return cloudInbox(req,res,user.email)
  if(req.method==='POST' && req.headers['x-localdrop']==='prepare')return res.json({local:true})
  const root=join(process.cwd(),'.inbox',roomKey(user.email))
  await mkdir(root, {recursive:true})
  const id = req.query.id
  if (req.method === 'GET' && !id) {
    const entries = (await readdir(root)).filter(name => name.endsWith('.json'))
    const items = await Promise.all(entries.map(async name => JSON.parse(await readFile(join(root,name),'utf8'))))
    return res.json(items.sort((a,b) => b.time-a.time))
  }
  if (req.method === 'GET' && typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id)) {
    let item
    try { item = JSON.parse(await readFile(join(root,id+'.json'),'utf8')) } catch { return res.status(404).end() }
    res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''"+encodeURIComponent(item.name))
    res.setHeader('Content-Type','application/octet-stream')
    return pipeline(createReadStream(join(root,id)),res)
  }
  if (req.method !== 'POST') return res.status(405).end()
  if (req.headers['x-localdrop'] !== 'upload') return res.status(403).end()
  const name = req.query.name
  if (typeof name !== 'string' || !name || name.length > 255 || /[\\/\x00-\x1f]/.test(name)) return res.status(400).end()
  const key = randomUUID()
  const file = join(root,key)
  try {
    const out = createWriteStream(file,{flags:'wx'})
    await pipeline(req,out)
    await writeFile(file+'.tmp',JSON.stringify({id:key,name,size:out.bytesWritten,time:Date.now()}))
    await rename(file+'.tmp',file+'.json')
    res.status(201).end()
  } catch {
    await Promise.all([file,file+'.tmp'].map(path=>rm(path,{force:true})))
    if (!res.destroyed) res.status(500).end()
  }
}
