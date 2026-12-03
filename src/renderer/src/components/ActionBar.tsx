import type { ReactNode } from 'react'
import { AUTO_TOOLS, useJobIds, useStore } from '../store'
import { Button } from './ui'

/** Bottom of the work area. Primary action is the only accent button on screen. */
export function ActionBar({ label = 'Convert', disabled = false, children }: { label?: string; disabled?: boolean; children?: ReactNode }): JSX.Element | null {
  const tool = useStore((s) => s.tool)
  const files = useStore((s) => s.files)
  const jobs = useStore((s) => s.jobs)
  const ids = useJobIds()
  const previewAll = useStore((s) => s.previewAll)
  const cancel = useStore((s) => s.cancel)

  if (!files.length) return null

  // Auto-preview tools have no button — the result is always live.
  const auto = AUTO_TOOLS.has(tool)
  const running = ids.filter((id) => jobs[id]?.stage === 'running')

  return (
    <div className="shrink-0 border-t border-line px-3 py-2 flex items-center gap-2">
      {children}
      <div className="flex-1" />
      {running.length > 0 ? (
        <Button onClick={() => running.forEach(cancel)}>Cancel</Button>
      ) : (
        !auto && (
          <Button variant="primary" disabled={disabled} onClick={() => void previewAll()} title="Ctrl+Enter">
            {label}
          </Button>
        )
      )}
    </div>
  )
}
