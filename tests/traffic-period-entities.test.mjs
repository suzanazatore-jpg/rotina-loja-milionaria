import {test} from 'node:test'
import assert from 'node:assert/strict'
import {trafficPeriodEntities} from '../src/lib/trafficPeriodEntities.js'
const row=(date,spend,results=1)=>({id:'ad-1',name:'Ad',campaign_id:'c',metric_date:date,spend,impressions:100,link_click:2,reach:80,frequency:1.25,results:{value:results},result_label:'Live da Su'})
const monthly={meta_account_id:'a',period_start:'2026-10-01',period_end:'2026-10-22',collected_at:'2026-10-23',payload:{ads:[{id:'ad-1',spend:900,image_url:'https://example.com/month.jpg'}],campaigns:[],adsets:[],entity_daily_dates:['2026-10-21','2026-10-22'],daily_ads:[row('2026-10-21',10),row('2026-10-22',20,2)],daily_campaigns:[],daily_adsets:[]}}
test('yesterday uses yesterday details and reuses only image metadata from monthly collection',()=>{const d=trafficPeriodEntities([monthly],'a','2026-10-22','2026-10-22');assert.equal(d.complete,true);assert.equal(d.ads[0].spend,20);assert.equal(d.ads[0].results,2);assert.equal(d.ads[0].cost,10);assert.equal(d.ads[0].image_url,'https://example.com/month.jpg');assert.equal(d.ads[0].reach,80)})
test('custom interval sums additive metrics and recomputes ratios without adding reach',()=>{const d=trafficPeriodEntities([monthly],'a','2026-10-21','2026-10-22');assert.equal(d.ads[0].spend,30);assert.equal(d.ads[0].cost,10);assert.equal(d.ads[0].cpc,7.5);assert.equal(d.ads[0].reach,null);assert.equal(d.ads[0].frequency,null)})
test('fresh daily values replace old ones without duplication; other accounts never contribute',()=>{const newer={...monthly,collected_at:'2026-10-24',payload:{...monthly.payload,daily_ads:[row('2026-10-22',40,4)]}};const other={...newer,meta_account_id:'b',payload:{...newer.payload,ads:[{id:'ad-1',image_url:'https://example.com/private-b.jpg'}]}};const d=trafficPeriodEntities([monthly,newer,other],'a','2026-10-22','2026-10-22');assert.equal(d.ads[0].spend,40);assert.ok(!d.ads[0].image_urls.includes('https://example.com/private-b.jpg'))})
test('missing dates remain incomplete, while a verified empty date is a complete zero-delivery day',()=>{assert.equal(trafficPeriodEntities([monthly],'a','2026-10-20','2026-10-22').complete,false);const s={...monthly,payload:{...monthly.payload,entity_daily_dates:['2026-10-20'],daily_ads:[]}};const d=trafficPeriodEntities([s],'a','2026-10-20','2026-10-20');assert.equal(d.complete,true);assert.deepEqual(d.ads,[])})
test('an exact collected interval takes precedence over daily aggregation',()=>{assert.equal(trafficPeriodEntities([monthly],'a','2026-10-01','2026-10-22').ads[0].spend,900)})
test('different result events cannot be ranked as the same conversion',()=>{const s={...monthly,payload:{...monthly.payload,daily_ads:[row('2026-10-21',10),{...row('2026-10-22',20),result_label:'Compra'}]}};const d=trafficPeriodEntities([s],'a','2026-10-21','2026-10-22');assert.equal(d.ads[0].results,null);assert.equal(d.ads[0].cost,null)})

test('a snapshot with verified totals only does not claim to contain complete ad details', () => {
 const summary = {meta_account_id:'a',period_start:'2026-10-10',period_end:'2026-10-10',
  payload:{details_complete:false, totals:{spend:10},campaigns:[],adsets:[],ads:[]}}
 const result = trafficPeriodEntities([summary],'a','2026-10-10','2026-10-10')
 assert.equal(result.complete, false)
 assert.equal(result.days, 0)
})
