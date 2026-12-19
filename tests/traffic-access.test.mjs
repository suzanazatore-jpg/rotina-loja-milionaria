import {test} from 'node:test'
import assert from 'node:assert/strict'
import {trafficAccessAllowed,trafficReportPeriodAllowed,loadTrafficAccess} from '../src/lib/trafficAccess.js'
const current=new Date('2026-10-20T20:00:00Z')
const input={profile:{status:'active'},legacy:{acesso_expira_em:'2026-10-20'},plans:[{offer_id:'1773344369'}]}
test('both traffic offers grant eligibility without an ad account',()=>{assert.equal(trafficAccessAllowed(input,current),true);assert.equal(trafficAccessAllowed({...input,plans:[{offer_id:'1715729806'}]},current),true)})
test('unrelated, removed, expired or blocked plans cannot grant traffic access',()=>{for(const x of [{...input,plans:[]},{...input,plans:[{offer_id:'1708106221'}]},{...input,profile:{status:'blocked'}},{...input,legacy:{acesso_expira_em:'2026-10-19'}},{...input,legacy:{status_assinatura:'reembolsado'}}])assert.equal(trafficAccessAllowed(x,current),false)})

const dated={profile:{status:'active'},legacy:{status_assinatura:'ativo',acesso_expira_em:'2026-12-31'},plans:[{id:'traffic',offer_id:'1715729806'}],grants:[],mappings:[{plan_id:'traffic',course_id:'map'}],enrollments:[{course_id:'map',status:'active',expires_at:'2027-01-12T02:59:59Z'}]}
const monday=new Date('2026-12-21T13:00:00Z')
const grant=(expires_at,more={})=>({grants:[{plan_id:'traffic',expires_at}],revoked_at:null,review_required:false,...more})
test('report requires a dated current traffic entitlement, not simply an active profile or another plan',()=>{
 assert.equal(trafficReportPeriodAllowed(dated,monday),true)
 for(const v of [{...dated,enrollments:[]},{...dated,enrollments:[{...dated.enrollments[0],expires_at:null}]},{...dated,enrollments:[{...dated.enrollments[0],expires_at:'2026-12-20T23:59:59Z'}]},{...dated,legacy:{acesso_expira_em:'2026-12-20'}},{...dated,legacy:{status_assinatura:'cancelado'}},{...dated,profile:{status:'blocked'}},{...dated,plans:[{id:'other',offer_id:'other'}]}]) assert.equal(trafficReportPeriodAllowed(v,monday),false)
})
test('a dated confirmed checkout grant renews delivery; expired, revoked and review-pending grants cannot use shared course',()=>{
 assert.equal(trafficReportPeriodAllowed({...dated,legacy:{acesso_expira_em:'2026-12-20'},enrollments:[],grants:[grant('2027-01-11T23:00:00Z')]},monday),true)
 for(const g of [grant('2026-12-20T23:00:00Z'),grant('2027-01-11T23:00:00Z',{revoked_at:'2026-12-18T00:00:00Z'}),grant('2027-01-11T23:00:00Z',{review_required:true})]) assert.equal(trafficReportPeriodAllowed({...dated,grants:[g]},monday),false)
 assert.equal(trafficReportPeriodAllowed({...dated,grants:[grant('2026-12-20T23:00:00Z'),grant('2027-01-11T23:00:00Z')]},monday),true)
})
test('another subscription sharing the course cannot masquerade as a traffic renewal',()=>{
 const mixed={...dated,plans:[...dated.plans,{id:'other',offer_id:'1782475247'}],mappings:[...dated.mappings,{plan_id:'other',course_id:'map'}]}
 assert.equal(trafficReportPeriodAllowed(mixed,monday),false)
 assert.equal(trafficReportPeriodAllowed({...mixed,grants:[grant('2027-01-11T23:00:00Z')]},monday),true)
})
test('manual expiry follows the Brasilia calendar; renewal resumes on the same date',()=>{
 assert.equal(trafficReportPeriodAllowed({...dated,legacy:null},new Date('2027-01-11T23:00:00Z')),true)
 assert.equal(trafficReportPeriodAllowed({...dated,legacy:null},new Date('2027-01-12T03:00:00Z')),false)
})
test('stricter weekly mode loads plan-specific sources without changing existing app eligibility',async()=>{
 const tables={profiles:dated.profile,perfis:dated.legacy,profile_plans:[{plan_id:'traffic'}],plans:dated.plans,checkout_access_grants:[],plan_courses:dated.mappings,enrollments:[]}
 const reads=[]
 const db={from(table){reads.push(table);const q={select(){return q},eq(){return q},in(){return q},maybeSingle(){return q},then(ok,fail){return Promise.resolve({data:tables[table],error:null}).then(ok,fail)}};return q}}
 assert.equal(await loadTrafficAccess(db,'u',{now:monday}),true)
 assert.equal(reads.includes('enrollments'),false)
 assert.equal(await loadTrafficAccess(db,'u',{now:monday,requireCurrentTrafficPeriod:true}),false)
 tables.enrollments=dated.enrollments
 assert.equal(await loadTrafficAccess(db,'u',{now:monday,requireCurrentTrafficPeriod:true}),true)
})
