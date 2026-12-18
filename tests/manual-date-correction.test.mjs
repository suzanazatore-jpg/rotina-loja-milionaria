import test from 'node:test'
import assert from 'node:assert/strict'
import {validateManualDateCorrection} from '../src/lib/manualSales.js'
const base={id:'00000000-0000-4000-8000-000000000001',correction_id:'00000000-0000-4000-8000-000000000002',expected_revision:0,sale_date:'2026-12-11',payment_date:'2026-12-12',reason:' Data informada incorretamente '}
const now=new Date('2026-12-18T12:00:00Z')
test('mantém datas distintas e envia apenas parâmetros da correção',()=>{
const p=validateManualDateCorrection({...base,amount:9999},now);assert.equal(p.p_sale_date,'2026-12-11');assert.equal(p.p_payment_date,'2026-12-12');assert.equal(p.p_reason,'Data informada incorretamente');assert.equal(p.amount,undefined)
})
test('rejeita datas falsas, futuras, classificação das datas inválida e revisão inválida',()=>{
for(const c of [{payment_date:'2026-12-19'},{sale_date:'2026-02-31'},{sale_date:'2026-12-13'},{reason:'x'},{expected_revision:-1},{id:'inválido'}])assert.throws(()=>validateManualDateCorrection({...base,...c},now))
})
