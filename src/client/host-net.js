import React from 'react'
import { h, jget, jpost } from './runtime.js'
import { sizeText, bondOption, linesOf, draftFromConnection, patchFromDraft } from './format.js'
import { Dot, field, fieldWide, sec, linesBox } from './ui.js'

export function ConnectionEditor({ name, busy, run, onClose }) {
  const [state, setState] = React.useState({ loading: true, error: null, data: null })
  const [draft, setDraft] = React.useState(null)

  React.useEffect(() => {
    let cancelled = false
    setState({ loading: true, error: null, data: null })
    jget('/net/connections/' + encodeURIComponent(name) + '/full')
      .then(data => {
        if (cancelled) return
        setState({ loading: false, error: null, data })
        setDraft(draftFromConnection(data))
      })
      .catch(e => {
        if (cancelled) return
        setState({ loading: false, error: e && e.message ? e.message : String(e), data: null })
      })
    return () => { cancelled = true }
  }, [name])

  if (state.loading) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-dim': '' }, '读连接配置中…'))
  if (state.error) {
    return h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-warn': '' }, state.error),
      h('button', { 'data-cm-btn': '', style: { marginTop: '8px' }, onClick: onClose }, '返回'))
  }
  const data = state.data
  const set = key => e => setDraft(Object.assign({}, draft, { [key]: e.target.value }))
  const check = key => e => setDraft(Object.assign({}, draft, { [key]: e.target.checked }))

  const save = () => {
    const patch = patchFromDraft(draft, data)
    run(jpost('/net/connections/' + encodeURIComponent(name), { patch }), '改动已挂起，去待确认里点一下')
  }

  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } },
      '编辑 ' + data.name,
      h('span', { 'data-cm-dim': '', style: { marginLeft: '8px', fontWeight: '400' } }, data.type)),
    data.readOnly ? h('div', { 'data-cm-warn': '', style: { marginBottom: '8px' } }, '这条连接是只读的，改不动。') : null,

    h('div', { 'data-cm-sec': '' }, '通用'),
    h('div', { 'data-cm-formrow': '' },
      field('连接名', h('input', { 'data-cm-input': '', value: data.name, disabled: true })),
      field('接口', h('input', { 'data-cm-input': '', value: data.interfaceName, disabled: true })),
      field('优先级', h('input', { 'data-cm-input': '', type: 'number', value: draft.autoconnectPriority, onChange: set('autoconnectPriority') })),
      field('防火墙 zone', h('input', { 'data-cm-input': '', value: draft.zone, placeholder: '例如 public', onChange: set('zone') }))),
    h('label', { 'data-cm-check': '' },
      h('input', { type: 'checkbox', checked: draft.autoconnect, onChange: check('autoconnect') }),
      '开机自动连接'),

    h('div', { 'data-cm-sec': '' }, 'IPv4'),
    h('div', { 'data-cm-formrow': '' },
      field('方式', h('select', { 'data-cm-input': '', value: draft.method, onChange: set('method') },
        ...[['auto', '自动（DHCP）'], ['manual', '手动'], ['disabled', '关掉 IPv4'], ['ignore', '不管 IPv4']]
          .map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1])))),
      field('网关', h('input', { 'data-cm-input': '', value: draft.gateway, placeholder: '留空 = 不设', onChange: set('gateway') }))),
    field('地址（每行一个，带前缀）', h('textarea', {
      'data-cm-input': '',
      rows: 2,
      value: draft.addresses,
      placeholder: '192.168.1.10/24',
      onChange: set('addresses'),
    })),
    field('DNS（空格或逗号分隔）', h('input', { 'data-cm-input': '', value: draft.dns, placeholder: '203.0.113.53 1.1.1.1', onChange: set('dns') })),
    field('搜索域', h('input', { 'data-cm-input': '', value: draft.dnsSearch, placeholder: 'lan example.com', onChange: set('dnsSearch') })),
    field('静态路由（每行：目的 网关 metric）', h('textarea', {
      'data-cm-input': '',
      rows: 2,
      value: draft.routes,
      placeholder: '10.0.0.0/8 10.1.1.1 50',
      onChange: set('routes'),
    })),
    h('label', { 'data-cm-check': '' },
      h('input', { type: 'checkbox', checked: draft.neverDefault, onChange: check('neverDefault') }),
      '不要把这条当默认路由'),

    h('div', { 'data-cm-sec': '' }, 'IPv6'),
    h('div', { 'data-cm-formrow': '' },
      field('方式', h('select', { 'data-cm-input': '', value: draft.ipv6Method, onChange: set('ipv6Method') },
        ...[['auto', '自动'], ['manual', '手动'], ['disabled', '关掉 IPv6'], ['ignore', '不管 IPv6']]
          .map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1])))),
      field('网关', h('input', { 'data-cm-input': '', value: draft.ipv6Gateway, onChange: set('ipv6Gateway') }))),
    field('地址（每行一个，带前缀）', h('textarea', {
      'data-cm-input': '',
      rows: 2,
      value: draft.ipv6Addresses,
      placeholder: 'fd00::10/64',
      onChange: set('ipv6Addresses'),
    })),
    field('DNS', h('input', { 'data-cm-input': '', value: draft.ipv6Dns, placeholder: '2400:3200::1', onChange: set('ipv6Dns') })),

    data.type === '802-3-ethernet'
      ? h('div', null,
        h('div', { 'data-cm-sec': '' }, '以太网'),
        h('div', { 'data-cm-formrow': '' },
          field('MTU（留空 = 自动）', h('input', { 'data-cm-input': '', type: 'number', value: draft.mtu, placeholder: '1500', onChange: set('mtu') })),
          field('克隆 MAC', h('input', { 'data-cm-input': '', value: draft.clonedMac, placeholder: '留空 = 用真 MAC', onChange: set('clonedMac') }))))
      : null,

    data.type === 'bridge'
      ? h('div', null,
        h('div', { 'data-cm-sec': '' }, '网桥'),
        h('label', { 'data-cm-check': '' },
          h('input', { type: 'checkbox', checked: draft.bridgeStp, onChange: check('bridgeStp') }),
          '开启 STP'),
        h('div', { 'data-cm-formrow': '' },
          field('优先级（越小越优先）', h('input', { 'data-cm-input': '', type: 'number', value: draft.bridgePriority, placeholder: '32768', onChange: set('bridgePriority') })),
          field('转发延迟（秒）', h('input', { 'data-cm-input': '', type: 'number', value: draft.bridgeForwardDelay, placeholder: '15', onChange: set('bridgeForwardDelay') }))))
      : null,

    data.type === 'bond'
      ? h('div', null,
        h('div', { 'data-cm-sec': '' }, '链路聚合'),
        h('div', { 'data-cm-formrow': '' },
          field('模式', h('select', { 'data-cm-input': '', value: draft.bondMode, onChange: set('bondMode') },
            ...[['active-backup', 'active-backup（主备）'], ['balance-rr', 'balance-rr（轮询）'],
              ['balance-xor', 'balance-xor'], ['802.3ad', '802.3ad（LACP）'], ['broadcast', 'broadcast']]
              .map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1])))),
          field('miimon（毫秒）', h('input', { 'data-cm-input': '', type: 'number', value: draft.bondMiimon, placeholder: '100', onChange: set('bondMiimon') }))))
      : null,

    data.type === 'vlan'
      ? h('div', null,
        h('div', { 'data-cm-sec': '' }, 'VLAN'),
        h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } },
          'VLAN id ' + (data.vlan.id || '—') + '，挂载在 ' + (data.vlan.parent || '—') + ' 上。改这两项要删了重建。'))
      : null,

    data.type === 'wireguard'
      ? h('div', null,
        h('div', { 'data-cm-sec': '' }, 'WireGuard'),
        h('div', { 'data-cm-formrow': '' },
          field('监听端口', h('input', { 'data-cm-input': '', type: 'number', value: draft.wgPort, onChange: set('wgPort') })),
          field('私钥', h('input', { 'data-cm-input': '', value: data.wireguard.privateKey || '', disabled: true }))),
        h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)', marginBottom: '6px' } },
          data.wireguard.peerError
            ? '对端读不到：' + data.wireguard.peerError
            : '对端 ' + (data.wireguard.peers || []).length + ' 个'),
        ...(data.wireguard.peers || []).map(peer => h('div', { key: peer.publicKey, 'data-cm-netrow': '' },
          h('div', { 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-xs)' } }, peer.publicKey.slice(0, 20) + '…'),
          h('div', { 'data-cm-dim': '', 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-xs)' } },
            (peer.endpoint || '无 endpoint') + ' · 允许 ' + (peer.allowedIps || []).join(', ') +
            ' · 收 ' + sizeText(peer.rxBytes) + ' 发 ' + sizeText(peer.txBytes) +
            (peer.latestHandshake ? ' · ' + new Date(peer.latestHandshake * 1000).toLocaleString() : ' · 还没握过手')))))
      : null,

    h('div', { 'data-cm-formrow': '', style: { marginTop: '12px' } },
      h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: busy, onClick: save }, '保存（会挂起）'),
      h('button', { 'data-cm-btn': '', onClick: onClose }, '收起'),
      h('button', {
        'data-cm-btn': '',
        'data-danger': '',
        disabled: busy,
        onClick: () => run(
          jpost('/net/connections/' + encodeURIComponent(name) + '/delete', {}),
          '删除已挂起，去待确认里点一下'),
      }, '删除连接')))
}

