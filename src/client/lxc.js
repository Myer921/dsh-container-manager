import React from 'react'
import { h, jget, jpost } from './runtime.js'
import { sizeText, clockText, stampName, formatBytesShort, copyText } from './format.js'
import { Dot, field, kv } from './ui.js'

/* ───────────────────── LXC：快照 / 挂载 ───────────────────── */

export function SnapshotsPane({ container, onToast }) {
  const [items, setItems] = React.useState([])
  const [note, setNote] = React.useState('')
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  const [comment, setComment] = React.useState('')
  const [confirmTarget, setConfirmTarget] = React.useState(null)

  const load = React.useCallback(async () => {
    try {
      const value = await jget('/containers/' + encodeURIComponent(container.nodeId) + '/' + encodeURIComponent(container.name) + '/snapshots')
      setItems(Array.isArray(value.snapshots) ? value.snapshots : [])
      setNote(value.note || '')
      setError(value.supported === false && value.detail ? value.detail : null)
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [container.nodeId, container.name])

  React.useEffect(() => { load() }, [load])

  async function act(op, snapshot, text) {
    setBusy(true)
    try {
      const result = await jpost('/containers/' + encodeURIComponent(container.nodeId) + '/' + encodeURIComponent(container.name) + '/snapshots', {
        op,
        snapshot,
        comment: comment.trim() || undefined,
      })
      const queued = noteJobResult(result)
      if (queued) {
        onToast && onToast(queued)
      } else if (result && result.status === 'pending') {
        onToast && onToast('已挂起，在下面「待确认」里点确认：' + (result.summary || ''))
      } else {
        onToast && onToast(text)
      }
      setConfirmTarget(null)
      await load()
    } catch (e) {
      onToast && onToast({ bad: true, text: (e && e.message ? e.message : String(e)) })
    } finally {
      setBusy(false)
    }
  }

  function snapshotsTable() {
    const rowsList = items.map((item) => {
      return h('tr', { key: item.name },
        h('td', null, item.name),
        h('td', { 'data-cm-dim': '', style: { wordBreak: 'break-all' } }, item.detail || '—'),
        h('td', null,
          h('div', { 'data-cm-line': '' },
            h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => setConfirmTarget({ op: 'restore', name: item.name }) }, '回滚'),
            h('button', { 'data-cm-btn': '', 'data-danger': '', disabled: busy, onClick: () => setConfirmTarget({ op: 'delete', name: item.name }) }, '删除'))))
    })
    return h('table', { 'data-cm-table': '' },
      h('thead', null, h('tr', null,
        h('th', null, '名字'),
        h('th', null, '信息'),
        h('th', null, ''))),
      h('tbody', null, ...rowsList))
  }

  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-line': '', style: { marginBottom: '8px' } },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '快照（' + items.length + '）'),
      h('div', { 'data-cm-grow': '' }),
      h('button', { 'data-cm-btn': '', disabled: busy, onClick: load }, '刷新')),
    note ? h('div', { 'data-cm-hintbox': '', style: { marginBottom: '8px' } }, note) : null,
    h('div', { 'data-cm-line': '', style: { marginBottom: '8px' } },
      h('input', {
        'data-cm-input': '',
        style: { flex: '1', minWidth: '180px' },
        placeholder: '快照备注（可选）',
        value: comment,
        onChange: event => setComment(event.target.value),
      }),
      h('button', {
        'data-cm-btn': '',
        'data-primary': '',
        disabled: busy,
        onClick: () => act('create', null, '已开始建快照'),
      }, '建快照')),
    error ? h('div', { 'data-cm-warn': '', style: { marginBottom: '8px' } }, error) : null,
    loading
      ? h('div', { 'data-cm-empty': '' }, '读取中…')
      : items.length === 0
        ? h('div', { 'data-cm-empty': '' }, '还没有快照。')
        : snapshotsTable(),
    confirmTarget
      ? h('div', { 'data-cm-warn': '', style: { marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
        h('span', null, confirmTarget.op === 'restore'
          ? '回滚到 ' + confirmTarget.name + '？当前 rootfs 会被覆盖，容器会被停掉。'
          : '删除快照 ' + confirmTarget.name + '？'),
        h('button', {
          'data-cm-btn': '',
          'data-danger': '',
          disabled: busy,
          onClick: () => act(confirmTarget.op, confirmTarget.name, confirmTarget.op === 'restore' ? '已回滚' : '已删除'),
        }, '确认'),
        h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => setConfirmTarget(null) }, '算了'))
      : null)
}

