#!/usr/bin/env node
/**
 * 清理构建产物。
 *
 * 为什么需要这个脚本：
 *   早期 electron-builder.yml 的 output 是 release/，后来改为固定输出到
 *   dist-package/。切换期间曾手动指定过 dist-fixed / dist-icon / dist-ref
 *   等多个临时目录，累积出多份相同内容的安装包（单个约 425MB）。
 *   本脚本一次性清掉所有历史产物目录，避免重复堆积。
 *
 * 用法：
 *   node scripts/clean.mjs              # 清理历史遗留目录
 *   node scripts/clean.mjs --all         # 连 dist-package 一起清（重新打包前用）
 *   node scripts/clean.mjs --dry-run    # 只报告不删除
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const cleanAll = args.includes('--all');

/** 当前配置里的输出目录（electron-builder.yml 的 directories.output） */
const CURRENT_OUTPUT = 'dist-package';

/**
 * 待清理目录清单。
 * 注意：node_modules、src、screenshots 不在其中——前两者是开发依赖与源码，
 * screenshots 被 README 引用。旧的 .electron-cache 会一并清理：打包已改用
 * node_modules/electron/dist，不再需要重复下载的 Electron 压缩包。
 *
 * dist-e44 / dist-e44b / dist-final / dist-package2 是 2026-10-10 升级
 * Electron 44 时为验证打包临时指定的输出目录（配置里写的是 dist-package）。
 * 它们内容与 dist-package 重复，属于同一次改动的中间产物。
 */
const HISTORICAL = [
  'dist',
  'release',
  'release-out',
  'release-v2',
  'release-v3',
  'release-v4',
  'dist-fixed',
  'dist-icon',
  'dist-ref',
  'dist-temp',
  'tmp',
  'dist-test',
  // Electron 44 升级验证时产生的临时输出目录
  'dist-e44',
  'dist-e44b',
  'dist-final',
  'dist-package2',
  '.electron-cache',
];

function dirSize(dir) {
  let total = 0;
  const walk = (p) => {
    let entries;
    try {
      entries = fs.readdirSync(p, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(p, e.name);
      if (e.isDirectory()) walk(full);
      else {
        try {
          total += fs.statSync(full).size;
        } catch {
          /* 忽略无法 stat 的条目 */
        }
      }
    }
  };
  walk(dir);
  return total;
}

function fmtSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * 删除目录。
 * 优先用 fs.rmSync（走系统回收站语义）；失败时逐文件重试——
 * 大体积安装包一次性移入回收站容易失败，分批更稳。
 */
function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
    return !fs.existsSync(dir);
  } catch {
    /* 落到下面的逐文件逻辑 */
  }

  // 逐文件删除，再自底向上删空目录
  try {
    const files = [];
    const dirs = [];
    const walk = (p) => {
      for (const e of fs.readdirSync(p, { withFileTypes: true })) {
        const full = path.join(p, e.name);
        if (e.isDirectory()) {
          dirs.push(full);
          walk(full);
        } else {
          files.push(full);
        }
      }
    };
    walk(dir);
    for (const f of files) {
      try {
        fs.rmSync(f, { force: true });
      } catch {
        /* 单个文件失败不阻塞整体清理 */
      }
    }
    for (let i = dirs.length - 1; i >= 0; i--) {
      try {
        fs.rmSync(dirs[i], { recursive: false, force: true });
      } catch {
        /* 非空则跳过 */
      }
    }
    fs.rmSync(dir, { recursive: false, force: true });
    return !fs.existsSync(dir);
  } catch {
    return false;
  }
}

const targets = cleanAll ? [...HISTORICAL, CURRENT_OUTPUT] : HISTORICAL;

console.log(dryRun ? '[clean] 试运行模式，不会删除任何文件\n' : '[clean] 开始清理构建产物\n');

let freed = 0;
let removed = 0;
const failed = [];

for (const name of targets) {
  const dir = path.join(root, name);
  if (!fs.existsSync(dir)) continue;

  const size = dirSize(dir);
  const mark = dryRun ? '将删除' : '删除中';

  if (dryRun) {
    console.log(`  [试运行] ${name.padEnd(16)} ${fmtSize(size).padStart(10)}`);
    freed += size;
    removed++;
    continue;
  }

  process.stdout.write(`  ${mark} ${name.padEnd(16)} ${fmtSize(size).padStart(10)} ... `);
  if (removeDir(dir)) {
    console.log('✓');
    freed += size;
    removed++;
  } else {
    console.log('✗ 失败');
    failed.push(name);
  }
}

console.log('');
if (removed === 0) {
  console.log('没有需要清理的目录（已是干净状态）。');
} else {
  const verb = dryRun ? '可释放' : '已释放';
  console.log(`${verb} ${fmtSize(freed)}，处理 ${removed} 个目录。`);
}

if (failed.length > 0) {
  console.log(`\n以下目录未能完全删除：`);
  for (const f of failed) console.log(`  - ${f}`);
  console.log(
    '\n常见原因（按可能性排序）：\n' +
      '  1. 目录被某个进程占用 —— 检查是否有正在运行的 LocalArchive.exe 或残留的 electron.exe\n' +
      '  2. 环境启用了「删除保护」，要求先移入系统回收站 —— 此时即使文件未被占用也会失败，\n' +
      '     表现为 "Error during a trash operation: Some operations were aborted"。\n' +
      '     这不是权限或占用问题，重试无用，需在资源管理器中手动删除或 Shift+Delete。',
  );
}

if (dryRun) {
  console.log('\n加 --all 可同时清理当前输出目录（重新打包前建议先执行）。');
}
