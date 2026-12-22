import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { serveSite } from './serve.mjs'

function statusOf(port, requestPath, host = `localhost:${port}`) {
  return new Promise((resolve, reject) => {
    const request = http.get(
      { host: '127.0.0.1', port, path: requestPath, headers: { host } },
      (response) => {
        response.resume()
        resolve(response.statusCode)
      },
    )
    request.on('error', reject)
  })
}

test('serves the site to local host names only, and nothing outside it', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-atlas-test-'))
  const siteDir = path.join(workDir, 'site')
  fs.mkdirSync(siteDir)
  fs.writeFileSync(path.join(siteDir, 'index.html'), 'map')
  fs.writeFileSync(path.join(workDir, 'secret.txt'), 'secret')
  const { server } = await serveSite(siteDir, 0)
  t.after(() => {
    server.close()
    fs.rmSync(workDir, { recursive: true, force: true })
  })
  const { port } = server.address()

  assert.equal(await statusOf(port, '/'), 200)
  assert.equal(await statusOf(port, '/api/data'), 404)
  assert.equal(await statusOf(port, '/', 'evil.example'), 403)
  assert.equal(await statusOf(port, '/..%2fsecret.txt'), 404)
  assert.equal(await statusOf(port, '/%'), 404)
})
