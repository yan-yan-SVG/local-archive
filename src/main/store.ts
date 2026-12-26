/**
 * 原子写入的 JSON 持久化层。
 * 特点：
 *  1. 写入采用「临时文件 + rename」，避免断电/崩溃导致文件损坏；
 *  2. 启动时若主文件损坏，自动回退到 .bak / .tmp 备份；
 *  3. 写入去抖 + 串行队列，防止并发写覆盖。
 */
import { app } from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export class JsonStore<T> {
  private filePath: string;
  private bakPath: string;
  private tmpPath: string;
  private queue: Promise<void> = Promise.resolve();
  private timer: NodeJS.Timeout | null = null;
  private pendingValue: T | null = null;

  constructor(fileName: string, private defaultValue: T) {
    const dir = app.getPath('userData');
    this.filePath = path.join(dir, fileName);
    this.bakPath = `${this.filePath}.bak`;
    this.tmpPath = `${this.filePath}.tmp`;
  }

  get path(): string {
    return this.filePath;
  }

  exists(): boolean {
    return fs.existsSync(this.filePath);
  }

  /** 同步读取（仅用于启动阶段），带损坏回退 */
  readSync(): T {
    const attempts: string[] = [this.filePath, this.bakPath, this.tmpPath];
    for (const p of attempts) {
      try {
        if (!fs.existsSync(p)) continue;
        const raw = fs.readFileSync(p, 'utf-8');
        if (!raw.trim()) continue;
        return JSON.parse(raw) as T;
      } catch (err) {
        console.warn(`[store] 读取 ${path.basename(p)} 失败，尝试下一个回退文件`, err);
      }
    }
    // 没有任何可用数据，尝试备份损坏的主文件后重建
    try {
      if (fs.existsSync(this.filePath)) fs.copyFileSync(this.filePath, this.filePath + '.corrupt');
    } catch {
      /* ignore */
    }
    return this.defaultValue;
  }

  /** 去抖写入（毫秒） */
  scheduleWrite(value: T, delay = 400): void {
    this.pendingValue = value;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      const v = this.pendingValue as T;
      this.pendingValue = null;
      void this.writeNow(v);
    }, delay);
  }

  /** 立即写入，返回 Promise 保证落盘 */
  writeNow(value: T): Promise<void> {
    this.pendingValue = null;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.queue = this.queue.then(() => this.doWrite(value)).catch((e) => {
      console.error('[store] 写入失败', e);
    });
    return this.queue;
  }

  private async doWrite(value: T): Promise<void> {
    const json = JSON.stringify(value, null, 2);
    await fsp.mkdir(path.dirname(this.filePath), { recursive: true });
    // 1) 写临时文件
    await fsp.writeFile(this.tmpPath, json, 'utf-8');
    // 2) 旧主文件转为 .bak
    try {
      if (fs.existsSync(this.filePath)) {
        await fsp.copyFile(this.filePath, this.bakPath);
      }
    } catch (e) {
      console.warn('[store] 备份主文件失败', e);
    }
    // 3) 原子替换
    await fsp.rename(this.tmpPath, this.filePath);
  }

  /** 同步强制写入（退出前调用） */
  flushSync(value: T): void {
    const json = JSON.stringify(value, null, 2);
    try {
      fs.writeFileSync(this.tmpPath, json, 'utf-8');
      if (fs.existsSync(this.filePath)) fs.copyFileSync(this.filePath, this.bakPath);
      fs.renameSync(this.tmpPath, this.filePath);
    } catch (e) {
      console.error('[store] 退出前写入失败', e);
    }
  }
}