"use client"

import { Slot, Slottable } from "@radix-ui/react-slot"
import { AnimatePresence, motion, useMotionValue, useMotionValueEvent } from "motion/react"
import {
  Children,
  type ComponentProps,
  createContext,
  type FocusEvent,
  isValidElement,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  use,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { ballScale, useBall } from "@/lib/ball"
import { cascade, reflow, usePress } from "@/lib/beats"
import { composeRefs } from "@/lib/compose-refs"
import { durations, type MotionTokens, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/*
 * Geometry per size. `row` is the row pitch (the tile is 2px shorter, a 1px gap above and
 * below), `ball` the marker's diameter, `rail` the x of the root level's guide line, `chevron`
 * the toggle's box, `gap` the space from the guide to the tile (half a ball plus 4px, so the
 * ball never touches the highlighted tile). A level's guide sits under its parent's chevron, so the tile's padding
 * is derived from the indent (see `tilePad`).
 */
const SIZES = {
  sm: { row: 28, ball: 10, rail: 8, chevron: 14, gap: 9, text: "text-xs" },
  md: { row: 32, ball: 12, rail: 10, chevron: 16, gap: 10, text: "text-sm" },
} as const

/*
 * Dense surface rule (SHAPE-LANGUAGE, composition 4): a full-width row never sinks more
 * than 2%, whatever the temperament; the ball carries the temperament instead.
 */
const ROW_SINK_MAX = 0.02

/*
 * Travel stretch: while it rolls, the ball lengthens along the guide it runs on, by the
 * temperament's squash amplified (as the charge stretch in `@/lib/ball`): about 7% calm, 25%
 * lively and 55% playful at full speed, capped at half its size. Full speed is 900 px/s, a
 * lively trip of a few rows; slower legs stretch proportionally less.
 */
const TRAVEL_STRETCH = 5
const TRAVEL_STRETCH_MAX = 0.5
const FULL_SPEED = 900

/* The row lights up when the ball is this fraction of a row away from its centre. */
const ARRIVAL = 0.6

/* Branches with more children than this reflow on the calm spring (no bounce on long lists). */
const LONG_BRANCH = 8

/* Type-ahead: keys typed within this window (ms) build one search string (WAI-ARIA APG). */
const TYPEAHEAD_MS = 500

/* Visible-node cap: the tree is not virtualised (documented on the docs page). */
const MAX_VISIBLE = 500

const presets = {
  /** Explorers: an icon per node (folders are a tabbed tile whose flap opens), meta on the right. */
  files: { icons: true, numbers: false, checks: false },
  /** Document outlines: numbered levels ("2.1"), the guide lines are the only structure. */
  outline: { icons: false, numbers: true, checks: false },
  /** Permissions and bulk pickers: a checkbox per node; folders check their whole branch. */
  checklist: { icons: false, numbers: false, checks: true },
} as const

export type TreeViewPreset = keyof typeof presets

/** A node of the data API. */
export interface TreeNode {
  id: string
  label: ReactNode
  icon?: ReactNode
  /** Right-aligned detail (size, count, date); hidden when the tree is narrower than 18rem. */
  meta?: ReactNode
  disabled?: boolean
  children?: TreeNode[]
  /** Children come from `loadChildren(id)` the first time the node opens. */
  lazy?: boolean
}

/* -------------------------------------------------------------------------------------------------
 * Index: parents, children and order, read from the rendered TreeItem elements
 * -----------------------------------------------------------------------------------------------*/

interface TreeIndex {
  parent: Map<string, string | null>
  kids: Map<string | null, string[]>
  branch: Set<string>
  disabled: Set<string>
  order: string[]
}

function indexTree(children: ReactNode): TreeIndex {
  const idx: TreeIndex = {
    parent: new Map(),
    kids: new Map([[null, []]]),
    branch: new Set(),
    disabled: new Set(),
    order: [],
  }
  const walk = (nodes: ReactNode, parent: string | null) => {
    Children.forEach(nodes, (child) => {
      if (!isValidElement<Partial<TreeItemProps>>(child)) return
      const { value, children: sub, branch, loading, disabled } = child.props
      if (typeof value !== "string") {
        walk(sub, parent)
        return
      }
      idx.parent.set(value, parent)
      idx.kids.get(parent)?.push(value)
      idx.kids.set(value, [])
      idx.order.push(value)
      if (disabled) idx.disabled.add(value)
      walk(sub, value)
      if (branch || loading || (idx.kids.get(value)?.length ?? 0) > 0) idx.branch.add(value)
    })
  }
  walk(children, null)
  return idx
}

function descendants(idx: TreeIndex, id: string): string[] {
  const out: string[] = []
  for (const kid of idx.kids.get(id) ?? []) out.push(kid, ...descendants(idx, kid))
  return out
}

/** Ids of the leaves under `id` (the node itself when it has no children). */
function leaves(idx: TreeIndex, id: string): string[] {
  const kids = idx.kids.get(id) ?? []
  return kids.length === 0 ? [id] : kids.flatMap((kid) => leaves(idx, kid))
}

/* -------------------------------------------------------------------------------------------------
 * The marker's route: a polyline along the guide lines
 * -----------------------------------------------------------------------------------------------*/

interface Point {
  x: number
  y: number
}

const segment = (a: Point, b: Point) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y)

function routeLength(route: Point[]) {
  let total = 0
  route.forEach((b, i) => {
    const a = route[i - 1]
    if (a) total += segment(a, b)
  })
  return total
}

/** Whether the leg `d` px along the polyline runs horizontally. */
function horizontalAt(route: Point[], d: number): boolean {
  let left = Math.max(d, 0)
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]
    const b = route[i]
    if (!a || !b) continue
    const len = segment(a, b)
    if (left <= len && len > 0) return a.y === b.y
    left -= len
  }
  return false
}

