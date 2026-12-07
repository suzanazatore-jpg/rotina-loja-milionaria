import { timingSafeEqual } from "node:crypto";
import { checkoutAdminClient } from "@/lib/checkoutAdminServer";
import { allRows } from "@/lib/centralRecords";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const json = (body, status = 200) => Response.json(body, { status, headers });
const dayMs = 86_400_000;
const brazilianDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});

function dateValue(input) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input || "")) return null;
  const date = new Date(input + "T12:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === input ? date : null;
}

export async function GET(request) {
  const key = process.env.PAPO_FUNNEL_SALES_TOKEN || "";
  if (!/^[a-f0-9]{64}$/.test(key)) return json({ error: "Integração indisponível." }, 503);
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if (!token || !timingSafeEqual(Buffer.from(token), Buffer.from(key))) return json({ error: "Acesso restrito." }, 401);

  const query = new URL(request.url).searchParams;
  const start = query.get("inicio");
  const end = query.get("fim");
  const from = dateValue(start);
  const to = dateValue(end);
  if (!from || !to || to < from || +to - +from > 365 * dayMs || start < "2026-01-01") {
    return json({ error: "Período inválido." }, 400);
  }
  const stop = new Date(+to + dayMs).toISOString().slice(0, 10);
  try {
    const db = checkoutAdminClient();
    const orderRows = await allRows(() => db.from("orders")
      .select("paid_at,total_cents,utm_source,utm_campaign,offer:offers(product:products(name))")
      .eq("status", "paid")
      .gte("paid_at", start + "T00:00:00-03:00")
      .lt("paid_at", stop + "T00:00:00-03:00")
      .order("paid_at").order("id"), 10000);
    const grouped = new Map();
    for (const order of orderRows) {
      const date = brazilianDay.format(new Date(order.paid_at));
      const product = order.offer?.product?.name?.trim() || "Produto não informado";
      const source = order.utm_source?.trim() || null;
      const campaign = order.utm_campaign?.trim() || null;
      const group = JSON.stringify([date, product, source, campaign]);
      const row = grouped.get(group) || { date, product, source, campaign, sales: 0, revenueCents: 0 };
      row.sales++;
      row.revenueCents += order.total_cents || 0;
      grouped.set(group, row);
    }
    return json({ rows: [...grouped.values()] });
  } catch {
    return json({ error: "Não foi possível ler as vendas aprovadas." }, 503);
  }
}
