import { cookies } from "next/headers"
import {
  COOKIE,
  DEFAULT_PASSCODE,
  SESSION_MAX_AGE,
  hashPasscode,
  sessionValid,
  signSession,
  verifyPasscode,
} from "@/lib/auth"
import {
  cleanItem,
  halfCents,
  isPayer,
  parseAmount,
  type Entry,
} from "@/lib/money"
import { addEntry, deleteEntry, getSnapshot, resetEntries, setPasscodeHash } from "@/lib/store"

const noStore = { "Cache-Control": "no-store" }

function fail(status: number, error: string) {
  return Response.json({ error }, { status, headers: noStore })
}

function authed(entries: Entry[]) {
  return Response.json({ authed: true, entries }, { headers: noStore })
}

async function setSession(passcodeHash: string) {
  const jar = await cookies()
  jar.set(COOKIE, signSession(passcodeHash), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  })
}

const misses = new Map<string, { count: number; since: number }>()

function rateLimited(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
  const now = Date.now()
  const hit = misses.get(ip)
  if (!hit || now - hit.since > 10 * 60 * 1000) return false
  return hit.count >= 8
}

function noteMiss(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
  const now = Date.now()
  const hit = misses.get(ip)
  if (!hit || now - hit.since > 10 * 60 * 1000) misses.set(ip, { count: 1, since: now })
  else hit.count += 1
}

function clearMiss(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
  misses.delete(ip)
}

export async function GET() {
  try {
    const snap = await getSnapshot()
    const token = (await cookies()).get(COOKIE)?.value
    if (!sessionValid(token, snap.passcodeHash)) {
      return Response.json(
        {
          authed: false,
          usingDefaultPasscode: verifyPasscode(DEFAULT_PASSCODE, snap.passcodeHash),
        },
        { headers: noStore },
      )
    }
    return authed(snap.entries)
  } catch (error) {
    console.error(error)
    return fail(500, error instanceof Error && error.message.includes("資料庫") ? error.message : "暫時讀不到帳本")
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== "object") return fail(400, "沒看懂這筆資料")
    body = parsed as Record<string, unknown>
  } catch {
    return fail(400, "沒看懂這筆資料")
  }

  try {
    if (body.action === "login") {
      if (rateLimited(request)) return fail(429, "試太多次了，請等一下再試")
      const passcode = typeof body.passcode === "string" ? body.passcode : ""
      const snap = await getSnapshot()
      if (!verifyPasscode(passcode, snap.passcodeHash)) {
        noteMiss(request)
        return fail(401, "密碼不對")
      }
      clearMiss(request)
      await setSession(snap.passcodeHash)
      return authed(snap.entries)
    }

    const snap = await getSnapshot()
    const token = (await cookies()).get(COOKIE)?.value
    if (!sessionValid(token, snap.passcodeHash)) return fail(401, "請先輸入密碼")

    if (body.action === "logout") {
      const jar = await cookies()
      jar.delete(COOKIE)
      return Response.json(
        {
          authed: false,
          usingDefaultPasscode: verifyPasscode(DEFAULT_PASSCODE, snap.passcodeHash),
        },
        { headers: noStore },
      )
    }

    if (body.action === "add") {
      const parsed = typeof body.amount === "string" ? parseAmount(body.amount) : null
      if (!parsed?.ok) return fail(400, parsed?.error ?? "請填金額")
      const cents = parsed.cents
      const amountCents = body.halved === true ? halfCents(cents) : cents
      if (amountCents <= 0) return fail(400, "對半之後金額太小了")
      const item = cleanItem(body.item)
      if (!item) return fail(400, "請寫項目名稱，40 個字以內")
      if (!isPayer(body.payer)) return fail(400, "請選姐姐給狗，或狗給姐姐")
      const entry: Entry = {
        id: crypto.randomUUID(),
        amountCents,
        item,
        payer: body.payer,
        createdAt: new Date().toISOString(),
      }
      const next = await addEntry(entry)
      return authed(next.entries)
    }

    if (body.action === "delete") {
      if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) return fail(400, "找不到這筆")
      const next = await deleteEntry(body.id)
      return authed(next.entries)
    }

    if (body.action === "reset") {
      const next = await resetEntries()
      return authed(next.entries)
    }

    if (body.action === "password") {
      const current = typeof body.currentPasscode === "string" ? body.currentPasscode : ""
      const nextPass = typeof body.newPasscode === "string" ? body.newPasscode.trim() : ""
      if (!verifyPasscode(current, snap.passcodeHash)) return fail(401, "目前的密碼不對")
      if (nextPass.length < 4 || nextPass.length > 32) return fail(400, "新密碼要 4 到 32 個字")
      const next = await setPasscodeHash(hashPasscode(nextPass))
      await setSession(next.passcodeHash)
      return authed(next.entries)
    }

    return fail(400, "沒看懂要做什麼")
  } catch (error) {
    console.error(error)
    if (error instanceof Error && (error.message === "找不到這筆" || error.message.includes("資料庫"))) {
      return fail(error.message === "找不到這筆" ? 404 : 500, error.message)
    }
    return fail(500, "這下沒寫進去，請再試一次")
  }
}
