import { CopyButton } from "@/components/ui/copy-button"

/** Placeholder palette for illustration only. */
const colors = [
  { name: "Primary", value: "#5B4BFF", size: "sm", showLabel: false },
  { name: "Accent", value: "#E0569F", size: "md", showLabel: true },
  { name: "Success", value: "#3F9F6B", size: "lg", showLabel: true },
] as const

export default function CopyButtonSizesDemo() {
  return (
    <div className="w-full max-w-sm min-w-0 rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.05),0_16px_40px_-16px_rgb(0_0_0/0.2)]">
      <div className="border-b px-4 py-3">
        <p className="text-sm font-medium">Brand colors</p>
        <p className="text-xs text-muted-foreground">Used by charts, badges and emails.</p>
      </div>
      <ul className="divide-y">
        {colors.map((color) => (
          <li
            key={color.name}
            data-row={color.size}
            className="flex min-h-14 items-center justify-between gap-3 px-4 py-2"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden
                className="size-7 shrink-0 rounded-md shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]"
                style={{ background: color.value }}
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{color.name}</span>
                <span className="truncate font-mono text-xs text-muted-foreground">
                  {color.value}
                </span>
              </span>
            </span>
            <CopyButton
              value={color.value}
              size={color.size}
              variant={color.showLabel ? "outline" : "ghost"}
              showLabel={color.showLabel}
              label={color.showLabel ? "Copy" : `Copy ${color.name.toLowerCase()} hex`}
              // The visible "Copy" repeats per row: the name says which color it copies.
              aria-label={`Copy ${color.name.toLowerCase()} hex`}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
