import {connection,description,transmit} from '../lib/direct'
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
 const [devices,setDevices]=useState([]),[target,select]=useState(''),[name,rename]=useState('')
 const [editing,setEditing]=useState(false),[draftName,setDraftName]=useState('')
 const [status,say]=useState(''),[busy,lock]=useState(false),[drag,hover]=useState(false)
 const [received,save]=useState([]),[draft,edit]=useState(''),[self,identify]=useState('')
 const files=useRef(),folders=useRef(),active=useRef(false),peer=useRef(null),tab=useRef(''),label=useRef(''),urls=useRef([])
 function finish(message){
   const current=peer.current
   peer.current=null
   if(current){clearTimeout(current.timer);current.pc.close()}
   active.current=false;lock(false);say(message)
 }
 async function signal(extra={}){
   const response=await fetch('/api/peers',{method:'POST',headers:{'Content-Type':'application/json','X-Localdrop':'peers'},body:JSON.stringify({tab:tab.current,name:label.current,...extra})})
   if(response.status===401)onLogout()
   if(!response.ok)throw Error('Device unavailable. Check that both devices are online.')
   return response.json()
 }
 function begin(id){
   const pc=connection()
   const current={id,pc,timer:setTimeout(()=>{if(peer.current===current)finish('Connection timed out. The networks may block direct connections.')},45000)}
   peer.current=current;active.current=true;lock(true)
   pc.onconnectionstatechange=()=>{if(peer.current===current && pc.connectionState==='failed')finish('Connection failed. Try again on a different network.')}
   return current
 }
 async function handle(event){
   if(event.signal.type==='answer'){
     if(peer.current?.id===event.from && peer.current.pc.signalingState==='have-local-offer')await peer.current.pc.setRemoteDescription(event.signal)
     return
   }
   if(active.current || !window.confirm('Accept a direct transfer from '+event.name+' ('+event.from.slice(0,6)+')?'))return
   const current=begin(event.from),pc=current.pc
   pc.ondatachannel=({channel})=>{
     channel.binaryType='arraybuffer'
     let meta,chunks=[],size=0
     channel.onclose=()=>{if(peer.current===current)finish('Connection closed.')}
     channel.onmessage=async({data})=>{
       try{
         if(!meta){meta=JSON.parse(data);if(typeof meta.name!=='string'||!Number.isSafeInteger(meta.size)||meta.size<0||meta.size>268435456)throw Error('Unsupported transfer.');say('Receiving '+meta.name);return}
         if(data instanceof ArrayBuffer){size+=data.byteLength;if(size>meta.size)throw Error('Invalid transfer size.');chunks.push(data);return}
         if(data!=='done'||size!==meta.size)throw Error('Incomplete transfer.')
         const blob=new Blob(chunks);chunks=[]
         if(meta.message){if(size>8192)throw Error('Message too large.');const text=await blob.text();save(list=>[...list,{name:event.name,text}])}
         else {const url=URL.createObjectURL(blob);urls.current.push(url);save(list=>[...list,{name:meta.name,url}])}
         channel.send('received');say('Received from '+event.name)
       }catch(error){finish(error.message)}
     }
     channel.onopen=()=>clearTimeout(current.timer)
   }
   await pc.setRemoteDescription(event.signal)
   await signal({to:event.from,signal:await description(pc,'answer')})
 }
 useEffect(()=>{
   let live=true,timer
   tab.current=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('')
   label.current=(localStorage.getItem('deviceName')||'').trim()
   rename(label.current)
   async function poll(){
     try{if(!label.current){timer=setTimeout(poll,500);return}const data=await signal();if(!live)return;identify(data.id.slice(0,6));setDevices(data.devices);for(const event of data.events)await handle(event)}
     catch(error){if(live)say(error.message)}
     if(live)timer=setTimeout(poll,2500)
   }
   poll()
   return ()=>{live=false;clearTimeout(timer);if(peer.current){clearTimeout(peer.current.timer);peer.current.pc.close()}urls.current.forEach(URL.revokeObjectURL)}
 },[])
 async function deliver(name,body,message=false){
   if(!target)throw Error('Choose an online device first.')
   if(body.size>268435456)throw Error('Choose a transfer up to 256 MiB.')
   const current=begin(target), pc=current.pc, channel=pc.createDataChannel('transfer')
   channel.onopen=async()=>{clearTimeout(current.timer);try{say('Sending '+name);channel.send(JSON.stringify({name,size:body.size,message}));await transmit(channel,body)}catch(error){if(peer.current===current)finish(error.message)}}
   channel.onmessage=({data})=>{if(data==='received' && peer.current===current)finish('Delivered to the selected device.')}
   channel.onclose=()=>{if(peer.current===current)finish('Device disconnected.')}
   say('Waiting for the selected device to accept…')
   await signal({to:target,signal:await description(pc,'offer')})
 }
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
     await deliver(name,body)
   }catch(error){finish(error.message)}
 }
 function pick(e){const selected=Array.from(e.target.files,f=>[f.webkitRelativePath||f.name,f]); e.target.value=''; if(selected.length)send(selected)}
 function drop(e){e.preventDefault();hover(false)
   const entries=Array.from(e.dataTransfer.items,i=>i.webkitGetAsEntry?.()).filter(Boolean)
   if(!entries.length)return send(Array.from(e.dataTransfer.files,f=>[f.name,f]))
   send((async()=>{const out=[];for(const entry of entries)await walk(entry,'',out);return out})())
 }
 function saveName(event){
   event.preventDefault()
   const next=draftName.trim()
   if(!next)return
   localStorage.setItem('deviceName',next)
   label.current=next
   rename(next)
   setEditing(false)
 }
 const nameForm=<form onSubmit={saveName}>
   <label>Device name<input autoFocus required maxLength={64} value={draftName} onChange={e=>setDraftName(e.target.value)} placeholder="e.g. Manvir’s laptop"/></label>
   <button disabled={!draftName.trim()}>Save name</button>
   {name&&<button type="button" onClick={()=>setEditing(false)}>Cancel</button>}
 </form>
 if(!name)return <main><header><b>↗ Localdrop</b></header><h1>Name this device.</h1><p>Other devices signed in as {email} will see this name when choosing where to send a file.</p>{nameForm}</main>
 return <main><Head><title>Localdrop · Local file sharing</title></Head><header><b>↗ Localdrop</b><button onClick={()=>account({action:'logout'}).then(onLogout).catch(e=>say(e.message))}>Sign out</button></header><h1>Transfer desk<span>.</span></h1><p>{email}</p>{editing?nameForm:<article><div><small>This device · {self}</small><b>{name}</b></div><button onClick={()=>{setDraftName(name);setEditing(true)}}>Edit name</button></article>}<label>Send to<select value={target} disabled={busy} onChange={e=>select(e.target.value)}><option value="">Choose an online device</option>{devices.map(d=><option key={d.id} value={d.id}>{d.name} · {d.id.slice(0,6)}</option>)}</select></label><p>Open this page on both devices and sign in with the same email.</p><section className={drag?'over':''} onDragOver={e=>{e.preventDefault();hover(true)}} onDragLeave={()=>hover(false)} onDrop={drop}><strong>↥</strong><h2>Drop files or folders here</h2><button disabled={busy} onClick={()=>files.current.click()}>Choose files</button> <button disabled={busy} onClick={()=>folders.current.click()}>Choose folder</button><input hidden multiple type="file" ref={files} onChange={pick}/><input hidden type="file" webkitdirectory="" ref={folders} onChange={pick}/></section><p role="status">{status}</p><h2>Received on this device</h2><aside>{received.length?received.map((item,i)=><article key={i}><b>{item.name}</b>{item.url?<a href={item.url} download={item.name}>Save file ↓</a>:<span>{item.text}</span>}</article>):'Received files and messages appear here until this page closes.'}</aside><form onSubmit={async e=>{e.preventDefault();try{await deliver('Message',new Blob([draft]),true);edit('')}catch(error){finish(error.message)}}}><label>Message<input value={draft} maxLength={2000} onChange={e=>edit(e.target.value)}/></label><button disabled={!target||busy||!draft.trim()}>Send to device</button></form></main>
}
