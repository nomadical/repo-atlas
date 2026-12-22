import assert from 'node:assert/strict'
import { test } from 'node:test'

import { applyLinks, linkRepos } from './links.mjs'
import { mainTeam, pythonProject } from './scan.mjs'

const scanOf = (packages, modules = []) => ({
  packages: packages.map((packageJson) => ({ file: 'package.json', packageJson })),
  modules,
})

test('links repos through packages inside monorepos', () => {
  const links = linkRepos(
    new Map([
      ['kit', scanOf([{ name: 'root', private: true }, { name: '@x/ui' }])],
      [
        'shop',
        scanOf([
          { name: 'root', private: true },
          { devDependencies: { '@x/ui': '^1' } },
          { dependencies: { '@x/ui': '^2', react: '19' } },
        ]),
      ],
    ]),
  )
  assert.deepEqual([...links.get('shop')], [['kit', { version: '^2', dev: false }]])
  assert.equal(links.get('kit').size, 0)
})

test('a private package does not claim a published name', () => {
  const links = linkRepos(
    new Map([
      ['demo', scanOf([{ name: 'core', private: true }])],
      ['real', scanOf([{ name: 'core' }])],
      ['app', scanOf([{ dependencies: { core: '1' } }])],
    ]),
  )
  assert.deepEqual([...links.get('app').keys()], ['real'])
})

test('applyLinks names repos by folder, so links find their cards', () => {
  const links = new Map([['shop', new Map([['kit', { version: '^2', dev: false }]])]])
  const [shop] = applyLinks([{ folder: 'shop', name: 'root', internalDeps: [] }], links)
  assert.equal(shop.name, 'shop')
  assert.deepEqual(shop.internalDeps, [{ name: 'kit', version: '^2', dev: false }])
})

test('reads one-line and multi-line Python dependencies', () => {
  const uses = (text) => pythonProject(text).uses
  const multiLine =
    '[project]\nname = "Flask"\ndependencies = [\n  "click>=8.1",\n  "Foo_Bar[async]; python_version<\'3.10\'",\n]\n'
  assert.equal(pythonProject(multiLine).provides, 'python:flask')
  assert.deepEqual(uses(multiLine), [
    { name: 'python:click', version: '>=8.1' },
    { name: 'python:foo-bar', version: '' },
  ])
  const oneLine =
    '[project]\nname = "a"\ndependencies = ["click"]\nkeywords = [\n  "web",\n]\n[tool.x]\nname = "b"\n'
  assert.deepEqual(uses(oneLine), [{ name: 'python:click', version: '' }])
  assert.deepEqual(pythonProject('[tool.black]\nline-length = 100\n'), { provides: null, uses: [] })
})

test('mainTeam picks the team with the most rules and skips people and comments', () => {
  const codeowners = '* @x/platform\n/docs @x/Docs.Team @someone\n/site @x/Docs.Team\n# /old @x/platform\n'
  assert.equal(mainTeam(codeowners), 'docs-team')
  assert.equal(mainTeam('* @someone\n'), null)
})
