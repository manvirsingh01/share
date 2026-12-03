import {connection,negotiate,transmit} from '../lib/direct'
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
 const [nearbyFiles,setNearbyFiles]=useState([]), nearbyPicker=useRef(null)
 const [received,save]=useState([]),[draft,edit]=useState(''),[self,identify]=useState('')
 const files=useRef(),folders=useRef(),active=useRef(false),peer=useRef(null),tab=useRef(''),label=useRef(''),urls=useRef([])
 const [invitation,showInvitation]=useState(null)
 const pending=useRef(null),ice=useRef([])
 function clearInvitation(){
   if(pending.current)clearTimeout(pending.current.timer)
   pending.current=null
   showInvitation(null)
 }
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
 function begin(id,transfer){
   const pc=connection(ice.current)
   const current={id,pc,transfer,candidates:[],timer:setTimeout(()=>{if(peer.current===current)finish('Connection timed out. The networks may block direct connections.')},120000)}
   peer.current=current;active.current=true;lock(true)
   pc.onconnectionstatechange=()=>{if(peer.current===current && ['failed','closed'].includes(pc.connectionState))finish(ice.current.length>1?'Could not reach the other device directly or through the configured relay.':'Direct connection blocked. Try the same Wi-Fi or configure a private TURN relay.')}
   return current
 }
 async function handle(event){
   const {transfer,type,sdp}=event.signal
   if(type!=='offer'){
     const waiting=pending.current
     if(type==='candidate' && waiting?.event.from===event.from && waiting.event.signal.transfer===transfer){
       waiting.candidates.push(JSON.parse(sdp))
       return
     }
     const current=peer.current
     if(current?.id!==event.from||current.transfer!==transfer)return
     if(type==='decline'){finish('The receiving device declined or is busy.');return}
     if(type==='candidate'){
       const candidate=JSON.parse(sdp)
       if(current.pc.remoteDescription){try{await current.pc.addIceCandidate(candidate)}catch{/* Try remaining routes. */}}
       else current.candidates.push(candidate)
     }else if(current.pc.signalingState==='have-local-offer'){
       await current.pc.setRemoteDescription({type,sdp})
       for(const candidate of current.candidates.splice(0))await current.pc.addIceCandidate(candidate)
     }
     return
   }
   if(active.current || pending.current){
     await signal({to:event.from,signal:{type:'decline',sdp:'',transfer}})
     return
   }
   const request={event,candidates:[],timer:setTimeout(clearInvitation,90000)}
   pending.current=request
   showInvitation(event)
 }
 async function respond(accept){
   const request=pending.current
   if(!request)return
   const {event,candidates}=request
   const {type,sdp,transfer}=event.signal
   clearInvitation()
   try{
     if(!accept){
       await signal({to:event.from,signal:{type:'decline',sdp:'',transfer}})
       return
     }
     say('Accepted. Connecting to '+event.name+'…')
   const current=begin(event.from,transfer),pc=current.pc
   pc.ondatachannel=({channel})=>{
     channel.binaryType='arraybuffer'
     let meta,chunks=[],size=0,completed=false
     channel.onclose=()=>{if(peer.current===current)finish(completed?'Received from '+event.name:'Transfer interrupted.')}
     channel.onmessage=async({data})=>{
       try{
         if(!meta){meta=JSON.parse(data);if(typeof meta.name!=='string'||!Number.isSafeInteger(meta.size)||meta.size<0||meta.size>268435456)throw Error('Unsupported transfer.');say('Receiving '+meta.name);return}
         if(data instanceof ArrayBuffer){size+=data.byteLength;if(size>meta.size)throw Error('Invalid transfer size.');chunks.push(data);return}
         if(data!=='done'||size!==meta.size)throw Error('Incomplete transfer.')
         const blob=new Blob(chunks);chunks=[]
         if(meta.message){if(size>8192)throw Error('Message too large.');const text=await blob.text();save(list=>[...list,{name:event.name,text}])}
         else {const url=URL.createObjectURL(blob);urls.current.push(url);save(list=>[...list,{name:meta.name,url}])}
         completed=true;clearTimeout(current.timer);channel.send('received');say('Received from '+event.name)
       }catch(error){finish(error.message)}
     }
     channel.onopen=()=>clearTimeout(current.timer)
   }
   await pc.setRemoteDescription({type,sdp})
   for(const candidate of [...candidates,...current.candidates.splice(0)]){try{await pc.addIceCandidate(candidate)}catch{/* Try remaining routes. */}}
   await negotiate(pc,'answer',part=>signal({to:event.from,signal:{...part,transfer}}))
   }catch(error){finish(error.message)}
 }
 useEffect(()=>{
   let live=true,timer
   tab.current=localStorage.getItem('localdropDeviceKey')||Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('')
   localStorage.setItem('localdropDeviceKey',tab.current)
   label.current=(localStorage.getItem('deviceName')||'').trim()
   rename(label.current)
   async function poll(){
     try{if(!label.current){timer=setTimeout(poll,500);return}if(!ice.current.length){
       const response=await fetch('/api/ice')
       if(!response.ok)throw Error('Could not load connection settings. Check your sign-in.')
       ice.current=(await response.json()).iceServers
     }const data=await signal();if(!live)return;identify(data.id.slice(0,6));setDevices(data.devices);for(const event of data.events)await handle(event)}
     catch(error){if(live){say(error.message)}}
     if(live)timer=setTimeout(poll,peer.current?350:1200)
   }
   let release
   if(navigator.locks){
     navigator.locks.request('localdrop:'+email,async()=>{
       if(!live)return
       say('')
       poll()
       await new Promise(resolve=>{release=resolve})
     })
     say('Connecting. If another Localdrop tab is open, close it to use this one.')
   }else poll()
   return ()=>{live=false;if(pending.current)clearTimeout(pending.current.timer);release?.();clearTimeout(timer);if(peer.current){clearTimeout(peer.current.timer);peer.current.pc.close()}urls.current.forEach(URL.revokeObjectURL)}
 },[])
 async function deliver(name,body,message=false,destination=target){
   if(pending.current)throw Error('Respond to the incoming request first.')
   if(!destination)throw Error('Choose an online device first.')
   if(body.size>268435456)throw Error('Choose a transfer up to 256 MiB.')
   const transfer=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('')
   const current=begin(destination,transfer), pc=current.pc, channel=pc.createDataChannel('transfer')
   channel.onopen=async()=>{clearTimeout(current.timer);try{say('Sending '+name);channel.send(JSON.stringify({name,size:body.size,message}));await transmit(channel,body)}catch(error){if(peer.current===current)finish(error.message)}}
   channel.onmessage=({data})=>{if(data==='received' && peer.current===current)finish('Delivered to the selected device.')}
   channel.onclose=()=>{if(peer.current===current)finish('Device disconnected.')}
   say('Waiting for the selected device to accept…')
   await negotiate(pc,'offer',part=>signal({to:destination,signal:{...part,transfer}}))
 }
 async function send(entries,destination) {
   if(active.current||pending.current)return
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
     await deliver(name,body,false,destination)
   }catch(error){finish(error.message)}
 }
 function pick(e){const selected=Array.from(e.target.files,f=>[f.webkitRelativePath||f.name,f]); e.target.value=''; if(selected.length)send(selected)}
 function drop(e,destination){select(destination);e.preventDefault();hover(false)
   const entries=Array.from(e.dataTransfer.items,i=>i.webkitGetAsEntry?.()).filter(Boolean)
   if(!entries.length)return send(Array.from(e.dataTransfer.files,f=>[f.name,f]),destination)
   send((async()=>{const out=[];for(const entry of entries)await walk(entry,'',out);return out})(),destination)
 }
 async function nearbyShare(e){
   const selected=Array.from(e.target.files)
   e.target.value=''
   if(!selected.length)return
   if(!navigator.canShare?.({files:selected})){say('System sharing is unavailable for these files. Use a device card instead.');return}
   // A second explicit click preserves user activation for the system share sheet.
   setNearbyFiles(selected)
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
 return <main><Head><title>Localdrop · Local file sharing</title></Head><header><b>↗ Localdrop</b><button onClick={()=>account({action:'logout'}).then(onLogout).catch(e=>say(e.message))}>Sign out</button></header><h1>Transfer desk<span>.</span></h1><p>{email}</p>{editing?nameForm:<article><div><small>This device · {self}</small><b>{name}</b></div><button onClick={()=>{setDraftName(name);setEditing(true)}}>Edit name</button></article>}{invitation&&<section role="region" aria-label="Incoming transfer"><h2>Incoming transfer</h2><p>{invitation.name} wants to send to this device.</p><button onClick={()=>respond(true)}>Accept</button>{' '}<button onClick={()=>respond(false)}>Decline</button></section>}<h2>Online devices</h2>
 {!devices.length&&<p>Open Localdrop on another device and sign in with the same email.</p>}
 <div className="devices">{devices.map(device=><section key={device.id} className={drag===device.id?'over':''}
   onDragOver={e=>{e.preventDefault();hover(device.id)}} onDragLeave={()=>hover(false)} onDrop={e=>drop(e,device.id)}>
   <h2>{device.name}</h2><small>{device.id.slice(0,6)}</small><p>Drop files or folders here</p>
   <button disabled={busy} onClick={()=>{select(device.id);files.current.click()}}>Choose files</button>{' '}
   <button disabled={busy} onClick={()=>{select(device.id);folders.current.click()}}>Choose folder</button>{' '}
   <button disabled={busy} aria-pressed={target===device.id} onClick={()=>select(device.id)}>Message</button>
 </section>)}</div>
 <input hidden multiple type="file" ref={files} onChange={pick}/><input hidden type="file" webkitdirectory="" ref={folders} onChange={pick}/>
 {typeof navigator!=='undefined' && navigator.canShare && <aside><button onClick={()=>nearbyPicker.current.click()}>Choose files for system sharing</button>
 <input hidden multiple type="file" ref={nearbyPicker} onChange={nearbyShare}/>
 {nearbyFiles.length>0&&<button onClick={async()=>{try{await navigator.share({files:nearbyFiles});setNearbyFiles([])}catch(error){if(error.name!=='AbortError')say(error.message)}}}>Open share sheet · {nearbyFiles.length} file(s)</button>}</aside>}
 <p role="status">{status}</p><h2>Received on this device</h2><aside>{received.length?received.map((item,i)=><article key={i}><b>{item.name}</b>{item.url?<a href={item.url} download={item.name}>Save file ↓</a>:<span>{item.text}</span>}</article>):'Received files and messages appear here until this page closes.'}</aside><form onSubmit={async e=>{e.preventDefault();try{await deliver('Message',new Blob([draft]),true);edit('')}catch(error){finish(error.message)}}}><label>Message {devices.find(d=>d.id===target)?.name}<input value={draft} maxLength={2000} onChange={e=>edit(e.target.value)}/></label><button disabled={!target||busy||!draft.trim()}>Send to device</button></form></main>
}
