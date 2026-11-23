import { Menu, Tray } from 'electron'
import type { Strings } from './strings'

export interface TrayActions {
  show(): void
  mini(): void
  pauseAll(): void
  resumeAll(): void
  quit(): void
}

/** Tray icon that keeps the app reachable while the window is hidden. Labels follow the current language. */
export function createTray(
  icon: string,
  actions: TrayActions,
  summary: () => { active: number; queued: number; speed: number },
  text: () => Strings
): Tray {
  const tray = new Tray(icon)
  // built on every open, so a language change shows up without restarting
  const menu = (): Menu => {
    const s = text()
    return Menu.buildFromTemplate([
      { label: s.trayShow, click: actions.show },
      { label: s.trayMini, click: actions.mini },
      { type: 'separator' },
      { label: s.trayPauseAll, click: actions.pauseAll },
      { label: s.trayResumeAll, click: actions.resumeAll },
      { type: 'separator' },
      { label: s.trayQuit, click: actions.quit }
    ])
  }
  tray.on('right-click', () => tray.popUpContextMenu(menu()))
  tray.on('click', actions.show)
  const refresh = (): void => tray.setToolTip(text().tooltip(summary()))
  const timer = setInterval(() => {
    if (tray.isDestroyed())
      clearInterval(timer) // destroyed on quit
    else refresh()
  }, 2000)
  refresh()
  return tray
}