export function LxcCloneCard({ container, onToast }) {
  const [name, setName] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState(null)
  const suggestion = container.name + '-copy'

  async function run() {
    const target = (name.trim() || suggestion)
    setBusy(true)
    setError(null)
    try {
      const result = await jpost('/containers/' + encodeURIComponent(container.nodeId) + '/' + encodeURIComponent(container.name) + '/clone', { newName: target })
      const queued = noteJobResult(result)
      onToast && onToast(queued || ('已克隆成 ' + (result && result.name ? result.name : target)))
      setName('')
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '克隆'),
    h('div', { 'data-cm-dim': '', style: { marginBottom: '8px' } },
      '整份复制 rootfs 成一个新容器（停止状态）。源容器得先停掉；ext4 上很占磁盘。'),
    error ? h('div', { 'data-cm-warn': '', style: { marginBottom: '8px' } }, error) : null,
    h('div', { 'data-cm-line': '' },
      h('input', {
        'data-cm-input': '',
        style: { flex: '1', minWidth: '160px' },
        placeholder: suggestion,
        value: name,
        onChange: event => setName(event.target.value),
      }),
      h('button', { 'data-cm-btn': '', disabled: busy, onClick: run }, busy ? '克隆中…' : '克隆')))
}

export function MountsPane({ container, onToast }) {
  const [text, setText] = React.useState('')
  const [original, setOriginal] = React.useState('')
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState(null)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    let alive = true
    jget('/containers/' + encodeURIComponent(container.nodeId) + '/' + encodeURIComponent(container.name) + '/mounts')
      .then((value) => {
        if (!alive) return
        const lines = (value.mounts || []).map(item => item.host + '  ' + item.target)
        setText(lines.join('\n'))
        setOriginal(lines.join('\n'))
      })
      .catch((e) => { if (alive) setError(e && e.message ? e.message : String(e)) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [container.nodeId, container.name])

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const mounts = text.split('\n').map(line => line.trim()).filter(Boolean).map((line) => {
        const parts = line.split(/\s+/)
        return { host: parts[0], target: parts[1] || parts[0] }
      })
      const result = await jpost('/containers/' + encodeURIComponent(container.nodeId) + '/' + encodeURIComponent(container.name) + '/mounts', { mounts })
      if (result && result.status === 'pending') {
        onToast && onToast('已挂起，在下面「待确认」里点确认：' + (result.summary || ''))
      } else {
        onToast && onToast('挂载点已写入 config')
        setOriginal(text)
      }
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return h('div', { 'data-cm-empty': '' }, '读取中…')
  const dirty = text !== original

  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-line': '', style: { marginBottom: '8px' } },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '挂载点'),
      h('div', { 'data-cm-grow': '' }),
      h('span', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } }, dirty ? '有未保存的改动' : '没有改动')),
    h('div', { 'data-cm-hintbox': '', style: { marginBottom: '8px' } },
      '一行一个：宿主路径 容器路径。写进 lxc.mount.entry，容器下次启动时生效。'),
    error ? h('div', { 'data-cm-warn': '', style: { marginBottom: '8px' } }, error) : null,
    h('textarea', {
      'data-cm-editor': '',
      style: { minHeight: '140px' },
      spellCheck: false,
      value: text,
      placeholder: '/srv/data  /data',
      onChange: event => setText(event.target.value),
    }),
    h('div', { 'data-cm-line': '', style: { marginTop: '8px' } },
      h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy || !dirty, onClick: save }, busy ? '保存中…' : '保存'),
      h('button', { 'data-cm-btn': '', disabled: busy || !dirty, onClick: () => setText(original) }, '还原')))
}


/* ── LXC 页：镜像缓存 ── */