/** Point `d` px along an axis-aligned polyline (clamped to its ends). */
export function pointAlong(route: Point[], d: number): Point {
  let left = Math.max(d, 0)
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]
    const b = route[i]
    if (!a || !b) continue
    const len = segment(a, b)
    if (left <= len && len > 0) {
      const t = left / len
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    }
    left -= len
  }
  return route[route.length - 1] ?? { x: 0, y: 0 }
}

/** Where each row sits, read from the DOM: level and the row's vertical centre and bottom. */
interface RowBox {
  level: number
  center: number
  bottom: number
}

/**
 * The trip of the selection marker from row `from` to row `to`, along the guide lines. It
 * climbs its branch's guide to the junction under the parent's chevron, steps out to the
 * parent's guide, repeats up to the common ancestor's level, runs down that guide and steps
 * into each branch on the way down to the new row. Rows are axis-aligned, so the route is a
 * polyline of vertical runs and horizontal steps; the ball's one travel value is mapped onto
 * it with `pointAlong`.
 */
export function markerRoute(
  from: string,
  to: string,
  parentOf: (id: string) => string | null,
  box: (id: string) => RowBox | undefined,
  x: (level: number) => number,
): Point[] {
  const chain = (id: string) => {
    const out: string[] = []
    for (let c: string | null = id; c !== null; c = parentOf(c)) out.push(c)
    return out
  }
  const up = chain(from)
  const down = chain(to)
  const lca = up.find((id) => down.includes(id)) ?? null
  const route: Point[] = []
  const go = (px: number, py: number) => {
    const last = route[route.length - 1]
    if (!(last?.x === px && last.y === py)) route.push({ x: px, y: py })
  }
  const start = box(from)
  const end = box(to)
  if (!start || !end) return end ? [{ x: x(end.level), y: end.center }] : []
  go(x(start.level), start.center)
  let a = from
  for (let p = parentOf(a); a !== lca && p !== lca && p !== null; p = parentOf(a)) {
    const pb = box(p)
    const ab = box(a)
    if (!pb || !ab) break
    go(x(ab.level), pb.bottom)
    go(x(pb.level), pb.bottom)
    a = p
  }
  const path = (lca === null ? down : down.slice(0, down.indexOf(lca))).reverse()
  const descend = (ids: string[]) => {
    for (const c of ids) {
      const q = parentOf(c)
      const qb = q !== null ? box(q) : undefined
      const cb = box(c)
      if (!cb) continue
      if (qb) {
        go(x(qb.level), qb.bottom)
        go(x(cb.level), qb.bottom)
      }
      go(x(cb.level), cb.center)
    }
  }
  if (a === lca) descend(path)
  else if (to === lca) {
    go(x(box(a)?.level ?? end.level), end.bottom)
    go(x(end.level), end.bottom)
    go(x(end.level), end.center)
  } else {
    const first = path[0]
    const fb = first !== undefined ? box(first) : undefined
    if (fb) go(x(fb.level), fb.center)
    descend(path.slice(1))
  }
  return route
}

/* -------------------------------------------------------------------------------------------------
 * Context
 * -----------------------------------------------------------------------------------------------*/

type SelectMode = "replace" | "toggle" | "range"
type CheckState = boolean | "indeterminate"

interface TreeContextValue {
  m: MotionTokens
  idx: TreeIndex
  size: keyof typeof SIZES
  indent: number
  look: (typeof presets)[TreeViewPreset]
  expanded: Set<string>
  selected: Set<string>
  tabStop: string | undefined
  /** Last selected node, the ball's destination. */
  lead: string | undefined
  /** Row the ball has reached: the lead's highlight waits for it. */
  lit: string | undefined
  disabled: boolean
  cascadeFrom: Map<string, number>
  toggle: (id: string) => void
  select: (id: string, mode: SelectMode) => void
  setFocus: (id: string) => void
  setPressed: (id: string | null) => void
  checkState: (id: string) => CheckState
  toggleCheck: (id: string) => void
}

const TreeContext = createContext<TreeContextValue | null>(null)

interface ItemContextValue {
  level: number
  number: string
}

const ItemContext = createContext<ItemContextValue>({ level: 1, number: "" })

function useTree() {
  const ctx = use(TreeContext)
  if (!ctx) throw new Error("TreeItem must be used inside a TreeView")
  return ctx
}

/** x of the guide line (and the marker) of rows at `level`. */
const guideX = (size: keyof typeof SIZES, indent: number) => (level: number) =>
  SIZES[size].rail + (level - 1) * indent

/** Left padding inside a tile so its chevron sits right above its children's guide line. */
const tilePad = (size: keyof typeof SIZES, indent: number) =>
  Math.max(indent - SIZES[size].gap - SIZES[size].chevron / 2, 2)

/* -------------------------------------------------------------------------------------------------
 * TreeView
 * -----------------------------------------------------------------------------------------------*/

function useControllable<T>(value: T | undefined, initial: T, onChange?: (next: T) => void) {
  const [inner, setInner] = useState(initial)
  const current = value ?? inner
  const set = useCallback(
    (next: T) => {
      if (value === undefined) setInner(next)
      onChange?.(next)
    },
    [value, onChange],
  )
  return [current, set] as const
}

const toArray = (v: string | string[] | null | undefined) =>
  v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]

export interface TreeViewProps extends Omit<
  ComponentProps<"div">,
  "onSelect" | "defaultValue" | "defaultChecked"
