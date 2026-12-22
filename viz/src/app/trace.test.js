import { describe, expect, it } from 'vitest'
import { KAFKA_BUS_ID, buildGraph } from '../graph.js'
import { findRoute, reach } from './trace.js'

const arrow = (source, target, topics) => ({
  id: `${source}>${target}`,
  source,
  target,
  ...(topics && { data: { topics } }),
})
const arrows = [arrow('app', 'api'), arrow('api', 'db'), arrow('api', 'cache'), arrow('worker', 'db')]
const kafkaArrows = [
  arrow('orders', KAFKA_BUS_ID, ['placed']),
  arrow('stock', KAFKA_BUS_ID, ['reserved']),
  arrow(KAFKA_BUS_ID, 'mailer', ['placed', 'reserved']),
  arrow(KAFKA_BUS_ID, 'reports', ['reserved']),
]
const reached = (...args) => [...reach(...args).ln].sort()

describe('reach', () => {
  it('follows arrows over several steps', () => {
    expect(reached(arrows, 'app', 'down')).toEqual(['api', 'app', 'cache', 'db'])
    expect([...reach(arrows, 'app', 'down').le].sort()).toEqual(['api>cache', 'api>db', 'app>api'])
  })

  it('walks arrows backwards to find what a change can affect', () => {
    expect(reached(arrows, 'db', 'up')).toEqual(['api', 'app', 'db', 'worker'])
  })

  it('stops on cycles and on cards with no arrows', () => {
    expect(reached([arrow('a', 'b'), arrow('b', 'a')], 'a', 'down')).toEqual(['a', 'b'])
    expect(reached(arrows, 'island', 'down')).toEqual(['island'])
  })

  it('follows each Kafka topic on its own', () => {
    expect(reached(kafkaArrows, 'orders', 'down')).toEqual([KAFKA_BUS_ID, 'mailer', 'orders'])
    expect(reached(kafkaArrows, 'reports', 'up')).toEqual([KAFKA_BUS_ID, 'reports', 'stock'])
  })

  it('starts from every topic on the Kafka card itself', () => {
    expect(reached(kafkaArrows, KAFKA_BUS_ID, 'down')).toEqual([KAFKA_BUS_ID, 'mailer', 'reports'])
  })

  it('assumes an arrow with no known topic can carry any', () => {
    const withUnknown = [...kafkaArrows, arrow('legacy', KAFKA_BUS_ID)]
    expect(reached(withUnknown, 'legacy', 'down')).toEqual([KAFKA_BUS_ID, 'legacy', 'mailer', 'reports'])
  })
})

describe('findRoute', () => {
  it('returns the shortest path along the arrows', () => {
    const withShortcut = [...arrows, arrow('app', 'cache')]
    expect(findRoute(withShortcut, 'app', 'cache')).toEqual({
      nodes: ['app', 'cache'],
      edges: ['app>cache'],
      kind: 'forward',
    })
  })

  it('lists a path against the arrows from the first card to the second', () => {
    expect(findRoute(arrows, 'db', 'app')).toEqual({
      nodes: ['db', 'api', 'app'],
      edges: ['api>db', 'app>api'],
      kind: 'reverse',
    })
  })

  it('ignores arrow directions only as a last resort', () => {
    const route = findRoute(arrows, 'app', 'worker')
    expect(route.kind).toBe('mixed')
    expect(route.nodes).toEqual(['app', 'api', 'db', 'worker'])
  })

  it('returns null when nothing connects the cards', () => {
    expect(findRoute(arrows, 'app', 'island')).toBeNull()
  })

  it('goes through Kafka only on a shared topic', () => {
    expect(findRoute(kafkaArrows, 'orders', 'mailer').nodes).toEqual(['orders', KAFKA_BUS_ID, 'mailer'])
    expect(findRoute(kafkaArrows, 'orders', 'reports').kind).toBe('mixed')
    expect(findRoute(kafkaArrows, KAFKA_BUS_ID, 'reports').nodes).toEqual([KAFKA_BUS_ID, 'reports'])
  })
})

it('reads topics off the arrows the map draws, including ones cut from the label', () => {
  const service = (name) => ({ name, type: 'Service', status: 'Current', owner: 'x' })
  const link = (source, target, channel, channelFull) => ({
    source,
    target,
    protocol: 'Kafka',
    channel,
    channelFull,
  })
  const data = {
    repos: [],
    inventory: ['orders', 'mailer', 'reports'].map(service),
    integrations: [
      link('orders', 'Kafka', 'a, b, c +1', 'a, b, c, d'),
      link('Kafka', 'mailer', 'd'),
      link('Kafka', 'reports', 'z'),
    ],
  }
  const { edges } = buildGraph(data, { layers: { serviceLinks: true } })
  expect(reached(edges, 'inv:orders', 'down')).toEqual([KAFKA_BUS_ID, 'inv:mailer', 'inv:orders'])
})
