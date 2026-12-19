import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const src=await readFile(new URL('../src/app/admin/alunas/page.js',import.meta.url),'utf8')
const extract=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)))
const {formatarData,fimDoVencimento,estaDesativada,vencimentoInfo}=new Function('Date',extract('function formatarData(iso)','function formatarDataHora(iso)')+extract('function fimDoVencimento(iso)','// Regra de status exibida')+extract('function vencimentoInfo(aluna)','const CORES_TOM')+';return {formatarData,fimDoVencimento,estaDesativada,vencimentoInfo};')(class extends Date {static now(){return new Date('2027-01-11T13:00:00Z').getTime()}})
test('datas civis do vencimento são exibidas sem deslocar um dia',()=>{assert.equal(formatarData('2027-01-11'),'11/01/2027');assert.equal(formatarData('2027-03-14'),'14/03/2027');assert.equal(formatarData('2027-01-12T02:00:00Z'),'11/01/2027')})
test('dia de vencimento inteiro permanece válido em Brasília',()=>{assert.equal(estaDesativada({acesso_expira_em:'2027-01-11'}),false);assert.equal(estaDesativada({acesso_expira_em:'2027-01-10'}),true);assert.equal(new Date(fimDoVencimento('2027-01-11')).toISOString(),'2027-01-12T02:59:59.999Z');assert.equal(vencimentoInfo({proxima_cobranca_em:'2027-01-11'}).label,'renova em');assert.equal(vencimentoInfo({acesso_expira_em:'2027-01-11'}).label,'acesso até')})