> {
  /** Data API: nodes with `id`, `label`, `icon?`, `meta?`, `children?`. Or pass `TreeItem`s as children. */
  items?: TreeNode[]
  /** Controlled open branches (ids). */
  expanded?: string[]
  /** Uncontrolled initial open branches. */
  defaultExpanded?: string[]
  /** Fires with the open branches after a toggle. */
  onExpandedChange?: (ids: string[]) => void
  /** Controlled selection: an id (or ids with `multiple`), `null` for none. */
  selected?: string | string[] | null
  /** Uncontrolled initial selection. */
  defaultSelected?: string | string[]
  /** Fires with the new selection: an id, or the ids with `multiple`. */
  onSelectedChange?: (selected: string | string[]) => void
  /** Ctrl/⌘ click toggles, Shift click and Shift + arrows select a range, as in a file explorer. */
  multiple?: boolean
  /** Controlled checked leaves (`checklist` preset). */
  checked?: string[]
  /** Uncontrolled initial checked leaves (`checklist` preset). */
  defaultChecked?: string[]
  /** Fires with the checked leaves; folders are derived (all, some or none of their leaves). */
  onCheckedChange?: (ids: string[]) => void
  /** Horizontal step per level, in px. Default 20 (16 or more keeps chevrons on the guides). */
  indent?: number
  /** Layout: `files` (icons and meta), `outline` (numbered levels), `checklist` (checkboxes). */
  preset?: TreeViewPreset
  /** Row height: `sm` 28 px, `md` 32 px. */
  size?: keyof typeof SIZES
  /** Disables the whole tree (items can also be disabled one by one). */
  disabled?: boolean
  /** Data API: children of `lazy` nodes, loaded the first time they open. */
  loadChildren?: (id: string) => Promise<TreeNode[]>
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/**
 * A hierarchy for files, outlines and permissions. One `primary` ball marks the selection and
 * rolls along the guide lines to the row you pick (up the branch, out at the junction, down
 * again), squashing against it when it lands. Opening a branch turns its chevron a quarter,
 * traces its guide line downward and cascades its children in as the line reaches them.
 * WAI-ARIA tree: roving focus, arrows, Home/End, `*`, type-ahead.
 */
export function TreeView({
  items,
  children,
  expanded: expandedProp,
  defaultExpanded = [],
  onExpandedChange,
  selected: selectedProp,
  defaultSelected,
  onSelectedChange,
  multiple = false,
  checked: checkedProp,
  defaultChecked = [],
  onCheckedChange,
  indent = 20,
  preset = "files",
  size = "md",
  disabled = false,
  loadChildren,
  temperament,
  className,
  style,
  onKeyDown,
  ref,
  "aria-label": ariaLabel,
  ...props
}: TreeViewProps) {
  const m = useMotionKit(temperament)
  const look = presets[preset]
  const listRef = useRef<HTMLDivElement>(null)
  const treeRef = useMemo(() => composeRefs(listRef, ref), [ref])
  const [loaded, setLoaded] = useState<Record<string, TreeNode[]>>({})
  const [loading, setLoading] = useState<Set<string>>(() => new Set())

  const content = useMemo(() => {
    if (!items) return children
    const render = (nodes: TreeNode[]): ReactNode =>
      nodes.map((n) => {
        const sub = n.children ?? loaded[n.id]
        return (
          <TreeItem
            key={n.id}
            value={n.id}
            label={n.label}
            icon={n.icon}
            meta={n.meta}
            disabled={n.disabled}
            branch={n.lazy === true || n.children !== undefined}
            loading={loading.has(n.id)}
          >
            {sub ? render(sub) : null}
          </TreeItem>
        )
      })
    return render(items)
  }, [items, children, loaded, loading])

  const idx = useMemo(() => indexTree(content), [content])
  const lazyIds = useMemo(() => {
    const out = new Set<string>()
    const walk = (nodes: TreeNode[]) => {
      for (const n of nodes) {
        if (n.lazy && !n.children) out.add(n.id)
        if (n.children) walk(n.children)
        const more = loaded[n.id]
        if (more) walk(more)
      }
    }
    walk(items ?? [])
    return out
  }, [items, loaded])

  const [expandedList, setExpandedList] = useControllable(
    expandedProp,
    defaultExpanded,
    onExpandedChange,
  )
  const expanded = useMemo(() => new Set(expandedList), [expandedList])
  const [selectedList, setSelectedInner] = useState<string[]>(() => toArray(defaultSelected))
  const selectedIds = selectedProp !== undefined ? toArray(selectedProp) : selectedList
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])
  const [checkedList, setChecked] = useControllable(checkedProp, defaultChecked, onCheckedChange)
  const checkedSet = useMemo(() => new Set(checkedList), [checkedList])
  const [cascadeFrom, setCascadeFrom] = useState<Map<string, number>>(() => new Map())

  const visible = useMemo(() => {
    const out: string[] = []
    const walk = (parent: string | null) => {
      for (const id of idx.kids.get(parent) ?? []) {
        if (out.length >= MAX_VISIBLE) return
        out.push(id)
        if (expanded.has(id)) walk(id)
      }
    }
    walk(null)
    return out
  }, [idx, expanded])

  /** Nearest visible node for `id`: itself, or its closest visible ancestor (a closed branch). */
  const shown = useCallback(
    (id: string | undefined) => {
      for (let c: string | null | undefined = id; c; c = idx.parent.get(c)) {
        if (visible.includes(c)) return c
      }
      return undefined
    },
    [idx, visible],
  )

  // The lead is the last selected node: the ball's host (or its closed ancestor).
  const lead = selectedIds[selectedIds.length - 1]
  const [anchor, setAnchor] = useState<string | undefined>(lead)
  const [focusId, setFocusId] = useState<string | undefined>(undefined)
  const tabStop = shown(focusId) ?? shown(lead) ?? visible[0]
  const [pressed, setPressed] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState("")
  const [lit, setLit] = useState<string | undefined>(undefined)

  const labelOf = (id: string) => {
    const row = findItem(listRef.current, id)
    const label =
      row?.querySelector(":scope > * [data-slot=tree-item-label]") ??
      row?.querySelector(":scope > [data-slot=tree-item-content]")
    return label?.textContent.trim() ?? ""
  }

  const commitSelection = (next: string[]) => {
    if (selectedProp === undefined) setSelectedInner(next)
    onSelectedChange?.(multiple ? next : (next[next.length - 1] ?? ""))
  }

  const select = (id: string, mode: SelectMode) => {
    if (disabled || idx.disabled.has(id)) return
    if (!multiple || mode === "replace") {
      setAnchor(id)
      commitSelection([id])
      return
    }
    if (mode === "toggle") {
      setAnchor(id)
      commitSelection(selected.has(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id])
      return
    }
    const from = visible.indexOf(anchor ?? id)
    const to = visible.indexOf(id)
    const [lo, hi] = from < to ? [from, to] : [to, from]
    const range = visible.slice(Math.max(lo, 0), hi + 1).filter((v) => !idx.disabled.has(v))
    // The clicked end is last, so the ball goes there.
    commitSelection([...range.filter((v) => v !== id), id])
  }

  const setOpen = (ids: string[], open: boolean) => {
    const next = new Set(expanded)
    for (const id of ids) {
      if (open) next.add(id)
      else next.delete(id)
      if (open && loadChildren && lazyIds.has(id) && !loaded[id] && !loading.has(id)) {
        setLoading((s) => new Set(s).add(id))
        void loadChildren(id).then((nodes) => {
          setLoaded((l) => ({ ...l, [id]: nodes }))
          setLoading((s) => {
            const rest = new Set(s)
            rest.delete(id)
            return rest
          })
        })
      }
    }
    setExpandedList([...next])
    const first = ids[0]
    if (first !== undefined && ids.length === 1) {
      const n = idx.kids.get(first)?.length ?? 0
      setAnnouncement(
        open
          ? `${labelOf(first)} expanded, ${String(n)} ${n === 1 ? "item" : "items"}`
          : `${labelOf(first)} collapsed`,
      )
    }
  }

  const toggle = (id: string) => {
    if (disabled || idx.disabled.has(id) || !idx.branch.has(id)) return
    setOpen([id], !expanded.has(id))
  }

  const checkState = (id: string): CheckState => {
    const all = leaves(idx, id)
    const on = all.filter((l) => checkedSet.has(l)).length
    return on === 0 ? false : on === all.length ? true : "indeterminate"
  }

  const toggleCheck = (id: string) => {
    if (disabled || idx.disabled.has(id)) return
    const all = leaves(idx, id).filter((l) => !idx.disabled.has(l))
    const turnOn = checkState(id) !== true
    const next = new Set(checkedSet)
    for (const l of all) {
      if (turnOn) next.add(l)
      else next.delete(l)
    }
    // Children follow their folder one stagger step apart, top to bottom (the checkbox cascade).
    setCascadeFrom(new Map(descendants(idx, id).map((d, i) => [d, i + 1])))
    setChecked([...next])
  }

  const focusItem = (id: string | undefined) => {
    if (id === undefined) return
    setFocusId(id)
    findItem(listRef.current, id)?.focus()
  }

  const typeahead = useRef({ text: "", at: 0 })

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event)
    if (event.defaultPrevented || !(event.target instanceof HTMLElement)) return
    const id = event.target.dataset.treeId
    if (id === undefined || event.target.getAttribute("role") !== "treeitem") return
    const i = visible.indexOf(id)
    const isOpen = expanded.has(id)
    const parent = idx.parent.get(id) ?? null
    let next: string | undefined
    const key = event.key
    if (key === "ArrowDown") next = visible[Math.min(i + 1, visible.length - 1)]
    else if (key === "ArrowUp") next = visible[Math.max(i - 1, 0)]
    else if (key === "Home") next = visible[0]
    else if (key === "End") next = visible[visible.length - 1]
    else if (key === "ArrowRight") {
      if (idx.branch.has(id) && !isOpen) toggle(id)
      else if (isOpen) next = idx.kids.get(id)?.[0]
    } else if (key === "ArrowLeft") {
      if (isOpen) toggle(id)
      else if (parent !== null) next = parent
    } else if (key === "*") {
      setOpen(
        (idx.kids.get(parent) ?? []).filter((s) => idx.branch.has(s) && !idx.disabled.has(s)),
        true,
      )
    } else if (key === "Enter") {
      select(id, "replace")
      if (idx.branch.has(id)) toggle(id)
      const row = event.target.querySelector<HTMLElement>("[data-slot=tree-item-content]")
      if (row instanceof HTMLAnchorElement) row.click()
    } else if (key === " ") {
      if (look.checks) toggleCheck(id)
      else select(id, multiple && (event.ctrlKey || event.metaKey) ? "toggle" : "replace")
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = event.timeStamp
      const t = typeahead.current
      t.text = now - t.at < TYPEAHEAD_MS ? t.text + key.toLowerCase() : key.toLowerCase()
      t.at = now
      const ordered = [...visible.slice(i + (t.text.length === 1 ? 1 : 0)), ...visible.slice(0, i)]
      next = ordered.find((v) => labelOf(v).toLowerCase().startsWith(t.text))
      if (!next) return
    } else return
    event.preventDefault()
    if (next === undefined || next === id) return
    focusItem(next)
    if (multiple && event.shiftKey && (key === "ArrowDown" || key === "ArrowUp")) {
      select(next, "range")
    } else if (!multiple) {
      // Single selection follows focus, so arrow keys make the ball's trips too.
      select(next, "replace")
    }
  }

  const host = shown(lead)
  const ctx: TreeContextValue = {
    m,
    idx,
    size,
    indent,
    look,
    expanded,
    selected,
    tabStop,
    lead,
    lit,
    disabled,
    cascadeFrom,
    toggle,
    select,
    setFocus: setFocusId,
    setPressed,
    checkState,
    toggleCheck,
  }

  return (
    <>
      {/* Focus lives on the items (roving tabIndex), as the WAI-ARIA tree pattern asks. */}
      {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus */}
      <div
        ref={treeRef}
        role="tree"
        data-slot="tree-view"
        aria-label={ariaLabel}
        aria-multiselectable={multiple || undefined}
        aria-disabled={disabled || undefined}
        className={cn(
          "@container relative isolate py-1 text-foreground",
          SIZES[size].text,
          disabled && "opacity-60",
          className,
        )}
        style={style}
        onKeyDown={handleKeyDown}
        {...props}
      >
        <TreeContext value={ctx}>{content}</TreeContext>
        <TreeMarker
          host={host}
          pressed={pressed}
          listRef={listRef}
          idx={idx}
          m={m}
          size={size}
          indent={indent}
          onArrive={setLit}
        />
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </>
  )
}

