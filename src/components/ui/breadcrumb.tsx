"use client"

import * as DropdownMenu from "@radix-ui/react-dropdown-menu"
import {
  animate,
  AnimatePresence,
  motion,
  type Transition,
  useMotionValue,
  usePresence,
  useTransform,
} from "motion/react"
import {
  type ComponentProps,
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { type Ball, useBall } from "@/lib/ball"
import { cascade, sink, usePress } from "@/lib/beats"
import { durations, type MotionTokens, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/** A spread on purpose: the shadcn CLI rewrites a literal `asChild` for Base UI projects. */
const slotted = { asChild: true } as const

/* -------------------------------------------------------------------------------------------------
 * Types
 * -----------------------------------------------------------------------------------------------*/

export interface BreadcrumbItem {
  /** Stable id: a crumb keeps its identity (and does not replay its unfold) while it stays in the path. */
  id: string
  /** Visible label. Strings also become the link's `title` when truncated. */
  label: ReactNode
  /** Link target. Without it (and not the last item) the crumb is a plain, non-focusable level. */
  href?: string
  /** Small icon before the label (16 px box, `aria-hidden` is up to you). */
  icon?: ReactNode
  /** The record's name is still loading: a muted pill stands in. Set `false` when it arrives: the label fades in. */
  loading?: boolean
  /**
   * The other items at this level (this one included): a chevron next to the crumb opens
   * them as a switcher menu, this one marked. Jump to a sibling without going up first.
   */
  siblings?: BreadcrumbItem[]
}

/** Props a custom link (e.g. `next/link`) receives from `renderLink`. Spread them all. */
export interface BreadcrumbLinkProps {
  href: string
  className: string
  title?: string
  "aria-label"?: string
  /** Set on the current item of a sibling switcher. */
  "aria-current"?: "page"
  onClick: (event: MouseEvent<HTMLAnchorElement>) => void
  children: ReactNode
}

export type BreadcrumbSize = "sm" | "md"

export interface BreadcrumbProps extends Omit<ComponentProps<"nav">, "children"> {
  /** The path, root first. The last item is the current page. Pushing or popping items plays the unfold. */
  items: BreadcrumbItem[]
  /** Renders a crumb's link (pass `next/link` here). Must forward its ref for the "…" menu. */
  renderLink?: (item: BreadcrumbItem, props: BreadcrumbLinkProps) => ReactNode
  /** Separator shape: a small ball (default), a chevron, or any static node. */
  separator?: "ball" | "chevron" | ReactElement
  /** `sm` for toolbars and dialog headers, `md` (default) for page headers. */
  size?: BreadcrumbSize
  /** Beyond this many items the middle crumbs collapse into "…" (only when two or more levels would hide). Default 4. */
  maxItems?: number
  /** Crumbs kept before "…". Default 1. */
  itemsBeforeCollapse?: number
  /** Crumbs kept after "…", the current page included. Default 2. */
  itemsAfterCollapse?: number
  /** Truncation width of each label (CSS length). Default `12rem`. */
  maxLabelWidth?: string
  /** Called on a crumb click before the link's default action; `preventDefault()` cancels it. */
  onNavigate?: (item: BreadcrumbItem, event: MouseEvent<HTMLAnchorElement>) => void
  /** Passed to the Radix menu content of the "…" crumb (`align`, `sideOffset`, ...). */
  collapsedMenuProps?: Partial<
    Omit<DropdownMenu.DropdownMenuContentProps, "asChild" | "forceMount">
  >
  /** Accessible name of the "…" button for `count` hidden levels. */
  collapsedLabel?: (count: number) => string

  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/* -------------------------------------------------------------------------------------------------
 * Geometry and motion constants
 * -----------------------------------------------------------------------------------------------*/

const SIZES = {
  sm: { crumb: "h-6 px-1.5 text-xs gap-1", ball: 4, gap: "mx-1", ellipsis: "size-6" },
  md: { crumb: "h-7 px-2 text-sm gap-1.5", ball: 5, gap: "mx-1.5", ellipsis: "size-7" },
} as const

/*
 * The separator's nod toward the hovered crumb, in px: a nod, not a trip. At calm it is
 * 1 px so the beat never vanishes; playful leans a touch further.
 */
const NOD_PX: Record<Temperament, number> = { calm: 2, lively: 4, playful: 5 }

/* The chevron separator nods by turning toward the crumb instead of rolling (degrees). */
const CHEVRON_NOD = 10

/* A hovered crumb lifts by one pixel: enough to read as "this one", never as a jump. */
const LIFT_PX = 1

/*
 * Unfold choreography on a 0-1 progress: the crumb grows from a ball-sized circle at its
 * leading edge and its label is uncovered by that edge; an arriving current page pops its
 * separator ball in the first quarter. Leaving, the whole entry is gone in the first 20%
 * of the fold.
 */
const SEPARATOR_SHARE = 0.25
const LABEL_OUT_FROM = 0.8

/*
 * The leading edge of the unfold (the clip or the row's own width, whichever is shorter)
 * is a soft mask over the label (px): a glyph is faded by the edge that uncovers it, never
 * sliced.
 */
const LABEL_EDGE_PX = 14

/*
 * A current page never shrinks below this many characters (+ the ellipsis): the ancestors
 * truncate first and the place you are stays readable at 320 px.
 */
const CURRENT_MIN_CHARS = 4

/* Collapsing a single level saves no space: "…" only stands in for two or more. */
const MIN_HIDDEN = 2

/* The "…" menu opens 6 px below its trigger (the menu radius' gap) from a 94% scale: a pop, not a zoom. */
const MENU_OFFSET_PX = 6
const MENU_FROM_SCALE = 0.94

/* A label's text, for the `title` of a truncated crumb and the switcher's name. */
function textOf(item: BreadcrumbItem) {
  return typeof item.label === "string" ? item.label : undefined
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
}

/* -------------------------------------------------------------------------------------------------
 * Separator
 * -----------------------------------------------------------------------------------------------*/

function BallSeparator({ ball, size }: { ball: Ball; size: number }) {
  return (
    <motion.span className="relative block" style={{ x: ball.position, width: size, height: size }}>
      <motion.span
        className="absolute inset-0 block"
        style={{
          scaleX: ball.wallAlong,
          scaleY: ball.wallAcross,
          originX: ball.wall === 1 ? 1 : 0,
        }}
      >
        <motion.span
          className="absolute inset-0 block rounded-full bg-muted-foreground/55 shadow-[inset_0_1px_#fff7]"
          style={{ originX: ball.anchor === 1 ? 1 : 0 }}
          /*
           * A 4-5 px ball needs its charge stretch squared to read at 1x: at lively the
           * pressed ball is about 1.5x wider than tall (the shared pose gives 1.26x).
           */
          animate={{ scaleX: ball.chargePose.along ** 2, scaleY: ball.chargePose.across }}
        />
      </motion.span>
    </motion.span>
  )
}

/** The chevron separator turns toward the crumb it nods to; the switcher's turns down, then up when open. */
function Chevron({ rotate, tokens }: { rotate: number; tokens: MotionTokens }) {
  return (
    <motion.svg
      viewBox="0 0 16 16"
      fill="none"
      className="block size-3.5 text-muted-foreground"
      animate={{ rotate }}
      transition={tokens.springSmall}
    >
      <path
        d="M6 3.5 10.5 8 6 12.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </motion.svg>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Entry: one li (separator + crumb or "…")
 * -----------------------------------------------------------------------------------------------*/

type Entry =
  { kind: "crumb"; item: BreadcrumbItem } | { kind: "ellipsis"; hidden: BreadcrumbItem[] }

interface EntryProps {
  entry: Entry
  first: boolean
  current: boolean
  size: BreadcrumbSize
  separator: BreadcrumbProps["separator"]
  tokens: MotionTokens
  live: RefObject<boolean>
  maxLabelWidth: string
  renderLink: NonNullable<BreadcrumbProps["renderLink"]>
  onNavigate: BreadcrumbProps["onNavigate"]
  collapsedMenuProps: BreadcrumbProps["collapsedMenuProps"]
  collapsedLabel: (count: number) => string
}

const PILL_FOCUS = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"

/** The unfold's spring: the temperament's duration, no bounce (a clip that bounces reads as a glitch). */
function unfoldTransition(tokens: MotionTokens): Transition {
  return { type: "spring", visualDuration: tokens.seconds(tokens.values.duration), bounce: 0 }
}

function clipAt(p: number, { width, height }: { width: number; height: number }, ball: number) {
  const w = ball + (width - ball) * p
  const h = ball + (height - ball) * p
  const top = (height - h) / 2
  return `inset(${top}px ${width - w}px ${top}px 0px round ${h / 2}px)`
}

function BreadcrumbEntry({
  entry,
  first,
  current,
  size,
  separator,
  tokens,
  live,
  maxLabelWidth,
  renderLink,
  onNavigate,
  collapsedMenuProps,
  collapsedLabel,
}: EntryProps) {
  const geometry = SIZES[size]
  const isEllipsis = entry.kind === "ellipsis"
  const item = entry.kind === "crumb" ? entry.item : undefined
  const interactive = isEllipsis || (!current && item?.href !== undefined)

  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const press = usePress<HTMLSpanElement>({
    disabled: !interactive,
    keys: isEllipsis ? [" ", "Enter"] : ["Enter"],
    onPointerLeave: () => {
      setHovered(false)
    },
    onBlur: () => {
      setFocused(false)
    },
  })
  const active = menuOpen || (interactive && (hovered || focused || press.pressed))

  const travel = tokens.reduced ? 0 : NOD_PX[tokens.temperament]
  const ball = useBall({
    target: active ? travel : 0,
    travel,
    size: geometry.ball,
    motion: tokens,
  })
  // The press is the charge: the ball squeezes while the crumb is held, then rolls on release.
  const { charge, release } = ball
  useEffect(() => {
    if (press.pressed) charge(1)
    else release()
  }, [press.pressed, charge, release])

  /*
   * Unfold / fold progress: 1 at rest, 0 is a ball at the crumb's leading edge. The same
   * value drives the li's width, so the row reflows in real layout (siblings never slide
   * over a crumb that is arriving or leaving) and the crumb's clip grows from the ball.
   */
  const progress = useMotionValue(1)
  // `row` is unmeasured (infinite) until an unfold starts: the edge is then past everything.
  const box = useRef({ width: 0, height: 0, row: Infinity, label: 0 })
  const leaving = useRef(false)
  const row = useRef<HTMLLIElement>(null)
  const surface = useRef<HTMLSpanElement>(null)
  const inner = useRef<HTMLSpanElement>(null)
  const labelBox = useRef<HTMLSpanElement>(null)
  // An arriving current page shows its pill from the first frame: its ball can pop first.
  const arrivedCurrent = useRef(current)
  const [isPresent, safeToRemove] = usePresence()
  const reduced = tokens.reduced
  // Between a ball and the full crumb (never at rest, never measured at zero).
  const unfolding = (p: number) => !reduced && p < 1 && box.current.width > 0
  const clipPath = useTransform(progress, (p) =>
    unfolding(p) ? clipAt(p, box.current, geometry.ball) : "none",
  )
  /*
   * The unfold's leading edge in the label's own box. The row's width is that edge: it is
   * always short of the clip by the separator and the ball, so it is the one that crops.
   */
  const labelEdge = (p: number) => box.current.row * p - box.current.label // no bounce: p >= 0
  /*
   * One ball per gap: an arriving link's separator grows only as its label is uncovered
   * (before that the row is empty space and the next crumb's ball stands alone); an
   * arriving current page pops its ball first, its pill is visible from the first frame. A
   * leaving entry fades out whole, separator included, so no orphan ball trails the new
   * current page.
   */
  const separatorScale = useTransform(progress, (p) => {
    if (reduced || leaving.current) return 1
    if (arrivedCurrent.current) return clamp01(p / SEPARATOR_SHARE)
    return clamp01(labelEdge(p) / LABEL_EDGE_PX)
  })
  // Reduced motion: the progress runs on the fade's timing, so it is the fade itself.
  const rowOpacity = useTransform(progress, (p) => {
    if (reduced) return p
    return leaving.current ? clamp01((p - LABEL_OUT_FROM) / (1 - LABEL_OUT_FROM)) : 1
  })
  // The leading edge fades the glyphs it crosses.
  const labelMask = useTransform(progress, (p) => {
    const edge = labelEdge(p)
    return unfolding(p)
      ? `linear-gradient(90deg,#000 ${edge - LABEL_EDGE_PX}px,#0000 ${edge}px)`
      : "none"
  })
  /*
   * `natural`: an arriving crumb is measured at its content width (the row may still be
   * full of the crumbs that are leaving at the same time); a leaving one at its drawn width.
   */
  const measure = (natural: boolean) => {
    const node = surface.current
    const li = row.current
    if (!node || !li) return
    const saved = li.style.cssText
    if (natural) li.style.cssText += "width:max-content;flex-shrink:0"
    // The row's fractional width: a rounded-down one would truncate the label by a hair.
    // Offsets: the li and the crumb's content are the positioned parents.
    box.current = {
      width: node.offsetWidth,
      height: node.offsetHeight,
      row: li.getBoundingClientRect().width,
      label: node.offsetLeft + (labelBox.current?.offsetLeft ?? 0),
    }
    li.style.cssText = saved
  }
  /*
   * The row's width is written by hand on every frame of the progress (and once before
   * paint when an arrival or a departure starts): a motion-value style would be applied a
   * frame late, and that frame would show an arriving crumb at full width, squeezing and
   * re-truncating its neighbours. While the row opens or closes its content keeps its
   * natural width, so labels never re-truncate; at rest every style is cleared.
   */
  const pin = (p: number) => {
    const li = row.current
    const content = inner.current
    if (!li || !content) return
    const rest = p >= 1 && !leaving.current
    li.style.width = rest ? "" : `${box.current.row * p}px`
    li.style.overflow = rest ? "" : "hidden"
    content.style.width = rest ? "" : `${box.current.row}px`
    content.style.flexShrink = rest ? "" : "0"
  }
  const transition = reduced ? tokens.fade : unfoldTransition(tokens)

  // Entries rendered with the breadcrumb (SSR, first paint) never animate in.
  useLayoutEffect(() => {
    if (!live.current) return
    measure(true)
    leaving.current = false
    progress.set(0)
    pin(0)
    const control = animate(progress, 1, { ...transition, onUpdate: pin })
    return () => {
      control.stop()
    }
    // Mount only: the unfold plays once per arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useLayoutEffect(() => {
    if (isPresent) return
    let cancelled = false
    /*
     * Measured once every layout effect of this commit has run (a microtask still lands
     * before paint): crumbs arriving in the same commit are pinned at zero width by then,
     * so this one is measured at the width it is drawn at, not squeezed by them.
     */
    queueMicrotask(() => {
      if (cancelled) return
      measure(false)
      pin(1)
      leaving.current = true
      void animate(progress, 0, { ...transition, onUpdate: pin }).then(() => {
        if (!cancelled) safeToRemove()
      })
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPresent])

  const handlers = {
    ...press.handlers,
    onPointerEnter: () => {
      setHovered(true)
    },
    onFocus: (event: FocusEvent<HTMLSpanElement>) => {
      setFocused(event.target.matches(":focus-visible"))
    },
  }

  const microTransition = { transitionDuration: `${tokens.seconds(durations.micro)}s` }
  /*
   * An entry holds at most one menu: the "…" levels, or a crumb's sibling switcher (the
   * current sibling marked). One Radix menu that pops and cascades its links.
   */
  const crumbMenu = (
    items: BreadcrumbItem[],
    label: string,
    trigger: ReactNode,
    triggerClass: string,
    currentId?: string,
  ) => {
    const hidden = { opacity: 0, scale: tokens.reduced ? 1 : MENU_FROM_SCALE }
    return (
      <DropdownMenu.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenu.Trigger
          data-slot={currentId ? "breadcrumb-switcher" : "breadcrumb-ellipsis"}
          aria-label={label}
          className={cn(
            "grid shrink-0 place-items-center rounded-full text-muted-foreground transition ease-out hover:text-foreground data-[state=open]:text-foreground",
            triggerClass,
            PILL_FOCUS,
          )}
          style={microTransition}
        >
          {trigger}
        </DropdownMenu.Trigger>
        <AnimatePresence>
          {menuOpen ? (
            <DropdownMenu.Portal forceMount>
              <DropdownMenu.Content
                forceMount
                {...slotted}
                align="start"
                sideOffset={MENU_OFFSET_PX}
                {...collapsedMenuProps}
              >
                <motion.div
                  data-slot="breadcrumb-menu"
                  initial={hidden}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={hidden}
                  transition={transition}
                  className={cn(
                    "z-50 min-w-40 origin-(--radix-dropdown-menu-content-transform-origin) rounded-2xl border bg-popover p-1 text-popover-foreground shadow-lg outline-none",
                    collapsedMenuProps?.className,
                  )}
                >
                  {items.map((menuItem, index) => {
                    const selected = menuItem.id === currentId
                    return (
                      <motion.div
                        key={menuItem.id}
                        {...cascade(tokens, index, { from: "above", after: 0 })}
                      >
                        <DropdownMenu.Item {...slotted} disabled={menuItem.href === undefined}>
                          {renderLink(menuItem, {
                            href: menuItem.href ?? "#",
                            title: textOf(menuItem),
                            "aria-current": selected ? "page" : undefined,
                            className:
                              "flex h-8 items-center gap-2 rounded-xl px-3 text-sm outline-none data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0",
                            onClick: (event) => {
                              onNavigate?.(menuItem, event)
                            },
                            children: (
                              <>
                                {menuItem.icon}
                                <span className="truncate" style={{ maxWidth: maxLabelWidth }}>
                                  {menuItem.label}
                                </span>
                                {/* The current sibling carries the separator's ball. */}
                                {selected && (
                                  <span
                                    aria-hidden
                                    className="ml-auto size-1.5 shrink-0 rounded-full bg-primary"
                                  />
                                )}
                              </>
                            ),
                          })}
                        </DropdownMenu.Item>
                      </motion.div>
                    )
                  })}
                </motion.div>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          ) : null}
        </AnimatePresence>
      </DropdownMenu.Root>
    )
  }

  let separatorNode: ReactNode = null
  if (!first) {
    separatorNode =
      separator === "ball" || separator === undefined ? (
        <BallSeparator ball={ball} size={geometry.ball} />
      ) : separator === "chevron" ? (
        <Chevron rotate={active && !tokens.reduced ? CHEVRON_NOD : 0} tokens={tokens} />
      ) : (
        separator
      )
  }

  let content: ReactNode
  let switcher: ReactNode = null
  if (entry.kind === "ellipsis") {
    content = crumbMenu(
      entry.hidden,
      collapsedLabel(entry.hidden.length),
      <span aria-hidden className="flex items-center gap-[3px]">
        {[0, 1, 2].map((dot) => (
          <span key={dot} className="size-[3px] rounded-full bg-current" />
        ))}
      </span>,
      geometry.ellipsis,
    )
  } else {
    const crumb = entry.item
    const title = textOf(crumb)
    /*
     * Truncation floor: the current page keeps CURRENT_MIN_CHARS characters and the
     * ellipsis, an ancestor one; a label that short never truncates. It is the label grid
     * track's minimum, so it is also the min-content width the row's flex items respect.
     */
    const floorChars = current ? CURRENT_MIN_CHARS : 1
    const labelTrack = `minmax(${title && title.length <= floorChars + 1 ? "max-content" : `${floorChars + 1}ch`}, max-content)`
    const label = (
      <motion.span
        key={String(crumb.loading)}
        className="grid items-center gap-[inherit] [&_svg]:size-4 [&_svg]:shrink-0"
        style={{ gridTemplateColumns: crumb.icon ? `auto ${labelTrack}` : labelTrack }}
        /*
         * A label that replaces its placeholder (`loading` turned false) fades in; nothing
         * fades on first paint or on a pushed crumb (the unfold uncovers it).
         */
        initial={live.current && crumb.loading === false && { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={tokens.fade}
      >
        {crumb.loading ? (
          // The spec's 64 px placeholder pill; its hidden text names the crumb.
          <span className="block h-[1em] w-16 rounded-full bg-muted-foreground/20">
            <span className="sr-only">Loading</span>
          </span>
        ) : (
          <>
            {crumb.icon}
            <span className="truncate" style={{ maxWidth: maxLabelWidth }}>
              {crumb.label}
            </span>
          </>
        )}
      </motion.span>
    )
    const inner = (
      <motion.span
        ref={labelBox}
        className="flex items-center gap-[inherit]"
        style={{ maskImage: labelMask }}
      >
        {label}
      </motion.span>
    )
    const base = cn("relative inline-flex items-center rounded-full", geometry.crumb)
    if (current || crumb.href === undefined) {
      // The current page, or a plain level without a page of its own.
      content = (
        <span
          aria-current={current ? "page" : undefined}
          title={title}
          className={cn(
            base,
            current ? "font-medium text-foreground" : "text-muted-foreground",
            active && "text-foreground",
          )}
        >
          {inner}
        </span>
      )
    } else {
      content = renderLink(crumb, {
        href: crumb.href,
        title,
        className: cn(
          base,
          "text-muted-foreground transition-colors ease-out",
          active && "text-foreground",
          PILL_FOCUS,
        ),
        onClick: (event) => {
          onNavigate?.(crumb, event)
        },
        children: inner,
      })
    }
    if (crumb.siblings && crumb.siblings.length > 1) {
      switcher = crumbMenu(
        crumb.siblings,
        `Switch ${title ?? "level"}`,
        <Chevron rotate={menuOpen ? 270 : 90} tokens={tokens} />,
        "-ml-1 mr-0.5 size-5",
        crumb.id,
      )
    }
  }

  return (
    <motion.li
      ref={row}
      data-slot="breadcrumb-item"
      /*
       * The ancestors give way first when the row is short; the current page only once they
       * reached their floor. The label's grid track carries the floor (no `min-w-0` on the way).
       */
      className={cn(
        "relative flex items-center",
        // 1e-4: below a layout unit while an ancestor can still give way, so effectively last.
        current ? "shrink-[0.0001]" : "shrink",
        isEllipsis && "shrink-0",
      )}
      style={{ opacity: rowOpacity }}
    >
      <motion.span ref={inner} className="flex items-center">
        {separatorNode ? (
          <motion.span
            aria-hidden
            data-slot="breadcrumb-separator"
            className={cn("grid shrink-0 place-items-center", geometry.gap)}
            style={{ scale: separatorScale }}
          >
            {separatorNode}
          </motion.span>
        ) : null}
        <motion.span
          ref={surface}
          data-slot="breadcrumb-crumb"
          className={cn("relative flex items-center rounded-full", isEllipsis && "shrink-0")}
          animate={{
            y: active && !tokens.reduced ? -LIFT_PX : 0,
            ...sink(tokens, press.pressed),
          }}
          transition={tokens.springSmall}
          style={{ clipPath }}
          {...(interactive ? handlers : {})}
        >
          {/*
           * One pill for both states. Current page: soft muted fill with a 1 px rim; on a pop
           * it lights 150 ms late (the micro beat), once the levels folding after it are gone. Hover
           * capsule: a 15% tint of the text, at least 4% lightness away from the muted pill in
           * both themes, so it never reads as the current page.
           */}
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-0 rounded-full transition ease-out",
              current
                ? "bg-muted ring-1 ring-border delay-150"
                : active
                  ? "bg-foreground/15"
                  : "opacity-0",
            )}
            style={microTransition}
          />
          {content}
          {switcher}
        </motion.span>
      </motion.span>
    </motion.li>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Breadcrumb
 * -----------------------------------------------------------------------------------------------*/

function defaultRenderLink(_item: BreadcrumbItem, { children, ...props }: BreadcrumbLinkProps) {
  return <a {...props}>{children}</a>
}

/* "…" always hides two or more levels (MIN_HIDDEN). */
function defaultCollapsedLabel(count: number) {
  return `Show ${count} more levels`
}

/** Visible entries: before "…", "…" with the hidden crumbs, after "…". */
export function collapseItems(
  items: BreadcrumbItem[],
  maxItems: number,
  before: number,
  after: number,
): Entry[] {
  const keepBefore = Math.max(0, before)
  const tail = items.length - Math.max(1, after)
  const crumbs = (list: BreadcrumbItem[]) => list.map((item): Entry => ({ kind: "crumb", item }))
  if (items.length <= maxItems || tail - keepBefore < MIN_HIDDEN) return crumbs(items)
  return [
    ...crumbs(items.slice(0, keepBefore)),
    { kind: "ellipsis", hidden: items.slice(keepBefore, tail) },
    ...crumbs(items.slice(tail)),
  ]
}

/**
 * Where you are in a hierarchy. Ball separators nod toward the crumb you point at, a pushed
 * level unfolds from the last separator while the row reflows, and collapsed levels open
 * from "…" as a cascading menu.
 */
export function Breadcrumb({
  items,
  renderLink = defaultRenderLink,
  separator = "ball",
  size = "md",
  maxItems = 4,
  itemsBeforeCollapse = 1,
  itemsAfterCollapse = 2,
  maxLabelWidth = "12rem",
  onNavigate,
  collapsedMenuProps,
  collapsedLabel = defaultCollapsedLabel,
  temperament,
  className,
  "aria-label": ariaLabel = "Breadcrumb",
  ...props
}: BreadcrumbProps) {
  const tokens = useMotionKit(temperament)
  const live = useRef(false)
  useEffect(() => {
    live.current = true
  }, [])

  if (items.length === 0) return null
  const entries = collapseItems(items, maxItems, itemsBeforeCollapse, itemsAfterCollapse)

  return (
    <nav
      data-slot="breadcrumb"
      aria-label={ariaLabel}
      className={cn("min-w-0", className)}
      {...props}
    >
      {/*
       * A path longer than every label's floor is clipped at the nav's trailing edge (plus the
       * current pill's 1 px rim), never painted over the toolbar meta next to it. Only the
       * leading side overhangs by 4 px to keep the first link's focus ring whole: the trailing
       * crumb is the current page, which takes no focus ring.
       */}
      <ol className="-mr-px -ml-1 flex min-w-0 items-center overflow-x-clip py-1 pr-px pl-1">
        <AnimatePresence initial={false}>
          {entries.map((entry, index) => (
            <BreadcrumbEntry
              key={entry.kind === "crumb" ? entry.item.id : "breadcrumb-ellipsis"}
              entry={entry}
              first={index === 0}
              current={index === entries.length - 1}
              size={size}
              separator={separator}
              tokens={tokens}
              live={live}
              maxLabelWidth={maxLabelWidth}
              renderLink={renderLink}
              onNavigate={onNavigate}
              collapsedMenuProps={collapsedMenuProps}
              collapsedLabel={collapsedLabel}
            />
          ))}
        </AnimatePresence>
      </ol>
    </nav>
  )
}
