// The app stacks each lane in columns, tuned for a curated estate of a few repos per lane. An
// uncurated org has dozens in one lane, so the trial places the cards itself through the same saved
// positions a curator gets by dragging them.
const COLUMN_STEP = 330
const ROW_STEP = 130
const LANE_GAP_X = 130
const LANE_GAP_Y = 130
const TOP_Y = -300
// Cards are about 2.5 times wider than tall, so this many more rows than columns looks square.
const ROWS_PER_COLUMN = 2
const SCREEN_RATIO = 1.7

function countUses(links) {
  const uses = new Map()
  for (const targets of links.values()) {
    for (const name of targets.keys()) uses.set(name, (uses.get(name) || 0) + 1)
  }
  return uses
}

// Fills columns top to bottom with the most used repos last, so dependencies point right.
function layOutLane(repoNames, uses) {
  const ordered = [...repoNames].sort((a, b) => (uses.get(a) || 0) - (uses.get(b) || 0) || a.localeCompare(b))
  const columns = Math.ceil(Math.sqrt(ordered.length / ROWS_PER_COLUMN))
  const rows = Math.ceil(ordered.length / columns)
  const cards = ordered.map((name, index) => ({
    name,
    x: Math.floor(index / rows) * COLUMN_STEP,
    y: (index % rows) * ROW_STEP,
  }))
  return { cards, width: columns * COLUMN_STEP, height: rows * ROW_STEP }
}

// Lanes run left to right and wrap once a row is as wide as the whole map should be.
export function placeCards(lanes, links) {
  const uses = countUses(links)
  const blocks = lanes.filter((names) => names.length).map((names) => layOutLane(names, uses))
  const area = blocks.reduce(
    (sum, { width, height }) => sum + (width + LANE_GAP_X) * (height + LANE_GAP_Y),
    0,
  )
  const rowWidth = Math.max(Math.sqrt(area * SCREEN_RATIO), ...blocks.map((block) => block.width))

  const positions = {}
  let x = 0
  let y = TOP_Y
  let rowHeight = 0
  for (const block of blocks) {
    if (x > 0 && x + block.width > rowWidth) {
      x = 0
      y += rowHeight + LANE_GAP_Y
      rowHeight = 0
    }
    for (const card of block.cards) positions[card.name] = { x: x + card.x, y: y + card.y }
    x += block.width + LANE_GAP_X
    rowHeight = Math.max(rowHeight, block.height)
  }
  return positions
}
