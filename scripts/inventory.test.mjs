// Tests for inventory.mjs's CSV and topic parsers. Everything downstream is built on them, so a
// regression here silently reshapes the map. Run with `node --test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseCsv,
  parseTopics,
  loadIntegrations,
  ownValue,
  TOPIC_MAPS,
  ignoreInvalidTopics,
} from './inventory.mjs'

// ---- parseCsv (RFC-4180) --------------------------------------------------------------

test('parseCsv: plain rows', () => {
  assert.deepEqual(parseCsv('a,b,c\nd,e,f\n'), [
    ['a', 'b', 'c'],
    ['d', 'e', 'f'],
  ])
})

test('parseCsv: quoted field with embedded comma', () => {
  assert.deepEqual(parseCsv('a,"b, with comma",c\n'), [['a', 'b, with comma', 'c']])
})

test('parseCsv: "" escapes inside quotes', () => {
  assert.deepEqual(parseCsv('a,"say ""hi""",c\n'), [['a', 'say "hi"', 'c']])
})

test('parseCsv: embedded newline inside quotes', () => {
  assert.deepEqual(parseCsv('a,"two\nlines",c\n'), [['a', 'two\nlines', 'c']])
})

test('parseCsv: CRLF line endings', () => {
  assert.deepEqual(parseCsv('a,b\r\nc,d\r\n'), [
    ['a', 'b'],
    ['c', 'd'],
  ])
})

test('parseCsv: blank rows are dropped, missing trailing newline kept', () => {
  assert.deepEqual(parseCsv('a,b\n\n,\nc,d'), [
    ['a', 'b'],
    ['c', 'd'],
  ])
})

// ---- parseTopics ----------------------------------------------------------------------

test('parseTopics: type/status map to canonical display values', () => {
  const parsed = parseTopics(['type-service', 'status-current'])
  assert.equal(parsed.type, 'Service')
  assert.equal(parsed.status, 'Current')
})

// owner/app are YOUR vocabulary (config.json `owners` / `applications`) rather than a built-in
// enum, so these assert the mapping mechanism against whatever is configured — including nothing.
test('parseTopics: a configured owner/app slug resolves to its declared display name', () => {
  const [ownerName, ownerSlug] = Object.entries(TOPIC_MAPS.owner)[0] || []
  if (ownerName) assert.equal(parseTopics([ownerSlug]).owner, ownerName)

  const [appName, appSlug] = Object.entries(TOPIC_MAPS.app)[0] || []
  if (appName) {
    // Guards the one-product-two-names split: the canonical value must match what the viz label
    // maps (config `productTags` / `applicationLabels`) and inventory-extra nonRepo entries use.
    assert.deepEqual(parseTopics([appSlug]).applications, [appName])
  }
})

test('parseTopics: subtype-* parses to its display value; unknown subtype slug title-cases for the guard to reject', () => {
  assert.equal(parseTopics(['subtype-connector']).subtype, 'Connector')
  assert.equal(parseTopics(['subtype-framework']).subtype, 'Framework')
  assert.equal(parseTopics(['subtype-widget']).subtype, 'Widget') // unknown → guard errors, not a silent no-op
})

test('parseTopics: unknown app slug title-cases; unknown owner upper-cases dashes to dots', () => {
  const parsed = parseTopics(['app-fleet-ops', 'owner-new-team'])
  assert.deepEqual(parsed.applications, ['Fleet Ops'])
  assert.equal(parsed.owner, 'NEW.TEAM')
})

test('parseTopics: cluster override — a configured label keeps its casing, unknown title-cases', () => {
  // A configured cluster survives the round-trip through a lowercase topic slug ('IoT' → 'cluster-iot'
  // → 'IoT'); anything unrecognised title-cases, so a new cluster works before it's configured.
  assert.equal(parseTopics(['cluster-some-new-area']).cluster, 'Some New Area')
})

test('parseTopics: unrelated topics are ignored', () => {
  const parsed = parseTopics(['react', 'arch-map-ignore'])
  assert.deepEqual(parsed, {
    type: null,
    subtype: null,
    status: null,
    owner: null,
    applications: [],
    cluster: null,
  })
})

// ---- loadIntegrations (reads the repo's real integrations.csv) --------------------------

test('loadIntegrations: real CSV parses into non-empty source/target rows', () => {
  const rows = loadIntegrations()
  assert.ok(rows.length > 0, 'integrations.csv produced zero rows — header/BOM regression?')
  for (const row of rows) {
    assert.ok(row.source && row.target, `row missing source/target: ${JSON.stringify(row)}`)
    assert.ok(['REST', 'Kafka'].includes(row.protocol), `unexpected protocol: ${row.protocol}`)
    assert.equal(typeof row.verified, 'boolean')
  }
})

test('loadIntegrations: "— VERIFY" notes mark rows unverified', () => {
  for (const row of loadIntegrations()) {
    if (/verify/i.test(row.note)) assert.equal(row.verified, false)
  }
})

test('parseTopics: topics named like Object.prototype keys map to nothing', () => {
  const parsed = parseTopics(['constructor', 'toString', 'hasOwnProperty', '__proto__'])
  assert.deepEqual(parsed, {
    type: null,
    subtype: null,
    status: null,
    owner: null,
    applications: [],
    cluster: null,
  })
})

test('ownValue: reads own keys only, never Object.prototype built-ins', () => {
  const byRepo = { svc: ['component'] }
  assert.deepEqual(ownValue(byRepo, 'svc'), ['component'])
  assert.equal(ownValue(byRepo, 'constructor'), undefined)
  assert.equal(ownValue(byRepo, 'toString'), undefined)
  assert.equal(ownValue(undefined, 'svc'), undefined)
})

test('ignoreInvalidTopics clears a typo and reports it, leaving valid values alone', () => {
  const inventory = [
    { name: 'web', type: 'Client', subtype: '', status: 'Currnet', owner: 'Anyone' },
    { name: 'lib', type: 'Library', subtype: 'Worker', status: 'Current' },
    { name: 'odd', type: 'constructor', subtype: '', status: '' },
    { name: 'ok', type: 'Service', subtype: 'API', status: 'Current' },
  ]
  const messages = ignoreInvalidTopics(inventory)
  assert.equal(messages.length, 3)
  assert.match(messages[0], /^web — unknown status "Currnet"/)
  assert.deepEqual(inventory[0], { name: 'web', type: 'Client', subtype: '', status: '', owner: 'Anyone' })
  assert.deepEqual(inventory[1], { name: 'lib', type: 'Library', subtype: '', status: 'Current' })
  assert.equal(inventory[2].type, '')
  assert.deepEqual(inventory[3], { name: 'ok', type: 'Service', subtype: 'API', status: 'Current' })
})

test('ignoreInvalidTopics leaves a mass failure for the guard to stop', () => {
  const inventory = Array.from({ length: 6 }, (_, index) => ({ name: `c${index}`, status: 'Gone' }))
  assert.deepEqual(ignoreInvalidTopics(inventory), [])
  assert.ok(inventory.every((component) => component.status === 'Gone'))
})
