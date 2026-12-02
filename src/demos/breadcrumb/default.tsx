"use client"

import { useInView } from "motion/react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { Breadcrumb, type BreadcrumbItem } from "@/components/ui/breadcrumb"

interface FileEntry {
  name: string
  size: string
  edited: string
}

/* The folder tree: a folder holds folders (opened from the list) or files. */
const FOLDERS: Record<string, string[]> = {
  Workspace: ["Finance", "Design"],
  Finance: ["Reports", "Invoices"],
  Design: ["Brand", "Product"],
  Reports: ["Q2", "Q3", "Q4"],
}

const FILES: Record<string, FileEntry[]> = {
  Q2: [
    { name: "Budget review.xlsx", size: "231 KB", edited: "Jul 2" },
    { name: "Payroll.csv", size: "48 KB", edited: "Jun 28" },
  ],
  Q3: [
    { name: "Budget review.xlsx", size: "248 KB", edited: "Oct 4" },
    { name: "Forecast.xlsx", size: "112 KB", edited: "Oct 1" },
    { name: "Board notes.md", size: "6 KB", edited: "Sep 30" },
  ],
  Q4: [{ name: "Forecast draft.xlsx", size: "96 KB", edited: "Today" }],
  Invoices: [
    { name: "INV-1042.pdf", size: "88 KB", edited: "Oct 6" },
    { name: "INV-1041.pdf", size: "91 KB", edited: "Sep 29" },
  ],
  Brand: [
    { name: "Logo kit.zip", size: "4.2 MB", edited: "Aug 12" },
    { name: "Palette.ase", size: "3 KB", edited: "Aug 12" },
  ],
  Product: [{ name: "Onboarding flow.fig", size: "12 MB", edited: "Yesterday" }],
}

const START = ["Workspace", "Finance", "Reports"]

/* Below this card width the path keeps the root and the current folder around "…". */
const NARROW_PX = 480

function idOf(path: string[]) {
  return path.join("/").toLowerCase().replace(/\s+/g, "-")
}

/* Every crumb links to its folder; the current one lists its siblings for the switcher. */
function toItems(path: string[]): BreadcrumbItem[] {
  return path.map((name, index) => {
    const at = path.slice(0, index + 1)
    const parent = path[index - 1]
    const level = parent ? (FOLDERS[parent] ?? []) : []
    return {
      id: idOf(at),
      label: name,
      href: `#${idOf(at)}`,
      siblings:
        index === path.length - 1
          ? level.map((sibling) => {
              const id = idOf([...path.slice(0, index), sibling])
              return { id, label: sibling, href: `#${id}` }
            })
          : undefined,
    }
  })
}

function FolderIcon() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4 shrink-0 text-primary" fill="none">
      <path
        d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7Z"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function FileIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="size-4 shrink-0 text-muted-foreground"
      fill="none"
    >
      <path
        d="M4 2.5h5L12 5.5v8a.5.5 0 0 1-.5.5h-7.5a.5.5 0 0 1-.5-.5v-10.5a.5.5 0 0 1 .5-.5ZM9 2.5v3h3"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * Documents: the path is the header of a file browser. Q3 unfolds once on view; its chevron
 * switches to Q2 or Q4 in place, and the list below follows.
 */
export default function BreadcrumbDemo() {
  const card = useRef<HTMLDivElement>(null)
  const inView = useInView(card, { once: true, amount: 0.6 })
  const [path, setPath] = useState(START)
  const [narrow, setNarrow] = useState(false)

  // The current quarter unfolds once when the card comes into view.
  useEffect(() => {
    if (!inView) return
    const timer = setTimeout(() => {
      setPath((current) => (current.length === START.length ? [...START, "Q3"] : current))
    }, 250)
    return () => {
      clearTimeout(timer)
    }
  }, [inView])

  /*
   * Measured before the first paint (and on resize): a 320 px card never shows the wide path,
   * and the Breadcrumb remounts on the breakpoint (key below) so the switch never plays a fold.
   */
  useLayoutEffect(() => {
    const node = card.current
    if (!node) return
    setNarrow(node.clientWidth < NARROW_PX)
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setNarrow(entry.contentRect.width < NARROW_PX)
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [])

  const items = toItems(path)
  const folder = path[path.length - 1] ?? "Workspace"
  const folders = FOLDERS[folder] ?? []
  const files = FILES[folder] ?? []

  return (
    <div
      ref={card}
      className="w-full max-w-2xl overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_16px_40px_-20px_color-mix(in_oklab,var(--primary)_35%,transparent)]"
    >
      <div className="flex h-14 items-center gap-2 border-b px-3 sm:px-4">
        <Breadcrumb
          key={narrow ? "narrow" : "wide"}
          className="min-w-0 flex-1"
          aria-label="Folder path"
          items={items}
          maxItems={narrow ? 3 : 5}
          itemsAfterCollapse={1}
          onNavigate={(item, event) => {
            event.preventDefault()
            // A crumb goes up to its folder; a sibling from the switcher replaces the last level.
            const index = items.findIndex((crumb) => crumb.id === item.id)
            if (index >= 0) setPath(path.slice(0, index + 1))
            else if (typeof item.label === "string") setPath([...path.slice(0, -1), item.label])
          }}
        />
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {folders.length + files.length} items
        </span>
      </div>
      {/* Four rows tall in every folder: the header (and the path) never moves on navigation. */}
      <ul
        className="grid min-h-[11.5rem] content-start gap-0.5 p-2"
        aria-label={`${folder} contents`}
      >
        {folders.map((name) => (
          <li key={name}>
            <button
              type="button"
              onClick={() => {
                setPath((current) => [...current, name])
              }}
              className="flex h-10 w-full items-center gap-3 rounded-xl px-2.5 text-left text-sm transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <FolderIcon />
              <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {(FOLDERS[name] ?? FILES[name] ?? []).length} items
              </span>
            </button>
          </li>
        ))}
        {files.map((file) => (
          <li key={file.name} className="flex h-10 items-center gap-3 px-2.5 text-sm">
            <FileIcon />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <span className="hidden text-xs text-muted-foreground sm:inline">{file.edited}</span>
            <span className="w-14 text-right text-xs text-muted-foreground tabular-nums">
              {file.size}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
