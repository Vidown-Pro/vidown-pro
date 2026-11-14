import { Menu, Tray } from 'electron'
import { trayTooltip } from '@shared/format'

export interface TrayActions {
  show(): void
  mini(): void
  pauseAll(): void
  resumeAll(): void
  quit(): void
}

/** Tray icon that keeps the app reachable while the window is hidden. */
export function createTray(icon: string, actions: TrayActions, summary: () => { active: number; queued: number; speed: number }): Tray {
  const tray = new Tray(icon)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show VIDown Pro', click: actions.show },
      { label: 'Mini window', click: actions.mini },
      { type: 'separator' },
      { label: 'Pause all', click: actions.pauseAll },
      { label: 'Resume all', click: actions.resumeAll },
      { type: 'separator' },
      { label: 'Quit', click: actions.quit }
    ])
  )
  tray.on('click', actions.show)
  const timer = setInterval(() => {
    if (tray.isDestroyed()) clearInterval(timer) // destroyed on quit
    else tray.setToolTip(trayTooltip(summary()))
  }, 2000)
  tray.setToolTip(trayTooltip(summary()))
  return tray
}
