import { TangramWord } from "@/components/ui/tangram-word"

const FOCUS = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"

/**
 * A workspace list in an account menu. The active workspace's short name uses the seams preset:
 * pointing at it parts and lifts the pieces without folding the word. The archived one is read-only,
 * so its word is drawn with `interactive={false}` and stays still under the pointer.
 */
export default function TangramWordWorkspaces() {
  return (
    <div className="@container w-full">
      <div className="mx-auto flex max-w-xl flex-col gap-3 rounded-2xl border bg-card p-5 text-card-foreground shadow-sm @lg:p-6">
        <p className="text-xs font-medium text-muted-foreground">Workspaces</p>
        <a
          href="#atlas"
          data-workspace="active"
          className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 hover:bg-muted/50 ${FOCUS}`}
        >
          <TangramWord preset="seams" size={64} intro={false}>
            ATLAS
          </TangramWord>
          <span className="flex flex-col items-start text-sm @sm:items-end">
            <span className="font-medium">Active</span>
            <span className="text-muted-foreground">12 members · Pro plan</span>
          </span>
        </a>
        <div
          data-workspace="archived"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed p-4"
        >
          <TangramWord size={64} intro={false} interactive={false}>
            NOVA
          </TangramWord>
          <span className="flex flex-col items-start text-sm @sm:items-end">
            <span className="font-medium">Archived</span>
            <span className="text-muted-foreground">Read-only since March</span>
          </span>
        </div>
      </div>
    </div>
  )
}
