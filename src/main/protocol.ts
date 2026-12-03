import { protocol } from 'electron'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { mimeOf } from '@shared/formats'
import { sessionDir } from './temp'

export const SCHEME = 'morphix-preview'

/** Only files the user actually opened, plus our own temp workspace, are servable. */
const allowed = new Set<string>()

export function allowPath(p: string): void {
  allowed.add(path.resolve(p))
}

function permitted(p: string): boolean {
  const abs = path.resolve(p)
  if (allowed.has(abs)) return true
  const s = path.resolve(sessionDir())
  return abs.startsWith(s + path.sep)
}

/** Must run before app.ready. */
export function registerSchemePrivileges(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: false }
    }
  ])
}

export function url(filePath: string): string {
  return `${SCHEME}://local/${encodeURIComponent(filePath)}`
}

/**
 * Serves temp results and opened originals to <video>/<audio>/<img>/<iframe> without
 * base64-shuttling large files over IPC. Range requests are handled so video seeking works.
 */
export function registerProtocol(): void {
  protocol.handle(SCHEME, async (request) => {
    const u = new URL(request.url)
    const file = decodeURIComponent(u.pathname.replace(/^\//, ''))

    if (!file || !permitted(file)) return new Response('Forbidden', { status: 403 })

    let stat: fs.Stats
    try {
      stat = await fsp.stat(file)
    } catch {
      return new Response('Not found', { status: 404 })
    }

    const type = mimeOf(path.extname(file).slice(1))
    const range = request.headers.get('Range')

    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range)
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0
        const end = m[2] ? Math.min(parseInt(m[2], 10), stat.size - 1) : stat.size - 1
        if (start >= stat.size || start > end) {
          return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } })
        }
        const stream = fs.createReadStream(file, { start, end })
        return new Response(Readable.toWeb(stream) as ReadableStream, {
          status: 206,
          headers: {
            'Content-Type': type,
            'Content-Length': String(end - start + 1),
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*'
          }
        })
      }
    }

    return new Response(Readable.toWeb(fs.createReadStream(file)) as ReadableStream, {
      status: 200,
      headers: {
        'Content-Type': type,
        'Content-Length': String(stat.size),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*'
      }
    })
  })
}
