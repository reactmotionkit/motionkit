import { Tooltip } from "@/components/ui/tooltip"
import { definePlayground } from "@/demos/playground"

import { iconButton, icons } from "./_icons"

const ACTIONS = [
  { label: "Bold", icon: icons.bold },
  { label: "Italic", icon: icons.italic },
  { label: "Add link", icon: icons.link },
  { label: "Add comment", icon: icons.comment },
] as const

export default definePlayground({
  component: "Tooltip.Content",
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    side: { type: "select", options: ["top", "right", "bottom", "left"], default: "top" },
    align: { type: "select", options: ["start", "center", "end"], default: "center" },
    variant: { type: "select", options: ["simple", "rich"], default: "simple" },
    size: { type: "select", options: ["sm", "md"], default: "md" },
    arrow: { type: "boolean", default: true },
  },
  render: ({ temperament, ...content }) => (
    <Tooltip.Provider temperament={temperament}>
      <Tooltip.Group
        role="toolbar"
        aria-label="Formatting"
        className="flex items-center gap-1 rounded-[10px] bg-card p-1.5 shadow-[0_0_0_1px_var(--border)]"
      >
        {ACTIONS.map((action) => (
          <Tooltip key={action.label}>
            <Tooltip.Trigger>
              <button type="button" aria-label={action.label} className={iconButton}>
                {action.icon}
              </button>
            </Tooltip.Trigger>
            <Tooltip.Content {...content}>
              {content.variant === "rich" ? (
                <>
                  <Tooltip.Title>{action.label}</Tooltip.Title>
                  <Tooltip.Description>Applies to the selected text.</Tooltip.Description>
                </>
              ) : (
                action.label
              )}
            </Tooltip.Content>
          </Tooltip>
        ))}
      </Tooltip.Group>
    </Tooltip.Provider>
  ),
  children: "Bold",
})
