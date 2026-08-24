import { useEffect, useState } from 'react'
import { api } from '../api'

/** VS Code's titlebar: 32px, muted app name, no logo, 46px window controls. */
export function Titlebar(): JSX.Element {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void api.window.isMaximized().then(setMaximized)
    return api.window.onMaximizedChange(setMaximized)
  }, [])

  return (
    <div className="h-8 flex items-stretch bg-panel border-b border-line select-none shrink-0">
      <div className="flex items-center px-3 text-sm text-muted no-drag">Morphix</div>
      <div className="flex-1 drag" onDoubleClick={() => api.window.maximize()} />
      <div className="flex no-drag">
        <Ctl onClick={() => api.window.minimize()} label="Minimize">
          <svg width="10" height="10" viewBox="0 0 10 10">
            <rect x="0" y="4.5" width="10" height="1" fill="currentColor" />
          </svg>
        </Ctl>
        <Ctl onClick={() => api.window.maximize()} label={maximized ? 'Restore' : 'Maximize'}>
          {maximized ? (
            <svg width="10" height="10" viewBox="0 0 10 10">
              <rect x="0.5" y="2.5" width="6" height="6" fill="none" stroke="currentColor" />
              <path d="M2.5 2.5V0.5H9.5V7.5H7.5" fill="none" stroke="currentColor" />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10">
              <rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" />
            </svg>
          )}
        </Ctl>
        <Ctl onClick={() => api.window.close()} label="Close" close>
          <svg width="10" height="10" viewBox="0 0 10 10">
            <path d="M0 0L10 10M10 0L0 10" stroke="currentColor" />
          </svg>
        </Ctl>
      </div>
    </div>
  )
}

function Ctl({
  children,
  onClick,
  label,
  close
}: {
  children: React.ReactNode
  onClick: () => void
  label: string
  close?: boolean
}): JSX.Element {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={
        'w-[46px] grid place-content-center text-fg ' +
        (close ? 'hover:bg-[#E81123] hover:text-white' : 'hover:bg-hover')
      }
    >
      {children}
    </button>
  )
}
