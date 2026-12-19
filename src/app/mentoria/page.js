'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import LinkedPanelFrame from '@/app/painel/LinkedPanelFrame'
import { painelCores, useLegacyPanelTheme } from '@/app/painel/panel-theme'
import { registerContentAccess } from '@/lib/contentAccess'
import MentoriasAbrindo from './loading'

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

export default function Mentoria() {
  const router = useRouter()
  const [preview, setPreview] = useState(false)
  const [aulas, setAulas] = useState([])
  const [programas, setProgramas] = useState([])
  const [cursosMentoria, setCursosMentoria] = useState([])
  const [materiais, setMateriais] = useState([])
  const [abaConteudo, setAbaConteudo] = useState('informacoes')
  const [comentarios, setComentarios] = useState([])
  const [novoComentario, setNovoComentario] = useState('')
  const [enviandoComentario, setEnviandoComentario] = useState(false)
  const [programa, setPrograma] = useState(null)
  const [aulaId, setAulaId] = useState(null)
  const [concluidas, setConcluidas] = useState(new Set())
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [usuarioId, setUsuarioId] = useState('')
  const tema = useLegacyPanelTheme()
  const cores = preview ? painelCores : tema === 'escuro'
    ? { bg: '#0A0A0A', card: '#111111', card2: '#171717', borda: '#292929', borda2: '#333333', tx: '#FFFFFF', tx2: '#AAAAAA', tx3: '#777777', ativo: '#211E13', lateral: '#101010' }
    : { bg: '#F7F6F2', card: '#FFFFFF', card2: '#F3F1EB', borda: '#E2E0D8', borda2: '#D5D2C8', tx: '#1A1A18', tx2: '#6A6A62', tx3: '#8A8A82', ativo: '#FFF6D8', lateral: '#F0EFEA' }
  const ouroTema = preview ? 'var(--mobile-accent)' : OURO
  const fundoAcao = preview ? 'var(--mobile-fill)' : GRADIENTE
  const botaoPrincipalTema = { ...botaoPrincipal, background: fundoAcao }
  const botaoSecundarioTema = { background: cores.card2, color: cores.tx, border: `1px solid ${cores.borda2}`, borderRadius: '9px', padding: '9px 12px', fontWeight: 700, cursor: 'pointer' }
  const abaStyleTema = ativa => ({ background: 'transparent', color: ativa ? ouroTema : cores.tx3, border: 0, borderBottom: ativa ? `2px solid ${ouroTema}` : '2px solid transparent', padding: '0 0 10px', fontWeight: 800, cursor: 'pointer' })

  useEffect(() => {
    const controller = new AbortController()

    async function carregar() {
      let indoParaLogin = false
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (controller.signal.aborted) return
        if (!session?.access_token) {
          indoParaLogin = true
          router.replace('/login')
          return
        }
        const resposta = await fetch('/api/mentoria', {
          headers: { Authorization: `Bearer ${session.access_token}` },
          signal: controller.signal,
        })
        if (resposta.status === 401) {
          indoParaLogin = true
          if (!controller.signal.aborted) router.replace('/login')
          return
        }
        const dados = await resposta.json()
        if (controller.signal.aborted) return
        if (resposta.status === 403) { setErro('As Aulas da Mentoria não estão incluídas no seu plano.'); return }
        if (!resposta.ok) { setErro(dados.error || 'Não foi possível carregar as aulas da Mentoria.'); return }
        const lista = dados.aulas || []
        const liberados = dados.programas || []
        const parametros = new URLSearchParams(window.location.search)
        const aulaNaUrl = parametros.get('aula')
        const programaNaUrl = parametros.get('programa')
        setUsuarioId(dados.usuario_id)
        setPreview(dados.mobile_visual_preview === true)
        setAulas(lista)
        setMateriais(dados.materiais || [])
        setProgramas(liberados)
        setCursosMentoria(dados.cursos || [])
        setPrograma(programaNaUrl && liberados.includes(programaNaUrl) ? programaNaUrl : aulaNaUrl ? (lista.find(a => String(a.id) === String(aulaNaUrl))?.mentorship_type || null) : null)
        setAulaId(atual => {
          const selecionada = atual || aulaNaUrl
          return selecionada && lista.some(aula => String(aula.id) === String(selecionada)) ? selecionada : lista[0]?.id || null
        })
        try {
          const salvas = JSON.parse(window.localStorage.getItem(`mentoria-concluidas-${dados.usuario_id}`) || '[]')
          setConcluidas(new Set(salvas.map(String)))
        } catch (_) {}
      } catch {
        if (!controller.signal.aborted) setErro('Não foi possível carregar as aulas da Mentoria.')
      } finally {
        if (!controller.signal.aborted && !indoParaLogin) setCarregando(false)
      }
    }
    void carregar()
    return () => controller.abort()
  }, [router])

  const aulasPrograma = useMemo(() => aulas.filter(aula => (aula.mentorship_type || 'evs') === programa), [aulas, programa])
  const aulaAtual = useMemo(() => aulasPrograma.find(aula => String(aula.id) === String(aulaId)) || aulasPrograma[0], [aulasPrograma, aulaId])
  const indiceAtual = aulasPrograma.findIndex(aula => aula.id === aulaAtual?.id)
  const concluidasPrograma = aulasPrograma.filter(a => concluidas.has(String(a.id))).length
  const materiaisAula = materiais.filter(m => m.aula_id === aulaAtual?.id)
  const percentual = aulasPrograma.length ? Math.round((concluidasPrograma / aulasPrograma.length) * 100) : 0

  useEffect(() => {
    if (!usuarioId || !programa) return
    void registerContentAccess({ event_type: 'course_open', content_type: 'mentorship', content_id: programa, content_title: `Mentoria ${programa.toUpperCase()}` })
  }, [programa, usuarioId])

  useEffect(() => {
    if (!usuarioId || !aulaAtual?.id) return
    void registerContentAccess({
      event_type: 'lesson_open', content_type: 'mentorship_lesson', content_id: String(aulaAtual.id), content_title: aulaAtual.titulo,
      metadata: { mentorship_type: programa },
    })
  }, [aulaAtual?.id, aulaAtual?.titulo, programa, usuarioId])

  function abrirPrograma(tipo) {
    const curso = cursosMentoria.find(item => item.mentorship_type === tipo)
    if (curso) { router.push(`/curso/${curso.slug}`); return }
    const primeira = aulas.find(aula => (aula.mentorship_type || 'evs') === tipo)
    setPrograma(tipo)
    setAulaId(primeira?.id || null)
    router.replace(`/mentoria?programa=${tipo}`, { scroll: false })
  }

  function escolherAula(id) {
    setAbaConteudo('informacoes'); setComentarios([])
    setAulaId(id)
    router.replace(`/mentoria?programa=${programa}&aula=${id}`, { scroll: false })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function abrirMaterial(material) {
    const { data: { session } } = await supabase.auth.getSession()
    const resposta = await fetch(`/api/material-mentoria?id=${material.id}`, { headers: { Authorization: `Bearer ${session?.access_token || ''}` } })
    const data = await resposta.json(); if (data.url) window.open(data.url, '_blank', 'noopener,noreferrer')
  }

  async function carregarComentarios() {
    if (!aulaAtual) return
    const { data: { session } } = await supabase.auth.getSession()
    const resposta = await fetch(`/api/comentarios-mentoria?aula_id=${aulaAtual.id}`, { headers: { Authorization: `Bearer ${session?.access_token || ''}` } })
    const data = await resposta.json(); if (resposta.ok) setComentarios(data.comentarios || [])
  }

  async function publicarComentario(e) {
    e.preventDefault(); if (!novoComentario.trim() || !aulaAtual) return
    setEnviandoComentario(true); const { data: { session } } = await supabase.auth.getSession()
    const resposta = await fetch('/api/comentarios-mentoria', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ aula_id: aulaAtual.id, body: novoComentario.trim() }) })
    const data = await resposta.json(); if (resposta.ok) { setComentarios(c => [data.comentario, ...c]); setNovoComentario('') }
    setEnviandoComentario(false)
  }

  async function alternarConclusao() {
    if (!aulaAtual) return
    const { data: { user } } = await supabase.auth.getUser()
    const id = String(aulaAtual.id)
    setConcluidas(atual => {
      const novo = new Set(atual)
      novo.has(id) ? novo.delete(id) : novo.add(id)
      if (user) window.localStorage.setItem(`mentoria-concluidas-${user.id}`, JSON.stringify([...novo]))
      return novo
    })
  }

  if (carregando) return <MentoriasAbrindo />
  if (erro) return <Estado texto={erro} botao={() => router.push('/painel?secao=conteudos')} />

  function voltarMentorias() {
    setPrograma(null)
    setAulaId(null)
    router.replace('/mentoria')
  }

  return (
    <LinkedPanelFrame preview={preview} secao="mentoria" titulo={programa ? `Mentoria ${programa.toUpperCase()}` : 'Mentorias'}
      onBack={programa ? voltarMentorias : undefined} textoVoltar={programa ? 'Voltar às mentorias' : undefined}
      acao={programa && <span className="rotina-panel-progress-label">{percentual}% concluído</span>}>
    <div className="mentoria-page" style={preview ? undefined : { minHeight: '100vh', background: cores.bg, color: cores.tx, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {!preview && <header style={{ minHeight: '64px', padding: '12px 20px', borderBottom: `1px solid ${cores.borda}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', position: 'sticky', top: 0, zIndex: 20, background: cores.bg }}>
        <button onClick={() => programa ? (setPrograma(null), setAulaId(null), router.replace('/mentoria')) : router.push('/painel?secao=conteudos')} style={botaoSecundarioTema}>← {programa ? 'Mentorias' : 'Voltar aos conteúdos'}</button>
        <div style={{ flex: 1, minWidth: 0 }}><p style={{ margin: 0, fontSize: '10px', color: ouroTema, fontWeight: 800, letterSpacing: '.1em' }}>ROTINA DA LOJA MILIONÁRIA</p><h1 style={{ margin: '2px 0 0', fontSize: '16px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{programa ? `Mentoria ${programa.toUpperCase()}` : 'Aulas da Mentoria'}</h1></div>
        {programa && <strong style={{ fontSize: '12px', color: ouroTema, whiteSpace: 'nowrap' }}>{percentual}% concluído</strong>}
      </header>}

      {!programa ? <main className="mentoria-hub">
        {!preview && <div className="mentoria-intro"><p>MENTORIAS LIBERADAS</p><h2>Escolha sua mentoria</h2></div>}
        <div className="mentoria-capas">{programas.map(tipo => { const curso=cursosMentoria.find(item=>item.mentorship_type===tipo); return <button key={tipo} onClick={() => abrirPrograma(tipo)} className={`mentoria-capa mentoria-capa-${tipo}`}><div className="mentoria-capa-arte">{curso?.cover_image_url ? <img src={curso.cover_image_url} alt={`Capa da ${curso.title}`} style={{width:'100%',height:'100%',objectFit:'cover',position:'absolute',inset:0}} /> : <><small>SUZANA ZATORRE</small><strong>MENTORIA<br />{tipo.toUpperCase()}</strong><span>Estratégia • Equipe • Resultados</span></>}<b>▶</b></div><div className="mentoria-capa-info"><strong>{curso?.title || `Mentoria ${tipo.toUpperCase()}`}</strong><span>Aulas e encontros da sua mentoria</span></div></button> })}</div>
      </main> : <div className="mentoria-layout" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 350px', maxWidth: '1500px', margin: '0 auto' }}>
        <main style={{ padding: '26px', minWidth: 0 }}>
          {aulaAtual ? <>
            <div style={{ width: '100%', aspectRatio: '16/9', background: cores.card, border: `1px solid ${cores.borda}`, borderRadius: '16px', overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
              {aulaAtual.video_url ? <iframe src={urlVideo(aulaAtual.video_url)} title={aulaAtual.titulo} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen style={{ width: '100%', height: '100%', border: 0 }} /> : <span style={{ color: cores.tx3 }}>{preview ? 'Vídeo ainda não disponível.' : '🎬 Vídeo em breve'}</span>}
            </div>

            <div style={{ display: 'flex', gap: 22, borderBottom: `1px solid ${cores.borda}`, marginTop: 20 }}>
              <button onClick={() => setAbaConteudo('informacoes')} style={abaStyleTema(abaConteudo === 'informacoes')}>Informações</button>
              <button onClick={() => { setAbaConteudo('comentarios'); carregarComentarios() }} style={abaStyleTema(abaConteudo === 'comentarios')}>Comentários</button>
            </div>

            {abaConteudo === 'informacoes' ? <div style={{ padding: '22px 2px' }}>
              <p style={{ color: ouroTema, fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', margin: '0 0 7px' }}>Aula da Mentoria</p>
              <h2 style={{ margin: '0 0 8px', fontSize: '24px' }}>{aulaAtual.titulo}</h2>
              {aulaAtual.descricao && <p style={{ color: cores.tx2, fontSize: '14px', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{aulaAtual.descricao}</p>}
              <button onClick={alternarConclusao} style={{ ...botaoPrincipalTema, background: concluidas.has(String(aulaAtual.id)) ? '#17351F' : fundoAcao, color: concluidas.has(String(aulaAtual.id)) ? '#4ADE80' : '#0A0A0A' }}>{concluidas.has(String(aulaAtual.id)) ? '✓ Aula concluída' : 'Marcar como concluída'}</button>
            </div> : <section style={{ padding: '22px 2px' }}><h3>Comentários e dúvidas</h3><p style={{ color: cores.tx3, fontSize: 13 }}>Sua mensagem é privada e a resposta aparecerá aqui.</p><form onSubmit={publicarComentario}><textarea value={novoComentario} onChange={e => setNovoComentario(e.target.value)} maxLength={1000} placeholder="Escreva sua dúvida..." style={{ width:'100%',minHeight:95,boxSizing:'border-box',background:cores.card2,color:cores.tx,border:`1px solid ${cores.borda2}`,borderRadius:10,padding:12 }} /><button disabled={enviandoComentario} style={{...botaoPrincipalTema,marginTop:10}}>{enviandoComentario?'Enviando...':'Enviar comentário'}</button></form><div style={{display:'grid',gap:10,marginTop:18}}>{comentarios.map(c=><article key={c.id} style={{background:cores.card,border:`1px solid ${cores.borda}`,borderRadius:10,padding:13}}><p style={{margin:0,color:cores.tx}}>{c.body}</p>{(c.respostas||[]).map(r=><div key={r.id} style={{borderLeft:`2px solid ${ouroTema}`,paddingLeft:10,marginTop:12}}><strong style={{color:ouroTema,fontSize:12}}>Resposta da Suzana</strong><p>{r.body}</p></div>)}</article>)}</div></section>}
            {materiaisAula.length > 0 && <section style={{ borderTop: `1px solid ${cores.borda}`, padding: '20px 2px' }}><h3>Materiais desta aula</h3>{materiaisAula.map(m => <button key={m.id} onClick={() => abrirMaterial(m)} style={{...botaoSecundarioTema,width:'100%',textAlign:'left',marginBottom:8}}>↗ {m.title}</button>)}</section>}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', marginTop: '18px', borderTop: '1px solid #292929', paddingTop: '20px' }}>
              <button disabled={indiceAtual <= 0} onClick={() => escolherAula(aulasPrograma[indiceAtual - 1].id)} style={{ ...botaoSecundarioTema, opacity: indiceAtual <= 0 ? .35 : 1 }}>← Aula anterior</button>
              <button disabled={indiceAtual >= aulasPrograma.length - 1} onClick={() => escolherAula(aulasPrograma[indiceAtual + 1].id)} style={{ ...botaoPrincipalTema, opacity: indiceAtual >= aulasPrograma.length - 1 ? .35 : 1 }}>Próxima aula →</button>
            </div>
          </> : <Estado texto="Nenhuma aula disponível na Mentoria." />}
        </main>

        <aside style={{ borderLeft: `1px solid ${cores.borda}`, padding: '22px 16px', background: cores.lateral }}>
          <div style={{ height: '6px', background: cores.card2, borderRadius: 99, overflow: 'hidden', marginBottom: '22px' }}><div style={{ width: `${percentual}%`, height: '100%', background: fundoAcao }} /></div>
          <div style={{ border: `1px solid ${cores.borda}`, borderRadius: '12px', overflow: 'hidden' }}>
            <div style={{ width: '100%', padding: '13px', background: cores.card2, color: cores.tx, fontWeight: 800 }}>▾ Mentoria {programa.toUpperCase()} <span style={{ color: cores.tx3, fontWeight: 500 }}>· {aulasPrograma.length}</span></div>
            {aulasPrograma.map((aula, i) => <button key={aula.id} onClick={() => escolherAula(aula.id)} style={{ width: '100%', padding: '12px 13px', border: 0, borderTop: `1px solid ${cores.borda}`, background: aulaAtual?.id === aula.id ? cores.ativo : cores.card, color: aulaAtual?.id === aula.id ? ouroTema : cores.tx2, textAlign: 'left', cursor: 'pointer', display: 'flex', gap: '9px' }}><span>{concluidas.has(String(aula.id)) ? '✓' : aula.ordem || i + 1}</span><span>{aula.titulo}</span></button>)}
          </div>
        </aside>
      </div>}
      <style jsx global>{`.mentoria-hub{max-width:1100px;margin:0 auto;padding:46px 24px}.mentoria-intro p{margin:0;color:${ouroTema};font-size:11px;font-weight:900;letter-spacing:.12em}.mentoria-intro h2{font-family:Georgia,serif;font-size:32px;margin:8px 0}.mentoria-intro span{color:${cores.tx2}}.mentoria-capas{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,280px));gap:20px;margin-top:28px}.mentoria-capa{padding:0;background:${cores.card};border:1px solid ${cores.borda};border-radius:15px;overflow:hidden;color:${cores.tx};text-align:left;cursor:pointer;transition:.2s}.mentoria-capa:hover{transform:translateY(-4px);border-color:${ouroTema}}.mentoria-capa-arte{aspect-ratio:2/3;padding:24px;position:relative;display:flex;flex-direction:column;justify-content:flex-end;background:radial-gradient(circle at 75% 20%,#735c17 0,transparent 28%),linear-gradient(145deg,#050505 38%,#2c240b 70%,#050505);overflow:hidden}.mentoria-capa-cvm .mentoria-capa-arte{background:radial-gradient(circle at 75% 20%,#6a2444 0,transparent 28%),linear-gradient(145deg,#050505 38%,#321222 70%,#050505)}.mentoria-capa-arte:before{content:'';position:absolute;inset:0;background:repeating-linear-gradient(125deg,transparent 0 26px,rgba(212,175,55,.11) 27px 28px)}.mentoria-capa-arte small,.mentoria-capa-arte strong,.mentoria-capa-arte span{position:relative;z-index:1}.mentoria-capa-arte small{color:${ouroTema};font-weight:900;letter-spacing:.13em}.mentoria-capa-arte strong{font-family:Georgia,serif;font-size:38px;line-height:.95;margin:13px 0}.mentoria-capa-arte span{font-size:10px;color:#bbb}.mentoria-capa-arte b{position:absolute;right:18px;top:18px;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:rgba(0,0,0,.7);border:1px solid #777}.mentoria-capa-info{padding:15px;display:flex;flex-direction:column;gap:5px}.mentoria-capa-info span{font-size:12px;color:${cores.tx2}}@media (max-width:800px){.mentoria-layout{grid-template-columns:1fr!important}.mentoria-layout aside{border-left:0!important;border-top:1px solid ${cores.borda}!important}.mentoria-layout main{padding:18px!important}.mentoria-hub{padding:28px 18px}.mentoria-capas{grid-template-columns:repeat(2,minmax(0,1fr))}.mentoria-capa-arte{padding:15px}.mentoria-capa-arte strong{font-size:27px}}@media (max-width:520px){.mentoria-page > header strong{font-size:10px!important}.mentoria-capas{grid-template-columns:1fr}.mentoria-capa{max-width:280px}}`}</style>
    </div>
    </LinkedPanelFrame>
  )
}

const botaoSecundario = { background: '#171717', color: '#DDD', border: '1px solid #333', borderRadius: '9px', padding: '9px 12px', fontWeight: 700, cursor: 'pointer' }
const botaoPrincipal = { background: GRADIENTE, color: '#0A0A0A', border: 0, borderRadius: '9px', padding: '10px 14px', fontWeight: 900, cursor: 'pointer' }
const abaStyle = ativa => ({ background: 'transparent', color: ativa ? OURO : '#777', border: 0, borderBottom: ativa ? `2px solid ${OURO}` : '2px solid transparent', padding: '0 0 10px', fontWeight: 800, cursor: 'pointer' })

function Estado({ texto, botao }) {
  const claro = useLegacyPanelTheme() === 'claro'
  return <div style={{ minHeight: '100vh', background: claro ? '#F7F6F2' : '#0A0A0A', color: claro ? '#6A6A62' : '#AAA', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 20 }}><div><p>{texto}</p>{botao && <button onClick={botao} style={botaoPrincipal}>Voltar aos conteúdos</button>}</div></div>
}
