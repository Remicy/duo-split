import { mkdir, readFile, rename, writeFile } from "fs/promises"
import path from "path"
import { neon } from "@neondatabase/serverless"
import { DEFAULT_PASSCODE, hashPasscode } from "@/lib/auth"
import type { Entry } from "@/lib/money"

type Snapshot = {
  passcodeHash: string
  entries: Entry[]
}

type FileData = {
  passcodeHash: string
  entries: Entry[]
}

function databaseEnabled() {
  return Boolean(process.env.DATABASE_URL)
}

function dataFile() {
  const dir =
    process.env.DATA_DIR ||
    (process.env.NODE_ENV === "production" ? path.join(process.cwd(), ".data") : "/tmp/our-ledger")
  return path.join(dir, "store.json")
}

let chain: Promise<unknown> = Promise.resolve()

function lock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

function newestFirst(entries: Entry[]) {
  return [...entries].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
}

function asEntry(row: {
  id: string
  amount_cents: number
  item: string
  payer: string
  created_at: string | Date
}): Entry {
  const created =
    row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString()
  return {
    id: row.id,
    amountCents: Number(row.amount_cents),
    item: row.item,
    payer: row.payer === "gou" ? "gou" : "jie",
    createdAt: created,
  }
}

let schemaReady: Promise<void> | null = null

function sqlClient() {
  return neon(process.env.DATABASE_URL!)
}

function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const sql = sqlClient()
      await sql`create table if not exists settings (
        id integer primary key,
        passcode_hash text not null
      )`
      await sql`create table if not exists entries (
        id text primary key,
        amount_cents integer not null,
        item text not null,
        payer text not null,
        created_at timestamptz not null
      )`
    })().catch((error) => {
      schemaReady = null
      throw error
    })
  }
  return schemaReady
}

async function dbSnapshot(): Promise<Snapshot> {
  await ensureSchema()
  const sql = sqlClient()
  let settings = await sql`select passcode_hash from settings where id = 1`
  if (settings.length === 0) {
    const passcodeHash = hashPasscode(DEFAULT_PASSCODE)
    await sql`insert into settings (id, passcode_hash) values (1, ${passcodeHash}) on conflict (id) do nothing`
    settings = await sql`select passcode_hash from settings where id = 1`
  }
  const rows = await sql`select id, amount_cents, item, payer, created_at from entries order by created_at desc`
  return {
    passcodeHash: String(settings[0]?.passcode_hash ?? ""),
    entries: rows.map((row) =>
      asEntry(row as unknown as Parameters<typeof asEntry>[0]),
    ),
  }
}

async function fileRead(): Promise<FileData> {
  const file = dataFile()
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as FileData
    if (!parsed.passcodeHash || !Array.isArray(parsed.entries)) throw new Error("記帳本的資料壞了")
    return parsed
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
    const fresh: FileData = { passcodeHash: hashPasscode(DEFAULT_PASSCODE), entries: [] }
    await fileWrite(fresh)
    return fresh
  }
}

async function fileWrite(data: FileData) {
  const file = dataFile()
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(data), "utf8")
  await rename(tmp, file)
}

function view(data: FileData): Snapshot {
  return { passcodeHash: data.passcodeHash, entries: newestFirst(data.entries) }
}

export async function getSnapshot(): Promise<Snapshot> {
  if (databaseEnabled()) return dbSnapshot()
  if (process.env.VERCEL) {
    throw new Error("線上版要先接上資料庫，帳才會留得住。")
  }
  return lock(async () => view(await fileRead()))
}

export async function addEntry(entry: Entry): Promise<Snapshot> {
  if (databaseEnabled()) {
    await ensureSchema()
    const sql = sqlClient()
    await sql`insert into entries (id, amount_cents, item, payer, created_at)
      values (${entry.id}, ${entry.amountCents}, ${entry.item}, ${entry.payer}, ${entry.createdAt})`
    return dbSnapshot()
  }
  return lock(async () => {
    const data = await fileRead()
    data.entries.push(entry)
    await fileWrite(data)
    return view(data)
  })
}

export async function deleteEntry(id: string): Promise<Snapshot> {
  if (databaseEnabled()) {
    await ensureSchema()
    const sql = sqlClient()
    const removed = await sql`delete from entries where id = ${id} returning id`
    if (removed.length === 0) throw new Error("找不到這筆")
    return dbSnapshot()
  }
  return lock(async () => {
    const data = await fileRead()
    const next = data.entries.filter((entry) => entry.id !== id)
    if (next.length === data.entries.length) throw new Error("找不到這筆")
    data.entries = next
    await fileWrite(data)
    return view(data)
  })
}

export async function resetEntries(): Promise<Snapshot> {
  if (databaseEnabled()) {
    await ensureSchema()
    const sql = sqlClient()
    await sql`delete from entries`
    return dbSnapshot()
  }
  return lock(async () => {
    const data = await fileRead()
    data.entries = []
    await fileWrite(data)
    return view(data)
  })
}

export async function setPasscodeHash(passcodeHash: string): Promise<Snapshot> {
  if (databaseEnabled()) {
    await ensureSchema()
    const sql = sqlClient()
    await sql`update settings set passcode_hash = ${passcodeHash} where id = 1`
    return dbSnapshot()
  }
  return lock(async () => {
    const data = await fileRead()
    data.passcodeHash = passcodeHash
    await fileWrite(data)
    return view(data)
  })
}
