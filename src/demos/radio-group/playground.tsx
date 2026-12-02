import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "RadioGroup",
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    variant: { type: "select", options: ["default", "card"], default: "default" },
    orientation: { type: "select", options: ["vertical", "horizontal"], default: "vertical" },
    size: { type: "select", options: ["sm", "md"], default: "md" },
    disabled: { type: "boolean", default: false },
  },
  render: (props) => (
    <RadioGroup
      key={`${props.variant}-${props.orientation}`}
      aria-label="Billing cycle"
      defaultValue="monthly"
      className="w-full max-w-md"
      {...props}
    >
      <RadioGroupItem value="monthly" description="Billed on the 1st">
        Monthly
      </RadioGroupItem>
      <RadioGroupItem value="quarterly" description="Save 5%">
        Quarterly
      </RadioGroupItem>
      <RadioGroupItem value="yearly" description="Save 15%">
        Yearly
      </RadioGroupItem>
    </RadioGroup>
  ),
  children: '<RadioGroupItem value="monthly">Monthly</RadioGroupItem>',
})
