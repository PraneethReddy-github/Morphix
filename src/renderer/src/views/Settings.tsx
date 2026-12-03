import { PATTERN_PRESETS } from '@shared/naming'
import { useStore, patternExample } from '../store'
import { api } from '../api'
import { Button, Check, Input, Select, Slider, cx } from '../components/ui'

export function SettingsView(): JSX.Element {
  const s = useStore((st) => st.settings)
  const engines = useStore((st) => st.engines)
  const appInfo = useStore((st) => st.appInfo)
  const set = useStore((st) => st.setSettings)
  const locate = useStore((st) => st.locateLibreOffice)

  if (!s) return <div className="p-8 text-sm text-muted">Loading…</div>

  const pickOutput = async (): Promise<void> => {
    const d = await api.files.pickFolder(s.outputDir)
    if (d) void set({ outputDir: d })
  }

  return (
    <div className="h-full bg-base text-default overflow-y-auto px-10 py-12">
      <div className="max-w-[720px] mx-auto space-y-12 pb-12">

        <div>
          <SectionTitle title="Output" />
          <div className="space-y-6">
            <SettingItem
              id="default-output"
              title="Output: Default Folder"
              description="The default location where processed files will be saved."
            >
              <div className="flex gap-2 max-w-[400px]">
                <Input className="mono text-xs flex-1" readOnly value={s.outputDir} />
                <Button onClick={pickOutput}>Browse…</Button>
              </div>
            </SettingItem>

            <SettingItem
              id="same-folder"
              title="Output: Same Folder As Input"
              description="If enabled, files will be saved next to the original input file instead of the default folder."
            >
              <Check
                checked={s.sameFolderAsInput}
                onChange={(v) => void set({ sameFolderAsInput: v })}
                label="Save next to the input file"
              />
            </SettingItem>

            <SettingItem
              id="filename-pattern"
              title="Output: Filename Pattern"
              description={`Template for generated filenames. Example: ${patternExample(s.filenamePattern)}`}
            >
              <div className="space-y-3 max-w-[400px]">
                <Input
                  className="mono"
                  value={s.filenamePattern}
                  onChange={(e) => void set({ filenamePattern: e.target.value })}
                />
                <div className="flex flex-wrap gap-2 mt-2">
                  {PATTERN_PRESETS.map((p) => (
                    <button
                      key={p.pattern}
                      onClick={() => void set({ filenamePattern: p.pattern })}
                      className={cx(
                        'px-2 py-1 text-xs mono rounded border transition-colors',
                        s.filenamePattern === p.pattern ? 'border-accent text-accent bg-accent/5' : 'border-line text-muted hover:border-accent/50'
                      )}
                      title={p.label}
                    >
                      {p.pattern}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted">
                  Available Tokens: <span className="mono">{'{name} {ext} {date} {time} {tool}'}</span>
                </p>
              </div>
            </SettingItem>

            <SettingItem
              id="overwrite"
              title="Output: File Collision"
              description="Behavior when a file with the same name already exists in the destination folder."
            >
              <Select className="max-w-[300px]" value={s.overwrite} onChange={(e) => void set({ overwrite: e.target.value as never })}>
                <option value="rename">Auto-rename (e.g. report (1).pdf)</option>
                <option value="ask">Ask every time</option>
                <option value="overwrite">Overwrite silently</option>
              </Select>
            </SettingItem>
          </div>
        </div>

        <div>
          <SectionTitle title="Engines" />
          <div className="space-y-6">
            <EngineSetting
              title="LibreOffice"
              ok={!!engines?.libreoffice.found}
              detail={engines?.libreoffice.path ?? 'Not found'}
              description="Required for document conversions (Word, Excel, PowerPoint to PDF)."
              action={<Button onClick={() => void locate()}>Locate Path</Button>}
            />
          </div>
        </div>

        <div>
          <SectionTitle title="Behavior" />
          <div className="space-y-6">
            <SettingItem
              id="minimize"
              title="Behavior: Minimize to Tray"
              description="Keep Morphix running in the background when the main window is closed."
            >
              <Check
                checked={s.minimizeToTray}
                onChange={(v) => void set({ minimizeToTray: v })}
                label="Minimize to the tray instead of quitting"
              />
            </SettingItem>

            <SettingItem
              id="notify"
              title="Behavior: Notifications"
              description="Show an OS notification when a file finishes processing."
            >
              <Check
                checked={s.notifyOnComplete}
                onChange={(v) => void set({ notifyOnComplete: v })}
                label="Notify when a save completes"
              />
            </SettingItem>
          </div>
        </div>

        <div>
          <SectionTitle title="Appearance" />
          <div className="space-y-6">
            <SettingItem
              id="theme"
              title="Appearance: Theme"
              description="Select the color theme for the application interface."
            >
              <Select className="max-w-[200px]" value={s.theme} onChange={(e) => void set({ theme: e.target.value as never })}>
                <option value="dark">Dark</option>
                <option value="light">Light</option>
                <option value="system">System Settings</option>
              </Select>
            </SettingItem>

            <SettingItem
              id="sidebar-vis"
              title="Appearance: Sidebar Visibility"
              description="Toggle the visibility of the left sidebar."
            >
              <Check checked={s.sidebarVisible} onChange={(v) => void set({ sidebarVisible: v })} label="Show the sidebar (Ctrl+B)" />
            </SettingItem>

            <SettingItem
              id="preview-vis"
              title="Appearance: Preview Pane"
              description="Toggle the visibility of the file preview pane."
            >
              <Check
                checked={s.previewVisible}
                onChange={(v) => void set({ previewVisible: v })}
                label="Show the preview pane (Ctrl+Alt+B)"
              />
            </SettingItem>
          </div>
        </div>

        <div>
          <SectionTitle title="About" />
          <div className="space-y-2">
            <div className="font-medium text-lg">Morphix</div>
            <div className="text-sm text-muted">Version {appInfo?.version}</div>
            <div className="text-sm text-muted">Platform: {appInfo?.platform}</div>
          </div>
        </div>

      </div>
    </div>
  )
}

function SectionTitle({ title }: { title: string }) {
  return (
    <h2 className="text-2xl font-semibold mb-6 pb-2 border-b border-line text-default">{title}</h2>
  )
}

function SettingItem({
  id,
  title,
  description,
  children
}: {
  id: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5 max-w-[600px]">
      <label htmlFor={id} className="text-sm font-medium text-default cursor-pointer">
        {title}
      </label>
      <div className="text-xs text-muted mb-2 leading-relaxed">
        {description}
      </div>
      <div>
        {children}
      </div>
    </div>
  )
}

function EngineSetting({
  title,
  ok,
  detail,
  description,
  action
}: {
  title: string
  ok: boolean
  detail: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5 max-w-[600px]">
      <div className="text-sm font-medium text-default flex items-center gap-2">
        {title}
        <span className={cx('px-1.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider', ok ? 'bg-ok/10 text-ok' : 'bg-err/10 text-err')}>
          {ok ? 'Installed' : 'Missing'}
        </span>
      </div>
      <div className="text-xs text-muted mb-2 leading-relaxed">
        {description}
      </div>
      <div className="flex items-center gap-3">
        <Input className="mono text-xs flex-1 max-w-[400px]" readOnly value={detail} />
        {action}
      </div>
    </div>
  )
}
