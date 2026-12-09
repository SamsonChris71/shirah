import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newer } from '../src/shared/version.ts'

test('newer compares versions numerically', () => {
  assert.equal(newer('0.1.6', '0.1.5'), true)
  assert.equal(newer('0.1.10', '0.1.9'), true)
  assert.equal(newer('1.0.0', '0.9.9'), true)
  assert.equal(newer('0.1.5', '0.1.5'), false)
  assert.equal(newer('0.1.4', '0.1.5'), false)
  assert.equal(newer('0.2', '0.1.9'), true)
  assert.equal(newer('0.1.6-beta', '0.1.5'), true)
})
