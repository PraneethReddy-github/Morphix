/**
 * Video / audio engine. ffmpeg + ffprobe are spawned directly (args array, never a shell
 * string) and `-progress pipe:1` is parsed here — no fluent-ffmpeg.
 */
import { spawn } from 'node:child_process'
import path from 'node:path'
import type { Artifact, FileMeta, FileRef, Job, JobResult, Options } from '@shared/types'
import { AUDIO_CODEC_FOR, CRF_PRESETS, VIDEO_CODEC_FOR, kindOf } from '@shared/formats'
import { formatBytes, formatDuration, percentDelta } from '@shared/naming'
import { ffmpegPath, ffprobePath } from '../engines'
import { logCommand } from '../logs'
import { jobPath } from '../temp'
import type { RunCtx } from './router'

export interface MediaIO {
  outName: (ext: string, tool?: string) => string
  statArtifact: (tempPath: string, filename: string, subdir?: string) => Promise<Artifact>
}

const SAMPLE_SEC = 10
/** Common prefix: quiet, overwrite, machine-readable progress on stdout. */
const BASE = ['-hide_banner', '-y', '-progress', 'pipe:1', '-nostats', '-loglevel', 'error']

// ───────────────────────────── low-level runner ─────────────────────────────

interface FfOpts {
  jobId: string
  durationSec?: number
  signal?: AbortSignal
  onProgress?: (p: number) => void
  /** loudnorm's JSON only appears at info level; everything else stays quiet. */
  verbose?: boolean
}

const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n)

/** Resolves with the (tail of the) stderr — pass 1 of loudnorm needs to read it. */
function ff(args: string[], opts: FfOpts): Promise<string> {
  const bin = ffmpegPath()
  const argv = opts.verbose ? args.map((a, i) => (args[i - 1] === '-loglevel' ? 'info' : a)) : args
  logCommand(bin, argv, opts.jobId)

  return new Promise<string>((resolve, reject) => {
    const child = spawn(bin, argv, { stdio: ['ignore', 'pipe', 'pipe'] })
    const errRing: string[] = []
    let stdoutBuf = ''
    let killTimer: NodeJS.Timeout | undefined

    const abort = (): void => {
      child.kill('SIGTERM')
      killTimer = setTimeout(() => child.kill('SIGKILL'), 2000)
    }
    if (opts.signal?.aborted) abort()
    opts.signal?.addEventListener('abort', abort, { once: true })

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      stdoutBuf += chunk
      const lines = stdoutBuf.split('\n')
      stdoutBuf = lines.pop() ?? ''
      for (const line of lines) {
        const eq = line.indexOf('=')
        if (eq < 0 || !opts.onProgress) continue
        const key = line.slice(0, eq).trim()
        const val = line.slice(eq + 1).trim()
        // out_time_ms is microseconds despite the name; newer builds also emit out_time_us.
        if ((key === 'out_time_ms' || key === 'out_time_us') && opts.durationSec) {
          const us = Number(val)
          if (Number.isFinite(us)) opts.onProgress(clamp01(us / 1e6 / opts.durationSec))
        } else if (key === 'progress' && val === 'end') {
          opts.onProgress(1)
        }
      }
    })

    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      errRing.push(chunk)
      if (errRing.length > 200) errRing.splice(0, errRing.length - 200)
    })

    child.on('error', reject)
    child.on('close', (code) => {
      clearTimeout(killTimer)
      opts.signal?.removeEventListener('abort', abort)
      const stderr = errRing.join('')
      if (opts.signal?.aborted) return reject(new Error('Cancelled'))
      if (code === 0) return resolve(stderr)
      const tail = stderr.split(/\r?\n/).filter(Boolean).slice(-15).join('\n')
      reject(new Error(tail || `ffmpeg exited with code ${code}`))
    })
  })
}

export async function runFfmpeg(
  args: string[],
  opts: { jobId: string; durationSec?: number; signal?: AbortSignal; onProgress?: (p: number) => void }
): Promise<void> {
  await ff(args, opts)
}

