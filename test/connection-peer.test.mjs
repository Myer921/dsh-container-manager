import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'

import { apply } from '../lib/index.js'

const INJECT_ERROR = 'cannot get property "connection.authentication" without inject'

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cm-connection-peer-'))
  const previousDir = process.env.DSH_CM_DIR
  process.env.DSH_CM_DIR = dir
  t.after(() => {
    if (previousDir === undefined) delete process.env.DSH_CM_DIR
    else process.env.DSH_CM_DIR = previousDir
    rmSync(dir, { recursive: true, force: true })
  })

  const cleanups = []
  const seen = { routes: [], upgrades: [], connectionReads: 0 }
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') cleanups.push(dispose)
      return () => {}
    },
    get(key) {
      if (key === 'connection') {
        seen.connectionReads += 1
        return {
          admit() {
            throw new Error(INJECT_ERROR)
          },
        }
      }
      return ctx[key]
    },
    tools: { register() {} },
    systemPrompt: { section() {} },
    webServer: {
      register(definition) {
        seen.routes.push(definition)
        return () => {}
      },
      registerUpgrade(definition) {
        seen.upgrades.push(definition)
        return () => {}
      },
    },
  }
  const root = {
    inject(_keys, callback) {
      callback(ctx)
    },
  }

  apply(root, {
    metrics: { enabled: false },
    backupPolicy: { enabled: false },
    snapshotPolicy: { enabled: false },
    alerts: { rules: [] },
  })
  t.after(() => {
    for (const dispose of cleanups.reverse()) dispose()
  })

  return seen
}

function peer(kind = 'owner', { aborted = false } = {}) {
  const controller = new AbortController()
  if (aborted) controller.abort()
  return { principal: { kind }, signal: controller.signal }
}

function makeResponse() {
  let resolveEnd
  const ended = new Promise(resolve => { resolveEnd = resolve })
  const state = { statusCode: 0, headers: {}, body: '' }
  const res = {
    state,
    ended,
    setHeader(key, value) { state.headers[String(key).toLowerCase()] = value },
    end(value) {
      state.body = String(value ?? '')
      resolveEnd()
    },
    json() { return JSON.parse(state.body) },
  }
  Object.defineProperty(res, 'statusCode', {
    get: () => state.statusCode,
    set: value => { state.statusCode = value },
  })
  return res
}

async function callRest(route, { method = 'GET', url, headers = {}, body = null, peer: admittedPeer } = {}) {
  const req = new PassThrough()
  req.method = method
  req.url = url
  req.headers = { host: '127.0.0.1:3085', ...headers }
  const res = makeResponse()
  route.handler(req, res, admittedPeer)
  if (body !== null) req.end(JSON.stringify(body))
  await res.ended
  return res
}

function makeSocket() {
  let resolveEnd
  const ended = new Promise(resolve => { resolveEnd = resolve })
  const writes = []
  return {
    writes,
    ended,
    write(value) { writes.push(String(value)); return true },
    end() { resolveEnd() },
  }
}

test('REST 使用 WebServer 传入的 Peer，不再读取 Connection', async (t) => {
  const seen = setup(t)
  const route = seen.routes.find(item => item.path === '/api/container-manager')
  assert.ok(route)

  const res = await callRest(route, {
    url: '/api/container-manager/static/__missing__.js',
    peer: peer('owner'),
  })
  assert.equal(res.statusCode, 404, res.state.body)
  assert.equal(route.auth, 'required')
  assert.equal(res.json().error.code, 'NOT_FOUND')
  assert.equal(seen.connectionReads, 0)
})

test('remote Peer 可读，但写操作仍由 owner 守卫拒绝', async (t) => {
  const seen = setup(t)
  const route = seen.routes.find(item => item.path === '/api/container-manager')
  const res = await callRest(route, {
    method: 'POST',
    url: '/api/container-manager/config',
    headers: { 'content-type': 'application/json', 'x-cm-request': '1' },
    body: {},
    peer: peer('remote'),
  })
  assert.equal(res.statusCode, 403)
  assert.equal(res.json().error.code, 'UNAUTHORIZED')
  assert.equal(seen.connectionReads, 0)
})

