import type { ReactNode, InputHTMLAttributes, SelectHTMLAttributes, ButtonHTMLAttributes } from 'react'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export function Button({
  variant = 'default',
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'danger' | 'icon' }): JSX.Element {
  const v =
    variant === 'primary' ? 'btn-primary' : variant === 'danger' ? 'btn-danger' : variant === 'icon' ? 'btn-icon' : ''
  return <button className={cx('btn', v, className)} {...p} />
}

/** Label above a control. Dense, muted, 11px — an IDE inspector row. */
export function Field({
  label,
  hint,
  error,
  children,
  className
}: {
  label?: string
  hint?: string
  error?: string
  children: ReactNode
  className?: string
}): JSX.Element {
  return (
    <label className={cx('block', className)}>
      {label && <div className="text-xs text-muted mb-1">{label}</div>}
      {children}
      {error ? (
        <div className="text-xs text-err mt-1">{error}</div>
      ) : hint ? (
        <div className="text-xs text-muted mt-1 mono">{hint}</div>
      ) : null}
    </label>
  )
}

export function Input(p: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }): JSX.Element {
  const { invalid, className, ...rest } = p
  return <input className={cx('field', invalid && 'field-err', className)} {...rest} />
}

export function Select({
  className,
  children,
  ...p
}: SelectHTMLAttributes<HTMLSelectElement>): JSX.Element {
  return (
    <select className={cx('field', className)} {...p}>
      {children}
    </select>
  )
}

export function Check({
  checked,
  onChange,
  label,
  disabled
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}): JSX.Element {
  return (
    <label className={cx('flex items-center gap-2 h-6', disabled && 'opacity-50')}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

/** Slider + live mono value — the value is always visible, never a mystery. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  disabled
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (v: number) => void
  disabled?: boolean
}): JSX.Element {
  return (
    <div className={cx(disabled && 'opacity-50')}>
      <div className="flex justify-between text-xs text-muted mb-1">
        <span>{label}</span>
        <span className="mono text-fg">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--pct': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
      />
    </div>
  )
}

export function Badge({ children }: { children: ReactNode }): JSX.Element {
  return <span className="badge">{children}</span>
}

/** Section header inside the options panel. */
export function Group({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <div className="border-t border-line pt-3 mt-3 first:border-0 first:pt-0 first:mt-0">
      <div className="text-xs text-muted uppercase tracking-wide mb-2">{title}</div>
      <div className="space-y-3">{children}</div>
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }): JSX.Element {
  return <div className="h-full grid place-content-center text-muted text-sm px-6 text-center">{children}</div>
}

/** Middle-truncate: keeps the extension visible, which is what matters here. */
export function TruncPath({ text, className }: { text: string; className?: string }): JSX.Element {
  return (
    <span className={cx('min-w-0 truncate', className)} title={text} dir="rtl" style={{ textAlign: 'left' }}>
      &#x202A;{text}&#x202C;
    </span>
  )
}
