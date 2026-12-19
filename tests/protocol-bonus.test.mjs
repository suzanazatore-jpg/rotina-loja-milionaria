import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../src/app/api/bonus/route.js', import.meta.url), 'utf8')
  .replace("'@supabase/supabase-js'", JSON.stringify(import.meta.resolve('@supabase/supabase-js')))
  .replace("'next/server'", JSON.stringify(import.meta.resolve('next/server.js')))
const { GET } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)

test('aplica o curso tanto à lista dos bônus quanto à assinatura de cada PDF', async () => {
  const desafio = '9276bff2-8bbe-4ff9-83f1-c3ba8323bc7d'
  const outroCurso = '9296bff2-8bbe-4ff9-83f1-c3ba8323bc7d'
  const materiais = [
    { id: 'bonus-desafio', title: 'Bônus do desafio', course_id: desafio, file_url: 'storage://course-materials/bonus.pdf' },
    { id: 'bonus-outro', title: 'Bônus de outro curso', course_id: outroCurso, file_url: 'storage://course-materials/outro.pdf' },
  ]
  const originalFetch = globalThis.fetch
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
  let matriculas = [desafio, outroCurso]
  const assinados = []
  globalThis.fetch = async input => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (url.pathname.endsWith('/auth/v1/user')) return Response.json({ id: 'aluna-teste', email: 'aluna@example.test' })
    if (url.pathname.endsWith('/profiles')) return Response.json([{ role: 'student', status: 'active' }])
    if (url.pathname.endsWith('/perfis')) return Response.json([{ tipo_acesso: 'mensal', status_assinatura: 'ativo' }])
    if (url.pathname.endsWith('/enrollments')) return Response.json(matriculas.map(course_id => ({ course_id })))
    if (url.pathname.endsWith('/materials')) {
      const filtros = url.searchParams.getAll('course_id')
      const id = url.searchParams.get('id')?.slice(3)
      return Response.json(materiais.filter(item =>
        (!id || item.id === id) && filtros.every(filtro => filtro.startsWith('eq.')
          ? item.course_id === filtro.slice(3)
          : filtro.slice(4, -1).split(',').includes(item.course_id))))
    }
    if (url.pathname.includes('/object/sign/course-materials/')) {
      assinados.push(url.pathname.split('/').at(-1))
      return Response.json({ signedURL: '/object/sign/course-materials/bonus.pdf?token=fixture' })
    }
    throw new Error(`Rota inesperada: ${url.pathname}`)
  }
  const request = (query = '') => new Request(`https://app.example.test/api/bonus?${query}`, {
    headers: { Authorization: 'Bearer sessao-ficticia' },
  })
  try {
    const lista = await GET(request(`course_id=${desafio}`))
    assert.equal(lista.status, 200)
    assert.equal(lista.headers.get('Cache-Control'), 'private, no-store')
    assert.deepEqual((await lista.json()).materials.map(item => item.id), ['bonus-desafio'])
    assert.equal((await GET(request(`course_id=${desafio}&id=bonus-outro`))).status, 404)
    assert.equal((await GET(request(`course_id=${desafio}&id=bonus-desafio`))).status, 200)
    assert.deepEqual(assinados, ['bonus.pdf'])
    matriculas = [outroCurso]
    assert.deepEqual(await (await GET(request(`course_id=${desafio}`))).json(), { materials: [] })
    assert.equal((await GET(request(`course_id=${desafio}&id=bonus-desafio`))).status, 404)
    assert.equal((await GET(request('course_id=invalido'))).status, 400)
    assert.deepEqual(assinados, ['bonus.pdf'])
  } finally {
    globalThis.fetch = originalFetch
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl
    if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey
  }
})
