import { useCallback, useMemo, useState } from 'react'
import { findSelNode } from './nodes.js'
import { findRoute, isDevOnly, reach } from './trace.js'
import { devDepsFromParams, initialParams, routeFromParams, traceFromParams } from './urlState.js'

// Trace lights everything the selected card reaches; a route lights the way between two cards and
// stays while other cards are selected. `routeFrom` is set while the user picks the second card.
// Dev-only dependencies are skipped unless asked for: they usually don't end up in what ships.
export function useTrace(graph, selId) {
  const [trace, setTrace] = useState(() => traceFromParams(initialParams))
  const [route, setRoute] = useState(() => routeFromParams(initialParams))
  const [routeFrom, setRouteFrom] = useState(null)
  const [includeDev, setIncludeDev] = useState(() => devDepsFromParams(initialParams))

  const clear = useCallback(() => {
    setTrace(null)
    setRoute(null)
    setRouteFrom(null)
  }, [])
  const restore = useCallback(
    (saved) => {
      clear()
      setTrace(saved.trace)
      setRoute(saved.route)
      setIncludeDev(saved.includeDev)
    },
    [clear],
  )
  const pickRouteEnd = useCallback(
    (id) => {
      if (id === routeFrom) return
      setRoute({ from: routeFrom, to: id })
      setRouteFrom(null)
    },
    [routeFrom],
  )

  const hasDevLinks = useMemo(() => graph.edges.some(isDevOnly), [graph])
  const edges = useMemo(
    () => (includeDev ? graph.edges : graph.edges.filter((edge) => !isDevOnly(edge))),
    [includeDev, graph],
  )
  const routeResult = useMemo(() => {
    if (!route) return null
    const from = findSelNode(graph.nodes, route.from)?.id
    const to = findSelNode(graph.nodes, route.to)?.id
    if (!from || !to) return { onMap: false, path: null }
    const path = findRoute(edges, from, to)
    return { onMap: true, path, needsDev: !path && Boolean(findRoute(graph.edges, from, to)) }
  }, [route, graph, edges])
  const traced = useMemo(() => (trace && selId ? reach(edges, selId, trace) : null), [trace, selId, edges])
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
    includeDev,
    setIncludeDev,
    hasDevLinks,
    routeResult,
    traced,
    lit,
    clear,
    restore,
  }
}
