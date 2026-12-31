// SPDX-License-Identifier: AGPL-3.0-or-later
// Public device client only. scripts/configure_device_login.py binds the
// matching browser CSP and Android allowlist when preparing a custom build.
export const identityProvider={domain:'',clientId:''}

export function issuerFor({domain,clientId}){
  if(!/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9](?:\.[a-z0-9-]+)?\.auth0\.com$/.test(domain)||
     !/^[A-Za-z0-9_-]{16,96}$/.test(clientId))return null
  return 'https://'+domain
}

const stopped=()=>new DOMException('Sign-in stopped','AbortError')
function wait(ms,signal){
  return new Promise((resolve,reject)=>{
    const abort=()=>{clearTimeout(timer);reject(stopped())}
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms)
    if(signal.aborted)abort()
    else signal.addEventListener('abort',abort,{once:true})
  })
}

// Device authorization keeps passwords, Google redirects and verification
// emails on the provider's pages. The editor never accepts tokens via a URL.
export async function authorize({signal,prompt,provider=identityProvider,request=fetch,sleep=wait,now=Date.now}){
  const issuer=issuerFor(provider)
  if(!issuer)throw Error('Sign-in is not configured for this build.')
  const client_id=provider.clientId
  const post=(path,fields)=>call(path,{method:'POST',body:new URLSearchParams(fields)})
  async function call(path,options){
    if(signal.aborted)throw stopped()
    const response=await request(issuer+path,{...options,credentials:'omit',redirect:'error',
      referrerPolicy:'no-referrer',cache:'no-store',signal})
    const data=await response.json()
    if(signal.aborted)throw stopped()
    if(!response.ok){
      // Auth0 uses 403 for pending and 429 for slow_down. Also support
      // OAuth's 400 responses without treating other provider failures as retryable.
      if(path==='/oauth/token'){
        const {status}=response
        if((data.error==='authorization_pending'&&(status===403||status===400))||
           (data.error==='slow_down'&&(status===429||status===400)))return {error:data.error}
      }
      throw Error('Sign-in was declined or expired. Start a new sign-in.')
    }
    return data
  }
  const code=await post('/oauth/device/code',{client_id,scope:'openid email'})
  if(code.verification_uri!==issuer+'/activate'||!/^[A-Z0-9-]{5,24}$/.test(code.user_code)||
     typeof code.device_code!=='string'||!code.device_code||!Number.isFinite(code.expires_in)||code.expires_in<=0)
    throw Error('Unexpected sign-in response.')
  const expires=now()+1000*Math.min(900,code.expires_in)
  let interval=Math.min(900,Math.max(5,Number(code.interval)||5))
  prompt(code.verification_uri,code.user_code)
  while(now()<expires){
    await sleep(interval*1000,signal)
    if(now()>=expires)break
    const grant=await post('/oauth/token',{client_id,device_code:code.device_code,
      grant_type:'urn:ietf:params:oauth:grant-type:device_code'})
    if(grant.error==='authorization_pending')continue
    if(grant.error==='slow_down'){interval+=5;continue}
    if(typeof grant.access_token!=='string'||!grant.access_token||grant.token_type?.toLowerCase()!=='bearer'||
       !Number.isFinite(grant.expires_in)||grant.expires_in<1)throw Error('Sign-in could not be verified.')
    const until=now()+1000*Math.min(28800,grant.expires_in)
    const person=await call('/userinfo',{headers:{Authorization:'Bearer '+grant.access_token}})
    if(now()>=until)throw Error('This session expired. Sign in again.')
    if(person.email_verified!==true||typeof person.sub!=='string'||!person.sub||
       typeof person.email!=='string'||!/^[^\s@]+@[^\s@]+$/.test(person.email))
      throw Error('Verify your email with the provider, then sign in again.')
    // No token or profile goes to disk, the other device or the editor host.
    return {subject:issuer+'/'+person.sub,email:person.email,until}
  }
  throw Error('This code expired. Start a new sign-in.')
}
