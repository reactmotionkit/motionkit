"use client"

import { DeepPress } from "@/components/effects/deep-press"

// Placeholder payout: a fictional marketplace and amount, with the colors set in hex.
export default function DeepPressPayoutDemo() {
  return (
    <div className="grid min-h-svh place-items-center bg-[#10231c] p-4 text-[#e8f3ee]">
      <section className="w-full max-w-[380px] rounded-2xl bg-[#17322a] p-5 sm:p-6">
        <p className="text-xs font-medium text-[#a9c7bb]">Mercato Alto · Weekly payout</p>
        <p className="mt-2 text-3xl font-semibold tabular-nums">€ 4,812.60</p>
        <p className="mt-1 text-sm text-[#a9c7bb]">To the account ending in 0417</p>
        <div className="mt-6 pb-8">
          <DeepPress
            preset="arcade"
            size="lg"
            className="w-full"
            color="#f2b84b"
            wallColor="#9c6a12"
            confirmColor="#3ddc97"
            textColor="#2a1c04"
            confirmTextColor="#06281b"
            confirmLabel="Sent"
          >
            Hold to send
          </DeepPress>
        </div>
      </section>
    </div>
  )
}
