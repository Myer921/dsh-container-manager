import React from 'react'
import { h, jget, jpost } from './runtime.js'
import { sizeText, stateTone, stateLabel, copyText } from './format.js'
import { Dot, field, planBlock } from './ui.js'

/* ───────────────────── v0.3.0：项目视图（compose） ───────────────────── */

const COMPOSE_REFRESH_MS = 12000
// 顶层导航（对齐 cockpit-podman 的五段）：项目是落地页。
/* ───────────────── Podman 的 secret（只看名字，永远没有明文） ───────────────── */

export function SecretsPane({ nodeId, onToast }) {
  const [data, setData] = React.useState(null)
  const [error, setError] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [draftName, setDraftName] = React.useState('')
  const [draftValue, setDraftValue] = React.useState('')
  const [removing, setRemoving] = React.useState('')

  const load = React.useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      setData(await jget('/secrets?node=' + encodeURIComponent(nodeId)))
    } catch (err) {
      setData(null)
      setError(err && err.message ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }, [nodeId])

  React.useEffect(() => { load() }, [load])

  async function create() {
    const name = draftName.trim()
    if (!name || !draftValue) return
    setError('')
    try {
      await jpost('/secrets/create', { node: nodeId, name, value: draftValue })
      // 明文只活在这一刻：建完立刻从输入框里擦掉，不留在内存里
      setDraftName('')
      setDraftValue('')
      if (onToast) onToast('建好了 ' + name)
      load()
    } catch (err) {
      setError('建不了：' + (err && err.message ? err.message : String(err)))
    }
  }

  async function remove(name) {
    setError('')
    try {
      await jpost('/secrets/delete', { node: nodeId, name })
      setRemoving('')
      if (onToast) onToast('删掉了 ' + name)
      load()
    } catch (err) {
      setError('删不掉：' + (err && err.message ? err.message : String(err)))
    }
  }

  const items = data && Array.isArray(data.items) ? data.items : []

  return h('div', { 'data-cm-secrets': '' },
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0, margin: 0 } }, 'Podman secret'),
      h('div', { 'data-cm-dim': '', style: { marginTop: '4px' } },
        '值写完就再也读不回来（podman 本身不给回读），所以这里只列名字。挂到容器上用 --secret 名字。'),
      h('div', { 'data-cm-formrow': '', style: { marginTop: '10px' } },
        h('input', {
          'data-cm-input': '',
          value: draftName,
          placeholder: '名字，例如 db-password',
          onChange: event => setDraftName(event.target.value),
        }),
        h('input', {
          'data-cm-input': '',
          type: 'password',
          value: draftValue,
          placeholder: '值（只在这台浏览器里待一会）',
          onChange: event => setDraftValue(event.target.value),
        }),
        h('button', {
          'data-cm-btn': '',
          'data-primary': '',
          disabled: busy || !draftName.trim() || !draftValue,
          onClick: create,
        }, '建')),
      h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)', marginTop: '4px' } },
        '新建只从面板走：AI 那边（container_secret）会被明确拒绝，密钥不该经过模型。')),
    error ? h('div', { 'data-cm-warn': '' }, error) : null,
    h('div', { 'data-cm-card': '' },
      busy && !data ? h('div', { 'data-cm-dim': '' }, '读…') : null,
      items.length === 0 && data
        ? h('div', { 'data-cm-dim': '' }, '还没有 secret。')
        : null,
      items.map(item => h('div', { key: item.id || item.name, 'data-cm-srow': '' },
        h('div', { 'data-cm-grow': '' },
          h('div', { 'data-cm-qname': '' }, item.name),
          h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } },
            [item.driver, '建 ' + item.createdAt, item.updatedAt && item.updatedAt !== item.createdAt ? '改 ' + item.updatedAt : '']
              .filter(Boolean).join(' · '))),
        removing === item.name
          ? h('span', { 'data-cm-facts': '' },
            h('button', { 'data-cm-btn': '', 'data-cm-compact': '', 'data-danger': '', onClick: () => remove(item.name) }, '真删'),
            h('button', { 'data-cm-btn': '', 'data-cm-compact': '', onClick: () => setRemoving('') }, '算了'))
          : h('button', { 'data-cm-btn': '', 'data-cm-compact': '', onClick: () => setRemoving(item.name) }, '删')))))
}

/* ───────────────── Quadlet（systemd 管的容器定义） ───────────────── */

const QUADLET_SAMPLE = [
  '[Unit]',
  'Description=demo container',
  '',
  '[Container]',
  'Image=docker.io/library/alpine:3.22',
  'PublishPort=8080:80',
  'Volume=demo-data.volume:/data',
  '',
  '[Install]',
  'WantedBy=default.target',
].join('\n')

