import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { calendarPdfFormats } from '@/lib/calendarPdfFormats'

const ADMIN_EMAIL = 'suporte@suzanazatorre.com.br'
const BUCKET = 'calendarios'
const MAX_FILE_SIZE = 20 * 1024 * 1024
const TIPOS_PERMITIDOS = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']

function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
}

async function autorizar(request, supabase) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '')
  if (!token) return false
  const { data: { user } } = await supabase.auth.getUser(token)
  return user?.email === ADMIN_EMAIL
}

function tituloPadrao(mesAno) {
  const [ano, mes] = String(mesAno).split('-')
  return `Calendário de ${MESES[Number(mes) - 1] || ''} ${ano}`.trim()
}

async function comLinks(supabase, itens) {
  return Promise.all((itens || []).map(async item => {
    if (item.storage_bucket === BUCKET && item.arquivo_nome) {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrl(item.arquivo_nome, 3600)
      return { ...item, arquivo_url: data?.signedUrl || null }
    }
    return item
  }))
}

export async function GET(request) {
  const supabase = adminClient()
  if (!await autorizar(request, supabase)) return NextResponse.json({ error: 'Não autorizado.' }, { status: 403 })
  const [calendar, documents] = await Promise.all([
    supabase.from('calendario').select('*').order('mes_ano', { ascending: false }),
    supabase.from('monthly_content_documents').select('mes_ano,formato').in('formato', Object.keys(calendarPdfFormats)),
  ])
  if (calendar.error) return NextResponse.json({ error: calendar.error.message }, { status: 500 })
  return NextResponse.json({ calendarios: await comLinks(supabase, calendar.data), pdfs: documents.data || [] })
}

export async function POST(request) {
  const supabase = adminClient()
  if (!await autorizar(request, supabase)) return NextResponse.json({ error: 'Não autorizado.' }, { status: 403 })
  try {
    const form = await request.formData()
    const arquivo = form.get('arquivo')
    const mesAno = String(form.get('mes_ano') || '')
    const titulo = String(form.get('titulo') || '').trim() || tituloPadrao(mesAno)
    const descricao = String(form.get('descricao') || '').trim() || null
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mesAno)) throw new Error('Selecione um mês válido.')
    if (!arquivo || typeof arquivo.arrayBuffer !== 'function' || arquivo.size === 0) throw new Error('Escolha o arquivo PDF ou Word.')
    const extensao = String(arquivo.name || '').split('.').pop()?.toLowerCase()
    if (!TIPOS_PERMITIDOS[extensao]) throw new Error('Envie um arquivo PDF ou Word (.doc ou .docx).')
    if (arquivo.size > MAX_FILE_SIZE) throw new Error('O arquivo deve ter no máximo 20 MB.')

    const { data: existente } = await supabase.from('calendario').select('*').eq('mes_ano', mesAno).maybeSingle()
    const caminho = `${mesAno}/${crypto.randomUUID()}.${extensao}`
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(caminho, await arquivo.arrayBuffer(), { contentType: TIPOS_PERMITIDOS[extensao], cacheControl: '3600', upsert: false })
    if (uploadError) throw new Error(`Não foi possível subir o material: ${uploadError.message}`)

    const registro = { ordem: 1, mes_ano: mesAno, titulo, descricao, arquivo_url: null, arquivo_nome: caminho, storage_bucket: BUCKET }
    const resultado = existente
      ? await supabase.from('calendario').update(registro).eq('id', existente.id).select().single()
      : await supabase.from('calendario').insert(registro).select().single()
    if (resultado.error) { await supabase.storage.from(BUCKET).remove([caminho]); throw resultado.error }
    if (existente?.arquivo_nome) await supabase.storage.from(existente.storage_bucket || 'materiais').remove([existente.arquivo_nome])
    return NextResponse.json({ calendario: resultado.data, substituido: Boolean(existente) }, { status: 201 })
  } catch (error) { return NextResponse.json({ error: error.message }, { status: 400 }) }
}

export async function PATCH(request) {
  const supabase = adminClient()
  if (!await autorizar(request, supabase)) return NextResponse.json({ error: 'Não autorizado.' }, { status: 403 })
  try {
    const form = await request.formData()
    const mes = String(form.get('mes_ano') || '')
    const formato = String(form.get('formato') || '')
    const arquivo = form.get('arquivo')
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || !Object.hasOwn(calendarPdfFormats, formato)) {
      return NextResponse.json({ error: 'Mês ou formato inválido.' }, { status: 400 })
    }
    if (!arquivo || typeof arquivo.arrayBuffer !== 'function' || arquivo.size < 5 || arquivo.size > 4 * 1024 * 1024) {
      return NextResponse.json({ error: 'Escolha um PDF de até 4 MB.' }, { status: 400 })
    }
    const bytes = Buffer.from(await arquivo.arrayBuffer())
    if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return NextResponse.json({ error: 'O arquivo selecionado precisa ser um PDF.' }, { status: 400 })
    }
    const { error } = await supabase.from('monthly_content_documents')
      .upsert({ mes_ano: mes, formato, arquivo: `\\x${bytes.toString('hex')}` }, { onConflict: 'mes_ano,formato' })
    if (error) return NextResponse.json({ error: 'Não foi possível salvar o PDF.' }, { status: 500 })
    return NextResponse.json({ mes_ano: mes, formato })
  } catch {
    return NextResponse.json({ error: 'Não foi possível ler o arquivo enviado.' }, { status: 400 })
  }
}

export async function PUT(request) {
  const supabase = adminClient()
  if (!await autorizar(request, supabase)) return NextResponse.json({ error: 'Não autorizado.' }, { status: 403 })
  try {
    const { id, mes_ano: mesAno, titulo: tituloInformado, descricao: descricaoInformada } = await request.json()
    const titulo = String(tituloInformado || '').trim() || tituloPadrao(mesAno)
    const descricao = String(descricaoInformada || '').trim() || null
    if (!id) throw new Error('Calendário não informado.')
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(mesAno))) throw new Error('Selecione um mês válido.')

    const { data: conflito } = await supabase.from('calendario').select('id').eq('mes_ano', mesAno).neq('id', id).maybeSingle()
    if (conflito) throw new Error('Já existe um calendário publicado para esse mês.')

    const { data, error } = await supabase.from('calendario').update({ mes_ano: mesAno, titulo, descricao }).eq('id', id).select().single()
    if (error) throw error
    return NextResponse.json({ calendario: data })
  } catch (error) { return NextResponse.json({ error: error.message }, { status: 400 }) }
}

export async function DELETE(request) {
  const supabase = adminClient()
  if (!await autorizar(request, supabase)) return NextResponse.json({ error: 'Não autorizado.' }, { status: 403 })
  const { id } = await request.json()
  const { data: item } = await supabase.from('calendario').select('*').eq('id', id).maybeSingle()
  if (!item) return NextResponse.json({ error: 'Calendário não encontrado.' }, { status: 404 })
  const { error } = await supabase.from('calendario').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (item.arquivo_nome) await supabase.storage.from(item.storage_bucket || 'materiais').remove([item.arquivo_nome])
  return NextResponse.json({ success: true })
}
