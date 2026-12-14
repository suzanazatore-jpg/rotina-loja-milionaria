'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BRAND_FIELDS, BRAND_TONES, analyzeBrandVoice, hasBrandBasics, normalizeBrand } from '@/lib/storeBrandVoice'
import { EIXOS_RAIO_X, PERGUNTAS_RAIO_X } from '@/lib/raioX'
import { supabase } from '@/lib/supabase'
import styles from './diagnostico.module.css'

const LOGIN = '/login?next=%2Fdiagnostico'

const campos = [
  ['name', 'Nome da loja'],
  ['segment', 'O que sua loja vende'],
  ['audience', 'Quem compra de você'],
  ['differentiator', 'Por que a cliente escolhe sua loja'],
  ['instagram', 'Instagram'],
  ['bio', 'Bio do Instagram'],
  ['examples', 'Exemplos de como sua loja escreve'],
  ['vocabulary', 'Expressões que sua loja usa'],
  ['avoid', 'Palavras que você prefere evitar'],
]

const motivos = {
  privado: 'Seu perfil está privado, então não conseguimos ler pelo @.',
  'nao-encontrado': 'Não encontramos esse @ no Instagram.',
  indisponivel: 'A leitura automática pelo @ ainda não está ligada.',
  falhou: 'Não conseguimos ler o perfil agora.',
}

async function chamar(session, options = {}) {
  // Sem login (link público), a aluna é identificada pelo e-mail da compra.
  const publico = session?.publico
  const url = publico
    ? `/api/diagnostico/publico${options.body ? '' : `?email=${encodeURIComponent(session.email)}`}`
    : '/api/diagnostico'
  const body = options.body && publico ? JSON.stringify({ ...JSON.parse(options.body), email: session.email }) : options.body
  const response = await fetch(url, {
    ...options,
    body,
    headers: { ...(publico ? {} : { Authorization: `Bearer ${session.access_token}` }), ...(body ? { 'Content-Type': 'application/json' } : {}) },
  })
  const data = await response.json().catch(() => ({}))
  return { response, data }
}

const beneficios = [
  'O conteúdo do mês da Suzana já adaptado para a sua loja, sem começar do zero',
  'Mensagens de venda no tom da sua loja, prontas para copiar e mandar',
  'O ponto de atenção número 1 da sua loja e o que fazer nos próximos 7 dias',
]

// Reduz o print no próprio celular antes de enviar (máx. 1280 px, JPEG).
function reduzirImagem(file) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader()
    leitor.onerror = reject
    leitor.onload = () => {
      const img = new Image()
      img.onerror = reject
      img.onload = () => {
        const escala = Math.min(1, 1280 / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * escala)
        canvas.height = Math.round(img.height * escala)
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.8))
      }
      img.src = leitor.result
    }
    leitor.readAsDataURL(file)
  })
}