export function PodsPane({ nodeId, onToast, onPending }) {
  const [pods, setPods] = React.useState([])
  const [error, setError] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [name, setName] = React.useState('')
  const [share, setShare] = React.useState('')

  const load = React.useCallback(async () => {
    if (!nodeId) return
    try {
      setPods(await jget('/pods?node=' + encodeURIComponent(nodeId)))
      setError('')
    } catch (err) {
      setError(err && err.message ? err.message : String(err))
    }
  }, [nodeId])

  React.useEffect(() => { load() }, [load])

  async function act(action, podName) {
    setBusy(true)
    setError('')
    try {
      const result = await jpost('/pods/action', { node: nodeId, name: podName, action })
      if (result && result.status === 'pending') {
        if (onPending) onPending()
        if (onToast) onToast('删除 Pod 已挂起，去待确认里点一下')
      } else {
        if (onToast) onToast('Pod ' + podName + '：' + action + ' 完成')
        await load()
      }
    } catch (err) {
      setError(err && err.message ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function create() {
    if (!name.trim()) { setError('先填 Pod 名。'); return }
    setBusy(true)
    setError('')
    try {
      await jpost('/pods', { node: nodeId, name: name.trim(), share: share.trim() })
      setName('')
      setShare('')
      if (onToast) onToast('Pod 已创建')
      await load()
    } catch (err) {
      setError(err && err.message ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return h('div', { 'data-cm-quadlet': '' },
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0, margin: 0 } }, 'Podman Pod'),
      h('div', { 'data-cm-dim': '' }, 'Pod 让一组容器共享网络、PID 等 namespace。当前 compose 路径仍固定 --in-pod=false。'),
      h('div', { 'data-cm-formrow': '', style: { marginTop: '8px' } },
        field('Pod 名', h('input', { 'data-cm-input': '', value: name, onChange: event => setName(event.target.value) })),
        field('共享 namespace（可选）', h('input', { 'data-cm-input': '', value: share, placeholder: 'net,pid', onChange: event => setShare(event.target.value) }))),
      h('div', { 'data-cm-actions': '' },
        h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy || !nodeId, onClick: create }, busy ? '处理中…' : '创建 Pod'),
        h('button', { 'data-cm-btn': '', disabled: busy, onClick: load }, '刷新'))),
    error ? h('div', { 'data-cm-warn': '' }, error) : null,
    pods.length === 0
      ? h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-dim': '' }, '还没有 Pod。'))
      : h('div', { 'data-cm-card': '' },
        pods.map(pod => h('div', { key: pod.id || pod.name, 'data-cm-qrow': '' },
          h('span', { 'data-cm-dot': '', ...(pod.state === 'running' ? { 'data-on': '' } : { 'data-off': '' }) }),
          h('div', { 'data-cm-grow': '' },
            h('div', { 'data-cm-qname': '' }, pod.name),
            h('div', { 'data-cm-dim': '', 'data-cm-qmeta': '' }, [pod.status, pod.containers + ' 个容器', pod.infraId ? 'infra ' + pod.infraId.slice(0, 12) : ''].filter(Boolean).join(' · '))),
          h('span', { 'data-cm-facts': '' },
            h('button', { 'data-cm-btn': '', 'data-cm-compact': '', disabled: busy, onClick: () => act('start', pod.name) }, '启动'),
            h('button', { 'data-cm-btn': '', 'data-cm-compact': '', disabled: busy, onClick: () => act('stop', pod.name) }, '停止'),
            h('button', { 'data-cm-btn': '', 'data-cm-compact': '', 'data-danger': '', disabled: busy, onClick: () => act('remove', pod.name) }, '删除'))))))
}

export function QuadletPane({ nodeId, onToast }) {
  const [data, setData] = React.useState(null)
  const [error, setError] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  const load = React.useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      setData(await jget('/quadlets?node=' + encodeURIComponent(nodeId)))
    } catch (err) {
      setData(null)
      setError(err && err.message ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }, [nodeId])

  React.useEffect(() => { load() }, [load])

  async function act(op, unit) {
    setError('')
    try {
      const result = await jpost('/quadlets/' + op, { node: nodeId, unit })
      if (onToast) onToast(result && result.unit ? ('已 ' + op + ' ' + result.unit) : 'unit 已重新生成')
      load()
    } catch (err) {
      setError((err && err.message ? err.message : String(err)))
    }
  }

  if (error && !data) {
    return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-warn': '' }, error))
  }
  if (!data) return h('div', { 'data-cm-dim': '' }, busy ? '读 quadlet 目录…' : '还没有数据。')

  const supported = data.supported === true
  const items = Array.isArray(data.items) ? data.items : []
  const dirs = Array.isArray(data.dirs) ? data.dirs : []

  const head = h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0, margin: 0 } }, 'Quadlet'),
    h('div', { 'data-cm-dim': '' },
      supported
        ? 'systemd 管的容器定义。改完文件要「重新生成」才生效。'
        : '这台机还用不了 Quadlet。'),
    supported
      ? h('div', { 'data-cm-facts': '', style: { marginTop: '8px', justifyContent: 'flex-start' } },
        h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => act('reload') }, '重新生成 unit'),
        h('button', { 'data-cm-btn': '', disabled: busy, onClick: load }, busy ? '读…' : '刷新'))
      : h('div', { 'data-cm-hintbox': '', style: { marginTop: '8px' } }, data.reason || ''),
    h('div', { 'data-cm-dim': '', style: { marginTop: '6px' } }, '目录：' + dirs.join('  /  ')),
    supported
      ? null
      : h('details', { 'data-cm-dsec': '', style: { marginTop: '10px' } },
        h('summary', {}, 'Quadlet 文件长这样（Podman 4.4+ 才有生成器）'),
        h('pre', { 'data-cm-dout': '' }, QUADLET_SAMPLE)))

  if (!supported || items.length === 0) {
    return h('div', { 'data-cm-quadlet': '' },
      head,
      supported
        ? h('div', { 'data-cm-card': '' },
          h('div', { 'data-cm-dim': '' }, '这些目录里还没有 quadlet 文件。'))
        : null,
      error ? h('div', { 'data-cm-warn': '' }, error) : null)
  }

  return h('div', { 'data-cm-quadlet': '' },
    head,
    error ? h('div', { 'data-cm-warn': '' }, error) : null,
    h('div', { 'data-cm-card': '' },
      items.map(item => h('div', { key: item.path, 'data-cm-qrow': '' },
        h('span', { 'data-cm-dot': '', ...(item.state && item.state.activeState === 'active'
          ? { 'data-on': '' }
          : item.state && item.state.loadState === 'not-found' ? { 'data-bad': '' } : { 'data-off': '' }) }),
        h('div', { 'data-cm-grow': '' },
          h('div', { 'data-cm-qname': '' }, item.unit,
            h('span', { 'data-cm-dim': '', style: { marginLeft: '8px' } },
              item.state
                ? item.state.activeState + ' / ' + item.state.loadState
                : '状态问不到')),
          h('div', { 'data-cm-dim': '', 'data-cm-qmeta': '' },
            [item.file, item.image || '', item.pod ? 'pod ' + item.pod : '',
              item.publish && item.publish.length ? item.publish.join(' ') : '']
              .filter(Boolean).join(' · '))),
        supported
          ? h('span', { 'data-cm-facts': '' },
            h('button', { 'data-cm-btn': '', 'data-cm-compact': '', disabled: busy, onClick: () => act('start', item.unit) }, '启动'),
            h('button', { 'data-cm-btn': '', 'data-cm-compact': '', disabled: busy, onClick: () => act('stop', item.unit) }, '停止'))
          : null))))
}


