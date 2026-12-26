/**
 * 批量导入：支持 CSV 与 JSON。
 * CSV 用 papaparse 解析；JSON 支持两种形态：
 *   1) 顶层数组（每项为资源对象）
 *   2) { resources: [...] }
 * 字段名兼容中英文表头，做一次别名映射。
 */
import Papa from 'papaparse';
import type { ImportPreview, ImportResult, NewResource } from '../shared/types';

/** 表头别名表：归一化 -> 内部字段 */
const FIELD_ALIASES: Record<string, keyof NewResource> = {
  title: 'title',
  标题: 'title',
  名称: 'title',
  name: 'title',
  subject: 'title',

  url: 'url',
  link: 'url',
  链接: 'url',
  网址: 'url',
  地址: 'url',
  链接地址: 'url',

  filepath: 'filePath',
  file: 'filePath',
  path: 'filePath',
  文件路径: 'filePath',
  本地文件: 'filePath',
  路径: 'filePath',

  category: 'category',
  分类: 'category',
  目录: 'category',
  分组: 'category',

  tags: 'tags',
  标签: 'tags',
  tag: 'tags',
  keywords: 'tags',

  description: 'description',
  描述: 'description',
  简介: 'description',
  summary: 'description',
  摘要: 'description',

  notes: 'notes',
  备注: 'notes',
  note: 'notes',
  注释: 'notes',
  comment: 'notes',

  favorite: 'favorite',
  收藏: 'favorite',
  收藏标记: 'favorite',
  star: 'favorite',
  starred: 'favorite',

  createdat: 'createdAt',
  created: 'createdAt',
  创建时间: 'createdAt',
  添加时间: 'createdAt',
  时间: 'createdAt',
  date: 'createdAt',

  updatedat: 'updatedAt',
  updated: 'updatedAt',
  更新时间: 'updatedAt',
  修改时间: 'updatedAt',

  sitename: 'siteName',
  站点: 'siteName',
  来源站点: 'siteName',
  source: 'source',
  来源: 'source',
  录入来源: 'source',
  custom: 'custom',
  自定义: 'custom',
};

function normalizeKey(k: string): string {
  return (k || '').toString().trim().toLowerCase().replace(/[\s_\-]/g, '');
}

function resolveField(key: string): keyof NewResource | 'custom' | null {
  return FIELD_ALIASES[normalizeKey(key)] ?? null;
}

function parseTags(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  const s = String(v).trim();
  if (!s) return [];
  // 支持 "a,b" / "a b" / "a;b" / "a|b"
  return s
    .split(/[,;|，；]|\s{1,}/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function parseBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v ?? '').trim().toLowerCase();
  return ['1', 'true', 'yes', 'y', '是', '收藏', '✓', 'star'].includes(s);
}

function parseTime(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'number') {
    // 秒级时间戳
    return v < 1e11 ? v * 1000 : v;
  }
  const s = String(v).trim();
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    return n < 1e11 ? n * 1000 : n;
  }
  // 兼容 "2024-01-02 03:04:05" 与 ISO
  const normalized = s.replace(/\//g, '-').replace(' ', 'T');
  const t = Date.parse(normalized.length <= 10 ? `${normalized}T00:00:00` : normalized);
  return Number.isNaN(t) ? undefined : t;
}

/** 猜测 kind */
function guessKind(url?: string, filePath?: string, notes?: string, desc?: string): NewResource['kind'] {
  if (filePath) return 'file';
  if (url) return 'link';
  if (notes || desc) return 'note';
  return 'link';
}

/**
 * 判断字符串是否更像本地路径而非网页链接。
 * 覆盖：Windows 盘符路径、UNC 路径、~/ 开头、相对路径、纯文件名（含扩展名）。
 */
function looksLikeLocalPath(s: string): boolean {
  const v = s.trim();
  if (!v) return false;
  // 带协议的显然不是本地路径
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return false;
  if (/^(mailto|tel|magnet|thunder|ed2k|data|javascript):/i.test(v)) return false;
  // UNC 或盘符
  if (/^\\\\/.test(v)) return true;
  if (/^[a-zA-Z]:[\\/]/.test(v)) return true;
  // 波浪号 home
  if (v.startsWith('~/') || v.startsWith('.\\') || v.startsWith('./') || v.startsWith('..\\')) return true;
  // 含反斜杠且形如路径
  if (/^[^\s/]*[\\/][^\s/]+/.test(v) && !v.includes(' ')) return true;
  // 纯文件名（带常见扩展名）
  if (/^[\w\u4e00-\u9fa5 ()-]+\.[a-z0-9]{1,6}$/i.test(v)) return true;
  return false;
}

export function parseImportFile(
  content: string,
  format: 'csv' | 'json',
): { rows: Record<string, unknown>[]; columns: string[]; errors: string[] } {
  const errors: string[] = [];
  if (format === 'csv') {
    const res = Papa.parse<Record<string, unknown>>(content, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => (h || '').trim(),
    });
    for (const e of res.errors.slice(0, 10)) {
      errors.push(`第 ${(e.row ?? 0) + 2} 行：${e.message}`);
    }
    const rows = res.data.filter((r) => r && Object.values(r).some((v) => String(v ?? '').trim()));
    const columns = res.meta.fields || [];
    return { rows, columns, errors };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (e) {
    return { rows: [], columns: [], errors: [`JSON 解析失败：${(e as Error).message}`] };
  }
  let arr: unknown[] = [];
  if (Array.isArray(parsed)) {
    arr = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as any).resources)) {
    arr = (parsed as any).resources;
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as any).items)) {
    arr = (parsed as any).items;
  } else {
    return { rows: [], columns: [], errors: ['无法识别的 JSON 结构，应为数组或包含 resources 字段的对象'] };
  }
  const rows: Record<string, unknown>[] = [];
  const colSet = new Set<string>();
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    // 展开嵌套 custom 字段
    if (rec.custom && typeof rec.custom === 'object') {
      for (const [k, v] of Object.entries(rec.custom as Record<string, unknown>)) {
        rec[`custom.${k}`] = v;
      }
    }
    rows.push(rec);
    for (const k of Object.keys(rec)) colSet.add(k);
  }
  return { rows, columns: [...colSet], errors };
}