// ───────────────────────────── probe ─────────────────────────────

function ratio(r: unknown): number | undefined {
  const m = /^(\d+)\/(\d+)$/.exec(String(r ?? ''))
  if (!m) return undefined
  const d = Number(m[2])
  if (!d) return undefined
  const v = Number(m[1]) / d
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : undefined
}

export async function probe(file: string): Promise<FileMeta> {
  try {
    const bin = ffprobePath()
    const args = ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', file]
    logCommand(bin, args)
    const json: any = await new Promise((resolve, reject) => {
      const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'ignore'] })
      let out = ''
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (c: string) => (out += c))
      child.on('error', reject)
      child.on('close', (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(`ffprobe exit ${code}`))))
    })

    const streams: any[] = json.streams ?? []
    const v = streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1)
    const a = streams.find((s) => s.codec_type === 'audio')
    const f = json.format ?? {}
    const meta: FileMeta = {}

    const dur = Number(f.duration ?? v?.duration ?? a?.duration)
    if (Number.isFinite(dur) && dur > 0) meta.duration = dur
    const br = Number(f.bit_rate)
    if (Number.isFinite(br) && br > 0) meta.bitrate = br
    if (v) {
      if (v.width) meta.width = Number(v.width)
      if (v.height) meta.height = Number(v.height)
      meta.vcodec = v.codec_name
      const fps = ratio(v.avg_frame_rate) ?? ratio(v.r_frame_rate)
      if (fps) meta.fps = fps
    }
    if (a) {
      meta.acodec = a.codec_name
      if (a.sample_rate) meta.sampleRate = Number(a.sample_rate)
      if (a.channels) meta.channels = Number(a.channels)
    }
    const ext = path.extname(file).slice(1)
    meta.format = (ext || String(f.format_name ?? '').split(',')[0]).toUpperCase()
    return meta
  } catch {
    return {} // corrupt/unreadable — the caller warns.
  }
}

// ───────────────────────────── option helpers ─────────────────────────────

const LOSSLESS = new Set(['pcm_s16le', 'flac'])

function crfOf(o: Options): number {
  if (typeof o.crf === 'number') return o.crf
  // Convert's quality is a 0–100 slider (higher = better); CRF runs the other way (0 best, 51 worst).
  if (typeof o.quality === 'number') return Math.round(51 - (Math.min(100, Math.max(0, o.quality)) / 100) * 33)
  const label = String(o.quality ?? '').toLowerCase()
  return CRF_PRESETS.find((p) => p.label.toLowerCase() === label)?.crf ?? 23
}

function videoCodecArgs(ext: string, o: Options): string[] {
  const codec = VIDEO_CODEC_FOR[ext] ?? VIDEO_CODEC_FOR.mp4
  const args = [...codec, '-crf', String(crfOf(o))]
  if (codec.includes('libvpx-vp9')) args.push('-b:v', '0') // vp9 needs this for true CRF mode
  else args.push('-preset', String(o.preset ?? 'medium'))
  if (o.bitrate) args.push('-b:a', `${o.bitrate}k`)
  return args
}

function audioCodecArgs(ext: string, o: Options): string[] {
  const codec = AUDIO_CODEC_FOR[ext] ?? AUDIO_CODEC_FOR.mp3
  const args = [...codec]
  if (o.bitrate && !LOSSLESS.has(codec[1])) args.push('-b:a', `${o.bitrate}k`)
  return args
}

/** scale=-2:h keeps the width even — libx264 rejects odd dimensions. */
function videoFilters(o: Options): string[] {
  const f: string[] = []
  if (o.fps) f.push(`fps=${o.fps}`)
  if (o.resolutionHeight) f.push(`scale=-2:${o.resolutionHeight}`)
  return f
}

/**
 * A filepath inside a filtergraph. Forward slashes sidestep backslash escaping on Windows;
 * the drive colon still has to be escaped, and so does any quote.
 */
function escapeFilterPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/'/g, "\\'").replace(/:/g, '\\:')
}

// ───────────────────────────── job dispatch ─────────────────────────────

/** Everything the generic single-input encode path needs. */
interface Spec {
  ext: string
  tool?: string
  post: string[]
  /** true = -ss after -i (frame accurate, decodes and discards); false = fast seek before -i. */
  accurate: boolean
  start: number
  end: number
  extraInputs?: string[]
}

export async function runMediaJob(job: Job, ctx: RunCtx, io: MediaIO): Promise<JobResult> {
  const t0 = Date.now()
  const first = job.inputs[0]
  const o = job.options
  const meta = first.meta.duration ? first.meta : await probe(first.path)

  let result: JobResult
  if (job.tool === 'audio.merge') result = await merge(job, ctx, io)
  else if (job.tool === 'audio.normalize') result = await normalize(job, ctx, io, meta)
  else if (job.tool === 'video.gif' || (job.tool === 'convert' && o.target === 'gif'))
    result = await gif(job, ctx, io, meta)
  else result = await encode(job, ctx, io, meta, spec(job, meta))

  result.elapsedMs = Date.now() - t0
  return result
}

function spec(job: Job, meta: FileMeta): Spec {
  const o = job.options
  const first = job.inputs[0]
  const srcExt = first.ext.toLowerCase()
  const dur = meta.duration ?? 0
  const range = { start: Math.max(0, Number(o.start) || 0), end: Number(o.end) > 0 ? Number(o.end) : dur }
  const vf = videoFilters(o)
  const withVf = (post: string[]): string[] => (vf.length ? [...post, '-vf', vf.join(',')] : post)

  switch (job.tool) {
    case 'convert':
    case 'video.convert':
    case 'audio.convert': {
      const target = String(o.target ?? srcExt).toLowerCase()
      const tk = kindOf(target)
      if (first.kind === 'audio' || tk === 'audio') {
        const post = [...(first.kind === 'video' ? ['-vn'] : []), ...audioCodecArgs(target, o)]
        return { ext: target, tool: 'converted', post, accurate: false, ...range }
      }
      return { ext: target, tool: 'converted', post: withVf(videoCodecArgs(target, o)), accurate: false, ...range }
    }

    case 'video.trim': {
      const accurate = o.reencode !== false // default: frame-accurate re-encode
      const post = accurate ? withVf(videoCodecArgs(srcExt, o)) : ['-c', 'copy']
      return { ext: srcExt, tool: 'trimmed', post, accurate, ...range }
    }

    case 'audio.trim':
      return { ext: srcExt, tool: 'trimmed', post: audioCodecArgs(srcExt, o), accurate: true, ...range }

    case 'video.compress':
      return { ext: srcExt, tool: 'compressed', post: withVf(videoCodecArgs(srcExt, o)), accurate: false, ...range }

    case 'video.resolution':
      return { ext: srcExt, tool: 'resized', post: withVf(videoCodecArgs(srcExt, o)), accurate: false, ...range }

    case 'video.extractAudio': {
      const target = String(o.target ?? 'mp3').toLowerCase()
      return { ext: target, tool: 'audio', post: ['-vn', ...audioCodecArgs(target, o)], accurate: false, ...range }
    }

    case 'audio.bitrate':
      return {
        ext: srcExt,
        tool: `${o.bitrate ?? 128}kbps`,
        post: audioCodecArgs(srcExt, { ...o, bitrate: o.bitrate ?? 128 }),
        accurate: false,
        ...range
      }

    case 'video.subtitles': {
      const sub = String(o.subPath ?? '')
      if (!sub) throw new Error('No subtitle file selected')
      if (o.mode === 'soft') {
        const sc = srcExt === 'mp4' || srcExt === 'mov' || srcExt === 'm4v' ? 'mov_text' : 'srt'
        return {
          ext: srcExt,
          tool: 'subtitled',
          extraInputs: ['-i', sub],
          post: ['-map', '0', '-map', '1', '-c', 'copy', '-c:s', sc],
          accurate: false,
          ...range
        }
      }
      const chain = [...videoFilters(o), `subtitles='${escapeFilterPath(sub)}'`]
      return {
        ext: srcExt,
        tool: 'subtitled',
        post: [...videoCodecArgs(srcExt, o), '-vf', chain.join(',')],
        accurate: false,
        ...range
      }
    }

    default:
      throw new Error(`Unsupported media tool: ${job.tool}`)
  }
}

