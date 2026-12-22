// npm, yarn and pnpm workspaces. A monorepo's root package.json usually has no dependencies or src/
// of its own, so reading only the root makes the repo look empty.
import fs from 'node:fs'
import path from 'node:path'

const DEPENDENCY_BUCKETS = ['dependencies', 'peerDependencies', 'devDependencies']
const APPS_FOLDER = 'apps'
const SKIPPED_FOLDERS = new Set(['node_modules', '.git', 'dist'])

const readText = (file) => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

export const readPackageJson = (dir) => {
  try {
    return JSON.parse(readText(path.join(dir, 'package.json')))
  } catch {
    return null
  }
}

// Reads the `packages:` list only: pnpm-workspace.yaml holds other lists too.
function pnpmPatterns(repoDir) {
  const lines = readText(path.join(repoDir, 'pnpm-workspace.yaml')).split('\n')
  const start = lines.findIndex((line) => /^packages\s*:/.test(line))
  if (start < 0) return []
  const patterns = []
  for (const line of lines.slice(start + 1)) {
    if (/^\s*(#.*)?$/.test(line)) continue
    const item = line.match(/^\s*-\s*(?:'([^']*)'|"([^"]*)"|([^\s#]+))/)
    if (!item) break
    patterns.push(item[1] ?? item[2] ?? item[3])
  }
  return patterns
}

function workspacePatterns(repoDir, rootPackage) {
  const declared = rootPackage?.workspaces
  const patterns = Array.isArray(declared) ? declared : declared?.packages
  return Array.isArray(patterns) && patterns.length ? patterns : pnpmPatterns(repoDir)
}

const escapeRegExp = (text) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
const segmentPattern = (segment) => new RegExp(`^${segment.split('*').map(escapeRegExp).join('.*')}$`)

function subfolders(dir) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !SKIPPED_FOLDERS.has(entry.name))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

// `packages/*` matches one level, `packages/**` any depth.
function matchFolders(dir, segments) {
  if (!segments.length) return [dir]
  const [segment, ...rest] = segments
  if (segment === '**') {
    const deeper = subfolders(dir).flatMap((name) => matchFolders(path.join(dir, name), segments))
    return [...matchFolders(dir, rest), ...deeper]
  }
  if (!segment.includes('*')) return matchFolders(path.join(dir, segment), rest)
  const pattern = segmentPattern(segment)
  return subfolders(dir)
    .filter((name) => pattern.test(name))
    .flatMap((name) => matchFolders(path.join(dir, name), rest))
}

const segmentsOf = (pattern) => pattern.split('/').filter((segment) => segment && segment !== '.')
// A pattern like `../other-repo` must not pull in files from outside the repo.
const staysInside = (pattern) => !segmentsOf(pattern).includes('..')

// The workspace packages as [{ dir, packageJson }], in declaration order. Empty for a plain repo.
export function workspaceMembers(repoDir, rootPackage) {
  const patterns = workspacePatterns(repoDir, rootPackage).filter(
    (pattern) => typeof pattern === 'string' && staysInside(pattern),
  )
  const foldersFor = (pattern) => matchFolders(repoDir, segmentsOf(pattern))
  const excluded = new Set(
    patterns.filter((pattern) => pattern.startsWith('!')).flatMap((pattern) => foldersFor(pattern.slice(1))),
  )
  const included = new Set(patterns.filter((pattern) => !pattern.startsWith('!')).flatMap(foldersFor))
  return [...included]
    .filter((dir) => dir !== repoDir && !excluded.has(dir))
    .map((dir) => ({ dir, packageJson: readPackageJson(dir) }))
    .filter(({ packageJson }) => packageJson)
}

// One package.json view of the whole repo: the root's fields plus every member's dependencies. For a
// package listed twice, runtime beats dev, then the root beats a member. Dependencies between members are left
// out, because those stay inside the repo.
export function mergeWorkspaces(rootPackage, members) {
  if (!members.length) return rootPackage
  const memberNames = new Set(members.map(({ packageJson }) => packageJson.name))
  const packages = [rootPackage, ...members.map(({ packageJson }) => packageJson)]
  const merged = { ...rootPackage }
  const seen = new Set()
  for (const bucket of DEPENDENCY_BUCKETS) {
    const dependencies = {}
    for (const packageJson of packages) {
      for (const [name, version] of Object.entries(packageJson?.[bucket] || {})) {
        if (memberNames.has(name) || seen.has(name)) continue
        seen.add(name)
        dependencies[name] = version
      }
    }
    merged[bucket] = dependencies
  }
  return merged
}

export const hasSource = (dir) => fs.existsSync(path.join(dir, 'src'))

export const sourceFolders = (repoDir, members) =>
  [repoDir, ...members.map(({ dir }) => dir)].filter(hasSource).map((dir) => path.join(dir, 'src'))

// The folder whose src/ holds the app: the repo itself, else the first package under apps/, else the
// first one with a src/.
export function appFolder(repoDir) {
  if (hasSource(repoDir)) return repoDir
  const withSource = workspaceMembers(repoDir, readPackageJson(repoDir))
    .map(({ dir }) => dir)
    .filter(hasSource)
  const isApp = (dir) => path.relative(repoDir, dir).split(path.sep)[0] === APPS_FOLDER
  return withSource.find(isApp) ?? withSource[0] ?? repoDir
}
