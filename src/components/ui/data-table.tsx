"use client"

import {
  type Cell,
  type CellContext,
  type Column,
  type ColumnDef,
  columnFilteringFeature,
  columnVisibilityFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_arrIncludesSome,
  filterFn_equalsString,
  filterFn_includesString,
  globalFilteringFeature,
  type HeaderContext,
  type Row,
  type RowData,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  type Table,
  type TableOptions,
  tableFeatures,
  flexRender,
  useTable,
} from "@tanstack/react-table"
import * as DropdownMenu from "@radix-ui/react-dropdown-menu"
import {
  AnimatePresence,
  animate,
  motion,
  type MotionValue,
  useMotionValue,
  useTransform,
} from "motion/react"
import {
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { useShouldAnimate } from "@/hooks/use-should-animate"
import { ballScale, useBall } from "@/lib/ball"
import { cascade, sink, usePress } from "@/lib/beats"
import { durations, type MotionTokens, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { measureAlong, usePill } from "@/lib/pill"
import { cn } from "@/lib/utils"

/* -------------------------------------------------------------------------------------------------
 * Table instance
 * -----------------------------------------------------------------------------------------------*/

/** Per-column options read by the data table (`columnDef.meta`). */
export interface DataTableColumnMeta {
  /** Cell alignment; `end` for numbers (right-aligned, tabular). */
  align?: "start" | "end"
  /** Width of the skeleton placeholder of this column on first load, e.g. `"60%"`. */
  skeletonWidth?: string
  /** Hide the column when the table is narrower than this many px. */
  hideBelow?: number
  /** Label used in the cards layout and the Columns menu when the header is not a string. */
  label?: string
}

/**
 * The TanStack Table v9 features the data table drives: sorting, column filters, a global
 * search, selection, pagination and column visibility, with their row models. Pass them
 * as `features` if you create the instance with `useTable` yourself.
 */
export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  rowSelectionFeature,
  rowPaginationFeature,
  columnVisibilityFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
    datetime: sortFn_datetime,
    text: sortFn_text,
  },
  filterFns: {
    includesString: filterFn_includesString,
    equalsString: filterFn_equalsString,
    arrIncludesSome: filterFn_arrIncludesSome,
  },
  // A phantom type slot (stripped at runtime): it types `columnDef.meta` for this table.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  columnMeta: {} as DataTableColumnMeta,
})

export type DataTableFeatures = typeof dataTableFeatures

/** A table instance built with `dataTableFeatures` (`useDataTable` or `useTable`). */
export type DataTableInstance<TData extends RowData> = Omit<
  Table<DataTableFeatures, TData>,
  "store"
>

export type DataTableColumnDef<TData extends RowData> = ColumnDef<DataTableFeatures, TData>

export type DataTableOptions<TData extends RowData> = Omit<
  TableOptions<DataTableFeatures, TData>,
  "features" | "getRowId"
> & {
  /**
   * Stable id of a row (an invoice number, a database id). Required: rows animate by id,
   * and an index id would move the wrong rows after a sort.
   */
  getRowId: (row: TData, index: number) => string
}

/**
 * `useTable` with the data table's features and row models. All table state (sorting,
 * filters, selection, pagination) stays in the instance: control it with `state` and the
 * `on*Change` callbacks, or seed it with `initialState`.
 */
export function useDataTable<TData extends RowData>(options: DataTableOptions<TData>) {
  return useTable<DataTableFeatures, TData>({ features: dataTableFeatures, ...options })
}

/* -------------------------------------------------------------------------------------------------
 * Presets
 * -----------------------------------------------------------------------------------------------*/

const presets = {
  dense: { row: "h-8", cell: "px-3", text: "text-[13px]", zebra: false, cards: false },
  comfortable: { row: "h-11", cell: "px-4", text: "text-sm", zebra: true, cards: false },
  cards: { row: "h-11", cell: "px-4", text: "text-sm", zebra: false, cards: true },
} as const

export type DataTablePreset = keyof typeof presets

/* Sort ball diameter: big enough to carry a legible 8px arrow, small next to a 12px label. */
const BALL_SIZE = 14

/* The ball appears (first sort) growing from a dot: from 40% it reads as the same ball arriving. */
const BALL_ENTER_SCALE = 0.4

/*
 * The refetch bar sweeps once every four calm durations: slower than any movement around
 * it, so a long request reads as waiting, not as an alarm.
 */
const REFETCH_SWEEP_DURATIONS = 4

/* Announcements wait for the last change of a burst (typing in the search) before reading. */
const ANNOUNCE_DEBOUNCE_MS = 300

/* -------------------------------------------------------------------------------------------------
 * Context
 * -----------------------------------------------------------------------------------------------*/

interface DataTableContextValue {
  table: DataTableInstance<RowData>
  preset: DataTablePreset
  cards: boolean
  width: number
  calm: MotionTokens
  lively: MotionTokens
  disabled: boolean
  loading: boolean
  stickyHeader: boolean
  announce: (message: string) => void
}

const DataTableContext = createContext<DataTableContextValue | null>(null)

function useDataTableContext() {
  const context = useContext(DataTableContext)
  if (!context) throw new Error("DataTable parts must be used inside DataTable.Root")
  return context
}

function columnLabel(column: Column<DataTableFeatures, RowData>) {
  const header = column.columnDef.header
  return column.columnDef.meta?.label ?? (typeof header === "string" ? header : column.id)
}

/* -------------------------------------------------------------------------------------------------
 * Root
 * -----------------------------------------------------------------------------------------------*/

export interface DataTableRootProps<TData extends RowData> extends Omit<
  ComponentProps<"div">,
  "children"
> {
  /** TanStack table instance (`useDataTable`); all table state lives in it. */
  table: DataTableInstance<TData>
  /** Layout and density: `dense` (32px rows), `comfortable` (44px, zebra) or `cards`. */
  preset?: DataTablePreset
  /** Container width in px under which rows render as cards. `false` never collapses. */
  collapseBelow?: number | false
  /** Show skeleton rows on first load, a refetch bar when rows are present. */
  loading?: boolean
  /** Disables sorting, selection and the Columns menu. */
  disabled?: boolean
  /** The header stays at the top of the scroll container. */
  stickyHeader?: boolean
  /** Applies to the footer controls only: the table body is calm by rule. */
  temperament?: Temperament
  children?: ReactNode
}

