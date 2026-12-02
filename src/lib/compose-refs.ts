import type { Ref, RefCallback } from "react"

/**
 * Combines several refs (callback or object) into one callback ref.
 * On detach, object refs are cleared, callback refs that returned a cleanup
 * have it called, and the others receive `null` (React 19 semantics).
 */
export function composeRefs<T>(...refs: (Ref<T> | undefined)[]): RefCallback<T> {
  return (node) => {
    const detach: (() => void)[] = []
    for (const ref of refs) {
      if (typeof ref === "function") {
        const cleanup = ref(node)
        detach.push(typeof cleanup === "function" ? cleanup : () => ref(null))
      } else if (ref) {
        ref.current = node
        detach.push(() => {
          ref.current = null
        })
      }
    }
    return () => {
      for (const fn of detach) fn()
    }
  }
}