/* -------------------------------------------------------------------------------------------------
 * The marker: one ball for the whole tree
 * -----------------------------------------------------------------------------------------------*/

interface Trip {
  /** Row the trip leaves from, or the point where an interrupted trip was. */
  from: string | Point
  to: string
  /** Odometer reading (the ball's travel value) when the trip started. */
  start: number
}

interface TreeMarkerProps {
  host: string | undefined
  pressed: string | null
  listRef: RefObject<HTMLDivElement | null>
  idx: TreeIndex
  m: MotionTokens
  size: keyof typeof SIZES
  indent: number
  /** Called with the host once the ball reaches its row. */
  onArrive: (id: string) => void
}

/** The treeitem element of `id` (no CSS.escape: ids may hold any character). */
function findItem(list: HTMLElement | null, id: string) {
  for (const el of list?.querySelectorAll<HTMLElement>("[data-tree-id]") ?? []) {
    if (el.dataset.treeId === id) return el
  }
  return null
}

function offsetWithin(el: HTMLElement, container: HTMLElement) {
  let top = 0
  for (
    let n: HTMLElement | null = el;
    n && n !== container;
    n = n.offsetParent as HTMLElement | null
  ) {
    top += n.offsetTop
  }
  return top
}

function TreeMarker({ host, pressed, listRef, idx, m, size, indent, onArrive }: TreeMarkerProps) {
  const geometry = SIZES[size]
  const x = useMemo(() => guideX(size, indent), [size, indent])
  const [trip, setTrip] = useState<Trip | null>(null)
  // The route is tagged with the trip it was measured for: a new trip's stale route never lights a row.
  const [measured, setMeasured] = useState<{ for: Trip | null; points: Point[] }>({
    for: null,
    points: [],
  })
  const route = measured.points
  const length = routeLength(route)
  const target = (trip?.start ?? 0) + length
  const ball = useBall({
    target,
    travel: target,
    size: geometry.ball,
    motion: m,
    transition: m.spring,
    squashOn: "stop",
  })
  const { raw, position } = ball
  const bx = useMotionValue(0)
  const by = useMotionValue(0)
  const stretchX = useMotionValue(1)
  const stretchY = useMotionValue(1)
  const last = useRef({ at: 0, d: 0 })
  /*
   * The tree element, read through the marker's own node: a child's layout effects run before
   * its parent's ref is attached, so `listRef` is still empty on the tree's first commit.
   */
  const self = useRef<HTMLSpanElement>(null)
  const treeOf = useCallback(
    () =>
      listRef.current ?? (self.current?.parentElement as HTMLDivElement | null | undefined) ?? null,
    [listRef],
  )

  const place = useCallback(() => {
    const d = position.get() - (trip?.start ?? 0)
    const p = pointAlong(route, d)
    bx.set(p.x)
    by.set(p.y)
    // The row lights up as the ball rolls into it, not when the click lands.
    if (trip && measured.for === trip && host === trip.to && length - d < geometry.row * ARRIVAL) {
      onArrive(host)
    }
    // Travel stretch along the leg it runs on, from its own speed (0 once it rests or squashes).
    const now = performance.now()
    const dt = now - last.current.at
    const speed = dt > 0 && dt < 100 ? (Math.abs(d - last.current.d) / dt) * 1000 : 0
    last.current = { at: now, d }
    const amount = m.reduced
      ? 0
      : Math.min((speed / FULL_SPEED) * m.values.squash * TRAVEL_STRETCH, TRAVEL_STRETCH_MAX)
    const flat = horizontalAt(route, d)
    stretchX.set(flat ? 1 + amount : 1 - amount * 0.4)
    stretchY.set(flat ? 1 - amount * 0.4 : 1 + amount)
  }, [
    route,
    position,
    trip,
    bx,
    by,
    measured.for,
    host,
    length,
    geometry.row,
    onArrive,
    m,
    stretchX,
    stretchY,
  ])
  useMotionValueEvent(position, "change", place)
  useLayoutEffect(place, [place])
  // At rest the ball is round again, whatever the last frame measured.
  useMotionValueEvent(raw, "animationComplete", () => {
    stretchX.set(1)
    stretchY.set(1)
  })

  // A new host starts a trip from wherever the ball is; the first host is placed, not thrown.
  const lastHost = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    const prev = lastHost.current
    lastHost.current = host
    if (host === undefined || host === prev) return
    const odometer = raw.get()
    if (prev === undefined || !trip) {
      setTrip({ from: host, to: host, start: odometer })
      return
    }
    const midway = raw.isAnimating() && odometer < target - 0.5
    setTrip({
      from: midway ? pointAlong(route, position.get() - trip.start) : trip.to,
      to: host,
      start: odometer,
    })
  }, [host, raw, trip, target, route, position])

  // Rows move when branches open above them: the route is measured again on every resize.
  useLayoutEffect(() => {
    const list = treeOf()
    if (!list || !trip) return
    const measure = () => {
      const box = (id: string): RowBox | undefined => {
        const row = findItem(list, id)?.querySelector<HTMLElement>(
          ":scope > [data-slot=tree-item-content]",
        )
        if (!row) return undefined
        const top = offsetWithin(row, list) - 1
        return {
          level: Number(row.parentElement?.getAttribute("aria-level") ?? 1),
          center: top + geometry.row / 2,
          bottom: top + geometry.row,
        }
      }
      const parentOf = (id: string) => idx.parent.get(id) ?? null
      const next =
        typeof trip.from === "string"
          ? markerRoute(trip.from, trip.to, parentOf, box, x)
          : [trip.from, ...markerRoute(trip.to, trip.to, parentOf, box, x)]
      // At rest, the trip collapses onto the host so a moving row carries the ball with it.
      const arrived = raw.get() >= trip.start + routeLength(next) - 0.5
      if (!raw.isAnimating() && trip.from !== trip.to && arrived) {
        setTrip({ from: trip.to, to: trip.to, start: raw.get() })
        return
      }
      setMeasured((prev) =>
        prev.for === trip && JSON.stringify(prev.points) === JSON.stringify(next)
          ? prev
          : { for: trip, points: next },
      )
    }
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(list)
    return () => {
      resize.disconnect()
    }
  }, [treeOf, trip, idx, x, geometry.row, raw])

  // Charge: pressing another row stretches the ball toward it.
  const { charge, release } = ball
  useLayoutEffect(() => {
    const list = treeOf()
    if (pressed === null || host === undefined || pressed === host || !list) {
      release()
      return
    }
    const order = [...list.querySelectorAll<HTMLElement>("[role=treeitem]")].map(
      (el) => el.dataset.treeId,
    )
    charge(order.indexOf(pressed) > order.indexOf(host) ? 1 : 0)
  }, [pressed, host, treeOf, charge, release])

  // The squash faces the last leg of the trip: vertical runs land from above or below.
  const a = route[route.length - 2]
  const b = route[route.length - 1]
  let horizontal = false
  let forward = true
  if (a && b) {
    horizontal = a.y === b.y && a.x !== b.x
    forward = horizontal ? b.x > a.x : b.y >= a.y
  }
  const ready = host !== undefined && route.length > 0

  return (
    <motion.span
      ref={self}
      aria-hidden
      data-slot="tree-marker"
      className="pointer-events-none absolute top-0 left-0 z-[1]"
      style={{
        x: bx,
        y: by,
        width: geometry.ball,
        height: geometry.ball,
        marginLeft: -geometry.ball / 2,
        marginTop: -geometry.ball / 2,
      }}
      initial={false}
      animate={{ opacity: ready ? 1 : 0 }}
      transition={m.fade}
    >
      {/* Travel stretch: longer along the guide while it rolls. */}
      <motion.span className="absolute inset-0" style={{ scaleX: stretchX, scaleY: stretchY }}>
        {/* Wall squash: flattens against the row it lands on, from the side it arrives. */}
        <motion.span
          className="absolute inset-0"
          style={
            horizontal
              ? { scaleX: ball.wallAlong, scaleY: ball.wallAcross, originX: forward ? 1 : 0 }
              : { scaleY: ball.wallAlong, scaleX: ball.wallAcross, originY: forward ? 1 : 0 }
          }
        >
          {/* Charge stretch: grows from where it rests toward the pressed row. */}
          <motion.span
            className="absolute inset-0 rounded-full bg-primary shadow-[0_1px_3px_0_color-mix(in_oklch,var(--primary)_45%,transparent),0_0_0_0.5px_color-mix(in_oklch,var(--primary)_80%,black),inset_0_1px_0_0_rgb(255_255_255/0.45),0_0_0_3px_var(--background)]"
            style={{ originY: ball.anchor }}
            initial={false}
            animate={ballScale(ball.chargePose, "y")}
            transition={m.springSmall}
          />
        </motion.span>
      </motion.span>
    </motion.span>
  )
}