export function ProjectsPane({ onOpenContainer, onPending }) {
  const [data, setData] = React.useState(null)
  const [runtime, setRuntime] = React.useState(null)
  const [error, setError] = React.useState(null)
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [toast, setToast] = React.useState(null)
  const [selected, setSelected] = React.useState(null)
  const [detail, setDetail] = React.useState(null)
  const [tab, setTab] = React.useState('services')
  const [rootDraft, setRootDraft] = React.useState('')
  const [portTarget, setPortTarget] = React.useState(null)
  const [recreateTarget, setRecreateTarget] = React.useState('')
  const alive = React.useRef(true)
  const rootTouched = React.useRef(false)

  const refresh = React.useCallback(async () => {
    try {
      const list = await jget('/compose/projects')
      if (!alive.current) return
      setData(list)
      setError(null)
      if (!rootTouched.current) setRootDraft(list && list.layout ? (list.layout.root || '') : '')
    } catch (e) {
      if (!alive.current) return
      setError(e && e.message ? e.message : String(e))
    } finally {
      if (alive.current) setLoading(false)
    }
    try {
      const rt = await jget('/compose/runtime')
      if (alive.current) setRuntime(rt)
    } catch {
      if (alive.current) setRuntime(null)
    }
  }, [])

  React.useEffect(() => {
    alive.current = true
    refresh()
    let timer = null
    const tick = () => {
      timer = setTimeout(() => {
        if (document.hidden) {
          tick()
          return
        }
        refresh().then(tick, tick)
      }, COMPOSE_REFRESH_MS)
    }
    timer = setTimeout(tick, COMPOSE_REFRESH_MS)
    return () => {
      alive.current = false
      if (timer) clearTimeout(timer)
    }
  }, [refresh])

  React.useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(timer)
  }, [toast])

  const openProject = async (name) => {
    setSelected(name)
    setTab('services')
    setPortTarget(null)
    setDetail(null)
    try {
      const value = await jget('/compose/projects/' + encodeURIComponent(name))
      if (alive.current) setDetail(value)
    } catch (e) {
      if (alive.current) setToast({ bad: true, text: '读项目详情失败：' + (e && e.message ? e.message : String(e)) })
    }
  }

  const reloadDetail = async (name) => {
    const target = name || selected
    if (!target) return
    try {
      const value = await jget('/compose/projects/' + encodeURIComponent(target))
      if (alive.current) setDetail(value)
    } catch {
      // 详情刷失败不打断页面，下次轮询会补上
    }
  }

  async function act(promise, successText) {
    setBusy(true)
    try {
      const result = await promise
      if (result && result.status === 'pending') {
        setToast('已挂起，在下面「待确认」里点一次才执行：' + (result.message || result.summary || ''))
        if (onPending) onPending()
      } else if (result && result.ok === false) {
        setToast({ bad: true, text: (result.message || '没成功') + (result.hint ? ' ' + result.hint : '') })
      } else if (successText) {
        setToast(successText)
      }
      await refresh()
      await reloadDetail()
      return result
    } catch (e) {
      setToast({ bad: true, text: e && e.message ? e.message : String(e) })
      return null
    } finally {
      setBusy(false)
    }
  }

  async function saveRoot() {
    const value = rootDraft.trim()
    if (!value) return
    setBusy(true)
    try {
      const saved = await jpost('/config', { compose: { root: value } })
      rootTouched.current = false
      setToast('根目录已保存：' + value + '（podman/ 与 lxc/ 会在下面自动出现）')
      if (saved && saved.layout && saved.layout.problem) {
        setToast({ bad: true, text: '目录建不了：' + (saved.layout.problem.detail || '') + (saved.layout.problem.hint ? ' — ' + saved.layout.problem.hint : '') })
      }
      await refresh()
    } catch (e) {
      setToast({ bad: true, text: e && e.message ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  function projectName(project) {
    return project && (project.name || project.projectName) || ''
  }

  function projectPorts(project) {
    const ports = []
    for (const service of project.services || []) {
      for (const port of service.expectedPorts || []) {
        if (port && port.raw) ports.push(port.raw)
      }
    }
    return ports
  }

  /* ── 左侧：根目录 + 项目列表 ── */
  const projects = data && Array.isArray(data.projects) ? data.projects : []
  const orphans = data && Array.isArray(data.orphans) ? data.orphans : []

  const leftChildren = []
  leftChildren.push(h('div', { key: 'root', 'data-cm-search': '', style: { display: 'flex', gap: '6px' } },
    h('input', {
      key: 'root-input',
      placeholder: '容器根目录（如 /opt/dsh-container）',
      value: rootDraft,
      onChange: event => { rootTouched.current = true; setRootDraft(event.target.value) },
      onKeyDown: event => { if (event.key === 'Enter') saveRoot() },
    }),
    h('button', {
      key: 'root-save',
      'data-cm-btn': '',
      disabled: busy || !rootDraft.trim(),
      onClick: saveRoot,
    }, '存')))

  if (selected && detail) {
    leftChildren.push(h('div', { key: 'back', 'data-cm-search': '', style: { display: 'flex', gap: '6px' } },
      h('button', { key: 'back-btn', 'data-cm-btn': '', onClick: () => { setSelected(null); setDetail(null); setTab('services') } }, '← 全部项目')))
  }

  const rows = []
  for (const project of projects) {
    const name = projectName(project)
    const running = project.counts ? project.counts.running : 0
    const total = project.counts ? project.counts.total : 0
    const ports = projectPorts(project)
    rows.push(h('button', {
      key: 'p-' + name,
      'data-cm-projcard': '',
      ...(selected === name ? { 'data-on': '' } : {}),
      onClick: () => openProject(name),
    },
      h('div', { 'data-cm-line': '' },
        h(Dot, { tone: project.broken ? 'warn' : (running > 0 ? 'on' : 'off') }),
        h('strong', null, name),
        h('div', { 'data-cm-grow': '' }),
        h('span', {
          'data-cm-tag': '',
          ...(project.broken ? { 'data-bad': '' } : running > 0 ? { 'data-ok': '' } : {}),
        }, project.broken ? '读不了' : (running + '/' + total))),
      h('div', { key: 'meta', 'data-cm-dim': '', style: { marginTop: '4px', fontSize: 'var(--cm-f-xs)' } },
        project.broken
          ? (project.problem || 'compose 文件有问题')
          : [project.fileName, project.stale ? '文件比容器新' : null].filter(Boolean).join(' · ')),
      ports.length > 0
        ? h('div', { key: 'ports', 'data-cm-dim': '', style: { marginTop: '2px', fontSize: 'var(--cm-f-xs)', wordBreak: 'break-all' } },
          ports.slice(0, 5).join('  ') + (ports.length > 5 ? '  …' : ''))
        : null))
  }
  if (rows.length === 0) {
    rows.push(h('div', { key: 'no-project', 'data-cm-hintbox': '' },
      loading ? '读取中…' : '这个目录下还没有 compose 项目。建一个子目录，把 docker-compose.yml 放进去就会出现在这里。'))
  }
  leftChildren.push(h('div', { key: 'scroll', 'data-cm-scroll': '' }, ...rows))

  if (orphans.length > 0) {
    leftChildren.push(h('div', { key: 'orphans', 'data-cm-group': '', style: { borderTop: '1px solid var(--cm-line)' } },
      h('div', { 'data-cm-ghead': '' }, '未分组容器'),
      h('div', { 'data-cm-dim': '', style: { padding: '0 6px 6px', fontSize: 'var(--cm-f-xs)' } },
        orphans.length + ' 个容器不属于任何项目（手工 podman run 的）。'),
      ...orphans.slice(0, 8).map(item => h('div', {
        key: 'o-' + item.name,
        'data-cm-row': '',
        onClick: () => onOpenContainer && onOpenContainer(item.nodeId, item.name),
      },
        h(Dot, { tone: item.running ? 'on' : 'off' }),
        h('div', { 'data-cm-rmain': '' },
          h('div', { 'data-cm-rname': '' }, item.name),
          h('div', { 'data-cm-rmeta': '' }, [item.state, item.image].filter(Boolean).join(' · ')))))))
  }

  const left = h('div', { key: 'left', 'data-cm-list': '' }, ...leftChildren)

  /* ── 右侧 ── */
  function emptyState() {
    return h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '项目'),
      h('div', { 'data-cm-dim': '' },
        projects.length === 0
          ? '还没有项目。基础目录下的每个一级子目录，只要里面有 compose 文件，就会成为一个项目。'
          : '从左边选一个项目，看它的服务、端口和 YAML。'),
      h('div', { 'data-cm-hintbox': '' },
        '一个目录一个项目：compose.yaml / compose.yml / docker-compose.yaml / docker-compose.yml 都认，优先取第一个匹配。'))
  }

  function runtimeCard() {
    if (!runtime) return null
    if (runtime.ready) return null
    return h('div', { 'data-cm-card': '', style: { borderColor: 'color-mix(in srgb,var(--cm-warn) 50%,transparent)' } },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, 'podman-compose 还没就绪'),
      h('div', { 'data-cm-dim': '' }, runtime.hint || '需要在本机建一个 venv 并装上 podman-compose。'),
      h('div', { 'data-cm-line': '', style: { marginTop: '8px' } },
        h('button', {
          'data-cm-btn': '',
          'data-primary': '',
          disabled: busy,
          onClick: () => act(jpost('/compose/runtime/install'), '装好了'),
        }, '一键安装'),
        h('span', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } },
          '会建 ' + (runtime.venv || 'venv') + ' 并装 podman-compose ' + (runtime.expected || '') + '，要联网，可能几分钟。')))
  }

  function detailView() {
    if (!selected) return emptyState()
    if (!detail) return h('div', { 'data-cm-empty': '' }, '读取中…')
    const name = projectName(detail)
    const counts = detail.counts || { running: 0, total: 0 }
    return h('div', null,
      h('div', { 'data-cm-card': '' },
        h('div', { 'data-cm-line': '' },
          h(Dot, { tone: counts.running > 0 ? 'on' : 'off' }),
          h('strong', { style: { fontSize: 'var(--cm-f-lg)' } }, name),
          h('span', { 'data-cm-dim': '' }, counts.running + '/' + counts.total + ' 个服务在跑'),
          h('div', { 'data-cm-grow': '' }),
          h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy, onClick: () => act(jpost('/compose/projects/' + encodeURIComponent(name) + '/up'), '已启动') }, '启动'),
          h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => act(jpost('/compose/projects/' + encodeURIComponent(name) + '/restart'), '已重启') }, '重启'),
          h('button', { 'data-cm-btn': '', 'data-danger': '', disabled: busy, onClick: () => act(jpost('/compose/projects/' + encodeURIComponent(name) + '/down'), '已停止') }, '停止'),
          h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => act(jpost('/compose/projects/' + encodeURIComponent(name) + '/adopt'), '已接管') }, '接管现有容器')),
        h('div', { 'data-cm-hintbox': '' },
          '文件：' + (detail.file || '') + (detail.stale ? '（比容器新，改完记得重建）' : '')),
        detail.unsupported && detail.unsupported.length > 0
          ? h('div', { 'data-cm-warn': '', style: { marginTop: '6px' } },
            '这些键本插件还不支持：' + detail.unsupported.map(item => (item.service ? item.service + '.' : '') + item.key).join('、'))
          : null),
      h('div', { 'data-cm-tabs': '', style: { paddingLeft: 0 } },
        ...['services', 'yaml', 'logs'].map(key => h('button', {
          key,
          'data-cm-tab': '',
          ...(tab === key ? { 'data-on': '' } : {}),
          onClick: () => setTab(key),
        }, key === 'services' ? '服务' : key === 'yaml' ? 'YAML' : '日志'))),
      tab === 'yaml'
        ? h(YamlEditor, { key: 'yaml:' + name, projectName: name, onSaved: () => { reloadDetail(name); refresh() } })
        : tab === 'logs'
          ? h(ProjectLogs, { key: 'logs:' + name, projectName: name, services: (detail.services || []).map(item => item.name) })
          : servicesView(detail, name))
  }

  function servicesView(project, name) {
    const services = project.services || []
    if (services.length === 0) return h('div', { 'data-cm-empty': '' }, '这个 compose 文件里没有服务。')
    return h('div', null,
      h('div', { 'data-cm-card': '' },
        h('table', { 'data-cm-table': '' },
          h('thead', null, h('tr', null,
            h('th', null, '服务'), h('th', null, '镜像'), h('th', null, '状态'), h('th', null, '端口'), h('th', null, ''))),
          h('tbody', null, ...services.map(service => h('tr', { key: service.name },
            h('td', null, service.name),
            h('td', { 'data-cm-dim': '' }, service.image || '—'),
            h('td', null, h('span', {
              'data-cm-tag': '',
              ...(service.state === 'running' ? { 'data-ok': '' } : service.state === 'missing' ? { 'data-bad': '' } : {}),
            }, service.state)),
            h('td', null, (service.expectedPorts || []).map(port => port.raw).join(', ') || '—'),
            h('td', null, h('span', { 'data-cm-facts': '' },
              h('button', {
                'data-cm-btn': '',
                'data-cm-compact': '',
                disabled: busy,
                onClick: () => setPortTarget(portTarget === service.name ? null : service.name),
              }, '改端口'),
              project.rollbacks && project.rollbacks[name + '/' + service.name]
                ? h('button', {
                  'data-cm-btn': '',
                  'data-cm-compact': '',
                  disabled: busy,
                  title: '回滚到上次拉新重建前的镜像',
                  onClick: () => act(
                    jpost('/compose/projects/' + encodeURIComponent(name) + '/services/' + encodeURIComponent(service.name) + '/rollback'),
                    '已回滚 ' + service.name,
                  ),
                }, '回滚')
                : null,
              recreateTarget === service.name
                ? h('span', { 'data-cm-facts': '' },
                  h('button', {
                    'data-cm-btn': '',
                    'data-cm-compact': '',
                    'data-danger': '',
                    disabled: busy,
                    onClick: () => act(
                      jpost('/compose/projects/' + encodeURIComponent(name) + '/services/' + encodeURIComponent(service.name) + '/recreate'),
                      '已重建 ' + service.name,
                    ).then(() => setRecreateTarget('')),
                  }, '确认重建'),
                  h('button', { 'data-cm-btn': '', 'data-cm-compact': '', disabled: busy, onClick: () => setRecreateTarget('') }, '算了'))
                : h('button', {
                  'data-cm-btn': '',
                  'data-cm-compact': '',
                  disabled: busy,
                  title: '先 pull 这个服务的镜像，再只重建它（别的服务不动）',
                  onClick: () => setRecreateTarget(service.name),
                }, '拉新重建')))))))),
      portTarget
        ? h(PortEditor, {
          key: 'ports:' + name + ':' + portTarget,
          projectName: name,
          service: services.find(item => item.name === portTarget) || { name: portTarget, expectedPorts: [] },
          onDone: () => { setPortTarget(null); reloadDetail(name); refresh() },
        })
        : null)
  }

  const right = h('div', { key: 'right', 'data-cm-detail': '', style: { flex: '1' } },
    h('div', { 'data-cm-dbody': '' },
      error
        ? h('div', { 'data-cm-card': '' },
          h('div', { 'data-cm-warn': '' }, '读不到项目：' + error),
          h('div', { 'data-cm-hintbox': '' }, '根目录没配或不可用时先在上面填一个。'))
        : h('div', null, h('div', { key: 'runtime', style: { display: 'contents' } }, runtimeCard()), h('div', { key: 'main', style: { display: 'contents' } }, detailView()))))

  const toastView = toast
    ? h('div', { key: 'toast', 'data-cm-toast': '', ...(toast && toast.bad ? { 'data-bad': '' } : {}) }, toast && toast.text ? t(toast.text) : t(String(toast)))
    : null

  return h('div', { 'data-cm-body': '', style: { flex: '1', minHeight: '0' } },
    left,
    right,
    toastView)
}