export function LxcImagesPane({ nodeId, onToast, onPending }) {
  const [data, setData] = React.useState(null)
  const [error, setError] = React.useState(null)
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [confirmTarget, setConfirmTarget] = React.useState(null)

  const load = React.useCallback(async () => {
    if (!nodeId) {
      setLoading(false)
      return
    }
    try {
      const value = await jget('/images?node=' + encodeURIComponent(nodeId))
      // LXC 返回的是对象（不是 Podman 那种数组），形状不对就当空
      setData(value && typeof value === 'object' && !Array.isArray(value) ? value : { images: [], count: 0, total: 0 })
      setError(null)
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [nodeId])

  React.useEffect(() => { load() }, [load])

  async function remove(name) {
    setBusy(true)
    try {
      const result = await jpost('/images/delete', { node: nodeId, reference: name })
      onToast && onToast(result && result.status === 'pending'
        ? '已挂起，去下面「待确认」点确认才会真删。'
        : '已删除 ' + name)
      setConfirmTarget(null)
      onPending && onPending()
      await load()
    } catch (e) {
      onToast && onToast({ bad: true, text: '删除失败：' + (e && e.message ? e.message : String(e)) })
    } finally {
      setBusy(false)
    }
  }

  if (loading) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-dim': '' }, '读取中…'))
  if (error) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-warn': '' }, error))
  if (!nodeId) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-warn': '' }, '没有可用的 LXC 节点。'))

  const images = Array.isArray(data && data.images) ? data.images : []
  const root = (data && data.root) || ''
  const totalText = humanBytes(data && data.total) || '0'

  return h('div', null,
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '系统镜像缓存'),
      h('div', { 'data-cm-dim': '', style: { marginBottom: '8px' } },
        'dsh 建的 LXC 容器都从这里取系统镜像。第一次建某个发行版会下载一份存下来，之后就是秒级。'),
      h('div', { 'data-cm-dim': '', 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-xs)', marginBottom: '10px', wordBreak: 'break-all' } },
        root + '　共 ' + (data && data.count ? data.count : 0) + ' 份 / ' + totalText),
      images.length === 0
        ? h('div', { 'data-cm-dim': '' }, '还没有缓存。建一个 LXC 容器就会在这里落一份。')
        : h('div', null, images.map(item => h('div', {
          key: item.name,
          style: { padding: '8px 0', borderTop: '1px solid var(--cm-line)' },
        },
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
            h('strong', null, item.name),
            item.expired ? h('span', { 'data-cm-tag': '', 'data-warn': '' }, '已过期') : null,
            h('div', { 'data-cm-grow': '' }),
            h('span', { 'data-cm-dim': '', 'data-cm-mono': '' }, item.size || ''),
            confirmTarget === item.name
              ? h('button', { 'data-cm-btn': '', 'data-danger': '', disabled: busy, onClick: () => remove(item.name) },
                busy ? '删除中…' : '确认删')
              : h('button', { 'data-cm-btn': '', 'data-danger': '', disabled: busy, onClick: () => setConfirmTarget(item.name) }, '删除')),
          h('div', { 'data-cm-dim': '', 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-xs)', marginTop: '2px' } },
            [item.distro + ' ' + item.release + ' · ' + item.arch,
              item.expiry ? (item.expired ? '缓存已过期，下次建会重新下载' : '有效到 ' + new Date(item.expiry * 1000).toLocaleDateString()) : '',
              item.mtime ? '下载于 ' + new Date(item.mtime).toLocaleString() : ''].filter(Boolean).join('　')))))),
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '说明'),
      h('div', { 'data-cm-kv': '' },
        h('b', null, '放哪'),
        h('span', { 'data-cm-mono': '' }, root || '（未配置）'),
        h('b', null, '过期'),
        h('span', null, 'LXC 模板给每份缓存标了过期时间，到期后建容器会重新下载。'),
        h('b', null, '删除'),
        h('span', null, '删了下次建这个发行版要重新下一遍，所以走「待确认」。'))))
}

/* ── LXC 页：存储 ── */

