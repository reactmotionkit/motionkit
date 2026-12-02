"use client"

/*
 * One file on purpose: a registry item installs as one file, and every part here reads the same
 * context (open state, query, highlight, motion), so the unroll and pick choreography cannot ship
 * without the list it moves. Sections, in order: geometry, context, root, field look, input,
 * toolbar trigger, content and panel, list and highlight pill, items, groups and empty state,
 * error message, icons.
 */

import * as PopoverPrimitive from "@radix-ui/react-popover"
import { Command, defaultFilter, useCommandState } from "cmdk"
import {
  AnimatePresence,
  type HTMLMotionProps,
  motion,
  type TargetAndTransition,
  useIsPresent,
  useMotionValue,
} from "motion/react"
import {
  Children,
  cloneElement,
  type ComponentProps,
  createContext,
  type CSSProperties,
  isValidElement,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { useShouldAnimate } from "@/hooks/use-should-animate"
import { cascade, reflow, sink, usePress } from "@/lib/beats"
import { composeRefs } from "@/lib/compose-refs"
import { morphTransition } from "@/lib/morph"
import { durations, instant, type MotionTokens, type Temperament } from "@/lib/motion"
import { useMotionKit, useMotionKitSettings } from "@/lib/motion-kit"
import { measureAlong, usePill } from "@/lib/pill"
import { cn } from "@/lib/utils"

/** A spread on purpose: the shadcn CLI rewrites a literal `asChild` for Base UI projects. */
const slotted = { asChild: true } as const

/* -------------------------------------------------------------------------------------------------
 * Geometry and named numbers
 * -----------------------------------------------------------------------------------------------*/

/** Corner radius of the panel, in px. The highlight pill inside is concentric: 14 − 4 = 10. */
const PANEL_RADIUS = 14

/** Padding between the panel's edge and its rows, in px (the gap of the concentric corners). */
const PANEL_PAD = 4

/** Stacking of the panel, a portal above the page (the shadcn popover layer). */
const PANEL_LAYER = 50

/*
 * A picked value rolls into the field from below (where the list was), a third of a line,
 * starting already readable: the field is never empty between the list and the value.
 */
const VALUE_ROLL_PX = 6
const VALUE_ROLL_FROM_OPACITY = 0.4

/** Space kept between the panel and the viewport's edges, in px. */
const EDGE_GAP = 8

/*
 * The panel grows out of the field, so it opens on the requested side and never flips over
 * the field's label: the opposite edge gets a padding no layout can satisfy (Radix then keeps
 * the side and the panel's height clamps to the room it has).
 */
const NO_FLIP_PADDING = 100_000

function growRoom(side: "top" | "right" | "bottom" | "left") {
  const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" } as const
  return {
    top: EDGE_GAP,
    right: EDGE_GAP,
    bottom: EDGE_GAP,
    left: EDGE_GAP,
    [opposite[side]]: NO_FLIP_PADDING,
  }
}

/** Gap between the field and the panel, in px. */
const PANEL_OFFSET = 6

/*
 * The chevron sits in a slot a little narrower than the field is tall, so the icon's
 * optical centre lines up with the field's right padding.
 */
const INDICATOR_TRIM = 6

/* The toolbar trigger's chevron has its own 20 px slot, so the right padding is shorter. */
const TRIGGER_CHEVRON_PAD = 4

/**
 * Field height, row height (one line and the two-line `rich` row), horizontal padding and
 * type per size, in px. Rows stay at least 28 px tall, above the 24 px target size.
 */
const SIZES = {
  sm: { field: 32, row: 28, rich: 40, padX: 10, text: "text-[13px]", icon: "size-3.5" },
  md: { field: 36, row: 32, rich: 44, padX: 12, text: "text-sm", icon: "size-4" },
  lg: { field: 40, row: 36, rich: 48, padX: 12, text: "text-sm", icon: "size-4" },
} as const

/*
 * Rows visible before the list scrolls: a half row at the bottom edge tells the person
 * there is more below without a scrollbar.
 */
const VISIBLE_ROWS = 7.5
const VISIBLE_RICH_ROWS = 5.5

/*
 * Closing, the panel stays fully opaque while it rolls up into the field: below this height
 * (px) its surface and ring disappear in one frame, tucked against the field, so no
 * see-through strip is ever left over the content below.
 */
const PANEL_GONE_BELOW = 2

/** Perceived length of the list's reflow (the calm spring), in seconds after the time scale. */
function reflowSeconds(m: MotionTokens) {
  const spring = reflow(m, { calm: true })
  return "visualDuration" in spring && typeof spring.visualDuration === "number"
    ? spring.visualDuration
    : "duration" in spring && typeof spring.duration === "number"
      ? spring.duration
      : 0
}

/** Rows the highlight jumps on PageDown / PageUp. */
const PAGE_ROWS = 10

/*
 * The result count is announced once the person stops typing for this long, so a fast
 * typist hears one message instead of one per key (seconds).
 */
const ANNOUNCE_DELAY = 0.4

/*
 * One turn of the loading spinner, in seconds. A progress indicator, not a beat: its
 * speed carries no character, so it does not come from the temperament table.
 */
const SPIN_SECONDS = 0.8

/* The chevron rolls a quarter turn on press (the charge) and a half turn when the list is open. */
const CHEVRON_CHARGE = 90
const CHEVRON_OPEN = 180

/** Height of a loading placeholder bar, in px (a pill: its radius is half of it). */
const PLACEHOLDER_HEIGHT = 12

/** Widths of the three loading placeholder rows, as a share of the row. */
const PLACEHOLDER_WIDTHS = [0.7, 0.5, 0.6] as const

/** Smallest panel width of the `toolbar` preset, in px: a narrow trigger still gets a usable list. */
const TOOLBAR_MIN_WIDTH = 240

/** Layout presets: one look, one motion, a different arrangement. */
const presets = {
  /** The input is the trigger; the list grows down out of the field at the field's width. */
  field: { trigger: "input", rich: false },
  /** A compact button shows the value for filter bars; the search input sits atop the panel. */
  toolbar: { trigger: "button", rich: false },
  /** Two-line rows with a leading ball, for picking people, accounts or products. */
  rich: { trigger: "input", rich: true },
} as const

export type ComboboxPreset = keyof typeof presets
export type ComboboxSize = keyof typeof SIZES

const SCROLL_SELECTOR = "[data-slot=combobox-scroll]"
const ITEM_SELECTOR = "[data-slot=combobox-item]"
const LIST_SELECTOR = "[cmdk-list]"
/* Rows the highlight can rest on, by our own attributes (cmdk writes its own a beat later). */
const ENABLED_SELECTOR = "[data-slot=combobox-item]:not([data-leaving]):not([data-item-disabled])"

/* -------------------------------------------------------------------------------------------------
 * Context
 * -----------------------------------------------------------------------------------------------*/

/** Rows the highlight can rest on, in the order they are drawn. */
function visualRows(list: HTMLElement) {
  const rank = (row: HTMLElement) => Number(row.style.order || 0)
  // Drawn position first; the rank breaks ties where nothing is laid out yet.
  return Array.from(list.querySelectorAll<HTMLElement>(ENABLED_SELECTOR)).sort(
    (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || rank(a) - rank(b),
  )
}

/** Values of the rows currently visible in the list's scroll area. */
function rowsInView(listId: string | null): ReadonlySet<string> {
  const list = listId ? document.getElementById(listId) : null
  const scroller = list?.closest<HTMLElement>(SCROLL_SELECTOR)
  if (!list || !scroller) return new Set()
  const view = scroller.getBoundingClientRect()
  // Without layout (a hidden container) every row counts as in view: they all slide.
  const measured = view.height > 0
  const visible = new Set<string>()
  for (const row of list.querySelectorAll<HTMLElement>(ITEM_SELECTOR)) {
    const box = row.getBoundingClientRect()
    const value = row.dataset.itemValue
    if (value === undefined) continue
    if (!measured || (box.bottom > view.top && box.top < view.bottom)) visible.add(value)
  }
  return visible
}

interface Entry {
  label: string
  keywords: readonly string[]
}

type CloseReason = "escape" | "select" | "dismiss"

interface ComboboxContextValue {
  motion: MotionTokens
  preset: ComboboxPreset
  size: ComboboxSize
  disabled: boolean
  loading: boolean
  clearable: boolean
  invalid: boolean
  placeholder: string
  open: boolean
  setOpen: (open: boolean, reason?: CloseReason) => void
  value: string | null
  /** Text of the selected option (what the field shows). */
  selectedLabel: string | null
  query: string
  /** The query the rows are filtered by (frozen while the list closes). */
  listQuery: string
  setQuery: (query: string) => void
  select: (value: string, label: string) => void
  clear: () => void
  /** Width of the field or trigger when the list opened, in px (the panel grows from it). */
  anchorWidth: number
  /** Height available under the field when the list opened, in px (0: not measured). */
  room: number
  score: (label: string, keywords: readonly string[]) => number
  register: (value: string, entry: Entry) => () => void
  /** Options matching the query. */
  count: number
  /** Rank of each matching option while a query is typed (null when rows keep source order). */
  rank: ReadonlyMap<string, number> | null
  /** The last filter slides its survivors (all were in view) instead of placing them at once. */
  slide: boolean
  inputId: string
  errorId: string | undefined
  listId: string | null
  setListId: (id: string | null) => void
  /** The element that holds focus while the list is open: the field's input or the panel's. */
  inputRef: RefObject<HTMLInputElement | null>
  /** The field or the toolbar trigger: clicks there never dismiss the list. */
  anchorRef: RefObject<HTMLDivElement | null>
  triggerRef: RefObject<HTMLButtonElement | null>
  /** Remembers the Escape that closed the list, so the same key press does not also clear. */
  escapeRef: RefObject<Event | null>
  /** Live open state for handlers of a panel that is morphing away (its props are frozen). */
  openRef: RefObject<boolean>
  triggerLabel: string | undefined
  setTriggerLabel: (label: string | undefined) => void
}

const ComboboxContext = createContext<ComboboxContextValue | null>(null)

function useCombobox(part: string) {
  const context = useContext(ComboboxContext)
  if (!context) throw new Error(`<${part}> must be used inside <Combobox>.`)
  return context
}

/*
 * The highlighted row lives in its own context: only the pill and the input's
 * `aria-activedescendant` follow it, so an arrow key never re-renders (or re-measures) the rows.
 */
interface HighlightContextValue {
  highlighted: string
  setHighlighted: (value: string) => void
}

const HighlightContext = createContext<HighlightContextValue>({
  highlighted: "",
  setHighlighted: () => undefined,
})

interface ListContextValue {
  /** True for the render the list mounts in (or results arrive in): rows mounting now cascade. */
  cascading: boolean
}

const ListContext = createContext<ListContextValue | null>(null)

function useControllable<T>(prop: T | undefined, initial: T, onChange?: (value: T) => void) {
  const [internal, setInternal] = useState(initial)
  const controlled = prop !== undefined
  const value = controlled ? prop : internal
  const set = useCallback(
    (next: T) => {
      if (!controlled) setInternal(next)
      onChange?.(next)
    },
    [controlled, onChange],
  )
  return [value, set] as const
}

/* -------------------------------------------------------------------------------------------------
 * Combobox (root)
 * -----------------------------------------------------------------------------------------------*/

export interface ComboboxProps extends Omit<
  ComponentProps<"div">,
  "defaultValue" | "onChange" | "dir" | "aria-invalid"
> {
  /** Controlled selected value. `null` means nothing is selected. */
  value?: string | null
  /** Uncontrolled initial value. */
  defaultValue?: string | null
  /** Fires on select and on clear. */
  onValueChange?: (value: string | null) => void
  /** Controlled query text. */
  inputValue?: string
  /** Uncontrolled initial query. */
  defaultInputValue?: string
  /** Fires on every keystroke (use it for async search). */
  onInputValueChange?: (query: string) => void
  /** Controlled open state. */
  open?: boolean
  /** Uncontrolled initial open state. */
  defaultOpen?: boolean
  /** Fires when the list opens or closes. */
  onOpenChange?: (open: boolean) => void
  /** Field placeholder (the panel's search placeholder in the `toolbar` preset). */
  placeholder?: string
  /** Layout: `field` (default), `toolbar` (compact trigger for filter bars) or `rich` (two-line rows). */
  preset?: ComboboxPreset
  /** Field and row height: `sm` 32/28 px, `md` 36/32 px, `lg` 40/36 px. */
  size?: ComboboxSize
  /** Disables the field; it never charges. */
  disabled?: boolean
  /** Shows the spinner and placeholder rows and sets `aria-busy` on the list. */
  loading?: boolean
  /** Shows a clear button while a value is set. */
  clearable?: boolean
  /** Renders a hidden input with this name for native forms. */
  name?: string
  /** Native validation on the hidden input. */
  required?: boolean
  /** Error look (destructive rim). */
  "aria-invalid"?: boolean
  /** Error message under the field. Sets `aria-invalid` and describes the field. */
  error?: ReactNode
  /** Scores an option's text against the query (0 hides it). Defaults to cmdk's fuzzy score. */
  filter?: (value: string, search: string, keywords?: string[]) => number
  /** Set `false` for server-side search: every option is shown as given. */
  shouldFilter?: boolean
  /** Arrow keys wrap from the last row to the first. */
  loop?: boolean
  /** Ctrl+N / Ctrl+P (and Ctrl+J / Ctrl+K) move the highlight. */
  vimBindings?: boolean
  /** Radix Popover modality: outside content is inert while the list is open. */
  modal?: boolean
  /** Text for a value whose option is not mounted yet (the list is closed on first render). */
  displayValue?: (value: string) => string
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/**
 * Single-choice search field for long option lists. Pressing the field sinks it; its own
 * surface then stretches down and becomes the list, rows cascade in from under the field,
 * and a pill marks the highlighted row, stretching as the arrow keys jump. Typing filters
 * by reflow: survivors slide to their place, leavers fade. On select the chosen row's text
 * rides back up into the field while the panel contracts into it. Built on cmdk (list,
 * keyboard, scoring) inside a Radix Popover (placement, dismissal).
 */
export function Combobox({
  value: valueProp,
  defaultValue = null,
  onValueChange,
  inputValue,
  defaultInputValue = "",
  onInputValueChange,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  placeholder = "Search…",
  preset = "field",
  size = "md",
  disabled = false,
  loading = false,
  clearable = false,
  name,
  required = false,
  "aria-invalid": ariaInvalid,
  error,
  filter,
  shouldFilter = true,
  loop = false,
  vimBindings = true,
  modal = false,
  displayValue,
  temperament,
  className,
  children,
  onKeyDown,
  ...props
}: ComboboxProps) {
  const motionKit = useMotionKit(temperament)
  const [value, setValue] = useControllable<string | null>(valueProp, defaultValue, onValueChange)
  const [query, setQueryValue] = useControllable(inputValue, defaultInputValue, onInputValueChange)
  const [open, setOpenValue] = useControllable(openProp, defaultOpen && !disabled, onOpenChange)
  const [highlighted, setHighlighted] = useState(value ?? "")
  const [anchorWidth, setAnchorWidth] = useState(0)
  /*
   * The query the list is filtered by. It follows the field while the list is open and holds
   * still while the list rolls away, so a pick (which clears the field) never refills it.
   */
  const [listQuery, setListQuery] = useState(query)
  if (open && listQuery !== query) setListQuery(query)
  const [room, setRoom] = useState(0)
  const [entries, setEntries] = useState<ReadonlyMap<string, Entry>>(() => new Map())
  const [labels, setLabels] = useState<Readonly<Record<string, string>>>({})
  const [listId, setListId] = useState<string | null>(null)
  const [triggerLabel, setTriggerLabel] = useState<string | undefined>(undefined)
  const [announcement, setAnnouncement] = useState("")

  const inputRef = useRef<HTMLInputElement>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const escapeRef = useRef<Event | null>(null)
  // The panel grows from the field: its width, and the room under it (the panel never flips,
  // the list scrolls within that room). Measured as the list opens, however it was opened.
  const measureAnchor = () => {
    const anchor = anchorRef.current?.getBoundingClientRect()
    if (!anchor) return
    setAnchorWidth(anchor.width)
    setRoom(window.innerHeight - anchor.bottom - PANEL_OFFSET - EDGE_GAP)
  }
  const openRef = useRef(open)
  useLayoutEffect(() => {
    openRef.current = open
    if (open) measureAnchor()
  }, [open])
  const autoId = useId()
  const inputId = `${autoId}-input`
  const errorId = error ? `${autoId}-error` : undefined
  const invalid = Boolean(ariaInvalid) || Boolean(error)
  const toolbar = presets[preset].trigger === "button"

  /*
   * A filter slides its survivors only when every one of them was in view: they reflow in
   * place, nothing streams in from far below. Otherwise the rows take their new places at
   * once (a long list narrowing to a few results reads better as a cut than as a stream).
   */
  const [slide, setSlide] = useState(true)
  const setQuery = useCallback(
    (next: string) => {
      if (next === query) return
      const visible = rowsInView(listId)
      const search = next.trim()
      let allVisible = true
      for (const [key, entry] of entries) {
        const matches =
          !shouldFilter ||
          search === "" ||
          (filter ?? defaultFilter)(entry.label, search, [...entry.keywords]) > 0
        if (matches && !visible.has(key)) {
          allVisible = false
          break
        }
      }
      setSlide(allVisible)
      setQueryValue(next)
    },
    [query, setQueryValue, listId, entries, shouldFilter, filter],
  )

  const setOpen = useCallback(
    (next: boolean, reason: CloseReason = "dismiss") => {
      if (next === open || (next && disabled)) return
      if (next) {
        // The list opens on the chosen row.
        setHighlighted(value ?? "")
      } else if (reason !== "escape" && query !== "") {
        // Tab, outside click and select revert the field to the chosen value; Escape keeps
        // the query, a second Escape clears it.
        setQueryValue("")
      }
      setOpenValue(next)
      if (!next && toolbar && reason !== "dismiss") {
        triggerRef.current?.focus({ preventScroll: true })
      }
    },
    [open, disabled, value, query, setQueryValue, setOpenValue, toolbar],
  )

  const select = useCallback(
    (next: string, label: string) => {
      setLabels((previous) =>
        previous[next] === label ? previous : { ...previous, [next]: label },
      )
      if (next !== value) setValue(next)
      if (query !== "") setQueryValue("")
      setOpen(false, "select")
    },
    [value, setValue, query, setQueryValue, setOpen],
  )

  const clear = useCallback(() => {
    if (value !== null) setValue(null)
    setQueryValue("")
    setHighlighted("")
    inputRef.current?.focus({ preventScroll: true })
  }, [value, setValue, setQueryValue])

  const register = useCallback((key: string, entry: Entry) => {
    setEntries((previous) => {
      const current = previous.get(key)
      if (
        current?.label === entry.label &&
        current.keywords.join("\u0000") === entry.keywords.join("\u0000")
      ) {
        return previous
      }
      const next = new Map(previous)
      next.set(key, entry)
      return next
    })
    setLabels((previous) =>
      previous[key] === entry.label ? previous : { ...previous, [key]: entry.label },
    )
    return () => {
      setEntries((previous) => {
        if (!previous.has(key)) return previous
        const next = new Map(previous)
        next.delete(key)
        return next
      })
    }
  }, [])

  const score = useCallback(
    (label: string, keywords: readonly string[]) => {
      const search = listQuery.trim()
      if (!shouldFilter || search === "") return 1
      return (filter ?? defaultFilter)(label, search, [...keywords])
    },
    [listQuery, shouldFilter, filter],
  )

  // Matches ranked by score (best first, ties in source order), as cmdk ranks them.
  const ranking = useMemo(() => {
    const scored: { key: string; score: number }[] = []
    for (const [key, entry] of entries) {
      const points = score(entry.label, entry.keywords)
      if (points > 0) scored.push({ key, score: points })
    }
    scored.sort((a, b) => b.score - a.score)
    return new Map(scored.map((item, index) => [item.key, index]))
  }, [entries, score])
  const count = ranking.size
  const ranked = shouldFilter && listQuery.trim() !== ""

  const selectedLabel = value === null ? null : (labels[value] ?? displayValue?.(value) ?? value)

  // One polite message once the person pauses: the count, "No results" or "Loading".
  useEffect(() => {
    const message = !open
      ? ""
      : loading
        ? "Loading"
        : count === 0
          ? "No results"
          : `${String(count)} ${count === 1 ? "result" : "results"}`
    const timer = setTimeout(
      () => {
        setAnnouncement(message)
      },
      motionKit.seconds(ANNOUNCE_DELAY) * 1000,
    )
    return () => {
      clearTimeout(timer)
    }
  }, [open, loading, count, query, motionKit])

  const context = useMemo<ComboboxContextValue>(
    () => ({
      motion: motionKit,
      preset,
      size,
      disabled,
      loading,
      clearable,
      invalid,
      placeholder,
      open,
      setOpen,
      value,
      selectedLabel,
      query,
      listQuery,
      setQuery,
      select,
      clear,
      anchorWidth,
      room,
      score,
      register,
      count,
      rank: ranked ? ranking : null,
      slide,
      inputId,
      errorId,
      listId,
      setListId,
      inputRef,
      anchorRef,
      triggerRef,
      escapeRef,
      openRef,
      triggerLabel,
      setTriggerLabel,
    }),
    [
      motionKit,
      preset,
      size,
      disabled,
      loading,
      clearable,
      invalid,
      placeholder,
      open,
      setOpen,
      value,
      selectedLabel,
      query,
      listQuery,
      setQuery,
      select,
      clear,
      anchorWidth,
      room,
      score,
      register,
      count,
      ranked,
      ranking,
      slide,
      inputId,
      errorId,
      listId,
      triggerLabel,
    ],
  )

  const highlight = useMemo(() => ({ highlighted, setHighlighted }), [highlighted])

  // The highlight moves in the order rows are drawn (ranked), not in source order.
  const moveTo = (pick: (rows: HTMLElement[], index: number) => HTMLElement | undefined) => {
    const list = document.getElementById(listId ?? "")
    if (!list) return
    const rows = visualRows(list)
    const index = rows.findIndex((row) => row.dataset.itemValue === highlighted)
    const next = pick(rows, index)?.dataset.itemValue
    if (next) setHighlighted(next)
  }
  const moveBy = (step: number, wrap = false) => {
    moveTo((rows, index) => {
      const target = index + step
      if (wrap && target < 0) return rows[rows.length - 1]
      if (wrap && target >= rows.length) return rows[0]
      return rows[Math.max(0, Math.min(rows.length - 1, target))]
    })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event)
    // A second Escape clears the query. The panel still morphing away may already have
    // marked the key as handled, so this runs before the `defaultPrevented` check.
    if (!open && event.key === "Escape" && event.nativeEvent !== escapeRef.current && query) {
      setQueryValue("")
      return
    }
    if (event.defaultPrevented || disabled) return
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        // Opens on the chosen row; Alt + ArrowDown opens without moving the highlight.
        event.preventDefault()
        setOpen(true)
      }
      return
    }
    const vim = vimBindings && event.ctrlKey
    const key = event.key
    if (key === "PageDown" || key === "PageUp") {
      event.preventDefault()
      moveBy(key === "PageDown" ? PAGE_ROWS : -PAGE_ROWS)
    } else if (event.altKey) {
      // Alt + arrows jump between groups: cmdk's own handling.
      return
    } else if (key === "ArrowDown" || (vim && (key === "n" || key === "j"))) {
      event.preventDefault()
      if (event.metaKey) moveTo((rows) => rows[rows.length - 1])
      else moveBy(1, loop)
    } else if (key === "ArrowUp" || (vim && (key === "p" || key === "k"))) {
      event.preventDefault()
      if (event.metaKey) moveTo((rows) => rows[0])
      else moveBy(-1, loop)
    } else if (key === "Home" || key === "End") {
      event.preventDefault()
      moveTo((rows) => (key === "Home" ? rows[0] : rows[rows.length - 1]))
    }
  }

  return (
    <>
      <ComboboxContext value={context}>
        <HighlightContext value={highlight}>
          <PopoverPrimitive.Root
            open={open}
            onOpenChange={(next) => {
              setOpen(next)
            }}
            modal={modal}
          >
            <Command
              data-slot="combobox"
              data-preset={preset}
              data-state={open ? "open" : "closed"}
              data-disabled={disabled ? "" : undefined}
              shouldFilter={false}
              value={highlighted}
              onValueChange={setHighlighted}
              loop={loop}
              vimBindings={vimBindings}
              className={cn("relative flex min-w-0 flex-col outline-none", className)}
              onKeyDown={handleKeyDown}
              {...props}
            >
              {children}
              {name ? (
                <input
                  aria-hidden
                  tabIndex={-1}
                  name={name}
                  required={required}
                  disabled={disabled}
                  value={value ?? ""}
                  onChange={() => undefined}
                  className="pointer-events-none absolute bottom-0 left-0 size-px opacity-0"
                />
              ) : null}
              <ErrorMessage id={errorId} motion={motionKit}>
                {error}
              </ErrorMessage>
              <span
                aria-live="polite"
                aria-atomic
                data-slot="combobox-announcer"
                className="sr-only"
              >
                {announcement}
              </span>
            </Command>
          </PopoverPrimitive.Root>
        </HighlightContext>
      </ComboboxContext>
    </>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Field look (shared by the input field and the toolbar trigger)
 * -----------------------------------------------------------------------------------------------*/

/*
 * Depth in three layers, drawn as one box-shadow so the morph scale-corrects it: the 1 px
 * rim, one soft shadow tinted from the foreground, an inner top highlight (light only). The
 * focus halo is a fourth, wider ring outside the rim, so the panel never covers it.
 */
const FIELD_VARS = cn(
  "text-foreground [--combobox-halo:transparent] [--combobox-rim:var(--input)]",
  // Hover tints the rim toward the ring, visible whatever the theme's `--input`; nothing else.
  "not-data-[disabled]:[&:hover]:[--combobox-rim:color-mix(in_srgb,var(--input),var(--ring)_45%)]",
  "has-[:focus-visible]:[--combobox-halo:color-mix(in_oklch,var(--ring)_50%,transparent)] has-[:focus-visible]:[--combobox-rim:var(--ring)]",
  // Error: a 1 px destructive rim; the ring around it only while focused.
  "data-[invalid]:[--combobox-rim:var(--destructive)] data-[invalid]:has-[:focus-visible]:[--combobox-halo:color-mix(in_oklch,var(--destructive)_20%,transparent)] data-[invalid]:[&:hover]:[--combobox-rim:var(--destructive)]",
  // Disabled: a filled muted tile with no rim, muted text, no hover.
  "data-[disabled]:cursor-not-allowed data-[disabled]:text-muted-foreground data-[disabled]:[--combobox-rim:transparent]",
)

/*
 * The field's tile, the suite's field recipe (as text-field): 10 px radius, the rim and depth
 * as one shadow (1 px rim, one soft shadow, the inner top highlight), laid behind the content.
 */
const FIELD_TILE = cn(
  "pointer-events-none absolute inset-0 rounded-[10px] bg-background transition-[box-shadow,background-color] ease-out group-data-[disabled]/field:bg-muted",
  "shadow-[0_0_0_1px_var(--combobox-rim),0_1px_2px_0_rgb(0_0_0/0.05),inset_0_1px_0_0_rgb(255_255_255/0.6)]",
  "dark:shadow-[0_0_0_1px_var(--combobox-rim),0_1px_2px_0_rgb(0_0_0/0.3),inset_0_1px_0_0_rgb(255_255_255/0.06)]",
  "group-data-[disabled]/field:shadow-none",
)

/* The focus halo: a wider ring outside the tile's rim, drawn by the field itself. */
const FIELD_HALO =
  "rounded-[10px] shadow-[0_0_0_4px_var(--combobox-halo)] transition-[box-shadow] ease-out"

/* -------------------------------------------------------------------------------------------------
 * ComboboxInput (field and rich presets)
 * -----------------------------------------------------------------------------------------------*/

export interface ComboboxInputProps extends Omit<
  ComponentProps<"input">,
  "value" | "defaultValue" | "size" | "children" | "type"
> {
  /** Extra classes for the field (the tile and the content laid on it). */
  surfaceClassName?: string
}

/**
 * The field: an input inside a tile that sinks on press and stretches down into the list.
 * Takes the input's props (`aria-label`, `id`, handlers); `ref` reaches the input.
 */
export function ComboboxInput({
  className,
  surfaceClassName,
  id,
  ref,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
  onClick,
  onChange,
  placeholder: placeholderProp,
  ...props
}: ComboboxInputProps) {
  const ctx = useCombobox("ComboboxInput")
  const m = ctx.motion
  const { inputRef, anchorRef } = ctx
  const inputRefs = useMemo(() => composeRefs(inputRef, ref), [inputRef, ref])
  const geometry = SIZES[ctx.size]
  const { pressed, handlers } = usePress<HTMLInputElement>({
    disabled: ctx.disabled,
    // Typing must never sink the field: only the pointer charges it.
    keys: [],
    onPointerDown,
    onPointerUp,
    onPointerLeave,
    onPointerCancel,
    onKeyDown,
    onKeyUp,
    onBlur,
  })

  const showValue = !ctx.open && ctx.query === "" && ctx.selectedLabel !== null
  const placeholder =
    ctx.open && ctx.selectedLabel ? ctx.selectedLabel : (placeholderProp ?? ctx.placeholder)
  const showClear = ctx.clearable && ctx.value !== null && !ctx.disabled

  return (
    <PopoverPrimitive.Anchor {...slotted}>
      <motion.div
        ref={anchorRef}
        data-slot="combobox-field"
        initial={false}
        // The charge: the field sinks under the finger on the small spring.
        animate={{ ...sink(m, pressed), transition: m.springSmall }}
        data-invalid={ctx.invalid ? "" : undefined}
        data-disabled={ctx.disabled ? "" : undefined}
        className={cn(
          "group/field relative flex w-full items-center",
          FIELD_VARS,
          FIELD_HALO,
          geometry.text,
          surfaceClassName,
        )}
        style={{
          height: geometry.field,
          transitionDuration: `${String(m.seconds(durations.micro))}s`,
        }}
        onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
          // A press on the padding or the chevron focuses the input instead of blurring it.
          if (event.target !== inputRef.current && !ctx.disabled) {
            event.preventDefault()
            inputRef.current?.focus({ preventScroll: true })
          }
        }}
      >
        <span
          aria-hidden
          data-slot="combobox-tile"
          className={FIELD_TILE}
          style={{ transitionDuration: `${String(m.seconds(durations.micro))}s` }}
        />
        <span className="relative flex h-full min-w-0 flex-1 items-center">
          <span className="relative flex h-full min-w-0 flex-1 items-center">
            <FieldInput
              {...props}
              {...handlers}
              ref={inputRefs}
              id={id ?? ctx.inputId}
              placeholder={showValue ? "" : placeholder}
              hideText={showValue}
              className={cn("h-full", className)}
              style={{ paddingLeft: geometry.padX }}
              onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                handlers.onKeyDown(event)
                // Closed, these keys belong to the text field (caret, form submit), not the list.
                if (!ctx.open && ["Home", "End", "Enter"].includes(event.key))
                  event.stopPropagation()
              }}
              onClick={(event) => {
                onClick?.(event)
                if (!event.defaultPrevented) ctx.setOpen(true)
              }}
              onChange={(event) => {
                onChange?.(event)
                let next = event.target.value
                // Typing over a shown value starts a new query instead of appending to it.
                const shown = ctx.selectedLabel
                if (showValue && shown && next.startsWith(shown) && next.length > shown.length) {
                  next = next.slice(shown.length)
                }
                ctx.setQuery(next)
                ctx.setOpen(true)
              }}
            />
            <span
              aria-hidden
              data-slot="combobox-value"
              className="pointer-events-none absolute inset-y-0 right-0 flex min-w-0 items-center overflow-hidden group-data-[disabled]/field:text-muted-foreground"
              style={{ left: geometry.padX }}
            >
              <ValueRoll motion={m} text={showValue ? ctx.selectedLabel : null} />
            </span>
          </span>
          {showClear ? <ClearButton /> : null}
          <Indicator pressed={pressed} />
        </span>
      </motion.div>
    </PopoverPrimitive.Anchor>
  )
}

