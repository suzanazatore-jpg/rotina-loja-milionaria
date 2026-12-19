import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createHmac} from 'node:crypto';
let source=await readFile(new URL('../src/lib/trafficNotificationChannels.js',import.meta.url),'utf8');source=source.replace("import {sendPushNotification,getVapidPublicKey} from './pushNotifications'","const sendPushNotification=async()=>{};const getVapidPublicKey=()=>''");
const {sendTrafficChannel}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const profile={name:'Cliente Fictícia',phone:'5584999990000'},notice={title:'relatório',body:'pronto',period:'14/12/2026 a 20/12/2026',path:'/trafego?from=2026-12-14&to=2026-12-20',ruleId:'traffic-weekly:2026-12-14:2026-12-20'},id='88888888-8888-4888-8888-888888888888';
test('weekly sender signs both supported ingress forms and accepts only a Meta receipt',async()=>{
 const old=globalThis.fetch,oldEnv=process.env.TRAFFIC_REPORT_WHATSAPP_WEBHOOK_URL;
 try {
 for(const endpoint of ['https://example.invalid/functions/v1/webhook-entrada?k=fixture-key-123456','https://example.invalid/api/papo_reto/webhooks/fixture-key-123456']){
 process.env.TRAFFIC_REPORT_WHATSAPP_WEBHOOK_URL=endpoint;
 globalThis.fetch=async(_url,req)=>{const b=JSON.parse(req.body);const sign='sha256='+createHmac('sha256','fixture-key-123456').update(JSON.stringify([b.evento,b.delivery_id,b.phone,b.semana,b.report_url,b.issued_at,b.current_plan_verified])).digest('hex');assert.equal(b.traffic_signature,sign);return Response.json({ok:true,resultado:'ok',whatsapp:'accepted',delivery_id:id,meta_message_id:'wamid.fixture'})};
 assert.deepEqual(await sendTrafficChannel({},profile,'whatsapp',notice,id),{status:'accepted',id:'wamid.fixture'});
 }
 globalThis.fetch=async()=>Response.json({ok:true,resultado:'parcial'});await assert.rejects(()=>sendTrafficChannel({},profile,'whatsapp',notice,id),/não confirmou/);
 globalThis.fetch=async()=>Response.json({ok:true,resultado:'ignorado',whatsapp:'skipped'});assert.equal((await sendTrafficChannel({},profile,'whatsapp',notice,id)).status,'skipped');
 globalThis.fetch=async()=>{throw Error('should not send')};assert.equal((await sendTrafficChannel({},profile,'whatsapp',{...notice,ruleId:'traffic-test'},id)).status,'skipped');
 }finally{globalThis.fetch=old;if(oldEnv===undefined)delete process.env.TRAFFIC_REPORT_WHATSAPP_WEBHOOK_URL;else process.env.TRAFFIC_REPORT_WHATSAPP_WEBHOOK_URL=oldEnv}
});
