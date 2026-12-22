import assert from 'node:assert/strict'
import { test } from 'node:test'

import { DEFAULT_LIMIT, readArgs } from './args.mjs'

test('an org is enough', () => {
  const options = readArgs(['--org', 'my-org'])
  assert.equal(options.org, 'my-org')
  assert.equal(options.limit, DEFAULT_LIMIT)
  assert.equal(options.open, true)
})

test('refuses a missing org and names GitHub would not allow', () => {
  assert.throws(() => readArgs([]), /--org is required/)
  for (const org of ['../x', 'a b', 'a.*', '-x', 'x-', 'a/b']) {
    assert.throws(() => readArgs([`--org=${org}`]), /not a valid GitHub account name/, org)
  }
})

test('refuses limits that are not a sensible number', () => {
  for (const limit of ['0', 'ten', '1.5', '100000']) {
    assert.throws(() => readArgs(['--org', 'x', '--limit', limit]), /--limit must be/, limit)
  }
})