export function buildPreview(
  content: string,
  format: 'csv' | 'json',
): ImportPreview {
  const { rows, columns, errors } = parseImportFile(content, format);
  const sample = rows.slice(0, 8).map((r) => {
    const o: Record<string, string> = {};
    for (const c of columns) {
      const v = r[c];
      o[c] = v === undefined || v === null ? '' : String(v);
    }
    return o;
  });
  return { total: rows.length, columns, sample, format, errors };
}

/** 将原始行转换为资源对象 */
export function toResources(
  rows: Record<string, unknown>[],
  errors: string[],
): NewResource[] {
  const out: NewResource[] = [];
  rows.forEach((row, i) => {
    const rec: Partial<NewResource> & { custom: Record<string, string> } = {
      title: '',
      kind: 'link',
      tags: [],
      favorite: false,
      custom: {},
    };
    for (const [key, rawValue] of Object.entries(row)) {
      const value = rawValue === undefined || rawValue === null ? '' : rawValue;
      if (normalizeKey(key).startsWith('custom.')) {
        const ck = key.slice('custom.'.length);
        if (String(value).trim()) rec.custom[ck] = String(value).trim();
        continue;
      }
      const field = resolveField(key);
      if (!field) continue;
      switch (field) {
        case 'title':
          rec.title = String(value).trim();
          break;
        case 'url': {
          const s = String(value).trim();
          if (s) {
            // 列名叫「链接」但内容可能是本地路径，按内容再分流一次
            if (looksLikeLocalPath(s)) {
              rec.filePath = s;
              rec.kind = 'file';
            } else {
              rec.url = s;
              rec.kind = 'link';
            }
          }
          break;
        }
        case 'filePath': {
          const s = String(value).trim();
          if (s) {
            // 路径列里若填的是 http 链接，同样按内容纠正
            if (/^(https?|ftp):\/\//i.test(s)) {
              rec.url = s;
              rec.kind = 'link';
            } else {
              rec.filePath = s;
              rec.kind = 'file';
            }
          }
          break;
        }
        case 'category':
          rec.category = String(value).trim() || undefined;
          break;
        case 'tags':
          rec.tags = parseTags(value);
          break;
        case 'description':
          rec.description = String(value).trim() || undefined;
          break;
        case 'notes':
          rec.notes = String(value).trim() || undefined;
          break;
        case 'favorite':
          rec.favorite = parseBool(value);
          break;
        case 'createdAt': {
          const t = parseTime(value);
          if (t) rec.createdAt = t;
          break;
        }
        case 'updatedAt': {
          const t = parseTime(value);
          if (t) rec.updatedAt = t;
          break;
        }
        case 'siteName':
          rec.siteName = String(value).trim() || undefined;
          break;
        case 'source':
          rec.source = String(value).trim() || undefined;
          break;
        default:
          break;
      }
    }
    if (!rec.title && !rec.url && !rec.filePath) {
      errors.push(`第 ${i + 2} 行：缺少标题与链接，已跳过`);
      return;
    }
    if (!rec.title) {
      rec.title = rec.url || rec.filePath || '未命名资源';
    }
    rec.kind = guessKind(rec.url, rec.filePath, rec.notes, rec.description);
    rec.source = rec.source || 'import';
    out.push(rec as NewResource);
  });
  return out;
}

/** 导入时需要的仓储能力（避免与 Repository 强耦合，便于测试） */
export interface ImportTarget {
  /** 按 url/路径查重：返回已存在的资源 */
  findByKey(urlOrPath: string): { id: string } | undefined;
  create(item: NewResource): void;
  update(id: string, patch: Partial<NewResource>): void;
}

/**
 * 执行导入。
 * @param dedupe true = 遇到相同链接/路径时更新已有记录；false = 一律新增
 */
export function importRows(
  rows: Record<string, unknown>[],
  target: ImportTarget,
  dedupe: boolean,
  errors: string[],
): ImportResult {
  const prepared = toResources(rows, errors);
  const categoriesCreated = new Set<string>();
  const tagsCreated = new Set<string>();
  let inserted = 0;
  let updated = 0;

  for (const item of prepared) {
    const key = item.url || item.filePath || '';
    const hit = dedupe && key ? target.findByKey(key) : undefined;
    if (hit) {
      target.update(hit.id, {
        title: item.title,
        category: item.category,
        tags: item.tags,
        description: item.description,
        notes: item.notes,
        custom: item.custom,
      });
      updated++;
    } else {
      target.create(item);
      inserted++;
    }
    if (item.category) categoriesCreated.add(item.category);
    item.tags.forEach((t) => tagsCreated.add(t));
  }
  return {
    inserted,
    updated,
    skipped: 0,
    categoriesCreated: [...categoriesCreated],
    tagsCreated: [...tagsCreated],
    errors,
  };
}