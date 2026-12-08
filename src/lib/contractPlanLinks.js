export const contractPlanSheet = 'https://docs.google.com/spreadsheets/d/114UpTKgJ2SN9-IewPPIzDJIjaBIwrNgNa25ruGXkVjg/edit#gid=1357388365'
export const evsContractOfferId = 'fe99aef0-78f8-401b-9b37-955c6010581d'

// Produtos!L18:L20. O mesmo código de produto atende a ofertas diferentes.
const plans = new Map([
  ['evs-equipe-vende-sozinha-3m', {
    offerId: evsContractOfferId,
    name: 'EVS — Equipe Vende Sozinha [3M]',
    defaults: { template: 'evs', term_months: 3, approval_required: true, gate_access: false, signature_provider: 'autentique' },
  }],
  ['cvm-implementacao-12m', {
    offerId: 'ef20224d-6105-4664-a64a-dd3e56bee6ac',
    name: 'CVM Implementação — [12M]',
    defaults: null,
  }],
])

export function contractPlanForOffer(offer) {
  const plan = plans.get(offer?.payment_path)
  return plan && plan.offerId === offer.id ? plan : null
}

export function canPreparePlanDraft(offerId) {
  return [...plans.values()].some(plan => plan.offerId === offerId && plan.defaults)
}

