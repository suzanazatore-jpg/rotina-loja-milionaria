import { reconcileCommerceNotices } from '@/lib/commerceNotificationsServer'
import { expireOrderAccess } from '@/lib/checkoutAccessServer'
import { timingSafeEqual } from 'node:crypto'
import { checkoutAdminClient } from '@/lib/checkoutAdminServer'
import { retryConversions, reconcileMissingConversions } from '@/lib/checkoutConversionsServer'
import { processOutboundWebhooks } from '@/lib/checkoutOutboundServer'
import { retryWaitingTagAccess } from '@/lib/checkoutAccessPabblyServer'
import { processContractReminders } from '@/lib/contractsServer'
import { processContractTasks } from '@/lib/contractCompletionServer'
import { processCheckoutSaleEmails } from '@/lib/checkoutSaleEmailNotifications'
import { reconcileEvsAutentique, reconcileEvsContractCards } from '@/lib/evsContractKanban'
import { syncRotinaAccessForInbox } from '@/lib/rotinaAccessInbox'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(request) {
  const secret = process.env.CRON_SECRET
  const actual = Buffer.from(request.headers.get('authorization') || '')
  const expected = Buffer.from(`Bearer ${secret || ''}`)
  if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return Response.json({ error: 'Não autorizado.' }, { status: 401 })
  try {
    const db = checkoutAdminClient()
    let reconciliation
    try { reconciliation = await reconcileMissingConversions(db) } catch { reconciliation = { error: 'reconciliation_pending' } }
    let conversions
    try { conversions = await retryConversions(db) } catch { conversions = { error: 'conversions_pending' } }
    const access = await expireOrderAccess(db)
    let outbound
    try { outbound = await processOutboundWebhooks(db) } catch { outbound = { error: 'queue_pending' } }
    let access_messages
    try { access_messages = await retryWaitingTagAccess(db) } catch { access_messages = { error: 'access_notifications_pending' } }
    let contracts
    try { contracts = await processContractReminders(db) } catch { contracts = { error: 'reminders_pending' } }
    let contract_tasks
    try { contract_tasks = await processContractTasks(db) } catch { contract_tasks = { error: 'tasks_pending' } }
    let commerce_notifications
    try { commerce_notifications = await reconcileCommerceNotices(db) } catch { commerce_notifications = { error: 'commerce_notifications_pending' } }
    let sale_emails
    try { sale_emails = await processCheckoutSaleEmails(db) } catch { sale_emails = { error: 'sale_email_queue_pending' } }
    let evs_contract_cards
    try { evs_contract_cards = await reconcileEvsContractCards(db) } catch { evs_contract_cards = { error: 'evs_contract_cards_pending' } }
    let evs_autentique
    try { evs_autentique = await reconcileEvsAutentique(db) } catch { evs_autentique = { error: 'evs_autentique_pending' } }
    let rotina_inbox_access
    try { rotina_inbox_access = await syncRotinaAccessForInbox(db) } catch { rotina_inbox_access = { error: 'rotina_inbox_access_pending' } }
    return Response.json({ evs_contract_cards, evs_autentique, rotina_inbox_access, commerce_notifications, sale_emails, ...conversions, reconciliation, access, outbound, access_messages, contracts, contract_tasks }, { headers: { 'Cache-Control': 'no-store' } })
  } catch { return Response.json({ error: 'Não foi possível processar conversões.' }, { status: 503 }) }
}
