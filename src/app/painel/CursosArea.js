'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { activeCourseEnrollments, isRegularCourse } from '@/lib/courseAccess'

export default function CursosArea({ cores, ouro, ouroGrad, authenticatedUser = null, onBack = null, editorial = false }) {
  const [cursos, setCursos] = useState([])
  const [carrosseis, setCarrosseis] = useState([])
  const [progresso, setProgresso] = useState({})
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    let ativo = true
    async function carregar() {
      const [{ data: { session } }, userResult] = await Promise.all([
        supabase.auth.getSession(),
        authenticatedUser ? Promise.resolve(null) : supabase.auth.getUser(),
      ])
      const user = authenticatedUser || userResult?.data?.user
      if (!user) {
        if (ativo) setCarregando(false)
        return
      }

      const ehAdmin = user.email === 'suporte@suzanazatorre.com.br'
      const campos = 'id,slug,title,subtitle,description,cover_image_url,sort_order,is_published,is_mentorship,protocol_enabled'
      const cursosQuery = ehAdmin
        ? supabase.from('courses').select(campos).eq('is_published', true)
        : activeCourseEnrollments(supabase, user.id, `courses(${campos})`)

      const carrosseisPromise = fetch('/api/carrosseis', { headers: { Authorization: `Bearer ${session?.access_token}` } })
        .then(async resposta => ({ ok: resposta.ok, dados: await resposta.json() }))

      const [cursosResult, carrosseisResult] = await Promise.allSettled([cursosQuery, carrosseisPromise])
      if (cursosResult.status === 'rejected' || cursosResult.value.error) {
        if (ativo) { setErro(true); setCarregando(false) }
        return
      }

      const liberados = (cursosResult.value.data || [])
        .map(item => ehAdmin ? item : item.courses)
        .filter(isRegularCourse)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))

      const carouselData = carrosseisResult.status === 'fulfilled' && carrosseisResult.value.ok
        ? carrosseisResult.value.dados.carrosseis || []
        : []
      if (ativo) setCarrosseis(carouselData)

      if (liberados.length) {
        const ids = liberados.map(curso => curso.id)
        const [{ data: aulas }, { data: concluidas }] = await Promise.all([
          supabase.from('lessons').select('id,course_id').in('course_id', ids).eq('is_published', true),
          supabase.from('lesson_progress').select('lesson_id,completed').eq('profile_id', user.id).eq('completed', true),
        ])
        const concluidasIds = new Set((concluidas || []).map(item => item.lesson_id))
        const mapa = {}
        ids.forEach(id => {
          const lista = (aulas || []).filter(aula => aula.course_id === id)
          const feitas = lista.filter(aula => concluidasIds.has(aula.id)).length
          mapa[id] = { total: lista.length, feitas, percentual: lista.length ? Math.round((feitas / lista.length) * 100) : 0 }
        })
        if (ativo) setProgresso(mapa)
      }
      if (ativo) { setErro(false); setCursos(liberados); setCarregando(false) }
    }
    carregar()
    return () => { ativo = false }
  }, [authenticatedUser])

  const temCursos = useMemo(() => cursos.length > 0, [cursos])
  const secoes = useMemo(() => {
    if (!carrosseis.length) return [{ id: 'meus-cursos', title: '', subtitle: '', courses: cursos }]
    const porId = Object.fromEntries(cursos.map(curso => [curso.id, curso]))
    const configuradas = carrosseis.map(item => ({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      courses: (item.course_ids || []).map(id => porId[id]).filter(Boolean),
    })).filter(item => item.courses.length)
    const exibidos = new Set(configuradas.flatMap(secao => secao.courses.map(curso => curso.id)))
    const restantes = cursos.filter(curso => !exibidos.has(curso.id))
    if (restantes.length) configuradas.push({ id: 'outros-cursos', title: '', subtitle: '', courses: restantes })
    return configuradas
  }, [carrosseis, cursos])

  if (carregando) return <p style={{ color: cores.tx2, textAlign: 'center', padding: '50px 0' }}>Carregando seus cursos...</p>

  return (
    <div className="rotina-panel-course-area" style={{ maxWidth: '1100px', margin: '0 auto' }}>
      {!editorial && onBack && <button onClick={onBack} style={{ background: 'transparent', border: `1px solid ${cores.borda}`, borderRadius: '9px', color: cores.tx, padding: '9px 12px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', marginBottom: '16px' }}>← Voltar</button>}
      {!editorial && <div style={{ marginBottom: '20px' }}>
        <h2 style={{ fontSize: '22px', fontWeight: 900, margin: 0, color: cores.tx }}>🎓 Meus Cursos</h2>
      </div>}

      {erro ? (
        <p role="alert" style={{ color: cores.tx2, textAlign: 'center', padding: '36px 0' }}>Não foi possível carregar seus cursos. Tente abrir a seção novamente.</p>
      ) : !temCursos ? (
        <div style={{ background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: '16px', padding: '50px 20px', textAlign: 'center' }}>
          <div style={{ fontSize: '42px', marginBottom: '10px' }}>🔒</div>
          <h3 style={{ fontSize: '16px', color: cores.tx, margin: '0 0 6px' }}>Nenhum curso liberado ainda</h3>
          <p style={{ fontSize: '13px', color: cores.tx2, margin: 0 }}>Quando um curso for liberado para você, ele aparecerá aqui.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '27px' }}>
          {secoes.map(secao => <section key={secao.id}>
            {(secao.title || secao.subtitle) && <div style={{ marginBottom: '11px' }}>{secao.title && <h3 style={{ fontSize: '18px', fontWeight: 900, color: cores.tx, margin: 0 }}>{secao.title}</h3>}{secao.subtitle && <p style={{ fontSize: '12px', color: cores.tx2, margin: '4px 0 0' }}>{secao.subtitle}</p>}</div>}
            <div className="rotina-panel-course-list" style={{ display: 'flex', gap: '16px', overflowX: 'auto', padding: '2px 2px 10px', scrollSnapType: 'x proximity' }}>
          {secao.courses.map(curso => {
            const p = progresso[curso.id] || { total: 0, feitas: 0, percentual: 0 }
            const href = curso.protocol_enabled ? `/protocolo/${curso.slug}` : `/curso/${curso.slug}`
            const action = curso.protocol_enabled ? 'Abrir protocolo' : p.feitas === 0 && p.total > 0 ? 'Começar curso' : p.feitas < p.total ? 'Continuar de onde parei' : 'Ver aulas'
            return (
              <Link key={curso.id} href={href} style={{ width: '220px', flex: '0 0 220px', scrollSnapAlign: 'start', background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: '16px', overflow: 'hidden', color: cores.tx, textDecoration: 'none' }}>
                <div style={{ position: 'relative', aspectRatio: '2/3', background: cores.card2, overflow: 'hidden' }}>
                  {curso.cover_image_url ? <img src={curso.cover_image_url} alt={`Capa do curso ${curso.title}`} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontSize: '38px' }}>🎓</div>}
                  <span aria-hidden="true" style={{ position: 'absolute', top: 16, right: 16, width: 38, height: 38, display: 'grid', placeItems: 'center', borderRadius: '50%', color: '#fff', background: 'rgba(20,20,20,.78)', border: '1px solid rgba(255,255,255,.24)', backdropFilter: 'blur(6px)', fontSize: 15 }}>▷</span>
                </div>
                <div style={{ padding: '16px' }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 800, color: cores.tx, margin: '0 0 4px' }}>{curso.title}</h3>
                  <p style={{ fontSize: '12px', color: cores.tx2, margin: '0 0 14px', minHeight: '18px' }}>{curso.subtitle || curso.description || 'Acesse as aulas do curso.'}</p>
                  <div style={{ height: '6px', background: cores.card2, borderRadius: '99px', overflow: 'hidden' }}><div style={{ width: `${p.percentual}%`, height: '100%', background: ouroGrad }} /></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '7px', fontSize: '11px', color: cores.tx2 }}><span>{p.feitas} de {p.total} aulas</span><strong style={{ color: ouro }}>{p.percentual}%</strong></div>
                  <p style={{ margin: '12px 0 0', fontSize: '14px', fontWeight: 800 }}>{action} →</p>
                </div>
              </Link>
            )
          })}
            </div>
          </section>)}
        </div>
      )}
    </div>
  )
}
