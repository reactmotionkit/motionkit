"use client"

import { useState } from "react"

import { TreeItem, TreeView } from "@/components/ui/tree-view"

const TITLES: Record<string, string> = {
  overview: "Overview",
  setup: "Set up a workspace",
  create: "Create the workspace",
  domain: "Verify your domain",
  members: "Members and roles",
  invite: "Invite members",
  roles: "Assign roles",
  remove: "Remove a member",
  billing: "Billing",
  plans: "Change plan",
  invoices: "Download invoices",
  faq: "FAQ",
}

/** Help-centre article with its outline: numbered sections, the guide lines as the structure. */
export default function TreeViewOutlineDemo() {
  const [section, setSection] = useState("invite")

  return (
    <div className="grid w-full max-w-[760px] gap-6 rounded-[12px] bg-background p-4 shadow-[0_0_0_1px_var(--border)] sm:grid-cols-[240px_1fr]">
      <nav aria-label="Article outline" className="flex flex-col gap-2">
        <p className="pl-1 text-xs font-medium text-muted-foreground">On this page</p>
        <TreeView
          aria-label="On this page"
          preset="outline"
          size="sm"
          defaultExpanded={["setup", "members"]}
          selected={section}
          onSelectedChange={(id) => {
            if (typeof id === "string") setSection(id)
          }}
        >
          <TreeItem value="overview" label="Overview" />
          <TreeItem value="setup" label="Set up a workspace">
            <TreeItem value="create" label="Create the workspace" />
            <TreeItem value="domain" label="Verify your domain" />
          </TreeItem>
          <TreeItem value="members" label="Members and roles">
            <TreeItem value="invite" label="Invite members" />
            <TreeItem value="roles" label="Assign roles" />
            <TreeItem value="remove" label="Remove a member" />
          </TreeItem>
          <TreeItem value="billing" label="Billing">
            <TreeItem value="plans" label="Change plan" />
            <TreeItem value="invoices" label="Download invoices" />
          </TreeItem>
          <TreeItem value="faq" label="FAQ" />
        </TreeView>
      </nav>
      <article className="hidden min-w-0 flex-col gap-2 sm:flex">
        <p className="text-xs text-muted-foreground">Help centre › Workspaces</p>
        <h3 className="text-base font-semibold">{TITLES[section]}</h3>
        {section === "invite" ? (
          <p className="text-sm text-muted-foreground">
            Open Settings › Members and choose Invite. Each person gets an email with a link that
            stays valid for seven days. Pick a role before you send: you can change it later.
          </p>
        ) : (
          <div className="h-2 w-5/6 rounded-[4px] bg-muted" aria-hidden />
        )}
        <div className="mt-1 h-2 w-3/4 rounded-[4px] bg-muted" aria-hidden />
        <div className="h-2 w-2/3 rounded-[4px] bg-muted" aria-hidden />
      </article>
    </div>
  )
}
