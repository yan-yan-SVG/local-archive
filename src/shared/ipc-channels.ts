/**
 * IPC 通道名常量。
 *
 * 独立成文件的原因：types.ts 保持「纯类型」，不含运行时值，
 * 避免 esbuild 在打包 preload 时为纯类型模块生成空运行时代码。
 */
export const IPC = {
  // 资源 CRUD
  RESOURCE_LIST: 'resource:list',
  RESOURCE_GET: 'resource:get',
  RESOURCE_CREATE: 'resource:create',
  RESOURCE_UPDATE: 'resource:update',
  RESOURCE_DELETE: 'resource:delete',
  RESOURCE_BATCH: 'resource:batch',
  RESOURCE_STATS: 'resource:stats',
  RESOURCE_EXPORT_SELECTED: 'resource:exportSelected',

  // 凭证与订阅
  SECRET_REVEAL: 'secret:reveal',
  SECRET_UPDATE: 'secret:update',
  SECRET_DASHBOARD: 'secret:dashboard',
  SECRET_PRESETS: 'secret:presets',
  CLIPBOARD_WRITE: 'clipboard:write',
  CLIPBOARD_CLEAR: 'clipboard:clear',

  // 抓取
  META_FETCH: 'meta:fetch',

  // 分类 / 标签
  CATEGORY_RENAME: 'category:rename',
  CATEGORY_DELETE: 'category:delete',
  TAG_RENAME: 'tag:rename',
  TAG_DELETE: 'tag:delete',

  // 筛选条件
  FILTER_LIST: 'filter:list',
  FILTER_SAVE: 'filter:save',
  FILTER_DELETE: 'filter:delete',

  // 设置
  SETTINGS_GET: 'settings:get',
  SETTINGS_SET: 'settings:set',

  // 桌面集成（Windows 原生能力）
  GET_CAPABILITIES: 'desktop:capabilities',
  TEST_NOTIFICATION: 'desktop:testNotification',

  // 数据管理
  IMPORT_PICK_AND_PREVIEW: 'import:pickAndPreview',
  IMPORT_COMMIT: 'import:commit',
  EXPORT_ALL: 'data:exportAll',
  BACKUP_NOW: 'data:backupNow',
  BACKUP_LIST: 'data:backupList',
  BACKUP_RESTORE: 'data:backupRestore',
  OPEN_PATH: 'shell:openPath',
  SHOW_ITEM: 'shell:showItem',
  OPEN_EXTERNAL: 'shell:openExternal',
  PICK_LOCAL_FILE: 'dialog:pickLocalFile',
  DATA_STATS: 'data:stats',
  RELOAD: 'data:reload',

  // 窗口
  WIN_QUICK_ADD: 'win:quickAdd',
  WIN_SETTINGS: 'win:settings',
  WIN_MINIMIZE: 'win:minimize',
  WIN_MAXIMIZE: 'win:maximize',
  WIN_CLOSE: 'win:close',
  WIN_IS_MAXIMIZED: 'win:isMaximized',
  WIN_SET_THEME: 'win:setTheme',
  APP_QUIT: 'app:quit',

  // 事件（主进程 → 渲染进程）
  EVT_QUICK_ADD: 'evt:quickAdd',
  EVT_DATA_CHANGED: 'evt:dataChanged',
  EVT_THEME_CHANGED: 'evt:themeChanged',
  EVT_TOAST: 'evt:toast',
  EVT_CLIPBOARD_CLEARED: 'evt:clipboardCleared',
  EVT_FOCUS_ALERTS: 'evt:focusAlerts',
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];
