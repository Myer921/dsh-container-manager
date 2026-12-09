import assert from 'node:assert/strict'
import test from 'node:test'

import { registerTools } from '../lib/tools.js'

function loadTools(overrides = {}) {
  const registered = new Map()
  const ctx = {
    tools: {
      register(spec) {
        registered.set(spec.name, spec)
      },
    },
  }
  const configStore = {
    get: () => ({ authz: { aiRole: 'admin', deny: [] } }),
  }
  registerTools(ctx, {
    registry: overrides.registry ?? {},
    actions: overrides.actions ?? {},
    configStore,
  })
  return registered
}

test('container_quadlet op=reload 不需要 unit 参数', async () => {
  const reloadedNodes = []
  const tools = loadTools({
    registry: {
      quadletReload: async (node) => {
        reloadedNodes.push(node)
        return { reloaded: true }
      },
    },
  })
  const res = await tools.get('container_quadlet').execute({ op: 'reload', node: 'local-podman' })
  assert.equal(res.ok, true)
  assert.deepEqual(reloadedNodes, ['local-podman'])
})

test('container_action 接受 freeze / unfreeze / destroy 动词', async () => {
  const seen = []
  const tools = loadTools({
    actions: {
      containerAction: async (input) => {
        seen.push(input.action)
        return { status: 'done', ref: input.ref, action: input.action }
      },
    },
  })
  const exec = tools.get('container_action').execute
  for (const action of ['freeze', 'unfreeze', 'destroy']) {
    const res = await exec({ node: 'local-lxc', ref: 'demo', action })
    assert.equal(res.ok, true)
  }
  assert.deepEqual(seen, ['freeze', 'unfreeze', 'destroy'])
})
