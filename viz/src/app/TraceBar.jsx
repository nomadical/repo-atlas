const TRACE_OPTIONS = [
  { value: null, label: 'Off', tip: 'Light only direct neighbours' },
  {
    value: 'down',
    label: 'Downstream',
    tip: 'Everything this uses or publishes to, however many steps away',
  },
  {
    value: 'up',
    label: 'Upstream',
    tip: 'Everything that uses this, however many steps away: what a change here can affect',
  },
]

const ROUTE_NOTES = { reverse: ' · against the arrows', mixed: ' · arrows point both ways' }

const counted = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`

function routeNote({ onMap, path, needsDev }) {
  if (!onMap) return 'not on the map with these filters'
  if (needsDev) return 'connected only through dev dependencies'
  if (!path) return 'not connected on this map'
  return counted(path.edges.length, 'hop') + (ROUTE_NOTES[path.kind] ?? '')
}

function DevDepsToggle({ tracing: { hasDevLinks, includeDev, setIncludeDev } }) {
  if (!hasDevLinks) return null
  return (
    <button
      className={'btn ghost' + (includeDev ? ' on' : '')}
      aria-pressed={includeDev}
      onClick={() => setIncludeDev(!includeDev)}
      title="Also follow dependencies used only for development, such as build and test tools"
    >
      Dev deps
    </button>
  )
}

// Floats over the canvas for the selected card, or for a route.
export default function TraceBar({ tracing, selId, titleOf }) {
  const { trace, setTrace, traced, route, setRoute, routeResult, routeFrom, setRouteFrom } = tracing
  if (routeFrom) {
    return (
      <div className="trace-bar" role="status">
        <span>
          Click a component to route from <b>{titleOf(routeFrom)}</b>
        </span>
        <button className="btn ghost" onClick={() => setRouteFrom(null)}>
          Cancel
        </button>
      </div>
    )
  }
  if (route) {
    return (
      <div className="trace-bar" role="status">
        <span>
          Route <b>{titleOf(route.from)}</b> → <b>{titleOf(route.to)}</b>
        </span>
        <span className="trace-note">{routeNote(routeResult)}</span>
        <DevDepsToggle tracing={tracing} />
        <button className="btn ghost" onClick={() => setRoute(null)} title="Clear the route">
          Clear
        </button>
      </div>
    )
  }
  if (!selId) return null
  return (
    <div className="trace-bar">
      <span className="trace-label">Trace</span>
      <div className="seg-toggle" role="group" aria-label="Trace direction">
        {TRACE_OPTIONS.map(({ value, label, tip }) => (
          <button
            key={label}
            className={'seg' + (trace === value ? ' on' : '')}
            aria-pressed={trace === value}
            title={tip}
            onClick={() => setTrace(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {traced ? (
        <span className="trace-note" role="status">
          {counted(traced.ln.size - 1, 'component')}
        </span>
      ) : null}
      {trace ? <DevDepsToggle tracing={tracing} /> : null}
      <button
        className="btn ghost"
        onClick={() => setRouteFrom(selId)}
        title="Show the shortest connection from this component to another one"
      >
        Route to…
      </button>
    </div>
  )
}
