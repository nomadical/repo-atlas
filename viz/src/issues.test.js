import { describe, expect, it } from 'vitest'
import { indexFindings, issuesOf, worstTone } from './issues.js'

const REPO_URL = 'https://github.com/acme/orders'
// Same wording as scripts/assemble.mjs writes.
const findings = indexFindings({
  incompleteCuration: ['Orders API — missing owner, status'],
  uncuratedRepos: ['playground'],
  azureRemovedButDeployed: ['Billing (legacy) (image pushed 2026-07-03)'],
  azureEnvDrift: ['orders: deployed demo, poc not in workflows'],
})
const titlesOf = (issues) => issues.map((issue) => issue.title)

describe('issuesOf', () => {
  it('returns nothing for a healthy card', () => {
    const health = { alerts: { critical: 0, high: 0, medium: 4 }, ci: { conclusion: 'success' } }
    expect(issuesOf({ repo: { folder: 'clean' }, inventory: { name: 'Clean', health } }, findings)).toEqual(
      [],
    )
  })

  it('ignores a CI run that has not finished', () => {
    const health = { ci: { conclusion: null, status: 'in_progress' } }
    expect(issuesOf({ inventory: { name: 'Clean', health } }, findings)).toEqual([])
  })

  it('links alerts and failing CI to where they are fixed', () => {
    const health = {
      alerts: { critical: 1, high: 2 },
      ci: { conclusion: 'timed_out', url: `${REPO_URL}/actions/runs/1` },
    }
    const issues = issuesOf({ inventory: { name: 'Clean', repo: REPO_URL, health } }, findings)
    expect(titlesOf(issues)).toEqual([
      '3 high/critical Dependabot alerts',
      'CI timed out on the default branch',
    ])
    expect(issues.map((issue) => issue.href)).toEqual([
      `${REPO_URL}/security/dependabot`,
      `${REPO_URL}/actions/runs/1`,
    ])
  })

  it('finds missing fields by inventory name and environment drift by folder', () => {
    const issues = issuesOf(
      { repo: { folder: 'orders' }, inventory: { name: 'Orders API', repo: REPO_URL } },
      findings,
    )
    expect(titlesOf(issues)).toEqual(['Environment drift', 'Missing owner, status'])
    expect(issues[0].hint).toBe('Azure: deployed demo, poc not in workflows.')
    expect(issues[1].href).toBe(REPO_URL)
  })

  it('matches a removed component whose name has parentheses', () => {
    const issues = issuesOf({ inventory: { name: 'Billing (legacy)' } }, findings)
    expect(titlesOf(issues)).toEqual(['Removed or sunsetting, but still deployed'])
    expect(issues[0].href).toBeUndefined()
  })

  it('reports uncurated repos and scanned backends once each', () => {
    expect(titlesOf(issuesOf({ repo: { folder: 'playground' } }, findings))).toEqual(['Not curated yet'])
    const backend = { resource: { id: 'playground', repo: 'playground', needsCuration: true } }
    expect(titlesOf(issuesOf(backend, findings))).toEqual(['Backend not curated'])
  })
})

it('takes the worst tone in the list', () => {
  expect(worstTone([{ tone: 'warn' }, { tone: 'bad' }])).toBe('bad')
  expect(worstTone([{ tone: 'warn' }])).toBe('warn')
})
