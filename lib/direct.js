// A slow or blocked STUN query can coexist with usable local candidates.
export async function description(pc,type){
  await pc.setLocalDescription(type==='offer'?await pc.createOffer():await pc.createAnswer())
  if(pc.iceGatheringState!=='complete'){
    await new Promise(resolve=>{
      function done(){
        clearTimeout(timer)
        pc.removeEventListener('icegatheringstatechange',changed)
        resolve()
      }
      function changed(){if(pc.iceGatheringState==='complete')done()}
      const timer=setTimeout(done,10000)
      pc.addEventListener('icegatheringstatechange',changed)
      changed()
    })
  }
  if(!pc.localDescription?.sdp.includes('a=candidate:'))throw Error('No direct network route found. Try the same Wi-Fi or disable your VPN.')
  return pc.localDescription.toJSON()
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
