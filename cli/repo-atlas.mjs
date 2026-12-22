#!/usr/bin/env node
// One-command trial: clones an org's repos to a temporary folder, runs the regular pipeline over
// them with guessed curation, and opens the map. Needs no fork, no config and no topics.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { HELP, readArgs } from './args.mjs'
import { cloneAll } from './clone.mjs'
import { findToken, listRepos } from './github.mjs'
import { buildMapData } from './pipeline.mjs'
import { openBrowser, serveSite } from './serve.mjs'

const VIZ_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'viz', 'dist')
// Deployment arrows cross the whole map; the Filters menu brings them back.
const FIRST_VIEW = '?dpl=0'
const SETUP_GUIDE = 'https://github.com/nomadical/repo-atlas#quick-start'

const isInstalled = (command) => {
  try {
    execFileSync(command, ['--version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function checkSetup(out) {
  if (!isInstalled('git')) throw new Error('git is needed to read the repos, and it was not found.')
  if (!fs.existsSync(path.join(VIZ_DIST, 'index.html'))) {
    throw new Error('The map app is not built yet. Run `npm --prefix viz ci && npm --prefix viz run build`.')
  }
  if (out && fs.existsSync(out) && fs.readdirSync(out).length) {
    throw new Error(`${out} is not empty. Choose a new folder for --out.`)
  }
}

function showProgress(done, total) {
  if (process.stdout.isTTY) process.stdout.write(`\r  cloned ${done}/${total}${done === total ? '\n' : ''}`)
  else if (done === total) console.log(`  cloned ${done}/${total}`)
}

function writeSite(siteDir, data) {
  fs.cpSync(VIZ_DIST, siteDir, { recursive: true })
  fs.writeFileSync(path.join(siteDir, 'data.json'), JSON.stringify(data))
}

function reportSkipped(failed, hasMore, limit) {
  if (failed.length) console.log(`  couldn't clone, left out: ${failed.join(', ')}`)
  if (hasMore)
    console.log(`  only the ${limit} most recently pushed repos are included, raise --limit for more`)
  if (!isInstalled('rg')) console.log('  install ripgrep (rg) to also find the API endpoints each app calls')
}

async function run(options, workDir) {
  const { org, limit, out } = options
  const token = await findToken()
  console.log(`Listing the repos of ${org}${token ? '' : ' (not logged in: public repos only)'}`)
  const { repos, hasMore } = await listRepos(org, limit, token)
  if (!repos.length)
    throw new Error(`Found no repos to map in "${org}" (archived, forked and empty ones are skipped).`)

  const reposDir = path.join(workDir, 'repos')
  const dataDir = path.join(workDir, 'repo-atlas-data')
  fs.mkdirSync(reposDir)
  console.log(`Cloning ${repos.length} repos (latest commit only)`)
  const failed = await cloneAll(repos, reposDir, token, showProgress)
  const cloned = repos.filter((repo) => !failed.includes(repo.name))
  if (!cloned.length)
    throw new Error('None of the repos could be cloned. Check your network and GitHub access.')

  console.log('Building the map')
  const { data, linkCount } = await buildMapData({ org, repos: cloned, reposDir, dataDir })
  fs.rmSync(reposDir, { recursive: true, force: true })
  console.log(`  ${data.repos.length} components, ${linkCount} dependencies between them`)
  reportSkipped(failed, hasMore, limit)

  if (out) {
    writeSite(path.resolve(out), data)
    console.log(`\nSaved to ${path.resolve(out)}. Any static web server can host it.`)
    console.log('It describes every repo above, private ones included, so mind where you put it.')
    return
  }

  const siteDir = path.join(workDir, 'site')
  writeSite(siteDir, data)
  const server = await serveSite(siteDir, options.port)
  const url = server.url + FIRST_VIEW
  console.log(`\nYour map: ${url}  (Ctrl+C to stop)`)
  console.log(`Types and groups are guesses. To keep a map and correct them: ${SETUP_GUIDE}`)
  if (options.open) openBrowser(url)
}

async function main() {
  const options = readArgs(process.argv.slice(2))
  if (options.help) {
    console.log(HELP)
    return
  }
  checkSetup(options.out)
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-atlas-'))
  process.on('exit', () => fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 3 }))
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0))
  await run(options, workDir)
}

main().catch((error) => {
  console.error(`\n${error.message}`)
  process.exit(1)
})