function Root<TData extends RowData>({
  table,
  preset = "comfortable",
  collapseBelow = 480,
  loading = false,
  disabled = false,
  stickyHeader = true,
  temperament,
  className,
  children,
  ref,
  ...props
}: DataTableRootProps<TData>) {
  // Dense rule: tables never bounce, whatever the app's temperament.
  const calm = useMotionKit("calm")
  const lively = useMotionKit(temperament)
  const tileRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(Infinity)
  const [message, setMessage] = useState("")
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useLayoutEffect(() => {
    const node = tileRef.current
    if (!node) return
    const measure = () => {
      setWidth(node.clientWidth || Infinity)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(
    () => () => {
      clearTimeout(pending.current)
    },
    [],
  )

  const announce = useCallback((next: string) => {
    clearTimeout(pending.current)
    pending.current = setTimeout(() => {
      setMessage(next)
    }, ANNOUNCE_DEBOUNCE_MS)
  }, [])

  const cards = presets[preset].cards || (collapseBelow !== false && width < collapseBelow)

  return (
    <DataTableContext.Provider
      value={{
        table: table as DataTableInstance<RowData>,
        preset,
        cards,
        width,
        calm,
        lively,
        disabled,
        loading,
        stickyHeader,
        announce,
      }}
    >
      <div
        ref={(node) => {
          tileRef.current = node
          if (typeof ref === "function") ref(node)
          else if (ref) ref.current = node
        }}
        data-slot="data-table"
        data-preset={preset}
        data-layout={cards ? "cards" : "table"}
        className={cn(
          "relative isolate flex min-w-0 flex-col overflow-hidden rounded-2xl bg-card text-card-foreground",
          "shadow-[0_0_0_1px_var(--border),0_8px_24px_-12px_color-mix(in_srgb,var(--foreground)_6%,transparent),inset_0_1px_0_0_rgb(255_255_255/0.6)]",
          "dark:shadow-[0_0_0_1px_var(--border),0_8px_24px_-12px_rgb(0_0_0/0.5),inset_0_1px_0_0_rgb(255_255_255/0.06)]",
          className,
        )}
        {...props}
      >
        {children}
        <p role="status" aria-live="polite" className="sr-only">
          {message}
        </p>
      </div>
    </DataTableContext.Provider>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Toolbar
 * -----------------------------------------------------------------------------------------------*/

function Toolbar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="data-table-toolbar"
      className={cn(
        "flex flex-wrap items-center gap-2 px-3 py-3 shadow-[inset_0_-1px_0_var(--border)] sm:px-4",
        className,
      )}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * Columns menu
 * -----------------------------------------------------------------------------------------------*/

export interface DataTableColumnsMenuProps {
  /** Trigger label. */
  label?: string
  className?: string
}

function ColumnsMenu({ label = "Columns", className }: DataTableColumnsMenuProps) {
  const { table, disabled } = useDataTableContext()
  const columns = table.getAllLeafColumns().filter((column) => column.getCanHide())
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        disabled={disabled}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-sm font-medium text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      >
        <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none">
          <path
            d="M3 3.5h10M3 8h10M3 12.5h10"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        {label}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-44 rounded-xl bg-popover p-1 text-popover-foreground shadow-[0_0_0_1px_var(--border),0_12px_32px_-12px_rgb(0_0_0/0.25)]"
        >
          {columns.map((column) => (
            <DropdownMenu.CheckboxItem
              key={column.id}
              checked={column.getIsVisible()}
              onCheckedChange={(value) => {
                column.toggleVisibility(value)
              }}
              onSelect={(event) => {
                event.preventDefault()
              }}
              className="relative flex h-8 cursor-default items-center gap-2 rounded-[8px] pr-2 pl-8 text-sm outline-none select-none data-highlighted:bg-accent"
            >
              <DropdownMenu.ItemIndicator className="absolute left-2.5 grid size-4 place-items-center">
                <span className="size-2 rounded-full bg-primary" />
              </DropdownMenu.ItemIndicator>
              {columnLabel(column)}
            </DropdownMenu.CheckboxItem>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Sort header and ball
 * -----------------------------------------------------------------------------------------------*/

function SortButton({ column }: { column: Column<DataTableFeatures, RowData> }) {
  const { calm, disabled, announce } = useDataTableContext()
  const press = usePress<HTMLButtonElement>({ disabled })
  const sorted = column.getIsSorted()
  const align = column.columnDef.meta?.align ?? "start"
  const label = columnLabel(column)
  return (
    <motion.button
      type="button"
      disabled={disabled}
      data-sort-button={column.id}
      animate={sink(calm, press.pressed)}
      transition={calm.springSmall}
      {...press.handlers}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        const handler = column.getToggleSortingHandler()
        handler?.(event)
        const next = column.getNextSortingOrder()
        announce(next ? `Sorted by ${label}, ${next}ending` : "")
      }}
      className={cn(
        "group/sort inline-flex h-full w-full min-w-0 items-center gap-1.5 rounded-[6px] text-xs font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:text-muted-foreground",
        align === "end" && "flex-row-reverse",
        sorted && "text-foreground",
      )}
    >
      <span className="truncate">{label}</span>
      {/* The slot the ball rolls into; an arrow hint shows on hover when unsorted. */}
      <span
        data-sort-slot={column.id}
        aria-hidden
        className="relative grid size-3.5 shrink-0 place-items-center"
      >
        {!sorted && (
          <svg
            viewBox="0 0 12 12"
            className="size-3 opacity-0 transition-opacity group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100 [@media(hover:none)]:opacity-100"
            fill="none"
          >
            <path
              d="M6 9.5v-7M3.5 5 6 2.5 8.5 5"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
    </motion.button>
  )
}

/**
 * The one sort marker: a ball resting in the sorted header's slot. When the sort moves to
 * another column it rolls along the header row (calm, no bounce) and turns its arrow.
 */
function SortBall({ host }: { host: HTMLElement | null }) {
  const { table, calm } = useDataTableContext()
  const sorting = table.atoms.sorting.get()
  const first = sorting[0]
  const [geometry, setGeometry] = useState<{ x: number; y: number; travel: number } | null>(null)

  const columnId = first?.id
  const seated = useRef<string | undefined>(undefined)
  const jump = useRef(false)
  const placed = useRef("")
  const [resized, setResized] = useState(0)

  /*
   * Measured after every commit: sorting changes the cells, and with them the auto column
   * widths, so the slot can move without the table resizing. Layout offsets, not client
   * rects: a header sinking under the finger must not move the stop.
   */
  useLayoutEffect(() => {
    const table = host?.closest("table")
    if (!host || !table || !columnId) return
    const measure = () => {
      const slot = table.querySelector<HTMLElement>(`[data-sort-slot="${CSS.escape(columnId)}"]`)
      if (!slot) return
      // The ball's offset from the host that centres it in the slot, on one axis.
      const center = (axis: "x" | "y") => {
        const box = measureAlong(slot, table, axis)
        return (
          box.start - measureAlong(host, table, axis).start + (box.end - box.start - BALL_SIZE) / 2
        )
      }
      const next = { x: center("x"), y: center("y"), travel: table.scrollWidth }
      const key = JSON.stringify(next)
      if (placed.current === key) return
      // Only a change of sorted column rolls the ball; the first seat and a re-seat after a
      // resize or a column width change put it in place at once.
      jump.current = seated.current === undefined || seated.current === columnId
      seated.current = columnId
      placed.current = key
      setGeometry(next)
    }
    measure()
  })

  useLayoutEffect(() => {
    const table = host?.closest("table")
    if (!table) return
    const observer = new ResizeObserver(() => {
      setResized((count) => count + 1)
    })
    observer.observe(table)
    return () => {
      observer.disconnect()
    }
  }, [host])

  const ball = useBall({
    target: geometry?.x ?? 0,
    travel: geometry?.travel ?? 1,
    size: BALL_SIZE,
    motion: calm,
    transition: calm.springCalm,
    squashOn: "stop",
  })

  const { raw } = ball
  useLayoutEffect(() => {
    if (geometry && jump.current) {
      raw.stop()
      raw.set(geometry.x)
    }
  }, [geometry, raw, resized])

  if (!geometry || !first) return null
  return (
    <motion.span
      aria-hidden
      data-slot="data-table-sort-ball"
      className="pointer-events-none absolute top-0 left-0 z-10"
      style={{ x: ball.position, y: geometry.y }}
      initial={{ opacity: 0, scale: BALL_ENTER_SCALE }}
      animate={{ opacity: 1, scale: 1 }}
      transition={calm.tween}
    >
      <motion.span
        className="block"
        style={{
          scaleX: ball.wallAlong,
          scaleY: ball.wallAcross,
          originX: ball.wall,
        }}
      >
        <motion.span
          className="grid place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_0_0_1px_color-mix(in_srgb,var(--primary),black_12%),0_2px_6px_-1px_color-mix(in_srgb,var(--primary)_45%,transparent),inset_0_1px_0_0_rgb(255_255_255/0.3)]"
          style={{ width: BALL_SIZE, height: BALL_SIZE }}
          animate={ballScale(ball.chargePose, "x")}
          transition={calm.springSmall}
        >
          {/* Ascending points up; descending turns the arrow half over, on arrival. */}
          <motion.svg
            viewBox="0 0 12 12"
            className="size-2.5"
            fill="none"
            animate={{ rotate: first.desc ? 180 : 0 }}
            transition={calm.reduced ? calm.fade : calm.springCalm}
          >
            <path
              d="M6 9.5v-7M3.5 5 6 2.5 8.5 5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </motion.svg>
        </motion.span>
      </motion.span>
    </motion.span>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Selection rail
 * -----------------------------------------------------------------------------------------------*/

interface Run {
  key: string
  x: number
  start: number
  end: number
}

function RailRun({
  run,
  motion: tokens,
  appear,
}: {
  run: Run
  motion: MotionTokens
  /** Grow in on a new selection; after a reflow the run is simply back in place. */
  appear: boolean
}) {
  const pill = usePill({
    start: run.start,
    end: run.end,
    motion: tokens,
    transition: tokens.springCalm,
  })
  return (
    <motion.span
      aria-hidden
      data-slot="data-table-rail"
      className="pointer-events-none absolute top-0 z-20 w-[3px] rounded-[1.5px] bg-primary"
      style={{ left: run.x, y: pill.position, height: pill.size }}
      initial={appear ? { opacity: 0, scaleX: 0 } : false}
      animate={{ opacity: 1, scaleX: 1 }}
      // A run leaves with its rows, in the same frame.
      exit={{ opacity: 0, transition: { duration: 0 } }}
      transition={tokens.tween}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * Refetch bar
 * -----------------------------------------------------------------------------------------------*/

/** Thin indeterminate bar while rows refetch; still off screen, in hidden tabs and reduced. */
function RefetchBar({ motion: tokens }: { motion: MotionTokens }) {
  const ref = useRef<HTMLDivElement>(null)
  const { shouldAnimate: sweep } = useShouldAnimate(ref)
  return (
    <div
      ref={ref}
      aria-hidden
      data-slot="data-table-refetch"
      className="pointer-events-none absolute inset-x-0 top-0 z-30 h-0.5 overflow-hidden bg-primary/15"
    >
      <motion.div
        className="h-full w-1/3 rounded-full bg-primary"
        initial={{ x: "100%" }}
        animate={sweep ? { x: ["-100%", "300%"] } : { x: "100%" }}
        transition={
          sweep
            ? {
                duration: tokens.seconds(tokens.values.duration * REFETCH_SWEEP_DURATIONS),
                repeat: Infinity,
                ease: "easeInOut",
              }
            : tokens.fade
        }
      />
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Content: the table itself
 * -----------------------------------------------------------------------------------------------*/

export interface DataTableContentProps extends Omit<ComponentProps<"div">, "children"> {
  /** Accessible name of the table (an sr-only caption). */
  label: string
  /** Shown when the table has no data at all. */
  empty?: ReactNode
  /** Shown when filters leave no rows. Default: "No results" and a Clear filters action. */
  emptyFiltered?: ReactNode
  /** Replaces the body; `true` shows the default message. */
  error?: ReactNode
  /** Retry action of the default error body. */
  onRetry?: () => void
  /** Skeleton rows on first load. Default: the page size, at most 10. */
  loadingRows?: number
  /** Row click and Enter on a focused row; makes rows focusable. */
  onRowActivate?: (row: Row<DataTableFeatures, RowData>) => void
  /** Above this many visible rows, re-sorts and filters apply without layout animation. */
  maxAnimatedRows?: number
  /** Extra classes per row. */
  rowClassName?: (row: Row<DataTableFeatures, RowData>) => string | undefined
}

const MIN_BODY_ROWS = 5

/* Leaving rows fade in the first 40% of the trip: gone before the rows that stay settle. */
const LEAVE_SHARE = 0.4

interface TripItem {
  row: Row<DataTableFeatures, RowData>
  /** Slot before the change, `null` when the row arrives (another page, a filter result). */
  from: number | null
  /** Slot after the change, `null` when the row left the page. */
  to: number | null
}

interface Trip {
  id: number
  items: TripItem[]
  /** Caused by a filter: the rows that stay wait for their copy instead of showing twice. */
  byFilter: boolean
  /**
   * Slots the copies span: the longer of the old and new body. Not `items.length`: a row that
   * leaves and one that arrives share a slot (a sort that changes the page holds both).
   */
  slots: number
}

interface BodyGeometry {
  /** Top of the first body row, in px from the content wrapper. */
  top: number
  /** Height of one body row. */
  row: number
  /** Column boxes, from the header cells (fixed table layout: every row shares them). */
  columns: Map<string, { x: number; width: number }>
}

/*
 * The trip ends once the spring is within 0.5% of its target: the last stretch of a calm
 * spring is sub-pixel, and waiting for it would hold the body open after the rows have landed.
 */
const TRIP_LANDED = 0.995

/*
 * Rows on the move start one after another, top first, across this share of the trip. Without
 * it every pair that swaps meets at the same instant (a reversed page meets all at once in the
 * middle of the body) and the rows underneath disappear for a frame or two; spread out, at most
 * a couple of rows overlap at any moment.
 */
const TRIP_STAGGER = 0.3

/** Where a copy sits on the trip and what lies under it: one entry per drawn row. */
interface TripPath {
  /** Slot at the start and at the end (equal for rows that leave or arrive). */
  from: number
  to: number
  /** Share of the trip the row waits before it moves. */
  delay: number
  /** Paint order: higher paints above (z-index, then document order). */
  paint: number
  /** The row's own fade: leavers fade out, arrivals fade in, stayers stay opaque. */
  fade: (v: number) => number
}

function tripSlot(path: TripPath, v: number) {
  const local = Math.min(1, Math.max(0, (v - path.delay) / (1 - path.delay)))
  return path.from + (path.to - path.from) * local
}

function tripPaths(items: TripItem[], selection: Record<string, boolean>): TripPath[] {
  const moving = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.from !== null && item.to !== null && item.to !== item.from)
    .sort((a, b) => (a.item.from ?? 0) - (b.item.from ?? 0))
  const rank = new Map(moving.map(({ index }, i) => [index, i]))
  const last = Math.max(moving.length - 1, 1)
  return items.map((item, index) => {
    const slot = item.from ?? item.to ?? 0
    const order = rank.get(index)
    const z = item.to === null ? 0 : selection[item.row.id] ? 2 : order !== undefined ? 1 : 0
    return {
      from: slot,
      to: item.to ?? slot,
      delay: order === undefined ? 0 : (TRIP_STAGGER * order) / last,
      paint: z * items.length + index,
      fade:
        item.to === null
          ? (v) => Math.max(0, 1 - v / LEAVE_SHARE)
          : item.from === null
            ? (v) => Math.min(1, Math.max(0, (v - LEAVE_SHARE) / (1 - LEAVE_SHARE)))
            : () => 1,
    }
  })
}

/*
 * How much light a copy keeps where paths cross. Its surface lets the rows under it through:
 * with `depth` the rows under it weighted by how much they overlap it, it is drawn at 1 / depth,
 * so k rows stacked on one slot each keep 1 / k of the light and none disappears (rows apart
 * overlap by 0 and stay opaque). Its text gives way to the rows passing over it and is gone by
 * half a row of cover, so two lines of text are never closer than half a row: no frame shows
 * rows squeezed together or text printed over text. It is back as soon as the passer moves on.
 */
function tripLight(paths: TripPath[], index: number, v: number, text: boolean) {
  const self = paths[index]
  if (!self) return 0
  const at = tripSlot(self, v)
  let depth = 1
  let cover = 0
  for (const other of paths) {
    const overlap = (1 - Math.abs(tripSlot(other, v) - at)) * other.fade(v)
    if (other === self || overlap <= 0) continue
    if (other.paint < self.paint) depth += overlap
    else cover = Math.max(cover, overlap)
  }
  return text ? self.fade(v) * Math.max(0, 1 - 2 * cover) ** 2 : self.fade(v) / depth
}

/**
 * The reflow, drawn on one calm spring by inert, aria-hidden copies while the real body (already
 * in its new order) waits hidden underneath: rows that stay glide to their new slot, rows that
 * leave fade where they were (first 40%), rows that arrive fade in at their slot afterwards
 * (the rest), so each row is drawn exactly once in every frame. Moving rows set off top first and
 * a copy passing over others lets them through, so no row disappears where paths cross. On
 * landing the real rows take over, pixel for pixel.
 */
function TripLayer({
  trip,
  geometry,
  motion: tokens,
  look,
  selection,
  renderCell,
  onDone,
}: {
  trip: Trip
  geometry: BodyGeometry
  motion: MotionTokens
  look: (typeof presets)[DataTablePreset]
  selection: Record<string, boolean>
  renderCell: (cell: Cell<DataTableFeatures, RowData>) => ReactNode
  onDone: () => void
}) {
  const progress = useMotionValue(0)
  // Fixed for the trip (the layer is keyed by it): selection changes mid-trip only retint.
  const [paths] = useState(() => tripPaths(trip.items, selection))
  useEffect(() => {
    let landed = false
    const land = () => {
      if (landed) return
      landed = true
      onDone()
    }
    const unsubscribe = progress.on("change", (v) => {
      if (v >= TRIP_LANDED) land()
    })
    const controls = animate(progress, 1, tokens.springCalm)
    void controls.then(land)
    return () => {
      unsubscribe()
      controls.stop()
    }
  }, [progress, tokens.springCalm, onDone])
  return (
    <div
      aria-hidden
      inert
      data-slot="data-table-reflow"
      className="pointer-events-none absolute inset-0 z-[5] overflow-hidden"
    >
      {trip.items.map((item, index) => (
        <TripRow
          key={item.row.id}
          item={item}
          index={index}
          paths={paths}
          geometry={geometry}
          progress={progress}
          look={look}
          selected={Boolean(selection[item.row.id])}
          renderCell={renderCell}
        />
      ))}
    </div>
  )
}

function TripRow({
  item,
  index,
  paths,
  geometry,
  progress,
  look,
  selected,
  renderCell,
}: {
  item: TripItem
  index: number
  paths: TripPath[]
  geometry: BodyGeometry
  progress: MotionValue<number>
  look: (typeof presets)[DataTablePreset]
  selected: boolean
  renderCell: (cell: Cell<DataTableFeatures, RowData>) => ReactNode
}) {
  const slot = item.from ?? item.to ?? 0
  const path = paths[index]
  const y = useTransform(progress, (v) =>
    path ? geometry.top + tripSlot(path, v) * geometry.row : 0,
  )
  const opacity = useTransform(progress, (v) => tripLight(paths, index, v, false))
  const text = useTransform(progress, (v) => tripLight(paths, index, v, true))
  const moving = item.from !== null && item.to !== null && item.to !== item.from
  return (
    <motion.div
      className={cn("absolute inset-x-0", look.text)}
      // Stacking: selected rows that stay ride on top (a rail is never seen beside a row that is
      // not selected), then the moving ones; rows that leave fade underneath everything.
      style={{
        // `top`, not a transform: ten absolutely placed strips lay out in no time, and a
        // transform would give each a fresh compositor layer that can paint blank on frame one.
        top: y,
        height: geometry.row,
        // The paint order the opacity reads, fixed for the trip.
        zIndex: path ? Math.floor(path.paint / paths.length) : 0,
      }}
    >
      {/* The surface (tint, lift, rail) lets crossed rows through; the text gives way apart. */}
      <motion.div
        data-moving={moving || undefined}
        data-selected={selected || undefined}
        className={cn(
          "absolute inset-0 bg-background shadow-[inset_0_-1px_0_var(--border)]",
          look.zebra &&
            slot % 2 === 1 &&
            "bg-[color-mix(in_srgb,var(--foreground)_2.5%,var(--background))]",
          // The rows on the move are lifted: a 3% tint and a soft shadow, above the still ones.
          "data-moving:bg-[color-mix(in_srgb,var(--foreground)_3%,var(--background))] data-moving:shadow-[inset_0_-1px_0_var(--border),0_2px_8px_-2px_color-mix(in_srgb,var(--foreground)_12%,transparent)]",
          "data-selected:bg-[color-mix(in_srgb,var(--primary)_6%,var(--background))]",
        )}
        style={{ opacity }}
      >
        {selected && <span className="absolute inset-y-0 left-0 w-[3px] bg-primary" />}
      </motion.div>
      <motion.div className="absolute inset-0" style={{ opacity: text }}>
        {item.row.getVisibleCells().map((cell) => {
          const box = geometry.columns.get(cell.column.id)
          if (!box) return null
          const meta = cell.column.columnDef.meta
          return (
            <div
              key={cell.id}
              className={cn(
                "absolute inset-y-0 flex min-w-0 items-center",
                look.cell,
                meta?.align === "end" && "justify-end text-right tabular-nums",
                cell.column.id === "select" && "pr-0",
              )}
              style={{ left: box.x, width: box.width }}
            >
              {renderCell(cell)}
            </div>
          )
        })}
      </motion.div>
    </motion.div>
  )
}

function Content({
  label,
  empty,
  emptyFiltered,
  error = false,
  onRetry,
  loadingRows,
  onRowActivate,
  maxAnimatedRows = 100,
  rowClassName,
  className,
  style,
  ...props
}: DataTableContentProps) {
  const { table, preset, cards, width, calm, loading, stickyHeader, announce, disabled } =
    useDataTableContext()
  const look = presets[preset]
  const wrapRef = useRef<HTMLDivElement>(null)
  const [headHost, setHeadHost] = useState<HTMLElement | null>(null)
  const rows = table.getRowModel().rows
  const selection = table.atoms.rowSelection.get()
  const filteredCount = table.getFilteredRowModel().rows.length
  const totalCount = table.getCoreRowModel().rows.length
  const animated = rows.length <= maxAnimatedRows
  const order = rows.map((row) => row.id).join("|")

  const filterKey = JSON.stringify([
    table.atoms.columnFilters.get(),
    table.atoms.globalFilter.get(),
  ])

  const travels = animated && !calm.reduced && !cards

  /*
   * On a new order: rows that arrive because of a filter (and on first view) cascade in;
   * rows brought by a sort or a page change are simply there. When the change can travel,
   * a copy of the old body (`TripLayer`) carries the eye from the old order to the new one.
   */
  // Body geometry for the travelling copies (measured below, after layout).
  const [geometry, setGeometry] = useState<BodyGeometry | null>(null)
  const [previous, setPrevious] = useState(() => ({ order, filterKey, rows }))
  const [arrival, setArrival] = useState<{ byFilter: boolean; order: Map<string, number> }>(
    // First view: the rows rise in once, one calm step apart.
    () => ({ byFilter: true, order: new Map(rows.map((row, i) => [row.id, i])) }),
  )
  const [trip, setTrip] = useState<Trip | null>(null)
  const [quietRail, setQuietRail] = useState(false)
  if (previous.order !== order) {
    const index = new Map(rows.map((row, i) => [row.id, i]))
    const before = new Set(previous.rows.map((row) => row.id))
    const arriving = new Map<string, number>()
    for (const row of rows) if (!before.has(row.id)) arriving.set(row.id, arriving.size)
    setArrival({ byFilter: previous.filterKey !== filterKey, order: arriving })
    setTrip(
      travels && geometry && previous.rows.length > 0 && rows.length > 0
        ? {
            id: (trip?.id ?? 0) + 1,
            items: [
              ...previous.rows.map((row, i) => ({ row, from: i, to: index.get(row.id) ?? null })),
              ...rows.flatMap((row, i) => (before.has(row.id) ? [] : [{ row, from: null, to: i }])),
            ],
            byFilter: previous.filterKey !== filterKey,
            slots: Math.max(previous.rows.length, rows.length),
          }
        : null,
    )
    setPrevious({ order, filterKey, rows })
  }
  // While a trip runs the copies draw every row; the real body waits hidden underneath.
  const hidden = trip !== null
  const endTrip = useCallback(() => {
    setTrip(null)
    setQuietRail(true)
  }, [])

  // Filter results are read out once the person stops typing.
  const [lastFiltered, setLastFiltered] = useState(filteredCount)
  if (lastFiltered !== filteredCount) {
    setLastFiltered(filteredCount)
    announce(`${filteredCount} result${filteredCount === 1 ? "" : "s"}`)
  }

  const visibleColumns = table.getVisibleLeafColumns().filter((column) => {
    const hideBelow = column.columnDef.meta?.hideBelow
    return hideBelow === undefined || width >= hideBelow
  })
  const visibleIds = new Set(visibleColumns.map((column) => column.id))

  // One rail per contiguous run of selected rows, keyed by its first row.
  const [runs, setRuns] = useState<Run[]>([])
  const selectedKey = rows.map((row) => (selection[row.id] ? "1" : "0")).join("")
  const [lastSelectedKey, setLastSelectedKey] = useState(selectedKey)
  if (lastSelectedKey !== selectedKey) {
    setLastSelectedKey(selectedKey)
    if (previous.order === order) setQuietRail(false)
  }
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const measure = () => {
      const next: Run[] = []
      let current: Run | null = null
      for (const row of rows) {
        const node = wrap.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(row.id)}"]`)
        if (!node || !selection[row.id]) {
          current = null
          continue
        }
        const along = measureAlong(node, wrap, "y")
        if (current) {
          current.end = along.end
        } else {
          current = { key: row.id, x: measureAlong(node, wrap, "x").start, ...along }
          next.push(current)
        }
      }
      setRuns(next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(wrap)
    return () => {
      observer.disconnect()
    }
    // Rows and selection are captured through their keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, selectedKey, cards])

  const pageSize = table.atoms.pagination.get().pageSize
  const skeletonCount = Math.min(loadingRows ?? pageSize, 10)
  const firstLoad = loading && totalCount === 0
  const filtered = totalCount > 0 && filteredCount === 0
  const headerGroup = table.getHeaderGroups().at(-1)
  const headers = headerGroup?.headers.filter((header) => visibleIds.has(header.column.id)) ?? []
  const colSpan = Math.max(headers.length, 1)

  const renderCell = useCallback(
    (cell: Cell<DataTableFeatures, RowData>, asCard = false) => (
      <span
        className={
          cell.column.id === "select"
            ? // No clipping wrapper: the checkbox halo and focus ring overflow its box.
              "flex items-center"
            : cn("block min-w-0 truncate", asCard && "text-sm")
        }
      >
        {flexRender(cell.column.columnDef.cell, cell.getContext())}
      </span>
    ),
    [],
  )

  // Body geometry for the travelling copies, measured from layout (transforms ignored).
  useLayoutEffect(() => {
    const measure = () => {
      const wrap = wrapRef.current
      const first = wrap?.querySelector<HTMLElement>("tbody > tr[data-row-id]")
      if (!wrap || !first || cards) return
      const columns = new Map<string, { x: number; width: number }>()
      for (const th of wrap.querySelectorAll<HTMLElement>("thead th[data-column-id]")) {
        const box = measureAlong(th, wrap, "x")
        columns.set(th.dataset.columnId ?? "", { x: box.start, width: box.end - box.start })
      }
      const top = measureAlong(first, wrap, "y").start
      const row = first.offsetHeight
      const key = JSON.stringify([top, row, [...columns]])
      if (geometryKey.current === key) return
      geometryKey.current = key
      setGeometry({ top, row, columns })
    }
    measure()
  })
  const geometryKey = useRef("")

  const message = (children: ReactNode) => (
    <tr>
      <td colSpan={colSpan} className="p-0">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={calm.fade}
          className="grid place-items-center px-4 py-10 text-center text-sm"
          style={{
            minHeight: `calc(${MIN_BODY_ROWS} * ${look.row === "h-8" ? "2rem" : "2.75rem"})`,
          }}
        >
          {children}
        </motion.div>
      </td>
    </tr>
  )

  let body: ReactNode
  if (error) {
    body = message(
      error === true ? (
        <div className="flex flex-col items-center gap-3">
          <p className="flex items-center gap-2 text-foreground">
            <span aria-hidden className="size-2 rounded-full bg-destructive" />
            The rows could not be loaded.
          </p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="h-9 rounded-[8px] px-4 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              Retry
            </button>
          )}
        </div>
      ) : (
        error
      ),
    )
  } else if (firstLoad) {
    body = Array.from({ length: skeletonCount }, (_, i) => (
      <tr key={`skeleton-${i}`} className={cn(look.row, "shadow-[inset_0_-1px_0_var(--border)]")}>
        {headers.map((header) => (
          <td key={header.id} className={look.cell}>
            {header.column.id !== "select" && (
              <Skeleton
                shape="line"
                temperament="calm"
                className={cn("h-3", header.column.columnDef.meta?.align === "end" && "ml-auto")}
                style={{ width: header.column.columnDef.meta?.skeletonWidth ?? "60%" }}
              />
            )}
          </td>
        ))}
      </tr>
    ))
  } else if (filtered) {
    body = message(
      emptyFiltered ?? (
        <div className="flex flex-col items-center gap-3">
          <p className="text-foreground">No results</p>
          <button
            type="button"
            onClick={() => {
              table.resetColumnFilters()
              table.resetGlobalFilter()
            }}
            className="h-9 rounded-[8px] px-4 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Clear filters
          </button>
        </div>
      ),
    )
  } else if (totalCount === 0) {
    body = message(empty ?? <p className="text-muted-foreground">Nothing here yet.</p>)
  } else {
    body = (
      <>
        {rows.map((row) => {
          const selected = Boolean(selection[row.id])
          // Filter results and the first view cascade in from the first frame; rows brought
          // by a sort or a page change are simply there, so no slot is ever blank.
          const enter = cascade(calm, arrival.order.get(row.id) ?? 0, { after: 0 })
          return (
            <motion.tr
              key={row.id}
              data-row-id={row.id}
              data-selected={selected || undefined}
              data-checkbox-row
              data-waiting={hidden || undefined}
              // Reduced motion: rows take their final place at once; only opacity changes.
              transition={{
                opacity: enter.transition,
                y: calm.reduced ? { duration: 0 } : enter.transition,
              }}
              // Rows a trip brings are drawn by the trip; only the first view (and changes that
              // do not travel) cascade the real rows in.
              initial={
                arrival.byFilter && arrival.order.has(row.id) && !trip ? enter.initial : false
              }
              animate={enter.animate}
              style={{ transitionDuration: `${calm.seconds(durations.micro)}s` }}
              tabIndex={onRowActivate ? 0 : undefined}
              onClick={
                onRowActivate
                  ? () => {
                      onRowActivate(row)
                    }
                  : undefined
              }
              onKeyDown={
                onRowActivate
                  ? (event: KeyboardEvent<HTMLTableRowElement>) => {
                      if (event.key === "Enter" && event.target === event.currentTarget) {
                        onRowActivate(row)
                      }
                    }
                  : undefined
              }
              className={cn(
                "relative bg-background transition-colors outline-none",
                "focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
                cards
                  ? "mb-2 grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl p-3 pl-4 shadow-[0_0_0_1px_var(--border),0_1px_2px_0_rgb(0_0_0/0.04)] last:mb-0"
                  : cn(look.row, "shadow-[inset_0_-1px_0_var(--border)] last:shadow-none"),
                /*
                 * Opaque tints, mixed from foreground onto the background so they read in any
                 * theme (muted sits too close to background in many). Zebra 2.5%, hover 6%,
                 * selected primary 6%; the travelling copies (TripRow) use the same tints.
                 */
                !cards &&
                  look.zebra &&
                  "even:bg-[color-mix(in_srgb,var(--foreground)_2.5%,var(--background))]",
                // A disabled table keeps its rows legible but gives no hover feedback.
                !disabled &&
                  "hover:bg-[color-mix(in_srgb,var(--foreground)_6%,var(--background))] active:bg-[color-mix(in_srgb,var(--foreground)_6%,var(--background))] [@media(hover:none)]:hover:bg-background",
                "data-selected:bg-[color-mix(in_srgb,var(--primary)_6%,var(--background))] data-selected:hover:bg-[color-mix(in_srgb,var(--primary)_6%,color-mix(in_srgb,var(--foreground)_6%,var(--background)))]",
                "data-waiting:invisible",
                onRowActivate && "cursor-pointer",
                rowClassName?.(row),
              )}
            >
              {row
                .getVisibleCells()
                .filter((cell) => visibleIds.has(cell.column.id))
                .map((cell) => {
                  const meta = cell.column.columnDef.meta
                  const isSelect = cell.column.id === "select"
                  return (
                    <td
                      key={cell.id}
                      className={cn(
                        cards
                          ? ["min-w-0", isSelect ? "col-span-2 -mb-1" : "flex flex-col gap-0.5"]
                          : [look.cell, "align-middle", isSelect && "w-10 pr-0"],
                        meta?.align === "end" && [cards && "items-end", "text-right tabular-nums"],
                      )}
                    >
                      {cards && !isSelect && (
                        <span className="text-xs text-muted-foreground">
                          {columnLabel(cell.column)}
                        </span>
                      )}
                      {renderCell(cell, cards)}
                    </td>
                  )
                })}
            </motion.tr>
          )
        })}
      </>
    )
  }

  return (
    <div
      ref={wrapRef}
      data-slot="data-table-content"
      className={cn("relative min-w-0", cards ? "overflow-hidden" : "overflow-x-auto", className)}
      {...props}
      style={{
        // The body keeps the old height while the copies travel (a filter shortens the page
        // under them), then closes on the calm duration once they have landed. Never taller
        // than the slots the copies use: the footer stays put during a sort.
        minHeight: trip && geometry ? geometry.top + trip.slots * geometry.row : 0,
        // Holding is instant; only the release is animated.
        transition: trip ? "none" : `min-height ${calm.seconds(calm.values.duration)}s ease-out`,
        ...style,
      }}
    >
      {loading && !firstLoad && <RefetchBar motion={calm} />}
      <table
        aria-busy={loading || undefined}
        className={cn(
          // Fixed layout: columns keep their x whatever the cells hold (skeleton, sort, filter).
          "relative w-full border-separate border-spacing-0",
          !cards && "table-fixed",
          look.text,
          cards && "block p-1",
        )}
      >
        <caption className="sr-only">{label}</caption>
        <thead className={cn(cards && "block")}>
          <tr
            className={
              cards
                ? "flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2"
                : "bg-muted/50 shadow-[inset_0_-1px_0_var(--border)]"
            }
          >
            {headers.map((header, index) => {
              const column = header.column
              const sorted = column.getIsSorted()
              const align = column.columnDef.meta?.align
              return (
                <th
                  key={header.id}
                  ref={index === 0 ? setHeadHost : undefined}
                  data-column-id={column.id}
                  scope="col"
                  aria-sort={
                    column.getCanSort() ? (sorted ? `${sorted}ending` : "none") : undefined
                  }
                  className={cn(
                    "text-left font-medium whitespace-nowrap",
                    cards
                      ? ["block h-8", !column.getCanSort() && column.id !== "select" && "sr-only"]
                      : [
                          look.row,
                          look.cell,
                          "bg-muted/50",
                          stickyHeader && "sticky top-0 z-10",
                          align === "end" && "text-right",
                          column.id === "select" && "w-10 pr-0",
                        ],
                    // The first header hosts the sort ball: it paints above the other (sticky) headers.
                    index === 0 && (stickyHeader && !cards ? "z-20" : "relative z-20"),
                  )}
                >
                  {header.isPlaceholder ? null : column.getCanSort() ? (
                    <SortButton column={column} />
                  ) : (
                    <span className="inline-flex h-full items-center text-xs font-medium text-muted-foreground">
                      {flexRender(column.columnDef.header, header.getContext())}
                    </span>
                  )}
                  {index === 0 && <SortBall host={headHost} />}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody className={cn(cards && "block", "relative")}>{body}</tbody>
      </table>
      {trip && geometry && (
        <TripLayer
          key={trip.id}
          trip={trip}
          geometry={geometry}
          motion={calm}
          look={look}
          selection={selection}
          renderCell={renderCell}
          onDone={endTrip}
        />
      )}
      {/* While the copies travel they carry the rail themselves; it returns in place after. */}
      {!trip && (
        <AnimatePresence>
          {runs.map((run) => (
            <RailRun key={`${run.key}:${run.start}`} run={run} motion={calm} appear={!quietRail} />
          ))}
        </AnimatePresence>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Footer and pagination
 * -----------------------------------------------------------------------------------------------*/

export interface DataTableFooterProps extends ComponentProps<"div"> {
  /** Text of the selection count. */
  selectionLabel?: (count: number, total: number) => string
}

function Footer({
  selectionLabel = (count) => (count === 0 ? "None selected" : `${count} selected`),
  className,
  children,
  ...props
}: DataTableFooterProps) {
  const { table, calm, announce } = useDataTableContext()
  const count = Object.keys(table.atoms.rowSelection.get()).length
  const total = table.getFilteredRowModel().rows.length
  const [lastCount, setLastCount] = useState(count)
  const [direction, setDirection] = useState<1 | -1>(1)
  if (lastCount !== count) {
    setDirection(count > lastCount ? 1 : -1)
    setLastCount(count)
    announce(`${count} row${count === 1 ? "" : "s"} selected`)
  }
  const text = selectionLabel(count, total)
  const away = (side: number) =>
    calm.reduced ? { opacity: 0 } : { y: `${side * 100}%`, opacity: 0 }
  return (
    <div
      data-slot="data-table-footer"
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 shadow-[inset_0_1px_0_var(--border)] sm:px-4",
        className,
      )}
      {...props}
    >
      {/* The count rolls: the old number leaves the way the new one comes from. */}
      <span className="relative inline-flex h-5 overflow-hidden text-sm text-muted-foreground tabular-nums">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={text}
            initial={away(direction)}
            animate={{ y: 0, opacity: 1 }}
            exit={away(-direction)}
            transition={calm.reduced ? calm.fade : calm.springCalm}
            className="block whitespace-nowrap"
          >
            {text}
          </motion.span>
        </AnimatePresence>
      </span>
      {children}
    </div>
  )
}

function PageButton({
  direction,
  disabled,
  onClick,
}: {
  direction: "previous" | "next"
  disabled: boolean
  onClick: () => void
}) {
  const { lively, disabled: tableDisabled } = useDataTableContext()
  disabled = disabled || tableDisabled
  const press = usePress<HTMLButtonElement>({ disabled })
  const previous = direction === "previous"
  return (
    <motion.button
      type="button"
      aria-label={previous ? "Previous page" : "Next page"}
      disabled={disabled}
      onClick={onClick}
      animate={sink(lively, press.pressed)}
      transition={lively.springSmall}
      {...press.handlers}
      className="grid size-8 place-items-center rounded-[8px] text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
    >
      <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none">
        <path
          d={previous ? "M10 3.5 5.5 8l4.5 4.5" : "M6 3.5 10.5 8 6 12.5"}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </motion.button>
  )
}

/** Page range and previous/next, wired to the table's pagination state. */
function Pagination({ className, ...props }: ComponentProps<"nav">) {
  const { table } = useDataTableContext()
  const { pageIndex, pageSize } = table.atoms.pagination.get()
  const total = table.getFilteredRowModel().rows.length
  const from = total === 0 ? 0 : pageIndex * pageSize + 1
  const to = Math.min(total, (pageIndex + 1) * pageSize)
  return (
    <nav
      aria-label="Pagination"
      data-slot="data-table-pagination"
      className={cn("flex items-center gap-1", className)}
      {...props}
    >
      <span className="mr-1 text-sm text-muted-foreground tabular-nums">
        {from}–{to} of {total}
      </span>
      <PageButton
        direction="previous"
        disabled={!table.getCanPreviousPage()}
        onClick={() => {
          table.previousPage()
        }}
      />
      <PageButton
        direction="next"
        disabled={!table.getCanNextPage()}
        onClick={() => {
          table.nextPage()
        }}
      />
    </nav>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Selection column
 * -----------------------------------------------------------------------------------------------*/

/* The last row toggled per table, for Shift+click and Shift+Space range selection. */
const lastToggled = new WeakMap<object, string>()

/* What both selection checkboxes share; Escape clears the selection. */
const selectionBox = (table: Table<DataTableFeatures, RowData>) =>
  ({
    size: "sm",
    temperament: "calm",
    className: "align-middle",
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Escape") table.resetRowSelection()
    },
  }) as const

function SelectAll({ table }: HeaderContext<DataTableFeatures, RowData>) {
  const { disabled } = useDataTableContext()
  const all = table.getIsAllPageRowsSelected()
  const some = table.getIsSomePageRowsSelected()
  return (
    <Checkbox
      {...selectionBox(table)}
      aria-label="Select all rows on this page"
      disabled={disabled}
      checked={all || (some && "indeterminate")}
      onCheckedChange={(value) => {
        table.toggleAllPageRowsSelected(value === true)
      }}
    />
  )
}

function SelectRow({ row, table }: CellContext<DataTableFeatures, RowData>) {
  const { disabled } = useDataTableContext()
  /** Shift: toggles the range from the last toggled row (true when it did). */
  const select = (event: { shiftKey: boolean }) => {
    const last = lastToggled.get(table)
    lastToggled.set(table, row.id)
    if (!event.shiftKey || last === undefined) return false
    const rows = table.getRowModel().rows
    const a = rows.findIndex((candidate) => candidate.id === last)
    const b = rows.findIndex((candidate) => candidate.id === row.id)
    if (a < 0 || b < 0) return false
    const value = !row.getIsSelected()
    for (const candidate of rows.slice(Math.min(a, b), Math.max(a, b) + 1)) {
      if (candidate.getCanSelect()) candidate.toggleSelected(value)
    }
    return true
  }
  return (
    <Checkbox
      {...selectionBox(table)}
      aria-label={`Select row ${row.id}`}
      disabled={disabled || !row.getCanSelect()}
      checked={row.getIsSelected()}
      onClick={(event) => {
        if (select(event)) event.preventDefault()
      }}
      onCheckedChange={(value) => {
        row.toggleSelected(value === true)
      }}
    />
  )
}

/** A leading column with a select-all checkbox in the header and one per row. */
export function selectionColumn<TData extends RowData>(): DataTableColumnDef<TData> {
  return {
    id: "select",
    header: SelectAll,
    cell: SelectRow,
    enableSorting: false,
    enableHiding: false,
    meta: { label: "Select" },
  } as DataTableColumnDef<TData>
}

/* -------------------------------------------------------------------------------------------------
 * Export
 * -----------------------------------------------------------------------------------------------*/

/**
 * A TanStack Table v9 instance rendered as a calm, animated back-office table: rows reflow
 * on sort, the sort marker is a ball that rolls between headers, adjacent selected rows
 * share one rail and filter results cascade in.
 */
export const DataTable = {
  Root,
  Toolbar,
  ColumnsMenu,
  Content,
  Footer,
  Pagination,
}
