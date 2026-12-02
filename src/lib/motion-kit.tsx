"use client"

import { createContext, type ReactNode, useContext, useMemo } from "react"

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { createMotion, DEFAULT_TEMPERAMENT, type Temperament } from "@/lib/motion"

interface MotionKitSettings {
  temperament: Temperament
  timeScale: number
  reducedMotion: "user" | "always" | "never"
  portalContainer: HTMLElement | null
}

const MotionKitContext = createContext<MotionKitSettings>({
  temperament: DEFAULT_TEMPERAMENT,
  timeScale: 1,
  reducedMotion: "user",
  portalContainer: null,
})

export interface MotionKitProviderProps {
  /** Character of every MotionKit component inside. A component's own `temperament` prop wins. */
  temperament?: Temperament
  /** Global speed: 1 is normal, 0.25 is four times slower. */
  timeScale?: number
  /**
   * `user` follows the OS setting, `always` forces the reduced version
   * (useful for previews and settings pages), `never` ignores it.
   */
  reducedMotion?: "user" | "always" | "never"
  /**
   * Where MotionKit dialogs, popovers and other overlays render (default:
   * `document.body`). Point it at an element inside a themed section so overlays
   * opened there inherit its theme. Fixed overlays still cover the viewport as
   * long as no ancestor of the container sets a transform, filter or `contain`.
   */
  portalContainer?: HTMLElement | null
  children: ReactNode
}

/**
 * Sets the temperament, time scale and reduced-motion policy for every
 * MotionKit component below it. Optional: without it components are `lively`
 * at normal speed and follow the OS reduced-motion setting.
 */
export function MotionKitProvider({
  temperament = DEFAULT_TEMPERAMENT,
  timeScale = 1,
  reducedMotion = "user",
  portalContainer = null,
  children,
}: MotionKitProviderProps) {
  const value = useMemo(
    () => ({ temperament, timeScale, reducedMotion, portalContainer }),
    [temperament, timeScale, reducedMotion, portalContainer],
  )
  return <MotionKitContext value={value}>{children}</MotionKitContext>
}

/** Raw provider settings, for code that needs the policy rather than resolved tokens. */
export function useMotionKitSettings() {
  return useContext(MotionKitContext)
}

/** Whether to render the reduced-motion version, combining the OS setting and the provider. */
export function useReducedMotionPolicy() {
  const { reducedMotion } = useContext(MotionKitContext)
  const prefers = usePrefersReducedMotion()
  if (reducedMotion === "always") return true
  if (reducedMotion === "never") return false
  return prefers
}

/**
 * Resolved motion tokens for a component: springs, tweens and amounts for its
 * temperament (the prop wins over the provider), scaled by the global time
 * scale, and replaced by a short fade for reduced motion.
 */
export function useMotionKit(temperament?: Temperament) {
  const settings = useContext(MotionKitContext)
  const reduced = useReducedMotionPolicy()
  const resolved = temperament ?? settings.temperament
  return useMemo(
    () => createMotion(resolved, settings.timeScale, reduced),
    [resolved, settings.timeScale, reduced],
  )
}
