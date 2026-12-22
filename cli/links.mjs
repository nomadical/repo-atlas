// The pipeline reads each repo's root package.json and needs `internalScopes` to tell first-party
// packages apart. Here every package any mapped repo provides counts as first-party, including the
// ones inside monorepos.
const DEPENDENCY_FIELDS = [
  ['dependencies', false],
  ['peerDependencies', false],
  ['optionalDependencies', false],
  ['devDependencies', true],
]

function providersByPackage(scans) {
  const providers = new Map()
  const provide = (packageName, repoName) => {
    if (packageName && !providers.has(packageName)) providers.set(packageName, repoName)
  }
  // Published packages first: a private package elsewhere may reuse a public name.
  for (const wantPrivate of [false, true]) {
    for (const [repoName, scan] of scans) {
      for (const { packageJson } of scan.packages) {
        if (Boolean(packageJson.private) === wantPrivate) provide(packageJson.name, repoName)
      }
    }
  }
  for (const [repoName, scan] of scans) {
    for (const module of scan.modules) provide(module.provides, repoName)
  }
  return providers
}

function* usedPackages(scan) {
  for (const { packageJson } of scan.packages) {
    for (const [field, dev] of DEPENDENCY_FIELDS) {
      for (const [name, version] of Object.entries(packageJson[field] || {})) {
        yield { name, version: String(version), dev }
      }
    }
  }
  for (const module of scan.modules) {
    for (const { name, version } of module.uses) yield { name, version, dev: false }
  }
}

// repo -> Map(providing repo -> { version, dev }). A runtime dependency beats a dev one.
export function linkRepos(scans) {
  const providers = providersByPackage(scans)
  const links = new Map()
  for (const [repoName, scan] of scans) {
    const targets = new Map()
    for (const { name, version, dev } of usedPackages(scan)) {
      const target = providers.get(name)
      if (!target || target === repoName) continue
      const known = targets.get(target)
      if (!known || (known.dev && !dev)) targets.set(target, { version, dev })
    }
    links.set(repoName, targets)
  }
  return links
}

// The graph finds a dependency's card by package name, and monorepo roots often have none or share
// one ("root"), so gathered repos go by their folder name.
export function applyLinks(gathered, links) {
  return gathered.map((repo) => ({
    ...repo,
    name: repo.folder,
    internalDeps: [...(links.get(repo.folder) || [])].map(([name, { version, dev }]) => ({
      name,
      version,
      dev,
    })),
  }))
}
