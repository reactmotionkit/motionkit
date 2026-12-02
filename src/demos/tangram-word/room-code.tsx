"use client"

import { useState } from "react"

import { TangramWord } from "@/components/ui/tangram-word"

const FOCUS = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
const CODE = "K7Q2"

/**
 * The join card of a meeting room. The room code is drawn in tangram pieces in the mosaic preset;
 * pointing at it (or focusing the copy button around it) folds every character into its square, and
 * a click hands the square pieces along the row.
 */
export default function TangramWordRoomCode() {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle")
  const copy = () => {
    navigator.clipboard.writeText(CODE).then(
      () => {
        setCopied("copied")
      },
      () => {
        setCopied("failed")
      },
    )
  }
  return (
    <div className="@container w-full">
      <div className="mx-auto flex max-w-xl flex-col gap-6 rounded-2xl border bg-card p-5 text-card-foreground shadow-sm @lg:p-8">
        <div className="flex flex-col gap-1.5">
          <h3 className="text-base font-semibold">Join the design review</h3>
          <p className="text-sm text-pretty text-muted-foreground">
            Thursday, 14:00 · Room hosted by Mara Quill. Share the code with anyone who should join.
          </p>
        </div>
        <button
          type="button"
          onClick={copy}
          className={`flex flex-col items-start gap-3 rounded-xl border bg-muted/40 p-4 text-left hover:bg-muted/70 ${FOCUS}`}
        >
          <span className="text-xs font-medium text-muted-foreground">Room code</span>
          <TangramWord preset="mosaic" size={88}>
            {CODE}
          </TangramWord>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {copied === "copied"
              ? "Copied to the clipboard"
              : copied === "failed"
                ? `Copy blocked by the browser. The code is ${CODE}.`
                : "Click to copy"}
          </span>
        </button>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">6 people in the room</span>
          <button
            type="button"
            className={`inline-flex h-9 items-center rounded-md bg-primary px-4 font-medium text-primary-foreground hover:bg-primary/90 ${FOCUS}`}
          >
            Open room
          </button>
        </div>
      </div>
    </div>
  )
}
