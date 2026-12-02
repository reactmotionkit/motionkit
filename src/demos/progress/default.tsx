"use client"

import { useEffect, useRef, useState } from "react"

import { Progress, type ProgressTone } from "@/components/ui/progress"

/* The demo's stand-in for the server: one chunk acknowledged per step. */
const STEP_MS = 900

interface Upload {
  name: string
  size: string
  value: number | null
  tone?: ProgressTone
  note?: string
}

const added: Upload = { name: "notes-q3.docx", size: "3.2 MB", value: 46 }

const initial: Upload[] = [
  { name: "invoice-2041.pdf", size: "2.4 MB", value: 64 },
  { name: "export-orders.csv", size: "18 MB", value: 100 },
  { name: "assets-archive.zip", size: "41 MB", value: null, note: "Processing…" },
  { name: "payroll-sept.xlsx", size: "1.1 MB", value: 38, tone: "destructive" },
]

export default function ProgressDemo() {
  const [failed, setFailed] = useState(true)
  const [resumed, setResumed] = useState(38)
  const [upload, setUpload] = useState<number | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(
    () => () => {
      for (const timer of timers.current) clearTimeout(timer)
    },
    [],
  )

  function later(run: () => void) {
    timers.current.push(setTimeout(run, STEP_MS))
  }

  function resume() {
    setFailed(false)
    setResumed(72)
    later(() => {
      setResumed(100)
    })
  }

  function addFile() {
    setUpload(added.value)
    later(() => {
      setUpload(100)
    })
  }

  const rows = [
    ...(upload === null ? [] : [{ ...added, value: upload }]),
    ...initial.map((row, index) =>
      index === 3 ? { ...row, value: resumed, tone: failed ? row.tone : undefined } : row,
    ),
  ]

  return (
    <div className="w-full max-w-md rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Uploads</h3>
          <p className="text-xs text-muted-foreground">Files added to Project A.</p>
        </div>
        <button
          type="button"
          data-action="upload"
          onClick={addFile}
          disabled={upload !== null}
          className="h-9 shrink-0 rounded-[8px] px-4 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-60"
        >
          Upload file
        </button>
      </div>
      <ul className="grid gap-3 px-4 py-4 sm:px-5">
        {rows.map((row) => (
          <li key={row.name} className="grid gap-1">
            <Progress
              size="sm"
              label={row.name}
              value={row.value}
              tone={row.tone}
              showValue
              announce
            />
            {/* One fixed-height meta row for every file, so Resume never moves anything. */}
            <div className="flex h-7 items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="truncate">{row.size}</span>
              {row.note ? <span>{row.note}</span> : null}
              {row.tone === "destructive" ? (
                <span className="flex items-center gap-2">
                  <span className="text-foreground">Upload failed</span>
                  <button
                    type="button"
                    data-action="resume"
                    onClick={resume}
                    className="h-7 rounded-[8px] px-2.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    Resume
                  </button>
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <div className="border-t px-4 py-4 sm:px-5">
        <Progress
          variant="meter"
          label="Storage"
          value={8.6}
          max={10}
          formatValue={(value, max) => `${String(value)} of ${String(max)} GB`}
          getValueLabel={(value, max) => `${String(value)} of ${String(max)} GB used`}
        />
      </div>
    </div>
  )
}
