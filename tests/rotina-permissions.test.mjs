import test from 'node:test'
import assert from 'node:assert/strict'
import { activeAppAccess, appContentKeys } from '../src/lib/appContentAccessServer.js'

const active = { status: 'active' }

test('permissão de uso exige perfil ativo e respeita a situação da assinatura', () => {
  assert.equal(activeAppAccess(active, { status_assinatura: 'ativo' }), true)
  assert.equal(activeAppAccess(active, null), true)
  assert.equal(activeAppAccess(null, { status_assinatura: 'ativo' }), false)
  assert.equal(activeAppAccess({ status: 'blocked' }, { status_assinatura: 'ativo' }), false)
  for (const suspended of ['atrasado', 'cancelado', 'reembolsado', 'reembolsada', 'refunded']) {
    assert.equal(activeAppAccess(active, { status_assinatura: suspended }), false)
  }
})

test('o plano à vista vale até o fim do dia no Brasil', () => {
  const legacy = { tipo_acesso: 'avista', acesso_expira_em: '2026-12-19' }
  assert.equal(activeAppAccess(active, legacy, new Date('2026-12-20T02:59:59Z')), true)
  assert.equal(activeAppAccess(active, legacy, new Date('2026-12-20T03:00:00Z')), false)
})

test('o catálogo da loja só usa os planos do usuário autenticado e descarta duplicatas', async () => {
  const user = { id: 'loja-a', email: 'teste@example.test' }
  let requestedPlans = null
  const db = {
    from(table) {
      return {
        select() { return this },
        eq(_column, id) {
          assert.equal(id, user.id)
          return table === 'profile_plans' ? { data: [{ plan_id: 'campanhas' }, { plan_id: 'cursos' }] } : this
        },
        maybeSingle: async () => ({ data: table === 'profiles' ? active : { status_assinatura: 'ativo' } }),
        in(column, ids) {
          assert.equal(table, 'plan_app_contents')
          assert.equal(column, 'plan_id')
          requestedPlans = ids
          return { data: [{ content_key: 'campaigns' }, { content_key: 'assistant' }, { content_key: 'campaigns' }] }
        },
      }
    },
  }
  assert.deepEqual(await appContentKeys(db, user), ['campaigns', 'assistant'])
  assert.deepEqual(requestedPlans, ['campanhas', 'cursos'])
})
