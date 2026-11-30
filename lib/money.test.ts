import assert from "node:assert/strict"
import test from "node:test"
import {
  formatAmount,
  formatWhen,
  halfCents,
  netLine,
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

test("9 到 11 月：姐姐給狗較多，狗欠姐姐 4727", () => {
  const net = netLine(38187 * 100, 33460 * 100)
  assert.deepEqual(net, {
    kind: "owe",
    debtor: "狗",
    creditor: "姐姐",
    cents: 4727 * 100,
  })
  assert.equal(formatAmount(net.kind === "owe" ? net.cents : 0), "4,727")
})

test("8 月：狗給姐姐較多，姐姐欠狗 7109.5", () => {
  const net = netLine(645 * 100, parseAmountToCents("7754.5")!)
  assert.equal(net.kind, "owe")
  if (net.kind !== "owe") return
  assert.equal(net.debtor, "姐姐")
  assert.equal(net.creditor, "狗")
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
  assert.equal(summed.net.kind, "owe")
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