test('已中止的 Peer 返回 401，且不触发重复认证', async (t) => {
  const seen = setup(t)
  const route = seen.routes.find(item => item.path === '/api/container-manager')
  const res = await callRest(route, {
    url: '/api/container-manager/static/__missing__.js',
    peer: peer('owner', { aborted: true }),
  })
  assert.equal(res.statusCode, 401)
  assert.equal(seen.connectionReads, 0)
})

test('无 Peer 时保留本机兜底，并继续拒绝跨站 Origin', async (t) => {
  const seen = setup(t)
  const route = seen.routes.find(item => item.path === '/api/container-manager')
  const local = await callRest(route, { url: '/api/container-manager/static/__missing__.js' })
  assert.equal(local.statusCode, 404)

  const crossSite = await callRest(route, {
    url: '/api/container-manager/static/__missing__.js',
    headers: { origin: 'https://example.invalid' },
  })
  assert.equal(crossSite.statusCode, 403)
  assert.equal(seen.connectionReads, 0)
})

test('WebSocket 使用传入 Peer，并继续原有的参数校验', async (t) => {
  const seen = setup(t)
  const route = seen.upgrades.find(item => item.path === '/api/container-manager/terminal')
  assert.ok(route)

  const socket = makeSocket()
  route.handler({
    method: 'GET',
    url: '/api/container-manager/terminal?node=local-podman',
    headers: {
      host: '127.0.0.1:3085',
      origin: 'http://127.0.0.1:3085',
    },
  }, socket, Buffer.alloc(0), peer('owner'))
  await socket.ended

  assert.equal(route.auth, 'required')
  assert.match(socket.writes[0], /^HTTP\/1\.1 400 Bad Request/)
  assert.equal(seen.connectionReads, 0)
})

test('remote Peer 升级终端 WebSocket 被 owner 守卫拒绝', async (t) => {
  const seen = setup(t)
  const route = seen.upgrades.find(item => item.path === '/api/container-manager/terminal')
  assert.ok(route)

  const socket = makeSocket()
  route.handler({
    method: 'GET',
    url: '/api/container-manager/terminal?node=local-podman',
    headers: {
      host: '127.0.0.1:3085',
      origin: 'http://127.0.0.1:3085',
    },
  }, socket, Buffer.alloc(0), peer('remote'))
  await socket.ended

  assert.match(socket.writes[0], /^HTTP\/1\.1 403 Forbidden/)
  assert.equal(seen.connectionReads, 0)
})

test('缺少 principal 的 Peer 仅允许只读访问，写操作与终端均返回 403', async (t) => {
  const seen = setup(t)
  const restRoute = seen.routes.find(item => item.path === '/api/container-manager')
  const upgradeRoute = seen.upgrades.find(item => item.path === '/api/container-manager/terminal')
  assert.ok(restRoute)
  assert.ok(upgradeRoute)

  const anonymousPeer = { signal: new AbortController().signal }

  const readRes = await callRest(restRoute, {
    url: '/api/container-manager/static/__missing__.js',
    peer: anonymousPeer,
  })
  assert.equal(readRes.statusCode, 404, readRes.state.body)

  const writeRes = await callRest(restRoute, {
    method: 'POST',
    url: '/api/container-manager/config',
    headers: { 'content-type': 'application/json', 'x-cm-request': '1' },
    body: {},
    peer: anonymousPeer,
  })
  assert.equal(writeRes.statusCode, 403)
  assert.equal(writeRes.json().error.code, 'UNAUTHORIZED')

  const socket = makeSocket()
  upgradeRoute.handler({
    method: 'GET',
    url: '/api/container-manager/terminal?node=local-podman',
    headers: {
      host: '127.0.0.1:3085',
      origin: 'http://127.0.0.1:3085',
    },
  }, socket, Buffer.alloc(0), anonymousPeer)
  await socket.ended

  assert.match(socket.writes[0], /^HTTP\/1\.1 403 Forbidden/)
  assert.equal(seen.connectionReads, 0)
})
