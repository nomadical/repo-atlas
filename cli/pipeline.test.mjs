import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { gitEnv } from './clone.mjs'
import { buildMapData } from './pipeline.mjs'

const ORG = 'acme'
const hasRipgrep = !spawnSync('rg', ['--version']).error

function createRepo(reposDir, name, files) {
  const repoDir = path.join(reposDir, name)
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repoDir, file)), { recursive: true })
    fs.writeFileSync(
      path.join(repoDir, file),
      typeof content === 'string' ? content : JSON.stringify(content),
    )
  }
  const git = (...args) => execFileSync('git', ['-C', repoDir, ...args], { stdio: 'ignore' })
  git('init')
  git('remote', 'add', 'origin', `https://github.com/${ORG}/${name}.git`)
  git('add', '.')
  git('-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '--no-verify', '-m', 'init')
  return { name, topics: [], html_url: `https://github.com/${ORG}/${name}`, default_branch: 'main' }
}

test('maps repos of any language without topics, configuration or demo data', async (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-atlas-test-'))
  t.after(() => fs.rmSync(workDir, { recursive: true, force: true }))
  const reposDir = path.join(workDir, 'repos')
  const dataDir = path.join(workDir, 'repo-atlas-data')
  fs.mkdirSync(reposDir)
  const repos = [
    createRepo(reposDir, 'kit', {
      'package.json': { name: 'root', private: true },
      'packages/ui/package.json': { name: '@acme/ui', main: 'index.js' },
    }),
    createRepo(reposDir, 'shop', {
      'package.json': { name: 'root', private: true, dependencies: { 'react-dom': '19', '@acme/ui': '^2' } },
    }),
    createRepo(reposDir, "back'office", {
      'package.json': { private: true, workspaces: ['apps/*'] },
      "apps/ad'min/package.json": { name: 'admin', dependencies: { 'react-dom': '19', react: '19' } },
      "apps/ad'min/src/pages/orders.js": "import '../api/client'\nuseOrderEndpoints('orders/list')\n",
      "apps/ad'min/src/api/client.js": 'export {}\n',
    }),
    createRepo(reposDir, 'orders', {
      'go.mod': `module github.com/${ORG}/orders\n`,
      'cmd/orders/main.go': 'package main\n',
    }),
    createRepo(reposDir, 'billing', { 'pom.xml': '<project/>', Dockerfile: 'FROM scratch\n' }),
  ]

  const { data, linkCount } = await buildMapData({ org: ORG, repos, reposDir, dataDir })

  assert.deepEqual(Object.fromEntries(data.repos.map((repo) => [repo.folder, repo.kind])), {
    "back'office": 'client',
    billing: 'service',
    kit: 'library',
    orders: 'service',
    shop: 'client',
  })
  assert.equal(linkCount, 1)
  const shop = data.repos.find((repo) => repo.folder === 'shop')
  assert.deepEqual(
    shop.internalDeps.map((dependency) => dependency.name),
    ['kit'],
  )
  const monorepo = data.repos.find((repo) => repo.folder === "back'office")
  assert.equal(monorepo.toolingVersions.react, '19')
  assert.deepEqual(monorepo.moduleGraph.edges, [['src/pages', 'src/api']])
  if (hasRipgrep) assert.deepEqual(monorepo.endpoints, ['orders/list'])
  assert.equal(data.config.title, 'acme · Architecture Map')
  assert.deepEqual(data.integrations, [])
})

test('git gets the token through the environment, limited to github.com', () => {
  const env = gitEnv('secret-token', {})
  assert.equal(env.GIT_CONFIG_COUNT, '2')
  assert.equal(env.GIT_CONFIG_KEY_1, 'http.https://github.com/.extraHeader')
  assert.equal(gitEnv(null, {}).GIT_CONFIG_COUNT, '1')
})
