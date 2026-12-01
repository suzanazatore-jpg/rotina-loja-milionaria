import { trafficDb, trafficUser, reportData, reportPeriodData } from '@/lib/trafficReportServer'
import { livePeriod, TrafficLiveError } from '@/lib/trafficLiveMeta'

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Authorization' }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(request) {
  try {
    const db = trafficDb(), user = await trafficUser(request, db)
    if (!user) return Response.json({ error: 'Entre na sua conta.' }, { status: 401, headers })

    const params = new URL(request.url).searchParams
    const clientId = params.get('client_id')
    if (clientId !== null) {
      if (!uuid.test(clientId)) throw new TrafficLiveError('Conta inválida.', 400)
      const range = livePeriod(params.get('from'), params.get('to'))
      const data = await reportPeriodData(db, user, { clientId, ...range, compare: params.get('compare') === 'true' })
      if (!data) return Response.json({ error: 'Conta não liberada para seu acesso.' }, { status: 403, headers })
      return Response.json(data, { headers })
    }

    const data = await reportData(db, user)
    if (!data) return Response.json({ error: 'Relatórios de tráfego não incluídos no seu acesso ativo.' }, { status: 403, headers })
    return Response.json(data, { headers })
  } catch (error) {
    if (error instanceof TrafficLiveError) return Response.json({ error: error.message }, { status: error.status, headers })
    console.error('traffic reports', error)
    return Response.json({ error: 'Não foi possível carregar os relatórios. Tente novamente.' }, { status: 500, headers })
  }
}
