import { FolderOpen, Wand2, RefreshCw, CheckCircle2, XCircle, Download } from 'lucide-react'
import type { AppSettings, OverwriteMode, ThemeMode } from '@shared/types'
import { useStore } from '../store/useStore'
import { Field, Segmented, Slider, Toggle, Button } from '../components/ui'
import { basename } from '../lib/path'

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="card p-5">
      <h3 className="text-[14px] font-semibold text-primary">{title}</h3>
      {desc && <p className="mt-0.5 text-[12px] text-muted">{desc}</p>}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </div>
  )
}

function PathRow({
  label,
  value,
  found,
  version,
  onPick,
  onAuto
}: {
  label: string
  value: string | null
  found: boolean
  version?: string | null
  onPick: () => void
  onAuto: () => void
}): JSX.Element {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-lg border border-border bg-base px-3 py-2">
          {found ? <CheckCircle2 size={14} className="text-success" /> : <XCircle size={14} className="text-error" />}
          <span className="mono flex-1 truncate text-[12px] text-primary">{value || (found ? 'Auto-detected' : 'Not found')}</span>
        </div>
        <Button variant="ghost" className="py-2" onClick={onPick}>
          <FolderOpen size={14} /> Browse
        </Button>
        <Button variant="subtle" className="py-2" onClick={onAuto}>
          <Wand2 size={14} /> Auto
        </Button>
      </div>
      {version && <span className="mono text-[10.5px] text-muted">{version}</span>}
    </Field>
  )
}

export function SettingsView(): JSX.Element {
  const settings = useStore((s) => s.settings)
  const tools = useStore((s) => s.tools)
  const update = useStore((s) => s.updateSettings)
  const setTools = useStore((s) => s.setTools)
  const pushToast = useStore((s) => s.pushToast)

  if (!settings) return <div className="p-6 text-muted">Loading settings…</div>

  const set = (patch: Partial<AppSettings>): void => {
    void update(patch)
  }

  const pickFfmpeg = async (): Promise<void> => {
    const p = await window.morphix.openFiles()
    if (p[0]) set({ ffmpegPath: p[0] })
  }
  const pickLo = async (): Promise<void> => {
    const p = await window.morphix.openFiles()
    if (p[0]) set({ libreOfficePath: p[0] })
  }
  const redetect = async (): Promise<void> => {
    const t = await window.morphix.detectTools(true)
    setTools(t)
    pushToast({ kind: 'info', title: 'Re-scanned toolchain' })
  }

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1 className="mb-1 text-xl font-bold tracking-tight text-primary">Settings</h1>
      <p className="mb-5 text-[12.5px] text-muted">Configure output, toolchain, performance and appearance.</p>

      <div className="flex flex-col gap-4">
        <Section title="Output" desc="Where converted files are saved and how they are named.">
          <Toggle
            checked={settings.sameAsInput}
            onChange={(b) => set({ sameAsInput: b })}
            label="Save in the same folder as the input file"
          />
          {!settings.sameAsInput && (
            <Field label="Default output folder">
              <button
                onClick={async () => {
                  const dir = await window.morphix.pickOutputDir()
                  if (dir) set({ outputDir: dir })
                }}
                className="card flex items-center gap-2 px-3 py-2.5 text-left hover:bg-hover"
              >
                <FolderOpen size={15} className="text-[var(--accent-start)]" />
                <span className="mono flex-1 truncate text-[12px] text-primary">{settings.outputDir || 'Choose a folder…'}</span>
                <span className="text-[11px] text-muted">Change</span>
              </button>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Filename prefix">
              <input className="input" value={settings.filenamePrefix} onChange={(e) => set({ filenamePrefix: e.target.value })} placeholder="(none)" />
            </Field>
            <Field label="Filename suffix" hint="e.g. result_morphix.png">
              <input className="input" value={settings.filenameSuffix} onChange={(e) => set({ filenameSuffix: e.target.value })} placeholder="_morphix" />
            </Field>
          </div>
          <Field label="When the output file already exists">
            <Segmented<OverwriteMode>
              value={settings.overwrite}
              onChange={(v) => set({ overwrite: v })}
              options={[
                { value: 'ask', label: 'Ask' },
                { value: 'overwrite', label: 'Overwrite' },
                { value: 'rename', label: 'Auto-rename' }
              ]}
            />
          </Field>
        </Section>

        <Section title="Toolchain" desc="External engines used for conversions.">
          <PathRow
            label="ffmpeg (video & audio)"
            value={settings.ffmpegPath}
            found={!!tools?.ffmpeg.found}
            version={tools?.ffmpeg.bundled ? 'Using bundled ffmpeg' : tools?.ffmpeg.version}
            onPick={pickFfmpeg}
            onAuto={() => set({ ffmpegPath: null })}
          />
          <PathRow
            label="LibreOffice (documents)"
            value={settings.libreOfficePath}
            found={!!tools?.libreoffice.found}
            version={tools?.libreoffice.version}
            onPick={pickLo}
            onAuto={() => set({ libreOfficePath: null })}
          />
          <Button variant="subtle" className="self-start" onClick={redetect}>
            <RefreshCw size={14} /> Re-scan toolchain
          </Button>
        </Section>

        <Section title="Performance">
          <Field label={`Concurrent jobs · ${settings.concurrentJobs}`} hint="How many conversions run in parallel (1–4).">
            <Slider value={settings.concurrentJobs} min={1} max={4} onChange={(v) => set({ concurrentJobs: v })} />
          </Field>
        </Section>

        <Section title="Appearance & behaviour">
          <Field label="Theme">
            <Segmented<ThemeMode>
              value={settings.theme}
              onChange={(v) => {
                set({ theme: v })
                document.documentElement.classList.toggle('light', v === 'light')
                document.documentElement.classList.toggle('dark', v !== 'light')
              }}
              options={[
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
                { value: 'system', label: 'System' }
              ]}
            />
          </Field>
          <Toggle checked={settings.notifications} onChange={(b) => set({ notifications: b })} label="System notification when a conversion completes" />
          <Toggle checked={settings.minimizeToTray} onChange={(b) => set({ minimizeToTray: b })} label="Keep running in the system tray when window is closed" />
        </Section>

        <Section title="About">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[13px] font-medium text-primary">Morphix v1.0.0</p>
              <p className="text-[11.5px] text-muted">Convert anything. Instantly.</p>
            </div>
            <Button
              variant="ghost"
              onClick={async () => {
                const r = await window.morphix.checkUpdates()
                pushToast({ kind: r.upToDate ? 'success' : 'info', title: r.upToDate ? 'You’re up to date' : `Update available: ${r.latest}` })
              }}
            >
              <Download size={14} /> Check for Updates
            </Button>
          </div>
        </Section>
      </div>
    </div>
  )
}
