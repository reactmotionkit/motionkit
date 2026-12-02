"use client"

import { Tooltip } from "@/components/ui/tooltip"

import { icons } from "./_icons"

const ROWS = [
  { month: "July", gross: "$48,200", refunds: "$1,120", net: "$45,310" },
  { month: "August", gross: "$51,940", refunds: "$860", net: "$49,330" },
  { month: "September", gross: "$55,610", refunds: "$1,480", net: "$52,190" },
]

export default function TooltipRichDemo() {
  return (
    <Tooltip.Provider>
      <div className="w-full max-w-[520px] overflow-x-auto rounded-[12px] bg-card text-card-foreground shadow-[0_0_0_1px_var(--border),0_8px_24px_-16px_rgb(0_0_0/0.25)]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="px-3 py-2.5 font-medium sm:px-4">Month</th>
              <th className="hidden px-3 py-2.5 text-right font-medium sm:table-cell sm:px-4">
                Gross
              </th>
              <th className="px-3 py-2.5 text-right font-medium sm:px-4">Refunds</th>
              <th className="px-3 py-2.5 text-right font-medium sm:px-4">
                <span className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                  Net revenue
                  <Tooltip>
                    <Tooltip.Trigger>
                      <button
                        type="button"
                        aria-label="About net revenue"
                        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        {icons.info}
                      </button>
                    </Tooltip.Trigger>
                    <Tooltip.Content variant="rich" side="top" align="end">
                      <Tooltip.Title>Net revenue</Tooltip.Title>
                      <Tooltip.Description>
                        Gross revenue minus refunds and payment fees, before tax.
                      </Tooltip.Description>
                    </Tooltip.Content>
                  </Tooltip>
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.month} className="border-b border-border last:border-0">
                <td className="px-3 py-2.5 sm:px-4">{row.month}</td>
                <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell sm:px-4">
                  {row.gross}
                </td>
                <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums sm:px-4">
                  {row.refunds}
                </td>
                <td className="px-3 py-2.5 text-right font-medium tabular-nums sm:px-4">
                  {row.net}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Tooltip.Provider>
  )
}