export function HostInterfacesView({ hostNet, busy, run, editing, onEdit }) {
  const [openIf, setOpenIf] = React.useState('')
  // 新建连接的入口原来挂在旧的混合「网络」页上，分页之后挪到这里。
  const [netCreating, setNetCreating] = React.useState(false)
  const data = hostNet.data
  const rateRef = React.useRef(null)
  const [rates, setRates] = React.useState({})

  // 收发字节是累计值，两次采样一减再除时间才是速率。
  React.useEffect(() => {
    if (!data || !data.ok || !Array.isArray(data.interfaces)) return
    const now = Date.now()
    const prev = rateRef.current
    if (prev && now > prev.at) {
      const seconds = (now - prev.at) / 1000
      const next = {}
      for (const item of data.interfaces) {
        const before = prev.stats[item.name]
        if (!before) continue
        next[item.name] = {
          rx: Math.max(0, (item.stats.rxBytes - before.rx) / seconds),
          tx: Math.max(0, (item.stats.txBytes - before.tx) / seconds),
        }
      }
      setRates(next)
    }
    const snapshot = {}
    for (const item of data.interfaces) {
      snapshot[item.name] = { rx: item.stats.rxBytes, tx: item.stats.txBytes }
    }
    rateRef.current = { at: now, stats: snapshot }
  }, [data])

  if (!data || !data.ok) {
    return h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-warn': '' }, hostNet.problem ? '读不到宿主网络：' + hostNet.problem : '读取中…'))
  }
  const neighbors = data.neighbors || []
  const toggleIf = name => setOpenIf(openIf === name ? '' : name)

  return h('div', null,
    h('div', { 'data-cm-formrow': '', style: { marginBottom: '10px' } },
      h('button', {
        'data-cm-btn': '',
        ...(netCreating ? {} : { 'data-primary': '' }),
        onClick: () => setNetCreating(!netCreating),
      }, netCreating ? '收起' : '＋ 新建连接')),
    netCreating ? h(ConnectionCreateForm, { busy, run, onClose: () => setNetCreating(false) }) : null,
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '宿主网卡（' + data.interfaces.length + '）'),
      h('div', { 'data-cm-dim': '', style: { marginBottom: '4px', fontSize: 'var(--cm-f-xs)' } },
        '点一行展开邻居表。速率与驱动来自 /sys。'),
      ...data.interfaces.map(item => {
        const open = openIf === item.name
        const mine = neighbors.filter(entry => entry.device === item.name)
        return h('div', { key: item.name, 'data-cm-netrow': '' },
          h('div', {
            style: { display: 'flex', gap: '8px', alignItems: 'center', cursor: 'pointer' },
            onClick: () => toggleIf(item.name),
          },
            h(Dot, { tone: item.state === 'up' ? 'on' : 'off' }),
            h('strong', null, item.name),
            h('span', { 'data-cm-dim': '' }, item.type + (item.driver ? ' · ' + item.driver : '')),
            h('div', { 'data-cm-grow': '' }),
            item.speed ? h('span', { 'data-cm-dim': '', 'data-cm-mono': '' }, item.speed + ' Mb/s') : null,
            rates[item.name]
              ? h('span', { 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-xs)', color: 'var(--cm-accent)' } },
                sizeText(rates[item.name].rx) + '/s ↓ ' + sizeText(rates[item.name].tx) + '/s ↑')
              : null,
            h('span', { 'data-cm-dim': '', 'data-cm-mono': '' },
              sizeText(item.stats.rxBytes) + ' ↓ / ' + sizeText(item.stats.txBytes) + ' ↑'),
            h('span', { 'data-cm-dim': '' }, open ? '−' : '+')),
          h('div', { 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-sm)', marginTop: '2px' } },
            (item.addresses || []).filter(entry => entry.family === 'inet').map(entry => entry.address + '/' + entry.prefix).join('  ') || '没有 IPv4'),
          h('div', { 'data-cm-dim': '', 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-xs)', marginTop: '1px' } },
            'MTU ' + item.mtu + ' · MAC ' + item.mac),
          open
            ? h('div', { style: { marginTop: '6px' } },
              h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)', marginBottom: '2px' } },
                mine.length ? '邻居 ' + mine.length + ' 条' : '还没有邻居记录'),
              ...mine.slice(0, 15).map(entry => h('div', {
                key: entry.address,
                'data-cm-mono': '',
                style: { fontSize: 'var(--cm-f-xs)', color: 'var(--cm-text-dim)' },
              }, entry.address + '  ' + (entry.mac || '—') + '  ' + entry.state)))
            : null)
      })),

    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, 'NetworkManager 连接'),
      h('div', { 'data-cm-dim': '', style: { marginBottom: '6px', fontSize: 'var(--cm-f-xs)' } },
        '点「编辑」改配置。启停、删除、新建都会先挂起，等你在待确认里点。'),
      ...(data.connections || []).map(conn => h('div', { key: conn.name, 'data-cm-netrow': '' },
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
          h(Dot, { tone: conn.state === 'activated' ? 'on' : 'off' }),
          h('strong', null, conn.name),
          h('span', { 'data-cm-dim': '' }, conn.type + (conn.device ? ' / ' + conn.device : '')),
          h('div', { 'data-cm-grow': '' }),
          h('span', { 'data-cm-dim': '', 'data-cm-mono': '' }, conn.state)),
        h('div', { 'data-cm-formrow': '', style: { marginTop: '4px' } },
          h('button', {
            'data-cm-btn': '',
            onClick: () => onEdit(editing === conn.name ? '' : conn.name),
          }, editing === conn.name ? '收起' : '编辑'),
          conn.device
            ? h('button', {
              'data-cm-btn': '',
              disabled: busy,
              onClick: () => run(
                jpost('/net/connections/' + encodeURIComponent(conn.name) + '/state', { up: conn.state !== 'activated' }),
                (conn.state === 'activated' ? '停用' : '启用') + '已挂起，去待确认里点一下'),
            }, conn.state === 'activated' ? '停用' : '启用')
            : null)))),

    editing ? h(ConnectionEditor, { name: editing, busy, run, onClose: () => onEdit('') }) : null)
}
export const CONNECTION_TYPE_CHOICES = [
  ['bridge', '网桥'],
  ['bond', '链路聚合'],
  ['vlan', 'VLAN'],
  ['wireguard', 'WireGuard'],
  ['ethernet', '以太网'],
  ['macvlan', 'macvlan'],
  ['dummy', '虚拟接口（dummy）'],
]
export function ConnectionCreateForm({ busy, run, onClose }) {
  const [type, setType] = React.useState('bridge')
  const [name, setName] = React.useState('')
  const [ifname, setIfname] = React.useState('')
  const [parent, setParent] = React.useState('')
  const [vlanId, setVlanId] = React.useState('10')
  const [method, setMethod] = React.useState('manual')
  const [addresses, setAddresses] = React.useState('')
  const [gateway, setGateway] = React.useState('')
  const [dns, setDns] = React.useState('')

  const needIfname = type === 'ethernet' || type === 'bridge' || type === 'bond' || type === 'wireguard'
  const needParent = type === 'vlan' || type === 'macvlan'
  const canSubmit = name.trim().length > 0 && !busy

  const submit = () => {
    const spec = { type, name: name.trim() }
    if (needIfname) spec.interfaceName = ifname.trim() || name.trim()
    if (needParent) spec.parent = parent.trim()
    if (type === 'vlan') spec.vlanId = Number(vlanId) || 0
    spec.patch = {
      method,
      addresses: linesOf(addresses),
      gateway: gateway.trim(),
      dns: linesOf(dns.replace(/,/g, ' ')).join(' ').split(/\s+/).filter(Boolean),
    }
    run(jpost('/net/connections/create', spec), '新建已挂起，去待确认里点一下')
  }

  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '新建连接'),
    h('div', { 'data-cm-dim': '', style: { marginBottom: '8px', fontSize: 'var(--cm-f-xs)' } },
      '建完会立刻激活。team 需要 teamd，这台机没有，所以不在列表里。'),
    h('div', { 'data-cm-formrow': '' },
      field('类型', h('select', { 'data-cm-input': '', value: type, onChange: e => setType(e.target.value) },
        ...CONNECTION_TYPE_CHOICES.map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1])))),
      field('连接名', h('input', { 'data-cm-input': '', value: name, placeholder: '例如 br-lab', onChange: e => setName(e.target.value) }))),
    needIfname
      ? field('接口名（留空 = 用连接名）', h('input', { 'data-cm-input': '', value: ifname, placeholder: name || 'br-lab', onChange: e => setIfname(e.target.value) }))
      : null,
    needParent
      ? h('div', { 'data-cm-formrow': '' },
        field('挂在哪块网卡上', h('input', { 'data-cm-input': '', value: parent, placeholder: 'enp125s0f0', onChange: e => setParent(e.target.value) })),
        type === 'vlan'
          ? field('VLAN id', h('input', { 'data-cm-input': '', type: 'number', value: vlanId, onChange: e => setVlanId(e.target.value) }))
          : null)
      : null,
    h('div', { 'data-cm-formrow': '' },
      field('IPv4 方式', h('select', { 'data-cm-input': '', value: method, onChange: e => setMethod(e.target.value) },
        ...[['manual', '手动'], ['auto', '自动（DHCP）'], ['disabled', '关掉'], ['ignore', '不管']]
          .map(pair => h('option', { key: pair[0], value: pair[0] }, pair[1])))),
      field('网关', h('input', { 'data-cm-input': '', value: gateway, placeholder: '留空 = 不设', onChange: e => setGateway(e.target.value) }))),
    field('地址（每行一个，带前缀）', h('textarea', {
      'data-cm-input': '',
      rows: 2,
      value: addresses,
      placeholder: '10.99.0.1/24',
      onChange: e => setAddresses(e.target.value),
    })),
    field('DNS', h('input', { 'data-cm-input': '', value: dns, placeholder: '留空 = 不设', onChange: e => setDns(e.target.value) })),
    h('div', { 'data-cm-formrow': '', style: { marginTop: '10px' } },
      h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: !canSubmit, onClick: submit }, '创建（会挂起）'),
      h('button', { 'data-cm-btn': '', onClick: onClose }, '收起')))
}

