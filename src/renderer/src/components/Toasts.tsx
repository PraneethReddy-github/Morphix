import { useStore } from '../store'

/** Bottom-right, flat, bordered. No icons in circles, no animation flourishes. */
export function Toasts(): JSX.Element {
  const toasts = useStore((s) => s.toasts)
  const drop = useStore((s) => s.dropToast)

  return (
    <div className="fixed bottom-8 right-4 z-40 flex flex-col-reverse gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="bg-card border border-line rounded px-3 py-2 text-sm flex items-center gap-4 min-w-[260px] shadow-lg"
        >
          <span className="flex-1 truncate">{t.msg}</span>
          {t.action && (
            <button
              className="text-accent hover:underline shrink-0"
              onClick={() => {
                t.action!.run()
                drop(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
