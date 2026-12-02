import { useId } from "react"

import { Switch } from "@/components/ui/switch"

const settings = [
  {
    title: "Release notes",
    description: "A short email when a new version ships.",
    defaultChecked: true,
  },
  {
    title: "Weekly digest",
    description: "Activity from your projects, every Monday.",
    defaultChecked: false,
  },
  {
    title: "Mentions",
    description: "A push notification when someone tags you.",
    defaultChecked: true,
  },
]

export default function SwitchDemo() {
  const id = useId()

  return (
    <div className="w-full max-w-sm rounded-2xl border bg-card p-1.5 text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="px-4 pt-3.5 pb-3">
        <h2 className="text-sm font-semibold tracking-tight">Notifications</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">Choose what reaches your inbox.</p>
      </div>
      <ul className="divide-y rounded-xl border bg-background">
        {settings.map((setting, index) => {
          const switchId = `${id}-${String(index)}`
          return (
            <li key={setting.title} className="flex items-center justify-between gap-4 px-4 py-3.5">
              <label htmlFor={switchId} className="min-w-0 cursor-pointer">
                <span className="block text-sm font-medium">{setting.title}</span>
                <span className="block text-xs text-muted-foreground">{setting.description}</span>
              </label>
              <Switch id={switchId} defaultChecked={setting.defaultChecked} />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
