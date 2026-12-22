import { TOPIC_MAPS } from '../scripts/inventory.mjs'

// The map draws curated repos only, and an org trying it out has curated nothing. These guesses
// stand in for the topics an owner would set; a real topic always wins.
const UI_FRAMEWORK =
  /^(react-dom|next|nuxt|vue|svelte|@sveltejs\/kit|@angular\/core|astro|gatsby|solid-js|react-native|expo)$/
const SERVER_FRAMEWORK =
  /^(express|fastify|koa|hono|@nestjs\/core|@hapi\/hapi|apollo-server|@apollo\/server|graphql-yoga)$/
const TEST_NAME = /(^|[-_.])(e2e|tests?|testing|benchmarks?)$/i
const INFRA_NAME =
  /(^|[-_.])(infra|infrastructure|terraform|helm|charts?|k8s|kubernetes|deploy|deployment|ops|gitops|ansible)($|[-_.])/i
const CONFIG_NAME =
  /^\.github|(^|[-_.])(config|configs|workflows|actions?|dotfiles|eslint|prettier|tsconfig)($|[-_.])/i
const SITE_NAME =
  /(^|[-_.])(website|site|web|docs|blog|www|dashboard|frontend|ui)($|[-_.])|\.(com|io|dev|org|github\.io)$/i
const DOCKERFILE = /(^|\/)Dockerfile[^/]*$/
const ROOT_DOCKERFILE = /^Dockerfile[^/]*$/
// The root package or a monorepo's apps folder, as opposed to a docs site next to the real code.
const MAIN_APP = /^(apps\/.+\/)?package\.json$/
const TERRAFORM = /\.tf$/
const GO_COMMAND = /(^|\/)main\.go$/

const dependencyNames = (packageJson) => Object.keys(packageJson.dependencies || {})
const isApp = (packageJson) => Boolean(packageJson.private || !(packageJson.main || packageJson.exports))
const isPublished = (packageJson) =>
  !packageJson.private &&
  Boolean(packageJson.main || packageJson.exports || packageJson.module || packageJson.bin)

export function guessType(repoName, scan) {
  const { files, packages, rootPackage } = scan
  const has = (pattern) => files.some((file) => pattern.test(file))
  const appUsing = (framework, location = /^/) =>
    packages.some(
      ({ file, packageJson }) =>
        location.test(file) &&
        isApp(packageJson) &&
        dependencyNames(packageJson).some((name) => framework.test(name)),
    )

  if (TEST_NAME.test(repoName)) return 'tests'
  if (INFRA_NAME.test(repoName)) return 'infra'
  if (CONFIG_NAME.test(repoName)) return 'config'
  // A published root package is a library even when its repo also holds a docs site.
  if (rootPackage && isPublished(rootPackage)) return 'library'
  if (appUsing(SERVER_FRAMEWORK) && !SITE_NAME.test(repoName)) return 'service'
  // App monorepos often publish a few helper packages too, so what they ship decides.
  if (appUsing(UI_FRAMEWORK, MAIN_APP)) return 'client'
  if (has(ROOT_DOCKERFILE)) return 'service'
  if (packages.some(({ packageJson }) => isPublished(packageJson))) return 'library'
  if (appUsing(UI_FRAMEWORK) || SITE_NAME.test(repoName)) return 'client'
  if (has(DOCKERFILE) || has(GO_COMMAND)) return 'service'
  if (has(TERRAFORM)) return 'infra'
  return 'library'
}

const TYPE_TOPICS = new Set(Object.values(TOPIC_MAPS.type))
const MAP_TOPIC = /^(type|subtype|status|owner|app|cluster)-/

// Plenty of repos carry topics like `type-safe` or `app-router` that were never meant for this map.
// A known type-* topic is what marks a repo as curated.
const curatedTopics = (topics) =>
  topics.some((topic) => TYPE_TOPICS.has(topic)) ? topics : topics.filter((topic) => !MAP_TOPIC.test(topic))