export function LxcStoragePane({ nodeId, onToast }) {
  const [data, setData] = React.useState(null)
  const [error, setError] = React.useState(null)
  const [loading, setLoading] = React.useState(true)
  const [policy, setPolicy] = React.useState(null)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    let alive = true
    if (!nodeId) {
      setLoading(false)
      return () => { alive = false }
    }
    jget('/lxc/storage?node=' + encodeURIComponent(nodeId))
      .then(value => { if (alive) { setData(value); setPolicy(value.policy || null); setError(null) } })
      .catch(e => { if (alive) setError(e && e.message ? e.message : String(e)) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [nodeId])

  async function savePolicy() {
    if (!policy) return
    setBusy(true)
    try {
      const saved = await jpost('/lxc/storage/policy', policy)
      setPolicy(saved)
      onToast && onToast('LXC 默认存储配置已保存')
    } catch (e) {
      onToast && onToast({ bad: true, text: '保存失败：' + (e && e.message ? e.message : String(e)) })
    } finally {
      setBusy(false)
    }
  }

  if (loading) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-dim': '' }, '读取中…'))
  if (error) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-warn': '' }, error))
  if (!nodeId) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-warn': '' }, '没有可用的 LXC 节点。'))

  const disk = data && data.disk
  const images = (data && data.images) || { count: 0, size: '—' }
  const containers = Array.isArray(data && data.containers) ? data.containers : []
  // humanBytes 会四舍五入，formatBytesShort 只认整倍数（8589934593 会原样吐数字）
  const containersTotal = humanBytes(data && data.containersTotal) || '—'

  return h('div', null,
    policy ? h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '默认存储配置'),
      h('div', { 'data-cm-dim': '' }, '当前 helper 支持 loop 虚拟磁盘与 dir 目录后端；btrfs/zfs/lvm 要装对应工具后才会有秒级快照能力。'),
      h('div', { 'data-cm-formrow': '', style: { marginTop: '8px' } },
        h('label', { 'data-cm-dim': '' }, '新容器后端 ',
          h('select', {
            'data-cm-select': '',
            value: policy.backend,
            onChange: event => setPolicy({ ...policy, backend: event.target.value }),
          }, ...['loop', 'dir'].map(value => h('option', { key: value, value }, value)))),
        h('label', { 'data-cm-dim': '' }, 'loop 大小 ',
          h('input', {
            'data-cm-input': '', style: { width: '90px' }, value: policy.diskSize,
            disabled: policy.backend !== 'loop',
            onChange: event => setPolicy({ ...policy, diskSize: event.target.value.toUpperCase() }),
          })),
        h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy, onClick: savePolicy }, '保存默认值')),
      policy.backend === 'dir'
        ? h('div', { 'data-cm-hintbox': '' }, 'dir 后端直接使用宿主目录，磁盘大小设置不生效；空间由所在分区决定。')
        : null) : null,
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '占位'),
      h('div', { 'data-cm-kv': '' },
        h('b', null, '镜像缓存'),
        h('span', null, images.count + ' 份 / ' + (images.size || '—')),
        h('b', null, '容器磁盘'),
        h('span', null, containers.length + ' 个容器 / ' + containersTotal),
        h('b', null, '分区'),
        h('span', null, disk
          ? `${humanBytes(disk.used)} / ${humanBytes(disk.total)}（已用 ${disk.percent}%，剩 ${humanBytes(disk.free)}）`
          : '读不到'),
        h('b', null, '根目录'),
        h('span', { 'data-cm-mono': '' }, (data && data.root) || ''))) ,
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '每个容器的虚拟磁盘'),
      containers.length === 0
        ? h('div', { 'data-cm-dim': '' }, '还没有容器。')
        : h('div', null, containers.map(item => h('div', {
          key: item.name,
          style: { padding: '8px 0', borderTop: '1px solid var(--cm-line)' },
        },
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
            h('strong', null, item.name),
            h('div', { 'data-cm-grow': '' }),
            h('span', { 'data-cm-mono': '', 'data-cm-dim': '' }, item.size || humanBytes(item.bytes))),
          h('div', { 'data-cm-dim': '', 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-xs)', marginTop: '2px' } },
            (item.disks || []).map(entry => entry.file + ' ' + entry.size).join('　')))))))
}

/**
 * LXC 备份：导出 / 导入 / 归档管理。
 *
 * 这里要老实交代一件事故级的事：ext4 + loop 后端上，导出的是一整份 rootfs，
 * 一个 8G 容器就是 8G 归档。所以页面顶部先把这件事写出来，别让人以为「点一下很便宜」。
 */
