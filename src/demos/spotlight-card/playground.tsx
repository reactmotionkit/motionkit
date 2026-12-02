import { SpotlightCard } from "@/components/ui/spotlight-card"
import { definePlayground } from "@/demos/playground"

import { LedgerIcon } from "./_icons"

export default definePlayground({
  component: "SpotlightCard",
  controls: {
    layout: { type: "select", options: ["feature", "plan", "connector"], default: "feature" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    size: { type: "select", options: ["md", "lg"], default: "md" },
    status: { type: "select", options: ["idle", "pending", "active"], default: "idle" },
    tilt: { type: "boolean", default: false },
    disabled: { type: "boolean", default: false },
  },
  render: (props) => (
    <div className="w-full max-w-sm">
      <SpotlightCard icon={<LedgerIcon />} {...props}>
        <SpotlightCard.Title>Accounting sync</SpotlightCard.Title>
        <SpotlightCard.Description>
          Push approved expenses to your ledger every night.
        </SpotlightCard.Description>
      </SpotlightCard>
    </div>
  ),
  children: "{children}",
})
