import { expect, it } from 'vitest'
import { buildGraph } from '../graph.js'
import { act, render } from '../renderForTest.js'
import { useTrace } from './useTrace.js'

const uses = (name, dev) => ({ name, version: '1.0.0', dev })
const repo = (folder, internalDeps) => ({
  folder,
  name: folder,
  kind: 'library',
  inventory: { name: folder },
  internalDeps,
})
// site only builds with core; api ships it.
const graph = buildGraph({
  repos: [
    repo('core', []),
    repo('api', [uses('core', true), uses('core', false)]),
    repo('site', [uses('core', true)]),
  ],
})

function traceOf(selId) {
  const latest = {}
  function Probe() {
    latest.tracing = useTrace(graph, selId)
    return null
  }
  render(<Probe />)
  return latest
}
const litCards = ({ tracing }) => [...tracing.lit.ln].sort()

it('skips dev-only dependencies until asked to include them', () => {
  const latest = traceOf('core')
  act(() => latest.tracing.setTrace('up'))
  expect(litCards(latest)).toEqual(['api', 'core'])
  act(() => latest.tracing.setIncludeDev(true))
  expect(litCards(latest)).toEqual(['api', 'core', 'site'])
})

it('says when only dev dependencies connect two cards', () => {
  const latest = traceOf(null)
  act(() => latest.tracing.setRoute({ from: 'site', to: 'core' }))
  expect(latest.tracing.routeResult).toEqual({ onMap: true, path: null, needsDev: true })
  act(() => latest.tracing.setIncludeDev(true))
  expect(latest.tracing.routeResult.path.nodes).toEqual(['site', 'core'])
})
