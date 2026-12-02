import { CopyButton } from "@/components/ui/copy-button"

/** Placeholder links for illustration only. */
const links = [
  {
    id: "view",
    access: "Can view",
    note: "Expires in 7 days",
    // Signed when copied, so the link in the clipboard is always fresh (the wait shows the spinner).
    value: () =>
      new Promise<string>((resolve) => {
        window.setTimeout(() => {
          resolve("https://example.com/s/q3-report?token=view_placeholder")
        }, 500)
      }),
    disabled: false,
  },
  {
    id: "edit",
    access: "Can edit",
    note: "Expired yesterday",
    // The server refuses to sign an expired link: the button shows the error.
    value: () => Promise.reject(new Error("Link expired")),
    disabled: false,
  },
  {
    id: "owner",
    access: "Owner",
    note: "Only owners can share",
    value: "https://example.com/s/q3-report?token=owner_placeholder",
    disabled: true,
  },
] as const

export default function CopyButtonShareLinksDemo() {
  return (
    <div className="w-full max-w-sm min-w-0 rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.05),0_16px_40px_-16px_rgb(0_0_0/0.2)]">
      <div className="border-b px-4 py-3">
        <p className="text-sm font-medium">Share “Q3 report”</p>
        <p className="text-xs text-muted-foreground">Anyone with a link gets its access.</p>
      </div>
      <ul className="divide-y">
        {links.map((link) => (
          <li
            key={link.id}
            data-row={link.id}
            className="flex min-h-14 items-center justify-between gap-3 px-4 py-2"
          >
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{link.access}</span>
              <span className="truncate text-xs text-muted-foreground">{link.note}</span>
            </span>
            <CopyButton
              value={link.value}
              showLabel
              label="Copy link"
              errorLabel="Expired"
              aria-label={`Copy ${link.access.toLowerCase()} link`}
              disabled={link.disabled}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
