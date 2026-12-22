import { parseArgs } from 'node:util'

export const DEFAULT_LIMIT = 50
const MAX_LIMIT = 400
const DEFAULT_PORT = 5190
const MAX_PORT = 65535
// GitHub's own rule for account names. The value ends up in a RegExp and in URLs.
const ACCOUNT_NAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i

export const HELP = `repo-atlas: a rough architecture map of a GitHub org, from one command

Usage
  npx @nomadical/repo-atlas --org <name>

Options
  --org <name>     GitHub organisation or user to map
  --limit <n>      how many repos, most recently pushed first (default ${DEFAULT_LIMIT}, max ${MAX_LIMIT})
  --out <folder>   write the map there as a static site instead of opening it
  --port <n>       port for the local map (default ${DEFAULT_PORT})
  --no-open        don't open the browser
  --help           show this text

Private repos need a login: run \`gh auth login\` first, or set GITHUB_TOKEN.
For a user account, only public repos are mapped.
Repos are cloned to a temporary folder, which is deleted afterwards. Nothing is uploaded.`

const OPTIONS = {
  org: { type: 'string' },
  limit: { type: 'string' },
  out: { type: 'string' },
  port: { type: 'string' },
  'no-open': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
}

function wholeNumber(value, name, min, max) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`--${name} must be a whole number from ${min} to ${max}`)
  }
  return number
}

export function readArgs(argv) {
  const { values } = parseArgs({ args: argv, options: OPTIONS })
  if (values.help) return { help: true }
  if (!values.org) throw new Error('--org is required, for example: npx @nomadical/repo-atlas --org my-org')
  if (!ACCOUNT_NAME.test(values.org)) throw new Error(`"${values.org}" is not a valid GitHub account name`)
  return {
    help: false,
    org: values.org,
    limit: wholeNumber(values.limit ?? DEFAULT_LIMIT, 'limit', 1, MAX_LIMIT),
    port: wholeNumber(values.port ?? DEFAULT_PORT, 'port', 0, MAX_PORT),
    out: values.out ?? null,
    open: !values['no-open'],
  }
}
