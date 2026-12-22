import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const PARALLEL_CLONES = 8
const CLONE_TIMEOUT_MS = 180000

// Settings go through the environment: the token stays out of the process list and out of each
// clone's .git/config. Symlinks are off so a repo can't point the pipeline at files outside it.
export function gitEnv(token, env = process.env) {
  const settings = [['core.symlinks', 'false']]
  if (token) {
    const credentials = Buffer.from(`x-access-token:${token}`).toString('base64')
    settings.push(['http.https://github.com/.extraHeader', `Authorization: Basic ${credentials}`])
  }
  const gitConfig = { GIT_CONFIG_COUNT: String(settings.length) }
  settings.forEach(([key, value], index) => {
    gitConfig[`GIT_CONFIG_KEY_${index}`] = key
    gitConfig[`GIT_CONFIG_VALUE_${index}`] = value
  })
  return { ...env, ...gitConfig, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' }
}

async function cloneRepo(repo, reposDir, env) {
  const args = [
    'clone',
    '--quiet',
    '--depth',
    '1',
    '--no-tags',
    repo.clone_url,
    path.join(reposDir, repo.name),
  ]
  await execFileAsync('git', args, { env, timeout: CLONE_TIMEOUT_MS })
}

// Returns the names that couldn't be cloned; one bad repo must not cost the whole map.
export async function cloneAll(repos, reposDir, token, onProgress) {
  const env = gitEnv(token)
  const queue = [...repos]
  const failed = []
  let done = 0
  const worker = async () => {
    for (let repo = queue.shift(); repo; repo = queue.shift()) {
      try {
        await cloneRepo(repo, reposDir, env)
      } catch {
        failed.push(repo.name)
      }
      done++
      onProgress(done, repos.length)
    }
  }
  await Promise.all(Array.from({ length: PARALLEL_CLONES }, worker))
  return failed
}
