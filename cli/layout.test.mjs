import assert from 'node:assert/strict'
import { test } from 'node:test'

import { placeCards } from './layout.mjs'

const CARD_WIDTH = 224
const CARD_HEIGHT = 96

test('places every card without overlaps', () => {
  const lanes = [40, 3, 1, 17].map((size, lane) => Array.from({ length: size }, (_, i) => `${lane}-${i}`))
  const cards = Object.values(placeCards(lanes, new Map()))
  assert.equal(cards.length, 61)
  for (const [i, a] of cards.entries()) {
    for (const b of cards.slice(i + 1)) {
      assert.ok(Math.abs(a.x - b.x) >= CARD_WIDTH || Math.abs(a.y - b.y) >= CARD_HEIGHT)
    }
  }
})
