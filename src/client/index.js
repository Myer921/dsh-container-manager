import CSS from '../client.css'
import { PANEL_ID } from './runtime.js'
import { ContainerIcon } from './ui.js'
import { Panel } from './panel.js'

export default {
  inject: ['slots'],
  apply(ctx) {
    const style = document.createElement('style')
    style.setAttribute('data-plugin-css', 'dsh-container-manager')
    style.textContent = CSS
    document.head.appendChild(style)
    ctx.effect(() => () => style.remove(), 'dsh-container-manager: 面板样式')

    const slots = (typeof ctx.get === 'function' ? ctx.get('slots') : undefined) || ctx.slots
    if (!slots) return

    slots.inject('main', () => slots.register({
      name: 'main',
      key: PANEL_ID,
    }, Panel))

    slots.inject('sidebar.panellist', () => slots.register({
      name: 'sidebar.panellist',
      id: PANEL_ID,
      order: 12,
      label: () => '容器',
    }, ContainerIcon))
  },
}
