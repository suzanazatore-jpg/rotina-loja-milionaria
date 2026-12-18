import { autorizarAdmin, checkoutAdminClient } from '@/lib/checkoutAdminServer'
import { usageAlertNanos, usageMonthInBrazil } from '@/lib/assistantUsage'

const PAGE_SIZE = 30
const headers = { 'Cache-Control': 'private, no-store, max-age=0' }
const reply = (body, status = 200) => Response.json(body, { status, headers })

export async function GET(request) {
  try {
    const db = checkoutAdminClient()
    if (!await autorizarAdmin(request, db)) return reply({ error: 'Acesso exclusivo da administração.' }, 403)

    const params = new URL(request.url).searchParams
    const month = params.get('mes') || usageMonthInBrazil()
    const page = Number(params.get('pagina') || 1)
    if (!/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(month) || !Number.isSafeInteger(page) || page < 1 || page > 1000) {
      return reply({ error: 'Período ou página inválida.' }, 400)
    }

    const alertNanos = usageAlertNanos()
    const onlySummary = params.get('resumo') === '1'
    const { data, error } = await db.rpc('admin_assistant_usage', {
      p_month: month + '-01',
      p_alert_nanos: alertNanos,
      p_limit: onlySummary ? 0 : PAGE_SIZE,
      p_offset: onlySummary ? 0 : (page - 1) * PAGE_SIZE,
      p_query: onlySummary ? '' : (params.get('busca') || '').trim().slice(0, 100),
    })
    if (error || !data) return reply({ error: 'Não foi possível consultar o consumo da IA agora.' }, 503)
    return reply({ month, alert_nanos: alertNanos, page, page_size: PAGE_SIZE, ...data })
  } catch {
    return reply({ error: 'Não foi possível consultar o consumo da IA agora.' }, 503)
  }
}
