import type { ReactNode } from "react"

/** 16 px line icons for the tooltip demos (placeholder art, 1.5 px strokes). */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

export const icons = {
  bold: (
    <Icon>
      <path d="M5 3h4a2.5 2.5 0 0 1 0 5H5zM5 8h4.75a2.5 2.5 0 0 1 0 5H5z" />
    </Icon>
  ),
  italic: (
    <Icon>
      <path d="M7 3h5M4 13h5M9.5 3l-3 10" />
    </Icon>
  ),
  link: (
    <Icon>
      <path d="M7 9a2.8 2.8 0 0 0 4 0l2-2a2.8 2.8 0 0 0-4-4l-.6.6" />
      <path d="M9 7a2.8 2.8 0 0 0-4 0L3 9a2.8 2.8 0 0 0 4 4l.6-.6" />
    </Icon>
  ),
  list: (
    <Icon>
      <path d="M6.5 4h7M6.5 8h7M6.5 12h7" />
      <circle cx="3" cy="4" r=".6" fill="currentColor" />
      <circle cx="3" cy="8" r=".6" fill="currentColor" />
      <circle cx="3" cy="12" r=".6" fill="currentColor" />
    </Icon>
  ),
  comment: (
    <Icon>
      <path d="M3 3.5h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H8l-3 2.5v-2.5H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z" />
    </Icon>
  ),
  history: (
    <Icon>
      <path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9" />
      <path d="M2.5 2.5v2.5H5M8 5v3l2 1.5" />
    </Icon>
  ),
  archive: (
    <Icon>
      <rect x="2" y="3" width="12" height="3" rx="1" />
      <path d="M3 6v6a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6M6.5 9h3" />
    </Icon>
  ),
  info: (
    <Icon>
      <circle cx="8" cy="8" r="5.75" />
      <path d="M8 7.25v3.5M8 5.2v.05" />
    </Icon>
  ),
  dashboard: (
    <Icon>
      <rect x="2.5" y="2.5" width="4.5" height="5.5" rx="1.2" />
      <rect x="9" y="2.5" width="4.5" height="3.5" rx="1.2" />
      <rect x="2.5" y="10" width="4.5" height="3.5" rx="1.2" />
      <rect x="9" y="8" width="4.5" height="5.5" rx="1.2" />
    </Icon>
  ),
  inbox: (
    <Icon>
      <path d="M2.5 9.5 4 3.5h8l1.5 6v3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" />
      <path d="M2.5 9.5h3l1 1.5h3l1-1.5h3" />
    </Icon>
  ),
  orders: (
    <Icon>
      <path d="M3 5.5 8 3l5 2.5v5L8 13l-5-2.5z" />
      <path d="M3 5.5 8 8l5-2.5M8 8v5" />
    </Icon>
  ),
  settings: (
    <Icon>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 2v1.5M8 12.5V14M2 8h1.5M12.5 8H14M3.8 3.8l1 1M11.2 11.2l1 1M3.8 12.2l1-1M11.2 4.8l1-1" />
    </Icon>
  ),
}

/** The icon button of the demos: 28 px on phones, 32 px from `sm`, the suite's 8 px tile. */
export const iconButton =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-[8px] text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=delayed-open]:bg-accent data-[state=delayed-open]:text-foreground data-[state=instant-open]:bg-accent data-[state=instant-open]:text-foreground sm:size-8"

/** A shortcut inside a tooltip label. */
export function Shortcut({ children }: { children: ReactNode }) {
  return <span className="ml-1.5 font-normal text-background/70">{children}</span>
}
