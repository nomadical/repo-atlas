import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { appFolder, mergeWorkspaces, sourceFolders, workspaceMembers } from './lib/workspaces.mjs'

function createRepo(t, files) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-atlas-test-'))
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }))
  const repoDir = path.join(parent, 'repo')
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(repoDir, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content))
  }
  return repoDir
}

const foldersOf = (repoDir, rootPackage) =>
  workspaceMembers(repoDir, rootPackage).map(({ dir }) => path.relative(repoDir, dir).replaceAll('\\', '/'))

test('finds members through wildcards, exact paths and exclusions', (t) => {
  const repoDir = createRepo(t, {
    'apps/web/package.json': {},
    'apps/web/node_modules/dep/package.json': {},
    'libs/core/deep/package.json': {},
    'tools/package.json': {},
    'packages/ui-kit/package.json': {},
    'packages/legacy/package.json': {},
    'packages/notes/readme.md': '',
    '../outside/package.json': {},
  })
  const workspaces = [
    'apps/**',
    'libs/**',
    './tools',
    'packages/*',
    '!packages/legacy',
    '../outside',
    'apps/web',
  ]
  const expected = ['apps/web', 'libs/core/deep', 'tools', 'packages/ui-kit']
  assert.deepEqual(foldersOf(repoDir, { workspaces }), expected)
  assert.deepEqual(foldersOf(repoDir, { workspaces: { packages: ['packages/ui-*'] } }), ['packages/ui-kit'])
  assert.deepEqual(foldersOf(repoDir, {}), [])
  assert.deepEqual(foldersOf(repoDir, null), [])
})

test('reads only the packages list of pnpm-workspace.yaml', (t) => {
  const repoDir = createRepo(t, {
    'pnpm-workspace.yaml': "packages:\n  # apps\n  - 'apps/*' # all\n\n  - tools\nallowBuilds:\n  - other\n",
    'apps/web/package.json': {},
    'tools/package.json': {},
    'other/package.json': {},
  })
  assert.deepEqual(foldersOf(repoDir, {}), ['apps/web', 'tools'])
})

test('merges member dependencies and leaves out links between members', () => {
  const members = [
    { dir: 'a', packageJson: { name: '@demo/a', dependencies: { react: '19', '@demo/b': '*' } } },
    {
      dir: 'b',
      packageJson: { name: '@demo/b', dependencies: { react: '18' }, devDependencies: { react: '17' } },
    },
  ]
  const merged = mergeWorkspaces({ name: 'root', dependencies: { axios: '1' } }, members)
  assert.equal(merged.name, 'root')
  assert.deepEqual(merged.dependencies, { axios: '1', react: '19' })
  assert.deepEqual(merged.devDependencies, {})
  assert.equal(mergeWorkspaces(null, []), null)
})

test('reads source from the app of a monorepo, or the repo itself', (t) => {
  const files = {
    'package.json': { workspaces: ['packages/*', 'apps/*'] },
    'packages/ui/package.json': {},
    'packages/ui/src/index.js': '',
    'apps/web/package.json': {},
    'apps/web/src/main.js': '',
  }
  const monorepo = createRepo(t, files)
  assert.equal(appFolder(monorepo), path.join(monorepo, 'apps/web'))
  assert.equal(sourceFolders(monorepo, workspaceMembers(monorepo, files['package.json'])).length, 2)
  const plain = createRepo(t, { ...files, 'src/main.js': '' })
  assert.equal(appFolder(plain), plain)
})
