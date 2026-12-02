"use client"

import { useState } from "react"

import { Breadcrumb, type BreadcrumbItem } from "@/components/ui/breadcrumb"

/* The team settings pages: the switcher on the current crumb moves between them. */
const PAGES: Record<string, { title: string; summary: string; rows: [string, string][] }> = {
  roles: {
    title: "Roles",
    summary: "Choose what each role can see and change in this workspace.",
    rows: [
      ["Admin", "Full access"],
      ["Editor", "Edit projects and files"],
      ["Viewer", "Read only"],
    ],
  },
  members: {
    title: "Members",
    summary: "People with access to this workspace.",
    rows: [
      ["Member A", "Admin"],
      ["Member B", "Editor"],
      ["Member C", "Viewer"],
    ],
  },
  invites: {
    title: "Invites",
    summary: "Invitations waiting for an answer.",
    rows: [
      ["person@example.com", "Editor"],
      ["team@example.com", "Viewer"],
    ],
  },
}

const SIBLINGS: BreadcrumbItem[] = Object.entries(PAGES).map(([id, page]) => ({
  id,
  label: page.title,
  href: `#${id}`,
}))

/**
 * Account settings header with the chevron separator: it turns toward the crumb you point at.
 * "Settings" is a plain level (no page of its own), so it takes no hover; the current page's
 * chevron switches between the team pages and the panel follows.
 */
export default function BreadcrumbChevron() {
  const [pageId, setPageId] = useState("roles")
  const page = PAGES[pageId] ?? PAGES.roles

  return (
    <div className="w-full max-w-xl rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-18px_rgb(0_0_0/0.25)]">
      <div className="px-4 pt-3 pb-3">
        <Breadcrumb
          separator="chevron"
          aria-label="Settings path"
          items={[
            { id: "settings", label: "Settings" },
            { id: "team", label: "Team", href: "#team" },
            { id: pageId, label: page?.title, siblings: SIBLINGS },
          ]}
          onNavigate={(item, event) => {
            event.preventDefault()
            if (item.id in PAGES) setPageId(item.id)
          }}
        />
        <h3 className="mt-2 px-2 text-base font-semibold">{page?.title}</h3>
        <p className="px-2 text-sm text-muted-foreground">{page?.summary}</p>
      </div>
      <ul className="grid min-h-[7.75rem] content-start gap-px border-t p-2">
        {page?.rows.map(([name, scope]) => (
          <li
            key={name}
            className="flex items-center justify-between gap-3 rounded-xl px-2 py-2 text-sm"
          >
            <span className="min-w-0 truncate font-medium">{name}</span>
            <span className="shrink-0 text-muted-foreground">{scope}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
