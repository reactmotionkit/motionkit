"use client"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"

const COUNTRIES = [
  "Argentina",
  "Australia",
  "Austria",
  "Belgium",
  "Brazil",
  "Bulgaria",
  "Canada",
  "Chile",
  "Croatia",
  "Czechia",
  "Denmark",
  "Estonia",
  "Finland",
  "France",
  "Germany",
  "Greece",
  "Hungary",
  "Iceland",
  "Ireland",
  "Italy",
  "Japan",
  "Latvia",
  "Lithuania",
  "Luxembourg",
  "Malta",
  "Mexico",
  "Netherlands",
  "New Zealand",
  "Norway",
  "Poland",
  "Portugal",
  "Romania",
  "Singapore",
  "Slovakia",
  "Slovenia",
  "Spain",
  "Sweden",
  "Switzerland",
  "United Kingdom",
  "United States",
]

const LINES = [
  { item: "Design retainer, October", amount: "€900.00" },
  { item: "Usability sessions (4)", amount: "€280.00" },
  { item: "Prototype hosting", amount: "€60.00" },
]

/*
 * Everything under the field sits on the field's text line (12 px in from its edges) with no
 * tile or rim of its own: the open panel lies over it, and nothing peeks out of the panel's
 * rounded corners while it rolls down or back up.
 */
const UNDER_PANEL = "px-3"

/** A read-only fact of the invoice: a small label over its value. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="truncate text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm text-foreground">{value}</dd>
    </div>
  )
}

export default function ComboboxDemo() {
  return (
    <div className="w-full max-w-sm self-start rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="flex items-baseline justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Invoice #2041</h3>
          <p className="text-xs text-muted-foreground">Draft · due in 30 days</p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          Draft
        </span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4 py-4">
        <div className="grid gap-1.5">
          <label htmlFor="billing-country" className="text-xs font-medium text-muted-foreground">
            Billing country
          </label>
          <Combobox
            name="country"
            defaultValue="Portugal"
            defaultOpen
            placeholder="Search countries…"
          >
            <ComboboxInput id="billing-country" />
            <ComboboxContent>
              <ComboboxList label="Countries">
                <ComboboxEmpty />
                {COUNTRIES.map((country) => (
                  <ComboboxItem key={country} value={country}>
                    {country}
                  </ComboboxItem>
                ))}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </div>
        <dl className={`grid grid-cols-2 gap-3 ${UNDER_PANEL}`}>
          <Fact label="Currency" value="EUR" />
          <Fact label="Payment terms" value="Net 30" />
        </dl>
        {/* One shrinkable column: the rows truncate instead of pushing past the card at 320 px. */}
        <div className={`grid grid-cols-[minmax(0,1fr)] gap-1 ${UNDER_PANEL}`}>
          <span className="text-xs font-medium text-muted-foreground">Line items</span>
          <ul className="divide-y text-sm">
            {LINES.map((line) => (
              <li key={line.item} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate">{line.item}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">{line.amount}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className={UNDER_PANEL}>
          <div className="flex items-center justify-between border-t pt-3 text-sm">
            <span className="text-muted-foreground">Total due</span>
            <span className="font-semibold tabular-nums">€1,240.00</span>
          </div>
        </div>
      </div>
    </div>
  )
}
