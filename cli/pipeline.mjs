import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { placeCards } from './layout.mjs'
import { applyLinks, linkRepos } from './links.mjs'
import { chooseLanes, withGuessedTopics } from './guess.mjs'
import { scanRepo } from './scan.mjs'

const execFileAsync = promisify(execFile)
const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts')
const STEP_MAX_BUFFER = 1024 * 1024 * 256
// `npm run regenerate` minus the steps that need Azure, installed dependencies or a curated estate.
const GATHER_STEPS = ['gather-arch', 'parse-workflows', 'module-graph', 'backend-scan']
const ASSEMBLE_STEPS = ['assemble', 'extras-gather', 'screens-gather', 'extras-assemble']
// Findings about curation, which a trial run hasn't had. They'd bury the map under warnings.
const CURATION_FINDINGS = ['newlyDiscovered', 'unclonedOrgRepos', 'uncuratedRepos', 'incompleteCuration']

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value))

function toRepoMeta(repo, topics) {
  return {
    description: repo.description || '',
    url: repo.html_url,
    archived: false,
    topics,
    defaultBranch: repo.default_branch,
    pushedAt: repo.pushed_at,
    createdAt: repo.created_at,
    language: repo.language,
  }
}

function mapConfig(org, repoCount, { owners, clusters }, positions) {
  const repoLabel = repoCount === 1 ? '1 repo' : `${repoCount} repos`
  return {
    title: `${org} · Architecture Map`,
    subtitle: `Rough map of ${repoLabel}. Types and groups are guessed where topics are missing.`,
    defaultMode: 'overview',
    // nothing is curated in a trial, so don't report it as missing
    curationHints: false,
    owners,
    clusters,
    layout: { overview: positions, dev: positions },
  }
}

async function runStep(step, env) {
  try {
    await execFileAsync(process.execPath, [path.join(SCRIPTS, `${step}.mjs`)], {
      env,
      maxBuffer: STEP_MAX_BUFFER,
    })
  } catch (error) {
    const reason = String(error.stderr || error.message).trim()
    throw new Error(`The "${step}" step failed:\n${reason}`)
  }
}

function withoutCurationFindings(validation) {
  const cleared = Object.fromEntries(CURATION_FINDINGS.map((key) => [key, []]))
  return { ...validation, ...cleared }
}

// Runs the regular pipeline over the clones and returns the data the viz loads.
export async function buildMapData({ org, repos, reposDir, dataDir }) {
  const scratchDir = path.join(dataDir, 'scripts')
  fs.mkdirSync(scratchDir, { recursive: true })
  const env = {
    ...process.env,
    ATLAS_DATA_DIR: dataDir,
    ATLAS_REPOS_DIR: reposDir,
    ATLAS_ANY_LANGUAGE: '1',
    ATLAS_FETCH: '0',
    BACKEND_REPOS: '',
    GITHUB_ORG: org,
  }

  const scans = new Map(repos.map((repo) => [repo.name, scanRepo(path.join(reposDir, repo.name))]))
  const guessedTopics = new Map(
    repos.map((repo) => [repo.name, withGuessedTopics(repo.name, repo.topics || [], scans.get(repo.name))]),
  )
  const lanes = chooseLanes(guessedTopics)
  const links = linkRepos(scans)
  const config = mapConfig(org, repos.length, lanes, placeCards(lanes.lanes, links))
  const metaByRepo = Object.fromEntries(
    repos.map((repo) => [repo.name, toRepoMeta(repo, lanes.topicsByRepo.get(repo.name))]),
  )
  writeJson(path.join(dataDir, 'config.json'), config)
  writeJson(path.join(dataDir, 'github-meta.json'), {
    generatedAt: new Date().toISOString(),
    org,
    repos: metaByRepo,
  })

  for (const step of GATHER_STEPS) await runStep(step, env)
  const gatherFile = path.join(scratchDir, 'gather-out.json')
  writeJson(gatherFile, applyLinks(readJson(gatherFile), links))
  for (const step of ASSEMBLE_STEPS) await runStep(step, env)

  const main = readJson(path.join(dataDir, 'fe-architecture.json'))
  const extras = readJson(path.join(dataDir, 'fe-architecture-extras.json'))
  const linkCount = [...links.values()].reduce((sum, targets) => sum + targets.size, 0)
  const data = { ...main, validation: withoutCurationFindings(main.validation), extras, config }
  return { data, linkCount }
}
