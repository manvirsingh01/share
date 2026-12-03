// Send the description immediately, then forward routes in discovery order.
export async function negotiate(pc,type,send){
  const pending=[]
  let published=false, chain=Promise.resolve()
  function forward(candidate){
    chain=chain.then(()=>send({type:'candidate',sdp:JSON.stringify(candidate)}))
    chain.catch(()=>{if(pc.connectionState!=='closed')pc.close()})
  }
  pc.onicecandidate=({candidate})=>{
    if(!candidate)return
    if(published)forward(candidate.toJSON())
    else pending.push(candidate.toJSON())
  }
  await pc.setLocalDescription(type==='offer'?await pc.createOffer():await pc.createAnswer())
  await send(pc.localDescription.toJSON())
  published=true
  pending.forEach(forward)
}
export function connection(){
  return new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
}
export async function transmit(channel,file){
  channel.bufferedAmountLowThreshold=65536
  for(let offset=0;offset<file.size;offset+=16384){
    if(channel.readyState!=='open')throw Error('Transfer disconnected.')
    if(channel.bufferedAmount>262144)await new Promise((ok,fail)=>{
      function done(){cleanup();ok()}
      function closed(){cleanup();fail(Error('Transfer disconnected.'))}
      function cleanup(){channel.removeEventListener('bufferedamountlow',done);channel.removeEventListener('close',closed)}
      channel.addEventListener('bufferedamountlow',done)
      channel.addEventListener('close',closed)
    })
    channel.send(await file.slice(offset,offset+16384).arrayBuffer())
  }
  channel.send('done')
}
