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

const PLAIN_AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/
const MAX_CENTS = 99_999_999_99

export type AmountResult = { ok: true; cents: number } | { ok: false; error: string }

export function parseAmountToCents(raw: string): number | null {
  const result = parseAmount(raw)
  return result.ok ? result.cents : null
}

export function parseAmount(raw: string): AmountResult {
  const cleaned = normalizeAmount(raw)
  if (!cleaned) return { ok: false, error: "請填金額" }
  if (cleaned.length > 64) return { ok: false, error: "算式太長了" }
  if (PLAIN_AMOUNT.test(cleaned)) return centsResult(plainCents(cleaned))
  if (/^[0-9+\-*/().]+$/.test(cleaned)) return evaluateExpression(cleaned)
  if (/^\d+\.\d{3,}$/.test(cleaned)) return { ok: false, error: "小數最多兩位" }
  return { ok: false, error: "算式沒看懂，只能用數字和 + - * /" }
}

function normalizeAmount(raw: string): string {
  return raw
    .trim()
    .replace(/,/g, "")
    .replace(/\s+/g, "")
    .replace(/＋/g, "+")
    .replace(/[－−]/g, "-")
    .replace(/[＊×]/g, "*")
    .replace(/[／÷]/g, "/")
}

function plainCents(cleaned: string): number | "nonpositive" | "huge" {
  const [whole, frac = ""] = cleaned.split(".")
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"))
  if (!Number.isSafeInteger(cents)) return "huge"
  if (cents <= 0) return "nonpositive"
  if (cents > MAX_CENTS) return "huge"
  return cents
}

function centsResult(cents: number | "nonpositive" | "huge" | "div0" | "decimal" | "syntax"): AmountResult {
  if (cents === "nonpositive") return { ok: false, error: "金額要大於 0" }
  if (cents === "huge") return { ok: false, error: "金額太大了" }
  if (cents === "div0") return { ok: false, error: "不能除以 0" }
  if (cents === "decimal") return { ok: false, error: "小數最多兩位" }
  if (cents === "syntax") return { ok: false, error: "算式沒看懂，只能用數字和 + - * /" }
  return { ok: true, cents }
}

type Rat = { n: bigint; d: bigint }
type ExprFail = "syntax" | "decimal" | "div0"

const ZERO = BigInt(0)
const ONE = BigInt(1)
const TWO = BigInt(2)
const TEN = BigInt(10)
const HUNDRED = BigInt(100)

function gcd(a: bigint, b: bigint): bigint {
  let x = a < ZERO ? -a : a
  let y = b < ZERO ? -b : b
  while (y !== ZERO) {
    const next = x % y
    x = y
    y = next
  }
  return x
}

function rat(n: bigint, d: bigint): Rat {
  if (d < ZERO) {
    n = -n
    d = -d
  }
  const g = gcd(n, d)
  return { n: n / g, d: d / g }
}

function addRat(a: Rat, b: Rat): Rat {
  return rat(a.n * b.d + b.n * a.d, a.d * b.d)
}

function subRat(a: Rat, b: Rat): Rat {
  return rat(a.n * b.d - b.n * a.d, a.d * b.d)
}

function mulRat(a: Rat, b: Rat): Rat {
  return rat(a.n * b.n, a.d * b.d)
}

function divRat(a: Rat, b: Rat): Rat | "div0" {
  if (b.n === ZERO) return "div0"
  return rat(a.n * b.d, a.d * b.n)
}

function evaluateExpression(input: string): AmountResult {
  let i = 0

  const parsed = parseExpr()
  if (typeof parsed === "string") return centsResult(parsed)
  if (i !== input.length) return centsResult("syntax")
  return centsResult(rationalToCents(parsed))

  function parseExpr(): Rat | ExprFail {
    let left = parseTerm()
    if (typeof left === "string") return left
    while (input[i] === "+" || input[i] === "-") {
      const op = input[i++]
      const right = parseTerm()
      if (typeof right === "string") return right
      left = op === "+" ? addRat(left, right) : subRat(left, right)
    }
    return left
  }

  function parseTerm(): Rat | ExprFail {
    let left = parseFactor()
    if (typeof left === "string") return left
    while (input[i] === "*" || input[i] === "/") {
      const op = input[i++]
      const right = parseFactor()
      if (typeof right === "string") return right
      if (op === "/") {
        const quotient = divRat(left, right)
        if (quotient === "div0") return "div0"
        left = quotient
      } else {
        left = mulRat(left, right)
      }
    }
    return left
  }

  function parseFactor(): Rat | ExprFail {
    if (input[i] === "+" || input[i] === "-") {
      const op = input[i++]
      const value = parseFactor()
      if (typeof value === "string") return value
      return op === "-" ? rat(-value.n, value.d) : value
    }
    if (input[i] === "(") {
      i += 1
      const value = parseExpr()
      if (typeof value === "string") return value
      if (input[i] !== ")") return "syntax"
      i += 1
      return value
    }
    return parseNumber()
  }

  function parseNumber(): Rat | ExprFail {
    const rest = input.slice(i)
    if (/^\d+\.\d{3,}/.test(rest)) return "decimal"
    const match = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?/.exec(rest)
    if (!match) return "syntax"
    i += match[0].length
    const [whole, frac = ""] = match[0].split(".")
    return rat(BigInt(whole + frac), TEN ** BigInt(frac.length))
  }
}

function rationalToCents(value: Rat): number | "nonpositive" | "huge" {
  const negative = value.n < ZERO
  const numerator = (negative ? -value.n : value.n) * HUNDRED
  let whole = numerator / value.d
  const remainder = numerator % value.d
  if (remainder * TWO >= value.d) whole += ONE
  if (negative) whole = -whole
  if (whole <= ZERO) return "nonpositive"
  if (whole > BigInt(MAX_CENTS)) return "huge"
  return Number(whole)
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

// 姐姐給狗＝姐姐欠狗（之後再付）。狗給姐姐＝狗欠姐姐。
export function netLine(jieCents: number, gouCents: number): Net {
  if (jieCents === 0 && gouCents === 0) return { kind: "empty" }
  if (jieCents === gouCents) return { kind: "settled" }
  if (jieCents > gouCents) {
    return { kind: "owe", debtor: "姐姐", creditor: "狗", cents: jieCents - gouCents }
  }
  return { kind: "owe", debtor: "狗", creditor: "姐姐", cents: gouCents - jieCents }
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
