"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ThemeToggle } from "@/components/theme-toggle"
import {
  DIRECTION,
  formatAmount,
  formatWhen,
  parseAmount,
  summarize,
  type Entry,
  type Payer,
} from "@/lib/money"

type Guest = { authed: false; usingDefaultPasscode: boolean }
type Authed = { authed: true; entries: Entry[] }
type State = Guest | Authed

async function callApi(body?: Record<string, unknown>): Promise<State> {
  const response = await fetch("/api/ledger", {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  })
  const data = (await response.json().catch(() => null)) as (State & { error?: string }) | null
  if (!response.ok) throw new Error(data?.error || "沒有成功")
  if (!data || typeof data.authed !== "boolean") throw new Error("沒有成功")
  return data
}

export function LedgerApp() {
  const [phase, setPhase] = useState<"loading" | "error" | "ready">("loading")
  const [guest, setGuest] = useState<Guest | null>(null)
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [loadError, setLoadError] = useState("")
  const [notice, setNotice] = useState("")
  const [syncNote, setSyncNote] = useState("兩支手機看的是同一本帳")

  const apply = useCallback((state: State) => {
    if (state.authed) {
      setEntries(state.entries)
      setGuest(null)
      setSyncNote("剛剛已同步")
    } else {
      setEntries(null)
      setGuest(state)
    }
    setPhase("ready")
  }, [])

  useEffect(() => {
    let gone = false
    callApi()
      .then((state) => {
        if (!gone) apply(state)
      })
      .catch((error: Error) => {
        if (gone) return
        setLoadError(error.message)
        setPhase("error")
      })
    return () => {
      gone = true
    }
  }, [apply])

  const loggedIn = entries !== null
  useEffect(() => {
    if (!loggedIn) return
    let gone = false
    const tick = async () => {
      try {
        const state = await callApi()
        if (gone) return
        if (!state.authed) {
          setNotice("密碼換過了，請再進入")
          apply(state)
          return
        }
        setEntries(state.entries)
        setSyncNote("剛剛已同步")
      } catch {
        if (!gone) setSyncNote("剛剛沒同步到，畫面可能還是舊的")
      }
    }
    const timer = setInterval(tick, 3000)
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      gone = true
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [loggedIn, apply])

  if (phase === "loading") {
    return <Shell><p className="py-24 text-center text-muted-foreground">載入中…</p></Shell>
  }

  if (phase === "error") {
    return (
      <Shell>
        <div className="py-20 text-center">
          <p className="text-lg">連不上記帳本</p>
          <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
          <Button className="mt-6 h-11 px-6" onClick={() => window.location.reload()}>
            再試一次
          </Button>
        </div>
      </Shell>
    )
  }

  if (entries == null) {
    return (
      <Shell>
        <LoginCard
          usingDefault={guest?.usingDefaultPasscode ?? false}
          notice={notice}
          onSuccess={(state) => {
            setNotice("")
            apply(state)
          }}
        />
      </Shell>
    )
  }

  return (
    <Shell>
      <Book
        entries={entries}
        syncNote={syncNote}
        onChange={(state) => apply(state)}
        onLogout={(state) => {
          setNotice("")
          apply(state)
        }}
      />
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-5">{children}</div>
}

function LoginCard({
  usingDefault,
  notice,
  onSuccess,
}: {
  usingDefault: boolean
  notice: string
  onSuccess: (state: State) => void
}) {
  const [passcode, setPasscode] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  return (
    <form
      className="mt-16 rounded-3xl border bg-card px-5 py-6"
      onSubmit={async (event) => {
        event.preventDefault()
        setPending(true)
        setError("")
        try {
          onSuccess(await callApi({ action: "login", passcode }))
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : "沒有成功")
        } finally {
          setPending(false)
        }
      }}
    >
      <h1 className="text-3xl font-medium tracking-tight">姐姐和狗的記帳本</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">兩個人共用的一本帳。輸入同一個密碼就能看到同一份。</p>
      {notice ? <p className="mt-4 text-sm text-primary">{notice}</p> : null}
      <input className="sr-only" type="text" name="username" autoComplete="username" value="姐姐和狗的記帳本" readOnly tabIndex={-1} />
      <Label htmlFor="passcode" className="mt-6">共用密碼</Label>
      <Input
        id="passcode"
        type="password"
        autoComplete="current-password"
        value={passcode}
        onChange={(event) => setPasscode(event.currentTarget.value)}
        className="mt-2 h-12 text-base"
      />
      {error ? <p className="mt-2 text-sm text-destructive" role="alert">{error}</p> : null}
      <Button type="submit" disabled={pending} className="mt-4 h-12 w-full text-base">
        {pending ? "進入中…" : "進入"}
      </Button>
      {usingDefault ? (
        <p className="mt-4 text-center text-sm text-muted-foreground">還沒改過的話，密碼是 1314</p>
      ) : null}
    </form>
  )
}

function Book({
  entries,
  syncNote,
  onChange,
  onLogout,
}: {
  entries: Entry[]
  syncNote: string
  onChange: (state: State) => void
  onLogout: (state: State) => void
}) {
  const [amount, setAmount] = useState("")
  const [item, setItem] = useState("")
  const [payer, setPayer] = useState<Payer>("jie")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Entry | null>(null)
  const [actionError, setActionError] = useState("")
  const amountRef = useRef<HTMLInputElement>(null)
  const caretRef = useRef<number | null>(null)
  const totals = summarize(entries)
  const typed = parseAmount(amount)
  const expressionLabel =
    /[+\-*/×÷＋－−＊／]/.test(amount) && typed.ok ? `=${formatAmount(typed.cents)}` : null

  useEffect(() => {
    const caret = caretRef.current
    if (caret == null) return
    caretRef.current = null
    const input = amountRef.current
    input?.focus()
    input?.setSelectionRange(caret, caret)
  }, [amount])

  function insertOperator(symbol: "+" | "-" | "*" | "/") {
    const input = amountRef.current
    const start = input?.selectionStart ?? amount.length
    const end = input?.selectionEnd ?? start
    caretRef.current = start + 1
    setAmount(amount.slice(0, start) + symbol + amount.slice(end))
    setError("")
  }

  return (
    <>
      <header className="flex items-start justify-between gap-3">
        <h1 className="text-2xl font-medium tracking-tight">姐姐和狗的記帳本</h1>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <Button variant="outline" className="h-10 shrink-0 px-3" onClick={() => setSettingsOpen(true)}>
            設定
          </Button>
        </div>
      </header>

      <form
        className="mt-5 rounded-3xl border bg-card p-4"
        onSubmit={async (event) => {
          event.preventDefault()
          setError("")
          const submitted = parseAmount(amount)
          if (!submitted.ok) {
            setError(submitted.error)
            return
          }
          if (!item.trim()) {
            setError("請寫項目名稱")
            return
          }
          setPending(true)
          try {
            onChange(await callApi({ action: "add", amount, item, payer }))
            setAmount("")
            setItem("")
            amountRef.current?.focus()
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : "沒有成功")
          } finally {
            setPending(false)
          }
        }}
      >
        <h2 className="text-base font-medium">記一筆</h2>
        <Label htmlFor="amount" className="mt-3">金額</Label>
        <div className="mt-2 flex min-w-0 gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Input
              id="amount"
              ref={amountRef}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={amount}
              onChange={(event) => {
                setAmount(event.currentTarget.value)
                setError("")
              }}
              style={expressionLabel ? { paddingRight: `${expressionLabel.length + 1.25}em` } : undefined}
              className="h-12 w-full text-base tabular-nums"
            />
            {expressionLabel ? (
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground tabular-nums">
                {expressionLabel}
              </span>
            ) : null}
          </div>
          <div className="grid shrink-0 grid-cols-4 gap-1">
            {(
              [
                ["+", "+", "加"],
                ["−", "-", "減"],
                ["×", "*", "乘"],
                ["÷", "/", "除"],
              ] as const
            ).map(([label, symbol, name]) => (
              <Button
                key={symbol}
                type="button"
                variant="outline"
                aria-label={name}
                className="h-12 w-9 px-0 text-base"
                onPointerDown={(event) => event.preventDefault()}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insertOperator(symbol)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        <Label htmlFor="item" className="mt-3">項目名稱</Label>
        <Input
          id="item"
          autoComplete="off"
          value={item}
          onChange={(event) => {
            setItem(event.currentTarget.value)
            setError("")
          }}
          maxLength={40}
          className="mt-2 h-12 text-base"
        />
        <p className="mt-4 text-sm font-medium">誰給誰</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(["jie", "gou"] as const).map((side) => (
            <Button
              key={side}
              type="button"
              variant={payer === side ? "default" : "outline"}
              aria-pressed={payer === side}
              className="h-12 text-base"
              onClick={() => setPayer(side)}
            >
              {DIRECTION[side]}
            </Button>
          ))}
        </div>
        {error ? <p className="mt-3 text-sm text-destructive" role="alert">{error}</p> : null}
        <Button type="submit" disabled={pending} className="mt-4 h-12 w-full text-base">
          {pending ? "記下中…" : "記下來"}
        </Button>
        <p className="mt-3 text-center text-xs text-muted-foreground">時間會在記下時自動寫上，不用填。</p>
      </form>

      <section className="mt-4 rounded-3xl border bg-card p-4" aria-label="目前總計">
        <h2 className="text-base font-medium">目前總計</h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <TotalSide label="姐姐給狗" cents={totals.jie} tone="jie" />
          <TotalSide label="狗給姐姐" cents={totals.gou} tone="gou" />
        </div>
        <div className="mt-4 border-t pt-4">
          <p className="text-sm text-muted-foreground">總結</p>
          {totals.net.kind === "owe" ? (
            <>
              <p className="mt-1 text-lg">{totals.net.debtor}欠{totals.net.creditor}</p>
              <p className="mt-1 text-4xl font-medium tabular-nums tracking-tight">
                {formatAmount(totals.net.cents)}
              </p>
            </>
          ) : (
            <p className="mt-1 text-2xl font-medium">
              {totals.net.kind === "settled" ? "結清了" : "還沒有紀錄"}
            </p>
          )}
        </div>
      </section>

      <section className="mt-4" aria-label="紀錄">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-medium">紀錄</h2>
          <p className="text-xs text-muted-foreground">{entries.length === 0 ? "由新到舊" : `共 ${entries.length} 筆 · 由新到舊`}</p>
        </div>
        {entries.length === 0 ? (
          <p className="mt-3 rounded-3xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            還沒有紀錄。上面記第一筆就會出現在這裡。
          </p>
        ) : (
          <ul className="mt-3 divide-y rounded-3xl border bg-card px-4">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{entry.item}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{DIRECTION[entry.payer]}</p>
                  <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">{formatWhen(entry.createdAt)}</p>
                </div>
                <p className="text-lg font-medium tabular-nums">{formatAmount(entry.amountCents)}</p>
                <Button variant="ghost" className="h-11 px-2 text-muted-foreground" onClick={() => setDeleteTarget(entry)}>
                  刪除
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6 flex flex-col items-center gap-3 pb-6">
        {actionError ? <p className="text-sm text-destructive" role="alert">{actionError}</p> : null}
        <Button variant="outline" className="h-11 px-5" onClick={() => setResetOpen(true)}>
          重置
        </Button>
        <p className="text-center text-xs text-muted-foreground">{syncNote}</p>
      </div>

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onLogout={async () => {
          onLogout(await callApi({ action: "logout" }))
          setSettingsOpen(false)
        }}
      />

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>重置</DialogTitle>
            <DialogDescription>會清掉全部紀錄，沒辦法復原。密碼還在。</DialogDescription>
          </DialogHeader>
          <Button
            variant="destructive"
            className="h-11"
            onClick={async () => {
              try {
                onChange(await callApi({ action: "reset" }))
                setActionError("")
                setResetOpen(false)
              } catch (caught) {
                setActionError(caught instanceof Error ? caught.message : "沒有成功")
                setResetOpen(false)
              }
            }}
          >
            確定清掉
          </Button>
          <DialogClose render={<Button variant="outline" className="h-11" />}>先不要</DialogClose>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteTarget != null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>刪除這筆</DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? `「${deleteTarget.item}」${formatAmount(deleteTarget.amountCents)}，${DIRECTION[deleteTarget.payer]}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <Button
            variant="destructive"
            className="h-11"
            onClick={async () => {
              if (!deleteTarget) return
              try {
                onChange(await callApi({ action: "delete", id: deleteTarget.id }))
                setActionError("")
                setDeleteTarget(null)
              } catch (caught) {
                setActionError(caught instanceof Error ? caught.message : "沒有成功")
                setDeleteTarget(null)
              }
            }}
          >
            刪除
          </Button>
          <DialogClose render={<Button variant="outline" className="h-11" />}>先不要</DialogClose>
        </DialogContent>
      </Dialog>
    </>
  )
}

function TotalSide({ label, cents, tone }: { label: string; cents: number; tone: "jie" | "gou" }) {
  return (
    <div
      className={
        tone === "jie"
          ? "rounded-2xl bg-[#f8ebe6] px-3 py-3 text-[#3d2a24] dark:bg-[#3f2e29] dark:text-[#f6e8e2]"
          : "rounded-2xl bg-[#e7f0ea] px-3 py-3 text-[#1e3328] dark:bg-[#24352d] dark:text-[#e5f2ea]"
      }
    >
      <p className="text-sm font-medium">{label}</p>
      <p className="mt-2 text-xs opacity-70">小計</p>
      <p className="mt-0.5 text-2xl font-medium tabular-nums tracking-tight">{formatAmount(cents)}</p>
    </div>
  )
}

function SettingsDialog({
  open,
  onOpenChange,
  onLogout,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onLogout: () => Promise<void>
}) {
  const [currentPasscode, setCurrentPasscode] = useState("")
  const [newPasscode, setNewPasscode] = useState("")
  const [error, setError] = useState("")
  const [done, setDone] = useState("")
  const [pending, setPending] = useState(false)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setError("")
          setDone("")
          setCurrentPasscode("")
          setNewPasscode("")
        }
        onOpenChange(next)
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>設定</DialogTitle>
          <DialogDescription>名字固定是姐姐和狗。這裡只改兩個人共用的密碼。</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault()
            setPending(true)
            setError("")
            setDone("")
            try {
              await callApi({ action: "password", currentPasscode, newPasscode })
              setDone("密碼改好了。另一支手機要重打新密碼。")
              setCurrentPasscode("")
              setNewPasscode("")
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : "沒有成功")
            } finally {
              setPending(false)
            }
          }}
        >
          <Label htmlFor="current-passcode">目前密碼</Label>
          <Input
            id="current-passcode"
            type="password"
            autoComplete="current-password"
            value={currentPasscode}
            onChange={(event) => setCurrentPasscode(event.currentTarget.value)}
            className="h-11 text-base"
          />
          <Label htmlFor="new-passcode">新密碼</Label>
          <Input
            id="new-passcode"
            type="password"
            autoComplete="new-password"
            value={newPasscode}
            onChange={(event) => setNewPasscode(event.currentTarget.value)}
            className="h-11 text-base"
          />
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
          {done ? <p className="text-sm text-primary">{done}</p> : null}
          <Button type="submit" disabled={pending} className="h-11">
            {pending ? "儲存中…" : "儲存新密碼"}
          </Button>
        </form>
        <Button
          variant="outline"
          className="h-11"
          onClick={() => {
            void onLogout()
          }}
        >
          登出
        </Button>
      </DialogContent>
    </Dialog>
  )
}
