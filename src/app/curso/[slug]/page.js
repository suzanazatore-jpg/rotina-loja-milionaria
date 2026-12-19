'use client'

import { use, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import LinkedPanelFrame, { useLinkedPanelPreview } from '@/app/painel/LinkedPanelFrame'
import { painelCores, useLegacyPanelTheme } from '@/app/painel/panel-theme'
import { canOpenCourse } from '@/lib/courseAccess'
import { registerContentAccess } from '@/lib/contentAccess'
import { AskAgentButton, agenteDaAula } from '@/app/components/AgentChat'
import CursoAbrindo from './loading'

const OURO = '#D4AF37'
const GRADIENTE = 'linear-gradient(135deg, #D4AF37, #F5D76E)'

function urlVideo(url) {
  if (!url) return ''
  try {
    const parsed = new URL(url)
    if (parsed.hostname.includes('youtube.com')) {
      const id = parsed.searchParams.get('v')
      if (id) return `https://www.youtube.com/embed/${id}`
      if (parsed.pathname.includes('/embed/')) return url
    }
    if (parsed.hostname === 'youtu.be') return `https://www.youtube.com/embed/${parsed.pathname.slice(1)}`
    if (parsed.hostname.includes('vimeo.com') && !parsed.hostname.includes('player.')) return `https://player.vimeo.com/video/${parsed.pathname.split('/').filter(Boolean).pop()}`
  } catch (_) {}
  return url
}

export default function Curso({ params }) {
  const { slug } = use(params)
  const router = useRouter()
  const preview = useLinkedPanelPreview()
  const busca = useSearchParams()
  const [usuario, setUsuario] = useState(null)
  const [curso, setCurso] = useState(null)
  const [modulos, setModulos] = useState([])
  const [aulas, setAulas] = useState([])
  const [materiais, setMateriais] = useState([])
  const [concluidas, setConcluidas] = useState(new Set())
  const [aulaId, setAulaId] = useState(busca.get('aula'))
  const [abertos, setAbertos] = useState(new Set())
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [aba, setAba] = useState('informacoes')
  const [comentarios, setComentarios] = useState([])
  const [novoComentario, setNovoComentario] = useState('')
  const [enviandoComentario, setEnviandoComentario] = useState(false)
  const [erroComentario, setErroComentario] = useState('')
  const tema = useLegacyPanelTheme()
  const cores = preview ? painelCores : tema === 'escuro'
    ? { bg: '#0A0A0A', card: '#111111', card2: '#171717', card3: '#191919', borda: '#292929', borda2: '#333333', tx: '#FFFFFF', tx2: '#AAAAAA', tx3: '#777777', ativo: '#211E13', lateral: '#101010' }
    : { bg: '#F7F6F2', card: '#FFFFFF', card2: '#F3F1EB', card3: '#FFFFFF', borda: '#E2E0D8', borda2: '#D5D2C8', tx: '#1A1A18', tx2: '#6A6A62', tx3: '#8A8A82', ativo: '#FFF6D8', lateral: '#F0EFEA' }
  const ouroTema = preview ? 'var(--mobile-accent)' : OURO
  const fundoAcao = preview ? 'var(--mobile-fill)' : GRADIENTE
  const botaoPrincipalTema = { ...botaoPrincipal, background: fundoAcao }
  const botaoSecundarioTema = { background: cores.card2, color: cores.tx, border: `1px solid ${cores.borda2}`, borderRadius: '9px', padding: '9px 12px', fontWeight: 700, cursor: 'pointer' }
  const abaStyleTema = ativa => ({ background: 'transparent', color: ativa ? ouroTema : cores.tx3, border: 0, borderBottom: ativa ? `2px solid ${ouroTema}` : '2px solid transparent', padding: '0 0 10px', fontWeight: 800, cursor: 'pointer' })

  useEffect(() => {
    async function carregar() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.replace('/login'); return }
      setUsuario(user)
      const adminPorEmail = user.email === 'suporte@suzanazatorre.com.br'
      const [{ data: cursoData }, { data: perfil }] = await Promise.all([
        supabase.from('courses').select('*').eq('slug', slug).eq('is_published', true).maybeSingle(),
        adminPorEmail ? { data: null } : supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      ])
      if (!cursoData) { setErro('Curso não encontrado ou não publicado.'); setCarregando(false); return }

      if (!adminPorEmail && perfil?.role !== 'admin' && !await canOpenCourse(supabase, user.id, cursoData)) {
        setErro(cursoData.is_mentorship ? 'Esta mentoria não está liberada para o seu acesso.' : 'Este curso não está liberado para o seu acesso.')
        setCarregando(false)
        return
      }

      if (cursoData.protocol_enabled) { router.replace(`/protocolo/${slug}`); return }

      const [mods, lessons, mats, progress] = await Promise.all([
        supabase.from('modules').select('*').eq('course_id', cursoData.id).eq('is_published', true).order('sort_order'),
        supabase.from('lessons').select('*').eq('course_id', cursoData.id).eq('is_published', true).order('sort_order'),
        supabase.from('materials').select('*').eq('course_id', cursoData.id).eq('is_published', true).order('sort_order'),
        supabase.from('lesson_progress').select('lesson_id,completed').eq('profile_id', user.id).eq('completed', true),
      ])
      const lista = lessons.data || []
      setCurso(cursoData); setModulos(mods.data || []); setAulas(lista); setMateriais(mats.data || [])
      const feitas = new Set((progress.data || []).map(item => item.lesson_id))
      const proxima = cursoData.is_mentorship ? lista[0] : lista.find(aula => !feitas.has(aula.id)) || lista[0]
      setConcluidas(feitas)
      setAulaId(atual => atual && lista.some(aula => aula.id === atual) ? atual : proxima?.id || null)
      setAbertos(new Set((mods.data || []).slice(0, 1).map(modulo => modulo.id)))
      setCarregando(false)
    }
    carregar()
  }, [router, slug])

  const aulaAtual = useMemo(() => aulas.find(aula => aula.id === aulaId) || aulas[0], [aulas, aulaId])
  const indiceAtual = aulas.findIndex(aula => aula.id === aulaAtual?.id)
  const materiaisAula = materiais.filter(item => item.lesson_id === aulaAtual?.id)
  const percentual = aulas.length ? Math.round((concluidas.size / aulas.length) * 100) : 0

  useEffect(() => {
    if (!curso?.id || !usuario?.id) return
    void registerContentAccess({ event_type: 'course_open', content_type: 'course', content_id: curso.id, content_title: curso.title })
  }, [curso?.id, curso?.title, usuario?.id])

  useEffect(() => {
    if (!aulaAtual?.id || !usuario?.id) return
    void registerContentAccess({
      event_type: 'lesson_open',
      content_type: 'lesson',
      content_id: aulaAtual.id,
      content_title: aulaAtual.title,
      metadata: { course_id: curso?.id, course_title: curso?.title },
    })
  }, [aulaAtual?.id, aulaAtual?.title, curso?.id, curso?.title, usuario?.id])

  function escolherAula(id) {
    setAulaId(id)
    router.replace(`/curso/${slug}?aula=${id}`, { scroll: false })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function alternarConclusao() {
    if (!usuario || !aulaAtual) return
    const concluida = concluidas.has(aulaAtual.id)
    const { data: existente } = await supabase.from('lesson_progress').select('id').eq('profile_id', usuario.id).eq('lesson_id', aulaAtual.id).maybeSingle()
    const valores = { completed: !concluida, completed_at: !concluida ? new Date().toISOString() : null, updated_at: new Date().toISOString() }
    const resposta = existente
      ? await supabase.from('lesson_progress').update(valores).eq('id', existente.id)
      : await supabase.from('lesson_progress').insert({ profile_id: usuario.id, lesson_id: aulaAtual.id, ...valores })
    if (!resposta.error) setConcluidas(atual => { const novo = new Set(atual); concluida ? novo.delete(aulaAtual.id) : novo.add(aulaAtual.id); return novo })
  }

  async function abrirMaterial(material) {
    const { data: { session } } = await supabase.auth.getSession()
    const resposta = await fetch(`/api/material-curso?id=${material.id}`, { headers: { Authorization: `Bearer ${session?.access_token || ''}` } })
    const data = await resposta.json()
    if (data.url) window.open(data.url, '_blank', 'noopener,noreferrer')
  }

  async function carregarComentarios(lessonId) {
    if (!lessonId || !curso?.comments_enabled) return
    const { data: { session } } = await supabase.auth.getSession()
    const resposta = await fetch(`/api/comentarios?lesson_id=${lessonId}`, { headers: { Authorization: `Bearer ${session?.access_token || ''}` } })
    const data = await resposta.json()
    if (resposta.ok) setComentarios(data.comentarios || [])
  }

  useEffect(() => { setComentarios([]); setAba('informacoes'); if (aulaAtual?.id) carregarComentarios(aulaAtual.id) }, [aulaAtual?.id, curso?.comments_enabled])

  async function publicarComentario(event) {
    event.preventDefault()
    const texto = novoComentario.trim()
    if (!texto || !aulaAtual) return
    setEnviandoComentario(true); setErroComentario('')
    const { data: { session } } = await supabase.auth.getSession()
    const resposta = await fetch('/api/comentarios', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ lesson_id: aulaAtual.id, body: texto }) })
    const data = await resposta.json()
    if (resposta.ok) { setComentarios(atual => [data.comentario, ...atual]); setNovoComentario('') } else setErroComentario(data.error || 'Não foi possível publicar.')
    setEnviandoComentario(false)
  }

  if (carregando) return <CursoAbrindo />
  if (erro) return <Estado texto={erro} botao={() => router.push('/painel?secao=conteudos')} />

  return (
    <LinkedPanelFrame preview={preview} modoAula secao={curso.is_mentorship ? 'mentoria' : 'cursos'} titulo={curso.title}
      textoVoltar={curso.is_mentorship ? 'Voltar às mentorias' : 'Voltar aos cursos'}
      onBack={() => router.push(curso.is_mentorship ? '/mentoria' : '/painel?secao=cursos')}
      acao={<span className="rotina-panel-progress-label">{percentual}% concluído</span>}>
    <div style={preview ? undefined : { minHeight: '100vh', background: cores.bg, color: cores.tx, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {!preview && <header style={{ minHeight: '64px', padding: '12px 20px', borderBottom: `1px solid ${cores.borda}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', position: 'sticky', top: 0, zIndex: 20, background: cores.bg }}>
        <button onClick={() => router.push('/painel?secao=conteudos')} style={botaoSecundarioTema}>← Voltar aos conteúdos</button>
        <div style={{ flex: 1, minWidth: 0 }}><p style={{ margin: 0, fontSize: '10px', color: ouroTema, fontWeight: 800, letterSpacing: '.1em' }}>ROTINA DA LOJA MILIONÁRIA</p><h1 style={{ margin: '2px 0 0', fontSize: '16px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{curso.title}</h1></div>
        <strong style={{ fontSize: '12px', color: ouroTema }}>{percentual}% concluído</strong>
      </header>}

      <div className="curso-layout" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 350px', maxWidth: '1500px', margin: '0 auto' }}>
        <main style={{ padding: '26px', minWidth: 0 }}>
          {aulaAtual ? <>
            <div className="curso-video" style={{ width: '100%', aspectRatio: '16/9', background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: '16px', overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
              {aulaAtual.video_url ? <iframe src={urlVideo(aulaAtual.video_url)} title={aulaAtual.title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen style={{ width: '100%', height: '100%', border: 0 }} /> : <span style={{ color: cores.tx3 }}>{preview ? 'Vídeo ainda não disponível.' : '🎬 Vídeo em breve'}</span>}
            </div>
            <div style={{ display: 'flex', gap: 22, borderBottom: `1px solid ${cores.borda}`, marginTop: 20 }}>
              <button onClick={() => setAba('informacoes')} style={abaStyleTema(aba === 'informacoes')}>Informações</button>
              {curso.comments_enabled !== false && <button onClick={() => setAba('comentarios')} style={abaStyleTema(aba === 'comentarios')}>Comentários</button>}
            </div>
            {aba === 'informacoes' ? <div style={{ padding: '22px 2px' }}>
              <p style={{ color: ouroTema, fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', margin: '0 0 7px' }}>{aulaAtual.duration_label || 'Aula do curso'}</p>
              <h2 style={{ margin: '0 0 8px', fontSize: '24px' }}>{aulaAtual.title}</h2>
              {aulaAtual.description && <p style={{ color: cores.tx2, fontSize: '14px', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{aulaAtual.description}</p>}
              {(() => {
                const agente = agenteDaAula(`${aulaAtual.title} ${aulaAtual.description || ''}`)
                return <div style={{ margin: '4px 0 14px' }}><AskAgentButton mode={agente.mode} label={agente.label} prompt={agente.prompt}
                  context={`Curso: ${curso.title}\nAula: ${aulaAtual.title}\nResumo da aula: ${aulaAtual.description || 'sem resumo cadastrado'}`} /></div>
              })()}
              <button onClick={alternarConclusao} style={{ ...botaoPrincipalTema, background: concluidas.has(aulaAtual.id) ? '#17351F' : fundoAcao, color: concluidas.has(aulaAtual.id) ? '#4ADE80' : '#0A0A0A' }}>{concluidas.has(aulaAtual.id) ? '✓ Aula concluída' : 'Marcar como concluída'}</button>
            </div> : <section style={{ padding: '22px 2px' }}>
              <h3 style={{ margin: '0 0 5px', fontSize: 18 }}>Comentários e dúvidas</h3>
              <p style={{ color: cores.tx3, fontSize: 13, margin: '0 0 18px' }}>Envie sua pergunta. A resposta da Suzana aparecerá aqui.</p>
              <form onSubmit={publicarComentario} style={{ background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: 14, padding: 14, marginBottom: 18 }}>
                <textarea value={novoComentario} onChange={event => setNovoComentario(event.target.value)} maxLength={1000} required placeholder="Escreva seu comentário ou sua dúvida..." style={{ width: '100%', minHeight: 92, resize: 'vertical', boxSizing: 'border-box', background: cores.card3, color: cores.tx, border: `1px solid ${cores.borda2}`, borderRadius: 10, padding: 12, font: 'inherit', outlineColor: ouroTema }} />
                {erroComentario && <p style={{ color: '#F87171', fontSize: 12, margin: '8px 0 0' }}>{erroComentario}</p>}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}><button disabled={enviandoComentario} style={{ ...botaoPrincipalTema, opacity: enviandoComentario ? .6 : 1 }}>{enviandoComentario ? 'Publicando...' : 'Publicar comentário'}</button></div>
              </form>
              {comentarios.length ? <div style={{ display: 'grid', gap: 12 }}>{comentarios.map(comentario => <article key={comentario.id} style={{ background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: 12, padding: 15 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><strong style={{ fontSize: 13 }}>Sua pergunta</strong><time style={{ color: '#777', fontSize: 11 }}>{new Date(comentario.created_at).toLocaleDateString('pt-BR')}</time></div>
                <p style={{ color: cores.tx2, fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: '9px 0 0' }}>{comentario.body}</p>
                {(comentario.respostas || []).map(resposta => <div key={resposta.id} style={{ borderLeft: `2px solid ${ouroTema}`, paddingLeft: 12, marginTop: 14 }}><strong style={{ color: ouroTema, fontSize: 12 }}>Resposta da Suzana</strong><p style={{ color: cores.tx, fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: '5px 0 0' }}>{resposta.body}</p></div>)}
              </article>)}</div> : <div style={{ border: `1px dashed ${cores.borda2}`, borderRadius: 12, padding: 26, color: cores.tx3, textAlign: 'center', fontSize: 13 }}>Você ainda não enviou comentários nesta aula.</div>}
            </section>}
            {materiaisAula.length > 0 && <section style={{ borderTop: `1px solid ${cores.borda}`, padding: '20px 2px' }}><h3 style={{ fontSize: '16px', margin: '0 0 12px' }}>Materiais desta aula</h3>{materiaisAula.map(material => <button key={material.id} onClick={() => abrirMaterial(material)} style={{ ...botaoSecundarioTema, display: 'block', width: '100%', textAlign: 'left', marginBottom: '8px', padding: '13px' }}>↗ {material.title}</button>)}</section>}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', marginTop: '18px' }}>
              <button disabled={indiceAtual <= 0} onClick={() => escolherAula(aulas[indiceAtual - 1].id)} style={{ ...botaoSecundarioTema, opacity: indiceAtual <= 0 ? .35 : 1 }}>← Aula anterior</button>
              <button disabled={indiceAtual >= aulas.length - 1} onClick={() => escolherAula(aulas[indiceAtual + 1].id)} style={{ ...botaoPrincipalTema, opacity: indiceAtual >= aulas.length - 1 ? .35 : 1 }}>Próxima aula →</button>
            </div>
          </> : <Estado texto="Nenhuma aula publicada neste curso." />}
        </main>

        <aside style={{ borderLeft: `1px solid ${cores.borda}`, padding: '22px 16px', background: cores.lateral }}>
          <div style={{ height: '6px', background: cores.card2, borderRadius: 99, overflow: 'hidden', marginBottom: '22px' }}><div style={{ width: `${percentual}%`, height: '100%', background: fundoAcao }} /></div>
          {modulos.map(modulo => {
            const lista = aulas.filter(aula => aula.module_id === modulo.id)
            const aberto = abertos.has(modulo.id)
            return <div key={modulo.id} style={{ border: `1px solid ${cores.borda}`, borderRadius: '12px', marginBottom: '10px', overflow: 'hidden' }}>
              <button onClick={() => setAbertos(atual => { const novo = new Set(atual); novo.has(modulo.id) ? novo.delete(modulo.id) : novo.add(modulo.id); return novo })} style={{ width: '100%', padding: '13px', background: cores.card2, color: cores.tx, border: 0, textAlign: 'left', fontWeight: 800, cursor: 'pointer' }}>{aberto ? '▾' : '▸'} {modulo.title} <span style={{ color: cores.tx3, fontWeight: 500 }}>· {lista.length}</span></button>
              {aberto && lista.map((aula, i) => <button key={aula.id} onClick={() => escolherAula(aula.id)} style={{ width: '100%', padding: '12px 13px', border: 0, borderTop: `1px solid ${cores.borda}`, background: aulaAtual?.id === aula.id ? cores.ativo : cores.card, color: aulaAtual?.id === aula.id ? ouroTema : cores.tx2, textAlign: 'left', cursor: 'pointer', display: 'flex', gap: '9px' }}><span>{concluidas.has(aula.id) ? '✓' : i + 1}</span><span>{aula.title}</span></button>)}
            </div>
          })}
        </aside>
      </div>
      <style jsx global>{`@media (max-width: 800px){.curso-layout{grid-template-columns:1fr!important}.curso-layout aside{border-left:0!important;border-top:1px solid ${cores.borda}!important}.curso-layout main{padding:18px!important}}`}</style>
    </div>
    </LinkedPanelFrame>
  )
}

const botaoSecundario = { background: '#171717', color: '#DDD', border: '1px solid #333', borderRadius: '9px', padding: '9px 12px', fontWeight: 700, cursor: 'pointer' }
const botaoPrincipal = { background: GRADIENTE, color: '#0A0A0A', border: 0, borderRadius: '9px', padding: '10px 14px', fontWeight: 900, cursor: 'pointer' }
const abaStyle = ativa => ({ background: 'transparent', color: ativa ? OURO : '#777', border: 0, borderBottom: ativa ? `2px solid ${OURO}` : '2px solid transparent', padding: '0 0 10px', fontWeight: 800, cursor: 'pointer' })

function Estado({ texto, botao }) {
  const claro = useLegacyPanelTheme() === 'claro'
  return <div style={{ minHeight: '100vh', background: claro ? '#F7F6F2' : '#0A0A0A', color: claro ? '#6A6A62' : '#AAA', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24 }}><div><p>{texto}</p>{botao && <button onClick={botao} style={botaoPrincipal}>Voltar aos conteúdos</button>}</div></div>
}