/* 端口编辑：一行一个，法子和 compose 的短语法一致。 */
function PortEditor({ projectName, service, onDone }) {
  const current = (service.expectedPorts || []).map(port => port.raw).join('\n')
  const [text, setText] = React.useState(current)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState(null)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const ports = text.split('\n').map(line => line.trim()).filter(Boolean)
      const result = await jpost('/compose/projects/' + encodeURIComponent(projectName) + '/services/' + encodeURIComponent(service.name) + '/ports', { ports })
      if (onDone) onDone(result)
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '改 ' + service.name + ' 的端口'),
    h('div', { 'data-cm-dim': '', style: { marginBottom: '6px' } },
      '一行一个：宿主:容器，例如 8080:80；只写容器端口就表示随机映射；末尾加 /udp 走 UDP。'),
    h('textarea', {
      'data-cm-editor': '',
      style: { minHeight: '90px' },
      value: text,
      placeholder: '8080:80\n127.0.0.1:9000:9000/udp',
      onChange: event => setText(event.target.value),
    }),
    error ? h('div', { 'data-cm-warn': '', style: { marginTop: '6px' } }, error) : null,
    h('div', { 'data-cm-line': '', style: { marginTop: '8px' } },
      h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy, onClick: save }, busy ? '保存中…' : '写回 compose 文件'),
      h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => onDone && onDone(null) }, '取消'),
      h('span', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } }, '写之前会备份，写之后要「重启」才生效。')))
}

