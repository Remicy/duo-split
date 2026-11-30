import assert from "node:assert/strict"
import test from "node:test"
import {
  formatAmount,
  formatWhen,
  halfCents,
  netLine,
  parseAmount,
  parseAmountToCents,
  summarize,
} from "./money.ts"

test("47.5 這類對半金額可以記", () => {
  const cents = parseAmountToCents("47.5")
  assert.equal(cents, 4750)
  assert.equal(formatAmount(cents!), "47.5")
})

test("95 按 ÷2 記下 47.5", () => {
  assert.equal(formatAmount(halfCents(parseAmountToCents("95")!)), "47.5")
  assert.equal(formatAmount(halfCents(parseAmountToCents("47.5")!)), "23.75")
})

test("兩個 47.5 加起來是 95", () => {
  const half = parseAmountToCents("47.5")!
  assert.equal(formatAmount(half + half), "95")
})

test("姐姐給狗 100、狗給姐姐 600，總結是狗欠姐姐 500", () => {
  const summed = summarize([
    { amountCents: 10000, payer: "jie" },
    { amountCents: 60000, payer: "gou" },
  ])
  assert.equal(summed.jie, 10000)
  assert.equal(summed.gou, 60000)
  assert.deepEqual(summed.net, {
    kind: "owe",
    debtor: "狗",
    creditor: "姐姐",
    cents: 50000,
  })
  assert.equal(formatAmount(summed.net.kind === "owe" ? summed.net.cents : 0), "500")
})

test("姐姐給狗較多，姐姐欠狗", () => {
  const net = netLine(38187 * 100, 33460 * 100)
  assert.deepEqual(net, {
    kind: "owe",
    debtor: "姐姐",
    creditor: "狗",
    cents: 4727 * 100,
  })
  assert.equal(formatAmount(net.kind === "owe" ? net.cents : 0), "4,727")
})

test("狗給姐姐較多，狗欠姐姐", () => {
  const net = netLine(645 * 100, parseAmountToCents("7754.5")!)
  assert.equal(net.kind, "owe")
  if (net.kind !== "owe") return
  assert.equal(net.debtor, "狗")
  assert.equal(net.creditor, "姐姐")
  assert.equal(formatAmount(net.cents), "7,109.5")
})

test("兩邊一樣就是結清，都是 0 則還沒開始", () => {
  assert.equal(netLine(0, 0).kind, "empty")
  assert.equal(netLine(1000, 1000).kind, "settled")
  const summed = summarize([
    { amountCents: 4500, payer: "jie" },
    { amountCents: 4750, payer: "gou" },
  ])
  assert.equal(summed.jie, 4500)
  assert.equal(summed.gou, 4750)
  assert.deepEqual(summed.net, {
    kind: "owe",
    debtor: "狗",
    creditor: "姐姐",
    cents: 250,
  })
})

test("時間由存檔的瞬間產生，顯示成台北時間", () => {
  assert.equal(formatWhen("2026-11-30T12:41:00.000Z", new Date("2026-11-30T12:41:00.000Z")), "11/30 20:41")
})

test("拒絕 0、負數和三位小數", () => {
  assert.equal(parseAmountToCents("0"), null)
  assert.equal(parseAmountToCents("-5"), null)
  assert.equal(parseAmountToCents("1.234"), null)
  assert.equal(parseAmountToCents("1,065"), 106500)
})

test("金額算式在記下時算出來，÷2 用算出來的值", () => {
  assert.equal(parseAmountToCents("95+30"), 12500)
  assert.equal(parseAmountToCents("95 + 30"), 12500)
  assert.equal(formatAmount(halfCents(parseAmountToCents("95+30")!)), "62.5")
  assert.equal(parseAmountToCents("100-40"), 6000)
  assert.equal(parseAmountToCents("10*2.5"), 2500)
  assert.equal(parseAmountToCents("100/4"), 2500)
  assert.equal(parseAmountToCents("95+30/2"), 11000)
  assert.equal(parseAmountToCents("(95+30)*2"), 25000)
  assert.equal(parseAmountToCents("0.1+0.2"), 30)
  assert.equal(parseAmountToCents("1,065+5"), 107000)
  assert.equal(parseAmountToCents("10/3"), 333)
  assert.equal(parseAmountToCents("100/3"), 3333)
  assert.equal(formatAmount(parseAmountToCents("100/3")!), "33.33")
  assert.equal(parseAmountToCents("95×2"), 19000)
  assert.equal(parseAmountToCents("100÷4"), 2500)
})

test("看不懂的算式不會變成金額", () => {
  assert.equal(parseAmountToCents("95+"), null)
  assert.equal(parseAmountToCents("95+*2"), null)
  assert.equal(parseAmountToCents("95+-30"), 6500)
  assert.equal(parseAmountToCents("abc"), null)
  assert.equal(parseAmountToCents("10/0"), null)
  assert.equal(parseAmountToCents("30-40"), null)
  assert.equal(parseAmountToCents(""), null)
  assert.deepEqual(parseAmount("95+"), { ok: false, error: "算式沒看懂，只能用數字和 + - * /" })
  assert.deepEqual(parseAmount("10/0"), { ok: false, error: "不能除以 0" })
  assert.deepEqual(parseAmount("1.234"), { ok: false, error: "小數最多兩位" })
  assert.deepEqual(parseAmount("1.234+1"), { ok: false, error: "小數最多兩位" })
  assert.deepEqual(parseAmount("0"), { ok: false, error: "金額要大於 0" })
  assert.deepEqual(parseAmount("-5"), { ok: false, error: "金額要大於 0" })
})