/** The generic one-input, one-pass encode. Also serves the 10s sample preview. */
async function encode(job: Job, ctx: RunCtx, io: MediaIO, meta: FileMeta, s: Spec): Promise<JobResult> {
  const first = job.inputs[0]
  const srcDur = meta.duration ?? 0
  const fullDur = Math.max(0, (s.end || srcDur) - s.start)
  const sample = job.options.sampleOnly === true && fullDur > SAMPLE_SEC + 0.5

  // The sample is the middle SAMPLE_SEC of the output range, same codec settings as the full encode.
  const start = sample ? s.start + (fullDur - SAMPLE_SEC) / 2 : s.start
  const outDur = sample ? SAMPLE_SEC : fullDur

  const filename = io.outName(s.ext, s.tool)
  const out = jobPath(ctx.runId, sample ? `sample_${filename}` : filename)

  // -t (duration) everywhere rather than -to: unambiguous whether -ss sits before or after -i.
  const seek: string[] = []
  if (start > 0.001) seek.push('-ss', start.toFixed(3))
  if (sample || (s.end > 0 && s.end < srcDur - 0.05)) seek.push('-t', outDur.toFixed(3))

  await runFfmpeg(
    [
      ...BASE,
      ...(s.accurate ? [] : seek),
      '-i',
      first.path,
      ...(s.extraInputs ?? []),
      ...(s.accurate ? seek : []),
      ...s.post,
      out
    ],
    { jobId: ctx.jobId, durationSec: outDur, signal: ctx.signal, onProgress: ctx.onProgress }
  )

  const art = await io.statArtifact(out, sample ? `sample_${filename}` : filename)
  const outMeta = await probe(out)
  // Before a full encode any size is an estimate — scale the sample's real bitrate to the full range.
  const size = sample && outDur > 0 ? Math.round((art.size / outDur) * fullDur) : art.size

  return {
    artifacts: [{ ...art, meta: outMeta }],
    diff: diffFor(job, first, meta, outMeta, size, fullDur, sample),
    estimated: sample || undefined,
    sample: sample || undefined,
    note: sample ? `${SAMPLE_SEC}s sample from the middle of the output — sizes are estimates` : undefined,
    elapsedMs: 0
  }
}

// ───────────────────────────── gif (two-pass palette) ─────────────────────────────

