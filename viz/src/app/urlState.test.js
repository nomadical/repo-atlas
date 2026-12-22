import { expect, it } from 'vitest'
import { DEFAULT_CLUSTERS } from '../graph.js'
import { layersFromParams, parseViewParams, serializeViewParams } from './urlState.js'

const defaults = { dark: false, mode: 'dev', view: 'graph' }
const viewState = (overrides) => ({
  layers: layersFromParams(new URLSearchParams()),
  facets: { group: new Set(), status: new Set(), health: new Set(), hidden: new Set() },
  hiddenEdges: new Set(),
  groupParam: null,
  dark: false,
  viewMode: 'dev',
  view: 'graph',
  groupBy: 'team',
  clientId: null,
  sel: null,
  trace: null,
  route: null,
  defaults,
  ...overrides,
})
const parse = (query) => parseViewParams(query, { clusterDefs: DEFAULT_CLUSTERS, defaults })

it('restores a trace and a route from a shared link', () => {
  const route = { from: 'storefront-web', to: 'pkg:@acme/ui' }
  const query = serializeViewParams(
    viewState({ sel: { repo: { folder: 'storefront-web' } }, trace: 'up', route }),
  ).toString()
  expect(parse(query)).toMatchObject({ selId: 'storefront-web', trace: 'up', route })
})

it('leaves a trace out of the link when no card is selected', () => {
  expect(serializeViewParams(viewState({ trace: 'down' })).toString()).toBe('')
})

it('ignores a broken trace or route', () => {
  expect(parse('reach=sideways&route=only-one')).toMatchObject({ trace: null, route: null })
})
