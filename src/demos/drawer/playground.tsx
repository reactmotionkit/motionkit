"use client"

import { useState } from "react"

import { Drawer, type DrawerPreset } from "@/components/ui/drawer"
import { definePlayground } from "@/demos/playground"
import type { Temperament } from "@/lib/motion"

import { primaryButton, secondaryButton } from "./_parts"

function PlaygroundStage(props: {
  preset: DrawerPreset
  temperament: Temperament
  draggable: boolean
  dismissible: boolean
}) {
  const [stage, setStage] = useState<HTMLDivElement | null>(null)
  return (
    <div
      ref={setStage}
      className="relative flex h-[28rem] w-full items-center justify-center overflow-clip rounded-xl bg-muted/40 p-4"
    >
      <Drawer.Root key={props.preset} modal={false} {...props}>
        <Drawer.Trigger className={primaryButton}>Open drawer</Drawer.Trigger>
        <Drawer.Portal container={stage}>
          <Drawer.Content aria-describedby={undefined}>
            <Drawer.Handle />
            <Drawer.Header>
              <Drawer.Title className="flex-1">Project A</Drawer.Title>
              <Drawer.Close />
            </Drawer.Header>
            <Drawer.Body>
              <p className="text-sm text-muted-foreground">
                Drag the handle or the header, throw it, or focus the handle and use the arrow keys.
              </p>
              <p data-snap="0.9" className="text-sm text-muted-foreground">
                Shown only at the higher snap point.
              </p>
              {props.preset === "stacked" ? (
                <Drawer.Root preset="stacked" modal={false} temperament={props.temperament}>
                  <Drawer.Trigger className={secondaryButton}>Open a second drawer</Drawer.Trigger>
                  <Drawer.Portal container={stage}>
                    <Drawer.Content aria-describedby={undefined}>
                      <Drawer.Handle />
                      <Drawer.Header>
                        <Drawer.Title className="flex-1">Second drawer</Drawer.Title>
                        <Drawer.Close />
                      </Drawer.Header>
                      <Drawer.Body>
                        <p className="text-sm text-muted-foreground">
                          The first drawer waits behind, 8 px back and 4% smaller.
                        </p>
                      </Drawer.Body>
                    </Drawer.Content>
                  </Drawer.Portal>
                </Drawer.Root>
              ) : null}
            </Drawer.Body>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  )
}

export default definePlayground({
  component: "Drawer.Root",
  controls: {
    preset: { type: "select", options: ["bottom", "side", "stacked"], default: "bottom" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    draggable: { type: "boolean", default: true },
    dismissible: { type: "boolean", default: true },
  },
  render: (props) => <PlaygroundStage {...props} />,
})
