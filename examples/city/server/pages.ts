import { readFile } from 'node:fs/promises'
import type { RequestListener } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { gzipSync } from 'node:zlib'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
}

/** Scripts from this server only, and WebAssembly for the sandbox, which is not the same as eval. Map tiles may come from elsewhere. */
export const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:", // the smallest ones are put into the style sheet
  "img-src 'self' data: blob: https:",
  "connect-src 'self' ws: wss: https:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join('; ')

/** Serves the built page. */
export function builtPages(root: string): RequestListener {
  const zipped = new Map<string, Buffer>()
  return async (request, response) => {
    const path = pathOf(request.url ?? '/')
    const file = normalize(join(root, path === '/' ? 'index.html' : path))
    if (!path || !file.startsWith(root.endsWith(sep) ? root : root + sep) || path.includes('\0'))
      return void response.writeHead(400).end()
    try {
      const type = TYPES[extname(file)] ?? 'application/octet-stream'
      const body = await readFile(file)
      const headers: Record<string, string> = {
        'content-type': type,
        'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        'content-security-policy': POLICY,
        'x-content-type-options': 'nosniff',
      }
      if (
        /^(text|application\/json|image\/svg)/.test(type) &&
        /\bgzip\b/.test(request.headers['accept-encoding'] ?? '')
      ) {
        const small = zipped.get(file) ?? gzipSync(body)
        if (path.startsWith('/assets/')) zipped.set(file, small)
        response.writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding' }).end(small)
      } else response.writeHead(200, headers).end(body)
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found')
    }
  }
}

/** Empty where it is no address at all, such as "//" or "/%". Anybody may ask for that, and it must not end the server. */
function pathOf(url: string): string {
  try {
    return decodeURIComponent(new URL(url, 'http://x').pathname)
  } catch {
    return ''
  }
}
