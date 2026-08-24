import { ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import clsx from 'clsx'
import type { JobStatus } from '@shared/types'

export function ProgressRing({
  progress,
  size = 76,
  stroke = 4,
  status,
  children,
  showLabel = true
}: {
  progress: number
  size?: number
  stroke?: number
  status?: JobStatus | 'idle'
  children?: ReactNode
  showLabel?: boolean
}): JSX.Element {
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const clamped = Math.max(0, Math.min(100, progress))
  const offset = circ * (1 - clamped / 100)
  const done = status === 'done'
  const failed = status === 'failed'
  const active = status === 'running' || status === 'queued'

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <div className="absolute inset-[6px] overflow-hidden rounded-xl">{children}</div>

      <svg className="ring-rotate absolute inset-0" width={size} height={size}>
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent-start)" />
            <stop offset="1" stopColor="var(--accent-end)" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth={stroke + 2} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={stroke} />
        {(active || done || failed) && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={done ? 'var(--success)' : failed ? 'var(--error)' : 'url(#ringGrad)'}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={done || failed ? 0 : offset}
            style={{ transition: 'stroke-dashoffset 0.35s cubic-bezier(0.4,0,0.2,1)' }}
          />
        )}
      </svg>

      {showLabel && active && (
        <span className="mono absolute inset-0 flex items-center justify-center text-[13px] font-medium text-primary">
          {Math.round(clamped)}%
        </span>
      )}
      {(done || failed) && (
        <span
          className={clsx(
            'absolute inset-0 flex items-center justify-center rounded-xl backdrop-blur-[1px]',
            done ? 'bg-success/15' : 'bg-error/15'
          )}
        >
          <span
            className={clsx(
              'flex h-7 w-7 items-center justify-center rounded-full text-white',
              done ? 'bg-success' : 'bg-error'
            )}
          >
            {done ? <Check size={16} strokeWidth={3} /> : <X size={16} strokeWidth={3} />}
          </span>
        </span>
      )}
    </div>
  )
}
