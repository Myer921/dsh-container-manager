import React from 'react'
import { h, jget, jpost } from './runtime.js'
import { parsePortLines, parseEnvLines, parseVolumeLines, randomMac, MAC_RE, macSwapText } from './format.js'
import { field, fieldWide, sec, linesBox } from './ui.js'

/* ───────────────────────── 新建容器 ───────────────────────── */

// 端口 / 环境变量 / 挂载用「一行一条」的文本域，比一排加号按钮省事，也跟 docker/podman 的写法一致。
// 解析失败在前端就报，后端仍会自己再校验一遍（不信任前端）。
export function CreateContainerForm({ nodes, networks, bridges, defaultNodeId, draft, busy, onCreated }) {
  const d = draft || {}
  const [nodeId, setNodeId] = React.useState(d.nodeId || defaultNodeId || (nodes[0] ? nodes[0].id : ''))
  const node = nodes.find(item => item.id === nodeId) || nodes[0] || null
  const isLxc = Boolean(node && node.kind === 'lxc')

  const [name, setName] = React.useState(d.name || '')
  const [image, setImage] = React.useState(d.image || 'docker.io/library/alpine:latest')
  const [network, setNetwork] = React.useState(d.network || '')
  const [portsText, setPortsText] = React.useState(d.portsText || '')
  const [envText, setEnvText] = React.useState(d.envText || '')
  const [volumesText, setVolumesText] = React.useState(d.volumesText || '')
  const [commandText, setCommandText] = React.useState(d.commandText || '')
  const [restart, setRestart] = React.useState(d.restart || 'no')
  const [memory, setMemory] = React.useState(d.memory || '')
  const [cpus, setCpus] = React.useState(d.cpus || '')
  // LXC 的两个额外旋钮：绑核数与 swap 上限。Podman 侧用不到，共用状态无害。
  const [lxcCores, setLxcCores] = React.useState(d.cores || '')
  const [lxcSwap, setLxcSwap] = React.useState(d.swap || '')

  const [distro, setDistro] = React.useState(d.distro || 'alpine')
  const [release, setRelease] = React.useState(d.release || '3.22')
  const [arch, setArch] = React.useState(d.arch || 'arm64')
  // 候选列表不是白名单（白名单是后端的正则），选「其他」就切回手填。
  const [manualDistro, setManualDistro] = React.useState(false)
  const [manualRelease, setManualRelease] = React.useState(false)
  // 网桥列表是宿主实时扫出来的（lxcbr0 / br0 / …）。
  // LXC 默认就该走 NAT 那一套；br0 是用户自己搭的主网段桥，不替他选。
  const bridgeList = Array.isArray(bridges) ? bridges : []
  const hasNatBridge = bridgeList.some(item => item.name === 'lxcbr0')
  const defaultBridge = 'lxcbr0'
  const [lxcNet, setLxcNet] = React.useState(d.lxcNet || defaultBridge)
  const [ipMode, setIpMode] = React.useState(d.ipMode || 'dhcp')
  const [diskSize, setDiskSize] = React.useState(d.diskSize || '8G')
  // rootfs 后端：loop 是默认（一块 img，能限大小），dir 是宿主目录（文件面板直接能读、不占 loop 设备）
  const [backend, setBackend] = React.useState(d.backend || 'loop')
  const [dataDisks, setDataDisks] = React.useState(Array.isArray(d.dataDisks) ? d.dataDisks : [])
  const [ipAddress, setIpAddress] = React.useState(d.ipAddress || '')
  const [ipGateway, setIpGateway] = React.useState(d.ipGateway || '')
  // IPv6 三态：off（默认）/ dhcp / static。off 与 dhcp 都不写 LXC 配置。
  const [ip6Mode, setIp6Mode] = React.useState(d.ip6Mode || 'off')
  const [ip6Address, setIp6Address] = React.useState(d.ip6Address || '')
  const [ip6Gateway, setIp6Gateway] = React.useState(d.ip6Gateway || '')
  // 进表单就把 MAC 抽好：留空交给内核随机的话，每次启动 MAC 都会变，
  // DHCP 保留地址和按 MAC 写的防火墙规则就全废了。
  const [lxcMac, setLxcMac] = React.useState(d.lxcMac || randomMac())
  // 这个 MAC 是我们随手给的，还是用户自己定的？只影响「撞车时换不换」。
  const [lxcMacAuto, setLxcMacAuto] = React.useState(!d.lxcMac)
  const [start, setStart] = React.useState(d.start !== false)
  const [autostart, setAutostart] = React.useState(d.autostart === true)

  const [images, setImages] = React.useState([])
  const [suggestions, setSuggestions] = React.useState([])
  const [error, setError] = React.useState(null)
  const [working, setWorking] = React.useState(false)
  const [stage, setStage] = React.useState('')

  const nodeKey = node ? node.id : ''
  React.useEffect(() => {
    if (!nodeKey) return
    // Podman 节点返回数组；LXC 节点返回 { images, count, total, root }（系统镜像缓存）。
    jget('/images?node=' + encodeURIComponent(nodeKey))
      .then(data => setImages(Array.isArray(data) ? data : (data && Array.isArray(data.images) ? data.images : [])))
      .catch(() => setImages([]))
    jget('/lxc/templates').then(data => setSuggestions(data && Array.isArray(data.suggestions) ? data.suggestions : [])).catch(() => setSuggestions([]))
  }, [nodeKey])

  const releasesFor = current => {
    const found = suggestions.find(item => item.distro === current)
    return found && Array.isArray(found.releases) ? found.releases : []
  }

  /**
   * 候选 + 当前值去重。当前值是手填的、不在候选里时也放进选项，
   * 否则 select 会显示空白（浏览器找不到匹配项就退化成第一项或空）。
   */
  const optionsWith = (current, list) => {
    const all = Array.isArray(list) ? list.slice() : []
    if (current && !all.includes(current)) all.unshift(current)
    return all
  }

  /** 数据盘列表里改某一行的字段。 */
  const patchDisk = (index, patch) => setDataDisks(list => list.map((item, at) => (at === index ? { ...item, ...patch } : item)))

  function pickDistro(next) {
    setDistro(next)
    const releases = releasesFor(next)
    if (releases.length > 0) setRelease(releases[0])
  }

  async function submit() {
    if (!node) { setError('没有可用节点。'); return }
    setWorking(true)
    setError(null)
    setStage(isLxc ? '下载 rootfs 并创建…（可能要几分钟）' : '拉镜像并创建…')
    try {
      let body
      if (isLxc) {
        body = {
          node: node.id,
          name: name.trim(),
          distro: distro.trim(),
          release: release.trim(),
          arch,
          start,
          autostart,
          backend,
          ...(backend === 'loop' ? { diskSize: diskSize.trim() || '8G' } : {}),
          ...(dataDisks.filter(item => String(item.mount || '').trim()).length > 0
            ? {
              dataDisks: dataDisks
                .filter(item => String(item.mount || '').trim())
                .map(item => ({
                  size: String(item.size || '').trim() || '8G',
                  mount: String(item.mount || '').trim(),
                })),
            }
            : {}),
          ...(memory.trim() ? { memoryMax: memory.trim() } : {}),
          ...(lxcSwap.trim() ? { swapMax: lxcSwap.trim() } : {}),
          ...(lxcCores.trim() ? { cores: lxcCores.trim() } : {}),
          ...(lxcNet === 'none'
            ? { network: 'none' }
            : {
              network: {
                type: 'veth',
                link: lxcNet,
                hwaddr: lxcMac.trim() || undefined,
    hwaddrAuto: lxcMacAuto,
                ipv4: ipMode === 'static'
                  ? { mode: 'static', address: ipAddress.trim(), gateway: ipGateway.trim() }
                  : { mode: 'dhcp' },
                ipv6: ip6Mode === 'static'
                  ? { mode: 'static', address: ip6Address.trim(), gateway: ip6Gateway.trim() }
                  : { mode: ip6Mode },
              },
            }),
        }
      } else {
        body = {
          node: node.id,
          image: image.trim(),
          ...(name.trim() ? { name: name.trim() } : {}),
          ...(network ? { network } : {}),
          ...(portsText.trim() ? { ports: parsePortLines(portsText) } : {}),
          ...(envText.trim() ? { env: parseEnvLines(envText) } : {}),
          ...(volumesText.trim() ? { volumes: parseVolumeLines(volumesText) } : {}),
          ...(commandText.trim() ? { command: commandText.trim().split(/\s+/) } : {}),
          ...(restart !== 'no' ? { restart } : {}),
          ...(memory.trim() ? { memory: memory.trim() } : {}),
          ...(cpus.trim() ? { cpus: cpus.trim() } : {}),
        }
      }
      const data = await jpost('/containers', body)
      onCreated(data)
    } catch (e) {
      setError(e && e.message ? e.message : String(e))
    } finally {
      setWorking(false)
      setStage('')
    }
  }

  const nodeOptions = nodes.map(item => h('option', { key: item.id, value: item.id }, item.label + '（' + item.kind + '）'))
  const nodeSelect = h('div', { 'data-cm-form': '' },
    field('节点', h('select', { 'data-cm-select': '', value: nodeId, onChange: e => setNodeId(e.target.value) }, ...nodeOptions)))

  const podmanFields = h('div', { 'data-cm-form': '' },
    h('datalist', { id: 'cm-image-list' }, ...images.map(item => h('option', { key: item.reference, value: item.reference }))),
    sec('基本信息'),
    field('镜像', h('input', { 'data-cm-input': '', value: image, list: 'cm-image-list', spellCheck: false, onChange: e => setImage(e.target.value) })),
    field('名字（可选）', h('input', { 'data-cm-input': '', value: name, placeholder: '留空用随机名', onChange: e => setName(e.target.value) })),
    field('网络', h('select', { 'data-cm-select': '', value: network, onChange: e => setNetwork(e.target.value) },
      h('option', { value: '' }, 'podman（默认）'),
      ...networks.filter(item => !node || item.nodeId === node.id).map(item => h('option', { key: item.nodeId + '/' + item.name, value: item.name }, item.name + (item.subnet ? ' · ' + item.subnet : ''))))),
    field('重启策略', h('select', { 'data-cm-select': '', value: restart, onChange: e => setRestart(e.target.value) },
      ...['no', 'on-failure', 'always', 'unless-stopped'].map(value => h('option', { key: value, value }, value)))),
    sec('资源'),
    field('内存上限', h('input', { 'data-cm-input': '', value: memory, placeholder: '256m / 1g，留空不限', onChange: e => setMemory(e.target.value) })),
    field('CPU 上限', h('input', { 'data-cm-input': '', value: cpus, placeholder: '1.5，留空不限', onChange: e => setCpus(e.target.value) })),
    sec('端口与挂载'),
    fieldWide('端口（一行一条）', linesBox(portsText, setPortsText, '8080:80\n8443:443/udp')),
    fieldWide('环境变量（一行一条）', linesBox(envText, setEnvText, 'TZ=Asia/Shanghai\nLANG=C.UTF-8')),
    fieldWide('挂载（一行一条）', linesBox(volumesText, setVolumesText, '/srv/data:/data\n/home/x:/x:ro')),
    fieldWide('启动命令（可选）', h('input', { 'data-cm-input': '', value: commandText, placeholder: '留空用镜像自带的', spellCheck: false, onChange: e => setCommandText(e.target.value) })))

  // 发行版 / 版本以前是 input + datalist —— 浏览器点输入框不会展开选项，看着像下拉坏了。
  // 换成原生 select（和架构、网桥同一套），另留「其他（手填）」保住手填的口子。
  const CUSTOM = '__custom__'
  const distroChoices = optionsWith(distro, suggestions.map(item => item.distro))
  const releaseChoices = optionsWith(release, releasesFor(distro))
  // 手填模式下给个「候选」小按钮退回下拉，不然进去就出不来。
  const manualRow = (value, onInput, back) => h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
    h('input', { 'data-cm-input': '', value, style: { flex: '1', minWidth: '0' }, onChange: e => onInput(e.target.value.trim()) }),
    h('button', { 'data-cm-btn': '', onClick: back }, '候选'))

  const lxcFields = h('div', { 'data-cm-form': '' },
    sec('基本信息'),
    field('名字', h('input', { 'data-cm-input': '', value: name, placeholder: '例如 web-01', onChange: e => setName(e.target.value) })),
    field('发行版', manualDistro
      ? manualRow(distro, pickDistro, () => setManualDistro(false))
      : h('select', {
        'data-cm-select': '',
        value: distro,
        onChange: e => {
          const next = e.target.value
          if (next === CUSTOM) { setManualDistro(true); return }
          pickDistro(next)
        },
      }, ...distroChoices.map(value => h('option', { key: value, value }, value)),
        h('option', { key: CUSTOM, value: CUSTOM }, '其他（手填）'))),
    field('版本', manualRelease
      ? manualRow(release, setRelease, () => setManualRelease(false))
      : h('select', {
        'data-cm-select': '',
        value: release,
        onChange: e => {
          const next = e.target.value
          if (next === CUSTOM) { setManualRelease(true); return }
          setRelease(next)
        },
      }, ...releaseChoices.map(value => h('option', { key: value, value }, value)),
        h('option', { key: CUSTOM, value: CUSTOM }, '其他（手填）'))),
    field('架构', h('select', { 'data-cm-select': '', value: arch, onChange: e => setArch(e.target.value) },
      ...['arm64', 'amd64'].map(value => h('option', { key: value, value }, value)))),
    sec('网络'),
    field('网桥', h('select', { 'data-cm-select': '', value: lxcNet, onChange: e => setLxcNet(e.target.value) },
      // 选项只写「接口名（地址）」，不挂任何说明后缀 —— 描述一律放在下面的提示行里。
      // NAT 那一套永远排第一；宿主没启用也留这一项，否则默认值选不中。
      ...(hasNatBridge
        ? bridgeList.filter(item => item.name === 'lxcbr0').map(item => h('option', { key: item.name, value: item.name },
          item.name + (item.address ? '（' + item.address + '）' : '')))
        : [h('option', { key: 'lxcbr0', value: 'lxcbr0' }, 'lxcbr0')]),
      // 其余的桥（br0 这类）照样可选，只是排在后面。
      ...bridgeList.filter(item => item.name !== 'lxcbr0').map(item => h('option', { key: item.name, value: item.name },
        item.name + (item.address ? '（' + item.address + '）' : ''))),
      h('option', { key: 'none', value: 'none' }, '不接网络'))),
    bridgeList.length > 0 && lxcNet !== 'lxcbr0' && lxcNet !== 'none'
      ? fieldWide('', h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } },
        '挂 ' + lxcNet + ' 意味着容器直接进这个网段，和宿主同级；要 DHCP 才拿得到地址。'))
      : null,
    lxcNet === 'none'
      ? null
      : fieldWide('MAC 地址', h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
        h('input', {
          'data-cm-input': '',
          value: lxcMac,
          spellCheck: false,
          style: { flex: '0 0 200px', fontFamily: 'var(--cm-mono)', ...(MAC_RE.test(lxcMac.trim()) ? {} : { borderColor: 'var(--cm-danger)' }) },
          onChange: e => { setLxcMac(e.target.value); setLxcMacAuto(false) },
        }),
        h('button', {
          'data-cm-btn': '',
          type: 'button',
          onClick: () => { setLxcMac(randomMac()); setLxcMacAuto(true) },
        }, '随机换一个'),
        h('span', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } },
          MAC_RE.test(lxcMac.trim())
            ? (lxcMacAuto
              ? '写死进 lxc.net.0.hwaddr —— 容器里 ip link 看到的永远是这一个。撞了会自动换一个。'
              : '写死进 lxc.net.0.hwaddr —— 你指定的值，撞了会被拦下来，不会偷偷换掉。')
            : '格式不对：要 6 组两位十六进制，例如 00:16:3e:8a:1c:44。'))),
    // 不接网络就没有网卡，地址几栏一起藏掉（用 null，别留空 div 占位）。
    lxcNet === 'none'
      ? null
      : field('IPv4', h('select', { 'data-cm-select': '', value: ipMode, onChange: e => setIpMode(e.target.value) },
        h('option', { value: 'dhcp' }, 'DHCP'),
        h('option', { value: 'static' }, '静态'))),
    lxcNet !== 'none' && ipMode === 'static'
      ? field('IPv4 地址', h('input', { 'data-cm-input': '', value: ipAddress, placeholder: '10.0.3.200/24', onChange: e => setIpAddress(e.target.value) }))
      : null,
    lxcNet !== 'none' && ipMode === 'static'
      ? field('IPv4 网关', h('input', { 'data-cm-input': '', value: ipGateway, placeholder: '10.0.3.1，可留空', onChange: e => setIpGateway(e.target.value) }))
      : null,
    lxcNet === 'none'
      ? null
      : field('IPv6', h('select', { 'data-cm-select': '', value: ip6Mode, onChange: e => setIp6Mode(e.target.value) },
        h('option', { value: 'off' }, '关闭'),
        h('option', { value: 'dhcp' }, 'DHCPv6'),
        h('option', { value: 'static' }, '静态'))),
    lxcNet !== 'none' && ip6Mode === 'dhcp'
      ? fieldWide('', h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)' } },
        'DHCPv6 不在 LXC 配置里写死地址，靠容器内的客户端去拿 —— 宿主那边得有 RA 或 DHCPv6 服务，否则拿不到。'))
      : null,
    lxcNet !== 'none' && ip6Mode === 'static'
      ? field('IPv6 地址', h('input', { 'data-cm-input': '', value: ip6Address, placeholder: '2408:8207::5/64', onChange: e => setIp6Address(e.target.value) }))
      : null,
    lxcNet !== 'none' && ip6Mode === 'static'
      ? field('IPv6 网关', h('input', { 'data-cm-input': '', value: ip6Gateway, placeholder: 'fe80::1，可留空', onChange: e => setIp6Gateway(e.target.value) }))
      : null,
    sec('资源'),
    field('内存上限', h('input', { 'data-cm-input': '', value: memory, placeholder: '256m，留空不限', onChange: e => setMemory(e.target.value) })),
    field('swap 上限', h('input', { 'data-cm-input': '', value: lxcSwap, placeholder: '512m，留空不限', onChange: e => setLxcSwap(e.target.value) })),
    field('CPU 核心数', h('input', { 'data-cm-input': '', type: 'number', min: '1', value: lxcCores, placeholder: '例如 4，留空不绑核', onChange: e => setLxcCores(e.target.value) })),
    field('rootfs 后端', h('select', {
      'data-cm-select': '',
      value: backend,
      onChange: e => setBackend(e.target.value),
    },
    h('option', { value: 'loop' }, 'loop（一块虚拟磁盘，可限大小）'),
    h('option', { value: 'dir' }, 'dir（宿主上的目录，不占 loop 设备）'))),
    backend === 'loop'
      ? field('磁盘大小', h('input', { 'data-cm-input': '', value: diskSize, placeholder: '8G', onChange: e => setDiskSize(e.target.value) }))
      : field('磁盘大小', h('span', { 'data-cm-dim': '' }, 'dir 后端没有磁盘大小，rootfs 直接长在宿主文件系统上')),
    sec('磁盘'),
    fieldWide('额外数据盘', h('div', null,
      ...dataDisks.map((disk, index) => h('div', { key: 'cm-disk-' + index, style: { display: 'flex', gap: '6px', marginBottom: '4px' } },
        h('input', { 'data-cm-input': '', value: disk.size || '', placeholder: '20G', style: { width: '96px' }, onChange: e => patchDisk(index, { size: e.target.value }) }),
        h('input', { 'data-cm-input': '', value: disk.mount || '', placeholder: '容器内挂载点，例如 data', style: { flex: '1' }, onChange: e => patchDisk(index, { mount: e.target.value }) }),
        h('button', { 'data-cm-btn': '', type: 'button', disabled: busy, onClick: () => setDataDisks(list => list.filter((_, at) => at !== index)) }, '×'))),
      h('button', { 'data-cm-btn': '', type: 'button', disabled: busy, onClick: () => setDataDisks(list => [...list, { size: '20G', mount: 'data' + (list.length || '') }]) }, '＋ 加一块数据盘'),
      h('div', { 'data-cm-dim': '', style: { fontSize: 'var(--cm-f-xs)', marginTop: '4px' } },
        backend === 'loop'
          ? 'rootfs 是 ' + (name.trim() || '<名字>') + '-0.img，数据盘按 -1、-2 往下排；都落在 /opt/dsh-container/lxc/' + (name.trim() || '<名字>') + '/。'
          : 'rootfs 是宿主上的目录 /var/lib/lxc/' + (name.trim() || '<名字>') + '/rootfs；数据盘仍然是 loop 镜像，落在 /opt/dsh-container/lxc/' + (name.trim() || '<名字>') + '/。'))),
    )

  return h('div', null,
    h('div', { 'data-cm-card': '' },
      h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, isLxc ? '新建 LXC 容器' : '新建 Podman 容器'),
      nodeSelect,
      isLxc ? lxcFields : podmanFields,
      isLxc ? h('div', { 'data-cm-actions': '' },
        h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center', fontSize: 'var(--cm-f-sm)' } },
          h('input', { type: 'checkbox', checked: start, onChange: e => setStart(e.target.checked) }), '创建后启动'),
        h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center', fontSize: 'var(--cm-f-sm)' } },
          h('input', { type: 'checkbox', checked: autostart, onChange: e => setAutostart(e.target.checked) }), '开机自启'),
        h('div', { 'data-cm-grow': '' }),
        h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: working || busy, onClick: submit }, working ? (stage || '创建中…') : '创建'))
      : h('div', { 'data-cm-actions': '' },
        h('div', { 'data-cm-grow': '' }),
        h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: working || busy, onClick: submit }, working ? (stage || '创建中…') : '创建'))),
    error ? h('div', { 'data-cm-warn': '', style: { marginTop: '8px' } }, error) : null,
    h('div', { 'data-cm-dim': '', style: { marginTop: '6px' } },
      isLxc
        ? 'LXC 要联网从 images.linuxcontainers.org 拉 rootfs，慢的话几分钟；rootless/权限问题会原样报错，不会假装成功。'
        : 'rootless Podman 绑不了 1024 以下的宿主端口；镜像名写全一点（docker.io/library/...）拉取更稳。'))
}
export function NetworkCreateForm({ node, busy, onDone }) {
  const [name, setName] = React.useState('cm-net')
  const [driver, setDriver] = React.useState('bridge')
  const [subnet, setSubnet] = React.useState('10.99.0.0/24')
  const [gateway, setGateway] = React.useState('')
  const [internal, setInternal] = React.useState(false)
  const [error, setError] = React.useState(null)
  const [working, setWorking] = React.useState(false)

  async function submit() {
    setWorking(true)
    try {
      const result = await jpost('/networks', {
        node: node.id,
        op: 'create',
        name,
        driver,
        ...(subnet ? { subnet } : {}),
        ...(gateway ? { gateway } : {}),
        ...(internal ? { internal: true } : {}),
      })
      setError(null)
      onDone()
      void result
    } catch (e) {
      setError(e.message)
    } finally {
      setWorking(false)
    }
  }

  return h('div', { 'data-cm-card': '' },
    h('div', { 'data-cm-ghead': '', style: { paddingLeft: 0 } }, '新建网络'),
    h('div', { 'data-cm-form': '' },
      field('名字', h('input', { 'data-cm-input': '', value: name, onChange: e => setName(e.target.value) })),
      field('驱动', h('select', { 'data-cm-select': '', value: driver, onChange: e => setDriver(e.target.value) },
        ...['bridge', 'macvlan', 'ipvlan'].map(value => h('option', { key: value, value }, value)))),
      field('子网', h('input', { 'data-cm-input': '', value: subnet, onChange: e => setSubnet(e.target.value) })),
      field('网关（可选）', h('input', { 'data-cm-input': '', value: gateway, onChange: e => setGateway(e.target.value) })),
    ),
    h('div', { 'data-cm-actions': '' },
      h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center', fontSize: 'var(--cm-f-sm)' } },
        h('input', { type: 'checkbox', checked: internal, onChange: e => setInternal(e.target.checked) }),
        'internal（无出站）'),
      h('div', { 'data-cm-grow': '' }),
      h('button', { 'data-cm-btn': '', 'data-primary': '', disabled: working || busy, onClick: submit }, working ? '提交中…' : '创建（会挂起）')),
    error ? h('div', { 'data-cm-warn': '', style: { marginTop: '8px' } }, error) : null,
    h('div', { 'data-cm-dim': '', style: { marginTop: '6px' } },
      'rootless Podman 建 macvlan/ipvlan 网络需要 CAP_NET_ADMIN（宿主上要有 root 通道）；驱动一般已在内核里。失败时错误会原样显示。'),
  )
}

