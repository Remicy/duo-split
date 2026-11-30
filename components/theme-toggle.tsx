"use client"

import { useEffect, useSyncExternalStore } from "react"

const STORAGE_KEY = "duo-split-theme"
const THEME_EVENT = "duo-split-theme"
type Mode = "light" | "dark"

function systemMode(): Mode {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function storedMode(): Mode | null {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved === "dark" || saved === "light" ? saved : null
}

function currentMode(): Mode {
  return storedMode() ?? systemMode()
}

function applyMode(mode: Mode) {
  document.documentElement.classList.toggle("dark", mode === "dark")
  document.documentElement.style.colorScheme = mode
  const color = mode === "dark" ? "#2a241f" : "#f6f1e8"
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute("content", color)
  }
}

function subscribe(onStoreChange: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)")
  const onPreference = () => {
    if (!storedMode()) applyMode(systemMode())
    onStoreChange()
  }
  media.addEventListener("change", onPreference)
  window.addEventListener(THEME_EVENT, onStoreChange)
  window.addEventListener("storage", onStoreChange)
  return () => {
    media.removeEventListener("change", onPreference)
    window.removeEventListener(THEME_EVENT, onStoreChange)
    window.removeEventListener("storage", onStoreChange)
  }
}

export function ThemeToggle() {
  const mode = useSyncExternalStore(subscribe, currentMode, () => "light" as Mode)

  useEffect(() => {
    applyMode(currentMode())
  }, [])

  const dark = mode === "dark"

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="深色模式"
      suppressHydrationWarning
      onClick={() => {
        const next: Mode = document.documentElement.classList.contains("dark") ? "light" : "dark"
        localStorage.setItem(STORAGE_KEY, next)
        applyMode(next)
        window.dispatchEvent(new Event(THEME_EVENT))
      }}
      className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border bg-card px-3 text-sm text-foreground"
    >
      深色
      <span className="relative h-5 w-9 rounded-full bg-muted dark:bg-primary">
        <span className="absolute top-0.5 left-0.5 size-4 rounded-full bg-background shadow dark:left-4 dark:bg-primary-foreground" />
      </span>
    </button>
  )
}
