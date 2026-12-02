"use client"

import { useEffect, useRef } from "react"

import { ScrollProgress } from "@/components/ui/scroll-progress"

const sections = [
  {
    heading: "Start from the content",
    body: "Before choosing a curve, decide what the movement explains. A list that reorders, a card that opens, a step that completes: each one has a direction and a cause.",
  },
  {
    heading: "Let the person cause it",
    body: "Movement that starts on its own competes with reading. Tie it to a scroll, a press or a hover, and it becomes feedback instead of decoration.",
  },
  {
    heading: "Keep the timing honest",
    body: "Small things move quickly, large surfaces take a little longer, and nothing makes anyone wait for an animation before they can act again.",
  },
]

/** The bar measures only the article, under a sticky header: one tick per rule, a % readout. */
export default function ScrollProgressArticleDemo() {
  const scroller = useRef<HTMLDivElement>(null)
  const article = useRef<HTMLElement>(null)

  useEffect(() => {
    const node = scroller.current
    if (node) node.scrollTop = 240
  }, [])

  return (
    <div className="w-full max-w-lg overflow-hidden rounded-2xl border bg-background shadow-[0_1px_2px_0_rgb(0_0_0/0.04),0_16px_40px_-20px_rgb(0_0_0/0.25)] dark:shadow-[0_16px_40px_-20px_rgb(0_0_0/0.7)]">
      <div
        ref={scroller}
        // A scroll region must be reachable with the keyboard.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="region"
        aria-label="Blog page, scroll to read"
        data-demo-scroller
        className="relative h-72 overflow-y-auto overscroll-contain [scrollbar-width:thin] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-background/85 px-5 py-3 backdrop-blur">
          <span className="text-sm font-semibold tracking-tight">The Slow Journal</span>
          <ScrollProgress
            container={scroller}
            target={article}
            position="bottom"
            color="brand"
            sections="h4"
            readout="percent"
          />
        </header>
        <div className="px-5 pt-8 pb-6">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Essay · 6 min
          </p>
          <h3 className="mt-2 text-2xl font-semibold tracking-tight text-balance">
            Three rules for interface motion
          </h3>
        </div>
        <article ref={article} className="px-5 pb-6">
          {sections.map((section) => (
            <section key={section.heading} className="mb-6">
              <h4 className="scroll-mt-14 text-sm font-semibold">{section.heading}</h4>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{section.body}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                The rest follows from there: fewer effects, each one with a reason, and every one of
                them easy to turn down.
              </p>
            </section>
          ))}
        </article>
        <footer className="border-t bg-muted/40 px-5 py-8 text-sm text-muted-foreground">
          More essays from the journal
        </footer>
      </div>
    </div>
  )
}