export function LxcBackupPane({ nodeId, containers, onToast, onPending }) {
  const [items, setItems] = React.useState([])
  const [dir, setDir] = React.useState('')
  const [error, setError] = React.useState(null)
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [pick, setPick] = React.useState('')
  const [instanceOnly, setInstanceOnly] = React.useState(true)
  const [importFile, setImportFile] = React.useState('')
  const [importName, setImportName] = React.useState('')
  const [policy, setPolicy] = React.useState(null)
  const [policyError, setPolicyError] = React.useState('')
  const [due, setDue] = React.useState([])
  const [events, setEvents] = React.useState([])
  const [snapPolicy, setSnapPolicy] = React.useState(null)
  const [snapError, setSnapError] = React.useState('')
  const [snapEvents, setSnapEvents] = React.useState([])

  const loadPolicy = React.useCallback(async () => {
    try {
      const value = await jget('/backup')
      setPolicy(value.policy)
      setDue(Array.isArray(value.due) ? value.due : [])
      setEvents(Array.isArray(value.events) ? value.events : [])
      setPolicyError(value.warn || '')
    } catch (err) {
      setPolicyError(err && err.message ? err.message : String(err))
    }
  }, [])

  const loadSnapPolicy = React.useCallback(async () => {
    try {
      const value = await jget('/snapshots/policy')
      setSnapPolicy(value.policy)
      setSnapEvents(Array.isArray(value.events) ? value.events : [])
      setSnapError('')
    } catch (err) {
      setSnapError(err && err.message ? err.message : String(err))
    }
  }, [])

  React.useEffect(() => { loadPolicy(); loadSnapPolicy() }, [loadPolicy, loadSnapPolicy])

  async function savePolicy(patch) {
    try {
      const saved = await jpost('/backup/policy', patch)
      setPolicy(saved)
      setPolicyError('')
      await loadPolicy()
      onToast && onToast('备份策略已保存')
    } catch (err) {
      setPolicyError('存不了：' + (err && err.message ? err.message : String(err)))
    }
  }

  async function runBackupNow() {
    setBusy(true)
    try {
      const result = await jpost('/backup/run', {})
      const bits = []
      if (result.skipped) bits.push('跳过了：' + result.skipped)
      if (Array.isArray(result.started) && result.started.length) bits.push('导出了 ' + result.started.join('、'))
      if (Array.isArray(result.removed) && result.removed.length) bits.push('删了 ' + result.removed.length + ' 份旧归档')
      onToast && onToast(bits.join('；') || '这轮没有到期的东西')
      await loadPolicy()
      await load()
    } catch (err) {
      onToast && onToast({ bad: true, text: '跑不了：' + (err && err.message ? err.message : String(err)) })
    } finally {
      setBusy(false)
    }
  }

  async function saveSnapPolicy(patch) {
    try {
      const saved = await jpost('/snapshots/policy', patch)
      setSnapPolicy(saved)
      setSnapError('')
      onToast && onToast('定时快照策略已保存')
    } catch (err) {
      setSnapError('存不了：' + (err && err.message ? err.message : String(err)))
    }
  }

  async function runSnapshotsNow() {
    setBusy(true)
    try {
      const result = await jpost('/snapshots/run', {})
      onToast && onToast(result.skipped ? '跳过了：' + result.skipped : '定时快照完成 ' + result.started.length + ' 个容器')
      await loadSnapPolicy()
    } catch (err) {
      onToast && onToast({ bad: true, text: '跑不了：' + (err && err.message ? err.message : String(err)) })
    } finally {
      setBusy(false)
    }
  }

  function toggleSnapTarget(name) {
    if (!snapPolicy) return
    const current = Array.isArray(snapPolicy.targets) ? snapPolicy.targets : []
    const next = current.includes(name) ? current.filter(item => item !== name) : [...current, name]
    saveSnapPolicy({ targets: next })
  }

  function toggleTarget(name) {
    if (!policy) return
    const current = Array.isArray(policy.targets) ? policy.targets : []
    const next = current.includes(name) ? current.filter(item => item !== name) : [...current, name]
    savePolicy({ targets: next })
  }

  const load = React.useCallback(async () => {
    if (!nodeId) {
      setLoading(false)
      return
    }
    try {
      const value = await jget('/lxc/exports?node=' + encodeURIComponent(nodeId)
        + (dir.trim() ? '&dir=' + encodeURIComponent(dir.trim()) : ''))
      setItems(Array.isArray(value.files) ? value.files : [])
      setError(null)
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [nodeId, dir])

  React.useEffect(() => { load() }, [load])

  async function doExport() {
    if (!nodeId) return
    if (!pick) { onToast && onToast({ bad: true, text: '先选一个容器。' }); return }
    setBusy(true)
    try {
      const result = await jpost('/lxc/export', {
        node: nodeId,
        name: pick,
        dir: dir.trim() || undefined,
        instanceOnly,
      })
      const queued = noteJobResult(result)
      onToast && onToast(queued || '已导出')
      await load()
    } catch (e) {
      onToast && onToast({ bad: true, text: e && e.message ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  async function doImport() {
    if (!nodeId) return
    const file = importFile.trim()
    const name = importName.trim()
    if (!file || !name) { onToast && onToast({ bad: true, text: '归档路径与新容器名都要给。' }); return }
    setBusy(true)
    try {
      const result = await jpost('/lxc/import', { node: nodeId, file, name })
      const queued = noteJobResult(result)
      onToast && onToast(queued || '已导入')
      setImportFile('')
      setImportName('')
    } catch (e) {
      onToast && onToast({ bad: true, text: e && e.message ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  async function removeArchive(name) {
    if (!nodeId) return
    setBusy(true)
    try {
      const result = await jpost('/lxc/exports/delete', { node: nodeId, name, dir: dir.trim() || undefined })
      if (result && result.status === 'pending') {
        onPending && onPending()
        onToast && onToast('删除已挂起 —— 去页面底部「待确认」点一下。')
      } else {
        onToast && onToast('已删除归档')
        await load()
      }
    } catch (e) {
      onToast && onToast({ bad: true, text: e && e.message ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  if (!nodeId) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-warn': '' }, '没有可用的 LXC 节点（要装 root helper）。'))

  /** 归档表单独提出来：一行五个 td 挤在 JSX 里，括号一多就看不清谁闭谁。 */
  function archiveTable() {
    const rows = items.map(entry => h('tr', { key: entry.name },
      h('td', { style: { wordBreak: 'break-all' } }, entry.name),
      h('td', { 'data-cm-mono': '' }, humanBytes(entry.bytes) || '—'),
      h('td', { 'data-cm-dim': '' }, clockText(entry.at)),
      h('td', null, h('div', { 'data-cm-line': '' },
        h('button', {
          'data-cm-btn': '',
          disabled: busy,
          onClick: () => {
            setImportFile(entry.path)
            setImportName(String(entry.name).replace(/\.tar.*$/, ''))
          },
        }, '导入这个'),
        h('button', {
          'data-cm-btn': '',
          'data-danger': '',
          disabled: busy,
          onClick: () => removeArchive(entry.name),
        }, '删除')))))
    return h('table', { 'data-cm-table': '' },
      h('thead', null, h('tr', null,
        h('th', null, '归档'), h('th', null, '大小'), h('th', null, '时间'), h('th', null, ''))),
      h('tbody', null, ...rows))
  }

  const snapshotCard = !snapPolicy
    ? null
    : h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-line': '' },
        h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0, margin: 0 } }, '定时快照'),
        h('div', { 'data-cm-grow': '' },
        h('button', {
          'data-cm-btn': '',
          disabled: busy,
          ...(snapPolicy.enabled ? { 'data-primary': '' } : {}),
          onClick: () => saveSnapPolicy({ enabled: !snapPolicy.enabled }),
        }, snapPolicy.enabled ? '已开启，点一下关掉' : '关着的，点一下开启')),
      h('div', { 'data-cm-dim': '', style: { marginTop: '4px' } },
        'ext4 上每个快照都是整份 rootfs 复制，占盘也慢；只清理本策略创建的快照，不动手工快照。'),
      h('div', { 'data-cm-facts': '', style: { marginTop: '8px', flexWrap: 'wrap' } },
        h('span', { 'data-cm-dim': '' }, '要快照的容器：'),
        containers.length === 0
          ? h('span', { 'data-cm-dim': '' }, '（没有 LXC 容器）')
          : containers.map(container => h('button', {
            key: container.name,
            'data-cm-chip': '',
            ...((snapPolicy.targets || []).includes(container.name) ? { 'data-on': '' } : {}),
            onClick: () => toggleSnapTarget(container.name),
          }, container.name))),
      h('div', { 'data-cm-formrow': '', style: { marginTop: '8px' } },
        h('label', { 'data-cm-dim': '' }, '每 ',
          h('input', {
            'data-cm-input': '', style: { width: '70px' }, type: 'number', min: 1, max: 720,
            value: snapPolicy.everyHours,
            onChange: event => setSnapPolicy({ ...snapPolicy, everyHours: Number(event.target.value) || 1 }),
            onBlur: () => saveSnapPolicy({ everyHours: snapPolicy.everyHours }),
          }), ' 小时一次'),
        h('label', { 'data-cm-dim': '' }, '留 ',
          h('input', {
            'data-cm-input': '', style: { width: '70px' }, type: 'number', min: 1, max: 64,
            value: snapPolicy.keepCount,
            onChange: event => setSnapPolicy({ ...snapPolicy, keepCount: Number(event.target.value) || 1 }),
            onBlur: () => saveSnapPolicy({ keepCount: snapPolicy.keepCount }),
          }), ' 份'),
        h('button', { 'data-cm-btn': '', disabled: busy, onClick: runSnapshotsNow }, busy ? '跑…' : '现在跑一轮')),
      snapPolicy.enabled && (snapPolicy.targets || []).length === 0
        ? h('div', { 'data-cm-warn': '', style: { marginTop: '6px' } }, '开着但一个容器都没选，等于没开。')
        : null,
      snapError ? h('div', { 'data-cm-warn': '', style: { marginTop: '6px' } }, snapError) : null,
      snapEvents.length > 0
        ? h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)', marginTop: '6px' } },
          '最近：' + snapEvents.slice(-3).map(event => event.text).join(' / '))
        : null))

  const backupCard = !policy
    ? null
    : h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-line': '' },
        h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0, margin: 0 } }, '自动备份'),
        h('div', { 'data-cm-grow': '' }),
        h('button', {
          'data-cm-btn': '',
          disabled: busy,
          ...(policy.enabled ? { 'data-primary': '' } : {}),
          onClick: () => savePolicy({ enabled: !policy.enabled }),
        }, policy.enabled ? '已开启，点一下关掉' : '关着的，点一下开启')),
      h('div', { 'data-cm-dim': '', style: { marginTop: '4px' } },
        '到点自动导出选中的容器，并按「留几份 / 留几天」删旧归档。只做 LXC —— Podman 的备份正解是 compose 文件加卷，不假装打包 rootfs。'),
      h('div', { 'data-cm-facts': '', style: { marginTop: '8px', flexWrap: 'wrap' } },
        h('span', { 'data-cm-dim': '' }, '要备份的容器：'),
        containers.length === 0
          ? h('span', { 'data-cm-dim': '' }, '（没有 LXC 容器）')
          : containers.map(container => h('button', {
            key: container.name,
            'data-cm-chip': '',
            ...((policy.targets || []).includes(container.name) ? { 'data-on': '' } : {}),
            onClick: () => toggleTarget(container.name),
          }, container.name))),
      h('div', { 'data-cm-formrow': '', style: { marginTop: '8px' } },
        h('label', { 'data-cm-dim': '' }, '每 ',
          h('input', {
            'data-cm-input': '',
            style: { width: '70px' },
            type: 'number',
            min: 1,
            max: 720,
            value: policy.everyHours,
            onChange: event => setPolicy({ ...policy, everyHours: Number(event.target.value) || 1 }),
            onBlur: () => savePolicy({ everyHours: policy.everyHours }),
          }), ' 小时一次'),
        h('label', { 'data-cm-dim': '' }, '留 ',
          h('input', {
            'data-cm-input': '',
            style: { width: '70px' },
            type: 'number',
            min: 1,
            max: 64,
            value: policy.keepCount,
            onChange: event => setPolicy({ ...policy, keepCount: Number(event.target.value) || 1 }),
            onBlur: () => savePolicy({ keepCount: policy.keepCount }),
          }), ' 份'),
        h('label', { 'data-cm-dim': '' }, '且不超过 ',
          h('input', {
            'data-cm-input': '',
            style: { width: '70px' },
            type: 'number',
            min: 1,
            max: 3650,
            value: policy.keepDays,
            onChange: event => setPolicy({ ...policy, keepDays: Number(event.target.value) || 1 }),
            onBlur: () => savePolicy({ keepDays: policy.keepDays }),
          }), ' 天'),
        h('button', { 'data-cm-btn': '', disabled: busy, onClick: runBackupNow }, busy ? '跑…' : '现在跑一轮')),
      policy.enabled && (policy.targets || []).length === 0
        ? h('div', { 'data-cm-warn': '', style: { marginTop: '6px' } }, '开着但一个容器都没选，等于没开。上面点容器名加进来。')
        : null,
      due.length > 0
        ? h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)', marginTop: '6px' } },
          '现在到期的：' + due.map(item => item.name + (item.lastAt ? '（上次 ' + clockText(item.lastAt) + '）' : '（还没导过）')).join('、'))
        : h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)', marginTop: '6px' } }, '现在没有到期的。'),
      policyError ? h('div', { 'data-cm-warn': '', style: { marginTop: '6px' } }, policyError) : null,
      events.length > 0
        ? h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)', marginTop: '6px' } },
          '最近：' + events.slice(-3).map(event => event.text).join(' / '))
        : null)

  return h('div', null,
    snapshotCard,
    backupCard,
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '导出容器'),
      h('div', { 'data-cm-hintbox': '', style: { marginBottom: '8px' } },
        '导出的是整份 rootfs：ext4 + loop 上一个 8G 容器就是 8G 归档，慢也占盘。',
        '归档落在宿主的备份目录里，容器本身不动。'),
      error ? h('div', { 'data-cm-warn': '', style: { marginBottom: '8px' } }, error) : null,
      h('div', { 'data-cm-formrow': '' },
        h('select', {
          'data-cm-select': '',
          value: pick,
          disabled: busy,
          onChange: event => setPick(event.target.value),
        },
          h('option', { value: '' }, '选一个容器…'),
          ...containers.map(container => h('option', { key: container.name, value: container.name },
            container.name + (container.state === 'running' ? '（运行中）' : '')))),
        h('input', {
          'data-cm-input': '',
          style: { flex: '1', minWidth: '200px' },
          placeholder: '归档目录（留空 = 默认 /var/lib/dsh-container-manager/exports）',
          value: dir,
          onChange: event => setDir(event.target.value),
        }),
        h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy || !pick, onClick: doExport },
          busy ? '处理中…' : '导出'),
        h('button', { 'data-cm-btn': '', disabled: busy, onClick: () => load() }, '刷新')),
      h('label', { 'data-cm-checkline': '' },
        h('input', {
          type: 'checkbox',
          checked: instanceOnly,
          onChange: event => setInstanceOnly(event.target.checked),
        }),
        '只导实例，不带快照（推荐）')),

    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '从归档导入'),
      h('div', { 'data-cm-hintbox': '', style: { marginBottom: '8px' } },
        '归档必须是 lxc export 产出的 .tar / .tar.gz / .tar.xz；导入后的容器是停止状态，名字不能和现有的重。'),
      h('div', { 'data-cm-formrow': '' },
        h('input', {
          'data-cm-input': '',
          style: { flex: '2', minWidth: '240px' },
          placeholder: '归档绝对路径，例如 /var/lib/dsh-container-manager/exports/xxx.tar.gz',
          value: importFile,
          onChange: event => setImportFile(event.target.value),
        }),
        h('input', {
          'data-cm-input': '',
          placeholder: '新容器名',
          value: importName,
          onChange: event => setImportName(event.target.value),
        }),
        h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy, onClick: doImport },
          busy ? '处理中…' : '导入'))),

    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '归档（' + items.length + '）'),
      loading
        ? h('div', { 'data-cm-dim': '' }, '读取中…')
        : (items.length === 0
          ? h('div', { 'data-cm-dim': '' }, '这个目录里还没有归档。')
          : archiveTable())))
}