export function HostRoutesView({ hostNet }) {
  const data = hostNet.data
  if (!data || !data.ok) {
    return h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-warn': '' }, hostNet.problem ? '读不到宿主网络：' + hostNet.problem : '读取中…'))
  }
  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '路由表（' + data.routes.length + '）'),
    h('table', { 'data-cm-table': '' },
      h('thead', null, h('tr', null,
        h('th', null, '目标'), h('th', null, '网关'), h('th', null, '网卡'), h('th', null, '来源'), h('th', null, 'metric'))),
      h('tbody', null, ...data.routes.map((route, index) => h('tr', { key: route.destination + '#' + index },
        h('td', { 'data-cm-mono': '' }, route.destination),
        h('td', { 'data-cm-mono': '', 'data-cm-dim': '' }, route.gateway || '—'),
        h('td', { 'data-cm-mono': '' }, route.device || '—'),
        h('td', { 'data-cm-dim': '' }, route.protocol || '—'),
        h('td', { 'data-cm-dim': '' }, route.metric ? String(route.metric) : '—')))))
  )
}

export function ConnectionDnsForm({ connections, busy, run }) {
  const [picked, setPicked] = React.useState('')
  const [dns, setDns] = React.useState('')
  const usable = (connections || []).filter(item => item.device)
  const value = picked || (usable[0] ? usable[0].name : '')
  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '改某条连接的 DNS'),
    h('div', { 'data-cm-dim': '', style: { marginBottom: '8px', fontSize: 'var(--cm-f-xs)' } },
      '只动 NetworkManager 连接里的 ipv4.dns。改完那条连接要重启一次才生效，所以走待确认，主网卡会断一下。'),
    h('div', { 'data-cm-formrow': '' },
      h('select', {
        value,
        onChange: e => setPicked(e.target.value),
        'data-cm-input': '',
        style: { flex: '0 0 210px' },
      }, ...usable.map(item => h('option', { key: item.name, value: item.name }, item.name))),
      h('input', {
        'data-cm-input': '',
        placeholder: '1.1.1.1 8.8.8.8（空格隔开，留空 = 清空）',
        value: dns,
        onChange: e => setDns(e.target.value),
        style: { flex: '1 1 auto' },
      }),
      h('button', {
        'data-cm-btn': '',
        disabled: busy || !value,
        onClick: () => run(
          jpost('/net/connections/' + encodeURIComponent(value), {
            patch: { dns: dns.trim() ? dns.trim().split(/\s+/) : [] },
          }),
          '改 DNS 已挂起，去待确认里点一下'),
      }, '改 DNS')))
}