interface FieldInputProps extends ComponentProps<"input"> {
  /** The chosen value is drawn by the travelling copy on top: the input's own text is transparent. */
  hideText?: boolean
}

/*
 * The input on its own component: `aria-activedescendant` follows every highlight change,
 * and only this element re-renders for it (the field surface around it is a morph node).
 */
function FieldInput({ hideText = false, className, ...props }: FieldInputProps) {
  const ctx = useCombobox("ComboboxInput")
  const activeId = useCommandState((state) => state.selectedItemId)
  return (
    <input
      type="text"
      role="combobox"
      // Expanded once the list is in the DOM (the portal mounts after hydration), so an
      // expanded combobox always names the listbox it controls.
      aria-expanded={ctx.open && ctx.listId !== null}
      aria-controls={ctx.open && ctx.listId ? ctx.listId : undefined}
      aria-activedescendant={ctx.open && ctx.listId ? activeId : undefined}
      aria-autocomplete="list"
      aria-haspopup="listbox"
      aria-invalid={ctx.invalid || undefined}
      aria-describedby={ctx.errorId}
      aria-disabled={ctx.disabled || undefined}
      disabled={ctx.disabled}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      // No intrinsic width: the field fits any column (an input's default is ~20 characters).
      size={1}
      data-slot="combobox-input"
      value={ctx.open || ctx.query !== "" ? ctx.query : (ctx.selectedLabel ?? "")}
      className={cn(
        "w-full min-w-0 bg-transparent pr-1 caret-foreground outline-none placeholder:text-muted-foreground",
        "disabled:cursor-not-allowed disabled:text-muted-foreground",
        hideText && "text-transparent",
        className,
      )}
      {...props}
    />
  )
}

