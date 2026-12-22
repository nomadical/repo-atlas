import { expect, it, vi } from 'vitest'
import TraceBar from './TraceBar.jsx'
import { act, render } from '../renderForTest.js'

const tracingWith = (overrides) => ({
  trace: null,
  setTrace: vi.fn(),
  traced: null,
  route: null,
  setRoute: vi.fn(),
  routeResult: null,
  routeFrom: null,
  setRouteFrom: vi.fn(),
  ...overrides,
})
const barFor = (overrides, selId = 'shop') => {
  const tracing = tracingWith(overrides)
  const container = render(<TraceBar tracing={tracing} selId={selId} titleOf={(id) => id.toUpperCase()} />)
  const button = (label) => [...container.querySelectorAll('button')].find((b) => b.textContent === label)
  return { tracing, container, button }
}

it('stays hidden until a card is selected', () => {
  expect(barFor({}, null).container.textContent).toBe('')
})

it('starts a trace or a route from the selected card', () => {
  const { tracing, button } = barFor({})
  act(() => button('Upstream').click())
  act(() => button('Route to…').click())
  expect(tracing.setTrace).toHaveBeenCalledWith('up')
  expect(tracing.setRouteFrom).toHaveBeenCalledWith('shop')
})

it('counts what a trace reaches without the card itself', () => {
  const { container, button } = barFor({ trace: 'down', traced: { ln: new Set(['shop', 'api']) } })
  expect(container.querySelector('.trace-note').textContent).toBe('1 component')
  expect(button('Downstream').getAttribute('aria-pressed')).toBe('true')
})

it('describes the route, or says why there is none', () => {
  const route = { from: 'shop', to: 'api' }
  const noteFor = (routeResult) =>
    barFor({ route, routeResult }, null).container.querySelector('.trace-note').textContent
  expect(noteFor({ onMap: true, path: { edges: ['a', 'b'], kind: 'reverse' } })).toBe(
    '2 hops · against the arrows',
  )
  expect(noteFor({ onMap: true, path: null })).toBe('not connected on this map')
  expect(noteFor({ onMap: false, path: null })).toBe('not on the map with these filters')
})