async function gif(job: Job, ctx: RunCtx, io: MediaIO, meta: FileMeta): Promise<JobResult> {
  const first = job.inputs[0]
  const o = job.options
  const fps = Number(o.fps) || 12
  const width = Number(o.width) || 480
  const srcDur = meta.duration ?? 0

  const rStart = Math.max(0, Number(o.start) || 0)
  const rEnd = Number(o.end) > 0 ? Number(o.end) : srcDur
  const fullDur = Math.max(0, rEnd - rStart)
  const sample = o.sampleOnly === true && fullDur > SAMPLE_SEC + 0.5
  const start = sample ? rStart + (fullDur - SAMPLE_SEC) / 2 : rStart
  const outDur = sample ? SAMPLE_SEC : fullDur

  const seek: string[] = []
  if (start > 0.001) seek.push('-ss', start.toFixed(3))
  if (sample || rEnd < srcDur - 0.05) seek.push('-t', outDur.toFixed(3))

  const chain = `fps=${fps},scale=${width}:-1:flags=lanczos`
  const palette = jobPath(ctx.runId, 'palette.png')
  const filename = io.outName('gif', 'gif')
  const out = jobPath(ctx.runId, sample ? `sample_${filename}` : filename)
  const half = (base: number) => (p: number) => ctx.onProgress(clamp01(base + p / 2))

  await runFfmpeg([...BASE, ...seek, '-i', first.path, '-vf', `${chain},palettegen`, palette], {
    jobId: ctx.jobId,
    durationSec: outDur,
    signal: ctx.signal,
    onProgress: half(0)
  })
  await runFfmpeg(
    [
      ...BASE,
      ...seek,
      '-i',
      first.path,
      '-i',
      palette,
      '-lavfi',
      `${chain}[x];[x][1:v]paletteuse`,
      '-loop',
      '0',
      out
    ],
    { jobId: ctx.jobId, durationSec: outDur, signal: ctx.signal, onProgress: half(0.5) }
  )

  const art = await io.statArtifact(out, sample ? `sample_${filename}` : filename)
  const outMeta = await probe(out)
  const size = sample && outDur > 0 ? Math.round((art.size / outDur) * fullDur) : art.size
  const bytes = sample ? `est. ${formatBytes(size)}` : formatBytes(size)

  return {
    artifacts: [{ ...art, meta: outMeta }],
    diff: `${formatDuration(fullDur)} · ${width}px · ${fps} fps · ${bytes}`,
    estimated: sample || undefined,
    sample: sample || undefined,
    note: sample ? `${SAMPLE_SEC}s sample from the middle of the output — sizes are estimates` : undefined,
    elapsedMs: 0
  }
}

// ───────────────────────────── audio.merge ─────────────────────────────

/** The concat filter (not the demuxer) — it re-encodes, but it survives mixed codecs/rates. */
async function merge(job: Job, ctx: RunCtx, io: MediaIO): Promise<JobResult> {
  const inputs = job.inputs
  const first = inputs[0]
  const target = String(job.options.target ?? first.ext).toLowerCase()

  const metas = await Promise.all(inputs.map((f) => (f.meta.duration ? f.meta : probe(f.path))))
  const total = metas.reduce((s, m) => s + (m.duration ?? 0), 0)

  const filename = io.outName(target, 'merged')
  const out = jobPath(ctx.runId, filename)
  const graph = `${inputs.map((_, i) => `[${i}:a]`).join('')}concat=n=${inputs.length}:v=0:a=1[out]`

  await runFfmpeg(
    [
      ...BASE,
      ...inputs.flatMap((f) => ['-i', f.path]),
      '-filter_complex',
      graph,
      '-map',
      '[out]',
      ...audioCodecArgs(target, job.options),
      out
    ],
    { jobId: ctx.jobId, durationSec: total, signal: ctx.signal, onProgress: ctx.onProgress }
  )

  const art = await io.statArtifact(out, filename)
  const outMeta = await probe(out)
  return {
    artifacts: [{ ...art, meta: outMeta }],
    diff: `${inputs.length} files → ${target.toUpperCase()} · ${formatDuration(outMeta.duration ?? total)} · ${formatBytes(art.size)}`,
    elapsedMs: 0
  }
}

// ───────────────────────────── audio.normalize (EBU R128) ─────────────────────────────

const LOUD = 'I=-16:TP=-1.5:LRA=11'

