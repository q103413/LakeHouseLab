import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'lab-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
import { lake } from '../engine.js'
test('consistent changes, compaction, time travel and restart', (t) => {
  const dir = temp(t),
    db = lake(dir)
  const a = db('append', { size: 15 })
  const b = db('update', { size: 7 })
  assert.notEqual(a.c.hash, b.c.hash)
  assert.equal(db('delete', { size: 5 }).count, 10)
  const d = db('compact')
  assert.equal(d.mor.length, 1)
  assert.equal(d.c.hash, d.m.hash)
  assert.equal(db('restore', { version: 1 }).m.hash, a.m.hash)
  assert.equal(lake(dir)('rows', { version: 3 }).length, 10)
  assert.throws(() => db('append', { size: -4 }))
  assert.throws(() => db('restore', { version: 0 }))
})
