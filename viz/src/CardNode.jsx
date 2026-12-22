import { memo } from 'react'
import { Handle, Position } from '@xyflow/react'
import { KIND } from './graph.js'
import { Icon } from './icons.jsx'
import { worstTone } from './issues.js'

const STATUS_CLASS = { Sunsetting: 'st-sunsetting', Planned: 'st-planned', Removed: 'st-removed' }
const UNKNOWN_KIND_COLOR = '#888'

// One tooltip for the whole card that labels each field, because the coloured title, grey tags and
// short code weren't self-explanatory.
function cardTooltip(kind, status, inventory) {
  return [
    `Component type: ${kind.label}`,
    status ? `Lifecycle status: ${status}` : '',
    inventory?.owner ? `Group (team): ${inventory.owner}` : '',
    inventory?.abbr ? `Abbreviation: ${inventory.abbr}` : '',
    inventory?.applications?.length ? `Application(s): ${inventory.applications.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

const integrationCount = (count) => `${count} integration${count === 1 ? '' : 's'}`

// The list with the fix links is in the Details panel.
function IssueFlag({ issues }) {
  const titles = issues.map((issue) => `• ${issue.title}`).join('\n')
  return (
    <span
      className={`node-flag ${worstTone(issues)}`}
      title={`${titles}\n\nSelect the card for details and fixes`}
    >
      {issues.length} issue{issues.length === 1 ? '' : 's'}
    </span>
  )
}

// Memoised: hover re-renders the canvas, but a card only changes when its data or selection does.
function CardNode({ data, selected }) {
  const kind = KIND[data.kind] || { color: UNKNOWN_KIND_COLOR, label: data.kind }
  const statusClass = data.status && STATUS_CLASS[data.status]
  const inventory = data.repo?.inventory || data.inventory
  const titleLines = String(data.title).split('\n')

  return (
    <div
      className={'node-card' + (selected ? ' selected' : '') + (statusClass ? ' ' + statusClass : '')}
      style={{ borderTopColor: kind.color, '--kind': kind.color }}
      title={cardTooltip(kind, data.status, inventory)}
    >
      <Handle type="target" position={Position.Left} className="hidden-handle" />
      <Handle type="source" position={Position.Right} className="hidden-handle" />
      {data.status && data.status !== 'Current' ? (
        <span className={'node-status ' + statusClass} title={`Lifecycle status: ${data.status}`}>
          {data.status}
        </span>
      ) : null}
      {data.tags?.length ? (
        <div className="node-tags" title="Application / product tags">
          {data.tags.map((tag) => (
            <span
              key={tag.label}
              className="tag"
              style={{ background: tag.color }}
              title={`Application: ${tag.label}`}
            >
              {tag.label}
            </span>
          ))}
        </div>
      ) : null}
      <div className="node-kind" title={`Component type: ${kind.label}`}>
        {kind.label}
        {data.stale ? (
          <span className="node-stale" title={`No commits in ${data.staleDays} days`}>
            <Icon name="dot" /> stale
          </span>
        ) : null}
        {data.issues?.length ? <IssueFlag issues={data.issues} /> : null}
        {data.isNew ? (
          <span className="node-flag new" title="Newly discovered: the repo was created recently">
            new
          </span>
        ) : null}
      </div>
      <div className="node-title" title="Component name">
        {titleLines.map((line, index) => (
          <div key={index}>{line}</div>
        ))}
      </div>
      {data.subtitle ? (
        <div
          className="node-sub"
          title={
            inventory?.abbr || inventory?.owner ? 'Group (team) · abbreviation' : 'Repository / description'
          }
        >
          {data.subtitle}
        </div>
      ) : null}
      {data.chips?.length ? (
        <div className="node-chips">
          {data.chips.map((chip) => (
            <span key={chip} className="chip">
              {chip}
            </span>
          ))}
        </div>
      ) : null}
      {data.repo?.externals?.length ? (
        <div className="node-ext" title={data.repo.externals.map((external) => external.name).join(', ')}>
          <Icon name="integrations" /> {integrationCount(data.repo.externals.length)}
        </div>
      ) : null}
    </div>
  )
}

export default memo(CardNode)
