// Decisão comercial independente da origem de aquisição; nenhum efeito externo.
export function routeCommercialEvent({kind, saleType, category, status, originalTag}) {
  const origin = typeof originalTag === 'string' && originalTag.trim() ? originalTag.trim() : null
  if (kind === 'free_lead') return {destination:'Isca_Gratuita',origin,countsAsSale:false,commercialTag:null}
  if (kind !== 'sale' || status !== 'approved') return {destination:'review',origin,countsAsSale:false,commercialTag:null}
  if (!['new','renewal','upsell','recurring'].includes(saleType)) return {destination:'review',origin,countsAsSale:false,commercialTag:null}
  if (saleType !== 'new') return {destination:'Funil_Interno',origin,countsAsSale:true,commercialTag:'Funil_Interno'}
  const destination = ({mentorship:'Comprou_Mentoria',traffic:'Ass_Clube_Trafego',low_ticket:'Comprou_Perpetuo'})[category]
  return {destination:destination||'review',origin,countsAsSale:!!destination,commercialTag:null}
}