/* YAML 编辑器：先读原文，保存时后端会先校验再落盘。 */
function YamlEditor({ projectName, onSaved }) {
  const [text, setText] = React.useState('')
  const [original, setOriginal] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState(null)
  const [note, setNote] = React.useState(null)
  const [loading, setLoading] = React.useState(true)

  React.useEffect(() => {
    let alive = true
    jget('/compose/projects/' + encodeURIComponent(projectName) + '/yaml')
      .then(value => {
        if (!alive) return
        setText(value.text || '')
        setOriginal(value.text || '')
        setNote('文件：' + value.file + '（备份 ' + (value.backups || []).length + ' 份）')
      })
      .catch(e => { if (alive) setError(e && e.message ? e.message : String(e)) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [projectName])

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await jpost('/compose/projects/' + encodeURIComponent(projectName) + '/yaml', { text })
      setOriginal(text)
      setNote('已写回，旧文件有备份。')
      if (onSaved) onSaved()
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return h('div', { 'data-cm-empty': '' }, '读取中…')
  const dirty = text !== original
  return h('div', null,
    h('div', { 'data-cm-line': '' },
      h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy || !dirty, onClick: save }, busy ? '保存中…' : '保存'),
      h('button', { 'data-cm-btn': '', disabled: busy || !dirty, onClick: () => setText(original) }, '还原'),
      h('span', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } }, dirty ? '有未保存的改动' : '没有改动'),
      h('div', { 'data-cm-grow': '' }),
      h('span', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } }, note || '')),
    error ? h('div', { 'data-cm-warn': '', style: { marginTop: '8px' } }, error) : null,
    h('textarea', {
      'data-cm-editor': '',
      spellCheck: false,
      value: text,
      onChange: event => setText(event.target.value),
    }),
    h('div', { 'data-cm-hintbox': '' },
      '保存时会先解析一遍：写坏了会报第几行第几列，文件不动。注释和别的服务都保留。'))
}

