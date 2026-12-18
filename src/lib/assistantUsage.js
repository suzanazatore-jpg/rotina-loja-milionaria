export const ASSISTANT_MODEL = 'gpt-6-luna'
export const NANOS_PER_USD = 1_000_000_000

function tokenCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

export function assistantUsage({ kind, model, usage, serviceTier }) {
  if (kind === 'embedding') {
    const input = tokenCount(usage?.prompt_tokens ?? usage?.total_tokens)
    const rate = { 'text-embedding-3-small': 20, 'text-embedding-3-large': 130, 'text-embedding-ada-002': 100 }[model]
    return { input_tokens: input, cached_input_tokens: 0, output_tokens: 0, cost_nanos_usd: input === null || !Number.isFinite(rate) ? null : input * rate }
  }

  const input = tokenCount(usage?.input_tokens)
  const output = tokenCount(usage?.output_tokens)
  const cached = Math.min(input ?? 0, tokenCount(usage?.input_tokens_details?.cached_tokens) ?? 0)
  const isLuna = model === ASSISTANT_MODEL || /^gpt-6-luna-\d{4}-\d{2}-\d{2}$/.test(model || '')
  let estimate = null
  if (input !== null && output !== null && isLuna && (!serviceTier || serviceTier === 'default')) {
    // Preço padrão em nanos de dólar por token. Saída inclui raciocínio quando faturado.
    const long = input > 272_000
    estimate = (input - cached) * (long ? 200 : 100) + cached * (long ? 20 : 10) + output * (long ? 750 : 500)
  }
  return { input_tokens: input, cached_input_tokens: input === null ? null : cached, output_tokens: output, cost_nanos_usd: estimate }
}

export function usageMonthInBrazil(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(now)
}

export function usageAlertNanos(value = process.env.OPENAI_USAGE_ALERT_USD) {
  const usd = Number(value)
  return value && Number.isFinite(usd) && usd >= 0.01 && usd <= 1_000 ? Math.round(usd * NANOS_PER_USD) : NANOS_PER_USD
}
