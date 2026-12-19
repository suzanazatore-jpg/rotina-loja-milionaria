import {createHash,timingSafeEqual} from 'node:crypto';
import {NextResponse} from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const H='e83fc4cd9fbeb1855e44ad346c9edfb4c5bd787d1530a95ebc06fb6934e4b352',BASE='https://sdx-api.pagar.me/core/v5',OFFICIAL='https://api.pagar.me/core/v5',CODE='1c3a9282-f074-4c96-a872-5eb6fb12b359',EXPIRY=Date.parse('2026-12-19T10:30:00Z');
const id=(s,p)=>typeof s==='string'&&new RegExp('^'+p+'_[A-Za-z0-9]+$').test(s);
async function run(req,res){
 res.setHeader('Cache-Control','no-store');
 const u=new URL(req.url,'https://localhost');
 if(req.method!=='GET'||Date.now()>EXPIRY||!timingSafeEqual(createHash('sha256').update(u.searchParams.get('auth')||'').digest(),Buffer.from(H,'hex')))return res.status(404).end();
 const key=process.env.PAGARME_SECRET_KEY;
 const ready=process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='checkout/painel-admin'&&process.env.PAGARME_BASE_URL===BASE&&/^sk_test_[A-Za-z0-9_]+$/.test(key||'')&&/^pk_test_[A-Za-z0-9_]+$/.test(process.env.PAGARME_PUBLIC_KEY||'')&&process.env.CHECKOUT_LIVE_ENABLED==='false';
 if(!ready)return res.status(409).json({sandboxReady:false,preview:process.env.VERCEL_ENV==='preview',branchValid:process.env.VERCEL_GIT_COMMIT_REF==='checkout/painel-admin',testPublicKey:/^pk_test_/.test(process.env.PAGARME_PUBLIC_KEY||''),testBase:process.env.PAGARME_BASE_URL===BASE,testKey:/^sk_test_/.test(key||''),liveDisabled:process.env.CHECKOUT_LIVE_ENABLED==='false'});
 let gateway=BASE; const started=Date.now();
 async function api(path,method='GET',body,idem){
   if(!path.startsWith('/')||path.includes('://'))throw Error('bad_path');
   const r=await fetch(gateway+path,{method,redirect:'error',signal:AbortSignal.timeout(4500),headers:{'Authorization':'Basic '+Buffer.from(key+':').toString('base64'),'User-Agent':'traffic-sandbox-homologation/1.0','Content-Type':'application/json',...(idem?{'Idempotency-Key':idem}:{})},...(body?{body:JSON.stringify(body)}:{})});
   const d=await r.json().catch(()=>({}));return {ok:r.ok,status:r.status,data:d};
 }
 let read=null;
 try {read=await api('/plans?size=1')} catch {}
 if(!read?.ok) {gateway=OFFICIAL;try{read=await api('/plans?size=1')}catch{}}
 if(!read?.ok)return res.status(502).json({sandboxReady:true,authenticatedRead:false,httpStatus:read?.status||null,realCharge:false});
 let hooks=null;try{hooks=await api('/hooks?size=1')}catch{}
 const emptyHooks=hooks?.ok&&Array.isArray(hooks.data.data)&&hooks.data.data.length===0;
 const preflight={sandboxReady:true,authenticatedRead:true,gateway:gateway===BASE?'sandbox-host':'official-host-test-key',hooksRead:!!hooks?.ok,noHookDeliveries:!!emptyHooks,httpStatus:hooks?.status||null,realCharge:false};
 if(u.searchParams.get('mode')!=='test'||!emptyHooks)return res.status(200).json(preflight);
 let sid=null,pid=null,steps=[],observed=[],creationAttempted=false,accountVerified=false;
 const fail=(stage,result)=>({stage,httpStatus:result.status,validationKeys:Object.keys(result.data?.errors||{}).slice(0,8)});
 async function readInvoices(){
   const l=await api('/invoices?subscription_id='+sid+'&size=10');
   if(!l.ok){steps.push(fail('list_invoices',l));return []}
   const result=[];
   for(const i of (l.data.data||[]).slice(0,5)){
     if(Date.now()-started>33000)break;
     if(!id(i.id,'in'))continue;
     const z=await api('/invoices/'+i.id);if(!z.ok)continue;const f=z.data;
     if(f.subscription?.id!==sid&&f.subscription_id!==sid)continue;
     let ch=f.charge||f.charges?.[0];
     if(!id(ch?.id,'ch')){const cs=await api('/charges?invoice_id='+i.id+'&size=3');if(cs.ok)ch=(cs.data.data||[]).find(x=>x.invoice?.id===i.id||x.invoice_id===i.id)}
     let charge=null;if(id(ch?.id,'ch')){const z=await api('/charges/'+ch.id);if(z.ok&&z.data.id===ch.id)charge=z.data}
     result.push({invoiceId:f.id,status:f.status,amount:f.amount,billingAt:f.billing_at,period:f.period?{start_at:f.period.start_at,end_at:f.period.end_at,keys:Object.keys(f.period)}:null,subscriptionBound:f.subscription?.id===sid||f.subscription_id===sid,invoiceCustomerIdPresent:id(f.customer?.id,'cus'),charge:charge?{id:charge.id,status:charge.status,amount:charge.amount,paidAmount:charge.paid_amount,paidAt:charge.paid_at,invoiceBound:charge.invoice?.id===f.id,invoiceSubscriptionBound:charge.invoice?.subscription?.id===sid||charge.invoice?.subscription_id===sid,customerBound:charge.customer?.id===f.customer?.id}:null});
   }return result
 }
 try{
    const existing=await api('/subscriptions?code='+encodeURIComponent(CODE)+'&size=5');
    if(!existing.ok||!Array.isArray(existing.data.data)||existing.data.data.some(x=>x.code===CODE))return res.status(200).json({...preflight,stage:'subscription_code_not_confirmed_unused'});
    const p=await api('/plans','POST',{name:'HOMOLOGACAO TRAFEGO SEM VALOR REAL',description:'Sandbox isolado - nao comercial',currency:'BRL',interval:'month',interval_count:1,billing_type:'prepaid',payment_methods:['credit_card'],installments:[1],items:[{name:'Homologacao',quantity:1,cycles:5,pricing_scheme:{scheme_type:'unit',price:60000}}]},CODE+'-plan');
    if(!p.ok||!id(p.data.id,'plan'))return res.status(200).json({sandboxReady:true,stage:fail('plan',p),realCharge:false});
    pid=p.data.id;steps.push({stage:'plan_created',httpStatus:p.status,interval:p.data.interval,intervalCount:p.data.interval_count});
    if(p.data.interval!=='month'||Number(p.data.interval_count)!==1)return res.status(200).json({...preflight,steps,stage:'monthly_interval_unverified'});
    creationAttempted=true;
    const s=await api('/subscriptions','POST',{code:CODE,plan_id:pid,payment_method:'credit_card',installments:1,customer:{name:'Cliente Ficticio Homologacao',email:'homologacao-trafego@example.invalid',type:'individual',document:'12345678909',document_type:'CPF'},card:{number:'4000000000000010',holder_name:'CLIENTE FICTICIO',exp_month:12,exp_year:2030,cvv:'123',billing_address:{line_1:'1, Rua de Teste',zip_code:'01001000',city:'Sao Paulo',state:'SP',country:'BR'}}},CODE+'-sub');
    if(!s.ok||!id(s.data.id,'sub')){steps.push(fail('subscription',s));throw Error('subscription_unconfirmed');}
    sid=s.data.id;accountVerified=s.data.code===CODE;steps.push({stage:'subscription_created',httpStatus:s.status,subscriptionStatus:s.data.status,codeBound:accountVerified,interval:s.data.interval,intervalCount:s.data.interval_count});
    if(!accountVerified)throw Error('identity_unverified');
    observed=await readInvoices();
    if(observed.some(i=>i.status==='paid'&&i.charge?.status==='paid')&&s.data.status==='active'){
      for(let n=2;n<=5&&Date.now()-started<30000;n++){
        const cycle=await api('/subscriptions/'+sid+'/cycles','POST',undefined,CODE+'-cycle'+n);steps.push({stage:'renewal',cycle:n,httpStatus:cycle.status,ok:cycle.ok});
        if(!cycle.ok)break;
      }
      if(Date.now()-started<28500){const later=await readInvoices();if(later.length)observed=[...new Map([...observed,...later].map(x=>[x.invoiceId,x])).values()]}
    }
 }catch {steps.push({stage:'network_or_processing_error'})}
 finally {
   if(creationAttempted&&!accountVerified){try{const found=await api('/subscriptions?code='+encodeURIComponent(CODE)+'&size=5');const exact=(found.data.data||[]).filter(x=>x.code===CODE&&id(x.id,'sub'));if(found.ok&&exact.length===1){sid=exact[0].id;accountVerified=true}}catch{}}
   if(accountVerified&&sid){try{const canceled=await api('/subscriptions/'+sid,'DELETE');steps.push({stage:'sandbox_subscription_canceled',ok:canceled.ok,httpStatus:canceled.status});const readback=await api('/subscriptions/'+sid);steps.push({stage:'sandbox_cancel_verified',ok:readback.ok&&readback.data.id===sid&&readback.data.code===CODE&&['canceled','cancelled'].includes(readback.data.status),status:readback.data.status})}catch{steps.push({stage:'sandbox_cancel_unconfirmed'})}}
   else if(creationAttempted)steps.push({stage:'sandbox_creation_or_identity_unconfirmed'});
 }
 return res.status(200).json({...preflight,steps,observed,realCharge:false,databaseTouched:false,customerMessagesSent:false})
}
export async function GET(request){let status=200;const headers={'Cache-Control':'no-store'};const res={setHeader:(k,v)=>{headers[k]=v},status:n=>{status=n;return res},json:d=>NextResponse.json(d,{status,headers}),end:()=>new NextResponse(null,{status,headers})};return run(request,res)}