async function normalize(job: Job, ctx: RunCtx, io: MediaIO, meta: FileMeta): Promise<JobResult> {
  const first = job.inputs[0]
  const ext = first.ext.toLowerCase()
  const dur = meta.duration ?? 0

  // Pass 1: measure. loudnorm prints its JSON at info level, on stderr.
  const stderr = await ff(
    [...BASE, '-i', first.path, '-af', `loudnorm=${LOUD}:print_format=json`, '-f', 'null', '-'],
    {
      jobId: ctx.jobId,
      durationSec: dur,
      signal: ctx.signal,
      verbose: true,
      onProgress: (p) => ctx.onProgress(clamp01(p / 2))
    }
  )

  const m = /\{[^{}]*"input_i"[\s\S]*?\}/.exec(stderr)
  if (!m) throw new Error(`loudnorm measurement failed\n${stderr.split(/\r?\n/).slice(-15).join('\n')}`)
  const s = JSON.parse(m[0]) as Record<string, string>

  // Pass 2: apply the measured values. loudnorm outputs 192 kHz — resample or lossy encoders reject it.
  const rate = meta.sampleRate && meta.sampleRate > 0 ? meta.sampleRate : 48000
  const filename = io.outName(ext, 'normalized')
  const out = jobPath(ctx.runId, filename)
  const af =
    `loudnorm=${LOUD}:measured_I=${s.input_i}:measured_TP=${s.input_tp}:measured_LRA=${s.input_lra}` +
    `:measured_thresh=${s.input_thresh}:offset=${s.target_offset}:linear=true:print_format=summary`

  await runFfmpeg([...BASE, '-i', first.path, '-af', af, '-ar', String(rate), ...audioCodecArgs(ext, job.options), out], {
    jobId: ctx.jobId,
    durationSec: dur,
    signal: ctx.signal,
    onProgress: (p) => ctx.onProgress(clamp01(0.5 + p / 2))
  })

  const art = await io.statArtifact(out, filename)
  const outMeta = await probe(out)
  const measured = Number(s.input_i).toFixed(1).replace('-', '−')
  return {
    artifacts: [{ ...art, meta: outMeta }],
    diff: `${ext.toUpperCase()} · −16 LUFS · ${formatDuration(outMeta.duration ?? dur)} · ${formatBytes(art.size)}`,
    note: `Measured ${measured} LUFS → −16 LUFS (EBU R128)`,
    elapsedMs: 0
  }
}

// ───────────────────────────── diff strings ─────────────────────────────

function diffFor(
  job: Job,
  src: FileRef,
  meta: FileMeta,
  out: FileMeta,
  size: number,
  outDur: number,
  est: boolean
): string {
  const B = est ? `est. ${formatBytes(size)}` : formatBytes(size)
  const res = out.height ? `${out.height}p` : meta.height ? `${meta.height}p` : ''
  const dur = formatDuration(outDur)
  const from = src.ext.toUpperCase()
  const to = (out.format ?? '').toUpperCase() || from
  const parts = (xs: (string | number | false | undefined)[]): string => xs.filter(Boolean).join(' · ')

  switch (job.tool) {
    case 'video.trim':
    case 'audio.trim':
      return parts([`${formatDuration(meta.duration ?? 0)} → ${dur}`, res, B])

    case 'video.compress': {
      const sizes = `${formatBytes(src.size)} → ${B} (${percentDelta(src.size, size)})`
      return parts([sizes, `CRF ${crfOf(job.options)}`, res])
    }

    case 'video.extractAudio': {
      const kbps = job.options.bitrate ?? (out.bitrate ? Math.round(out.bitrate / 1000) : undefined)
      return parts([`${from} → ${to}`, kbps && `${kbps} kbps`, dur, B])
    }

    case 'video.resolution':
      return parts([
        meta.height && out.height && meta.height !== out.height ? `${meta.height}p → ${out.height}p` : res,
        out.fps && `${out.fps} fps`,
        dur,
        B
      ])

    case 'video.subtitles':
      return parts([to, `${job.options.mode === 'soft' ? 'soft' : 'burned-in'} subtitles`, res, dur, B])

    case 'audio.bitrate': {
      const before = meta.bitrate ? `${Math.round(meta.bitrate / 1000)} kbps → ` : ''
      return parts([`${before}${job.options.bitrate ?? 128} kbps`, dur, B])
    }

    case 'audio.convert':
      return parts([`${from} → ${to}`, out.sampleRate && `${(out.sampleRate / 1000).toFixed(1)} kHz`, dur, B])

    default:
      // convert / video.convert
      return parts([`${from} → ${to}`, src.kind === 'video' && kindOf(to) === 'video' ? res : '', dur, B])
  }
}
