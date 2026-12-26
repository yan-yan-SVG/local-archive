# Local Archive · 本地资源档案

> **让每个资源都有坐标。**
> 本地数字资源档案 —— 快速录入、全文检索、多维筛选、凭证加密与备份恢复。数据全部保存在本机，不联网、不上传。

[![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

| 主界面（三栏 + Vault Core） | 订阅看板 |
|---|---|
| 左导航 / 中列表 / 右详情，空详情渲染可交互三维核心 | 余额分币种汇总、到期三级提醒 |
| ![主界面](./docs/images/全部资源1.png) | ![看板](./docs/images/收藏2.png) |

| 凭证详情（DPAPI 掩码） | 服务商预设（31 家） |
|---|---|
| API Key 默认掩码，余额与到期就地编辑 | 选预设自动填官网、币种、套餐与标签 |
| ![凭证详情](./docs/images/全部资源4.png) | ![预设](./docs/images/全部资源2.png) |

---

## 目录

- [1. 快速开始](#1-快速开始)
  - [1.1 环境准备](#11-环境准备)
  - [1.2 依赖安装](#12-依赖安装)
  - [1.3 配置文件说明](#13-配置文件说明)
  - [1.4 启动命令速查](#14-启动命令速查)
  - [1.5 开发模式与生产构建](#15-开发模式与生产构建)
  - [1.6 本地访问地址](#16-本地访问地址)
  - [1.7 常见启动报错与解决方法](#17-常见启动报错与解决方法)
- [2. 功能总览](#2-功能总览)
- [3. 界面预览 (20 张截图 + 1 段演示视频)](#3-界面预览-20-张截图--1-段演示视频)
  - [3.1 主界面与资源浏览](#31-主界面与资源浏览)
  - [3.2 凭证与订阅](#32-凭证与订阅)
  - [3.3 筛选、收藏与组织](#33-筛选收藏与组织)
  - [3.4 批量录入与编辑器](#34-批量录入与编辑器)
  - [3.5 设置窗口](#35-设置窗口)
  - [3.6 演示视频](#36-演示视频)
- [4. 逐模块功能与实现](#4-逐模块功能与实现)
  - [4.1 系统架构](#41-系统架构)
  - [4.2 主进程模块](#42-主进程模块)
  - [4.3 预加载桥接层 (preload)](#43-预加载桥接层-preload)
  - [4.4 渲染进程模块](#44-渲染进程模块)
  - [4.5 核心业务流程](#45-核心业务流程)
- [5. 数据模型与 E-R 图](#5-数据模型与-e-r-图)
  - [5.1 E-R 图](#51-e-r-图)
  - [5.2 实体字段说明表](#52-实体字段说明表)
  - [5.3 全文索引原理](#53-全文索引原理)
- [6. API 接口文档](#6-api-接口文档)
  - [6.1 通道命名规范](#61-通道命名规范)
  - [6.2 资源 CRUD](#62-资源-crud)
  - [6.3 凭证与订阅](#63-凭证与订阅)
  - [6.4 分类、标签与筛选条件](#64-分类标签与筛选条件)
  - [6.5 设置与系统能力](#65-设置与系统能力)
  - [6.6 数据管理](#66-数据管理)
  - [6.7 窗口控制](#67-窗口控制)
  - [6.8 主进程推送事件](#68-主进程推送事件)
- [7. 目录结构说明](#7-目录结构说明)
- [8. 测试说明](#8-测试说明)
- [9. 部署与打包](#9-部署与打包)
- [10. 常见问题 FAQ](#10-常见问题-faq)
- [11. 已知限制](#11-已知限制)
- [12. 许可证与合规说明](#12-许可证与合规说明)

---

## 1. 快速开始

### 1.1 环境准备

| 项目 | 要求 | 说明 |
|---|---|---|
| **Node.js** | **≥ 20**（推荐 20 LTS 或 22） | 主进程运行时为 Node 24，但编译目标为 `node20`。本文档验证环境：Node `v22.22.2` |
| **npm** | ≥ 10 | 依赖安装与脚本调度。验证环境：`10.9.7` |
| **操作系统** | Windows 10 / 11（x64 打包目标） | 开发可在其他平台运行，但 Windows 专属能力（DPAPI、云母材质、任务栏角标、开机自启）会降级 |
| **磁盘空间** | ≥ 3 GB | 依赖约 700 MB + Electron 运行时约 250 MB + 打包产物约 500 MB |
| **显卡** | 非必需 | 无 GPU 环境可用 `--disable-gpu` 启动；凭证星图走 Canvas2D，**不依赖 WebGL** |

> **提示**
> 本项目是 **Electron 桌面应用**，不是网页服务器。`npm run dev` 启动后要看的是**桌面窗口**，不是浏览器标签页。开发模式下 Vite 会在 `http://localhost:5273` 提供渲染层服务，但该地址仅供 Electron 内部加载。

**检查环境**：

```bash
node -v    # 应输出 v20.x 或更高
npm -v     # 应输出 10.x 或更高
```

### 1.2 依赖安装

```bash
cd resource-vault

# 安装全部依赖（首次执行会自动触发 postinstall 生成应用图标）
npm install
```

`postinstall` 钩子（`scripts/postinstall.mjs`）检测 `build/icon.ico` 是否存在，缺失则调用 `scripts/make-icon.cjs` 用纯代码绘制「坐标缎带」图标：

```js
// scripts/postinstall.mjs
const ico = path.join(root, 'build', 'icon.ico');
if (!fs.existsSync(ico)) {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'make-icon.cjs')], { stdio: 'inherit' });
}
```

> **国内网络提示**
> 若 Electron 二进制下载超时，先设镜像再安装：
> ```bash
> # CMD
> set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
> # PowerShell
> $env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
> npm install
> ```

### 1.3 配置文件说明

本项目**没有 `.env` 文件**，配置分散在三处，职责清晰：

| 配置位置 | 类型 | 作用 | 何时修改 |
|---|---|---|---|
| `package.json` | 项目清单 | 依赖、脚本命令、产品元信息（`name` / `version` / `main`） | 加依赖或加脚本时 |
| `vite.config.ts` | 构建配置 | 渲染层入口、输出目录、别名、开发端口 | 改打包目标或端口时 |
| `electron-builder.yml` | 打包配置 | 输出目录、NSIS 选项、图标、extraResources | 改安装包行为时 |
| `tsconfig.json` | 类型配置 | strict 模式、路径别名 `@shared/*` | 一般不动 |

#### 关键配置项详解

**`vite.config.ts`** —— 渲染层构建：

```ts
export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',                                   // 相对路径，打包后用 file:// 加载
  plugins: [react()],
  resolve: {
    alias: { '@shared': resolve(__dirname, 'src/shared') },
  },
  build: {
    outDir: resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
    target: 'chrome152',                        // Electron 44 = Chromium 152
    sourcemap: false,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {                                   // 三个窗口入口
        index: resolve(__dirname, 'src/renderer/index.html'),
        quick: resolve(__dirname, 'src/renderer/quick.html'),
        settings: resolve(__dirname, 'src/renderer/settings.html'),
      },
    },
  },
  server: { port: 5273, strictPort: true },     // 端口被占用时直接报错而非静默换端口
});
```

**`electron-builder.yml`** —— 打包配置关键项：

```yaml
appId: com.localarchive.app
productName: Local Archive
directories:
  output: dist-package                         # 固定输出目录，npm run clean 可一次清干净
  buildResources: build
files:
  - dist/**/*
  - package.json
extraResources:
  - from: build                                 # 托盘与窗口图标（asar 内不便读二进制）
    to: build
    filter: [icon.png, icon.ico, tray.ico, tray.png, tray@2x.png, tray-*.png]
  - from: LICENSE                               # MIT 许可的署名义务
    to: LICENSE
asar: true
electronDist: node_modules/electron/dist        # 复用本地 Electron，不二次下载
win:
  target:
    - { target: nsis,     arch: [x64] }
    - { target: portable, arch: [x64] }
  icon: build/icon.ico
  artifactName: ${productName}-${version}-${arch}.${ext}
  executableName: LocalArchive
nsis:
  oneClick: false                               # 显示安装向导而非静默安装
  perMachine: false                            # 默认装到用户目录，无需管理员权限
  allowToChangeInstallationDirectory: true     # 允许改安装路径（如 D 盘）
  installerLanguages: [zh_CN]
  language: 2052                               # 简体中文
  createDesktopShortcut: true
  createStartMenuShortcut: true
  shortcutName: Local Archive
```

**运行时配置**（用户在应用内配置，持久化于数据文件）：

| 文件 | 位置 | 内容 |
|---|---|---|
| `vault-data.json` | `%APPDATA%\Local Archive\` | 主数据：资源、分类、标签、筛选条件、设置 |
| `vault-data.json.bak` | 同上 | 上一次写入的快照（原子写入时自动生成） |
| `health.json` | 同上 | GPU 故障计数、渲染进程恢复次数 |
| `notify-state.json` | 同上 | 通知去重记录与最后检查日期 |
| `Local State` | 同上 | Chromium 密钥存储，**DPAPI 解密必需**，不可删除 |
| `backups/` | 同上 | 自动备份快照，默认保留最近 10 份 |

> **重要**
> `Local State` 存放 safeStorage 的加密密钥。删除它会导致所有 API Key、登录密码与 2FA 种子**永久无法解密**。内置的旧品牌数据迁移（`src/main/user-data-migration.ts`）会自动搬运该文件。

### 1.4 启动命令速查

| 命令 | 作用 | 需要网络 |
|---|---|---|
| `npm run dev` | **开发模式**：Vite HMR + esbuild watch + Electron | 否 |
| `npm start` | 生产模式启动（先构建，不加热更新） | 否 |
| `npm run build` | 构建主进程 + 渲染进程到 `dist/` | 否 |
| `npm run typecheck` | TypeScript strict 全量类型检查 | 否 |
| `npm test` | 12 套断言 + 类型检查，共 **800 项** | 否 |
| `npm run dist` | 打包 Windows 安装包 + 免安装版 | 首次需联网 |
| `npm run dist:dir` | 仅解包目录（快速验证，不生成安装包） | 否 |
| `npm run test:e2e` | 端到端冒烟测试（真启动打包产物） | 否 |
| `npm run test:ui` | 离屏渲染截图（输出 26 张到 `screenshots/`） | 否 |
| `npm run test:crypto` | 在真实 Electron 中验证 DPAPI 链路（需 GUI） | 否 |
| `npm run icon` | 重新生成应用图标 | 否 |
| `node scripts/clean.mjs --all` | 清理全部构建产物 | 否 |

### 1.5 开发模式与生产构建

#### 开发模式（推荐日常使用）

```bash
npm run dev
```

`scripts/dev.mjs` 会**并行**拉起三个进程并串联等待：

```js
// scripts/dev.mjs
async function main() {
  procs.push(run(npm, ['run', 'dev:renderer']));                  // 1. Vite dev server
  procs.push(run('node', ['scripts/build-main.mjs', '--watch']));  // 2. esbuild watch

  await waitFor('http://localhost:5273/index.html');               // 3. 等 Vite 就绪
  await new Promise((r) => setTimeout(r, 1800));                   //    等 esbuild 首次产出

  const child = run(electronBin, ['.'], {                          // 4. 启动 Electron
    env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5273', NODE_ENV: 'development' },
  });
}
```

| 子进程 | 命令 | 监听内容 | 产物 |
|---|---|---|---|
| 渲染层 | `vite --config vite.config.ts` | `src/renderer/**` | 内存（浏览器直接访问） |
| 主进程 | `node scripts/build-main.mjs --watch` | `src/main/**`、`src/preload/**` | `dist/main/index.js`、`dist/preload/index.js` |
| 应用 | `electron .` | — | 桌面窗口 |

主进程代码变更后 esbuild 会重新产出，但 **Electron 需要手动重启**（Ctrl+C 后重新 `npm run dev`）。渲染层改动即时热更新。

> **提示**
> `src/main/index.ts` 用 `const isDev = !app.isPackaged` 判断环境。开发态加载 `http://localhost:5273/index.html`，生产态加载 `file://.../dist/renderer/index.html`，由 `rendererUrl()` 统一分发：

```ts
function rendererUrl(page: string): string {
  return isDev
    ? `${DEV_SERVER}/${page}.html`
    : `file://${path.join(__dirname, '../renderer', page)}.html`;
}
```

#### 生产构建

```bash
npm run build          # 等价于 build:main + build:renderer
npm start              # 构建并以生产模式启动 Electron
```

构建分两段，各用不同工具：

| 阶段 | 工具 | 输入 | 输出 | 原因 |
|---|---|---|---|---|
| `build:main` | **esbuild** | `src/main/index.ts`、`src/preload/index.ts` | `dist/main/index.js`、`dist/preload/index.js` | CJS 格式对 Electron 兼容性最好、启动最快；preload 必须为 CJS |
| `build:renderer` | **Vite** | 三个 HTML 入口 | `dist/renderer/` | 产物按 chunk 拆分，Three.js 等重依赖独立成块按需加载 |

esbuild 配置要点（`scripts/build-main.mjs`）：

```js
const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external: ['electron', ...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
};
```

`electron` 与 Node 内置模块保持外部引用，不打进产物 —— 由 Electron 运行时提供。

### 1.6 本地访问地址

| 地址 | 何时可访问 | 说明 |
|---|---|---|
| **桌面窗口** | `npm run dev` / `npm start` 后 | **主要使用方式**。托盘 + 主窗口 + 可选快速添加 / 设置窗口 |
| `http://localhost:5273/index.html` | 开发模式运行中 | Vite dev server。**不建议直接在浏览器打开** —— 缺少 preload 桥接，`window.vault` 为 `undefined`，界面会白屏报错 |
| `http://localhost:5273/quick.html` | 开发模式运行中 | 快速添加窗口入口 |
| `http://localhost:5273/settings.html` | 开发模式运行中 | 设置窗口入口 |
| `file://.../dist/renderer/index.html` | 生产构建后 | 打包态由主进程自动加载 |

> **提示**
> 想在浏览器里调试界面，可临时在 `src/renderer/src/lib.ts` 中把 `api` 换成 mock 对象，但**不要提交**这份改动。

### 1.7 常见启动报错与解决方法

| 现象 | 根因 | 解决办法 |
|---|---|---|
| `Error: Cannot find module 'electron'` 或 `Electron failed to install correctly` | npm 安装时二进制下载失败 | 设 `ELECTRON_MIRROR` 镜像后重装；或手动执行 `node node_modules/electron/install.js` |
| `GPU process isn't usable` / `ERR_FAILED`（页面加载失败） | 无 GPU 环境（服务器 / CI / 容器 / 虚拟机） | 追加 `--no-sandbox --disable-gpu` 参数。`test:e2e` 与 `test:ui` 已内置 |
| `Port 5273 is already in use` | Vite 端口被占用 | 关闭占用进程（`netstat -ano \| findstr :5273`），或改 `vite.config.ts` 的 `server.port` 并同步改 `scripts/dev.mjs` 的 `waitFor` 地址与 `VITE_DEV_SERVER_URL` |
| `electron-builder` 报 `icon.ico` 缺失 | 未生成图标 | 执行 `npm run icon` |
| NSIS 工具链下载超时 | 网络受限 | `$env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'` 后重试 |
| 打包报 `Error during a trash operation` | 环境启用删除保护 | `node scripts/clean.mjs --all` 清理后重试；仍失败则手动在资源管理器中删除并用 Shift+Delete |
| 启动后**看不到窗口** | 记住的窗口坐标落在已拔掉的外接显示器上 | `safeWindowBounds()` 会校验坐标是否仍在任一显示器工作区内，校验失败回退默认尺寸；若仍异常，删除 `vault-data.json` 中的 `settings.windowBounds` |
| 快捷键按了没反应 | 被 QQ / 微信 / 输入法占用 | 设置 → 快捷键重新录制，换用 `Ctrl+Alt+V` 之类组合 |
| 打开设置窗口闪白 | 旧版本缺陷（窗口未读取主题） | 当前版本三个窗口统一在启动时套用主题；若复现请确认用的是本仓库构建的版本 |
| 空详情的 3D 核心显示成徽记 | WebGL / Three.js 初始化失败 | 属**自动降级**，搜索、录入、筛选、打开资源均不受影响；需 3D 请更新显卡驱动或关闭系统「减少动态效果」 |
| `Cannot find module 'papaparse'` | 依赖未装全 | `npm install` 重新安装 |

---

## 2. 功能总览

| 模块 | 能力 | 主要实现文件 |
|---|---|---|
| **资源记录** | 链接 / 本地文件 / 笔记 / 凭证四类，分类、标签、收藏、自定义字段 | `src/main/repository.ts` |
| **凭证与订阅** | DPAPI 加密、掩码展示、余额与到期管理、31 家服务商预设 | `src/main/crypto.ts`、`src/shared/providers.ts` |
| **TOTP 动态码** | 本地算 6 位验证码，RFC 6238 标准，30 秒周期 | `src/renderer/src/lib/totp.ts` |
| **批量账号包** | 粘贴 `账号----密码----2FA种子` 自动拆条，多格式容错 | `src/renderer/src/lib/bundle.ts` |
| **全文检索** | 自研 bigram 倒排索引，中文单字 / 双字均可命中 | `src/main/search-index.ts` |
| **命令面板** | `Ctrl+P` 统一入口，23 条命令分 7 组，中文模糊匹配 | `src/renderer/src/components/CommandPalette.tsx` |
| **密钥生成器** | 6 种预设，CSPRNG 随机，实时熵值与改进建议 | `src/renderer/src/lib/generator.ts` |
| **订阅看板** | 余额分币种汇总、到期三级分轨、支出年化估算 | `src/renderer/src/components/SubscriptionBoard.tsx` |
| **关系可视化** | 二维图谱 + 三维凭证星图（Canvas2D，不依赖 WebGL） | `src/renderer/src/components/CredentialGraph.tsx`、`CredentialGalaxy.tsx` |
| **数据安全** | 原子写入、损坏自愈、自动备份、一键恢复 | `src/main/store.ts`、`src/main/backup.ts` |
| **桌面集成** | 托盘常驻、全局快捷键、任务栏角标、JumpList、开机自启 | `src/main/index.ts` |

---

## 3. 界面预览 (20 张截图 + 1 段演示视频)

> 全部截图位于 `docs/images/`，按功能模块分类插入。视频位于 `docs/videos/`。

### 3.1 主界面与资源浏览

#### 主界面全貌

三栏布局：左侧分类标签导航、中间资源列表、右侧详情面板。空详情区渲染可交互的 **Vault Core** 三维档案核心 —— 环绕的 4 张档案卡片与 9 个轨道珠点映射当前结果的真实资源。

![主界面 · 全部资源](./docs/images/全部资源1.png)

> **图 1**　主界面「全部资源」视图。左栏为分类与标签树（6 个分类、7 个标签，右侧带条目数）；中栏为资源列表，表头含标题 / 外链 / 标签 / 链接·副链 / 更新时间，密钥以 `sk-••••••••ghij` 形式掩码展示，余额以红色标注；右栏为 Vault Core 三维舞台，下方「1 / 0 / 4 / 9」分别表示笔记、文件、链接与密钥数。底部状态栏显示「共 14 条 · 今日新增 0」与「数据体积 15.4 KB」。

#### 服务商预设选择

录入凭证时先选服务商，程序自动填好官网、控制台链接、默认币种、套餐候选与标签。

![选择服务商](./docs/images/全部资源2.png)

> **图 2**　「选择服务商」对话框，按分组排列 31 个预设（图中可见「AI 大模型（14）」分组：OpenAI、Anthropic Claude、DeepSeek、Moonshot Kimi、智谱 GLM、百度智能云千帆、阿里云百炼、OpenRouter、Google Gemini、Hugging Face、火山引擎、ChatGPT Plus、Claude Pro/Max）。每个卡片带品牌色图标与一句话说明；顶部提供搜索框（可搜 openai / 阿里 / vps）；底部有「不使用预设，手动填写」出口。

#### 详情面板（就地编辑）

选中资源后右栏展开详情，标题、分类、标签、备注、自定义字段均可直接编辑，失焦自动保存。

![详情面板](./docs/images/全部资源6.png)

> **图 3**　凭证详情面板。顶部为资源类型标签（生图密钥）、标题与收藏星标；「凭证与订阅」区块显示服务商徽标、账号、API Key（掩码 + 复制 + 显示按钮）、登录密码；「使用中」区块登记这把密钥正在被哪些应用使用；下方是余额（¥0.00）、到期（未设置）、分类、标签与备注。批量选中时列表上方出现批量操作条（收藏 / 取消收藏 / 添加标签 / 移动分类 / 导出 / 删除 / 取消选择）。

#### 快速添加窗口的三种形态

`Ctrl+Shift+V` 唤起无边框置顶窗口，失焦自动隐藏。顶部三个页签切换录入类型。

**① 网页链接** —— 粘贴后自动抓取页面标题：

![快速添加 · 网页链接](./docs/images/全部资源4.png)

> **图 4**　快速添加窗口「网页链接」页签。输入框提示「粘贴网址链接，停止输入后自动抓取标题」；下方为标题、分类、标签、描述、备注与「加入收藏」勾选框；底部有「保存」「保存并继续」按钮与快捷键提示（`Ctrl+Enter` 保存 / `Esc` 关闭）。

**② 本地文件** —— 选择本地文件后自动推断类型：

![快速添加 · 本地文件](./docs/images/全部资源5.png)

> **图 5**　快速添加窗口「本地文件」页签。标题下方为路径选择框与「选择」按钮（可一键在资源管理器中定位）；其余字段同上。

**③ 笔记备忘** —— 纯文本记录：

![快速添加 · 笔记备忘](./docs/images/全部资源7.png)

> **图 6**　快速添加窗口「笔记备忘」页签。标题占位符提示「输入笔记标题（可留空）」，正文区占位符提示「笔记内容（标题留空则自动用作标题）」。

### 3.2 凭证与订阅

#### 全部凭证

按类型筛选出全部凭证与订阅，掩码、余额、到期一览无余。

![全部凭证](./docs/images/全部凭证.png)

> **图 7**　「全部凭证」视图（9 条）。当前筛选条件标签为「类型：凭证订阅 ×」+「清除全部」。列表中 `dryailoy` 与 `exoticquilt` 带绿色「使用中」标签，说明密钥正在被登记的应用使用；余额列显示 ¥49.00 与 ¥24.00。

#### 添加凭证 / 订阅

点「+ 添加凭证」打开完整录入表单，服务商预设、密钥、余额、到期一次填齐。

![添加凭证](./docs/images/全部资源3.png)

> **图 8**　「添加凭证 / 订阅」对话框。顶部可展开「选择服务商预设」；主体依次为名称、账号 / 用户名、API Key / 令牌（旁附生成与显示按钮）、登录密码、正在使用（应用 / 项目 / 客户）。「余额与订阅」分组含当前余额与币种（CNY）、套餐名称、到期日期与计费周期（月付 / 季付 / 年付 / 自动续费快捷选项）、额度说明。

#### 余额不足

一键筛出余额低于阈值的凭证。

![余额不足](./docs/images/余额不足.png)

> **图 9**　「余额不足」视图（3 条）。三条记录的余额均为 ¥0.00，以红色高亮 —— 这些是已耗尽但尚未补充的账户。右栏 Vault Core 同步显示「3 条资源已定位」。

#### 订阅看板

`Ctrl+B` 切换到看板视图，余额、到期与支出统计一屏概览。

![订阅看板](./docs/images/收藏2.png)

> **图 10**　订阅看板。顶部四张统计卡：用户余额统计 ¥269.00、订阅支出（按套餐估算）、月度支出估算、30 天内到期 0 项；下方「凭证关系通道」说明本视图的来源；「余额不足」分组逐条列出待处理账户与余额金额。

### 3.3 筛选收藏与组织

#### 最近七天

侧栏快捷筛选，命中条数实时显示在侧栏条目右侧。

![最近七天](./docs/images/最近七天.png)

> **图 11**　「最近 7 天」视图（14 条，即全部记录）。侧栏「最近 7 天」条目右侧显示命中数 14；顶部筛选条件标签为「最近 7 天新增 ×」+「清除全部」。

#### 收藏视图

只看收藏项。

![收藏视图](./docs/images/收藏1.png)

> **图 12**　「收藏」视图（1 条），仅显示带星标的「Claude常用指令」。侧栏「收藏」条目右侧标注数量 1。

#### 时间范围筛选

点击工具栏「时间范围」打开，支持按创建 / 更新时间或到期时间筛选。

![时间范围筛选](./docs/images/筛选.png)

> **图 13**　「按时间范围筛选」对话框。含「时间范围」文本段（支持自定义描述）、起止日期选择器（`年/月/日`）、以及四个快捷区间按钮：最近 7 天 / 最近 30 天 / 最近 90 天 / 最近一年。

#### 分类与标签

侧栏是分类与标签的主入口，支持重命名与删除。

![分类和标签](./docs/images/分类和标签.png)

> **图 14**　侧栏「分类」区共 6 项（公益APIKEY 8 条、Claude指令 2 条、公益中转站 1 条、前端 1 条、图片处理工具 1 条、codex指令 1 条），下方「标签」区共 7 个（AgentRouter中转站 8、2FA 5、Claude 2、前端视觉升级 1、图片 1、AgentRouter中转站、2FA 1、codex 1）。底部状态栏显示「共 14 条 · 今日新增 0」与「数据体积 15.4 KB」。

### 3.4 批量录入与编辑器

#### 批量导入账号

面向「一批账号，四个字段：账号、密码、密钥、余额」的场景。

![批量导入账号](./docs/images/批量导入账号.png)

> **图 15**　「批量录入账号」对话框。左侧大文本框直接粘贴账号包，每行一条，格式示例为 `账号----密码----密钥----余额`（余额可省略，密钥即 2FA 种子）；右侧「解析预览」按「账号 / 密码 / 密钥 / 余额」四列实时展示解析结果，逐条勾选后导入。下方为「服务商 / 分类」「标签」输入框与「余额追加」文本框（每行一条「账号还有 X 元」，会按账号自动关联）；底部显示已选条数、含密钥条数与余额合计，并提供「复制发货格式」「取消」「导入 N 条」。

### 3.5 设置窗口

设置窗口为独立窗口，左侧五个页签。

#### ① 常规

![设置 · 常规](./docs/images/设置1.png)

> **图 16**　「常规设置」页签。「外观」分组含主题（浅色 / 深色 / 跟随系统）、窗口材质（云母材质，Windows 11）、OLED 纯黑、强调色跟随系统。「窗口与托盘」分组含启动时最小化到托盘、关闭窗口时最小化到托盘、开机自启。窗口左下角显示版本信息「Local Archive v1.1.0 / Electron 44.7.0」。

#### ② 快捷键

![设置 · 快捷键](./docs/images/设置2.png)

> **图 17**　「全局快捷键」页签。两个可录制输入框分别对应「唤起快速添加窗口」（默认 `Control+Shift+V`）与「显示 / 隐藏主窗口」（默认 `Control+Shift+R`）；下方列出主窗口内快捷键一览（`Ctrl+P` 快速添加、`Ctrl+S` 保存当前筛选条件、`Ctrl+K` 添加凭证与订阅、`Ctrl+A` 全选、`Enter` 打开当前项、`Esc` 关闭弹窗等）。

#### ③ 自定义字段

![设置 · 自定义字段](./docs/images/设置3.png)

> **图 18**　「自定义字段」页签。三列表格：字段名称（显示在资源上）、类型（单行文本 / 下拉选项 / 日期 等）、选项（下拉选项时用逗号分隔）。默认三个字段：作者/来源（单行文本）、重要程度（下拉选项：高/中/低）、计划完成日期（日期）。每行右侧有删除按钮，底部为「+ 添加字段」。

#### ④ 安全与提醒

![设置 · 安全与提醒](./docs/images/设置4.png)

> **图 19**　「安全与提醒」页签。「凭证加密状态」显示加密后端为 **Windows DPAPI (safeStorage)**，并给出说明：密钥由 Windows 凭据管理器保管，不写入数据文件，即便 `vault-data.json` 被复制到其他电脑也无法解密；列表模式默认掩码，点击眼睛图标才解密。「剪贴板保护」可设置复制敏感信息后自动清空剪贴板的秒数（图中为 30 秒）。下方还有「到期与余额提醒」分组。

#### ⑤ 数据管理

![设置 · 数据管理](./docs/images/设置5.png)

> **图 20**　「数据管理」页签。「数据概览」显示资源条数、其中收藏数、分类/标签数量与数据文件体积。「导入与导出」提供「选择文件导入」（支持 CSV 与 JSON，可使用中文表头）与「导出全部数据」。下方「备份与恢复」含退出时自动备份勾选项、「立即备份」按钮与备份列表（每条可一键恢复）。

### 3.6 演示视频

完整功能演示，覆盖录入、检索、筛选、凭证管理与看板切换。

![演示视频封面](./docs/images/全部凭证.png)

> **视频**　`docs/videos/演示视频.mp4`（约 219 MB，MP4 格式）。使用支持 HTML5 视频的 Markdown 阅读器打开，或直接双击文件用系统播放器观看。

**本地播放方式**：

```bash
# Windows 默认播放器
start docs/videos/演示视频.mp4
```

**嵌入到支持 HTML5 的 Markdown 渲染器**：

```html
<video controls width="800">
  <source src="./docs/videos/演示视频.mp4" type="video/mp4">
  你的浏览器不支持 video 标签，请直接打开 docs/videos/演示视频.mp4
</video>
```

---

## 4. 逐模块功能与实现

### 4.1 系统架构

#### 进程分层

```mermaid
flowchart TB
    subgraph MAIN["主进程 · Node.js"]
        direction TB
        IDX["index.ts<br/>窗口 / 托盘 / 快捷键 / IPC 注册"]
        STO["store.ts<br/>原子写入 JSON<br/>tmp → bak → rename"]
        REP["repository.ts<br/>CRUD / 筛选 / 看板 / 统计"]
        CRY["crypto.ts<br/>DPAPI 加密 / 掩码 / 密钥识别"]
        SCH["search-index.ts<br/>bigram 倒排索引"]
        MET["metadata.ts<br/>链接标题抓取"]
        IMP["importer.ts<br/>CSV / JSON 解析"]
        BAK["backup.ts<br/>备份 / 恢复 / 导出"]
        NTY["notify.ts<br/>到期提醒调度（纯函数）"]
        PLT["platform.ts<br/>云母探测 / 系统强调色 / 角标"]
        MIG["user-data-migration.ts<br/>旧品牌数据目录迁移"]
    end

    subgraph PRELOAD["preload · contextBridge 白名单"]
        BRIDGE["index.ts<br/>exposeInMainWorld('vault', api)"]
    end

    subgraph RENDER["渲染进程 · Chromium"]
        APP["App.tsx<br/>主界面（列表 / 看板双视图）"]
        QUICK["QuickApp.tsx<br/>快速添加窗口"]
        SET["SettingsApp.tsx<br/>设置窗口（5 页签）"]
    end

    APP -->|ipcRenderer.invoke| BRIDGE
    QUICK --> BRIDGE
    SET --> BRIDGE
    BRIDGE -->|ipcMain.handle| IDX
    IDX --> REP
    IDX --> STO
    IDX --> BAK
    IDX --> NTY
    IDX --> PLT
    IDX --> MET
    IDX --> IMP
    IDX --> MIG
    REP --> CRY
    REP --> SCH
    REP --> STO
    REP -->|onChanged 广播| IDX
```

#### 安全边界

渲染进程开启 `contextIsolation`、关闭 `nodeIntegration`，**没有任何 Node 能力泄漏**：

```ts
// src/main/index.ts — 主窗口 webPreferences
webPreferences: {
  preload: path.join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: false,
  spellcheck: false,
},
```

三个 HTML 入口（`index.html` / `quick.html` / `settings.html`）**共用同一份 preload**，能力完全一致。

#### 数据流向

一次「筛选 + 列表刷新」的完整链路：

```mermaid
sequenceDiagram
    participant U as 用户
    participant R as App.tsx
    participant P as preload
    participant M as main/index.ts
    participant Repo as Repository
    participant S as JsonStore

    U->>R: 点击侧栏「全部凭证」
    R->>R: setActiveKind('secret') → 更新 query
    R->>P: api.listResources({ kinds: ['secret'] })
    P->>M: ipcRenderer.invoke('resource:list', query)
    M->>Repo: repository.list(query)
    Repo->>Repo: 分类/标签/时间/凭证条件逐项过滤
    Repo->>Repo: index.search(text) 取候选集
    Repo->>Repo: 按 sortBy 排序 + limit 截断
    Repo-->>M: Resource[]
    M-->>P: invoke resolve
    P-->>R: Resource[]
    R->>R: setItems(resources) → 列表重渲染
    R->>P: api.getDashboard()
    P->>M: invoke('secret:dashboard')
    M->>Repo: repository.dashboard()
    Repo-->>M: SubscriptionDashboard
    M-->>R: 看板数据
    R->>R: setDashboard() → 角标 / 看板刷新
    Note over R: 底部状态栏显示「共 N 条」
```

#### 写操作的统一提交路径

所有写操作都走 `Repository.commit()`，保证「内存数据 → 持久化 → 重建索引 → 广播」顺序一致：

```ts
// src/main/repository.ts
private commit(immediate = false): void {
  this.db.updatedAt = now();
  this.persist(this.db, immediate);   // → JsonStore.scheduleWrite(400ms 去抖)
  this.events.onChanged();            // → broadcastDataChanged() 广播给所有窗口
}
```

---

### 4.2 主进程模块

主进程位于 `src/main/`，共 11 个文件、约 3,100 行。

#### `index.ts` — 入口与生命周期（1,096 行）

| 职责 | 关键实现 |
|---|---|
| 窗口管理 | `createMainWindow()`、`createQuickWindow()`、`createSettingsWindow()` |
| 托盘 | `buildTray()`、`refreshTrayMenu()` |
| 全局快捷键 | `registerShortcuts()` |
| IPC 注册 | `registerIpc()`，47 处 `ipcMain.handle` |
| 通知调度 | `runNotifyCheck()`、`scheduleNotify()`、`catchUpNotify()` |
| 桌面集成 | `refreshTaskbarBadge()`、`buildJumpList()`、`applyLoginItem()` |
| 崩溃自愈 | `render-process-gone` → 计数重载；GPU 连续失败 2 次后禁用硬件加速 |

**主窗口创建**（关键参数）：

```ts
// src/main/index.ts
mainWindow = new BrowserWindow({
  ...safeWindowBounds(settings.windowBounds),
  minWidth: 940,
  minHeight: 600,
  show: false,
  backgroundColor: windowBackground(settings.theme),
  title: `${BRAND.name} ${BRAND.latin}`,
  icon: windowIcon(),
  autoHideMenuBar: true,
  roundedCorners: true,                          // Windows 11 原生圆角
  titleBarStyle: 'hidden',                       // 隐藏系统标题栏，保留原生按钮
  titleBarOverlay: titleBarOverlayOptions(settings.theme),
  ...(micaEnabled() ? { backgroundMaterial: 'mica' as const } : {}),
  webPreferences: { /* contextIsolation: true, nodeIntegration: false */ },
});
```

`safeWindowBounds()` 解决「拔掉外接显示器后窗口开到屏幕外」的问题：

```ts
function safeWindowBounds(b: AppSettings['windowBounds']) {
  const width  = Math.min(Math.max(b?.width  || 1280, 940), 8000);
  const height = Math.min(Math.max(b?.height || 820,  600), 8000);
  if (b?.x == null || b?.y == null) return { width, height };
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x! + 160 > a.x && b.x! < a.x + a.width - 40
        && b.y! + 40  > a.y && b.y! < a.y + a.height - 20;
  });
  return visible ? { x: b.x, y: b.y, width, height } : { width, height };
}
```

**托盘图标多 DPI 处理** —— 避免系统直接缩放大图导致发虚：

```ts
// src/main/index.ts — buildTray()
const traySizes = [16, 20, 24, 32, 40, 48, 64];
for (const dir of dirs) {
  let added = 0;
  for (const size of traySizes) {
    const file = path.join(dir, `tray-${size}.png`);
    if (!fs.existsSync(file)) continue;
    image.addRepresentation({ scaleFactor: size / 16, buffer: fs.readFileSync(file) });
    added++;
  }
  if (added > 0) break;
}
```

**崩溃自愈**：

```ts
mainWindow.webContents.on('render-process-gone', (_e, details) => {
  console.error('[renderer] 渲染进程异常退出：', details.reason, details.exitCode);
  if (rendererRecoveries >= 3) {
    toast('界面进程多次异常退出，请手动重启应用', 'error');
    return;
  }
  rendererRecoveries += 1;
  setTimeout(() => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload(); }, 600);
});
```

GPU 故障在 `app ready` **之前**判定，避免「开机即黑屏」：

```ts
if (health.gpuFailures >= 2) {
  app.disableHardwareAcceleration();
}
```

#### `store.ts` — 原子写入持久化（110 行）

`JsonStore<T>` 类提供三层保障：

| 方法 | 时机 | 机制 |
|---|---|---|
| `readSync()` | 启动时 | 依次尝试主文件 → `.bak` → `.tmp`，全失败才重建（保留 `.corrupt` 现场） |
| `scheduleWrite(value, 400)` | 常规写入 | 400ms 去抖 + 串行 Promise 队列 |
| `writeNow(value)` | 立即落盘 | 返回 Promise，关闭窗口到托盘时主动调用 |
| `flushSync(value)` | 退出前 | 同步写完再返回 |

```ts
// src/main/store.ts — doWrite()
private async doWrite(value: T): Promise<void> {
  const json = JSON.stringify(value, null, 2);
  await fsp.mkdir(path.dirname(this.filePath), { recursive: true });
  await fsp.writeFile(this.tmpPath, json, 'utf-8');          // 1) 写临时文件
  try {
    if (fs.existsSync(this.filePath)) {
      await fsp.copyFile(this.filePath, this.bakPath);        // 2) 旧主文件转 .bak
    }
  } catch (e) { console.warn('[store] 备份主文件失败', e); }
  await fsp.rename(this.tmpPath, this.filePath);             // 3) 原子替换
}
```

> **提示**
> 关闭主窗口（最小化到托盘）与快速添加窗口失焦隐藏时，都会**立即**触发一次 `writeNow()`，不存在「数据滞留内存」的窗口期。

#### `repository.ts` — 业务仓储层（996 行）

`Repository` 类是唯一的数据出入口。

| 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `list(query)` | `FilterQuery` | `Resource[]` | 多维筛选 + 排序 + 截断 |
| `get(id)` | `ID` | `Resource \| null` | 单条查询 |
| `create(data)` | `NewResource` | `Resource` | 新建，自动补 id 与时间戳 |
| `createMany(list)` | `NewResource[]` | `{ inserted, skipped }` | 批量导入 |
| `update(id, patch)` | `ID, Partial<Resource>` | `Resource \| null` | 局部更新，自动刷新 `updatedAt` |
| `updateSecret(id, patch)` | `ID, { secretValue?, password?, credential? }` | `Resource \| null` | 更新凭证字段，**写盘前加密** |
| `remove(ids)` | `ID[]` | `number` | 批量删除，同步清理分类标签 |
| `batch(ids, action)` | `ID[], BatchAction` | `number` | 批量收藏 / 加标签 / 移分类 / 改类型 / 顺延到期 / 删除 |
| `revealSecret(id)` | `ID` | `RevealedSecrets` | 解密返回明文，含失败字段诊断 |
| `dashboard()` | — | `SubscriptionDashboard` | 看板聚合数据 |
| `renameCategory(from, to)` | `string, string` | `number` | 重命名并同步所有关联资源 |
| `deleteCategory(name)` | `string` | `number` | 删除分类并清理引用 |
| `renameTag(from, to)` / `deleteTag(name)` | — | `number` | 同上，针对标签 |
| `listFilters()` / `saveFilter(name, query)` / `deleteFilter(id)` | — | `SavedFilter[]` / `SavedFilter` / `boolean` | 命名筛选条件 |
| `getSettings()` / `setSettings(patch)` | `Partial<AppSettings>` | `AppSettings` | 设置读写 |
| `stats()` | — | `Stats` | 侧栏统计与体积 |
| `exportAll()` | — | `Database` | 导出完整数据（备份 / 导出 JSON） |
| `replaceAll(db)` | `Database` | `void` | 恢复备份后整体替换 |

**筛选条件处理顺序**（`list()`）：收藏 → 类型 → 分类 → 标签 → 时间范围 → 凭证专属 → 全文 → 排序 → 截断。

```ts
// src/main/repository.ts — 标签双模式
if (tags && tags.length) {
  if (tagMode === 'all') {
    candidates = candidates.filter((r) => tags.every((t) => r.tags.includes(t)));
  } else {
    const set = new Set(tags);
    candidates = candidates.filter((r) => r.tags.some((t) => set.has(t)));
  }
}
```

**凭证专属筛选**（只对 `kind === 'secret'` 生效）：

```ts
if (missingSecret) {
  candidates = candidates.filter(
    (r) => r.kind === 'secret' && !r.secret?.cipherValue && !r.secret?.cipherPassword,
  );
}
```

**支出年化估算** —— 解析不出就不统计，绝不给错误数字：

```ts
// src/main/repository.ts — monthlyFactor()
function monthlyFactor(planName: string, cycle?: string): number {
  const s = planName || '';
  if (cycle === 'yearly') {
    const m = s.match(/([\d.]+)\s*[^\d]*\/\s*年/);
    if (m) return Number(m[1]) / 12;
  }
  if (cycle === 'quarterly') {
    const m = s.match(/([\d.]+)\s*[^\d]*\/\s*季/);
    if (m) return Number(m[1]) / 3;
  }
  const perMonth = s.match(/([\d.]+)\s*[^\d]*\/\s*(?:月|mo\b|month)/i);
  if (perMonth) return Number(perMonth[1]);
  const perYear = s.match(/([\d.]+)\s*[^\d]*\/\s*(?:年|yr\b|year)/i);
  if (perYear) return Number(perYear[1]) / 12;
  if (/免费|free|无费用|按量/.test(s)) return 0;
  return 0;   // 解析不出 → 不统计
}
```

**到期分级**（看板与通知共用）：

| 级别 | 条件 | 颜色 |
|---|---|---|
| `expired` | `daysLeft < 0` | 警示红 |
| `critical` | `daysLeft <= 7` | 橙 |
| `warning` | `daysLeft <= expiryWarnDays`（默认 30） | 黄 |
| `ok` | 其余 | 正常 |

**TOTP 种子规范化**（主进程与渲染层规则一致）：

```ts
function normalizeTotpSeed(seed: string): string {
  return seed.trim().toUpperCase().replace(/[\s=-]/g, '');
}
```

#### `crypto.ts` — 敏感字段加密（173 行）

底层为 Electron `safeStorage`，Windows 上即 **DPAPI**。

| 函数 | 输入 | 输出 | 说明 |
|---|---|---|---|
| `isEncryptionAvailable()` | — | `boolean` | 结果缓存，避免重复探测 |
| `encryptionStatus()` | — | `{ available, backend, message }` | 供设置页展示风险提示 |
| `encrypt(plain)` | `string` | `string` | 密文带 `dpapi:` 前缀；不可用时降级为 `plain:` + Base64 |
| `decrypt(cipher)` | `string \| undefined` | `string \| undefined` | **失败返回 undefined 而非抛异常**，避免单条数据损坏导致 UI 崩溃 |
| `maskValue(plain)` | `string` | `string` | 掩码串，保留前 3 后 4 |
| `validateSecretFormat(plain, prefix?)` | — | `{ ok, message, level }` | 长度 / 空格 / 前缀校验 |
| `guessProvider(plain)` | `string` | `{ id, name } \| null` | 密钥前缀反查服务商 |
| `encryptionOverhead(plain)` | `string` | `string` | 展示磁盘占用变化 |

```ts
// src/main/crypto.ts
export function encrypt(plain: string): string {
  if (!plain) return '';
  if (!isEncryptionAvailable()) {
    return 'plain:' + Buffer.from(plain, 'utf-8').toString('base64');
  }
  try {
    const buf = safeStorage.encryptString(plain);
    return 'dpapi:' + buf.toString('base64');
  } catch (e) {
    console.error('[crypto] 加密失败，降级为弱保护', e);
    return 'plain:' + Buffer.from(plain, 'utf-8').toString('base64');
  }
}
```

**掩码规则**：

```ts
export function maskValue(plain: string | undefined): string {
  if (!plain) return '';
  const s = plain.trim();
  if (s.length <= 6) return '•'.repeat(Math.max(s.length, 4));
  const head = s.slice(0, 3);
  const tail = s.slice(-4);
  const dots = '•'.repeat(Math.min(12, Math.max(4, s.length - 7)));
  return `${head}${dots}${tail}`;   // sk-••••••••ghij
}
```

**密钥前缀识别** —— 规则顺序至关重要，**更具体的前缀必须排在更宽泛的之前**，否则 `sk-ant-` 会被误判成 OpenAI：

```ts
export function guessProvider(plain: string): { id: string; name: string } | null {
  const rules: [string, RegExp, string][] = [
    ['anthropic', /^sk-ant-/, 'Anthropic Claude'],      // 强特征最先
    ['openrouter', /^sk-or-v1-/, 'OpenRouter'],
    ['supabase',  /^sbp_/, 'Supabase'],
    // ...
    ['openai', /^sk-proj-[A-Za-z0-9_-]{20,}$/, 'OpenAI'], // 弱特征靠后
    ['openai', /^sk-[A-Za-z0-9_-]{32,}$/, 'OpenAI（sk- 开头，疑似）'],
  ];
  for (const [id, re, name] of rules) {
    if (re.test(s)) return { id, name };
  }
  return null;
}
```

#### `search-index.ts` — bigram 倒排索引（191 行）

| 导出 | 说明 |
|---|---|
| `tokenize(text)` | 分词：中文取 bigram + 单字，英文按 `\w+` 切词 |
| `FullTextIndex` | 索引类，`upsert` / `remove` / `clear` / `search` |

超长无分隔串（URL 片段、hash、base64）额外索引前 8 字符的各长度前缀，保证子串可检索：

```ts
const MAX_PREFIX = 8;
const LONG_WORD_THRESHOLD = 12;

function pushTokens(tokens: string[], seg: string): void {
  tokens.push(seg);
  if (seg.length > LONG_WORD_THRESHOLD) {
    const limit = Math.min(seg.length, MAX_PREFIX);
    for (let len = 2; len <= limit; len++) tokens.push(seg.slice(0, len));
  }
}
```

#### `backup.ts` — 备份 / 恢复 / 导出（256 行）

| 函数 | 说明 |
|---|---|
| `createBackup(db, keep)` | 异步备份，写临时文件后 rename 原子替换 |
| `createBackupSync(db, keep)` | **同步**备份，专用于 `before-quit` |
| `pruneBackups(keep)` | 清理超出保留数的旧备份，**顺带删除 0 字节损坏文件** |
| `listBackups()` | 返回 `[{ name, path, size, mtime }]` |
| `readBackup(file)` | 读取并校验备份内容 |
| `exportDatabase()` / `exportResources(ids)` | 导出 JSON / CSV（带 BOM，Excel 直开不乱码） |
| `readTextFile(path)` | 读取文本文件（用于导入预览） |

> **重要**
> `createBackupSync` 存在的唯一原因是：Electron 不会等待 async 事件处理器完成。若在退出回调里 `await` 写文件，进程会先结束并留下 0 字节备份。

#### `importer.ts` — CSV / JSON 导入（380 行）

表头别名映射表（`FIELD_ALIASES`）兼容中英文：

| 内部字段 | 接受的表头 |
|---|---|
| `title` | title / 标题 / 名称 / name / subject |
| `url` | url / link / 链接 / 网址 / 地址 / 链接地址 |
| `filePath` | filepath / file / path / 文件路径 / 本地文件 / 路径 |
| `category` | category / 分类 / 目录 / 分组 |
| `tags` | tags / 标签 / tag / keywords |
| `description` | description / 描述 / 简介 / summary / 摘要 |
| `notes` | notes / 备注 / note / 注释 / comment |
| `favorite` | favorite / 收藏 / 收藏标记 / star / starred |
| `createdAt` | createdat / created / 创建时间 / 添加时间 / 时间 / date |
| `updatedAt` | updatedat / updated / 更新时间 / 修改时间 |
| `custom` | custom / 自定义（`custom.作者` 形式指定单个自定义字段） |

```ts
function normalizeKey(k: string): string {
  return (k || '').toString().trim().toLowerCase().replace(/[\s_\-]/g, '');
}
```

#### `metadata.ts` — 链接标题抓取（185 行）

用 Node 原生 `http`/`https` 请求抓取 HTML，解析 `<title>`、`og:title`、`meta description`，**不引入任何额外依赖**。

```ts
const UA =
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ... ${BRAND.executableName}/${BRAND.version}`;
```

抓取失败会在输入框下方提示具体原因，**不阻塞录入**。

#### `notify.ts` — 到期提醒调度（113 行）

纯函数，不碰 Electron API，因此可被 `scripts/test-notify.cjs` 直接覆盖。

| 函数 | 输入 | 输出 |
|---|---|---|
| `dayKey(ts)` | `number` | `'YYYY-MM-DD'` 本地日期键 |
| `nextCheckAt(now, hour)` | `number, number` | 下一次整点检查的时间戳 |
| `pruneRecord(sent, now)` | `Record<string, number>, number` | 清理超期去重记录（TTL 14 天） |
| `collectPending(alerts, sent, now)` | 三参数 | `PendingNotification \| null` |

设计取舍写在源码注释里：

1. **一天只提醒一次**，不是每次启动都弹 —— 常驻托盘应用反复打扰，用户会直接关掉通知；
2. 去重键是「条目 + 等级 + 日期」，同一天内等级变坏（warning → expired）会再提醒一次；
3. **已过期超过 30 天的条目不再提醒** —— 那时提醒已无行动价值；
4. 文案最多列 3 条，其余用「等 N 项」收尾 —— 系统通知正文超 3 行会被截断。

```ts
export const STALE_EXPIRED_DAYS = 30;
export const RECORD_TTL_DAYS = 14;
const MAX_BODY_ITEMS = 3;
```

#### `platform.ts` — Windows 能力探测（56 行）

```ts
const MICA_MIN_BUILD = 22621;   // Windows 11 22H2

export function supportsMica(): boolean {
  return process.platform === 'win32' && windowsBuildNumber() >= MICA_MIN_BUILD;
}
```

云母材质必须**先探测再使用**，否则用户会得到一个「开关打开了但没有任何变化」的假开关。

#### `user-data-migration.ts` — 旧品牌数据迁移（79 行）

品牌改名会改变 Electron 的默认 `userData` 目录。首次启动时从旧目录**复制**（非移动）核心文件：

```ts
const CORE_FILES = [
  'vault-data.json', 'vault-data.json.bak',
  'health.json', 'notify-state.json', 'notify-state.json.bak',
  // safeStorage（Windows DPAPI）的解密密钥存放在 Chromium 的 Local State 中。
  // 只搬业务数据而漏掉它，会让新目录生成另一把密钥，旧凭证全部无法解密。
  'Local State',
] as const;
```

旧目录保留原样，作为升级失败时的人工回退点。

#### `defaults.ts` — 默认配置（66 行）

`DEFAULT_SETTINGS` 定义全部默认设置项；`DEFAULT_CATEGORIES` 提供 8 个内置分类：

```ts
export const DEFAULT_CATEGORIES = [
  'AI 服务', '开发工具', '云服务', '设计工具',
  '会员订阅', '账号凭证', '技术资料', '待整理',
];
```

---

### 4.3 预加载桥接层 (preload)

`src/preload/index.ts`（99 行）把主进程能力以白名单方式暴露给渲染进程：

```ts
// src/preload/index.ts
const api: VaultAPI = {
  listResources: (query) => ipcRenderer.invoke(IPC.RESOURCE_LIST, query),
  getResource: (id) => ipcRenderer.invoke(IPC.RESOURCE_GET, id),
  // ...
  onDataChanged: (cb) => {
    const handler = () => cb();
    ipcRenderer.on(IPC.EVT_DATA_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC.EVT_DATA_CHANGED, handler);  // 返回取消订阅函数
  },
  platform: process.platform,
  version: process.versions.electron ?? '',
};

contextBridge.exposeInMainWorld('vault', api);
```

**设计要点**：

- 每个事件订阅都返回**取消订阅函数**，组件卸载时调用，避免监听器泄漏；
- `VaultAPI` 接口定义在 `src/shared/types.ts`，主进程、preload、渲染进程三方共用，**IPC 契约由类型系统保证**；
- 渲染进程通过 `src/renderer/src/lib.ts` 的 `export const api = window.vault;` 获取引用。

---

### 4.4 渲染进程模块

渲染进程位于 `src/renderer/`，共 47 个文件、约 16,400 行。

#### 入口与窗口

| 文件 | 行数 | 职责 |
|---|---|---|
| `index.html` | — | 主界面入口 |
| `quick.html` | — | 快速添加入口 |
| `settings.html` | — | 设置入口 |
| `src/main.tsx` | 14 | 主界面 React 挂载点 |
| `src/quick.tsx` | 14 | 快速添加挂载点 |
| `src/settings.tsx` | 14 | 设置挂载点 |

#### `App.tsx` — 主界面（1,703 行）

核心状态集中在 `Main()` 组件：

```tsx
function Main() {
  const [query, setQuery] = useState<Query>(emptyQuery);
  const [items, setItems] = useState<Resource[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [mainView, setMainView] = useState<'list' | 'board'>('list');
  const [navHistory, setNavHistory] = useState<string[]>([]);   // Ctrl+[ / Ctrl+]
  const [navCursor, setNavCursor] = useState(-1);
  const [dashboard, setDashboard] = useState<SubscriptionDashboard | null>(null);
  // ...
}
```

内置弹窗组件（同一文件内）：`SaveFilterDialog`、`TagsDialog`、`CategoryDialog`、`DeleteDialog`、`DateRangeDialog`、`ImportDialog`。

#### `SettingsApp.tsx` — 设置窗口（910 行）

五个页签：常规、快捷键、自定义字段、安全与提醒、数据管理。

#### `QuickApp.tsx` — 快速添加（453 行）

无边框、置顶、失焦自动隐藏。三个页签对应链接 / 本地文件 / 笔记备忘。

#### 核心组件（`src/renderer/src/components/`）

| 组件 | 行数 | 职责 |
|---|---|---|
| `DetailPanel.tsx` | 929 | 详情面板，就地编辑标题/分类/标签/描述/备注/自定义字段 |
| `SecretEditor.tsx` | 803 | 凭证录入与编辑，含服务商预设选择、密钥校验、TOTP 卡片 |
| `VaultScene.tsx` | 650 | 空详情 Vault Core，Three.js 懒加载 + SVG 降级 |
| `CredentialGalaxy.tsx` | 442 | 三维凭证星图，Canvas2D 自研透视投影 |
| `CommandPalette.tsx` | 429 | 命令面板，23 条命令 / 7 组，WAI-ARIA 组合框 |
| `BatchAccountDialog.tsx` | 352 | 批量录入账号对话框 |
| `SubscriptionBoard.tsx` | 319 | 订阅看板 + 服务商徽标 + 到期角标 |
| `ResourceEditor.tsx` | 301 | 资源编辑器（链接/文件/笔记） |
| `CredentialGraph.tsx` | 293 | 二维关系图谱 |
| `ResourceList.tsx` | 292 | 资源列表，行级 memo 优化 |
| `ContextMenu.tsx` | 270 | 右键菜单，支持二级菜单 |
| `Sidebar.tsx` | 322 | 侧栏导航，分类/标签/类型/快捷筛选 |
| `TotpCard.tsx` | 199 | TOTP 验证码卡片与倒计时环 |
| `ExpiryLanes.tsx` | 183 | 到期三级分轨 |
| `ExpiryTimeline.tsx` | 154 | 到期时间轴 |
| `GeneratorDialog.tsx` | 203 | 密钥生成器 |
| `Modal.tsx` | 117 | 通用弹窗容器 |
| `StrengthDial.tsx` / `StrengthMeter.tsx` | 96 / 41 | 密钥强度可视化 |
| `Toast.tsx` | 78 | 全局提示（ToastProvider） |
| `BootSkeleton.tsx` | 59 | 启动骨架屏 |
| `BrandMark.tsx` | 14 | 品牌字标 |

#### 渲染层工具库（`src/renderer/src/lib/`）

| 模块 | 导出 | 说明 |
|---|---|---|
| `totp.ts` | `base32Decode`、`base32Encode`、`normalizeSeed`、`totp`、`totpWith`、`totpRemaining`、`totpCounter`、`validateTotpSeed`、`buildOtpAuthUrl` | 完整 RFC 6238 实现，30 秒周期 6 位 |
| `generator.ts` | `generate`、`recommendFor`、`assess`、`strengthColor`、`PRESET_META` | CSPRNG 密钥生成 + 强度评估 |
| `bundle.ts` | `parseAccountBundle`、`formatForDelivery`、`formatBundleForDelivery`、`buildBatchImportPayload`、`mergeBalanceLines` | 账号包解析与导入载荷构造 |
| `galaxy.ts` | `buildGalaxy`、`projectPoint`、`depthAlpha`、`hitTest`、`KIND_LABEL` | 星图建模与三维投影（纯函数） |
| `galaxyLayout.ts` | `layoutGalaxy` | `d3-force-3d` 三维力布局（无 DOM 依赖） |
| `oklch.ts` | `hexToRgb`、`rgbToHex`、`srgbToOklch`、`oklchToSrgb`、`normalizeAccent`、`apcaLc`、`bestForeground` | 配色换算与 APCA 对比度 |
| `viewTransition.ts` | `withViewTransition` | 列表 ↔ 看板过渡封装 |
| `canvasColor.ts` | `resolveColor`、`clearColorCache`、`watchThemeForColors` | Canvas 取色，CSS 变量解析 + 主题变化失效 |
| `lib.ts` | `fmtTime`、`fmtDateTime`、`fmtBytes`、`fmtRelative`、`applyTheme`、`applyAppearance`、`applyAccent`、`applyMotion`、`debounce`、`emptyQuery`、`daysLeft`、`expiryLevel`、`expiryText`、`expiryColorVar`、`fmtMoney`、`eventToAccelerator` | 公共工具 |

**TOTP 核心算法**（`src/renderer/src/lib/totp.ts`）：

```ts
export const TOTP_PERIOD = 30;
export const TOTP_DIGITS = 6;

export function totp(base32Secret: string, at: number = Date.now()): string {
  return totpWith(base32Secret, at, TOTP_DIGITS);
}
```

算法正确性由 `npm run test:totp` 保证 —— 用 **RFC 6238 官方测试向量**逐值比对（6 个时间戳 × 8 位验证码），SHA-1 与 HMAC 实现逐层对照 Node crypto 验证。

**密钥生成使用 CSPRNG**：

```ts
// src/renderer/src/lib/generator.ts
export function generate(cfg: Partial<GeneratorConfig> = {}): string { /* crypto.getRandomValues */ }
```

排除 `0/O`、`1/l/I` 等易混淆字符；全同字符、常见序列（`1234`/`abcd`/`qwer`）、常见弱词（`password`/`admin`）会**强制降档到「极弱」**，不靠字符集估算蒙混过关。

---

### 4.5 核心业务流程

#### 凭证录入与加密落盘

```mermaid
flowchart TD
    A["用户点击「+ 添加凭证」"] --> B{"是否选择服务商预设"}
    B -->|是| C["自动填充官网/控制台链接<br/>默认币种/套餐候选/标签"]
    B -->|否| D["手动填写"]
    C --> E["输入 API Key"]
    D --> E
    E --> F["validateSecretFormat()<br/>校验长度/空格/前缀"]
    F --> G{"guessProvider()<br/>前缀反查"}
    G --> H["填余额/币种/套餐名<br/>到期日/计费周期"]
    H --> I["updateSecret() → Repository"]
    I --> J["encrypt(plain) → dpapi: 密文"]
    J --> K["maskValue() → sk-••••7890"]
    K --> L["commit() → persist() → JsonStore"]
    L --> M["索引重建 + 广播数据变更"]
    M --> N["列表只返回掩码，不返回明文"]
```

#### 全文检索流程

```mermaid
flowchart TD
    A["用户在搜索框输入「上海自动化」"] --> B["normalize() 小写化 + 压缩空白"]
    B --> C["按空格分段：['上海自动化']"]
    C --> D["tokenize() 分词"]
    D --> E1["中文段 → bigram<br/>'上海' '海自' '自动' '动化'"]
    D --> E2["+ 单字 '上''海''自''动''化'"]
    E1 --> F["查 posting list"]
    E2 --> F
    F --> G["所有 token 的 Set 求交 → 候选集"]
    G --> H["精确校验<br/>text.includes(segment)"]
    H --> I["剔除 bigram 假阳性"]
    I --> J["返回命中的 resourceId 列表"]
```

#### 备份与恢复

```mermaid
flowchart TD
    A["触发备份"] --> B{"触发方式"}
    B -->|正常退出| C["createBackupSync()<br/>同步写，退出前完成"]
    B -->|托盘「立即备份」| D["createBackup()"]
    B -->|设置页「立即备份」| D
    C --> E["写 vault-backup-YYYYMMDD-HHMMSS.json.tmp"]
    D --> E
    E --> F["rename 原子替换为 .json"]
    F --> G["pruneBackups(keep)<br/>保留最近 N 份"]
    G --> H["删除 0 字节损坏文件"]

    I["用户点击「恢复」"] --> J["先为当前数据生成一份备份"]
    J --> K["readBackup() 读取并校验"]
    K --> L["replaceAll(db) 整体替换"]
    L --> M["重建索引 + 广播"]
    M --> N["恢复操作本身可回退"]
```

#### 凭证到期提醒调度

```mermaid
flowchart TD
    A["应用启动 catchUpNotify()"] --> B{"今天已检查过?"}
    B -->|是| Z["跳过"]
    B -->|否| C{"当前时间 >= notifyHour?"}
    C -->|否| Z
    C -->|是| D["runNotifyCheck()"]
    E["scheduleNotify() 整点触发"] --> D
    D --> F["collectPending() 纯函数"]
    F --> G{"level 为 expired/critical/warning<br/>且 daysLeft > -30?"}
    G -->|否| Z
    G -->|是| H["去重键 'id|level|day' 已存在?"]
    H -->|是| Z
    H -->|否| I["按 daysLeft 升序排序"]
    I --> J["组装文案，最多列 3 条"]
    J --> K["new Notification().show()"]
    K --> L["写回 sent 记录 + pruneRecord()"]
```

---

## 5. 数据模型与 E-R 图

### 5.1 E-R 图

```mermaid
erDiagram
    DATABASE ||--o{ RESOURCE : "包含"
    DATABASE ||--o{ SAVED_FILTER : "存储"
    DATABASE ||--o{ CATEGORY : "维护"
    DATABASE ||--o{ TAG : "维护"
    DATABASE ||--|| APP_SETTINGS : "配置"
    APP_SETTINGS ||--o{ CUSTOM_FIELD_DEF : "定义"

    RESOURCE }o--|| CATEGORY : "归属"
    RESOURCE }o--o{ TAG : "标注"
    RESOURCE ||--o| CREDENTIAL_META : "凭证专属"
    RESOURCE ||--o| SECRET_PAYLOAD : "敏感字段"
    RESOURCE ||--o{ CUSTOM_VALUE : "自定义字段值"
    CUSTOM_FIELD_DEF ||--o{ CUSTOM_VALUE : "约束"

    CREDENTIAL_META }o--|| PROVIDER_PRESET : "引用预设"
    RESOURCE }o--|| PROVIDER_PRESET : "服务商来源"

    DATABASE ||--o{ BACKUP : "生成"
    DATABASE ||--o{ NOTIFY_STATE : "记录"

    RESOURCE {
        string id PK "UUID"
        string title "标题，必填"
        string kind "link|file|note|secret"
        string url "网页链接"
        string filePath "本地文件路径"
        string category "分类"
        string tags "标签数组"
        string description "描述"
        string notes "备注"
        boolean favorite "收藏标记"
        string custom "自定义字段表"
        number createdAt "创建时间 epoch ms"
        number updatedAt "更新时间 epoch ms"
        string source "录入来源 manual/quick/import"
        string siteName "站点名"
    }

    CREDENTIAL_META {
        string provider "服务商 id"
        string username "登录账号"
        number balance "账户余额"
        string currency "币种，默认 CNY"
        string planName "套餐名称"
        number expiresAt "到期时间 epoch ms"
        string billingCycle "monthly|quarterly|yearly|lifetime|unknown"
        boolean autoRenew "是否自动续费"
        string renewUrl "续费入口链接"
        string quota "用量配额描述"
        string usedBy "使用方名称数组"
    }

    SECRET_PAYLOAD {
        string secretValue "API Key 明文"
        string password "登录密码明文"
        string totpSecret "TOTP 种子明文"
        string recoveryCodes "恢复码明文"
        string cipherValue "DPAPI 密文"
        string cipherPassword "DPAPI 密文"
        string cipherTotp "DPAPI 密文"
        string cipherRecovery "DPAPI 密文"
        string mask "掩码展示串"
        string maskTotp "掩码展示串"
        string maskRecovery "掩码展示串"
    }

    CATEGORY {
        string name PK "分类名"
    }

    TAG {
        string name PK "标签名"
    }

    SAVED_FILTER {
        string id PK "UUID"
        string name "筛选条件名"
        string query "FilterQuery 序列化"
        boolean builtin "内置项不可删除"
        number createdAt "创建时间"
    }

    APP_SETTINGS {
        string quickAddShortcut "快速录入全局快捷键"
        string toggleWindowShortcut "主窗口显隐快捷键"
        boolean startMinimized "启动最小化到托盘"
        boolean closeToTray "关闭时最小化到托盘"
        number fetchTimeout "抓取超时毫秒"
        boolean autoBackup "退出自动备份"
        number backupKeep "备份保留份数"
        string theme "light|dark|system"
        number expiryWarnDays "到期提醒提前天数"
        number lowBalanceThreshold "低余额阈值"
        number clipboardClearSeconds "剪贴板清空秒数"
        number pageSize "列表每页条数"
        number motionLevel "动效强度 0|1|2"
        boolean notifyExpiry "推送系统通知"
        number notifyHour "每日检查整点"
        boolean launchAtLogin "开机自启"
        string windowMaterial "none|mica"
        boolean oledBlack "深色下 OLED 纯黑"
        boolean accentFollowSystem "跟随系统强调色"
        string windowBounds "窗口位置尺寸"
        string defaultView "默认视图"
        boolean sidebarCollapsed "侧栏折叠"
    }

    CUSTOM_FIELD_DEF {
        string key PK "字段键"
        string label "显示名"
        string type "text|number|date|url|select|textarea|password"
        string options "下拉候选，逗号分隔"
    }

    CUSTOM_VALUE {
        string fieldKey FK "对应字段键"
        string value "字段值"
    }

    PROVIDER_PRESET {
        string id PK "服务商标识"
        string name "显示名"
        string category "ai|cloud|dev|design|finance|office|other"
        string color "品牌色 HEX"
        string short "徽标字符"
        string website "官网"
        string consoleUrl "控制台地址"
        string billingUrl "账单地址"
        string keyPrefix "密钥前缀"
        string currency "默认币种"
        string planHints "套餐候选"
        string defaultTags "自动标签"
        boolean hasBalance "是否有余额概念"
    }

    BACKUP {
        string name PK "文件名"
        string path "绝对路径"
        number size "字节数"
        number mtime "修改时间"
    }

    NOTIFY_STATE {
        string sent "去重键 → 时间戳"
        string lastCheck "最后检查日期"
    }
```

### 5.2 实体字段说明表

#### `RESOURCE` —— 资源主表

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | `string` | 是 | UUID，`randomUUID()` 生成 |
| `title` | `string` | 是 | 标题；粘贴链接时自动抓取页面标题；为空则填「未命名资源」 |
| `kind` | `ResourceKind` | 是 | `link` 链接 / `file` 本地文件 / `note` 笔记 / `secret` 凭证 |
| `url` | `string` | 否 | 网页 URL，粘贴时自动补全 `https://` |
| `filePath` | `string` | 否 | 本地文件绝对路径，支持任意盘符 |
| `category` | `string` | 否 | 单选分类，重命名会批量同步所有关联资源 |
| `tags` | `string[]` | 是 | 多选标签，读取时去重并去除空值 |
| `description` | `string` | 否 | 抓取网页时自动填充 og:description / meta description |
| `notes` | `string` | 否 | 自由文本，不参与结构化筛选但**参与全文检索** |
| `favorite` | `boolean` | 是 | 收藏标记，列表与侧栏均可切换 |
| `custom` | `Record<string,string>` | 是 | 自定义字段值表，key 对应 `CustomFieldDef.key` |
| `createdAt` | `number` | 是 | 创建时间，epoch 毫秒 |
| `updatedAt` | `number` | 是 | 更新时间，编辑任一字段自动刷新 |
| `source` | `string` | 否 | `manual` / `quick` / `import` / `clipboard` |
| `siteName` | `string` | 否 | 抓取到的站点名或文件名 |
| `credential` | `CredentialMeta` | 否 | 仅 `kind='secret'` 时有意义 |
| `secret` | `SecretPayload` | 否 | 仅 `kind='secret'` 时有意义 |

#### `CREDENTIAL_META` —— 凭证订阅信息

| 字段 | 类型 | 说明 |
|---|---|---|
| `provider` | `string` | 服务商标识（`openai` / `anthropic` / `deepseek`…），对应 `PROVIDER_PRESETS` 的 `id` |
| `username` | `string` | 登录账号 / 用户名 |
| `balance` | `number` | 账户余额 |
| `currency` | `string` | 币种，默认 `CNY`。**按币种分别汇总，不做汇率换算** |
| `planName` | `string` | 会员 / 套餐名称，支出估算的数据来源 |
| `expiresAt` | `number` | 到期时间，epoch 毫秒 |
| `billingCycle` | `string` | `monthly` / `quarterly` / `yearly` / `lifetime` / `unknown` |
| `autoRenew` | `boolean` | 是否自动续费 |
| `renewUrl` | `string` | 续费 / 充值入口链接 |
| `quota` | `string` | 用量配额描述，如「每分钟 100 万 tokens」 |
| `usedBy` | `string[]` | 正在使用该密钥的应用 / 项目 / 环境名。最多 20 项，每项最长 80 字符，忽略大小写去重 |

> **重要**
> 解除「使用中」绑定**只移除本地记录，不会在服务商后台吊销密钥**。

#### `SECRET_PAYLOAD` —— 敏感字段

| 字段 | 类型 | 存储形态 | 说明 |
|---|---|---|---|
| `secretValue` | `string` | **明文**（仅内存/UI） | API Key / 令牌 / 私钥 |
| `password` | `string` | **明文**（仅内存/UI） | 登录密码 |
| `totpSecret` | `string` | **明文**（仅内存/UI） | TOTP 种子（Base32） |
| `recoveryCodes` | `string` | **明文**（仅内存/UI） | 备用恢复码，换行或逗号分隔 |
| `cipherValue` | `string` | **DPAPI 密文** | `secretValue` 的加密形式 |
| `cipherPassword` | `string` | **DPAPI 密文** | `password` 的加密形式 |
| `cipherTotp` | `string` | **DPAPI 密文** | `totpSecret` 的加密形式 |
| `cipherRecovery` | `string` | **DPAPI 密文** | `recoveryCodes` 的加密形式 |
| `mask` | `string` | 掩码串 | 如 `sk-••••••••ghij` |
| `maskTotp` / `maskRecovery` | `string` | 掩码串 | 同上规则 |

> **提示**
> **列表查询永远不返回明文**，只返回掩码。明文仅在用户点击「显示」或「生成验证码」时经 `revealSecret()` 短暂出现在内存中。

#### `APP_SETTINGS` —— 应用设置

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `quickAddShortcut` | `string` | `'Control+Shift+V'` | 唤起快速添加窗口 |
| `toggleWindowShortcut` | `string` | `'Control+Shift+R'` | 显示 / 隐藏主窗口 |
| `startMinimized` | `boolean` | `false` | 启动时最小化到托盘 |
| `closeToTray` | `boolean` | `true` | 关闭窗口时最小化到托盘而非退出 |
| `fetchTimeout` | `number` | `8000` | 链接抓取超时（毫秒） |
| `autoBackup` | `boolean` | `true` | 退出时自动备份 |
| `backupKeep` | `number` | `10` | 备份保留份数 |
| `theme` | `string` | `'light'` | `light` / `dark` / `system` |
| `customFields` | `CustomFieldDef[]` | 3 个默认字段 | 用户自定义字段定义 |
| `windowBounds` | `object` | — | 窗口位置尺寸记忆，跨显示器校验 |
| `defaultView` | `ViewId` | `'all'` | 启动时默认视图 |
| `expiryWarnDays` | `number` | `30` | 到期提醒提前天数 |
| `lowBalanceThreshold` | `number` | `10` | 低余额提醒阈值（按各自币种比较） |
| `clipboardClearSeconds` | `number` | `30` | 复制敏感信息后清空剪贴板的秒数，`0` 表示不清空 |
| `pageSize` | `number` | `200` | 列表默认每页条数 |
| `motionLevel` | `0\|1\|2` | `2` | 动效强度：关闭 / 精简 / 完整 |
| `sidebarCollapsed` | `boolean` | `false` | 侧栏折叠状态 |
| `notifyExpiry` | `boolean` | `true` | 推送到系统通知中心 |
| `notifyHour` | `number` | `9` | 每日提醒检查的整点（0–23） |
| `launchAtLogin` | `boolean` | `false` | 开机自启（自启时带 `--hidden` 静默驻留） |
| `windowMaterial` | `string` | `'none'` | `none` / `mica`（Win11 22H2+ 生效） |
| `oledBlack` | `boolean` | `false` | 深色主题下用 OLED 纯黑底 |
| `accentFollowSystem` | `boolean` | `false` | 强调色跟随 Windows 系统设置 |

#### `PROVIDER_PRESET` —— 服务商预设（31 个）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `string` | 稳定标识，写入资源后据此渲染品牌色与图标 |
| `name` | `string` | 显示名 |
| `category` | `string` | 分组：`ai` / `cloud` / `dev` / `design` / `finance` / `office` / `other` |
| `color` | `string` | 品牌主色（HEX），用于色块与图标底色 |
| `short` | `string` | 徽标字符（1–2 个） |
| `website` | `string` | 官网 |
| `consoleUrl` | `string` | 控制台 / 密钥管理页 |
| `billingUrl` | `string` | 余额与账单页 |
| `keyPrefix` | `string` | 密钥常见前缀，用于输入校验 |
| `currency` | `string` | 默认币种 |
| `planHints` | `string[]` | 常见套餐，供下拉选择 |
| `defaultTags` | `string[]` | 自动打上的标签 |
| `hasBalance` | `boolean` | 是否支持按量计费（有余额概念） |
| `note` | `string` | 备注提示 |

**已收录的服务商**（按分组）：

| 分组 | 服务商 |
|---|---|
| AI 大模型（14） | OpenAI、Anthropic Claude、DeepSeek、Moonshot Kimi、智谱 GLM、百度智能云千帆、阿里云百炼、硅基流动 SiliconFlow、OpenRouter、Google Gemini、Hugging Face、火山引擎、ChatGPT Plus、Claude Pro/Max |
| 云服务 | 阿里云、腾讯云、AWS、Cloudflare、Vercel、Supabase、Sentry |
| 开发工具 | GitHub、JetBrains、npm、Notion、Apple |
| 设计工具 | Figma、Adobe |
| 其他 | 网易云音乐、哔哩哔哩、爱奇艺、custom（自定义） |

### 5.3 全文索引原理

1. **分词**：文本小写化后扫描。中日韩字符连续段取全部 bigram（`中文` → `中文`、`文分`…）并额外索引单字；英文数字按 `\w+` 切词。超过 12 字符的无分隔串额外索引前 8 字符的各长度前缀。
2. **建索引**：`Map<token, Set<resourceId>>`。
3. **查询**：用户输入按空格分段（段间 AND），段内所有 token 的 posting list 求交得候选集。
4. **精确校验**：对候选集逐条做 `normalizedText.includes(segment)` 全量匹配，剔除 bigram 带来的假阳性（例如搜「上海自」不会误命中「上海市自由贸易区」的某些组合）。

```ts
// src/main/search-index.ts — search() 末段
const out: string[] = [];
for (const id of base) {
  const text = this.docs.get(id);
  if (text && segments.every((s) => text.includes(s))) out.push(id);
}
return out;
```

---

## 6. API 接口文档

### 6.1 通道命名规范

所有 IPC 通道常量集中在 `src/shared/ipc-channels.ts`，采用 `域:动作` 命名：

```ts
export const IPC = {
  RESOURCE_LIST: 'resource:list',
  SECRET_REVEAL: 'secret:reveal',
  // ...
  EVT_DATA_CHANGED: 'evt:dataChanged',   // evt: 前缀 = 主进程 → 渲染进程推送
} as const;
```

共 **52** 个通道常量，其中 **47** 个为 `ipcMain.handle` 请求-响应型，**6** 个为 `evt:` 推送型。

调用方式：

```ts
// 渲染进程（通过 preload 白名单）
const items = await api.listResources({ kinds: ['secret'] });
```

### 6.2 资源 CRUD

| 通道 | 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|---|
| `resource:list` | `listResources` | `FilterQuery` | `Promise<Resource[]>` | 多维筛选 + 排序 + 截断 |
| `resource:get` | `getResource` | `id: string` | `Promise<Resource \| null>` | 单条查询 |
| `resource:create` | `createResource` | `data: NewResource` | `Promise<Resource>` | 新建，自动补 id 与时间戳 |
| `resource:update` | `updateResource` | `id, patch: Partial<Resource>` | `Promise<Resource \| null>` | 局部更新 |
| `resource:delete` | `deleteResources` | `ids: string[]` | `Promise<OpResult>` | 批量删除，`{ ok, affected, message? }` |
| `resource:batch` | `batchUpdate` | `ids, action: BatchAction` | `Promise<OpResult>` | 批量操作 |
| `resource:stats` | `getStats` | — | `Promise<Stats>` | 侧栏统计与体积 |
| `resource:exportSelected` | `exportSelected` | `ids: string[]` | `Promise<{ ok, path?, canceled? }>` | 导出选中项为 CSV |

**`FilterQuery` 参数表**：

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `text` | `string` | — | 全文关键词 |
| `categories` | `string[]` | — | 分类多选 |
| `tags` | `string[]` | — | 标签多选 |
| `tagMode` | `'any' \| 'all'` | `'any'` | 标签匹配模式：任一命中 / 全部命中 |
| `favorite` | `boolean` | — | 收藏筛选 |
| `kind` | `ResourceKind` | — | 单类型筛选 |
| `kinds` | `ResourceKind[]` | — | 多类型筛选（侧栏与看板共用） |
| `from` / `to` | `number` | — | 时间范围（epoch ms） |
| `dateField` | `'createdAt' \| 'updatedAt' \| 'expiresAt'` | `'createdAt'` | 时间字段选择 |
| `sortBy` | `'createdAt' \| 'updatedAt' \| 'title' \| 'category' \| 'expiresAt' \| 'balance'` | `'updatedAt'` | 排序字段 |
| `sortOrder` | `'asc' \| 'desc'` | `'desc'` | 排序方向 |
| `limit` | `number` | — | 结果条数上限 |
| `expiringWithinDays` | `number` | — | 仅看 N 天内到期的订阅 |
| `balanceBelow` | `number` | — | 仅看余额低于该值的凭证 |
| `missingSecret` | `boolean` | — | 仅看缺少密钥的凭证 |

**`BatchAction` 类型**：

```ts
export type BatchAction =
  | { type: 'favorite'; value: boolean }
  | { type: 'addTags'; tags: string[] }
  | { type: 'removeTags'; tags: string[] }
  | { type: 'setCategory'; category: string }
  | { type: 'clearCategory' }
  | { type: 'setKind'; kind: ResourceKind }
  | { type: 'extendExpiry'; days: number }
  | { type: 'delete' };
```

### 6.3 凭证与订阅

| 通道 | 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|---|
| `secret:reveal` | `revealSecret` | `id: string` | `Promise<RevealedSecrets>` | 解密返回明文，含失败字段诊断 |
| `secret:update` | `updateSecret` | `id, patch: { secretValue?, password?, credential? }` | `Promise<Resource \| null>` | 更新敏感字段与订阅信息 |
| `secret:dashboard` | `getDashboard` | — | `Promise<SubscriptionDashboard>` | 看板聚合数据 |
| `secret:presets` | `getPresets` | — | `Promise<ProviderPreset[]>` | 服务商预设目录（31 条） |
| `clipboard:write` | `writeClipboard` | `text: string, sensitive?: boolean` | `Promise<{ ok, clearIn? }>` | 写入剪贴板，`sensitive` 时按设置延时清空 |
| `clipboard:clear` | `clearClipboard` | — | `Promise<void>` | 立即清空剪贴板 |

**`RevealedSecrets` 返回结构**：

```ts
interface RevealedSecrets {
  secretValue?: string;
  password?: string;
  totpSecret?: string;
  recoveryCodes?: string;
  available: boolean;                                          // 是否有任一字段解密成功
  failedFields: Array<'secretValue'|'password'|'totpSecret'|'recoveryCodes'>;  // 失败字段名
}
```

`failedFields` 用于**区分「字段本来就没有」与「字段存在但解密失败」**（后者通常意味着数据文件来自其他 Windows 账户）。

**`SubscriptionDashboard` 返回结构**：

| 字段 | 类型 | 说明 |
|---|---|---|
| `total` | `number` | 凭证总数 |
| `withSecret` | `number` | 已填密钥的凭证数 |
| `missingSecret` | `number` | 缺密钥待补录数 |
| `expired` | `SubscriptionAlert[]` | 已过期，按剩余天数升序 |
| `critical` | `SubscriptionAlert[]` | 7 天内到期 |
| `warning` | `SubscriptionAlert[]` | 30 天内到期（可配） |
| `lowBalance` | `SubscriptionAlert[]` | 低余额，按余额升序 |
| `totalBalance` | `{ currency, amount }[]` | 按币种分组的余额合计 |
| `monthlySpend` | `number` | 月均支出估算 |
| `yearlySpend` | `number` | 年度支出估算 |
| `currency` | `string` | 汇总展示用的主币种 |
| `timeline` | `SubscriptionAlert[]` | 全部带到期日的订阅（未来 12 个月全量） |

### 6.4 分类标签与筛选条件

| 通道 | 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|---|
| `category:rename` | `renameCategory` | `from, to: string` | `Promise<OpResult>` | 重命名并同步所有关联资源 |
| `category:delete` | `deleteCategory` | `name: string` | `Promise<OpResult>` | 删除分类并清理引用 |
| `tag:rename` | `renameTag` | `from, to: string` | `Promise<OpResult>` | 重命名标签 |
| `tag:delete` | `deleteTag` | `name: string` | `Promise<OpResult>` | 删除标签 |
| `filter:list` | `listFilters` | — | `Promise<SavedFilter[]>` | 列出命名筛选条件 |
| `filter:save` | `saveFilter` | `name: string, query: FilterQuery` | `Promise<SavedFilter>` | 保存筛选条件 |
| `filter:delete` | `deleteFilter` | `id: string` | `Promise<OpResult>` | 删除筛选条件（内置项不可删） |

### 6.5 设置与系统能力

| 通道 | 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|---|
| `settings:get` | `getSettings` | — | `Promise<AppSettings>` | 读取全部设置 |
| `settings:set` | `setSettings` | `patch: Partial<AppSettings>` | `Promise<AppSettings>` | 更新设置，返回合并后的完整对象 |
| `desktop:capabilities` | `getCapabilities` | — | `Promise<SystemCapabilities>` | 探测材质 / 通知 / 自启 / 系统强调色 |
| `desktop:testNotification` | `testNotification` | — | `Promise<{ ok, message }>` | 发送测试通知，验证通知通道是否打通 |

**`SystemCapabilities` 返回结构**：

```ts
interface SystemCapabilities {
  platform: string;
  mica: boolean;            // 是否支持 Win11 云母（22H2+）
  notifications: boolean;   // 是否支持系统通知
  launchAtLogin: boolean;   // 是否支持开机自启
  accentColor: string | null;  // 系统强调色 #RRGGBB
}
```

设置页据此**只显示真正可用的开关**，而不是给出假开关。

### 6.6 数据管理

| 通道 | 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|---|
| `import:pickAndPreview` | `pickAndPreviewImport` | — | `Promise<ImportPreview \| null>` | 选文件并预览解析结果 |
| `import:commit` | `commitImport` | `preview: ImportPreview, dedupe: boolean` | `Promise<ImportResult>` | 提交导入，`dedupe` 控制是否跳过重复 |
| `dialog:pickLocalFile` | `pickLocalFile` | — | `Promise<string \| null>` | 选择本地文件，返回绝对路径 |
| `data:exportAll` | `exportAll` | — | `Promise<{ ok, path?, canceled? }>` | 导出全部数据为 JSON |
| `data:backupNow` | `backupNow` | — | `Promise<{ ok, path? }>` | 立即创建备份 |
| `data:backupList` | `listBackups` | — | `Promise<{ name, path, size, mtime }[]>` | 列出备份 |
| `data:backupRestore` | `restoreBackup` | `path: string` | `Promise<{ ok, message }>` | 恢复备份（**恢复前自动备份当前数据**） |
| `data:stats` | — | — | — | 数据统计（内部使用） |
| `data:reload` | `reloadData` | — | `Promise<void>` | 重新加载数据 |
| `shell:openPath` | `openPath` | `path: string` | `Promise<boolean>` | 用系统默认程序打开文件 |
| `shell:showItem` | `showItem` | `path: string` | `Promise<void>` | 在资源管理器中定位 |
| `shell:openExternal` | `openExternal` | `url: string` | `Promise<void>` | 用系统浏览器打开链接 |
| `meta:fetch` | `fetchMeta` | `url: string` | `Promise<FetchedMeta>` | 抓取链接标题与描述 |

**`ImportPreview` 返回结构**：

```ts
interface ImportPreview {
  total: number;
  columns: string[];
  sample: Record<string, string>[];   // 前几行预览
  format: 'csv' | 'json';
  errors: string[];
  __file?: string;                     // 内部字段：所选文件绝对路径，提交导入时回传
}
```

**`ImportResult` 返回结构**：

```ts
interface ImportResult {
  inserted: number;
  updated: number;
  skipped: number;
  categoriesCreated: string[];
  tagsCreated: string[];
  errors: string[];
}
```

### 6.7 窗口控制

| 通道 | 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|---|
| `win:quickAdd` | `quickAdd` | `kind?: QuickAddKind` | `Promise<void>` | 打开快速添加窗口 |
| `win:settings` | `openSettings` | — | `Promise<void>` | 打开设置窗口 |
| `win:minimize` | `minimize` | — | `Promise<void>` | 最小化当前窗口 |
| `win:maximize` | `maximize` | — | `Promise<boolean>` | 最大化 / 还原，返回切换后是否最大化 |
| `win:close` | `close` | — | `Promise<void>` | 关闭当前窗口 |
| `win:isMaximized` | `isMaximized` | — | `Promise<boolean>` | 查询是否最大化 |
| `win:setTheme` | `setTheme` | `theme: 'light'\|'dark'\|'system'` | `Promise<void>` | 切换主题并广播 |
| `app:quit` | `quit` | — | `Promise<void>` | 完全退出应用 |

### 6.8 主进程推送事件

以 `ipcRenderer.on` 订阅，**每个订阅都返回取消订阅函数**。

| 通道 | 订阅方法 | 回调签名 | 触发时机 |
|---|---|---|---|
| `evt:quickAdd` | `onQuickAdd` | `(kind?: QuickAddKind) => void` | 全局快捷键或托盘触发快速添加 |
| `evt:dataChanged` | `onDataChanged` | `() => void` | 数据变更后广播，触发列表刷新 |
| `evt:themeChanged` | `evt:themeChanged` | `(theme) => void` | 主题切换 |
| `evt:toast` | `onToast` | `(msg: string, kind?: 'info'\|'error'\|'success') => void` | 主进程主动提示 |
| `evt:clipboardCleared` | `onClipboardCleared` | `() => void` | 延时清空剪贴板完成 |
| `evt:focusAlerts` | `onFocusAlerts` | `() => void` | 用户点击系统通知，需聚焦到期项 |

**使用示例**：

```tsx
// src/renderer/src/App.tsx
useEffect(() => {
  const off = api.onDataChanged(() => { void reload(); });
  return off;   // 组件卸载时取消订阅
}, [reload]);
```

---

## 7. 目录结构说明

```
resource-vault/
├── build/                          # 图标资源（由 npm run icon 生成，未纳入版本管理）
│   ├── icon.ico / icon.png         # 应用与窗口图标（多尺寸 ICO）
│   ├── tray.ico / tray.png         # 托盘图标（兼容旧安装目录）
│   └── tray-16.png … tray-64.png   # 托盘多 DPI 独立重绘资源
│
├── scripts/                        # 构建、测试与工具脚本（23 个）
│   ├── build-main.mjs              # esbuild 打包主进程 + preload（支持 --watch）
│   ├── dev.mjs                     # 开发模式编排：并行拉起 vite + esbuild + electron
│   ├── clean.mjs                   # 清理历史打包产物（--all / --dry-run）
│   ├── make-icon.cjs               # 纯代码绘制「坐标缎带」PNG/ICO 与透明托盘
│   ├── postinstall.mjs             # 自动生成图标（postinstall 钩子）
│   ├── screenshot.cjs              # 离屏渲染界面截图（npm run test:ui）
│   ├── smoke.cjs                   # 端到端冒烟测试（npm run test:e2e）
│   ├── verify-crypto.cjs           # 真实 Electron 中验证 DPAPI 加密链路
│   ├── test-settings-open.cjs      # 设置窗口可达性回归
│   ├── fake-preload.cjs            # 截图测试用的 preload 替身
│   └── test-*.cjs / test-*.mjs     # 12 套断言脚本（brand/backup/core/repo/gen/totp/
│                                    #   bundle/theme/vt/galaxy/notify/color）
│
├── src/
│   ├── shared/                     # ★ 主进程 / preload / 渲染进程三方共用
│   │   ├── types.ts                # 全部共享类型 + VaultAPI 接口（446 行）
│   │   ├── ipc-channels.ts         # 52 个 IPC 通道常量（与类型分离，避免空运行时代码）
│   │   ├── providers.ts            # 31 个服务商预设目录（512 行）
│   │   ├── brand.ts                # 品牌常量唯一来源（名称/版本/AUMID/旧目录名）
│   │   └── usage.ts                # 「使用中」登记的共享归一化规则
│   │
│   ├── main/                       # ★ 主进程（11 个文件，约 3100 行）
│   │   ├── index.ts                # 入口：窗口/托盘/快捷键/IPC/生命周期（1096 行）
│   │   ├── repository.ts           # 业务仓储层：CRUD/筛选/看板/统计（996 行）
│   │   ├── store.ts                # 原子写入 JSON 持久化（110 行）
│   │   ├── crypto.ts               # DPAPI 加密/掩码/密钥格式识别（173 行）
│   │   ├── search-index.ts         # bigram 倒排索引（191 行）
│   │   ├── importer.ts             # CSV/JSON 解析 + 表头别名映射（380 行）
│   │   ├── backup.ts               # 备份/恢复/导出（CSV/JSON）（256 行）
│   │   ├── metadata.ts             # 链接标题抓取（原生 http/https）（185 行）
│   │   ├── notify.ts               # 到期提醒调度（纯函数）（113 行）
│   │   ├── platform.ts             # 云母判定/系统强调色/任务栏角标位图（56 行）
│   │   ├── user-data-migration.ts  # 旧品牌数据目录迁移（79 行）
│   │   └── defaults.ts             # 默认设置、内置分类、空数据库（66 行）
│   │
│   ├── preload/
│   │   └── index.ts                # contextBridge 白名单 API（99 行）
│   │
│   ├── renderer/                   # ★ 渲染进程（47 个文件，约 16400 行）
│   │   ├── index.html              # 主界面入口
│   │   ├── quick.html              # 快速添加入口
│   │   ├── settings.html           # 设置入口
│   │   └── src/
│   │       ├── main.tsx / quick.tsx / settings.tsx    # 三个 React 挂载点
│   │       ├── App.tsx             # 主界面：列表 / 看板双视图（1703 行）
│   │       ├── QuickApp.tsx        # 快速添加窗口（453 行）
│   │       ├── SettingsApp.tsx     # 设置窗口，5 个页签（910 行）
│   │       ├── lib.ts              # 公共工具：格式化/主题/到期判断/快捷键解析
│   │       ├── lib/
│   │       │   ├── totp.ts         # RFC 6238 完整实现 + Base32
│   │       │   ├── generator.ts    # CSPRNG 密钥生成 + 强度评估
│   │       │   ├── bundle.ts       # 账号包解析与导入载荷（799 行）
│   │       │   ├── galaxy.ts       # 星图建模与三维投影（纯函数）
│   │       │   ├── galaxyLayout.ts # d3-force-3d 三维力布局（无 DOM）
│   │       │   ├── oklch.ts        # oklch 换算与 APCA 对比度
│   │       │   ├── viewTransition.ts # 列表 ↔ 看板过渡封装
│   │       │   └── canvasColor.ts  # Canvas 取色 + 主题变化失效
│   │       ├── components/         # 21 个组件（见 4.4 节表格）
│   │       ├── styles/
│   │       │   ├── app.css         # 主题 + 布局 + 行为动效（3623 行）
│   │       │   └── studio.css      # 档案馆视觉覆盖层 + Vault 舞台（1154 行）
│   │       └── assets/icon.png
│   │
│   └── types/
│       └── d3-force-3d.d.ts        # d3-force-3d 的类型声明
│
├── docs/                           # ★ 本文档
│   ├── images/                     # 20 张界面截图
│   └── videos/                     # 演示视频
│
├── electron-builder.yml            # 打包配置
├── vite.config.ts                  # 渲染层构建配置
├── tsconfig.json                   # TypeScript strict 配置
├── package.json                    # 依赖与脚本
├── LICENSE                         # MIT 许可证
├── DESIGN.md                       # 视觉与动效规范
├── PRODUCT.md                      # 产品定位说明
└── README.md                       # 本文档
```

> **提示**
> `node_modules/`、`dist/`、`dist-package/`、`dist-test/`、`screenshots/` 已在 `.gitignore` 中排除。克隆后若打包报缺图标，执行 `npm run icon` 即可。

---

## 8. 测试说明

### 8.1 一键运行

```bash
npm test
```

该命令串联 12 套断言脚本 + TypeScript 类型检查，**共 800 项断言**。

### 8.2 测试套件明细

| 命令 | 覆盖内容 | 断言数 |
|---|---|---|
| `npm run test:brand` | 品牌一致性：名称、版本、安装身份、共享字标、图标多尺寸、旧数据目录与加密密钥迁移、隔离跳过 | 39 |
| `npm run test:backup` | 备份链路：退出同步落盘、0 字节损坏过滤、保留份数、before-quit 非阻塞回归 | 12 |
| `npm run test:core` | 分词器、倒排索引、bigram 假阳性过滤、CSV/JSON 导入、表头别名、时间解析、边界健壮性 | 71 |
| `npm run test:repo` | CRUD、筛选、排序、批量操作、分类标签联动、统计、迁移容错、持久化回调 + 凭证加密/掩码/解密失败诊断/看板/支出估算/服务商识别 | 180 |
| `npm run test:gen` | 密钥生成与强度评估：随机性统计检验、字符集约束、降档逻辑、评分单调性 | 87 |
| `npm run test:totp` | TOTP 算法与倒计时界面：RFC 6238 官方向量、Base32 容错、逐秒刷新、跨周期与窗口恢复、复制、定时器清理 | 62 + 20 |
| `npm run test:bundle` | 账号包解析与导入载荷：真实样本、格式变体、多行标签 / JSON / CSV / otpauth、加密字段映射 | 142 |
| `npm run test:theme` | 主题与动效一致性：动效变量、reduced-motion 分支、弹窗/Toast 出入场写法、标题栏点击区、品牌图标、多 DPI 托盘、View Transition 命名 | 70 |
| `npm run test:vt` | View Transitions 接线：过渡期命名、方向类型、类型化 CSS 选择器 | 15 |
| `npm run test:galaxy` | 星图数学：节点建模、三维投影、深度渐隐、命中测试、力布局确定性与稳定性 | 54 |
| `npm run test:notify` | 提醒调度：跨日判定、去重、过期豁免、通知文案截断 | 31 |
| `npm run test:color` | 配色：oklch ↔ 十六进制还原误差、33 项 APCA 对比度、系统强调色归一化 | 37 |
| `npm run typecheck` | TypeScript strict 模式全量类型检查 | — |

### 8.3 需要 GUI 的测试

| 命令 | 说明 |
|---|---|
| `npm run test:crypto` | 在**真实 Electron 运行时**验证 DPAPI 加密链路（18 项）：safeStorage 可用、密文带 `dpapi:` 前缀不含明文、**磁盘文件内容不含明文（实际写盘验证）**、掩码不含明文主体 |
| `npm run test:settings` | 设置窗口可达性回归（11 项）：静态检查 + 真机点击验证 IPC 链路 |
| `npm run test:e2e` | 端到端冒烟测试（9 项）：真实启动打包产物 → 校验数据目录创建、落盘、退出备份。使用**隔离的临时用户目录**，不污染真实数据 |
| `npm run test:ui` | 离屏渲染 26 个界面状态，捕获页面 JS 错误 + 校验画布非空、语义配色与资源轨道悬停/点击 |

### 8.4 实际运行结果

本次验证环境：Windows 11 · Node `v22.22.2` · npm `10.9.7` · Electron `44.7.0`

```
$ npm test
  通过 39 项，失败 0 项     # test:brand
  通过 12 项，失败 0 项     # test:backup
  通过 71 项，失败 0 项     # test:core
  通过 180 项，失败 0 项    # test:repo
  通过 87 项，失败 0 项     # test:gen
  通过 62 项，失败 0 项     # test:totp
  通过 142 项，失败 0 项    # test:bundle
  通过 70 项，失败 0 项     # test:theme
  通过 15 项，失败 0 项     # test:vt
  通过 54 项，失败 0 项     # test:galaxy
  通过 31 项，失败 0 项     # test:notify
  通过 37 项，失败 0 项     # test:color
  # typecheck 无输出即通过
  退出码 0
```

`npm run build` 亦通过（Vite 构建 43.5s，产物含 `index` / `quick` / `settings` 三个入口与 Three.js 独立 chunk）。

> **无显卡环境提示**
> 在服务器 / CI / 容器等无 GPU 或沙箱环境中运行 Electron 时，需追加 `--no-sandbox --disable-gpu` 参数，否则会报 `GPU process isn't usable` 或页面加载 `ERR_FAILED`。`test:e2e` 与 `test:ui` 已内置该参数。

---

## 9. 部署与打包

### 9.1 执行完整打包

```bash
npm run dist
```

产物输出到 `dist-package/`：

| 文件 | 说明 |
|---|---|
| `Local Archive-1.1.0-x64.exe` | **NSIS 安装包**（约 118 MB）。中文安装向导，可选安装目录，创建桌面 + 开始菜单快捷方式 |
| `Local Archive-1.1.0-portable.exe` | **免安装版**（约 118 MB）。双击即用，适合放 U 盘或绿色部署 |
| `Local Archive-1.1.0-x64.exe.blockmap` | 增量更新差分文件（供自动更新使用，本项目未启用） |
| `win-unpacked/` | 未压缩的可执行目录，便于调试 |

> **提示**
> `npm install` 已安装 Electron；打包时通过 `electronDist: node_modules/electron/dist` 直接复用这份本地运行时，**不再二次下载或解包** Electron 压缩包。首次构建 NSIS 时仍需联网获取工具链，之后走 electron-builder 的全局缓存。

### 9.2 分发方式建议

| 场景 | 推荐 | 理由 |
|---|---|---|
| 团队内部 | NSIS 安装包 | `perMachine: false` 默认装到用户目录，**无需管理员权限**，避免公司电脑的权限弹窗困扰 |
| 个人多机使用 | portable 版 | 数据仍在 `%APPDATA%`，便携的只是程序本身 |
| 二次分发给他人 | 任选 | 本项目 MIT 许可，可自由打包分发，只需保留 `LICENSE` 文件（`extraResources` 已自动打包） |

### 9.3 现有安装目录说明

本机已存在一份安装产物：

| 路径 | 内容 |
|---|---|
| `D:/ResourceVault/` | **已安装的运行目录**。`LocalArchive.exe`（约 235 MB）+ `resources/app.asar`（约 23 MB，打包后的应用代码）+ Chromium 运行时 DLL |
| `D:/ResourceVault/安装包/` | **安装包归档**。NSIS 安装包、portable 免安装版、blockmap 差分文件 |

### 9.4 打包失败排查

| 现象 | 处理 |
|---|---|
| 安装 Electron 时下载超时 | 换用国内镜像后重装：`$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'; npm install` |
| NSIS 工具链下载超时 | `$env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'; npm run dist` |
| NSIS 相关报错 | 清理输出后重试：`node scripts/clean.mjs --all`，再执行 `npm run dist` |
| `Error during a trash operation` | 环境启用删除保护，`fs.rmSync` 走回收站失败。手动在资源管理器中删除并用 Shift+Delete |
| 杀毒软件误报 | electron-builder 产物**无代码签名**，易被启发式引擎误判。长期使用建议购买代码签名证书（OV 证书约 2000–3000 元/年），签名后误报率大幅下降 |
| 图标缺失 | 先执行 `npm run icon` |

### 9.5 数据迁移与换机

**换机迁移流程**：

1. 旧机：设置 → 数据管理 → 「导出全部数据」得到 JSON 文件；
2. 新机安装并首次启动一次（生成数据目录与 `Local State`）；
3. 用 JSON 文件替换 `%APPDATA%\Local Archive\vault-data.json`；
4. 重启应用。

> **重要**
> **凭证密文无法跨机器解密** —— DPAPI 绑定 Windows 账户。跨机迁移后 API Key、登录密码、2FA 种子需要**重新填写**（标题、分类、余额、到期等元数据会完整保留）。这是刻意的安全设计，不是缺陷。

---

## 10. 常见问题 FAQ

**Q：数据存在哪里？会不会丢？**

存在 `%APPDATA%\Local Archive\vault-data.json`。写入采用「临时文件 + 原子替换」，断电不会写坏；启动时若发现文件损坏会自动回退到 `.bak`。再叠加退出自动备份，丢失风险极低。首次升级到「Local Archive」时会自动复制旧品牌目录的数据、备份和 Chromium `Local State` 加密密钥，旧目录会保留。

**Q：能装在 D 盘吗？**

NSIS 安装包支持自定义安装目录，选择 D 盘即可。但**数据文件仍固定在 `%APPDATA%`**（跟随 Windows 用户目录），这是 Electron `app.getPath('userData')` 的标准行为。

**Q：快捷键按了没反应？**

多半是被其他软件占用。打开设置 → 快捷键 → 点击输入框重新录制，换一个组合键（如 `Ctrl+Alt+V`）。如果提示注册失败但换键后正常，说明原组合键冲突。

**Q：抓取标题失败？**

可能原因：目标站点禁止爬虫、需要登录、有反爬延迟、网络不通。程序会在输入框下方提示具体原因，不影响你手动填写标题。

**Q：点了「设置」按钮没反应？**

v1.0.0 之前有个缺陷：按钮用了 `window.open()`，而 Electron 的 `setWindowOpenHandler` 明确拒绝这类调用，点击会被静默丢弃。已改为走 IPC（`api.openSettings()`）打开独立设置窗口，并加了 `npm run test:settings` 做回归防护。若仍遇到，请先确认用的是本仓库打包的版本。

**Q：空详情里的 3D 核心不显示 / 显示成徽记？**

这表示当前环境的 WebGL 或 Three.js 初始化失败，或系统开启了「减少动态效果」。应用会自动回退到静态 SVG 徽记，搜索、筛选、添加、打开资源等主流程不受影响。如果需要 3D，请更新显卡驱动或在系统/应用设置中恢复动效。

**Q：设置窗口或快速添加窗口打开时闪白？**

同样是已修复的问题：v1.0.0 之前只有主窗口会在启动时读取主题设置，设置/快速添加窗口没有读取，深色模式下会先白一下再变深。现在三个窗口统一在启动时套用主题与动效。

**Q：记录很多时会不会变慢？**

万条量级搜索仍在毫秒级。若超过十万条，首次启动的索引重建会明显变慢，届时建议改用 `sql.js`。当前实现的索引逻辑已隔离在 `src/main/search-index.ts`，替换不影响其他模块。

**Q：CSV 导入后中文乱码？**

程序导出的 CSV 自带 UTF-8 BOM，Excel 可直接正确打开。若你从别的工具导出 CSV 出现乱码，请让对方导出时选择「UTF-8」编码。

**Q：密钥会参与全文检索吗？**

**不会** —— 这是刻意的安全设计。API Key、登录密码、2FA 种子不参与索引，只能按服务商、账号、套餐名检索。备注、标题、标签、使用方名称则正常参与检索。

**Q：复制密钥后剪贴板里的内容没了？**

这是设计行为：复制敏感信息后按设置延时（默认 30 秒）自动清空剪贴板。**仅当剪贴板内容仍是写入的那段文字时才清空**，不会误删你后来复制的其他内容。可在设置 → 安全与提醒中调整秒数，设为 `0` 则不清空。

**Q：「使用中」解除了，服务商那边的密钥会失效吗？**

**不会**。解除绑定只移除本地记录，**不会删除或在服务商后台吊销密钥**。要去服务商后台吊销需自行操作。

**Q：余额为什么按币种分开显示，不做汇率换算？**

汇率会过期，误导性大于便利性。需要统一口径请自行按当前汇率折算，或把同一币种的账户合并管理。

**Q：订阅支出统计为什么和我实际花的钱对不上？**

支出是从**套餐名文本**解析估算的（如 `Plus $20/月` → 月均 20、年均 240）。解析不出就不统计（宁缺勿错）。请把套餐名写成规范格式以获得准确估算。

**Q：数据文件里存的是明文还是密文？**

**落盘的一定是密文**。API Key、登录密码、2FA 种子经过 Windows DPAPI 加密后才写入 `vault-data.json`。但**程序运行时明文必然出现在内存中** —— 这是任何本地方案的共性。此外详情面板显示明文密钥时**不要截图**，密钥会随截图流出。

**Q：备份文件安全吗？**

备份文件同样是密文，但**拿到你 Windows 账户的人仍能解密**。所以备份别放在网盘公开目录或共享文件夹。

**Q：应用有主密码吗？**

**没有，这是刻意的取舍。** 主密码若存在本应用内，就无法防御「已登录系统的人」。需要更强保护请依赖 Windows 账户锁 + 磁盘加密（BitLocker）。

**Q：`D:/ResourceVault-Backups` 能删吗？**

**建议保留**。它是 2026-10-22 「2FA 功能更新」时自动创建的**回滚点**，详见下方说明。

---

## 11. 已知限制

| 限制 | 说明 | 影响与对策 |
|---|---|---|
| **超长串中段子串不检索** | 无分隔符的连续串（长 URL 片段、hash、base64）只索引完整词与前 8 字符前缀 | 搜域名、标题、标签等正常场景无影响。若需中段检索，需把索引换成 trigram 方案（索引体积约 3–5 倍） |
| **记录数上限** | JSON 全量读入内存，万条量级流畅，十万条以上首次启动索引重建会明显变慢 | 超过量级建议改用 `sql.js`。索引逻辑已隔离在 `src/main/search-index.ts` |
| **链接抓取依赖目标站点** | 需登录、有反爬延迟、返回非 HTML 的站点会抓取失败 | 失败时会在输入框下方提示具体原因，可手动补标题，不阻塞录入 |
| **数据目录随 Windows 用户目录** | NSIS 安装包可选 D 盘，但数据仍在 `%APPDATA%` | 这是 Electron 标准行为。换机迁移用「导出全部数据」再导入 |
| **凭证无法跨机解密** | DPAPI 绑定 Windows 账户 | 换机后元数据保留，敏感字段需重新填写。刻意的安全设计 |
| **图标需 sharp** | 图标生成依赖 sharp（librsvg），仅开发时需要 | 已放入 devDependencies，不会打进安装包。运行 `npm run icon` 需先 `npm install` |
| **无代码签名** | electron-builder 产物未签名 | 会被部分杀毒软件误报。长期分发建议购买 OV 代码签名证书 |
| **未做自动更新** | 打包配置中未启用 `publish` | 需要更新时重新下载安装即可。`electron-builder.yml` 注释中留有 GitHub Releases 配置示例 |
| **无主密码** | 依赖 Windows 账户锁，而非应用级密码 | 刻意的取舍。需要更强保护请用 BitLocker 全盘加密 |
| **密钥不入检索** | 搜不到 API Key 本身 | 刻意的安全设计 |
| **支出估算依赖套餐名格式** | 只识别 `xx/月`、`xx/年` 这类写法 | 解析不出就不统计，不给错误数字 |
| **图谱节点上限 220** | 二维图谱与三维星图都只画前 220 条凭证 | 超出部分不参与绘制（界面标注「仅显示前 220 条」） |
| **星图不用 GPU** | 透视投影走 CPU 光栅化 | 刻意为之：无 GPU 机器上 `getContext('webgl2')` 单次要 2.5 秒。代价是节点多时绘制成本压在 CPU 上，所以有 220 上限 |
| **Vault Core 需要 WebGL** | 空详情的 3D 核心使用 Three.js + WebGL；星图仍为 Canvas2D | 初始化失败或系统减少动效时自动回退为静态 SVG 徽记，主流程不受影响 |
| **云母材质需要 Win11 22H2+** | 旧系统上自动退回普通半透明/纯色背景 | 启动时探测系统版本，不支持就不启用，不会出现「背景全透明」 |
| **通知依赖系统通知中心** | 开启「专注助手」或关闭应用通知时会被系统静音 | 应用内仍保留顶栏红点与看板提醒 |

---

## 12. 许可证与合规说明

### 12.1 本项目

采用 **MIT License**，允许：

- ✅ 商业使用（包括闭源商业产品）
- ✅ 修改、二次创作
- ✅ 分发、再分发、打包成 exe 提供给他人
- ✅ 私有化修改，无需公开源代码

唯一义务：在分发物中**保留版权声明与 MIT 许可全文**。`npm run dist` 会自动把 `LICENSE` 打进安装包资源中。

详见 [`LICENSE`](./LICENSE) 文件。

### 12.2 依赖许可证清单

**运行时依赖**（4 项，均 MIT）：

| 包 | 版本 | 许可证 | 用途 |
|---|---|---|---|
| papaparse | ^5.4.1 | **MIT** | CSV 解析 |
| react-force-graph-2d | ^1.29.2 | **MIT** | 二维关系图谱渲染 |
| d3-force-3d | ^3.0.6 | **MIT** | 三维力导向布局（只算坐标，渲染自研 Canvas2D） |
| three | ^0.180.0 | **MIT** | 空详情 Vault Core 的 3D 渲染；独立懒加载 |

**随包字体**（SIL Open Font License 1.1）：

| 字体 | 许可证 | 用途 |
|---|---|---|
| Manrope Variable | **OFL-1.1** | 界面主字体，本地打包 |
| IBM Plex Mono | **OFL-1.1** | 计数、时间、HUD 与快捷键，本地打包 |

**开发依赖**（不进入分发产物）：electron、electron-builder、vite、@vitejs/plugin-react、react、react-dom、zustand、typescript（Apache-2.0）、esbuild、lucide-react（ISC）、sharp、@fontsource-*、@types/* —— 全部为 MIT / Apache-2.0 / ISC 等宽松许可。

**结论：全链路为 MIT / Apache-2.0 / ISC，均属宽松许可，无 GPL / AGPL / LGPL 传染性条款，可放心用于闭源商业分发。**

> Electron 运行时内置的 Chromium 与 Node.js 分别为 BSD-3-Clause 与 MIT，同样宽松。应用图标为本项目用纯代码绘制生成，不涉及第三方素材版权。

### 12.3 为什么建议自主实现而非二次开发 GPL 项目

若基于 AGPL 项目（如 Zotero）二次开发，分发二进制时必须提供**完整对应源代码**并以 AGPL-3.0 授权，会直接影响闭源商业产品的分发。本项目从设计之初就规避了这个风险。

---

## 附录 A：`D:/ResourceVault-Backups` 目录说明

该目录**不是应用的运行时数据**，而是 2026-10-22 执行「2FA 功能更新」时自动创建的**一次性回滚备份**。

### 目录内容

```
D:/ResourceVault-Backups/2fa-update-20261022-145956/
├── app.asar.original              23 MB  ← 更新前的打包产物（回滚用）
├── backup-summary.json                     备份摘要（含原版 asar 的 SHA256）
├── final-verification.json                 更新后的验证结果
├── update-summary.json                     更新操作摘要
├── profile-manifest.json          58 KB   287 个 profile 文件的 SHA256 清单
├── verification-original.json / verification-updated/
├── verify-installed.cjs                   校验脚本
└── profiles/Local Archive/                更新前的完整用户 profile 快照（15 MB）
    ├── vault-data.json                    主数据（14 KB）
    ├── Local State                        ★ DPAPI 解密密钥
    ├── backups/                           13 份历史备份（212 KB）
    ├── notify-state.json / health.json
    └── Cache/ GPUCache/ Code Cache/ ...  约 14 MB 可再生缓存
```

### 有没有用？—— **有，而且是当前唯一的回滚点**

| 判断依据 | 说明 |
|---|---|
| `app.asar.original` 的 SHA256 = `330EE54D...E86A6E79`，与 `backup-summary.json` 中记录的 `OriginalAsarSHA256` **完全一致** | 证明它确实是更新前的原始产物，未被篡改 |
| 与当前 `D:/ResourceVault/resources/app.asar` 的哈希（`E3A3F52E...`）**不同** | 2FA 更新已生效，回滚点有效可用 |
| `final-verification.json` 显示 `Passed: true`、`DecryptedFields: 20`、`DecryptionFailures: 0` | 当时已验证更新后 20 个加密字段全部可正常解密 |
| `profiles/` 内含 `Local State` | 这是 safeStorage 的 DPAPI 密钥文件。**若当前 profile 的该文件损坏，这里是唯一的第二份副本** |

### 结论与建议

> **建议保留，不要删除。**
>
> 这个目录占用 **91 MB**，其中：
> - **约 14 MB 是纯缓存**（`GPUCache` / `GrShaderCache` / `Cache` / `Code Cache` / `ShaderCache` / `Dawn*Cache`）—— 纯浏览器缓存，删了会自动重建，**无任何风险**；
> - **23 MB 是 `app.asar.original`** —— 唯一的程序回滚点；
> - **其余约 54 MB** 是 Chromium 运行时缓存与 profile 快照，含 `Local State` 密钥文件。
>
> 如果你确认不再需要回滚 2FA 版本，**至少先备份 `app.asar.original` 与 `profiles/Local Archive/Local State`**（这两个文件加起来不到 25 KB），之后整个目录都可以安全清理。

---

## 附录 B：设计参考

本项目的交互范式借鉴了以下优秀开源与商业产品的**设计思路**（未复制其代码，MIT / 专有协议下的实现均为独立编写）：

| 来源 | 借鉴内容 |
|---|---|
| [Notion](https://www.notion.so) | 命令面板（Ctrl+K/P）、导航历史（Ctrl+[ / ]） |
| [Obsidian](https://obsidian.md) | 键盘优先、Ctrl+, 打开设置、命令面板分组 |
| [Raycast](https://raycast.com) | 统一命令入口、最近使用优先 |
| [VS Code](https://code.visualstudio.com) | 命令面板信息架构、快捷键展示习惯 |
| [KeeWeb](https://github.com/keeweb/keeweb) | 剪贴板延时清空、本地优先架构 |
| [Bitwarden](https://bitwarden.com) | 密码生成器与强度评估的产品形态 |
| [Lusion](https://lusion.co/) | 3D 场景作为叙事主体、慢推镜 / 指针视差、材质与环境反射、UI 留白 |
| [Zpeter Studio](https://zpeterstudio.com/) | 强识别主视觉、编辑式字号层级、启动 / 过渡节奏与高密度但可读的卡片 |

> **为什么命令面板用 Ctrl+P 而不是 Ctrl+K**
> Ctrl+K 在多数工具里已被「插入链接 / 新建」占用，本项目的 Ctrl+K 用于「添加凭证」—— 两者都是高频动作，因此命令面板取 Ctrl+P（Notion 桌面版与 VS Code 的做法）。

---

## License

[MIT](./LICENSE) © 2026 Local Archive Contributors
