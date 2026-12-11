import { hasBrandAccess } from './brandOnboarding.js'

export async function needsBrandOnboarding(db, planIds, profileId) {
  if (!planIds.length) return false
  try {
    const access = await db.from('plan_app_contents').select('content_key').in('plan_id', planIds)
    if (access.error) throw access.error
    if (!hasBrandAccess((access.data || []).map(row => row.content_key))) return false

    const brand = await db.from('store_brand_profiles').select('owner_id').eq('owner_id', profileId).maybeSingle()
    if (brand.error) throw brand.error
    return !brand.data
  } catch {
    console.error('brand_onboarding_status_unavailable')
    return false
  }
}
