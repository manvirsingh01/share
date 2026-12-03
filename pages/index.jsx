import Login,{account} from '../components/Login'
import Head from 'next/head'
import {useState,useEffect,useRef} from 'react'
import {ZipWriter, BlobWriter, BlobReader} from '@zip.js/zip.js'

async function walk(entry,path,items) {
  const name = path + entry.name
  if(entry.isFile) {
    items.push([name,await new Promise((ok,fail)=>entry.file(ok,fail))])
    return
  }
  items.push([name+'/',null])
  const reader = entry.createReader()
  while(true) {
    const batch = await new Promise((ok,fail)=>reader.readEntries(ok,fail))
    if(!batch.length) break
    for(const child of batch) await walk(child,name+'/',items)
  }
}
export default function Home() {
 const [email,setEmail]=useState(undefined)
 useEffect(()=>{fetch('/api/account').then(r=>r.json()).then(data=>setEmail(data.email)).catch(()=>setEmail(null))},[])
 if(email===undefined)return <main>Opening Localdrop…</main>
 if(!email)return <Login onLogin={setEmail}/>
 return <Desk email={email} onLogout={()=>setEmail(null)}/>
}
function Desk({email,onLogout}) {
 const [messages,setMessages]=useState([]),[draft,edit]=useState('')
 async function post(e){
   e.preventDefault()
   try {
     const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Localdrop':'chat'},body:JSON.stringify({text:draft})})
     if(!response.ok)throw Error('Message could not be sent.')
     setMessages(await response.json());edit('')
   }catch(error){say(error.message)}
 }
 const [items,list]=useState([]), [status,say]=useState(''), [busy,lock]=useState(false), [drag,hover]=useState(false)
 const files=useRef(), folders=useRef(), active=useRef(false)
 async function refresh() {
   const response=await fetch('/api/inbox')
   if(response.status===401){onLogout();return}
   if(!response.ok) throw Error('Inbox unavailable')
   list(await response.json())
   const chat=await fetch('/api/chat')
   if(chat.ok)setMessages(await chat.json())
 }
 useEffect(()=>{const poll=()=>refresh().catch(()=>say('Connection interrupted. Reconnecting…')); poll(); const timer=setInterval(poll,3000);return ()=>clearInterval(timer)},[])
 async function send(entries) {
   if(active.current)return
   active.current=true
   lock(true)
   try {
     say('Preparing transfer…')
     const group=await entries
     if(!group.length) throw Error('Choose a file or folder.')
     let [name,body]=group[0]
     if(group.length>1 || name.includes('/')) {
       const archive = new ZipWriter(new BlobWriter('application/zip'), {level:0})
       for (const [path,file] of group) {
         await archive.add(path, file ? new BlobReader(file) : undefined, {directory: !file})
       }
       body = await archive.close()
       name=(group.every(([path])=>path.startsWith(name.split('/')[0]+'/'))?name.split('/')[0]:'Transfer')+'.zip'
     }
     say('Sending '+name+'…')
     const endpoint='/api/inbox?name='+encodeURIComponent(name)
     const prepared=await fetch(endpoint,{method:'POST',headers:{'X-Localdrop':'prepare'}})
     if(!prepared.ok)throw Error('Could not prepare the upload. Check your connection and sign-in.')
     const target=await prepared.json()
     const response=target.local
       ? await fetch(endpoint,{method:'POST',headers:{'X-Localdrop':'upload'},body})
       : await fetch(target.url,{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body})
     if(!response.ok)throw Error('Upload failed. Please try again.')
     await refresh()
     say(name+' is ready to download.')
   }catch(error){say(error.message)}finally{active.current=false;lock(false)}
 }
 function pick(e){const selected=Array.from(e.target.files,f=>[f.webkitRelativePath||f.name,f]); e.target.value=''; if(selected.length)send(selected)}
 function drop(e){e.preventDefault();hover(false)
   const entries=Array.from(e.dataTransfer.items,i=>i.webkitGetAsEntry?.()).filter(Boolean)
   if(!entries.length)return send(Array.from(e.dataTransfer.files,f=>[f.name,f]))
   send((async()=>{const out=[];for(const entry of entries)await walk(entry,'',out);return out})())
 }
 return <main><Head><title>Localdrop · Local file sharing</title></Head><header><b>↗ Localdrop</b><button onClick={()=>account({action:'logout'}).then(onLogout).catch(e=>say(e.message))}>Sign out</button></header><h1>Transfer desk<span>.</span></h1><p>Shared with devices signed in as {email}.</p><section className={drag?'over':''} onDragOver={e=>{e.preventDefault();hover(true)}} onDragLeave={()=>hover(false)} onDrop={drop}><strong>↥</strong><h2>Drop files or folders here</h2><button disabled={busy} onClick={()=>files.current.click()}>Choose files</button> <button disabled={busy} onClick={()=>folders.current.click()}>Choose folder</button><input hidden multiple type="file" ref={files} onChange={pick}/><input hidden type="file" webkitdirectory="" ref={folders} onChange={pick}/></section><p role="status">{status}</p><h2>Shared inbox</h2><aside>{items.length?items.map(i=><article key={i.id}><div><b>{i.name}</b><small>{i.size.toLocaleString()} bytes</small></div><a href={'/api/inbox?id='+i.id}>Download ↓</a></article>):'Files shared here will appear on devices using this email.'}</aside><h2>Device chat</h2>{messages.map((m,i)=><article key={i}><div><small>{m.device} · {new Date(m.time).toLocaleTimeString()}</small>{m.text}</div></article>)}<form onSubmit={post}><label>Message<input value={draft} maxLength={2000} onChange={e=>edit(e.target.value)} placeholder="Write to your other devices"/></label><button disabled={!draft.trim()}>Send</button></form></main>
}
