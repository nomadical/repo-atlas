// Graph walks behind the Trace and Route bar. Arrows point from what uses to what is used (or from
// a publisher to its topic), so "down" follows them and "up" walks them backwards.
import { KAFKA_BUS_ID } from '../graph.js'

export const TRACE_DIRECTIONS = ['down', 'up']

export const isDevOnly = (edge) => Boolean(edge.data?.devOnly)

const TOPIC_SEPARATOR = '\n'
const ANY_TOPIC = '*'
const topicNodeId = (topic) => KAFKA_BUS_ID + TOPIC_SEPARATOR + topic
const cardIdOf = (walkedId) => walkedId.split(TOPIC_SEPARATOR)[0]

// Every topic shares the one Kafka card. Walking through it as is would link each publisher to
// every consumer, so a walk sees one node per topic. An arrow with no known topic joins them all.
function splitKafkaByTopic(edges) {
  const touchesBus = (edge) => edge.source === KAFKA_BUS_ID || edge.target === KAFKA_BUS_ID
  const busEdges = edges.filter(touchesBus)
  const allTopics = [ANY_TOPIC, ...new Set(busEdges.flatMap((edge) => edge.data?.topics ?? []))]
  const perTopic = busEdges.flatMap((edge) =>
    (edge.data?.topics ?? allTopics).map((topic) => ({
      id: edge.id,
      source: edge.source === KAFKA_BUS_ID ? topicNodeId(topic) : edge.source,
      target: edge.target === KAFKA_BUS_ID ? topicNodeId(topic) : edge.target,
    })),
  )
  return [...edges.filter((edge) => !touchesBus(edge)), ...perTopic]
}

function stepsByNode(edges, { forward, backward }) {
  const steps = new Map()
  const addStep = (from, to, edgeId) => {
    if (!steps.has(from)) steps.set(from, [])
    steps.get(from).push({ to, edgeId })
  }
  for (const { id, source, target } of edges) {
    if (forward) addStep(source, target, id)
    if (backward) addStep(target, source, id)
  }
  return steps
}

// Starting on the Kafka card itself means starting on every topic.
function startsFor(id, edges) {
  if (id !== KAFKA_BUS_ID) return [id]
  const walkedIds = edges.flatMap((edge) => [edge.source, edge.target])
  return [...new Set(walkedIds.filter((walkedId) => cardIdOf(walkedId) === KAFKA_BUS_ID))]
}

// Everything reachable from `startId`, as the { ln, le } node and edge sets the map lights up.
export function reach(edges, startId, direction) {
  const walkedEdges = splitKafkaByTopic(edges)
  const steps = stepsByNode(walkedEdges, { forward: direction === 'down', backward: direction === 'up' })
  const queue = startsFor(startId, walkedEdges)
  const seen = new Set(queue)
  const litEdges = new Set()
  for (const current of queue) {
    for (const { to, edgeId } of steps.get(current) ?? []) {
      litEdges.add(edgeId)
      if (seen.has(to)) continue
      seen.add(to)
      queue.push(to)
    }
  }
  return { ln: new Set([startId, ...[...seen].map(cardIdOf)]), le: litEdges }
}

function shortestPath(edges, fromId, toId, directions) {
  const steps = stepsByNode(edges, directions)
  const queue = startsFor(fromId, edges)
  const cameFrom = new Map(queue.map((id) => [id, null]))
  let end = null
  for (const current of queue) {
    if (cardIdOf(current) === toId) {
      end = current
      break
    }
    for (const { to, edgeId } of steps.get(current) ?? []) {
      if (cameFrom.has(to)) continue
      cameFrom.set(to, { from: current, edgeId })
      queue.push(to)
    }
  }
  if (end === null) return null
  const nodes = [cardIdOf(end)]
  const edgeIds = []
  for (let step = cameFrom.get(end); step; step = cameFrom.get(step.from)) {
    nodes.unshift(cardIdOf(step.from))
    edgeIds.unshift(step.edgeId)
  }
  return { nodes, edges: edgeIds }
}

const ROUTE_KINDS = [
  ['forward', { forward: true }],
  ['reverse', { backward: true }],
  ['mixed', { forward: true, backward: true }],
]

// The shortest connection between two cards. A path along the arrows wins over a shorter one that
// ignores them; `kind` says which was found. Null when nothing on the map connects the two.
export function findRoute(edges, fromId, toId) {
  const walkedEdges = splitKafkaByTopic(edges)
  for (const [kind, directions] of ROUTE_KINDS) {
    const path = shortestPath(walkedEdges, fromId, toId, directions)
    if (path) return { ...path, kind }
  }
  return null
}
