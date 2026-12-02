import { ShimmerButton } from "@/components/ui/shimmer-button"

export default function ShimmerButtonVariantsDemo() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <ShimmerButton size="sm" variant="neutral">
        Invite
      </ShimmerButton>
      <ShimmerButton>Publish</ShimmerButton>
      <ShimmerButton disabled>No changes</ShimmerButton>
      <ShimmerButton asChild size="lg">
        <a href="#review">
          Review changes
          <svg
            aria-hidden
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            className="transition-transform duration-200 ease-out group-hover/shimmer:translate-x-0.5"
          >
            <path d="M3 8h10M9 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      </ShimmerButton>
    </div>
  )
}
