import {test} from 'node:test'
import assert from 'node:assert/strict'
import {routeCommercialEvent as route} from '../src/lib/commercialRouter.js'
test('iscas gratuitas contam como lead e nunca receita',()=>assert.deepEqual(route({kind:'free_lead',originalTag:'Isca_gratis_ebook_evs'}),{destination:'Isca_Gratuita',origin:'Isca_gratis_ebook_evs',countsAsSale:false,commercialTag:null}))
test('renovação preserva origem e entra no funil interno',()=>assert.deepEqual(route({kind:'sale',saleType:'renewal',category:'mentorship',status:'approved',originalTag:'Isca_Paga'}),{destination:'Funil_Interno',origin:'Isca_Paga',countsAsSale:true,commercialTag:'Funil_Interno'}))
test('primeiras vendas seguem categoria verificada',()=>{for(const [category,destination] of [['mentorship','Comprou_Mentoria'],['traffic','Ass_Clube_Trafego'],['low_ticket','Comprou_Perpetuo']])assert.equal(route({kind:'sale',saleType:'new',category,status:'approved'}).destination,destination)})
test('registros pendentes e categoria desconhecida aguardam revisão',()=>{assert.equal(route({kind:'sale',saleType:'new',category:'traffic',status:'pending'}).countsAsSale,false);assert.equal(route({kind:'sale',saleType:'new',category:'unknown',status:'approved'}).destination,'review')})
