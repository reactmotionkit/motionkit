import { NumberTicker } from "@/components/ui/number-ticker"

const stats = [
  { label: "Installs", value: 18400, format: { notation: "compact" } },
  { label: "Crash-free", value: 0.996, format: { style: "percent", maximumFractionDigits: 1 } },
  { label: "p95 latency", value: 212, unit: "ms" },
] satisfies { label: string; value: number; format?: Intl.NumberFormatOptions; unit?: string }[]

/** Example release numbers, for illustration only. */
export default function NumberTickerStatsDemo() {
  return (
    <section
      aria-labelledby="number-ticker-stats-title"
      className="w-full max-w-2xl rounded-2xl border bg-card p-1.5 text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <h2 id="number-ticker-stats-title" className="px-4 pt-3.5 pb-3 text-sm font-semibold">
        Release 4.2, first week
      </h2>
      <dl className="grid grid-cols-1 divide-y rounded-xl border bg-background sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {stats.map((stat, index) => (
          <div key={stat.label} className="flex flex-col gap-1 px-4 py-4">
            <dt className="text-xs font-medium text-muted-foreground">{stat.label}</dt>
            <dd className="flex items-baseline gap-1 text-3xl font-semibold tracking-tight">
              <NumberTicker
                value={stat.value}
                format={stat.format}
                delay={index * 0.12}
                reserveWidth={false}
              />
              {stat.unit && (
                <span className="text-base font-medium text-muted-foreground">{stat.unit}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
