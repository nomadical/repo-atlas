import { execFile } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const HOST = '127.0.0.1'
const CONTENT_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.woff2', 'font/woff2'],
])

function fileFor(siteDir, requestUrl) {
  let pathname
  try {
    pathname = decodeURIComponent(new URL(requestUrl, `http://${HOST}`).pathname)
  } catch {
    return null
  }
  const file = path.join(siteDir, pathname === '/' ? 'index.html' : pathname)
  const isInside = file.startsWith(siteDir + path.sep)
  return isInside && fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? file : null
}

// The map can describe private repos. Binding to loopback isn't enough on its own: a website could
// point its own domain at 127.0.0.1 and read the data, so only local host names are answered.
const isLocalHost = (host = '') => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)

export function createSiteServer(siteDir) {
  const root = path.resolve(siteDir)
  return http.createServer((request, response) => {
    if (!isLocalHost(request.headers.host)) {
      response.writeHead(403).end()
      return
    }
    const file = fileFor(root, request.url)
    if (!file) {
      response.writeHead(404).end()
      return
    }
    const contentType = CONTENT_TYPES.get(path.extname(file)) || 'application/octet-stream'
    response.writeHead(200, { 'content-type': contentType, 'cache-control': 'no-store' })
    fs.createReadStream(file).pipe(response)
  })
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, HOST, () => {
      server.off('error', reject)
      resolve(server.address().port)
    })
  })
}

// Falls back to any free port when the wanted one is taken.
export async function serveSite(siteDir, port) {
  const server = createSiteServer(siteDir)
  try {
    return { server, url: `http://localhost:${await listen(server, port)}/` }
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error
    return { server, url: `http://localhost:${await listen(server, 0)}/` }
  }
}

const OPEN_COMMANDS = {
  darwin: ['open'],
  win32: ['cmd', '/c', 'start', ''],
}

export function openBrowser(url) {
  const [command, ...args] = OPEN_COMMANDS[process.platform] || ['xdg-open']
  // The address is printed too, so a machine without a browser loses nothing.
  execFile(command, [...args, url], () => {})
}
