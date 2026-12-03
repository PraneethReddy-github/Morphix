import { useEffect, useState } from 'react'
import { useStore } from './store'
import { api } from './api'
import { useHDrag, useShortcuts } from './hooks'
import { Titlebar } from './components/Titlebar'
import { ActivityBar, Sidebar } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { LogDrawer } from './components/LogDrawer'
import { CollisionModal, ConfirmModal, SaveBar } from './components/SaveBar'
import { Toasts } from './components/Toasts'
import { Banner } from './components/Banner'
import { DropZone } from './components/DropZone'
import { PreviewPane } from './preview/PreviewPane'
import { ConvertView } from './views/Convert'
import { PdfToolsView } from './views/PdfTools'
import { ImageToolsView } from './views/ImageTools'
import { VideoToolsView } from './views/VideoTools'
import { AudioToolsView } from './views/AudioTools'
import { SettingsView } from './views/Settings'


export default function App(): JSX.Element {
  const init = useStore((s) => s.init)
  const files = useStore((s) => s.files)
  const section = useStore((s) => s.section)
  const tool = useStore((s) => s.tool)
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const addPaths = useStore((s) => s.addPaths)
  const openFiles = useStore((s) => s.openFiles)
  const previewAll = useStore((s) => s.previewAll)
  const save = useStore((s) => s.save)
  const activeJobId = useStore((s) => s.activeJobId)
  const jobs = useStore((s) => s.jobs)
  const selected = useStore((s) => s.selected)
  const removeFile = useStore((s) => s.removeFile)
  const selectAllPages = useStore((s) => s.selectAllPages)
  const [over, setOver] = useState(false)

  useEffect(() => {
    void init()
  }, [init])

  // Theme: Dark / Light / System.
  useEffect(() => {
    if (!settings) return
    const apply = (): void => {
      const sys = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
      document.documentElement.dataset.theme = settings.theme === 'system' ? sys : settings.theme
    }
    apply()
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [settings?.theme])

  const previewWidth = settings?.previewWidth ?? 360
  const drag = useHDrag({
    value: previewWidth,
    min: 280,
    max: Math.round(window.innerWidth / 2),
    invert: true,
    onChange: (previewWidth) => setSettings({ previewWidth })
  })

  useShortcuts({
    'ctrl+o': () => void openFiles(),
    'ctrl+enter': () => void previewAll(),
    'ctrl+s': () => {
      const id = activeJobId()
      if (id && jobs[id]?.stage === 'ready') void save(id)
    },
    'ctrl+b': () => setSettings({ sidebarVisible: !settings?.sidebarVisible }),
    'ctrl+alt+b': () => setSettings({ previewVisible: !settings?.previewVisible }),
    delete: () => selected && removeFile(selected),
    'ctrl+a': () => selectAllPages()
  })

  // Drag-drop anywhere in the window adds to the active tool.
  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    setOver(false)
    const paths = [...e.dataTransfer.files].map((f) => api.files.pathForFile(f)).filter(Boolean)
    if (paths.length) void addPaths(paths)
  }

  if (!settings) return <div className="h-full bg-base" />

  return (
    <div
      className="h-full flex flex-col bg-base text-fg"
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setOver(false)
      }}
      onDrop={onDrop}
    >
      <Titlebar />

      <div className="flex-1 min-h-0 flex">
        <ActivityBar />
        <Sidebar />

        {section !== 'settings' ? (
          files.length === 0 ? (
            <main className="flex-1 min-w-0 flex flex-col">
              <Banner />
              <div className="flex-1 min-h-0 flex p-6">
                <DropZone />
              </div>
            </main>
          ) : (
            <>
              {settings.previewVisible && (
                <main className="flex-1 min-w-0 flex flex-col bg-panel">
                  <PreviewPane />
                </main>
              )}

              {settings.previewVisible && (
                <div className="divider-v" data-dragging={drag.dragging} onMouseDown={drag.onMouseDown} />
              )}

              <aside
                className={`${settings.previewVisible ? 'shrink-0' : 'flex-1'} flex flex-col min-h-0`}
                style={settings.previewVisible ? { width: previewWidth } : {}}
              >
                <Banner />
                <div className="flex-1 min-h-0">
                  {tool === 'convert' ? <ConvertView /> : (
                    <>
                      {section === 'pdf' && <PdfToolsView />}
                      {section === 'image' && <ImageToolsView />}
                      {section === 'video' && <VideoToolsView />}
                      {section === 'audio' && <AudioToolsView />}
                    </>
                  )}
                </div>
              </aside>
            </>
          )
        ) : (
          <main className="flex-1 min-w-0 flex flex-col">
            <Banner />
            <div className="flex-1 min-h-0">
              <SettingsView />
            </div>
          </main>
        )}
      </div>

      <SaveBar />
      <LogDrawer />
      <StatusBar />

      <Toasts />
      <CollisionModal />
      <ConfirmModal />

      {/* Accent outline while a drag is over the window — no overlay, no marketing copy. */}
      {over && <div className="fixed inset-0 z-30 pointer-events-none border-2 border-accent" />}
    </div>
  )
}
// Trigger HMR
