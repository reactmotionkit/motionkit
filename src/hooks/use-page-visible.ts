"use client"

import { useSyncExternalStore } from "react"

function subscribe(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange)
  return () => {
    document.removeEventListener("visibilitychange", onChange)
  }
}

const getSnapshot = () => document.visibilityState === "visible"
const getServerSnapshot = () => true

/** `true` while the browser tab is visible. Safe during SSR (assumes visible). */
export function usePageVisible() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
