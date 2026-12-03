// Gather candidates before exchanging SDP so each connection needs only two signals.
export async function description(pc,type){
  const ready=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(new Error('Network discovery timed out.')),15000)
    function finish(error){
      clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange',changed)
      error?reject(error):resolve()
    }
    function changed(){if(pc.iceGatheringState==='complete')finish()}
    pc.addEventListener('icegatheringstatechange',changed)
  })
  await Promise.all([ready,(async()=>pc.setLocalDescription(type==='offer'?await pc.createOffer():await pc.createAnswer()))()])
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