/* -------------------------------------------------------------------------------------------------
 * TreeGuide: the line of one row in its branch
 * -----------------------------------------------------------------------------------------------*/

export interface TreeGuideProps extends ComponentProps<"svg"> {
  /** Last child: the line stops at the row's centre. */
  last?: boolean
  /** First root node: the line starts at the row's centre. */
  first?: boolean
  /** Position among its siblings: the trace waits one stagger step per index. */
  index?: number
}

/**
 * The guide line drawn beside a row, under its parent's chevron. Rendered by `TreeItem`;
 * exported for custom rows. When its branch opens it traces downward (`pathLength`) one
 * stagger step after the row above, so the line reaches each child as it arrives.
 */
export function TreeGuide({
  last = false,
  first = false,
  index = 0,
  className,
  ...props
}: TreeGuideProps) {
  const { size, indent, m } = useTree()
  const beat = cascade(m, index)
  const { level } = use(ItemContext)
  const half = SIZES[size].row / 2
  return (
    <svg
      aria-hidden
      data-slot="tree-guide"
      className={cn("pointer-events-none absolute w-[2px] overflow-visible", className)}
      style={{
        left: guideX(size, indent)(level) - 1,
        // One px of overlap with the row above, so the dashed trace never leaves seams.
        top: first ? half : -1,
        height: last
          ? half - (first ? half : -1)
          : first
            ? `calc(100% - ${String(half)}px)`
            : "calc(100% + 1px)",
      }}
      {...props}
    >
      <motion.line
        x1="1"
        x2="1"
        y1="0"
        y2="100%"
        className="stroke-[color-mix(in_oklch,var(--border),var(--foreground)_38%)]"
        strokeWidth={1}
        // Reduced motion: the line appears whole, without tracing.
        variants={{
          closed: m.reduced
            ? { pathLength: 1, opacity: 0, transition: beat.exit.transition }
            : { pathLength: 0, transition: beat.exit.transition },
          open: { pathLength: 1, opacity: 1, transition: beat.transition },
        }}
      />
    </svg>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Default icons (files preset): a folder is a tabbed tile whose front flap opens
 * -----------------------------------------------------------------------------------------------*/

function FolderGlyph({ open, m }: { open: boolean; m: MotionTokens }) {
  // A tile with a tab (never a lone dot, which reads as a radio); opening tilts its front flap.
  return (
    <span aria-hidden className="relative block size-4 shrink-0">
      <span className="absolute top-[3px] left-px h-[4px] w-[7px] rounded-t-[2px] bg-[color-mix(in_oklch,var(--muted-foreground)_55%,transparent)]" />
      <span className="absolute top-[5px] left-px h-[9px] w-[14px] rounded-[2.5px] rounded-tl-none bg-[color-mix(in_oklch,var(--muted-foreground)_55%,transparent)] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.3)]" />
      <motion.span
        className="absolute top-[7px] left-[2px] h-[7px] w-[13px] origin-bottom rounded-[2px] bg-[color-mix(in_oklch,var(--muted-foreground)_30%,var(--background))] shadow-[inset_0_1px_0_0_rgb(255_255_255/0.4)]"
        initial={false}
        animate={
          open ? { opacity: 1, skewX: -14, scaleY: 0.86 } : { opacity: 0, skewX: 0, scaleY: 1 }
        }
        transition={m.springSmall}
      />
    </span>
  )
}

function FileGlyph() {
  return (
    <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
      <span className="block h-3 w-2.5 rounded-[2.5px] shadow-[inset_0_0_0_1.5px_color-mix(in_oklch,var(--muted-foreground)_70%,transparent)]" />
    </span>
  )
}

/* -------------------------------------------------------------------------------------------------
 * TreeItem
 * -----------------------------------------------------------------------------------------------*/

export interface TreeItemProps extends Omit<ComponentProps<"div">, "children"> {
  /** Unique id of the node. */
  value: string
  /** Row text (or, with `asChild`, the element that becomes the row, e.g. a link). */
  label: ReactNode
  /** Leading icon (`files` preset). Default: a folder tile or a file glyph. */
  icon?: ReactNode
  /** Right-aligned detail; hidden when the tree is narrower than 18rem. */
  meta?: ReactNode
  /** Child `TreeItem`s. */
  children?: ReactNode
  /** A branch without children yet (empty or lazy folder). */
  branch?: boolean
  /** Shows two muted placeholder rows inside the open branch. */
  loading?: boolean
  /** Focusable but never selected, opened or checked. */
  disabled?: boolean
  /** Renders `label` (a single element, e.g. `<a href>`) as the row. */
  asChild?: boolean
}

/** A node of the tree; nest `TreeItem`s inside it for its branch. */
export function TreeItem({
  value,
  label,
  icon,
  meta,
  children,
  branch,
  loading = false,
  disabled: disabledProp = false,
  asChild = false,
  className,
  onClick,
  onFocus,
  ...props
}: TreeItemProps) {
  const tree = useTree()
  const { m, idx, size, indent, look } = tree
  const { level, number: parentNumber } = use(ItemContext)
  const labelId = useId()
  const parent = idx.parent.get(value) ?? null
  const siblings = idx.kids.get(parent) ?? []
  const pos = siblings.indexOf(value) + 1
  const kids = idx.kids.get(value) ?? []
  const isBranch = idx.branch.has(value) || branch === true
  const open = isBranch && tree.expanded.has(value)
  const selected = tree.selected.has(value)
  // The lead's tile lights up when the ball reaches it; other selected rows are lit already.
  const lit = selected && (value !== tree.lead || tree.lit === value)
  const disabled = tree.disabled || disabledProp
  const number = parentNumber ? `${parentNumber}.${String(pos)}` : String(pos)
  const geometry = SIZES[size]
  const pad = tilePad(size, indent)
  const left = guideX(size, indent)(level) + geometry.gap
  const check = look.checks ? tree.checkState(value) : undefined

  const press = usePress<HTMLDivElement>({ disabled })
  const sinkBy = Math.min(m.values.squash, ROW_SINK_MAX)
  useLayoutEffect(() => {
    tree.setPressed(press.pressed ? value : null)
    // Only the pressed flag matters; setPressed is a stable state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [press.pressed, value])

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    onClick?.(event)
    if (event.defaultPrevented || disabled) return
    event.currentTarget.focus()
    const mode: SelectMode = event.shiftKey
      ? "range"
      : event.metaKey || event.ctrlKey
        ? "toggle"
        : "replace"
    tree.select(value, mode)
    // Checklist rows toggle their checkbox (the chevron opens them); other branches open.
    if (look.checks && mode === "replace") tree.toggleCheck(value)
    else if (isBranch && mode === "replace") tree.toggle(value)
  }

  const Row = asChild && isValidElement(label) ? Slot : "div"
  // An array, not a fragment: with `asChild` the Slot looks for `Slottable` among its children.
  const inner = [
    isBranch ? (
      <span
        key="chevron"
        aria-hidden
        data-slot="tree-item-chevron"
        className="flex shrink-0 items-center justify-center rounded-full text-muted-foreground"
        style={{ width: geometry.chevron, height: geometry.chevron }}
        onClick={(event) => {
          // The chevron only toggles: the row's click would also select.
          event.stopPropagation()
          if (!disabled) tree.toggle(value)
        }}
      >
        <motion.svg
          viewBox="0 0 16 16"
          className="size-3"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ rotate: open ? 90 : 0 }}
          transition={m.springSmall}
        >
          <path d="M6 3.5 10.5 8 6 12.5" />
        </motion.svg>
      </span>
    ) : (
      <span key="chevron" aria-hidden className="shrink-0" style={{ width: geometry.chevron }} />
    ),
    look.checks && check !== undefined && (
      // The wrapper only keeps the checkbox's click from also selecting the row.
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <span
        key="check"
        className="flex shrink-0"
        onClick={(event) => {
          event.stopPropagation()
        }}
      >
        <Checkbox
          size="sm"
          tabIndex={-1}
          aria-hidden
          checked={check}
          disabled={disabled}
          // A disabled box keeps a visible rim in both themes (the plain border fades in dark).
          className="disabled:[--checkbox-rim:color-mix(in_oklch,var(--border),var(--foreground)_28%)]"
          cascadeIndex={tree.cascadeFrom.get(value)}
          onCheckedChange={() => {
            tree.toggleCheck(value)
          }}
          temperament={m.temperament}
        />
      </span>
    ),
    look.icons && (
      <span key="icon" className="flex shrink-0">
        {icon ?? (isBranch ? <FolderGlyph open={open} m={m} /> : <FileGlyph />)}
      </span>
    ),
    look.numbers && (
      <span key="number" aria-hidden className="shrink-0 text-muted-foreground tabular-nums">
        {number}
      </span>
    ),
    asChild && isValidElement(label) ? (
      <Slottable key="label">{label}</Slottable>
    ) : (
      <span
        key="label"
        id={labelId}
        data-slot="tree-item-label"
        className="min-w-0 flex-1 truncate"
      >
        {label}
      </span>
    ),
    meta !== undefined && (
      <span
        key="meta"
        className="ml-auto hidden shrink-0 pl-2 text-xs text-muted-foreground tabular-nums @[18rem]:block"
      >
        {meta}
      </span>
    ),
  ]

  const groupKids = Children.toArray(children)
  const variants = cascade(m, pos - 1, { from: "above" })

  return (
    <motion.div
      role="treeitem"
      data-tree-id={value}
      aria-level={level}
      aria-setsize={siblings.length}
      aria-posinset={pos}
      aria-expanded={isBranch ? open : undefined}
      aria-selected={selected}
      aria-checked={check === undefined ? undefined : check === "indeterminate" ? "mixed" : check}
      aria-disabled={disabled || undefined}
      aria-busy={loading || undefined}
      aria-labelledby={asChild ? undefined : labelId}
      tabIndex={tree.tabStop === value ? 0 : -1}
      data-selected={selected || undefined}
      className={cn(
        "group/tree-item relative outline-none",
        "[&:focus-visible>[data-slot=tree-item-content]]:ring-[3px] [&:focus-visible>[data-slot=tree-item-content]]:ring-ring/50",
        className,
      )}
      variants={{
        closed: variants.exit,
        open: { ...variants.animate, transition: variants.transition },
      }}
      onFocus={(event: FocusEvent<HTMLDivElement>) => {
        onFocus?.(event)
        if (event.target === event.currentTarget) tree.setFocus(value)
      }}
      {...(props as ComponentProps<typeof motion.div>)}
    >
      {/* Root rows have no guide: lines only show where a branch hangs from its parent. */}
      {level > 1 && <TreeGuide last={pos === siblings.length} index={pos - 1} />}
      <Row
        data-slot="tree-item-content"
        {...press.handlers}
        onClick={handleClick}
        tabIndex={asChild ? -1 : undefined}
        className={cn(
          "relative z-[2] my-px mr-1 flex cursor-pointer items-center gap-2 rounded-[8px] pr-2 transition-[background-color,box-shadow,transform] ease-out select-none",
          "hover:bg-accent/70",
          lit &&
            "bg-[color-mix(in_oklch,var(--primary)_9%,var(--background))] font-medium shadow-[0_0_0_1px_color-mix(in_oklch,var(--primary)_22%,var(--border)),0_1px_2px_0_rgb(0_0_0/0.05),inset_0_1px_0_0_rgb(255_255_255/0.6)] hover:bg-[color-mix(in_oklch,var(--primary)_12%,var(--background))] dark:bg-[color-mix(in_oklch,var(--primary)_16%,var(--background))] dark:shadow-[0_0_0_1px_color-mix(in_oklch,var(--primary)_35%,var(--border)),0_1px_2px_0_rgb(0_0_0/0.3),inset_0_1px_0_0_rgb(255_255_255/0.06)]",
          disabled && "cursor-not-allowed text-muted-foreground hover:bg-transparent",
        )}
        style={{
          marginLeft: left,
          paddingLeft: pad,
          height: geometry.row - 2,
          transitionDuration: `${String(m.seconds(durations.micro))}s`,
          transform: press.pressed ? `scale(${String(1 - sinkBy)})` : undefined,
        }}
      >
        {inner}
      </Row>
      <ItemContext value={{ level: level + 1, number }}>
        <AnimatePresence initial={false}>
          {open && (groupKids.length > 0 || loading) && (
            <TreeGroup m={m} count={kids.length}>
              {loading ? (
                <Placeholder
                  left={guideX(size, indent)(level + 1) + geometry.gap}
                  row={geometry.row}
                />
              ) : (
                groupKids
              )}
            </TreeGroup>
          )}
        </AnimatePresence>
      </ItemContext>
    </motion.div>
  )
}

/** The open branch: a drawer pulled to its height, children cascading in from above. */
function TreeGroup({
  m,
  count,
  children,
}: {
  m: MotionTokens
  count: number
  children: ReactNode
}) {
  const [moving, setMoving] = useState(false)
  return (
    <motion.div
      role="group"
      data-slot="tree-group"
      initial="closed"
      animate="open"
      exit="closed"
      variants={{
        // Closing never bounces: the drawer is pushed shut on the calm spring.
        closed: { height: 0, transition: m.springCalm },
        open: { height: "auto", transition: reflow(m, { calm: count > LONG_BRANCH }) },
      }}
      onAnimationStart={() => {
        setMoving(true)
      }}
      onAnimationComplete={() => {
        setMoving(false)
      }}
      // Clip only while the drawer moves, so focus rings are never cut at rest.
      style={{ overflow: moving ? "hidden" : "visible" }}
    >
      {children}
    </motion.div>
  )
}

/** Muted pills where a lazy branch's children will arrive (no spinner). */
function Placeholder({ left, row }: { left: number; row: number }) {
  return (
    <div aria-hidden data-slot="tree-placeholder">
      {[0.5, 0.34].map((w) => (
        <div key={w} className="flex items-center" style={{ height: row, paddingLeft: left + 24 }}>
          <span
            className="block h-2 rounded-[4px] bg-muted"
            style={{ width: `${String(w * 100)}%` }}
          />
        </div>
      ))}
    </div>
  )
}
