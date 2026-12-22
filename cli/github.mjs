import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const API = 'https://api.github.com'
const PAGE_SIZE = 100
const MAX_PAGES = 20
const REQUEST_TIMEOUT_MS = 30000
const IGNORE_TOPIC = 'arch-map-ignore'

// The gh login comes first: a narrow GITHUB_TOKEN doesn't fail, it silently sees fewer repos.
export async function findToken(env = process.env) {
  const { GITHUB_TOKEN: envToken, ...envWithoutToken } = env
  try {
    const { stdout } = await execFileAsync('gh', ['auth', 'token'], { env: envWithoutToken })
    if (stdout.trim()) return stdout.trim()
  } catch {}
  return env.GH_TOKEN || envToken || null
}

function requestError(response, org, hasToken) {
  const loginHint = hasToken ? '' : ' Run `gh auth login` first if it is private.'
  if (response.status === 404) return new Error(`No GitHub organisation or user called "${org}".${loginHint}`)
  if (response.status === 401) return new Error('GitHub rejected your login. Run `gh auth login` again.')
  if (response.headers.get('x-ratelimit-remaining') === '0') {
    const advice = hasToken ? 'Try again later.' : 'Run `gh auth login` for a higher limit.'
    return new Error(`GitHub's request limit is used up. ${advice}`)
  }
  return new Error(`GitHub answered ${response.status} when listing the repos of "${org}".`)
}

const isMappable = (repo) =>
  !repo.archived && !repo.fork && repo.size > 0 && !(repo.topics || []).includes(IGNORE_TOPIC)

function fetchPage(accountType, org, page, token) {
  const type = accountType === 'orgs' ? 'all' : 'owner'
  const query = `type=${type}&sort=pushed&direction=desc&per_page=${PAGE_SIZE}&page=${page}`
  return fetch(`${API}/${accountType}/${org}/repos?${query}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'repo-atlas',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
}

// Most recently pushed first. `hasMore` says the limit left some repos out.
export async function listRepos(org, limit, token) {
  const repos = []
  let accountType = 'orgs'
  for (let page = 1; page <= MAX_PAGES; page++) {
    let response = await fetchPage(accountType, org, page, token)
    if (page === 1 && response.status === 404) {
      accountType = 'users'
      response = await fetchPage(accountType, org, page, token)
    }
    if (!response.ok) throw requestError(response, org, Boolean(token))
    const batch = await response.json()
    repos.push(...batch.filter(isMappable))
    if (repos.length > limit || batch.length < PAGE_SIZE) break
  }
  return { repos: repos.slice(0, limit), hasMore: repos.length > limit }
}