/* 项目日志：一次拉一个服务，不 follow。 */
function ProjectLogs({ projectName, services }) {
  const [service, setService] = React.useState('')
  const [text, setText] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState(null)

  const load = React.useCallback(async (target) => {
    setBusy(true)
    setError(null)
    try {
      const query = '/compose/projects/' + encodeURIComponent(projectName) + '/logs?tail=300' + (target ? '&service=' + encodeURIComponent(target) : '')
      const value = await jget(query)
      setText(value.text || '（没有输出）')
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
      setText('')
    } finally {
      setBusy(false)
    }
  }, [projectName])

  React.useEffect(() => { load('') }, [load])

  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-line': '', style: { marginBottom: '8px' } },
      h('select', {
        'data-cm-input': '',
        value: service,
        onChange: event => { setService(event.target.value); load(event.target.value) },
      },
        h('option', { value: '' }, '全部服务'),
        ...(services || []).map(name => h('option', { key: name, value: name }, name))),
      h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => load(service) }, busy ? '读取中…' : '刷新'),
      h('span', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } }, '最近 300 行。')),
    error ? h('div', { 'data-cm-warn': '' }, error) : null,
    h('pre', { 'data-cm-logbox': '' }, text))
}


/* ───────────────────── 镜像 / 卷 ───────────────────── */