const hasTopic = (topics, prefix) => topics.some((topic) => topic.startsWith(prefix))

export function withGuessedTopics(repoName, repoTopics, scan) {
  const topics = curatedTopics(repoTopics)
  const guessed = []
  if (!hasTopic(topics, 'type-')) guessed.push(`type-${guessType(repoName, scan)}`)
  if (!hasTopic(topics, 'owner-') && scan.team) guessed.push(`owner-${scan.team}`)
  return [...topics, ...guessed]
}

const LANE_COLORS = ['#1565c0', '#00838f', '#558b2f', '#c51162', '#ef6c00', '#4527a0', '#00695c', '#5d4037']
const FALLBACK_COLOR = '#6a1b9a'
const OTHER_LANE = 'other'
const MIN_LANE_REPOS = 2
// Below this share the map would be one big "Other" lane, so component types make better lanes.
const MIN_TEAM_SHARE = 0.5

// Left to right, the way dependencies usually point.
const TYPE_LANES = ['apps', 'services', 'libraries', 'tooling']
const LANE_BY_TYPE = new Map([
  ['type-client', 'apps'],
  ['type-service', 'services'],
  ['type-library', 'libraries'],
])

const titleCase = (slug) =>
  slug
    .split('-')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ')

const slugOf = (topics, prefix) => topics.find((topic) => topic.startsWith(prefix))?.slice(prefix.length)

// A curated cluster-* topic outranks the owner, as it does in the app.
const teamOf = (topics) => slugOf(topics, 'cluster-') ?? slugOf(topics, 'owner-')
const typeLaneOf = (topics) =>
  LANE_BY_TYPE.get(topics.find((topic) => topic.startsWith('type-'))) ?? 'tooling'

// The largest teams, or null when too few repos have one for teams to make useful lanes.
function largestTeams(topicsByRepo) {
  const repoCounts = new Map()
  for (const topics of topicsByRepo.values()) {
    const team = teamOf(topics)
    if (team) repoCounts.set(team, (repoCounts.get(team) || 0) + 1)
  }
  const largest = [...repoCounts]
    .filter(([, count]) => count >= MIN_LANE_REPOS)
    .sort((a, b) => b[1] - a[1])
    .slice(0, LANE_COLORS.length)
  const covered = largest.reduce((sum, [, count]) => sum + count, 0)
  if (largest.length < 2 || covered < topicsByRepo.size * MIN_TEAM_SHARE) return null
  return largest.map(([team]) => team)
}

const toCluster = (slug, index) => ({
  label: titleCase(slug),
  match: [],
  color: LANE_COLORS[index] ?? FALLBACK_COLOR,
  defaultOn: true,
})

// Lanes by team when CODEOWNERS or topics say who owns most repos, by component type otherwise.
// Every repo gets its lane as a cluster-* topic, or the app would report it as unclassified.
export function chooseLanes(topicsByRepo) {
  const teams = largestTeams(topicsByRepo)
  const slugs = teams ? [...teams, OTHER_LANE] : TYPE_LANES
  const laneOf = (topics) => {
    if (!teams) return typeLaneOf(topics)
    const team = teamOf(topics)
    return teams.includes(team) ? team : OTHER_LANE
  }

  const reposByLane = new Map(slugs.map((slug) => [slug, []]))
  const lanedTopics = new Map()
  const owners = {}
  for (const [repoName, topics] of topicsByRepo) {
    const lane = laneOf(topics)
    reposByLane.get(lane).push(repoName)
    lanedTopics.set(repoName, [...topics.filter((topic) => !topic.startsWith('cluster-')), `cluster-${lane}`])
    const owner = slugOf(topics, 'owner-')
    if (owner) owners[titleCase(owner)] = `owner-${owner}`
  }
  const usedSlugs = slugs.filter((slug) => reposByLane.get(slug).length)
  return {
    owners,
    clusters: usedSlugs.map(toCluster),
    lanes: usedSlugs.map((slug) => reposByLane.get(slug)),
    topicsByRepo: lanedTopics,
  }
}
