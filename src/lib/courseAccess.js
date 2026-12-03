const MENTORSHIP_TYPES = ['evs', 'cvm']

export function activeCourseEnrollments(supabase, profileId, columns, now = new Date().toISOString()) {
  return supabase.from('enrollments').select(columns)
    .eq('profile_id', profileId).eq('status', 'active')
    .or(`expires_at.is.null,expires_at.gt.${now}`)
}

export function isRegularCourse(course) {
  return course?.is_published && !course.is_mentorship && !course.protocol_enabled
}

export async function canOpenCourse(supabase, profileId, course) {
  const { data: enrollment } = await activeCourseEnrollments(supabase, profileId, 'id')
    .eq('course_id', course.id).maybeSingle()
  if (enrollment) return true
  if (!course.is_mentorship || !course.mentorship_type) return false

  const { data: plans } = await supabase.from('profile_plans').select('plan_id').eq('profile_id', profileId)
  if (!plans?.length) return false

  const { data: mentorships } = await supabase.from('plan_mentorships').select('mentorship_type')
    .in('plan_id', plans.map(plan => plan.plan_id)).eq('mentorship_type', course.mentorship_type).limit(1)
  return Boolean(mentorships?.length)
}

export async function loadPlanMentorshipPrograms(supabase, { isAdmin, profile, planIds, legacyProfile }) {
  if (isAdmin) return MENTORSHIP_TYPES

  if (profile?.status === 'active' && profile.mentoria_aplicada && planIds.length) {
    const { data } = await supabase.from('plan_mentorships').select('mentorship_type').in('plan_id', planIds)
    const programs = [...new Set((data || []).map(item => item.mentorship_type))]
    if (programs.length) return programs
  }

  if (!['mentoria', 'implementacao'].includes(legacyProfile?.tipo_acesso)) return []
  const expires = legacyProfile.acesso_expira_em
  return !expires || new Date(`${expires}T23:59:59`) >= new Date() ? MENTORSHIP_TYPES : []
}

export function mentorshipPrograms(planPrograms, courses) {
  const enrolledPrograms = courses
    .filter(course => course.is_published && course.is_mentorship && MENTORSHIP_TYPES.includes(course.mentorship_type))
    .map(course => course.mentorship_type)
  return [...new Set([...planPrograms, ...enrolledPrograms])]
}
