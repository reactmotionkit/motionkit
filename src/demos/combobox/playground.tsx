import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox"
import { definePlayground } from "@/demos/playground"

const OPTIONS = [
  { value: "Northwind Studio", meta: "Design agency · 12 seats" },
  { value: "Harbor & Pine", meta: "Retail · 48 seats" },
  { value: "Blue Fern Labs", meta: "Research · 7 seats" },
  { value: "Quarry Lane Co.", meta: "Logistics · 120 seats" },
  { value: "Saltmarsh Media", meta: "Publishing · 31 seats" },
  { value: "Tidewater Health", meta: "Clinics · 210 seats" },
  { value: "Copperleaf Foods", meta: "Wholesale · 64 seats" },
  { value: "Lumen Freight", meta: "Shipping · 18 seats" },
]

export default definePlayground({
  component: "Combobox",
  controls: {
    preset: { type: "select", options: ["field", "toolbar", "rich"], default: "field" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    size: { type: "select", options: ["sm", "md", "lg"], default: "md" },
    placeholder: { type: "text", default: "Search accounts…" },
    error: { type: "text", default: "" },
    clearable: { type: "boolean", default: false },
    loading: { type: "boolean", default: false },
    disabled: { type: "boolean", default: false },
  },
  render: ({ error, preset, ...props }) => (
    <div className="flex w-full max-w-sm justify-center">
      <Combobox
        key={preset}
        preset={preset}
        defaultValue="Blue Fern Labs"
        error={error || undefined}
        className={preset === "toolbar" ? undefined : "w-full"}
        {...props}
      >
        {preset === "toolbar" ? (
          <ComboboxTrigger label="Account" />
        ) : (
          <ComboboxInput aria-label="Account" />
        )}
        <ComboboxContent>
          <ComboboxList label="Accounts">
            <ComboboxEmpty />
            {OPTIONS.map((option) => (
              <ComboboxItem key={option.value} value={option.value} description={option.meta}>
                {option.value}
              </ComboboxItem>
            ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  ),
  children:
    '<ComboboxInput aria-label="Account" />\n  <ComboboxContent>\n    <ComboboxList>\n      <ComboboxEmpty />\n      <ComboboxItem value="Northwind Studio">Northwind Studio</ComboboxItem>\n      <ComboboxItem value="Blue Fern Labs">Blue Fern Labs</ComboboxItem>\n    </ComboboxList>\n  </ComboboxContent>',
})
