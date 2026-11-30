import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto"

export const COOKIE = "ledger"
export const SESSION_MAX_AGE = 60 * 60 * 24 * 60
export const DEFAULT_PASSCODE = "1314"

export function hashPasscode(passcode: string) {
  const salt = randomBytes(16).toString("base64url")
  const hash = scryptSync(passcode, salt, 32).toString("base64url")
  return `${salt}:${hash}`
}

export function verifyPasscode(passcode: string, stored: string) {
  const [salt, hash] = stored.split(":")
  if (!salt || !hash) return false
  const actual = scryptSync(passcode, salt, 32)
  const expected = Buffer.from(hash, "base64url")
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}

export function signSession(passcodeHash: string, now = Date.now()) {
  const exp = now + SESSION_MAX_AGE * 1000
  const sig = createHmac("sha256", passcodeHash).update(String(exp)).digest("base64url")
  return `${exp}.${sig}`
}

export function sessionValid(token: string | undefined, passcodeHash: string) {
  if (!token) return false
  const [expText, sig] = token.split(".")
  const exp = Number(expText)
  if (!expText || !sig || !Number.isFinite(exp) || Date.now() > exp) return false
  const expected = createHmac("sha256", passcodeHash).update(String(exp)).digest("base64url")
  const actualBuf = Buffer.from(sig)
  const expectedBuf = Buffer.from(expected)
  if (actualBuf.length !== expectedBuf.length) return false
  return timingSafeEqual(actualBuf, expectedBuf)
}
