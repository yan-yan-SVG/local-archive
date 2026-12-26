/**
 * 备份 / 恢复 / 导入导出。
 * 备份文件放在 userData/backups，命名 vault-backup-YYYYMMDD-HHMMSS.json，
 * 按 backupKeep 保留最近若干份，超出自动清理。
 */
import { app, dialog } from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Database, Resource } from '../shared/types';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

const BACKUP_NAME = /^vault-backup-\d{8}-\d{6}\.json$/;

export function stamp(d = new Date()): string {
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

export function backupsDir(): string {
  return path.join(app.getPath('userData'), 'backups');
}

export async function ensureBackupsDir(): Promise<string> {
  const dir = backupsDir();
  await fsp.mkdir(dir, { recursive: true });
  return dir;
}

/** 创建一次备份，返回文件路径 */
export async function createBackup(db: Database, keep: number): Promise<string> {
  const dir = await ensureBackupsDir();
  const file = path.join(dir, `vault-backup-${stamp()}.json`);
  const temp = `${file}.${process.pid}.tmp`;
  try {
    await fsp.writeFile(temp, JSON.stringify(db, null, 2), 'utf-8');
    await fsp.rename(temp, file);
  } catch (error) {
    await fsp.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
  await pruneBackups(keep);
  return file;
}

/**
 * 同步备份，专用于 before-quit。
 * Electron 不会等待 async 事件处理器完成；若在退出回调里 await 写文件，
 * 进程会先结束并留下 0 字节备份。这里必须同步写完再返回。
 */
export function createBackupSync(db: Database, keep: number): string {
  const dir = backupsDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `vault-backup-${stamp()}.json`);
  const temp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(temp, file);
  } catch (error) {
    try {
      fs.rmSync(temp, { force: true });
    } catch {
      /* ignore cleanup failure */
    }
    throw error;
  }
  pruneBackupsSync(keep);
  return file;
}

/** 清理超出保留数量的旧备份 */
export async function pruneBackups(keep: number): Promise<void> {
  const dir = backupsDir();
  if (!fs.existsSync(dir)) return;
  const files: string[] = [];
  for (const f of await fsp.readdir(dir)) {
    if (!BACKUP_NAME.test(f)) continue;
    const p = path.join(dir, f);
    try {
      const st = await fsp.stat(p);
      if (st.size === 0) {
        await fsp.unlink(p);
        continue;
      }
      files.push(f);
    } catch {
      /* ignore unreadable entries */
    }
  }
  files.sort().reverse();
  const n = Math.max(1, keep);
  for (const f of files.slice(n)) {
    try {
      await fsp.unlink(path.join(dir, f));
    } catch {
      /* ignore */
    }
  }
}

function pruneBackupsSync(keep: number): void {
  const dir = backupsDir();
  if (!fs.existsSync(dir)) return;
  const files: string[] = [];
  for (const f of fs.readdirSync(dir)) {
    if (!BACKUP_NAME.test(f)) continue;
    const p = path.join(dir, f);
    try {
      const st = fs.statSync(p);
      if (st.size === 0) {
        fs.unlinkSync(p);
        continue;
      }
      files.push(f);
    } catch {
      /* ignore unreadable entries */
    }
  }
  files.sort().reverse();
  const n = Math.max(1, keep);
  for (const f of files.slice(n)) {
    try {
      fs.unlinkSync(path.join(dir, f));
    } catch {
      /* ignore */
    }
  }
}

export async function listBackups(): Promise<
  { name: string; path: string; size: number; mtime: number }[]
