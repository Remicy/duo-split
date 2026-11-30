export type Payer = "jie" | "gou"

export type Entry = {
  id: string
  amountCents: number
  item: string
  payer: Payer
  createdAt: string
}

export const DIRECTION: Record<Payer, string> = {
  jie: "姐姐給狗",
  gou: "狗給姐姐",
}

export type Net =
  | { kind: "empty" }
  | { kind: "settled" }
  | { kind: "owe"; debtor: "姐姐" | "狗"; creditor: "姐姐" | "狗"; cents: number }

const AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/

export function parseAmountToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, "")
  if (!AMOUNT.test(cleaned)) return null
  const [whole, frac = ""] = cleaned.split(".")
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"))
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 99_999_999_99) return null
  return cents
}

export function halfCents(cents: number): number {
  return Math.round(cents / 2)
}

export function formatAmount(cents: number): string {
  const neg = cents < 0
  const abs = Math.abs(cents)
  const whole = Math.trunc(abs / 100)
  const frac = abs % 100
  const grouped = new Intl.NumberFormat("zh-TW").format(whole)
  const body =
    frac === 0
      ? grouped
      : frac % 10 === 0
        ? `${grouped}.${frac / 10}`
        : `${grouped}.${String(frac).padStart(2, "0")}`
  return neg ? `-${body}` : body
}

export function summarize(entries: Pick<Entry, "amountCents" | "payer">[]) {
  let jie = 0
  let gou = 0
  for (const entry of entries) {
    if (entry.payer === "jie") jie += entry.amountCents
    else gou += entry.amountCents
  }
  return { jie, gou, net: netLine(jie, gou) }
}

export function netLine(jieCents: number, gouCents: number): Net {
  if (jieCents === 0 && gouCents === 0) return { kind: "empty" }
  const diff = jieCents - gouCents
  if (diff === 0) return { kind: "settled" }
  if (diff > 0) return { kind: "owe", debtor: "狗", creditor: "姐姐", cents: diff }
  return { kind: "owe", debtor: "姐姐", creditor: "狗", cents: -diff }
}

export function cleanItem(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const item = raw.trim().replace(/\s+/g, " ")
  if (item.length < 1 || item.length > 40) return null
  return item
}

export function isPayer(raw: unknown): raw is Payer {
  return raw === "jie" || raw === "gou"
}

export function formatWhen(iso: string, now = new Date()): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ""
  const year = get("year")
  const nowYear = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
  }).format(now)
  const md = `${Number(get("month"))}/${Number(get("day"))}`
  const hm = `${get("hour").padStart(2, "0")}:${get("minute").padStart(2, "0")}`
  return year === nowYear ? `${md} ${hm}` : `${year}/${md} ${hm}`
}
