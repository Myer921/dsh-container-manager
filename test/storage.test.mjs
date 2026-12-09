import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { createAudit } from '../lib/audit.js'
import { createTrashStore } from '../lib/trash.js'

test('trash 存储启动与写入时清理过期记录', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cm-trash-test-'))
  try {
    const file = join(dir, 'trash.json')
    const expired = new Date(Date.now() - 10 * 86_400_000).toISOString()
    const fresh = new Date().toISOString()
    writeFileSync(file, JSON.stringify([
      { id: 'old-1', createdAt: expired },
      { id: 'new-1', createdAt: fresh },
    ]), 'utf8')
    const store = createTrashStore({ file, retentionDays: 7 })
    assert.deepEqual(store.list().map(item => item.id), ['new-1'])
    const onDisk = JSON.parse(readFileSync(file, 'utf8'))
    assert.deepEqual(onDisk.map(item => item.id), ['new-1'])

    store.add({ id: 'old-2', createdAt: expired })
    store.add({ id: 'new-2' })
    const afterAdd = JSON.parse(readFileSync(file, 'utf8'))
    assert.deepEqual(afterAdd.map(item => item.id), ['new-1', 'new-2'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('audit 存储启动时按 keepLines 裁剪旧日志', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cm-audit-test-'))
  try {
    const file = join(dir, 'audit.jsonl')
    const lines = Array.from({ length: 10 }, (_, index) => JSON.stringify({ n: index }))
    writeFileSync(file, lines.join('\n') + '\n', 'utf8')
    createAudit({ file, keepLines: 4 })
    const kept = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line).n)
    assert.deepEqual(kept, [6, 7, 8, 9])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