export function FirewallPane() {
  const [state, setState] = React.useState({ loading: true, data: null, error: null })
  const load = React.useCallback(async () => {
    setState({ loading: true, data: null, error: null })
    try {
      const value = await jget('/net/firewall')
      setState({ loading: false, data: value, error: null })
    } catch (e) {
      setState({ loading: false, data: null, error: e && e.message ? e.message : String(e) })
    }
  }, [])
  React.useEffect(() => { load() }, [load])
  if (state.loading) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-dim': '' }, '读 nft 规则中…'))
  if (state.error) return h('div', { 'data-cm-card': '' }, h('div', { 'data-cm-warn': '' }, state.error))
  const data = state.data
  if (!data || !data.ok) {
    return h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-warn': '' }, (data && data.reason) || '读不到防火墙。'),
      h('div', { 'data-cm-dim': '', style: { marginTop: '8px', fontSize: 'var(--cm-f-xs)' } },
        'nft 需要 root。本机 sudo -n 可用时才能读；读不到不代表没有规则。'))
  }
  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, 'nftables（' + data.tables.length + ' 张表）'),
    h('div', { 'data-cm-dim': '', style: { marginBottom: '8px', fontSize: 'var(--cm-f-xs)' } },
      '这里只读骨架。改防火墙能一下把自己关在外面，所以本面板不做写；要看全文用下面的「复制规则」。'),
    ...data.tables.map(table => h('div', { key: table.family + table.name, 'data-cm-netrow': '' },
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
        h('strong', null, table.name),
        h('span', { 'data-cm-dim': '' }, table.family),
        h('div', { 'data-cm-grow': '' }),
        h('span', { 'data-cm-dim': '' }, table.chains + ' 条链')),
      table.managedBy
        ? h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } }, '由 ' + table.managedBy + ' 管，别手改')
        : null)),
    data.raw
      ? h('button', {
        'data-cm-btn': '',
        onClick: () => downloadText('nft-ruleset.txt', data.raw),
      }, '复制规则全文')
      : null)
}