/** 从 bond.options 字符串里抠一个键（mode=active-backup,miimon=100）。 */
export function ImagesPane({ nodeId, onToast, onPending }) {
  const [items, setItems] = React.useState([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  const [reference, setReference] = React.useState('')
  const [confirmTarget, setConfirmTarget] = React.useState(null)
  const [searching, setSearching] = React.useState(false)
  const [found, setFound] = React.useState(null)
  const [updates, setUpdates] = React.useState(null)
  const [checking, setChecking] = React.useState(false)
  const [registryHost, setRegistryHost] = React.useState('')
  const [registryUser, setRegistryUser] = React.useState('')
  const [registryPass, setRegistryPass] = React.useState('')

  const load = React.useCallback(async () => {
    if (!nodeId) {
      setLoading(false)
      return
    }
    try {
      const value = await jget('/images?node=' + encodeURIComponent(nodeId))
      setItems(Array.isArray(value) ? value : [])
      setError(null)
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [nodeId])

  React.useEffect(() => { load() }, [load])

  async function loginRegistry() {
    if (!registryHost.trim() || !registryUser.trim() || !registryPass) return
    setBusy(true)
    try {
      await jpost('/registry/login', { node: nodeId, registry: registryHost.trim(), username: registryUser.trim(), password: registryPass })
      setRegistryPass('')
      onToast && onToast('registry 登录成功')
    } catch (e) {
      onToast && onToast({ bad: true, text: '登录失败：' + (e && e.message ? e.message : String(e)) })
    } finally {
      setBusy(false)
    }
  }

  async function pull() {
    const name = reference.trim()
    if (!name) return
    setBusy(true)
    try {
      await jpost('/images/pull', { node: nodeId, reference: name })
      onToast && onToast('已拉取 ' + name)
      setReference('')
      await load()
    } catch (e) {
      onToast && onToast({ bad: true, text: '拉取失败：' + (e && e.message ? e.message : String(e)) })
    } finally {
      setBusy(false)
    }
  }

  /** 查更新：只比 digest。没装 skopeo 就是 unknown，不给假的「已是最新」。 */
  async function checkUpdates() {
    setChecking(true)
    try {
      const value = await jget('/image-updates?node=' + encodeURIComponent(nodeId) + '&limit=12')
      const map = {}
      for (const row of (value && value.items) || []) map[row.reference] = row
      setUpdates({ map, summary: value })
    } catch (e) {
      setUpdates({ map: {}, summary: { ok: false, reason: e && e.message ? e.message : String(e) } })
    } finally {
      setChecking(false)
    }
  }

  const updateOf = item => (updates && updates.map ? updates.map[item.reference] : null)
  const UPDATE_LABEL = { current: '最新', stale: '有新版', unknown: '比不了' }
  const UPDATE_TONE = { current: 'on', stale: 'warn', unknown: 'off' }

  /** 去 Docker Hub 搜一下：不通就直说，别挡着直接填名字拉取。 */
  async function search() {
    const keyword = reference.trim()
    if (!keyword) { onToast && onToast({ bad: true, text: '先填个关键词，比如 nginx。' }); return }
    setSearching(true)
    try {
      const value = await jget('/images/search?q=' + encodeURIComponent(keyword))
      setFound(value && typeof value === 'object' ? value : { ok: false, results: [], reason: '返回格式不对。' })
    } catch (e) {
      setFound({ ok: false, results: [], reason: e && e.message ? e.message : String(e) })
    } finally {
      setSearching(false)
    }
  }

  async function remove(name) {
    setBusy(true)
    try {
      const result = await jpost('/images/delete', { node: nodeId, reference: name })
      if (result && result.status === 'pending') {
        onToast && onToast('已挂起，在下面「待确认」里点确认：' + (result.summary || ''))
        if (onPending) onPending()
      } else {
        onToast && onToast('已删除 ' + name)
      }
      setConfirmTarget(null)
      await load()
    } catch (e) {
      onToast && onToast({ bad: true, text: '删除失败：' + (e && e.message ? e.message : String(e)) })
    } finally {
      setBusy(false)
    }
  }

  const searchItems = found && found.ok
    ? found.results.map(row => h('button', {
      key: row.name,
      'data-cm-btn': '',
      style: { justifyContent: 'flex-start', textAlign: 'left', fontFamily: 'ui-monospace,Menlo,Consolas,monospace', fontSize: 'var(--cm-f-xs)' },
      onClick: () => { setReference(row.name); setFound(null) },
    }, row.name + (row.official ? '  ★官方' : '') + (row.pulls ? '  ' + row.pulls + ' pulls' : '') +
      (row.description ? '  — ' + row.description.slice(0, 40) : '')))
    : []
  const searchView = !found
    ? null
    : !found.ok
      ? h('div', { 'data-cm-warn': '' }, '搜不了：' + (found.reason || '未知原因'))
      : searchItems.length === 0
        ? h('div', { 'data-cm-dim': '' }, 'Docker Hub 上没搜到「' + reference.trim() + '」。')
        : h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } },
          '点一个填进上面的框：',
          h('div', { style: { marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '2px' } }, ...searchItems))

  if (!nodeId) return h('div', { 'data-cm-empty': '' }, '没有可用的 Podman 节点。')

  return h('div', null,
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '拉取镜像'),
      h('div', { 'data-cm-line': '' },
        h('input', {
          'data-cm-input': '',
          style: { flex: '1', minWidth: '220px' },
          placeholder: 'docker.io/library/alpine:latest',
          value: reference,
          onChange: event => setReference(event.target.value),
          onKeyDown: event => { if (event.key === 'Enter') pull() },
        }),
        h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy || !reference.trim(), onClick: pull }, busy ? '处理中…' : '拉取'),
        h('button', { 'data-cm-btn': '', disabled: searching || !reference.trim(), onClick: search }, searching ? '搜…' : '搜一下')),
      h('div', { 'data-cm-hintbox': '' }, '镜像名要带 registry 或本地能解析到；拉取会走网络，慢的话多等一会。「搜一下」是去 Docker Hub 按关键词找，不通也不挡你直接填名字。'),
      searchView ? h('div', { style: { marginTop: '8px' } }, searchView) : null),
    h('details', { 'data-cm-card': '' },
      h('summary', null, '登录私有 registry'),
      h('div', { 'data-cm-formrow': '', style: { marginTop: '8px' } },
        h('input', { 'data-cm-input': '', placeholder: 'registry.example.com', value: registryHost, onChange: event => setRegistryHost(event.target.value) }),
        h('input', { 'data-cm-input': '', placeholder: '用户名', value: registryUser, onChange: event => setRegistryUser(event.target.value) }),
        h('input', { 'data-cm-input': '', type: 'password', placeholder: '密码', value: registryPass, onChange: event => setRegistryPass(event.target.value) }),
        h('button', { 'data-cm-btn': '', disabled: busy || !registryHost.trim() || !registryUser.trim() || !registryPass, onClick: loginRegistry }, '登录')),
      h('div', { 'data-cm-dim': '' }, '密码直接交给 podman login --password-stdin，不写入插件配置、审计或会话。')),
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-line': '', style: { marginBottom: '8px' } },
        h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '镜像（' + items.length + '）'),
        h('div', { 'data-cm-grow': '' }),
        h('button', { 'data-cm-btn': '', disabled: busy, onClick: load }, '刷新'),
        h('button', { 'data-cm-btn': '', disabled: checking, onClick: checkUpdates }, checking ? '问仓库…' : '查更新')),
      updates && updates.summary && updates.summary.items
        ? h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)', marginBottom: '6px' } },
          '查了 ' + updates.summary.checked + ' 个镜像，' + updates.summary.stale + ' 个有新版' +
          (updates.summary.skipped > 0 ? '，还有 ' + updates.summary.skipped + ' 个这轮没查（一次最多 12 个）' : '') +
          (updates.summary.unknown > 0 ? '，' + updates.summary.unknown + ' 个比不了' : '') + '。' +
          (updates.summary.hasSkopeo ? '' : ' 本机没装 skopeo，远端 digest 问不到 —— 装上才能真的比。'))
        : null,
      error ? h('div', { 'data-cm-warn': '' }, error) : null,
      loading
        ? h('div', { 'data-cm-empty': '' }, '读取中…')
        : items.length === 0
          ? h('div', { 'data-cm-empty': '' }, '还没有镜像。')
          : h('table', { 'data-cm-table': '' },
            h('thead', null, h('tr', null,
              h('th', null, '镜像'), h('th', null, '标签'), h('th', null, '大小'), h('th', null, '创建'),
              h('th', null, '更新'), h('th', null, ''))),
            h('tbody', null, ...items.map(item => h('tr', { key: item.reference },
              h('td', null, item.repository),
              h('td', { 'data-cm-dim': '' }, item.tag),
              h('td', null, item.size != null ? formatBytesShort(item.size) : '—'),
              h('td', { 'data-cm-dim': '' }, item.created ? String(item.created).replace('T', ' ').slice(0, 19) : '—'),
              h('td', null, updateOf(item)
                ? h('span', { 'data-cm-facts': '', title: updateOf(item).reason || '' },
                  h(Dot, { tone: UPDATE_TONE[updateOf(item).state] || 'off' }),
                  UPDATE_LABEL[updateOf(item).state] || updateOf(item).state)
                : h('span', { 'data-cm-dim': '' }, '—')),
              h('td', null, h('button', {
                'data-cm-btn': '',
                'data-danger': '',
                disabled: busy,
                onClick: () => setConfirmTarget(item.reference),
              }, '删除')))))),
      confirmTarget
        ? h('div', { 'data-cm-warn': '', style: { marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
          h('span', null, '删除镜像 ' + confirmTarget + '？还有容器在用它时会失败。确认后还要在下面「待确认」点一次。'),
          h('button', { 'data-cm-btn': '', 'data-danger': '', disabled: busy, onClick: () => remove(confirmTarget) }, '确认删除'),
          h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => setConfirmTarget(null) }, '算了'))
        : null))
}


