# Morphix

**Morphix** is a desktop toolkit for converting and editing PDFs, images, documents, video, and audio. File processing runs locally.

## Download

Get the Windows installer (`.exe`), Linux AppImage, or Debian package (`.deb`) from [GitHub Releases](https://github.com/PraneethReddy-github/Morphix/releases/latest). On Linux, make the AppImage executable before opening it, or install the `.deb` with your package manager.

## What's new in v1.2.0

- **PDF Edit / Sign** adds text, images, and drawn signatures. Click existing text to place a replacement. Whiteout and Blur are available for visual edits. Redact draws solid masks and rebuilds the PDF from page images with metadata stripped.
- **PDF page tools** offer faster thumbnails, drag-to-reorder, and per-page rotation. PDF-to-TXT extracts selectable text directly. PDF editing can open files that require an owner password only when QPDF or Ghostscript is available.
- **Image tools** add 90°, 180°, and 270° rotation, horizontal and vertical flipping, and PNG compression with a quality slider.
- **Document conversion** adds Markdown inputs and improves HTML-to-Office and CSV conversion.
- **Desktop workflow** adds grouped tool navigation, a refreshed settings screen, window position and size restore, and support for opening files in the running app.
- **Preview reliability** improves job replacement, cancellation, and temporary-file cleanup. Video conversion maps the quality slider to the encoder's quality scale.

---

## 💡 Core Concept: Preview Before Save

Unlike standard file converters that write output files directly to your disk, Morphix uses an **In-Memory & Temp Workspace Pipeline**:

1. **Input**: Drop any file to view its original preview and technical metadata.
2. **Configure**: Select target formats, resolutions, trim markers, compression levels, or page ranges.
3. **Preview**: Morphix processes the file in memory or in an isolated temporary workspace. Inspect the **Before/After** comparison (image split slider, video preview, audio waveform, or PDF page grid) with real output sizes before committing.
4. **Save**: Click **Save** to move the result to your destination folder, or click **Discard** to remove the preview. Set your file collision preference in Settings.

---

## ✨ Features & Tools

### 📑 PDF Tools
* **Edit & Sign**: Add text, images, and drawn signatures. Replace visible text with a whiteout overlay and new text. Use **Redact** for sensitive content. Redacted exports have image-based pages, so original text selection, links, and forms are lost.
* **Merge PDFs**: Combine multiple PDFs into a single document with drag-and-drop page reordering.
* **Split PDF**: Extract page ranges (`report_p1-3.pdf`) or export every page individually (`report_p01.pdf`).
* **Remove & Extract Pages**: Interactively select and remove unwanted pages or extract specific pages.
* **Rotate & Reorder Pages**: Rotate individual pages ($90^\circ, 180^\circ, 270^\circ$) and adjust page sequence.
* **Compress PDF**: Structural optimization and DPI scaling presets (Screen 72 DPI, Ebook 150 DPI, Print 300 DPI) with optional Ghostscript integration.
* **Watermark**: Overlay text watermarks with position grids, opacity, font size, and rotation control.
* **Page Numbers**: Add customizable header or footer page numbers across documents.
* **Protect & Unlock**: Encrypt PDFs with passwords or remove protection from unlocked PDFs.
* **PDF ↔ Images**: Export PDF pages into organized image folders, or combine image collections into a single PDF.

### 🖼️ Image Tools
* **Rotate & Flip**: Rotate 90°/180°/270° and mirror horizontally or vertically, with live preview.
* **Resize & Crop**: Scale images by exact pixels or percentages with aspect ratio locking, or crop visually using handles.
* **Compression**: Adjust quality for PNG, JPG, WebP, or AVIF and compare output size before saving.
* **Format Conversion**: Convert between `PNG`, `JPG`, `WebP`, `AVIF`, `TIFF`, `BMP`, `GIF`, and `ICO`.
* **ICO Generator**: Build multi-resolution `.ico` icon files containing 16x16 up to 256x256 frame sizes.

### 🎥 Video Tools
* **Precision Trim**: Scrubber timeline with frame-stepping (`.` / `,`) and start/end markers.
* **Video Compression**: CRF quality controls (Low 28, Medium 23, High 18) and resolution downscaling (2160p down to 480p).
* **Format Conversion**: Convert across `MP4`, `MKV`, `MOV`, `WebM`, and `AVI`.
* **Video ↔ GIF**: Create high-quality animated GIFs using `palettegen` color quantization filters.
* **Audio Extractor**: Demux audio directly into `MP3`, `WAV`, `AAC`, or `FLAC`.
* **Subtitles**: Soft-mux or hard-burn `SRT` and `VTT` subtitle tracks.

### 🎵 Audio Tools
* **Format Conversion**: Convert between `MP3`, `WAV`, `FLAC`, `AAC`, `OGG`, `OPUS`, and `M4A`.
* **Waveform Trim**: Visual trimming on interactive audio waveforms using `wavesurfer.js`.
* **Merge Audio**: Concatenate multiple audio files into a single track.
* **Bitrate Scaler**: Adjust audio bitrates from 64 kbps to 320 kbps.
* **Loudness Normalization**: Normalize volume levels to international EBU R128 standards via FFmpeg `loudnorm`.

### 🔄 Universal File Converter
* Convert among supported Office documents, presentations, spreadsheets, image formats, media formats, and text formats such as Markdown and HTML.
* Extract text from PDFs with a selectable text layer. Scanned pages require OCR.
* Batch conversion mode to apply uniform format and quality settings across multiple files.

---

## ⚙️ How It Works Under the Hood

Morphix processes files locally. Installed builds contact GitHub to check for application updates.

```
┌─────────────────────────────────────────────────────────┐
│                      Morphix UI                         │
│         React 18 + TypeScript + Tailwind CSS            │
└────────────────────────────┬────────────────────────────┘
                             │  Typed IPC Bridge
┌────────────────────────────▼────────────────────────────┐
│                    Electron Main Process                │
│                                                         │
│  ├─ Image Engine:  Skia (@napi-rs/canvas) + utif2       │
│  ├─ PDF Engine:    pdf-lib + pdfjs-dist                 │
│  ├─ Media Engine:  FFmpeg + FFprobe (Child Process)     │
│  └─ Doc Engine:    LibreOffice Headless CLI (soffice)   │
└─────────────────────────────────────────────────────────┘
```

* **Process Isolation**: The renderer UI enforces process separation (`contextIsolation: true`, `nodeIntegration: false`) and communicates with native main process engines strictly via typed Electron IPC channels (`ipcRenderer.invoke`).
* **Skia Canvas Image Engine**: Built with `@napi-rs/canvas` (Skia) instead of Sharp. This avoids Linux `glib`/`libvips` symbol clashes and SIGSEGV crashes in Electron binaries while providing fast native rendering.
* **FFmpeg Subprocess Execution**: Spawns bundled `ffmpeg` and `ffprobe` binaries via `child_process.spawn`. Monitors `pipe:1` output streams to compute real-time progress percentages.
* **LibreOffice Headless Integration**: Auto-detects local LibreOffice installations (`soffice`) and executes headless conversions inside isolated user profile directories (`-env:UserInstallation`) to prevent lock collisions.
* **Streaming Protocol**: Custom `morphix-preview://` protocol streams preview files using HTTP range requests directly into preview elements without loading large files into UI memory.

---

## 🚀 How to Run & Build

### Prerequisites
* **Node.js** 22 and npm
* **LibreOffice** *(optional, needed for office document conversions like DOCX ➔ PDF)*

### 1. Installation
Clone the repository and install dependencies:
```bash
git clone https://github.com/PraneethReddy-github/Morphix.git
cd Morphix
npm ci
```

### 2. Run Locally (Development)
Start the application with hot-reloading:
```bash
npm run dev
```

### 3. Build & Typecheck
Verify TypeScript types and compile code:
```bash
npm run build
```

### 4. Package Desktop Binaries
Build platform-specific standalone executables:
```bash
# Package for Linux (.AppImage and .deb)
npm run build:linux -- --publish never

# Package for Windows (.exe installer via NSIS)
npm run build:win -- --publish never
```
Outputs are generated in the `release/` directory.

### 5. Publish a GitHub Release

Set the version in `package.json` and `package-lock.json` with
`npm version <version> --no-git-tag-version`. Commit and push, then push the
matching tag (for example, `v1.2.0`). The **Release** workflow builds the
Windows installer, Linux AppImage, and Debian package and publishes them to
[GitHub Releases](https://github.com/PraneethReddy-github/Morphix/releases).
Run the workflow manually to build test installers as Actions artifacts.

Installed builds check GitHub for updates at launch. Choose **Download update**
when prompted and quit Morphix to install it. Debian may ask for administrator
authentication. File conversions run locally.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + O` | Open file selector |
| `Ctrl + Enter` | Run preview / Convert queued files |
| `Ctrl + S` | Save preview result to disk |
| `Ctrl + Shift + O` | Open output destination folder |
| `Ctrl + B` | Toggle left sidebar |
| `Ctrl + Alt + B` | Toggle right preview pane |
| `Delete` | Remove selected file from queue |
| `,` / `.` | Step 1 frame backward / forward in video scrubber |

---

## 📄 License
MIT.
