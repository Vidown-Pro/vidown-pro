import { contextBridge } from 'electron'

// shortcut: empty bridge until Task 9 wires the typed Api
contextBridge.exposeInMainWorld('api', {})