> {
  const dir = backupsDir();
  if (!fs.existsSync(dir)) return [];
  const names = await fsp.readdir(dir);
  const out: { name: string; path: string; size: number; mtime: number }[] = [];
  for (const f of names) {
    if (!f.endsWith('.json')) continue;
    const p = path.join(dir, f);
    try {
      const st = await fsp.stat(p);
      if (st.size === 0) continue;
      out.push({ name: f, path: p, size: st.size, mtime: st.mtimeMs });
    } catch {
      /* ignore */
    }
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out;
}

export async function readBackup(file: string): Promise<Database> {
  const raw = await fsp.readFile(file, 'utf-8');
  const parsed = JSON.parse(raw) as Database;
  if (!parsed || !Array.isArray(parsed.resources)) {
    throw new Error('备份文件格式不正确：缺少 resources 数组');
  }
  return parsed;
}

/** 导出全部数据到用户选择的路径 */
export async function exportDatabase(db: Database, defaultName: string): Promise<string | null> {
  const res = await dialog.showSaveDialog({
    title: '导出全部数据',
    defaultPath: defaultName,
    filters: [{ name: 'JSON 数据文件', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fsp.writeFile(res.filePath, JSON.stringify(db, null, 2), 'utf-8');
  return res.filePath;
}

/** 导出选中资源为 CSV / JSON / Markdown */
export async function exportResources(
  resources: Resource[],
  format: 'csv' | 'json' | 'md',
): Promise<string | null> {
  const stampStr = stamp();
  const filters: Record<string, { name: string; extensions: string[] }[]> = {
    csv: [{ name: 'CSV 文件', extensions: ['csv'] }],
    json: [{ name: 'JSON 文件', extensions: ['json'] }],
    md: [{ name: 'Markdown 文件', extensions: ['md'] }],
  };
  const ext = format === 'md' ? 'md' : format;
  const res = await dialog.showSaveDialog({
    title: `导出 ${resources.length} 条资源`,
    defaultPath: `资源导出-${stampStr}.${ext}`,
    filters: filters[format],
  });
  if (res.canceled || !res.filePath) return null;

  if (format === 'json') {
    await fsp.writeFile(res.filePath, JSON.stringify(resources, null, 2), 'utf-8');
    return res.filePath;
  }
  if (format === 'md') {
    const lines: string[] = ['# 资源导出', ''];
    for (const r of resources) {
      lines.push(`## ${r.favorite ? '★ ' : ''}${r.title}`);
      if (r.url) lines.push(`- 链接：${r.url}`);
      if (r.filePath) lines.push(`- 文件：${r.filePath}`);
      if (r.category) lines.push(`- 分类：${r.category}`);
      if (r.tags.length) lines.push(`- 标签：${r.tags.join('、')}`);
      if (r.description) lines.push(`- 描述：${r.description}`);
      if (r.notes) lines.push(`- 备注：${r.notes}`);
      lines.push(`- 创建：${new Date(r.createdAt).toLocaleString('zh-CN')}`);
      lines.push('');
    }
    await fsp.writeFile(res.filePath, lines.join('\n'), 'utf-8');
    return res.filePath;
  }

  const headers = [
    '标题',
    '链接',
    '文件路径',
    '分类',
    '标签',
    '描述',
    '备注',
    '收藏',
    '创建时间',
    '更新时间',
    ...Object.keys(resources[0]?.custom || {}).map((k) => `自定义.${k}`),
  ];
  const rows = resources.map((r) => [
    r.title,
    r.url || '',
    r.filePath || '',
    r.category || '',
    r.tags.join(','),
    r.description || '',
    r.notes || '',
    r.favorite ? '是' : '否',
    new Date(r.createdAt).toISOString(),
    new Date(r.updatedAt).toISOString(),
    ...Object.keys(resources[0]?.custom || {}).map((k) => r.custom[k] ?? ''),
  ]);
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map((v) => esc(v)).join(','))].join(
    '\r\n',
  );
  // BOM 保证 Excel 正确识别 UTF-8
  await fsp.writeFile(res.filePath, `\uFEFF${csv}`, 'utf-8');
  return res.filePath;
}

/** 从剪贴板历史/外部文件读入内容 */
export async function readTextFile(file: string): Promise<string> {
  return fsp.readFile(file, 'utf-8');
}
