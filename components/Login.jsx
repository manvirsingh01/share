import {useState} from 'react'
export async function account(data) {
 const response=await fetch('/api/account',{method:'POST',headers:{'Content-Type':'application/json','X-Localdrop':'account'},body:JSON.stringify(data)})
 const result=await response.json()
 if(!response.ok)throw Error(result.error||'Request failed.')
 return result
}
export default function Login({onLogin}) {
 const [email,setEmail]=useState(''),[code,setCode]=useState(''),[sent,setSent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function submit(e){e.preventDefault();setBusy(true);setError('')
 try{const result=await account({action:sent?'verify':'send',email,code});if(sent)onLogin(result.email);else setSent(true)}
 catch(e){setError(e.message)}finally{setBusy(false)}}
 return <main><header><b>↗ Localdrop</b><small>DEVICE SHARING</small></header><h1>{sent?'Check your email.':'Sign in.'}</h1><p>{sent?'Enter the six-digit code sent to '+email+'.':'Use the same email on each device to share files and messages.'}</p><form onSubmit={submit}><label>{sent?'Verification code':'Email address'}{sent?<input autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/>:<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/>}</label><button disabled={busy}>{sent?'Verify and sign in':'Email me a code'}</button>{sent&&<button type="button" disabled={busy} onClick={()=>{setSent(false);setCode('')}}>Request another code</button>}</form><p role="status">{error}</p></main>
}
