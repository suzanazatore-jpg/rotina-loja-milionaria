export const TRAFFIC_OFFER_IDS = ['1773344369', '1715729806']
const blocked = legacy => ['reembolsado', 'reembolsada', 'refunded', 'cancelado', 'cancelada', 'canceled', 'cancelled', 'blocked', 'inactive', 'inativo', 'inativa', 'expired', 'vencido', 'vencida', 'inadimplente', 'atrasado', 'past_due', 'unpaid'].includes(String(legacy?.status_assinatura || '').toLowerCase())
const dateInBrazil = timestamp => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(timestamp)
const trafficPlan = plan => TRAFFIC_OFFER_IDS.includes(String(plan.offer_id))
export function trafficAccessAllowed({ profile, legacy, plans }, now = new Date()) {
  if (profile?.status !== 'active' || !plans?.some(trafficPlan)) return false
  if (['reembolsado', 'cancelado', 'blocked', 'inactive', 'expired'].includes(legacy?.status_assinatura)) return false
  const today = dateInBrazil(now)
  return !legacy?.acesso_expira_em || legacy.acesso_expira_em.slice(0, 10) >= today
}

// The weekly delivery must have a current, dated entitlement for the traffic product itself.
// A lifetime or different product's access, or a plan name without a date, is not payment evidence.
export function trafficReportPeriodAllowed({profile, legacy, plans, grants = [], mappings = [], enrollments = []}, now = new Date()) {
  if (profile?.status !== 'active' || blocked(legacy)) return false
  const ids = new Set((plans || []).filter(trafficPlan).map(p => p.id))
  if (!ids.size) return false
  const datedGrant = grant => (Array.isArray(grant.grants) ? grant.grants : [])
    .filter(g => ids.has(g.plan_id) && g.expires_at)
  if (grants.some(g => !g.revoked_at && !g.review_required && datedGrant(g).some(item => new Date(item.expires_at) >= now))) return true
  // A revoked, pending-review or expired traffic ledger must not be bypassed by a shared course.
  if (grants.some(g => Array.isArray(g.grants) && g.grants.some(item => ids.has(item.plan_id)))) return false
  const today = dateInBrazil(now)
  if (legacy?.acesso_expira_em && legacy.acesso_expira_em.slice(0, 10) < today) return false
  const nonTraffic = new Set((plans || []).filter(p => !trafficPlan(p)).map(p => p.id))
  const trafficCourses = new Set(mappings.filter(m => ids.has(m.plan_id)).map(m => m.course_id))
  const otherCourses = new Set(mappings.filter(m => nonTraffic.has(m.plan_id)).map(m => m.course_id))
  return enrollments.some(e => trafficCourses.has(e.course_id) && !otherCourses.has(e.course_id)
    && e.status === 'active' && e.expires_at && Number.isFinite(Date.parse(e.expires_at))
    && dateInBrazil(new Date(e.expires_at)) >= today)
}

export async function loadTrafficAccess(db, userId, {requireCurrentTrafficPeriod = false, now = new Date()} = {}) {
  const [p,l,v] = await Promise.all([
    db.from('profiles').select('status').eq('id',userId).maybeSingle(),
    db.from('perfis').select('status_assinatura,acesso_expira_em').eq('id',userId).maybeSingle(),
    db.from('profile_plans').select('plan_id').eq('profile_id',userId),
  ])
  for (const r of [p,l,v]) if(r.error) throw r.error
  const ids=(v.data||[]).map(x=>x.plan_id)
  const plans=ids.length?await db.from('plans').select('id,offer_id').in('id',ids):{data:[]}
  if(plans.error)throw plans.error
  const base={profile:p.data,legacy:l.data,plans:plans.data}
  if (!requireCurrentTrafficPeriod) return trafficAccessAllowed(base,now)
  if (p.data?.status !== 'active' || blocked(l.data) || !plans.data?.some(trafficPlan)) return false
  const [grants,mappings,enrollments] = await Promise.all([
    db.from('checkout_access_grants').select('grants,revoked_at,review_required').eq('profile_id',userId),
    db.from('plan_courses').select('plan_id,course_id').in('plan_id',ids),
    db.from('enrollments').select('course_id,status,expires_at').eq('profile_id',userId),
  ])
  for (const r of [grants,mappings,enrollments]) if(r.error) throw r.error
  return trafficReportPeriodAllowed({...base,grants:grants.data||[],mappings:mappings.data||[],enrollments:enrollments.data||[]},now)
}
