import { useCallback, useMemo, useState } from 'react'
import { findSelNode } from './nodes.js'
import { findRoute, reach } from './trace.js'
import { initialParams, routeFromParams, traceFromParams } from './urlState.js'

// Trace lights everything the selected card reaches; a route lights the way between two cards and
// stays while other cards are selected. `routeFrom` is set while the user picks the second card.
export function useTrace(graph, selId) {
  const [trace, setTrace] = useState(() => traceFromParams(initialParams))
  const [route, setRoute] = useState(() => routeFromParams(initialParams))
  const [routeFrom, setRouteFrom] = useState(null)

  const restore = useCallback((saved) => {
    setTrace(saved.trace)
    setRoute(saved.route)
    setRouteFrom(null)
  }, [])
  const clear = useCallback(() => restore({ trace: null, route: null }), [restore])
  const pickRouteEnd = useCallback(
    (id) => {
      if (id === routeFrom) return
      setRoute({ from: routeFrom, to: id })
      setRouteFrom(null)
    },
    [routeFrom],
  )

  const routeResult = useMemo(() => {
    if (!route) return null
    const from = findSelNode(graph.nodes, route.from)?.id
    const to = findSelNode(graph.nodes, route.to)?.id
    return { onMap: Boolean(from && to), path: from && to ? findRoute(graph.edges, from, to) : null }
  }, [route, graph])
  const traced = useMemo(
    () => (trace && selId ? reach(graph.edges, selId, trace) : null),
    [trace, selId, graph],
  )
  const lit = useMemo(() => {
    const path = routeResult?.path
    return path ? { ln: new Set(path.nodes), le: new Set(path.edges) } : traced
  }, [routeResult, traced])

  return {
    trace,
    setTrace,
    route,
    setRoute,
    routeFrom,
    setRouteFrom,
    pickRouteEnd,
    routeResult,
    traced,
    lit,
    clear,
    restore,
  }
}
