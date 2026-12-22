// What the trial reads from a clone on top of the pipeline: enough to guess a component's type and
// owner, and the packages it provides and uses.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const LIST_MAX_BUFFER = 1024 * 1024 * 64
const CODEOWNERS_PATHS = ['CODEOWNERS', '.github/CODEOWNERS', 'docs/CODEOWNERS']
// Sample code would otherwise pass for the real thing.
const SAMPLE_FOLDERS =
  /(^|\/)(node_modules|vendor|examples?|fixtures?|__fixtures__|tests?|__tests__|e2e|playgrounds?|templates?|benchmarks?|samples?)\//i

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

function parseJson(text) {
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

function trackedFiles(repoDir) {
  try {
    const listing = execFileSync('git', ['ls-files', '-z'], {
      cwd: repoDir,
      encoding: 'utf8',
      maxBuffer: LIST_MAX_BUFFER,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return listing.split('\0').filter(Boolean)
  } catch {
    return []
  }
}

// The team named in the most rules of an `@org/team` CODEOWNERS file.
export function mainTeam(codeowners) {
  const ruleCounts = new Map()
  for (const line of codeowners.split('\n')) {
    const rule = line.replace(/#.*/, '')
    for (const [, team] of rule.matchAll(/\s@[\w-]+\/([\w.-]+)/g)) {
      ruleCounts.set(team, (ruleCounts.get(team) || 0) + 1)
    }
  }
  const [mostRules] = [...ruleCounts].sort((a, b) => b[1] - a[1])
  return mostRules ? mostRules[0].toLowerCase().replace(/[^a-z0-9]+/g, '-') : null
}

function goModule(text) {
  const provides = text.match(/^module\s+(\S+)/m)?.[1] ?? null
  const uses = [...text.matchAll(/^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/\S+)\s+(v\S+)/gm)]
  return { provides, uses: uses.map(([, name, version]) => ({ name, version })) }
}

// Python treats `Foo_Bar`, `foo-bar` and `foo.bar` as one package.
const pythonName = (name) => `python:${name.toLowerCase().replace(/[-_.]+/g, '-')}`

// Reads the standard [project] table. A full TOML parser would be this tool's only dependency.
export function pythonProject(text) {
  const table = text.match(/^\[project\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m)?.[1] || ''
  const name = table.match(/^name\s*=\s*["']([^"']+)["']/m)?.[1]
  const list = table.match(/^dependencies\s*=\s*\[(?:(.*)\]\s*$|([\s\S]*?)^\s*\])/m)
  const requirements = [...(list?.[1] ?? list?.[2] ?? '').matchAll(/"([^"]+)"|'([^']+)'/g)]
  return {
    provides: name ? pythonName(name) : null,
    uses: requirements.map(([, double, single]) => {
      const [, dependency, rest] = (double ?? single).match(/^\s*([\w.-]+)(?:\[[^\]]*\])?\s*([^;]*)/) || []
      return { name: pythonName(dependency || ''), version: (rest || '').trim() }
    }),
  }
}

export function scanRepo(repoDir) {
  const files = trackedFiles(repoDir).filter((file) => !SAMPLE_FOLDERS.test(file))
  const filesNamed = (name) => files.filter((file) => path.posix.basename(file) === name)
  const read = (file) => readText(path.join(repoDir, file))
  return {
    files,
    rootPackage: parseJson(read('package.json')),
    packages: filesNamed('package.json')
      .map((file) => ({ file, packageJson: parseJson(read(file)) }))
      .filter(({ packageJson }) => packageJson),
    modules: [
      ...filesNamed('go.mod').map((file) => goModule(read(file))),
      ...filesNamed('pyproject.toml').map((file) => pythonProject(read(file))),
    ],
    team: mainTeam(CODEOWNERS_PATHS.map(read).find(Boolean) || ''),
  }
}
