import { Switch } from "@/components/ui/switch"

function Sun() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
    >
      <circle cx="8" cy="8" r="2.75" />
      <path d="M8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9" />
    </svg>
  )
}

function Moon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor">
      <path d="M13.5 9.6A5.75 5.75 0 0 1 6.4 2.5a5.75 5.75 0 1 0 7.1 7.1Z" />
    </svg>
  )
}

function Check() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m3.5 8.5 3 3 6-7" />
    </svg>
  )
}

function Cross() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
    >
      <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
    </svg>
  )
}

export default function SwitchIconsDemo() {
  return (
    <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-10">
      <div className="flex items-center gap-3">
        <Switch size="lg" aria-label="Dark mode" checkedIcon={<Moon />} uncheckedIcon={<Sun />} />
        <span className="text-sm text-muted-foreground">Theme</span>
      </div>
      <div className="flex items-center gap-3">
        <Switch
          defaultChecked
          aria-label="Public profile"
          checkedIcon={<Check />}
          uncheckedIcon={<Cross />}
        />
        <span className="text-sm text-muted-foreground">Public profile</span>
      </div>
      <div className="flex items-center gap-3">
        <Switch size="sm" aria-label="Compact mode" />
        <span className="text-sm text-muted-foreground">Compact</span>
      </div>
    </div>
  )
}
