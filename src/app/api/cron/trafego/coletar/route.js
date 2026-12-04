import { runTrafficDailyRecovery } from '@/lib/trafficDailyRecovery'
import { allRows, trafficDb } from '@/lib/trafficReportServer'

export const runtime = 'nodejs'
export const maxDuration = 300

export async function GET(request) {
  const headers = { 'Cache-Control': 'no-store' }
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Não autorizado.' }, { status: 401, headers })
  }
  try {
    return Response.json(await runTrafficDailyRecovery(trafficDb(), allRows), { headers })
  } catch {
    console.error('traffic daily recovery failed')
    return Response.json({ error: 'Não foi possível conferir a coleta diária.' }, { status: 500, headers })
  }
}
