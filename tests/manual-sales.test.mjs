import {test} from 'node:test'
import assert from 'node:assert/strict'
import {matchesProduct,parseReais,validateManualSale} from '../src/lib/manualSales.js'
const id='00000000-0000-4000-8000-000000000001'
const record={request_id:id,product_id:id,offer_id:id,customer_id:id,sale_type:'renewal',payment_date:'2026-12-14',external_amount:'1000,00',account:'Nubank',external_reference:'E-fixture-1',origin_hint:'Isca_gratis_ebook_evs',checkout_order_id:id}
test('busca por nome, código, código da oferta e acentos',()=>{const p={name:'Implementação EVS',code:1708106221,offers:[{name:'Oferta 3M',guru_offer_id:'171819'}]};for(const q of ['implementacao','1708106221','171819','3m'])assert.equal(matchesProduct(p,q),true);assert.equal(matchesProduct(p,'xyz'),false)})
test('busca combina palavras separadas, produto e uma mesma oferta',()=>{
  const p={name:'Gestão de Anúncios Pagos - Assinatura',code:1715729806,active:true,offers:[
    {name:'Mensalidade negociada - Mirella (uso interno)',id:'offer-mirella',active:false},
    {name:'Plano Infinity 1K',id:'offer-infinity',active:true},
  ]}
  for(const q of ['gestao anuncios','ANUNCIOS  gestao','1715729806 mirella','assinatura negociada','mirella',''])assert.equal(matchesProduct(p,q),true,q)
  assert.equal(matchesProduct(p,'mirella infinity'),false)
  assert.equal(matchesProduct({name:'Gestão de Tráfego Pago - 3M'},'gestão tráfego'),true)
  assert.equal(matchesProduct({name:'Gestão de Tráfego Pago - 3M'},'tráfego moda'),false)
})
test('centavos exatos e valores inválidos',()=>{assert.equal(parseReais('1000,45'),100045);assert.equal(parseReais('600'),60000);for(const v of ['0','-1','12.345','abc',''])assert.equal(parseReais(v),null)})
test('renovação informa intenção, sem atribuir etiqueta na Central',()=>{const parsed=validateManualSale({...record,crm_tag_hint:'Funil_Interno',product_tag:'Não aplicar',commercial_tag:'Não aplicar'});assert.equal(parsed.origin_hint,record.origin_hint);assert.equal(parsed.crm_tag_hint,'Funil_Interno');assert.equal(parsed.commercial_tag,undefined);assert.equal(parsed.product_tag,undefined);assert.equal(parsed.external_amount_cents,100000);assert.equal(parsed.checkout_order_id,id)})
test('não vincula checkout de cliente não selecionada',()=>assert.throws(()=>validateManualSale({...record,customer_id:null,name:'Cliente',email:'test@example.com',phone:'84999990000'}),/pedido/))
test('rejeita data e valor inválidos',()=>{assert.throws(()=>validateManualSale({...record,payment_date:'2026-02-30'}),/data/);assert.throws(()=>validateManualSale({...record,external_amount:'-600'}),/valor/)})

test('referência bancária obrigatória para evitar duplicidade entre sessões',()=>assert.throws(()=>validateManualSale({...record,external_reference:''}),/referência/))
import {appendResponseChunk} from '../src/lib/checkoutOutboundServer.js'
test('catálogo grande não sofre truncamento do limite dos recibos',()=>{
  const data=JSON.stringify({tags:Array.from({length:100},(_,i)=>({code:String(1000000000+i),name:'Produto_comercial_de_teste_'+i}))})
  const small=appendResponseChunk({body:'',truncated:false},data,2048)
  assert.equal(small.truncated,true)
  assert.equal(small.body.length,2048)
  const large=appendResponseChunk(appendResponseChunk({body:'',truncated:false},data.slice(0,3000),32768),data.slice(3000),32768)
  assert.equal(large.truncated,false)
  assert.equal(JSON.parse(large.body).tags.length,100)
})
