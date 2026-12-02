"use client"

import { useInView } from "motion/react"
import { type ReactNode, useEffect, useRef, useState } from "react"

import { Tooltip } from "@/components/ui/tooltip"

import { iconButton, icons, Shortcut } from "./_icons"

function Action({
  label,
  hint,
  icon,
  open,
  onOpenChange,
}: {
  label: string
  hint: ReactNode
  icon: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  return (
    <Tooltip open={open} onOpenChange={onOpenChange}>
      <Tooltip.Trigger>
        <button type="button" aria-label={label} className={iconButton}>
          {icon}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Content>{hint}</Tooltip.Content>
    </Tooltip>
  )
}

export default function TooltipDemo() {
  const card = useRef<HTMLDivElement>(null)
  const inView = useInView(card, { once: true, amount: 0.6 })
  const [commentOpen, setCommentOpen] = useState(false)

  // Once, when the editor scrolls into view: the comment hint pinches out on its own.
  useEffect(() => {
    if (!inView) return
    const timer = setTimeout(() => {
      setCommentOpen(true)
    }, 250)
    return () => {
      clearTimeout(timer)
    }
  }, [inView])

  return (
    <Tooltip.Provider>
      <div
        ref={card}
        className="w-full max-w-[560px] rounded-[12px] bg-card text-card-foreground shadow-[0_0_0_1px_var(--border),0_8px_24px_-16px_rgb(0_0_0/0.25)]"
      >
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3">
          <p className="truncate text-sm text-muted-foreground">
            Docs <span aria-hidden>/</span>{" "}
            <span className="font-medium text-foreground">Release notes draft</span>
          </p>
          <span className="shrink-0 text-xs text-muted-foreground">Saved</span>
        </div>
        <Tooltip.Group
          role="toolbar"
          aria-label="Formatting"
          className="flex items-center gap-0.5 border-y border-border px-2 py-1.5"
        >
          <Action
            label="Bold"
            icon={icons.bold}
            hint={
              <>
                Bold<Shortcut>⌘B</Shortcut>
              </>
            }
          />
          <Action
            label="Italic"
            icon={icons.italic}
            hint={
              <>
                Italic<Shortcut>⌘I</Shortcut>
              </>
            }
          />
          <Action
            label="Link"
            icon={icons.link}
            hint={
              <>
                Add link<Shortcut>⌘K</Shortcut>
              </>
            }
          />
          <Action
            label="Bulleted list"
            icon={icons.list}
            hint={
              <>
                Bulleted list<Shortcut>⌘⇧8</Shortcut>
              </>
            }
          />
          <Action
            label="Comment"
            icon={icons.comment}
            hint={
              <>
                Add comment<Shortcut>⌘⌥M</Shortcut>
              </>
            }
            open={commentOpen}
            onOpenChange={setCommentOpen}
          />
          <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
          <Action label="History" icon={icons.history} hint="Version history" />
          <Action
            label="Archive"
            icon={icons.archive}
            hint={
              <>
                Archive<Shortcut>E</Shortcut>
              </>
            }
          />
        </Tooltip.Group>
        <div className="space-y-2 px-5 pt-4 pb-5">
          <h3 className="text-base font-semibold">Release notes draft</h3>
          <p className="text-sm leading-6 text-muted-foreground">
            This release moves exports to the background, so large reports no longer block the page.
            Filters now remember the last workspace you used.
          </p>
          <p className="text-sm leading-6 text-muted-foreground">
            Known issue: shared links created before the update open in read-only mode.
          </p>
        </div>
      </div>
    </Tooltip.Provider>
  )
}
