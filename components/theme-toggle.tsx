"use client"

import { useEffect, useSyncExternalStore } from "react"
import { Sun } from "lucide-react"
import { Button } from "@/components/ui/button"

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

  const light = mode === "light"

  return (
    <Button
      type="button"
      variant="outline"
      aria-label={light ? "淺色模式" : "深色模式"}
      aria-pressed={light}
      suppressHydrationWarning
      onClick={() => {
        const next: Mode = document.documentElement.classList.contains("dark") ? "light" : "dark"
        localStorage.setItem(STORAGE_KEY, next)
        applyMode(next)
        window.dispatchEvent(new Event(THEME_EVENT))
      }}
      className="h-10 w-10 shrink-0 bg-background p-0 text-foreground hover:bg-muted dark:border-input dark:bg-background dark:hover:bg-muted"
    >
      <Sun />
    </Button>
  )
}