export function VolumesPane({ nodeId, onToast, onPending }) {
  const [items, setItems] = React.useState([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  const [confirmTarget, setConfirmTarget] = React.useState(null)

  const load = React.useCallback(async () => {
    if (!nodeId) {
      setLoading(false)
      return
    }
    try {
      const value = await jget('/volumes?node=' + encodeURIComponent(nodeId))
      setItems(Array.isArray(value) ? value : [])
      setError(null)
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [nodeId])

  React.useEffect(() => { load() }, [load])

  async function backup(name) {
    const dir = window.prompt('备份目录（绝对路径）', '')
    if (!dir) return
    setBusy(true)
    try {
      const result = await jpost('/volumes/backup', { node: nodeId, name, dir })
      onToast && onToast(result && result.message ? result.message : '卷备份已入队')
    } catch (e) {
      onToast && onToast({ bad: true, text: '备份失败：' + (e && e.message ? e.message : String(e)) })
    } finally {
      setBusy(false)
    }
  }

  async function restore(name) {
    const file = window.prompt('要恢复的归档绝对路径')
    if (!file) return
    setBusy(true)
    try {
      const result = await jpost('/volumes/restore', { node: nodeId, name, file })
      if (result && result.status === 'pending') {
        onToast && onToast('恢复已挂起，去待确认里点确认')
        if (onPending) onPending()
      } else {
        onToast && onToast(result && result.message ? result.message : '卷恢复已入队')
      }
    } catch (e) {
      onToast && onToast({ bad: true, text: '恢复失败：' + (e && e.message ? e.message : String(e)) })
    } finally {
      setBusy(false)
    }
  }

  async function remove(name) {
    setBusy(true)
    try {
      const result = await jpost('/volumes/delete', { node: nodeId, name })
      if (result && result.status === 'pending') {
        onToast && onToast('已挂起，在下面「待确认」里点确认：' + (result.summary || ''))
        if (onPending) onPending()
      } else {
        onToast && onToast('已删除卷 ' + name)
      }
      setConfirmTarget(null)
      await load()
    } catch (e) {
      onToast && onToast({ bad: true, text: '删除失败：' + (e && e.message ? e.message : String(e)) })
    } finally {
      setBusy(false)
    }
  }

  if (!nodeId) return h('div', { 'data-cm-empty': '' }, '没有可用的 Podman 节点。')

  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-line': '', style: { marginBottom: '8px' } },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '卷（' + items.length + '）'),
      h('div', { 'data-cm-grow': '' }),
      h('button', { 'data-cm-btn': '', disabled: busy, onClick: load }, '刷新')),
    h('div', { 'data-cm-hintbox': '', style: { marginBottom: '8px' } },
      'compose 项目里的「命名卷」会出现在这里；bind mount 用的是宿主目录，不在这。'),
    error ? h('div', { 'data-cm-warn': '' }, error) : null,
    loading
      ? h('div', { 'data-cm-empty': '' }, '读取中…')
      : items.length === 0
        ? h('div', { 'data-cm-empty': '' }, '还没有卷。')
        : h('table', { 'data-cm-table': '' },
          h('thead', null, h('tr', null,
            h('th', null, '名字'), h('th', null, '驱动'), h('th', null, '挂载点'), h('th', null, ''))),
          h('tbody', null, ...items.map(item => h('tr', { key: item.name },
            h('td', null,
              item.name,
              item.anonymous ? h('span', { 'data-cm-tag': '', 'data-warn': '', style: { marginLeft: '6px' } }, '匿名') : null),
            h('td', { 'data-cm-dim': '' }, item.driver || '—'),
            h('td', { 'data-cm-dim': '', style: { wordBreak: 'break-all' } }, item.mountpoint || '—'),
            h('td', null, h('span', { 'data-cm-facts': '' },
              h('button', { 'data-cm-btn': '', 'data-cm-compact': '', disabled: busy, onClick: () => backup(item.name) }, '备份'),
              h('button', { 'data-cm-btn': '', 'data-cm-compact': '', disabled: busy, onClick: () => restore(item.name) }, '恢复'),
              h('button', {
                'data-cm-btn': '',
                'data-cm-compact': '',
                'data-danger': '',
                disabled: busy,
                onClick: () => setConfirmTarget(item.name),
              }, '删除'))))))),
    confirmTarget
      ? h('div', { 'data-cm-warn': '', style: { marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
        h('span', null, '删除卷 ' + confirmTarget + '？里面的数据会一起没，找不回来。'),
        h('button', { 'data-cm-btn': '', 'data-danger': '', disabled: busy, onClick: () => remove(confirmTarget) }, '确认删除'),
        h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => setConfirmTarget(null) }, '算了'))
      : null)
}

