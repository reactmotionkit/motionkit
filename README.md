# React MotionKit

Animated React components for shadcn/ui, built for product UI.

Settings, tables, forms, overlays and a few scenic effects. Every component ships as source through
the shadcn CLI, reads your shadcn theme tokens, respects `prefers-reduced-motion` and takes a
`temperament` prop (`calm`, `lively`, `playful`) that tunes how much it moves.

<table>
  <tr>
    <td><a href="https://reactmotionkit.com/docs/components/switch"><img src="https://reactmotionkit.com/oss/switch.gif" alt="Switch: the thumb charges, slides and squashes against the far wall" width="400" /></a></td>
    <td><a href="https://reactmotionkit.com/docs/components/combobox"><img src="https://reactmotionkit.com/oss/combobox.gif" alt="Combobox: type to filter a country list, pick with the keyboard" width="400" /></a></td>
  </tr>
  <tr>
    <td><a href="https://reactmotionkit.com/docs/components/checkbox"><img src="https://reactmotionkit.com/oss/checkbox.gif" alt="Checkbox: selecting rows in an invoice list" width="400" /></a></td>
    <td><a href="https://reactmotionkit.com/docs/components/plunger-button"><img src="https://reactmotionkit.com/oss/plunger-button.gif" alt="Plunger button: hold to deploy" width="400" /></a></td>
  </tr>
  <tr>
    <td><a href="https://reactmotionkit.com/docs/components/tangram-word"><img src="https://reactmotionkit.com/oss/tangram-word.gif" alt="Tangram word: a status word rebuilt from geometric pieces" width="400" /></a></td>
    <td><a href="https://reactmotionkit.com/docs/components/coach-marks"><img src="https://reactmotionkit.com/oss/coach-marks.gif" alt="Coach marks: a product tour moving between steps" width="400" /></a></td>
  </tr>
</table>

## Installation

Requires a React 19 project with Tailwind CSS v4 and shadcn/ui (`npx shadcn@latest init`).

Add the `@motionkit` registry to `components.json`:

```json
{
  "registries": {
    "@motionkit": "https://reactmotionkit.com/r/{name}.json"
  }
}
```

Then add a component:

```bash
npx shadcn@latest add @motionkit/switch
```

The CLI copies the source into your project and installs its dependencies (usually
[Motion](https://motion.dev)) and the shared helpers it needs. Full guide:
[reactmotionkit.com/docs/installation](https://reactmotionkit.com/docs/installation).

## Components

- **Text**: [Tangram Word](https://reactmotionkit.com/docs/components/tangram-word)
- **Buttons & Actions**: [Copy Button](https://reactmotionkit.com/docs/components/copy-button), [Plunger Button](https://reactmotionkit.com/docs/components/plunger-button), [Shimmer Button](https://reactmotionkit.com/docs/components/shimmer-button)
- **Controls & Forms**: [Checkbox](https://reactmotionkit.com/docs/components/checkbox), [Combobox](https://reactmotionkit.com/docs/components/combobox), [Radio Group](https://reactmotionkit.com/docs/components/radio-group), [Switch](https://reactmotionkit.com/docs/components/switch)
- **Overlays & Feedback**: [Coach Marks](https://reactmotionkit.com/docs/components/coach-marks), [Drawer](https://reactmotionkit.com/docs/components/drawer), [Skeleton](https://reactmotionkit.com/docs/components/skeleton), [Tooltip](https://reactmotionkit.com/docs/components/tooltip)
- **Navigation**: [Breadcrumb](https://reactmotionkit.com/docs/components/breadcrumb), [Scroll Progress](https://reactmotionkit.com/docs/components/scroll-progress), [Tree View](https://reactmotionkit.com/docs/components/tree-view)
- **Cards & Surfaces**: [Spotlight Card](https://reactmotionkit.com/docs/components/spotlight-card)
- **Layout**: [Marquee](https://reactmotionkit.com/docs/components/marquee), [Promo Banner](https://reactmotionkit.com/docs/components/promo-banner)
- **Data & Numbers**: [Countdown](https://reactmotionkit.com/docs/components/countdown), [Data Table](https://reactmotionkit.com/docs/components/data-table), [Number Ticker](https://reactmotionkit.com/docs/components/number-ticker), [Progress](https://reactmotionkit.com/docs/components/progress), [Status Badge](https://reactmotionkit.com/docs/components/status-badge)
- **Effects: Backgrounds**: [Snowfall](https://reactmotionkit.com/docs/components/snowfall), [Velvet Field](https://reactmotionkit.com/docs/components/velvet-field)
- **Effects: Media**: [As-built](https://reactmotionkit.com/docs/components/as-built), [By Numbers](https://reactmotionkit.com/docs/components/by-numbers), [Cold Front](https://reactmotionkit.com/docs/components/cold-front), [Cutaway](https://reactmotionkit.com/docs/components/cutaway), [Little Planet](https://reactmotionkit.com/docs/components/little-planet)
- **Effects: Type**: [Casement](https://reactmotionkit.com/docs/components/casement), [Pressed Type](https://reactmotionkit.com/docs/components/pressed-type), [Thin Air](https://reactmotionkit.com/docs/components/thin-air)
- **Effects: Interactive**: [Deep Press](https://reactmotionkit.com/docs/components/deep-press)
- **Sections**: [Blue Peter](https://reactmotionkit.com/docs/sections/blue-peter), [Category Three](https://reactmotionkit.com/docs/sections/category-three), [Misted](https://reactmotionkit.com/docs/sections/misted), [Parasol](https://reactmotionkit.com/docs/sections/parasol), [Planisphere](https://reactmotionkit.com/docs/sections/planisphere)

## Repository

- `src/`: the source of every free component, effect and section, its shared helpers and demos.
- `registry.json`: the shadcn registry index, pointing at `src/`.
- `r/`: the built registry items, as served at `https://reactmotionkit.com/r/`.

This repository is generated from the MotionKit monorepo. Issues and pull requests are welcome; accepted
changes are ported upstream.

## Pro

MotionKit Pro adds the rest of the suite for dashboards and back-office tools: more components,
sections and templates, installed from an authenticated registry under a commercial license.
See [pricing](https://reactmotionkit.com/pricing?utm_source=github&utm_medium=readme&utm_campaign=lancio-dic).

## License

The components in this repository are released under the [MIT License](LICENSE).
MotionKit Pro is not part of this repository and is covered by its own commercial license.
