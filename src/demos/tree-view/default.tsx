"use client"

import { motion } from "motion/react"
import { useState } from "react"

import { type TreeNode, TreeView } from "@/components/ui/tree-view"
import { cn } from "@/lib/utils"

import { DRIVE } from "./_drive"

/** Path from the root to `id` (the nodes on the way), or `[]` when it is not in the drive. */
function pathTo(nodes: TreeNode[], id: string, trail: TreeNode[] = []): TreeNode[] {
  for (const node of nodes) {
    const here = [...trail, node]
    if (node.id === id) return here
    const found = pathTo(node.children ?? [], id, here)
    if (found.length > 0) return found
  }
  return []
}

/** Document manager: the "Shared drive" side panel beside the selected folder's files. */
export default function TreeViewDemo() {
  const [expanded, setExpanded] = useState<string[]>([])
  const [selected, setSelected] = useState("q3-reports")
  // The panel shows the selected folder, or the folder holding the selected file.
  const path = pathTo(DRIVE, selected)
  const node = path[path.length - 1]
  const folder = node?.children ? path : path.slice(0, -1)
  const files = folder.length > 0 ? (folder[folder.length - 1]?.children ?? []) : DRIVE

  return (
    <motion.div
      // Entrance on view, once: Finance and 2026 open, the branches trace and the ball rolls down.
      viewport={{ once: true, amount: 0.5 }}
      onViewportEnter={() => {
        setExpanded((open) => [...new Set([...open, "finance", "2026"])])
      }}
      className="flex w-full max-w-[860px] overflow-hidden rounded-[12px] bg-background shadow-[0_0_0_1px_var(--border),0_1px_2px_0_rgb(0_0_0/0.04)]"
    >
      <aside className="flex w-full shrink-0 flex-col gap-2 p-3 sm:w-[300px] sm:shadow-[inset_-1px_0_0_var(--border)]">
        <header className="flex items-center justify-between gap-2 pl-1">
          <div className="min-w-0">
            <h3 className="text-sm font-medium">Shared drive</h3>
            <p className="text-xs text-muted-foreground">128 items</p>
          </div>
          <button
            type="button"
            className="h-9 shrink-0 rounded-[8px] px-4 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            New folder
          </button>
        </header>
        <TreeView
          aria-label="Shared drive"
          items={DRIVE}
          expanded={expanded}
          onExpandedChange={setExpanded}
          selected={selected}
          onSelectedChange={(id) => {
            if (typeof id === "string") setSelected(id)
          }}
        />
      </aside>
      <section className="hidden min-w-0 flex-1 flex-col gap-3 p-4 sm:flex">
        <p className="truncate text-xs text-muted-foreground">
          {[
            "Shared drive",
            ...folder.map((n) => (typeof n.label === "string" ? n.label : n.id)),
          ].join(" › ")}
        </p>
        <div className="flex flex-col">
          {files.length === 0 && (
            <p className="py-3 text-sm text-muted-foreground">This folder is empty.</p>
          )}
          {files.map((file) => (
            <div
              key={file.id}
              className={cn(
                "flex h-10 items-center gap-3 rounded-[6px] px-2 text-sm shadow-[inset_0_-1px_0_var(--border)] last:shadow-none",
                file.id === selected && "bg-muted",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{file.label}</span>
              <span className="shrink-0 text-right text-muted-foreground tabular-nums">
                {file.meta}
              </span>
            </div>
          ))}
        </div>
      </section>
    </motion.div>
  )
}
