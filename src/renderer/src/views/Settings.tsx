import { PATTERN_PRESETS } from '@shared/naming'
import { useStore, patternExample } from '../store'
import { api } from '../api'
import { Button, Check, Field, Input, Select, Slider, cx } from '../components/ui'

export function SettingsView(): JSX.Element {
  const s = useStore((st) => st.settings)
  const engines = useStore((st) => st.engines)
  const appInfo = useStore((st) => st.appInfo)
  const set = useStore((st) => st.setSettings)
  const locate = useStore((st) => st.locateLibreOffice)

  if (!s) return <div className="p-4 text-sm text-muted">Loading…</div>

  const pickOutput = async (): Promise<void> => {
    const d = await api.files.pickFolder(s.outputDir)
    if (d) void set({ outputDir: d })
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-[640px] p-4 space-y-6">
        <Section title="Output">
          <Field label="Default output folder">
            <div className="flex gap-2">
              <Input className="mono text-xs" readOnly value={s.outputDir} />
              <Button onClick={pickOutput}>Browse…</Button>
            </div>
          </Field>
          <Check
            checked={s.sameFolderAsInput}
            onChange={(v) => void set({ sameFolderAsInput: v })}
            label="Save next to the input file"
          />

          <Field label="Filename pattern" hint={`Example: ${patternExample(s.filenamePattern)}`}>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {PATTERN_PRESETS.map((p) => (
                  <button
                    key={p.pattern}
                    onClick={() => void set({ filenamePattern: p.pattern })}
                    className={cx(
                      'btn h-[22px] text-xs mono',
                      s.filenamePattern === p.pattern && 'border-accent text-bright'
                    )}
                    title={p.label}
                  >
                    {p.pattern}
                  </button>
                ))}
              </div>
              <Input
                className="mono"
                value={s.filenamePattern}
                onChange={(e) => void set({ filenamePattern: e.target.value })}
              />
              <p className="text-xs text-muted">
                Tokens: <span className="mono">{'{name} {ext} {date} {time} {tool}'}</span>
              </p>
            </div>
          </Field>

          <Field label="When the file already exists">
            <Select value={s.overwrite} onChange={(e) => void set({ overwrite: e.target.value as never })}>
              <option value="rename">Auto-rename — report (1).pdf</option>
              <option value="ask">Ask every time</option>
              <option value="overwrite">Overwrite silently</option>
            </Select>
          </Field>
        </Section>

        <Section title="Engines">
          <Engine
            name="ffmpeg"
            ok={!!engines?.ffmpeg.found}
            detail={engines?.ffmpeg.version ? `${engines.ffmpeg.version} · bundled` : 'bundled'}
          />
          <Engine
            name="LibreOffice"
            ok={!!engines?.libreoffice.found}
            detail={engines?.libreoffice.path ?? 'Not found — document conversions are disabled'}
            action={<Button onClick={() => void locate()}>Locate…</Button>}
          />
          <Engine
            name="Ghostscript"
            ok={!!engines?.ghostscript.found}
            detail={
              engines?.ghostscript.found
                ? `${engines.ghostscript.version ?? ''} · used for PDF compression`
                : 'Optional — without it, PDF compression only optimizes structure'
            }
          />
          <Engine
            name="qpdf"
            ok={!!engines?.qpdf.found}
            detail={engines?.qpdf.found ? 'Used for PDF passwords' : 'Optional — Ghostscript is used instead'}
          />
        </Section>

        <Section title="Behavior">
          <Slider
            label="Concurrent jobs"
            min={1}
            max={4}
            value={s.concurrency}
            onChange={(v) => void set({ concurrency: v })}
          />
          <Check
            checked={s.minimizeToTray}
            onChange={(v) => void set({ minimizeToTray: v })}
            label="Minimize to the tray instead of quitting"
          />
          <Check
            checked={s.notifyOnComplete}
            onChange={(v) => void set({ notifyOnComplete: v })}
            label="Notify when a save completes"
          />
        </Section>

        <Section title="Appearance">
          <Field label="Theme">
            <Select value={s.theme} onChange={(e) => void set({ theme: e.target.value as never })}>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
              <option value="system">System</option>
            </Select>
          </Field>
          <Check checked={s.sidebarVisible} onChange={(v) => void set({ sidebarVisible: v })} label="Show the sidebar (Ctrl+B)" />
          <Check
            checked={s.previewVisible}
            onChange={(v) => void set({ previewVisible: v })}
            label="Show the preview pane (Ctrl+Alt+B)"
          />
        </Section>

        <Section title="About">
          <p className="text-xs text-muted mono">
            Morphix {appInfo?.version} · {appInfo?.platform}
          </p>
          <p className="text-xs text-muted">
            Works fully offline. No telemetry, no update pings, no network calls of any kind.
          </p>
        </Section>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <section>
      <h2 className="text-xs uppercase tracking-wide text-muted border-b border-line pb-1 mb-3">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

/** Status dot + path. Green when present, red when the tool needs it and it isn't. */
function Engine({
  name,
  ok,
  detail,
  action
}: {
  name: string
  ok: boolean
  detail: string
  action?: React.ReactNode
}): JSX.Element {
  return (
    <div className="flex items-center gap-3">
      <span className={cx('w-2 h-2 rounded-full shrink-0', ok ? 'bg-ok' : 'bg-err')} />
      <span className="w-[92px] shrink-0">{name}</span>
      <span className="mono text-xs text-muted truncate flex-1" title={detail}>
        {detail}
      </span>
      {action}
    </div>
  )
}
