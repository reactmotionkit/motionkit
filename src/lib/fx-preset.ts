import { DEFAULT_TEMPERAMENT, type Temperament } from "@/lib/motion"

/** A named combination of colours (any CSS colour) and strength. */
export interface FxPreset {
  colors: string[]
  /** Multiplier on the effect's strength: 1 = as designed, under 1 quieter, over 1 stronger. */
  intensity: number
}

/** What an effect reads: colours, strength and playback speed, ready to feed shaders and loops. */
export interface FxSettings {
  colors: string[]
  intensity: number
  speed: number
}

/**
 * Speed and strength per temperament. These are visual-effect multipliers, not animation
 * timings, so they live here rather than in the `temperaments` table (which has no pixel or
 * shader quantities); `lively` is the design as authored.
 */
export const fxTemperaments: Record<Temperament, { speed: number; intensity: number }> = {
  calm: { speed: 0.6, intensity: 0.75 },
  lively: { speed: 1, intensity: 1 },
  playful: { speed: 1.3, intensity: 1.2 },
}

/**
 * Resolves the `preset` and `temperament` props of an effect: the preset gives colours and base
 * intensity, the temperament scales intensity and sets the speed; explicit props win.
 */
export function resolveFx<K extends string>(
  presets: Record<K, FxPreset>,
  preset: K,
  temperament: Temperament = DEFAULT_TEMPERAMENT,
  overrides: { colors?: string[]; intensity?: number; speed?: number } = {},
): FxSettings {
  const base = presets[preset]
  const scale = fxTemperaments[temperament]
  return {
    colors: overrides.colors ?? base.colors,
    intensity: overrides.intensity ?? base.intensity * scale.intensity,
    speed: overrides.speed ?? scale.speed,
  }
}