/** Chevron (or spinner while loading). It rolls a quarter turn on press, a half turn open. */
function Indicator({ pressed }: { pressed: boolean }) {
  const ctx = useCombobox("ComboboxInput")
  const m = ctx.motion
  const geometry = SIZES[ctx.size]
  const ref = useRef<HTMLSpanElement>(null)
  const { shouldAnimate } = useShouldAnimate(ref)
  const rotate = ctx.open ? CHEVRON_OPEN : pressed && !ctx.disabled ? CHEVRON_CHARGE : 0

  return (
    <span
      ref={ref}
      aria-hidden
      data-slot="combobox-indicator"
      className={cn(
        "grid shrink-0 cursor-pointer place-items-center self-stretch text-muted-foreground transition-colors",
        "group-hover/field:text-foreground",
        "group-data-[disabled]/field:cursor-not-allowed group-data-[disabled]/field:text-muted-foreground",
      )}
      style={{
        width: geometry.field - INDICATOR_TRIM,
        transitionDuration: `${String(m.seconds(durations.micro))}s`,
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || ctx.disabled) return
        ctx.setOpen(!ctx.open)
      }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {ctx.loading ? (
          <motion.span
            key="spinner"
            data-slot="combobox-spinner"
            className="grid place-items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={m.fade}
          >
            <Spinner duration={m.seconds(SPIN_SECONDS)} running={shouldAnimate} />
          </motion.span>
        ) : m.reduced ? (
          // Reduced motion: no roll, the chevron swaps direction by crossfade.
          <motion.span
            key={ctx.open ? "up" : "down"}
            className="grid place-items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={m.fade}
          >
            <ChevronIcon className={cn(geometry.icon, ctx.open && "rotate-180")} />
          </motion.span>
        ) : (
          <motion.span
            key="chevron"
            className="grid place-items-center"
            initial={false}
            animate={{ rotate, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={m.springSmall}
          >
            <ChevronIcon className={geometry.icon} />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}

function ClearButton() {
  const ctx = useCombobox("ComboboxInput")
  return (
    <button
      type="button"
      aria-label="Clear selection"
      data-slot="combobox-clear"
      className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      style={{ transitionDuration: `${String(ctx.motion.seconds(durations.micro))}s` }}
      onPointerDown={(event) => {
        // Keep focus in the input: the clear is a click, not a focus move.
        event.preventDefault()
        event.stopPropagation()
      }}
      onClick={() => {
        ctx.clear()
      }}
    >
      <ClearIcon className="size-3.5" />
    </button>
  )
}

/**
 * The field's value. A new value (a pick) rolls up into place from the list's side; while
 * the list is open the field shows its query instead and the value steps out at once.
 */
function ValueRoll({ motion: m, text }: { motion: MotionTokens; text: string | null }) {
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {text === null ? null : (
        <motion.span
          key={text}
          className="block min-w-0 truncate"
          initial={
            m.reduced
              ? { opacity: VALUE_ROLL_FROM_OPACITY }
              : { opacity: VALUE_ROLL_FROM_OPACITY, y: VALUE_ROLL_PX }
          }
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: instant }}
          transition={m.springSmall}
        >
          {text}
        </motion.span>
      )}
    </AnimatePresence>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ComboboxTrigger (toolbar preset)
 * -----------------------------------------------------------------------------------------------*/

export interface ComboboxTriggerProps extends Omit<ComponentProps<"button">, "children"> {
  /** What is being filtered, shown before the value: "Owner". Also names the panel's search. */
  label: string
  /** Shown when nothing is selected. */
  emptyText?: string
  /** Extra classes for the trigger (the tile and the content laid on it). */
  surfaceClassName?: string
}

/**
 * Compact trigger for filter bars (`toolbar` preset): "Owner: Any". The panel grows out of it
 * with the search input at the top; on select the chosen text rides up into the trigger.
 */
export function ComboboxTrigger({
  label,
  emptyText = "Any",
  className,
  surfaceClassName,
  ref,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
  ...props
}: ComboboxTriggerProps) {
  const ctx = useCombobox("ComboboxTrigger")
  const m = ctx.motion
  const geometry = SIZES[ctx.size]
  const { setTriggerLabel, triggerRef, anchorRef } = ctx
  const triggerRefs = useMemo(() => composeRefs(triggerRef, ref), [triggerRef, ref])
  const { pressed, handlers } = usePress<HTMLButtonElement>({
    disabled: ctx.disabled,
    onPointerDown,
    onPointerUp,
    onPointerLeave,
    onPointerCancel,
    onKeyDown,
    onKeyUp,
    onBlur,
  })

  useLayoutEffect(() => {
    setTriggerLabel(label)
    return () => {
      setTriggerLabel(undefined)
    }
  }, [label, setTriggerLabel])

  const text = ctx.selectedLabel ?? emptyText

  return (
    <PopoverPrimitive.Anchor {...slotted}>
      <motion.div
        ref={anchorRef}
        data-slot="combobox-field"
        initial={false}
        // The charge: the field sinks under the finger on the small spring.
        animate={{ ...sink(m, pressed), transition: m.springSmall }}
        data-invalid={ctx.invalid ? "" : undefined}
        data-disabled={ctx.disabled ? "" : undefined}
        className={cn(
          "group/field relative inline-flex max-w-full",
          FIELD_VARS,
          FIELD_HALO,
          geometry.text,
          surfaceClassName,
        )}
        style={{
          height: geometry.field,
          transitionDuration: `${String(m.seconds(durations.micro))}s`,
        }}
      >
        <span
          aria-hidden
          data-slot="combobox-tile"
          className={FIELD_TILE}
          style={{ transitionDuration: `${String(m.seconds(durations.micro))}s` }}
        />
        <PopoverPrimitive.Trigger {...slotted}>
          <button
            type="button"
            ref={triggerRefs}
            data-slot="combobox-trigger"
            disabled={ctx.disabled}
            aria-haspopup="dialog"
            aria-describedby={ctx.errorId}
            className={cn(
              "relative flex h-full max-w-full min-w-0 cursor-pointer items-center gap-1 rounded-[10px] font-medium outline-none disabled:cursor-not-allowed",
              className,
            )}
            style={{
              paddingLeft: geometry.padX,
              paddingRight: geometry.padX - TRIGGER_CHEVRON_PAD,
            }}
            {...props}
            {...handlers}
          >
            <span className="shrink-0 text-muted-foreground">{label}:</span>
            {/* The sizer holds the trigger's width while the new value rolls in. */}
            <span className="grid min-w-0 overflow-hidden [&>*]:[grid-area:1/1]">
              <span aria-hidden className="invisible truncate">
                {text}
              </span>
              <ValueRoll motion={m} text={text} />
            </span>
            <TriggerChevron pressed={pressed} />
          </button>
        </PopoverPrimitive.Trigger>
      </motion.div>
    </PopoverPrimitive.Anchor>
  )
}

function TriggerChevron({ pressed }: { pressed: boolean }) {
  const ctx = useCombobox("ComboboxTrigger")
  const m = ctx.motion
  const rotate = ctx.open ? CHEVRON_OPEN : pressed && !ctx.disabled ? CHEVRON_CHARGE : 0
  return (
    <motion.span
      aria-hidden
      className="grid size-5 shrink-0 place-items-center text-muted-foreground"
      initial={false}
      animate={{ rotate: m.reduced ? 0 : rotate }}
      transition={m.springSmall}
    >
      <ChevronIcon className={cn(SIZES[ctx.size].icon, m.reduced && ctx.open && "rotate-180")} />
    </motion.span>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ComboboxContent (the panel)
 * -----------------------------------------------------------------------------------------------*/

export interface ComboboxContentProps extends Omit<
  ComponentProps<typeof PopoverPrimitive.Content>,
  "forceMount" | "asChild"
> {
  /** Where the panel renders. Defaults to `MotionKitProvider`'s `portalContainer`, else `document.body`. */
  container?: HTMLElement | null
}

/**
 * The panel: the field's surface stretched down. Placement (`side`, `align`, `sideOffset`,
 * `collisionPadding`) is Radix Popover's; the morph follows when Radix flips the side.
 */
export function ComboboxContent({
  className,
  style,
  children,
  container,
  side = "bottom",
  align,
  sideOffset = PANEL_OFFSET,
  collisionPadding,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onEscapeKeyDown,
  onInteractOutside,
  ...props
}: ComboboxContentProps) {
  const ctx = useCombobox("ComboboxContent")
  const { escapeRef, anchorRef, openRef } = ctx
  const { portalContainer } = useMotionKitSettings()
  const toolbar = presets[ctx.preset].trigger === "button"

  return (
    <AnimatePresence>
      {ctx.open ? (
        <PopoverPrimitive.Portal key="panel" forceMount container={container ?? portalContainer}>
          <PopoverPrimitive.Content
            forceMount
            data-slot="combobox-content"
            role={toolbar ? "dialog" : "presentation"}
            aria-label={toolbar ? ctx.triggerLabel : undefined}
            side={side}
            // The toolbar's panel hangs from the trigger's right edge: it grows out of the
            // trigger leftward and contracts back inside it, never across its neighbours.
            align={align ?? (toolbar ? "end" : "start")}
            sideOffset={sideOffset}
            collisionPadding={collisionPadding ?? growRoom(side)}
            className="outline-none"
            style={{
              zIndex: PANEL_LAYER,
              // The panel's widest box, so Radix places it once and it grows inside it.
              width: toolbar
                ? Math.max(TOOLBAR_MIN_WIDTH, ctx.anchorWidth)
                : "var(--radix-popover-trigger-width)",
              maxWidth: `calc(100vw - ${String(EDGE_GAP * 2)}px)`,
            }}
            onOpenAutoFocus={(event) => {
              onOpenAutoFocus?.(event)
              // Focus stays in the field; the toolbar's search input focuses itself.
              event.preventDefault()
            }}
            onCloseAutoFocus={(event) => {
              onCloseAutoFocus?.(event)
              event.preventDefault()
            }}
            onEscapeKeyDown={(event) => {
              onEscapeKeyDown?.(event)
              // A panel still rolling away no longer owns Escape: the field clears its query.
              if (!openRef.current) return
              escapeRef.current = event
              if (!event.defaultPrevented) {
                event.preventDefault()
                ctx.setOpen(false, "escape")
              }
            }}
            onInteractOutside={(event) => {
              onInteractOutside?.(event)
              // Presses on the field itself keep the list open.
              const target = event.target
              if (target instanceof Node && anchorRef.current?.contains(target)) {
                event.preventDefault()
              }
            }}
            {...props}
          >
            <Panel className={className} style={style}>
              {children}
            </Panel>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  )
}

/*
 * The panel's look: `popover` surface, the field's three layers with a larger shadow tinted
 * from the foreground, and the same inner highlight (light only).
 */
const PANEL_LOOK = cn(
  "flex flex-col overflow-hidden bg-popover text-popover-foreground outline-none",
  "[--combobox-panel-far:color-mix(in_oklch,var(--foreground)_24%,transparent)] [--combobox-panel-highlight:rgb(255_255_255/0.6)] [--combobox-panel-near:color-mix(in_oklch,var(--foreground)_10%,transparent)]",
  "dark:[--combobox-panel-far:rgb(0_0_0/0.7)] dark:[--combobox-panel-highlight:color-mix(in_oklch,var(--foreground)_6%,transparent)] dark:[--combobox-panel-near:rgb(0_0_0/0.5)]",
)

const PANEL_SHADOW =
  "0 0 0 1px var(--border), 0 2px 6px -2px var(--combobox-panel-near), 0 16px 36px -12px var(--combobox-panel-far), inset 0 1px 0 0 var(--combobox-panel-highlight)"

/*
 * The panel unrolls from the field: one surface whose top edge stays under the field while
 * its height grows on the morph spring (no bounce), so the rows are revealed in place, never
 * stretched. It starts one full line tall (the first row, or the toolbar's search input), so
 * its first frame is already an opaque panel with a whole line in it, never an empty or
 * see-through sliver. Closing rolls it back up, fully opaque, into the field: once it is under
 * one line its rows hide (no half-cut line of text), and when it reaches the field the
 * surface goes in one frame, so it never fades over the content below. The toolbar's
 * panel also widens from the trigger's width, hanging from its right edge, and narrows back
 * into it.
 */
function Panel({
  className,
  style,
  children,
}: {
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  const ctx = useCombobox("ComboboxContent")
  const m = ctx.motion
  const present = useIsPresent()
  const toolbar = presets[ctx.preset].trigger === "button"
  const geometry = SIZES[ctx.size]
  const grow = morphTransition(m)
  // One whole line: the search input, or the first row inside the list's padding.
  const line = toolbar
    ? geometry.field
    : (presets[ctx.preset].rich ? geometry.rich : geometry.row) + PANEL_PAD * 2
  const fold = toolbar ? { height: line, width: ctx.anchorWidth } : { height: line }
  const unfold = toolbar
    ? { height: "auto", width: Math.max(TOOLBAR_MIN_WIDTH, ctx.anchorWidth) }
    : { height: "auto" }
  // Closing drives these from the panel's height, never from a timed fade.
  const surface = useMotionValue(1)
  const content = useMotionValue(1)

  return (
    <motion.div
      data-slot="combobox-panel"
      className={cn(PANEL_LOOK, toolbar && "ml-auto", !present && "pointer-events-none", className)}
      style={{
        width: toolbar ? undefined : "100%",
        borderRadius: PANEL_RADIUS,
        boxShadow: PANEL_SHADOW,
        ...(m.reduced ? null : { opacity: surface }),
        ...style,
      }}
      initial={m.reduced ? { opacity: 0 } : fold}
      animate={m.reduced ? { opacity: 1 } : unfold}
      exit={m.reduced ? { opacity: 0 } : { ...fold, height: 0 }}
      transition={m.reduced ? m.fade : grow}
      onUpdate={(latest) => {
        if (m.reduced) return
        const height = latest.height
        // Opening (or reopened mid-close), everything shows: the panel starts one line tall.
        if (present || typeof height !== "number") {
          content.set(1)
          surface.set(1)
          return
        }
        content.set(height >= line ? 1 : 0)
        surface.set(height >= PANEL_GONE_BELOW ? 1 : 0)
      }}
    >
      <motion.div className="flex min-h-0 flex-col" style={{ opacity: content }}>
        {toolbar ? <PanelSearch /> : null}
        {children}
      </motion.div>
    </motion.div>
  )
}

/** The toolbar panel's search input: it takes focus when the panel opens. */
function PanelSearch() {
  const ctx = useCombobox("ComboboxContent")
  const geometry = SIZES[ctx.size]
  const activeId = useCommandState((state) => state.selectedItemId)
  const ref = useRef<HTMLInputElement>(null)
  const { inputRef } = ctx

  useLayoutEffect(() => {
    const input = ref.current
    inputRef.current = input
    input?.focus({ preventScroll: true })
    return () => {
      if (inputRef.current === input) inputRef.current = null
    }
  }, [inputRef])

  return (
    <div
      data-slot="combobox-search"
      className="flex shrink-0 items-center gap-2 text-muted-foreground shadow-[0_1px_0_0_var(--border)]"
      style={{ height: geometry.field, paddingLeft: geometry.padX, paddingRight: geometry.padX }}
    >
      <SearchIcon className={cn("shrink-0", geometry.icon)} />
      <input
        ref={ref}
        type="text"
        role="combobox"
        aria-label={ctx.triggerLabel ? `Search ${ctx.triggerLabel.toLowerCase()}` : "Search"}
        aria-expanded
        aria-controls={ctx.listId ?? undefined}
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        data-slot="combobox-input"
        value={ctx.query}
        placeholder={ctx.placeholder}
        className={cn(
          "h-full w-full min-w-0 bg-transparent text-foreground caret-foreground outline-none placeholder:text-muted-foreground",
          geometry.text,
        )}
        onChange={(event) => {
          ctx.setQuery(event.target.value)
        }}
      />
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ComboboxList
 * -----------------------------------------------------------------------------------------------*/

export interface ComboboxListProps extends Omit<ComponentProps<typeof Command.List>, "label"> {
  /** Accessible name of the listbox. */
  label?: string
}

/** The scrolling listbox inside the panel. Holds the highlight pill and the rows. */
export function ComboboxList({
  label = "Options",
  className,
  style,
  children,
  ...props
}: ComboboxListProps) {
  const ctx = useCombobox("ComboboxList")
  const m = ctx.motion
  const geometry = SIZES[ctx.size]
  const rich = presets[ctx.preset].rich
  const rowHeight = rich ? geometry.rich : geometry.row
  const listRef = useRef<HTMLDivElement>(null)
  const { setListId } = ctx

  // Rows mounting with the list (and when results replace the loading rows) cascade in.
  const [cascading, setCascading] = useState(true)
  const [wasLoading, setWasLoading] = useState(ctx.loading)
  if (wasLoading !== ctx.loading) {
    setWasLoading(ctx.loading)
    if (!ctx.loading) setCascading(true)
  }
  useEffect(() => {
    if (!cascading) return
    const frame = requestAnimationFrame(() => {
      setCascading(false)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [cascading])

  useLayoutEffect(() => {
    setListId(listRef.current?.id ?? null)
    return () => {
      setListId(null)
    }
  }, [setListId])

  const listContext = useMemo(() => ({ cascading }), [cascading])
  const maxHeight = rowHeight * (rich ? VISIBLE_RICH_ROWS : VISIBLE_ROWS) + PANEL_PAD * 2
  const searchHeight = presets[ctx.preset].trigger === "button" ? geometry.field : 0

  return (
    <ListContext value={listContext}>
      <motion.div
        layout="position"
        layoutScroll
        data-slot="combobox-scroll"
        // The arrow keys move through the rows from the input; a scroll region must still be
        // reachable on its own (a clipped panel on a short screen), so it takes a tab stop.
        tabIndex={0}
        className="relative shrink-0 overflow-y-auto overscroll-contain outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        style={{
          // Its own size, clamped to the room below the field; the unrolling panel clips it.
          maxHeight:
            ctx.room > 0
              ? Math.max(rowHeight, Math.min(maxHeight, ctx.room - searchHeight))
              : maxHeight,
          padding: PANEL_PAD,
        }}
        transition={reflow(m, { calm: true })}
      >
        <Command.List
          ref={listRef}
          label={label}
          aria-busy={ctx.loading || undefined}
          data-slot="combobox-list"
          className={cn(
            "relative isolate",
            // Rows are flex items so the ranking can order them without moving DOM nodes.
            "[&_[cmdk-group-items]]:flex [&_[cmdk-group-items]]:flex-col [&_[cmdk-list-sizer]]:flex [&_[cmdk-list-sizer]]:flex-col",
            className,
          )}
          style={{ minHeight: rowHeight, ...style }}
          // Rows are not focusable: a press on one must not take focus from the input.
          onMouseDown={(event) => {
            event.preventDefault()
          }}
          {...props}
        >
          <HighlightPill />
          {ctx.loading ? <LoadingRows height={rowHeight} /> : children}
        </Command.List>
      </motion.div>
    </ListContext>
  )
}

/*
 * cmdk scrolls its highlighted row with `scrollIntoView`, which also runs while the panel is
 * still a small, scaled morph frame (and then scrolls to the wrong place). The highlight pill
 * owns the list's scroll instead (`scrollNearest`), so rows opt out of cmdk's.
 */
function ownScroll(node: HTMLElement | null) {
  if (node) node.scrollIntoView = () => undefined
}

/** Scrolls `container` the least amount that shows `start..end` (content coordinates). */
function scrollNearest(container: HTMLElement, start: number, end: number) {
  const top = container.scrollTop
  const view = container.clientHeight
  if (start < top) container.scrollTop = Math.max(0, start - PANEL_PAD)
  else if (end > top + view) container.scrollTop = end - view + PANEL_PAD
}

/*
 * The highlight: one `accent` pill behind the rows, its edges on springs (`usePill`), so it
 * stretches over the rows it passes on a long jump (PageDown, type-ahead) and contracts on
 * arrival. It follows hover, arrow keys and the finger.
 */
function HighlightPill() {
  const ctx = useCombobox("ComboboxList")
  const rowHeight = presets[ctx.preset].rich ? SIZES[ctx.size].rich : SIZES[ctx.size].row
  const list = useContext(ListContext)
  const { highlighted, setHighlighted } = useContext(HighlightContext)
  const m = ctx.motion
  const [edges, setEdges] = useState({ start: 0, end: 0 })
  const [shown, setShown] = useState(false)
  const pill = usePill({ ...edges, motion: m })
  const { start, end } = pill
  const placed = useRef(false)
  const lastQuery = useRef(ctx.listQuery)
  const lastHighlight = useRef(highlighted)

  const pillRef = useRef<HTMLSpanElement>(null)
  /*
   * The listbox, found from the pill itself: cmdk re-attaches its list ref after the
   * children's layout effects, so the list's own ref is empty while the pill measures.
   */
  const listbox = () => pillRef.current?.closest<HTMLElement>(LIST_SELECTOR) ?? null
  const measure = (mode: "animate" | "jump") => {
    const container = listbox()
    if (!container) return
    const rows = visualRows(container)
    const queryChanged = lastQuery.current !== ctx.listQuery
    lastQuery.current = ctx.listQuery
    let row = rows.find((candidate) => candidate.dataset.itemValue === highlighted)
    // Typing moves the highlight to the best match; a vanished highlight moves to the first row.
    if ((queryChanged || !row) && rows[0]) {
      row = rows[0]
      const next = row.dataset.itemValue
      if (next && next !== highlighted) setHighlighted(next)
    }
    if (!row) {
      setShown(false)
      return
    }
    const next = measureAlong(row, container, "y")
    const scroller = container.closest<HTMLElement>(SCROLL_SELECTOR)
    // A new query shows its best matches: the list starts from the top again.
    if (queryChanged && scroller) scroller.scrollTop = 0
    if (!placed.current && scroller) {
      /*
       * On open the chosen row sits in the middle of the list, with context on both sides. The
       * scroll lands on a row's top edge, so the list's top line is a whole row (as at rest
       * unscrolled) and the unrolling panel never shows a row cut across its top.
       */
      const centre = Math.max(0, next.start - (scroller.clientHeight - (next.end - next.start)) / 2)
      let snapped = 0
      for (const candidate of rows) {
        const top = measureAlong(candidate, container, "y").start
        if (Math.abs(top - centre) < Math.abs(snapped - centre)) snapped = top
      }
      scroller.scrollTop = snapped
    }
    if (mode === "jump" || !placed.current) {
      start.jump(next.start)
      end.jump(next.end)
    }
    placed.current = true
    setShown(true)
    setEdges((previous) =>
      previous.start === next.start && previous.end === next.end ? previous : next,
    )
    if (scroller && (lastHighlight.current !== highlighted || mode === "jump")) {
      scrollNearest(scroller, next.start, next.end)
    }
    lastHighlight.current = highlighted
  }

  // Every render may have moved the highlight or the rows: measure, travel only if they moved.
  const latest = useRef(measure)
  useLayoutEffect(() => {
    latest.current = measure
    measure("animate")
  })

  // Layout changes (fonts, width) are not caused by the person: the pill jumps.
  useEffect(() => {
    const container = pillRef.current?.closest<HTMLElement>(LIST_SELECTOR)
    if (!container) return
    const observer = new ResizeObserver(() => {
      latest.current("jump")
    })
    observer.observe(container)
    return () => {
      observer.disconnect()
    }
  }, [])

  const rise = cascade(m, 0, { from: "above" })

  return (
    <motion.span
      ref={pillRef}
      aria-hidden
      data-slot="combobox-highlight"
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 -z-10 bg-accent",
        "shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--foreground)_5%,transparent)]",
        "forced-colors:shadow-none forced-colors:outline forced-colors:outline-1 forced-colors:-outline-offset-1 forced-colors:outline-[Highlight]",
      )}
      // A capsule: its radius is half a row's height, whatever distance it stretches over.
      style={{ y: pill.position, height: pill.size, borderRadius: rowHeight / 2 }}
      initial={{ opacity: 0 }}
      // The pill arrives with the first row, and fades out in place (size kept) on no results.
      animate={{ opacity: shown ? 1 : 0 }}
      transition={shown && list?.cascading ? rise.transition : m.fade}
    />
  )
}

function LoadingRows({ height }: { height: number }) {
  const ctx = useCombobox("ComboboxList")
  const m = ctx.motion
  return (
    <>
      {PLACEHOLDER_WIDTHS.map((width, index) => (
        <motion.div
          key={index}
          aria-hidden
          data-slot="combobox-placeholder"
          className="flex items-center"
          style={{ height, paddingLeft: SIZES[ctx.size].padX - PANEL_PAD }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={m.fade}
        >
          <span
            className="bg-muted-foreground/20"
            style={{
              width: `${String(width * 100)}%`,
              height: PLACEHOLDER_HEIGHT,
              borderRadius: PLACEHOLDER_HEIGHT / 2,
            }}
          />
        </motion.div>
      ))}
    </>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ComboboxItem
 * -----------------------------------------------------------------------------------------------*/

export interface ComboboxItemProps extends Omit<
  ComponentProps<typeof Command.Item>,
  "value" | "onSelect" | "keywords"
> {
  /** Value reported by `onValueChange`. */
  value: string
  /** Text matched against the query and shown in the field. Defaults to string children, else `value`. */
  textValue?: string
  /** Extra words that match this option (aliases, codes). */
  keywords?: string[]
  /** Fires when this option is picked (click or Enter), before the list closes. */
  onSelect?: (value: string) => void
  /** Second, muted line (the `rich` preset): role, email, SKU. */
  description?: ReactNode
  /** Leading ball content in the `rich` preset (an icon or avatar). Defaults to the label's initial. */
  leading?: ReactNode
}

/** One option. Hidden by reflow when it does not match the query. */
export function ComboboxItem({
  value,
  textValue,
  keywords,
  disabled = false,
  onSelect,
  children,
  ...props
}: ComboboxItemProps) {
  const ctx = useCombobox("ComboboxItem")
  const group = useContext(GroupContext)
  const label = textValue ?? (typeof children === "string" ? children : value)
  const words = useMemo(() => keywords ?? [], [keywords])
  const keywordKey = words.join("\u0000")
  const { register } = ctx

  useLayoutEffect(
    () => register(value, { label, keywords: keywordKey === "" ? [] : keywordKey.split("\u0000") }),
    [register, value, label, keywordKey],
  )
  useLayoutEffect(() => group?.register(value, label, words), [group, value, label, words])

  const match = ctx.score(label, words) > 0

  return (
    // `popLayout`: a leaving row steps out of the flow at once, so the rows below move up
    // into its slot instead of waiting for it.
    <AnimatePresence mode="popLayout">
      {match ? (
        <Row
          key="row"
          value={value}
          label={label}
          disabled={disabled}
          onSelect={onSelect}
          {...props}
        >
          {children}
        </Row>
      ) : null}
    </AnimatePresence>
  )
}

interface RowProps extends Omit<ComboboxItemProps, "keywords" | "textValue"> {
  label: string
}

function Row({
  value,
  label,
  disabled = false,
  onSelect,
  description,
  leading,
  asChild,
  className,
  style,
  children,
  ref,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
  ...props
}: RowProps) {
  const ctx = useCombobox("ComboboxItem")
  const list = useContext(ListContext)
  const { setHighlighted } = useContext(HighlightContext)
  const m = ctx.motion
  const present = useIsPresent()
  const rowRef = useRef<HTMLDivElement>(null)
  const geometry = SIZES[ctx.size]
  const rich = presets[ctx.preset].rich
  const checked = ctx.value === value
  const { pressed, handlers } = usePress<HTMLDivElement>({
    disabled,
    keys: [],
    onPointerDown,
    onPointerUp,
    onPointerLeave,
    onPointerCancel,
    onKeyDown,
    onKeyUp,
    onBlur,
  })

  // Rows that mount with the list cascade in from under the field, one stagger step apart;
  // rows revealed later by a shorter query only fade in (the others make room by reflow).
  const [fresh] = useState(list?.cascading ?? false)
  const [entrance, setEntrance] = useState<{ fresh: boolean; index: number } | null>(null)
  const decided = useRef(false)
  useLayoutEffect(() => {
    if (decided.current) return
    decided.current = true
    const el = rowRef.current
    const scroller = el?.closest<HTMLElement>(SCROLL_SELECTOR)
    // The cascade counts from the first row in view (the list opens scrolled to the chosen
    // row), so the rows the person sees arrive one step apart instead of all at the cap.
    const index =
      el && scroller && el.offsetHeight > 0
        ? Math.round((el.offsetTop - scroller.scrollTop) / el.offsetHeight)
        : 0
    setEntrance({ fresh, index: Math.max(0, index) })
  }, [fresh])

  // The rows start with the panel's growth (no wait): it reveals rows, never an empty shell.
  const beats = cascade(m, entrance?.index ?? 0, { from: "above", after: 0 })
  const riseFrom = typeof beats.initial.y === "number" ? beats.initial.y : 0
  const animate = entrance
    ? entrance.fresh
      ? { opacity: 1, y: [riseFrom, 0], transition: beats.transition }
      : {
          opacity: 1,
          y: 0,
          // A row revealed by a sliding filter appears once the survivors are past its slot.
          transition: {
            duration: m.seconds(durations.micro),
            delay: ctx.slide ? reflowSeconds(m) : 0,
          },
        }
    : undefined
  // Filtered out: gone at once, so the survivors move into a free slot (never two rows on
  // top of each other). Closing never removes rows: they roll up with the panel.
  const exit: TargetAndTransition = { opacity: 0, transition: instant }

  const content = (inner: ReactNode) => (
    <motion.span
      data-slot="combobox-item-body"
      className="flex min-w-0 flex-1 items-center gap-2.5"
      initial={false}
      animate={sink(m, pressed)}
      transition={m.springSmall}
    >
      {rich ? (
        <span
          aria-hidden
          data-slot="combobox-item-ball"
          className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--foreground)_8%,transparent)] [&_svg]:size-3.5"
        >
          {leading ?? label.trim().charAt(0).toUpperCase()}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="block truncate">{inner}</span>
        {rich && description ? (
          <span
            data-slot="combobox-item-description"
            className="truncate text-xs text-muted-foreground"
          >
            {description}
          </span>
        ) : null}
      </span>
      <CheckIcon
        className={cn(
          "shrink-0 text-primary transition-opacity",
          geometry.icon,
          checked ? "opacity-100" : "opacity-0",
        )}
      />
    </motion.span>
  )

  const child = asChild ? Children.only(children) : null
  const body =
    asChild && isValidElement<{ children?: ReactNode }>(child)
      ? cloneElement(
          child as ReactElement<{ children?: ReactNode }>,
          undefined,
          content(child.props.children),
        )
      : content(children)

  return (
    <motion.div
      ref={composeRefs(rowRef, ref)}
      data-slot="combobox-item"
      data-item-value={value}
      data-item-disabled={disabled ? "" : undefined}
      data-leaving={present ? undefined : ""}
      // A leaving copy is gone for assistive technology at once.
      aria-hidden={present ? undefined : true}
      layout="position"
      // A filter that keeps its rows in view slides them on the calm spring; one that pulls
      // rows from out of view places them at once (see `slide`).
      transition={ctx.slide ? reflow(m, { calm: true }) : instant}
      initial={{ opacity: 0 }}
      animate={animate}
      exit={exit}
      className="relative"
      // Ranked by score while a query is typed; the list lays its rows out in this order.
      style={{ order: ctx.rank?.get(value) }}
    >
      <Command.Item
        {...props}
        ref={ownScroll}
        {...{ asChild }}
        value={value}
        // A leaving row is skipped by the keyboard while it fades.
        disabled={disabled || !present}
        data-checked={checked ? "" : undefined}
        data-item-disabled={disabled ? "" : undefined}
        className={cn(
          "flex w-full cursor-pointer items-center outline-none select-none",
          "text-popover-foreground transition-colors data-[selected=true]:text-accent-foreground",
          "data-[item-disabled]:cursor-not-allowed data-[item-disabled]:text-muted-foreground",
          geometry.text,
          className,
        )}
        style={{
          minHeight: rich ? geometry.rich : geometry.row,
          // Row text starts where the field's text does, so the chosen text rides straight up.
          paddingLeft: geometry.padX - PANEL_PAD,
          paddingRight: geometry.padX - PANEL_PAD,
          transitionDuration: `${String(m.seconds(durations.micro))}s`,
          ...style,
        }}
        onSelect={() => {
          onSelect?.(value)
          ctx.select(value, label)
        }}
        {...handlers}
        onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
          handlers.onPointerDown(event)
          // Touch has no hover: the pill follows the finger on press.
          if (!disabled) setHighlighted(value)
        }}
      >
        {body}
      </Command.Item>
    </motion.div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * ComboboxGroup, ComboboxSeparator, ComboboxEmpty
 * -----------------------------------------------------------------------------------------------*/

interface GroupContextValue {
  register: (value: string, label: string, keywords: readonly string[]) => () => void
}

const GroupContext = createContext<GroupContextValue | null>(null)

export interface ComboboxGroupProps extends ComponentProps<typeof Command.Group> {
  /** Section title, sticky at the top of the list while its rows scroll. */
  heading?: ReactNode
}

/** A titled section of rows. Hidden while none of its rows match. */
export function ComboboxGroup({
  heading,
  className,
  style,
  children,
  ...props
}: ComboboxGroupProps) {
  const ctx = useCombobox("ComboboxGroup")
  const [members, setMembers] = useState<ReadonlyMap<string, Entry>>(() => new Map())
  const register = useCallback((value: string, label: string, keywords: readonly string[]) => {
    setMembers((previous) => {
      if (previous.get(value)?.label === label) return previous
      const next = new Map(previous)
      next.set(value, { label, keywords })
      return next
    })
    return () => {
      setMembers((previous) => {
        if (!previous.has(value)) return previous
        const next = new Map(previous)
        next.delete(value)
        return next
      })
    }
  }, [])
  const groupContext = useMemo(() => ({ register }), [register])
  let visible = members.size === 0
  // Ranked, a group sits where its best row would: groups with better matches come first.
  let best: number | undefined
  for (const [key, entry] of members) {
    if (ctx.score(entry.label, entry.keywords) > 0) visible = true
    const rank = ctx.rank?.get(key)
    if (rank !== undefined && (best === undefined || rank < best)) best = rank
  }

  return (
    <GroupContext value={groupContext}>
      <Command.Group
        data-slot="combobox-group"
        heading={
          heading ? (
            <span
              data-slot="combobox-group-heading"
              className="block px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground"
            >
              {heading}
            </span>
          ) : undefined
        }
        className={cn(
          // Sticky over the list's 4 px padding too, so no row peeks above the heading.
          "[&_[cmdk-group-heading]]:sticky [&_[cmdk-group-heading]]:-top-1 [&_[cmdk-group-heading]]:z-10 [&_[cmdk-group-heading]]:bg-popover",
          // A soft popover-colored edge under the heading: a row passing beneath fades out.
          "[&_[cmdk-group-heading]]:shadow-[0_6px_6px_0_var(--popover)]",
          !visible && "hidden",
          className,
        )}
        style={{ order: best, ...style }}
        {...props}
      >
        {children}
      </Command.Group>
    </GroupContext>
  )
}

/** A 1 px line between sections; hidden while the person is searching. */
export function ComboboxSeparator({
  className,
  ...props
}: ComponentProps<typeof Command.Separator>) {
  const ctx = useCombobox("ComboboxSeparator")
  if (ctx.listQuery.trim() !== "") return null
  return (
    <Command.Separator
      alwaysRender
      data-slot="combobox-separator"
      className={cn("mx-2 my-1 h-px bg-border", className)}
      {...props}
    />
  )
}

export interface ComboboxEmptyProps extends Omit<
  HTMLMotionProps<"div">,
  "children" | "initial" | "animate" | "exit" | "transition"
> {
  /** Message; defaults to `No results for "query"`. */
  children?: ReactNode | ((query: string) => ReactNode)
  /** Adds a "Create" row under the message that hands the query to you. */
  onCreate?: (query: string) => void
  /** Label of the create row; defaults to `Create "query"`. */
  createLabel?: (query: string) => ReactNode
}

/** Shown when no option matches: one muted row, and an optional create action under it. */
export function ComboboxEmpty({
  children,
  onCreate,
  createLabel,
  className,
  ...props
}: ComboboxEmptyProps) {
  const ctx = useCombobox("ComboboxEmpty")
  const m = ctx.motion
  const geometry = SIZES[ctx.size]
  if (ctx.count > 0 || ctx.loading) return null
  const query = ctx.listQuery.trim()
  const message =
    typeof children === "function"
      ? children(query)
      : (children ?? (query ? `No results for “${query}”` : "No options"))
  const rise = cascade(m, 0)

  return (
    <>
      <motion.div
        layout="position"
        data-slot="combobox-empty"
        role="presentation"
        className={cn(
          "flex items-center justify-center px-3 text-center text-muted-foreground",
          geometry.text,
          className,
        )}
        style={{ minHeight: geometry.row }}
        initial={rise.initial}
        animate={rise.animate}
        transition={{ ...m.springCalm, delay: rise.transition.delay }}
        {...props}
      >
        <span className="truncate">{message}</span>
      </motion.div>
      {onCreate && query ? (
        <motion.div
          layout="position"
          data-slot="combobox-item"
          data-item-value={`create:${query}`}
          className="relative"
          {...cascade(m, 1)}
        >
          <Command.Item
            value={`create:${query}`}
            data-slot="combobox-create"
            className={cn(
              "flex w-full cursor-pointer items-center gap-2 font-medium outline-none select-none data-[selected=true]:text-accent-foreground",
              geometry.text,
            )}
            style={{ minHeight: geometry.row, paddingLeft: geometry.padX - PANEL_PAD }}
            onSelect={() => {
              onCreate(query)
              ctx.setOpen(false, "select")
            }}
          >
            <PlusIcon className={cn("shrink-0 text-muted-foreground", geometry.icon)} />
            <span className="truncate">
              {createLabel ? createLabel(query) : `Create “${query}”`}
            </span>
          </Command.Item>
        </motion.div>
      ) : null}
    </>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Error message
 * -----------------------------------------------------------------------------------------------*/

function ErrorMessage({
  id,
  motion: m,
  children,
}: {
  id: string | undefined
  motion: MotionTokens
  children: ReactNode
}) {
  const rise = cascade(m, 0)
  const shown =
    children !== undefined && children !== null && children !== false && children !== true
  // The suite's error message (as text-field): circle-i icon, 12 px text, rising calmly.
  return (
    <div aria-live="polite" data-slot="combobox-error-region">
      <AnimatePresence initial={false}>
        {shown ? (
          <motion.p
            key="error"
            id={id}
            data-slot="combobox-error"
            initial={rise.initial}
            animate={rise.animate}
            exit={rise.exit}
            // Errors never bounce: the cascade's timing on the calm spring.
            transition={{ ...m.springCalm, delay: rise.transition.delay }}
            className="flex items-start gap-1.5 pt-1.5 text-xs text-destructive"
          >
            <AlertIcon className="mt-px size-4 shrink-0" />
            <span className="min-w-0">{children}</span>
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Icons (decorative)
 * -----------------------------------------------------------------------------------------------*/

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

function ClearIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      aria-hidden
      className={className}
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden
      className={className}
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function AlertIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.5M12 16h.01" />
    </svg>
  )
}

function Spinner({ duration, running }: { duration: number; running: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden
      className="size-3 animate-spin"
      style={{
        animationDuration: `${String(duration)}s`,
        animationPlayState: running ? "running" : "paused",
      }}
    >
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
