/**
 * Preload 桥接：把主进程能力以白名单方式暴露给渲染进程。
 * 渲染进程开启 contextIsolation 且关闭 nodeIntegration，只能通过这里访问数据。
 */
import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc-channels';
import type { AppSettings, VaultAPI } from '../shared/types';

const api: VaultAPI = {
  getCapabilities: () => ipcRenderer.invoke(IPC.GET_CAPABILITIES),
  testNotification: () => ipcRenderer.invoke(IPC.TEST_NOTIFICATION),

  listResources: (query) => ipcRenderer.invoke(IPC.RESOURCE_LIST, query),
  getResource: (id) => ipcRenderer.invoke(IPC.RESOURCE_GET, id),
  createResource: (data) => ipcRenderer.invoke(IPC.RESOURCE_CREATE, data),
  updateResource: (id, patch) => ipcRenderer.invoke(IPC.RESOURCE_UPDATE, id, patch),
  deleteResources: (ids) => ipcRenderer.invoke(IPC.RESOURCE_DELETE, ids),
  batchUpdate: (ids, action) => ipcRenderer.invoke(IPC.RESOURCE_BATCH, ids, action),
  getStats: () => ipcRenderer.invoke(IPC.RESOURCE_STATS),
  exportSelected: (ids) => ipcRenderer.invoke(IPC.RESOURCE_EXPORT_SELECTED, ids),

  fetchMeta: (url) => ipcRenderer.invoke(IPC.META_FETCH, url),

  revealSecret: (id) => ipcRenderer.invoke(IPC.SECRET_REVEAL, id),
  updateSecret: (id, patch) => ipcRenderer.invoke(IPC.SECRET_UPDATE, id, patch),
  getDashboard: () => ipcRenderer.invoke(IPC.SECRET_DASHBOARD),
  getPresets: () => ipcRenderer.invoke(IPC.SECRET_PRESETS),
  writeClipboard: (text, sensitive) => ipcRenderer.invoke(IPC.CLIPBOARD_WRITE, text, sensitive),
  clearClipboard: () => ipcRenderer.invoke(IPC.CLIPBOARD_CLEAR),

  renameCategory: (from, to) => ipcRenderer.invoke(IPC.CATEGORY_RENAME, from, to),
  deleteCategory: (name) => ipcRenderer.invoke(IPC.CATEGORY_DELETE, name),
  renameTag: (from, to) => ipcRenderer.invoke(IPC.TAG_RENAME, from, to),
  deleteTag: (name) => ipcRenderer.invoke(IPC.TAG_DELETE, name),

  listFilters: () => ipcRenderer.invoke(IPC.FILTER_LIST),
  saveFilter: (name, query) => ipcRenderer.invoke(IPC.FILTER_SAVE, name, query),
  deleteFilter: (id) => ipcRenderer.invoke(IPC.FILTER_DELETE, id),

  getSettings: () => ipcRenderer.invoke(IPC.SETTINGS_GET),
  setSettings: (patch) => ipcRenderer.invoke(IPC.SETTINGS_SET, patch),

  pickAndPreviewImport: () => ipcRenderer.invoke(IPC.IMPORT_PICK_AND_PREVIEW),
  commitImport: (preview, dedupe) => ipcRenderer.invoke(IPC.IMPORT_COMMIT, preview, dedupe),
  pickLocalFile: () => ipcRenderer.invoke(IPC.PICK_LOCAL_FILE),
  exportAll: () => ipcRenderer.invoke(IPC.EXPORT_ALL),
  backupNow: () => ipcRenderer.invoke(IPC.BACKUP_NOW),
  listBackups: () => ipcRenderer.invoke(IPC.BACKUP_LIST),
  restoreBackup: (path) => ipcRenderer.invoke(IPC.BACKUP_RESTORE, path),
  openPath: (path) => ipcRenderer.invoke(IPC.OPEN_PATH, path),
  showItem: (path) => ipcRenderer.invoke(IPC.SHOW_ITEM, path),
  openExternal: (url) => ipcRenderer.invoke(IPC.OPEN_EXTERNAL, url),
  reloadData: () => ipcRenderer.invoke(IPC.RELOAD),

  quickAdd: (kind) => ipcRenderer.invoke(IPC.WIN_QUICK_ADD, kind),
  openSettings: () => ipcRenderer.invoke(IPC.WIN_SETTINGS),
  minimize: () => ipcRenderer.invoke(IPC.WIN_MINIMIZE),
  maximize: () => ipcRenderer.invoke(IPC.WIN_MAXIMIZE),
  close: () => ipcRenderer.invoke(IPC.WIN_CLOSE),
  isMaximized: () => ipcRenderer.invoke(IPC.WIN_IS_MAXIMIZED),
  setTheme: (theme) => ipcRenderer.invoke(IPC.WIN_SET_THEME, theme),
  quit: () => ipcRenderer.invoke(IPC.APP_QUIT),

  onQuickAdd: (cb) => {
    const handler = (_e: unknown, kind?: Parameters<typeof cb>[0]) => cb(kind);
    ipcRenderer.on(IPC.EVT_QUICK_ADD, handler);
    return () => ipcRenderer.removeListener(IPC.EVT_QUICK_ADD, handler);
  },
  onDataChanged: (cb) => {
    const handler = () => cb();
    ipcRenderer.on(IPC.EVT_DATA_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.EVT_DATA_CHANGED, handler);
  },
  onThemeChanged: (cb) => {
    const handler = (_e: unknown, theme: AppSettings['theme']) => cb(theme);
    ipcRenderer.on(IPC.EVT_THEME_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.EVT_THEME_CHANGED, handler);
  },
  onToast: (cb) => {
    const handler = (_e: unknown, msg: string, kind: 'info' | 'error' | 'success') => cb(msg, kind);
    ipcRenderer.on(IPC.EVT_TOAST, handler);
    return () => ipcRenderer.removeListener(IPC.EVT_TOAST, handler);
  },
  onClipboardCleared: (cb) => {
    const handler = () => cb();
    ipcRenderer.on(IPC.EVT_CLIPBOARD_CLEARED, handler);
    return () => ipcRenderer.removeListener(IPC.EVT_CLIPBOARD_CLEARED, handler);
  },
  onFocusAlerts: (cb) => {
    const handler = () => cb();
    ipcRenderer.on(IPC.EVT_FOCUS_ALERTS, handler);
    return () => ipcRenderer.removeListener(IPC.EVT_FOCUS_ALERTS, handler);
  },

  platform: process.platform,
  version: process.versions.electron ?? '',
};

contextBridge.exposeInMainWorld('vault', api);
