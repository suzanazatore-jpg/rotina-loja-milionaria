import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { activeCourseEnrollments, loadPlanMentorshipPrograms, mentorshipPrograms } from '@/lib/courseAccess'

const ADMIN_EMAIL = 'suporte@suzanazatorre.com.br'

function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function verificarAcesso(supabase, user) {
  if (user.email === ADMIN_EMAIL) {
    const programasDoPlano = await loadPlanMentorshipPrograms(supabase, { isAdmin: true })
    return { programasDoPlano, programas: programasDoPlano }
  }

  const [perfilNovo, perfilAntigo, planos, matriculas] = await Promise.all([
    supabase.from('profiles').select('status,mentoria_aplicada').eq('id', user.id).maybeSingle(),
    supabase.from('perfis').select('tipo_acesso,acesso_expira_em').eq('id', user.id).maybeSingle(),
    supabase.from('profile_plans').select('plan_id').eq('profile_id', user.id),
    activeCourseEnrollments(supabase, user.id, 'courses!inner(is_published,is_mentorship,mentorship_type)')
      .eq('courses.is_mentorship', true).eq('courses.is_published', true),
  ])
  if (matriculas.error) throw matriculas.error
  const programasDoPlano = await loadPlanMentorshipPrograms(supabase, {
    profile: perfilNovo.data,
    planIds: (planos.data || []).map(item => item.plan_id),
    legacyProfile: perfilAntigo.data,
  })
  const cursos = perfilNovo.data?.status === 'active' ? (matriculas.data || []).map(item => item.courses) : []
  return { programasDoPlano, programas: mentorshipPrograms(programasDoPlano, cursos) }
}

export async function GET(request) {
  try {
    const supabase = adminClient()
    const token = request.headers.get('authorization')?.replace('Bearer ', '')
    if (!token) return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
    const { data: { user } } = await supabase.auth.getUser(token)
    if (!user) return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })

    const { programas, programasDoPlano } = await verificarAcesso(supabase, user)
    if (!programas.length) return NextResponse.json({ liberado: false, programas: [], aulas: [] }, { status: 403 })

    const [cursosResult, aulasResult] = await Promise.all([
      supabase.from('courses').select('id,slug,title,subtitle,description,cover_image_url,mentorship_type')
        .eq('is_mentorship', true).eq('is_published', true).in('mentorship_type', programas).order('sort_order'),
      programasDoPlano.length
        ? supabase.from('aulas').select('*').in('mentorship_type', programasDoPlano).order('ordem', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ])
    if (cursosResult.error || aulasResult.error) throw cursosResult.error || aulasResult.error
    const { data } = aulasResult
    const ids = (data || []).map(aula => aula.id)
    const { data: materiais } = ids.length ? await supabase.from('mentorship_materials').select('id,aula_id,title').in('aula_id', ids).order('sort_order') : { data: [] }
    return NextResponse.json({
      liberado: true,
      usuario_id: user.id,
      mobile_visual_preview: user.email === ADMIN_EMAIL,
      programas,
      cursos: cursosResult.data || [],
      aulas: data || [],
      materiais: materiais || [],
    })
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
