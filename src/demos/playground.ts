import type { ReactNode } from "react"

/**
 * Playground definitions power the interactive controls on each component's
 * docs page. They live next to the demos and never ship to customers.
 */

interface NumberControl {
  type: "number"
  min: number
  max: number
  step?: number
  default: number
}

/** A slider for a numeric prop, with its value (and unit) printed beside it. */
interface RangeControl {
  type: "range"
  min: number
  max: number
  step?: number
  /** Shown after the value, e.g. `px` or `s`; the prop stays a number. */
  unit?: string
  default: number
}

interface BooleanControl {
  type: "boolean"
  default: boolean
}

interface SelectControl {
  type: "select"
  options: readonly string[]
  default: string
}

interface TextControl {
  type: "text"
  default: string
}

interface ColorControl {
  type: "color"
  /**
   * Any CSS colour (hex, rgb, hsl, oklch, names, `var()`), edited as text or with the picker.
   * `""` means "the theme's token": the prop is left out until a colour is set.
   */
  default: string
}

interface ColorsControl {
  type: "colors"
  default: readonly string[]
  /** Fixed slots, one name per colour. Without it colours can be added and removed. */
  roles?: readonly string[]
}

/** Options every control accepts. */
interface ControlBase {
  /**
   * `false` keeps the control out of the generated code: for demo-only knobs that are not props
   * (a slider slicing the demo's data). The value still reaches `render`.
   */
  code?: false
}

export type Control = ControlBase &
  (
    | NumberControl
    | RangeControl
    | BooleanControl
    | SelectControl
    | TextControl
    | ColorControl
    | ColorsControl
  )

export type ControlValue = string | number | boolean | readonly string[]

type ValueOf<C extends Control> = C extends NumberControl | RangeControl
  ? number
  : C extends BooleanControl
    ? boolean
    : C extends SelectControl
      ? C["options"][number]
      : C extends ColorsControl
        ? string[]
        : string

type PlaygroundValues<C extends Record<string, Control>> = { [K in keyof C]: ValueOf<C[K]> }

export interface PlaygroundDefinition<C extends Record<string, Control> = Record<string, Control>> {
  /** Component name used in the generated code, e.g. `Marquee`. */
  component: string
  controls: C
  render: (values: PlaygroundValues<C>) => ReactNode
  /** Children printed in the generated code. */
  children?: string
  /**
   * Control values each preset starts from, first preset is the default. Picking a preset loads
   * them; only values changed afterwards are sent as props, because an explicit prop wins.
   */
  presets?: Record<string, Record<string, ControlValue>>
  /**
   * Custom code when the snippet needs more than props (a data constant built from a control).
   * Receives every value and the props printed by default; controls with `code: false` are
   * already left out of `props`, so a demo-only knob needs only the flag, not this.
   */
  code?: (input: { values: Record<string, ControlValue>; props: string[] }) => string
}

export function definePlayground<const C extends Record<string, Control>>(
  definition: PlaygroundDefinition<C>,
): PlaygroundDefinition {
  return definition as unknown as PlaygroundDefinition
}

export function defaultValues(controls: Record<string, Control>) {
  return Object.fromEntries(Object.entries(controls).map(([key, c]) => [key, c.default]))
}

export const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The controls as a preset starts them: its values replace the defaults. */
export function controlsForPreset(definition: PlaygroundDefinition, preset: string | null) {
  const values = preset ? definition.presets?.[preset] : undefined
  if (!values) return definition.controls
  return Object.fromEntries(
    Object.entries(definition.controls).map(([key, control]) => [
      key,
      key in values ? ({ ...control, default: values[key] } as Control) : control,
    ]),
  )
}

/** JSX usage for the current values; props equal to their default are omitted. */
export function playgroundCode(
  definition: PlaygroundDefinition,
  values: Record<string, ControlValue>,
) {
  const props = Object.entries(definition.controls)
    .filter(([, control]) => control.code !== false)
    .filter(([key, control]) => !sameValue(values[key], control.default))
    // An empty colour means "the theme's token": no prop at all.
    .filter(([key, control]) => !(control.type === "color" && values[key] === ""))
    .map(([key]) => {
      const value = values[key]
      if (value === true) return key
      if (typeof value === "string") return `${key}=${JSON.stringify(value)}`
      if (Array.isArray(value)) return `${key}={${JSON.stringify(value)}}`
      return `${key}={${String(value)}}`
    })

  if (definition.code) return definition.code({ values, props })
  const open = [definition.component, ...props].join(" ")
  return definition.children
    ? `<${open}>\n  ${definition.children}\n</${definition.component}>`
    : `<${open} />`
}
