import assert from 'node:assert/strict'
import { test } from 'node:test'

import { chooseLanes, guessType, withGuessedTopics } from './guess.mjs'

const scanOf = ({ files = [], packages = {}, team = null } = {}) => ({
  files: [...files, ...Object.keys(packages)],
  rootPackage: packages['package.json'] ?? null,
  packages: Object.entries(packages).map(([file, packageJson]) => ({ file, packageJson })),
  modules: [],
  team,
})

const reactApp = { private: true, dependencies: { 'react-dom': '19' } }
const library = { main: 'index.js' }

test('guesses the type from names, files and dependencies', () => {
  const cases = [
    ['shop', { packages: { 'package.json': reactApp }, files: ['Dockerfile'] }, 'client'],
    [
      'shop',
      { packages: { 'apps/web/package.json': reactApp, 'packages/ui/package.json': library } },
      'client',
    ],
    ['router', { packages: { 'package.json': library, 'docs/package.json': reactApp } }, 'library'],
    [
      'orders',
      { packages: { 'package.json': { private: true, dependencies: { fastify: '5' } } } },
      'service',
    ],
    ['orders', { files: ['cmd/orders/main.go'] }, 'service'],
    ['network', { files: ['main.tf'] }, 'infra'],
    ['shop-e2e', { packages: { 'package.json': reactApp } }, 'tests'],
    ['.github', {}, 'config'],
    ['notes', {}, 'library'],
  ]
  for (const [name, scan, expected] of cases) assert.equal(guessType(name, scanOf(scan)), expected, name)
})

test('a real type topic wins, and lookalike topics are ignored', () => {
  const scan = scanOf({ team: 'payments' })
  assert.deepEqual(withGuessedTopics('x', ['type-client', 'owner-web'], scan), ['type-client', 'owner-web'])
  assert.deepEqual(withGuessedTopics('x', ['type-safe', 'app-router', 'zod'], scan), [
    'zod',
    'type-library',
    'owner-payments',
  ])
})

test('lanes follow the teams when they cover most repos', () => {
  const topics = new Map([
    ['a', ['type-client', 'owner-web']],
    ['b', ['type-client', 'owner-web']],
    ['c', ['type-service', 'owner-core']],
    ['d', ['type-service', 'owner-core']],
    ['e', ['type-service', 'owner-solo']],
  ])
  const { clusters, lanes, topicsByRepo } = chooseLanes(topics)
  assert.deepEqual(
    clusters.map((cluster) => cluster.label),
    ['Web', 'Core', 'Other'],
  )
  assert.deepEqual(lanes, [['a', 'b'], ['c', 'd'], ['e']])
  assert.ok(topicsByRepo.get('e').includes('cluster-other'))
})

test('lanes follow the component type when few repos have a team', () => {
  const topics = new Map([
    ['a', ['type-client', 'owner-web']],
    ['b', ['type-library']],
    ['c', ['type-infra']],
  ])
  const { clusters, lanes } = chooseLanes(topics)
  assert.deepEqual(
    clusters.map((cluster) => cluster.label),
    ['Apps', 'Libraries', 'Tooling'],
  )
  assert.deepEqual(lanes, [['a'], ['b'], ['c']])
})
