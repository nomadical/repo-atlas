// Everything the pipeline knows is wrong or missing about one component, gathered into a single list.
// The card shows the count and the Details panel the list. Findings that belong to no card stay in
// the health popover (app/pipelineHealth.js).

/** @typedef {{ tone: 'bad' | 'warn', title: string, hint: string, href?: string, action?: string }} Issue */

const INCOMPLETE_ENTRY = /^(.*?) — missing (.+)$/
const IMAGE_PUSHED_SUFFIX = / \(image pushed [^)]*\)$/
const ENV_DRIFT_ENTRY = /^(.*?): (deployed .+)$/

export const severeAlertCount = (health) => (health?.alerts?.critical || 0) + (health?.alerts?.high || 0)

export const hasFailedCi = (health) => !!health?.ci?.conclusion && health.ci.conclusion !== 'success'

function entriesByName(lines, pattern) {
  const byName = new Map()
  for (const line of lines || []) {
    const match = pattern.exec(line)
    if (match) byName.set(match[1], match[2])
  }
  return byName
}

/** Indexes the validation block (plain sentences written by scripts/assemble.mjs) by component name. */
export function indexFindings(validation = {}) {
  return {
    missingFields: entriesByName(validation.incompleteCuration, INCOMPLETE_ENTRY),
    envDrift: entriesByName(validation.azureEnvDrift, ENV_DRIFT_ENTRY),
    uncurated: new Set(validation.uncuratedRepos || []),
    removedButDeployed: new Set(
      (validation.azureRemovedButDeployed || []).map((line) => line.replace(IMAGE_PUSHED_SUFFIX, '')),
    ),
  }
}

// Findings name a component by its folder, its GitHub repo or its inventory name.
const namesOf = ({ repo, inventory, resource }) =>
  [
    repo?.folder,
    repo?.name,
    inventory?.repoName,
    inventory?.name,
    resource?.repo,
    resource?.repoName,
    resource?.id,
  ].filter(Boolean)

const linkTo = (href, action) => (href ? { href, action } : {})

function alertIssue(health, repoUrl) {
  const count = severeAlertCount(health)
  if (!count) return null
  return {
    tone: 'bad',
    title: `${count} high/critical Dependabot alert${count === 1 ? '' : 's'}`,
    hint: 'Upgrade or dismiss the vulnerable dependencies.',
    ...linkTo(repoUrl && `${repoUrl}/security/dependabot`, 'Open alerts'),
  }
}

function ciIssue(health) {
  if (!hasFailedCi(health)) return null
  return {
    tone: 'bad',
    title: `CI ${health.ci.conclusion.replaceAll('_', ' ')} on the default branch`,
    hint: 'The latest workflow run did not pass.',
    ...linkTo(health.ci.url, 'Open run'),
  }
}

function removedButDeployedIssue(names, findings, repoUrl) {
  if (!names.some((name) => findings.removedButDeployed.has(name))) return null
  return {
    tone: 'bad',
    title: 'Removed or sunsetting, but still deployed',
    hint: 'An image was pushed recently, so either the status or the deployment is wrong.',
    ...linkTo(repoUrl, 'Edit topics on GitHub'),
  }
}

function envDriftIssue(names, findings) {
  const name = names.find((candidate) => findings.envDrift.has(candidate))
  if (!name) return null
  return { tone: 'warn', title: 'Environment drift', hint: `Azure: ${findings.envDrift.get(name)}.` }
}

const laggingIssue = ({ label, version, latest }) => ({
  tone: 'warn',
  title: `Outdated ${label} version`,
  hint: `Uses ${version}; the newest version used on this map is ${latest}.`,
})

function curationIssue(data, names, findings, repoUrl) {
  if (data.resource?.needsCuration) {
    return {
      tone: 'warn',
      title: 'Backend not curated',
      hint: 'Found by the scan only. Add it to backend-extra.json to set its label, host and links.',
    }
  }
  const incompleteName = names.find((name) => findings.missingFields.has(name))
  if (incompleteName) {
    return {
      tone: 'warn',
      title: `Missing ${findings.missingFields.get(incompleteName)}`,
      hint: 'Set owner and status as topics, and the description on the repo itself.',
      ...linkTo(repoUrl, 'Edit on GitHub'),
    }
  }
  if (names.some((name) => findings.uncurated.has(name))) {
    return {
      tone: 'warn',
      title: 'Not curated yet',
      hint: 'Add type-, owner- and status- topics to the repo.',
      ...linkTo(repoUrl, 'Edit topics on GitHub'),
    }
  }
  return null
}

/**
 * @param {object} data  card node data
 * @param {ReturnType<typeof indexFindings>} findings
 * @param {{ label: string, version: string, latest: string }[]} [lagging]  outdated dependencies
 * @returns {Issue[]} most serious first
 */
export function issuesOf(data, findings, lagging = []) {
  const names = namesOf(data)
  const health = data.inventory?.health || data.repo?.inventory?.health
  const repoUrl = data.inventory?.repo
  return [
    alertIssue(health, repoUrl),
    ciIssue(health),
    removedButDeployedIssue(names, findings, repoUrl),
    envDriftIssue(names, findings),
    ...lagging.map(laggingIssue),
    curationIssue(data, names, findings, repoUrl),
  ].filter(Boolean)
}

export const worstTone = (issues) => (issues.some((issue) => issue.tone === 'bad') ? 'bad' : 'warn')
