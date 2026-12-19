import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../src/app/api/protocolo/route.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export /gm, '')

function setup({ allowed = true } = {}) {
  const queries = []
  const rows = {
    courses: { id: 'course', is_published: true, protocol_enabled: true },
    profiles: { role: 'aluna', status: 'active' },
    perfis: null,
    enrollments: allowed ? { id: 'access' } : null,
    lessons: [{ id: 'lesson' }],
    materials: [{ id: 'material', lesson_id: 'lesson' }],
    protocol_runs: null,
    protocol_entries: [],
    protocol_sales: [],
  }
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: 'aluna', email: 'aluna@example.test' } } }) },
    from(table) {
      const filters = []
      queries.push({ table, filters })
      const q = {
        select() { return q },
        eq(...pair) { filters.push(pair); return q },
        not(...args) { filters.push(['not', ...args]); return q },
        limit(n) { filters.push(['limit', n]); return q },
        order() { return q },
        or() { return q },
        maybeSingle() { return q },
        then(resolve) { return Promise.resolve({ data: rows[table] }).then(resolve) },
      }
      return q
    },
  }
  const ctx = vm.createContext({ Response, URL, Intl, Date, createClient: () => db, process: { env: {} } })
  vm.runInContext(source + '\nthis.handler = GET', ctx)
  const run = view => ctx.handler(new Request(`https://app.example.test/api/protocolo?slug=desafio${view ? `&view=${view}` : ''}`, {
    headers: { Authorization: 'Bearer test' },
  }))
  return { run, queries }
}

test('consulta inicial agrupa dados da aluna, aulas publicadas e materiais do Desafio', async () => {
  const s = setup()
  const response = await s.run('aulas')
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Cache-Control'), /private, no-store/)
  const body = await response.json()
  assert.equal(body.course.id, 'course')
  assert.deepEqual(body.lessons, [{ id: 'lesson' }])
  assert.deepEqual(body.materials, [{ id: 'material', lesson_id: 'lesson' }])
  assert.equal(body.mobile_visual_preview, false)
  for (const table of ['lessons', 'materials']) {
    const { filters } = s.queries.find(query => query.table === table)
    assert.ok(filters.some(([field, value]) => field === 'course_id' && value === 'course'))
    assert.ok(filters.some(([field, value]) => field === 'is_published' && value === true))
  }
  assert.ok(s.queries.find(query => query.table === 'materials').filters.some(filter => filter.join() === 'not,lesson_id,is,'))
  const estado = await (await s.run()).json()
  assert.deepEqual(Object.keys(estado).sort(), ['entries', 'run', 'sales', 'today'])
})

test('consulta inicial só busca aulas e materiais se o acesso estiver liberado', async () => {
  const s = setup({ allowed: false })
  assert.equal((await s.run('aulas')).status, 403)
  assert.equal(s.queries.some(({ table }) => ['lessons', 'materials', 'protocol_runs'].includes(table)), false)
})