export default function DiagnosticoFlow({ publico = false }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [jaEnviado, setJaEnviado] = useState(false)
  const [etapa, setEtapa] = useState('carregando')
  const [instagram, setInstagram] = useState('')
  const [motivo, setMotivo] = useState('')
  const [prints, setPrints] = useState([])
  const [brand, setBrand] = useState(() => normalizeBrand())
  const [tone, setTone] = useState('')
  const [respostas, setRespostas] = useState({})
  const [pergunta, setPergunta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [resultado, setResultado] = useState(null)

  useEffect(() => {
    let ativo = true
    async function carregar() {
      if (publico) {
        const doLink = new URLSearchParams(window.location.search).get('email') || new URLSearchParams(window.location.hash.slice(1)).get('email') || ''
        setEmail(doLink.trim().toLowerCase())
        if (doLink) {
          const { data } = await chamar({ publico: true, email: doLink.trim().toLowerCase() })
          if (ativo && data.status === 'concluido') setJaEnviado(true)
        }
        if (ativo) setEtapa('inicio')
        return
      }
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace(LOGIN); return }
      const { response, data } = await chamar(session)
      if (!ativo) return
      if (response.status === 401) { router.replace(LOGIN); return }
      if (data.status === 'sem-acesso') { router.replace('/painel'); return }
      if (data.profile?.brand) {
        setBrand(normalizeBrand(data.profile.brand))
        setTone(data.profile.voice?.tone || '')
        setInstagram(data.profile.brand.instagram || '')
      }
      if (data.diagnosis?.respostas) setRespostas(data.diagnosis.respostas)
      setEtapa('inicio')
    }
    carregar().catch(() => { if (ativo) { setErro('Não foi possível abrir o diagnóstico. Recarregue a página.'); setEtapa('inicio') } })
    return () => { ativo = false }
  }, [router, publico])

  // Dentro da página de obrigado (iframe), avisa a altura para o quadro crescer junto.
  useEffect(() => {
    if (!publico || window.parent === window) return undefined
    const enviar = () => window.parent.postMessage({ type: 'rotina-diagnostico:resize', height: document.documentElement.scrollHeight }, '*')
    enviar()
    const observer = new ResizeObserver(enviar)
    observer.observe(document.body)
    return () => observer.disconnect()
  }, [publico])

  async function sessao() {
    if (publico) {
      const valido = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
      if (!valido) { setErro('Digite o e-mail que você usou na compra.'); setEtapa('inicio'); return null }
      return { publico: true, email: email.trim().toLowerCase() }
    }
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) router.replace(LOGIN)
    return session
  }

  function tratarBloqueio(response, data) {
    if (response.status === 409 && data.jaPreenchido) { setJaEnviado(true); setEtapa('inicio'); return true }
    if (response.status === 429 && data.limite) { setErro(data.error); setPergunta(0); setEtapa('perguntas'); return true }
    return false
  }

  async function pular() {
    const session = await sessao()
    if (!session) return
    await chamar(session, { method: 'POST', body: JSON.stringify({ action: 'pular' }) }).catch(() => {})
    router.replace('/painel')
  }

  function aplicarLeitura(data) {
    setBrand(atual => {
      const lido = normalizeBrand(data.brand)
      return Object.fromEntries(Object.keys(BRAND_FIELDS).map(key => [key, lido[key] || atual[key] || '']))
    })
    setTone(data.tone || '')
    setPergunta(0)
    setEtapa('perguntas')
  }

  async function lerInstagram(event) {
    event.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      const session = await sessao()
      if (!session) return
      const { response, data } = await chamar(session, { method: 'POST', body: JSON.stringify({ action: 'ler-instagram', instagram }) })
      if (tratarBloqueio(response, data)) return
      if (!response.ok) throw new Error(data.error || 'Não foi possível ler o perfil.')
      if (data.fallback) { setMotivo(motivos[data.reason] || motivos.falhou); setEtapa('prints'); return }
      aplicarLeitura(data)
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setOcupado(false)
    }
  }

  async function escolherPrints(event) {
    setErro('')
    const arquivos = [...(event.target.files || [])].filter(file => file.type.startsWith('image/')).slice(0, 3)
    try {
      setPrints(await Promise.all(arquivos.map(reduzirImagem)))
    } catch {
      setErro('Não conseguimos abrir essas imagens. Tente outros prints.')
    }
  }

  async function lerPrints() {
    setErro('')
    setOcupado(true)
    try {
      const session = await sessao()
      if (!session) return
      const { response, data } = await chamar(session, { method: 'POST', body: JSON.stringify({ action: 'ler-prints', images: prints, instagram }) })
      if (tratarBloqueio(response, data)) return
      if (!response.ok) throw new Error(data.error || 'Não foi possível ler os prints.')
      aplicarLeitura(data)
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setOcupado(false)
    }
  }

  function responder(id, valor) {
    const proximas = { ...respostas, [id]: valor }
    setRespostas(proximas)
    if (pergunta < PERGUNTAS_RAIO_X.length - 1) setPergunta(pergunta + 1)
    else setEtapa('conferir')
  }

  async function salvar(event) {
    event.preventDefault()
    const normalizada = normalizeBrand(brand)
    if (!hasBrandBasics(normalizada)) { setErro('Preencha o nome da loja, o que vende e quem compra de você.'); return }
    setErro('')
    setOcupado(true)
    try {
      const session = await sessao()
      if (!session) return
      const { response, data } = await chamar(session, { method: 'POST', body: JSON.stringify({ action: 'salvar', brand: normalizada, tone, diagnosis: respostas }) })
      if (tratarBloqueio(response, data)) return
      if (!response.ok) throw new Error(data.error || 'Não foi possível salvar.')
      setResultado(data.resultado)
      setEtapa('pronto')
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setOcupado(false)
    }
  }

  function sessaoPublicaValida() {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) { setErro(''); return true }
    setErro('Digite o e-mail que você usou na compra.')
    return false
  }

  const voz = hasBrandBasics(normalizeBrand(brand)) ? analyzeBrandVoice(normalizeBrand(brand), tone) : null
  const passo = { inicio: 0, instagram: 1, prints: 1, perguntas: 2, conferir: 3, pronto: 3 }[etapa] ?? 0

  return <main className={styles.page}>
    <div className={styles.shell}>
      <p className={styles.marca}>ROTINA DA LOJA MILIONÁRIA</p>
      {etapa !== 'carregando' && etapa !== 'inicio' && <ol className={styles.passos} aria-label="Etapas">
        {['Seu perfil', 'Diagnóstico', 'Conferir'].map((nome, index) => <li key={nome} aria-current={passo === index + 1 ? 'step' : undefined} className={passo > index + 1 ? styles.feito : undefined}>{nome}</li>)}
      </ol>}
      {erro && <p className={styles.erro} role="alert">{erro}</p>}

      {etapa === 'carregando' && <p role="status">Carregando…</p>}

      {etapa === 'inicio' && publico && jaEnviado && <section className={styles.card}>
        <h1>O perfil da sua loja já foi enviado</h1>
        <p>Está tudo certo. Quando você entrar no app, os posts e as mensagens já vão sair com a cara da sua loja. Se quiser ajustar algo, é só abrir Minha marca, no menu Conta.</p>
        <a className={styles.primario} href={`/login#${new URLSearchParams({ email }).toString()}`} target="_top">Entrar no app</a>
      </section>}

      {etapa === 'inicio' && publico && !jaEnviado && <form className={styles.card} onSubmit={event => { event.preventDefault(); if (sessaoPublicaValida()) setEtapa('instagram') }}>
        <p className={styles.contador}>Último passo da sua compra</p>
        <h1>Deixe o app com a cara da sua loja em 3 minutos</h1>
        <p>Conte como é a sua loja e nós preparamos tudo para você: os conteúdos e as mensagens do app vão sair no jeito que a <strong>sua</strong> loja fala, e você recebe o diagnóstico da loja com o plano dos próximos 7 dias.</p>
        <ul className={styles.lista}>{beneficios.map(item => <li key={item}>{item}</li>)}</ul>
        <label>E-mail que você usou na compra
          <input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="seu@email.com" autoComplete="email" required />
        </label>
        <button className={styles.primario} type="submit">Quero o app com a cara da minha loja</button>
      </form>}

      {etapa === 'inicio' && !publico && <section className={styles.card}>
        <h1>Vamos montar o perfil da sua loja</h1>
        <p>Em cerca de 3 minutos, o app aprende como a sua loja fala e onde está o maior ponto de atenção. Com isso, os agentes escrevem posts e mensagens com a cara da sua loja.</p>
        <ol className={styles.lista}>
          <li><strong>Seu Instagram:</strong> você informa o @ e nós lemos o perfil.</li>
          <li><strong>Diagnóstico:</strong> 8 perguntas rápidas sobre a loja.</li>
          <li><strong>Conferir:</strong> você confere o que montamos e ajusta se quiser.</li>
        </ol>
        <button className={styles.primario} type="button" onClick={() => setEtapa('instagram')}>Começar</button>
        <button className={styles.secundario} type="button" onClick={pular}>Fazer depois</button>
      </section>}

      {etapa === 'instagram' && <form className={styles.card} onSubmit={lerInstagram}>
        <h1>Qual é o Instagram da sua loja?</h1>
        <p>Vamos ler a bio e as legendas dos últimos posts para entender como a sua loja fala.</p>
        <label>@ da loja
          <input value={instagram} onChange={event => setInstagram(event.target.value)} placeholder="@sualoja" autoCapitalize="none" autoCorrect="off" inputMode="text" required disabled={ocupado} />
        </label>
        <button className={styles.primario} type="submit" disabled={ocupado}>{ocupado ? 'Lendo seu perfil… pode levar até 1 minuto' : 'Ler meu perfil'}</button>
        <button className={styles.secundario} type="button" disabled={ocupado} onClick={() => { setMotivo(''); setEtapa('prints') }}>Prefiro enviar prints do perfil</button>
        <button className={styles.link} type="button" disabled={ocupado} onClick={() => { setPergunta(0); setEtapa('perguntas') }}>Minha loja não tem Instagram</button>
      </form>}

      {etapa === 'prints' && <section className={styles.card}>
        <h1>Envie prints do seu perfil</h1>
        {motivo && <p className={styles.aviso}>{motivo} Sem problema: com prints funciona do mesmo jeito.</p>}
        <p>Tire até 3 prints: o topo do perfil (com a bio) e 1 ou 2 posts abertos com a legenda.</p>
        <label className={styles.upload}>
          <span>{prints.length ? `${prints.length} ${prints.length === 1 ? 'print escolhido' : 'prints escolhidos'} · trocar` : 'Escolher prints'}</span>
          <input type="file" accept="image/*" multiple onChange={escolherPrints} disabled={ocupado} />
        </label>
        {prints.length > 0 && <div className={styles.miniaturas}>{prints.map((src, index) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={index} src={src} alt={`Print ${index + 1}`} />
        ))}</div>}
        <button className={styles.primario} type="button" disabled={ocupado || !prints.length} onClick={lerPrints}>{ocupado ? 'Lendo os prints…' : 'Ler os prints'}</button>
        <button className={styles.secundario} type="button" disabled={ocupado} onClick={() => setEtapa('instagram')}>Voltar</button>
      </section>}

      {etapa === 'perguntas' && (() => {
        const atual = PERGUNTAS_RAIO_X[pergunta]
        return <section className={styles.card}>
          <p className={styles.contador}>Pergunta {pergunta + 1} de {PERGUNTAS_RAIO_X.length}</p>
          <h1>{atual.titulo}</h1>
          <p>{atual.apoio}</p>
          <div className={styles.opcoes}>
            {atual.opcoes.map(([id, rotulo]) => <button key={id} type="button" aria-pressed={respostas[atual.id] === id} onClick={() => responder(atual.id, id)}>{rotulo}</button>)}
          </div>
          {pergunta > 0 && <button className={styles.link} type="button" onClick={() => setPergunta(pergunta - 1)}>← Pergunta anterior</button>}
        </section>
      })()}

      {etapa === 'conferir' && <form className={styles.card} onSubmit={salvar}>
        <h1>É assim que a sua loja fala?</h1>
        <p>Montamos o perfil com o que encontramos. Confira e ajuste o que quiser antes de salvar.</p>
        <div className={styles.campos}>
          {campos.map(([key, rotulo]) => {
            const Campo = BRAND_FIELDS[key] >= 300 ? 'textarea' : 'input'
            return <label key={key} className={Campo === 'textarea' ? styles.largo : undefined}>{rotulo}
              <Campo value={brand[key]} maxLength={BRAND_FIELDS[key]} rows={Campo === 'textarea' ? (key === 'examples' ? 5 : 3) : undefined} onChange={event => setBrand(atual => ({ ...atual, [key]: event.target.value }))} disabled={ocupado} />
            </label>
          })}
          <label className={styles.largo}>Tom de voz
            <select value={tone || voz?.tone || ''} onChange={event => setTone(event.target.value)} disabled={ocupado}>
              {Object.entries(BRAND_TONES).map(([valor, { label }]) => <option key={valor} value={valor}>{label}</option>)}
            </select>
          </label>
        </div>
        {voz && <blockquote className={styles.exemplo}><small>Exemplo de como os agentes vão escrever</small>{voz.example}</blockquote>}
        <button className={styles.primario} type="submit" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar e entrar no app'}</button>
      </form>}

      {etapa === 'pronto' && <section className={styles.card}>
        <h1>Perfil da loja pronto!</h1>
        <p>A partir de agora, o agente de Conteúdo personalizado escreve com a voz da sua loja. Você pode ajustar quando quiser em Minha marca, no menu Conta.</p>
        {resultado && <div className={styles.resultado}>
          <small>SEU MAIOR PONTO DE ATENÇÃO</small>
          <strong>{EIXOS_RAIO_X[resultado.gargalo]?.nome}: {EIXOS_RAIO_X[resultado.gargalo]?.descricao}</strong>
          <ol>{resultado.plano.map(([dia, titulo]) => <li key={dia}><b>{dia}</b> · {titulo}</li>)}</ol>
        </div>}
        {publico
          ? <a className={styles.primario} href={`/login#${new URLSearchParams({ email }).toString()}`} target="_top">Entrar no app</a>
          : <button className={styles.primario} type="button" onClick={() => router.replace('/painel')}>Ir para o app</button>}
      </section>}
    </div>
  </main>
}