export function DiagnosePane() {
  const [target, setTarget] = React.useState('')
  const [count, setCount] = React.useState(4)
  const [busy, setBusy] = React.useState(false)
  const [result, setResult] = React.useState(null)
  const [error, setError] = React.useState(null)
  const ping = async () => {
    const host = target.trim()
    if (!host) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      setResult(await jpost('/net/diagnose', { target: host, count }))
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '连通性诊断'),
    h('div', { 'data-cm-dim': '', style: { marginBottom: '8px', fontSize: 'var(--cm-f-xs)' } },
      '从这台机往外 ping。填 IP 或域名，不带参数。'),
    h('div', { 'data-cm-formrow': '' },
      h('input', {
        'data-cm-input': '',
        placeholder: '8.8.8.8 或 baidu.com',
        value: target,
        onChange: e => setTarget(e.target.value),
        onKeyDown: e => { if (e.key === 'Enter') ping() },
        style: { flex: '1 1 auto' },
      }),
      h('select', {
        value: String(count),
        onChange: e => setCount(Number(e.target.value)),
        'data-cm-input': '',
        style: { flex: '0 0 90px' },
      }, [1, 2, 4, 6, 10].map(n => h('option', { key: n, value: String(n) }, n + ' 个包'))),
      h('button', { 'data-cm-btn': '', disabled: busy || !target.trim(), onClick: ping }, busy ? 'ping 中…' : 'ping')),
    error ? h('div', { 'data-cm-warn': '', style: { marginTop: '8px' } }, error) : null,
    result
      ? h('div', { style: { marginTop: '10px' } },
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
          h(Dot, { tone: result.ok ? 'on' : 'off' }),
          h('strong', null, result.target),
          h('span', { 'data-cm-dim': '' }, result.ok ? '通' : '不通')),
        result.rtt
          ? h('div', { 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-sm)', marginTop: '4px' } },
            'rtt min/avg/max = ' + result.rtt.min + ' / ' + result.rtt.avg + ' / ' + result.rtt.max + ' ms',
            result.lossPercent ? ' · 丢包 ' + result.lossPercent + '%' : '')
          : h('div', { 'data-cm-dim': '', style: { marginTop: '4px', fontSize: 'var(--cm-f-sm)' } }, result.reason || ''),
        h('pre', { 'data-cm-mono': '', style: { margin: '6px 0 0', fontSize: 'var(--cm-f-xs)', whiteSpace: 'pre-wrap' } },
          result.output || ''))
      : null)
}

export function HostDnsView({ hostNet, busy, run }) {
  const data = hostNet.data
  const dns = data && data.dns ? data.dns : []
  return h('div', null,
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '系统 DNS（/etc/resolv.conf）'),
      dns.length === 0
        ? h('div', { 'data-cm-dim': '' }, '没有配置 nameserver。')
        : h('div', { 'data-cm-mono': '', style: { fontSize: 'var(--cm-f-sm)' } }, dns.join('\n'))),
    h(ConnectionDnsForm, { connections: data && data.connections ? data.connections : [], busy, run }))
}

