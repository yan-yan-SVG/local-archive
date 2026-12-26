/**
 * 全文检索索引：中文 bigram 倒排索引 + 精确子串校验。
 *
 * 为什么不用 SQLite FTS5？
 *  - 避免原生模块（better-sqlite3）编译/打包依赖，electron 打包更稳、跨机器即装即用；
 *  - 十万条量级以内，纯 JS 内存索引的查询延迟仍在毫秒级。
 *
 * 索引结构：Map<token, Set<resourceId>>
 * 分词策略：
 *  - 中文/日文：二元切分（bigram），单字额外入索引（保证单字查询可用）；
 *  - 英文/数字：按 \w+ 切词 + 小写化；
 *  - 查询时先取候选集（所有 token 的 posting 求交），再用原始文本做 includes 精确校验，
 *    避免 bigram 造成的假阳性。
 */

const CJK = /[\u4e00-\u9fa5\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]/;
const WORD = /[a-z0-9_]/i;

export interface IndexableDoc {
  id: string;
  fields: (string | undefined)[];
}

function isCjkChar(ch: string): boolean {
  return CJK.test(ch);
}

/** 超过该长度的连续字母数字串视为「超长词」，额外索引其 2~MAX_PREFIX 长度的前缀，保证子串可检索 */
const MAX_PREFIX = 8;
const LONG_WORD_THRESHOLD = 12;

function pushTokens(tokens: string[], seg: string): void {
  tokens.push(seg);
  if (seg.length > LONG_WORD_THRESHOLD) {
    // 超长无分隔串（如 URL 片段、hash、base64）：索引前 MAX_PREFIX 个字符的各长度前缀
    const limit = Math.min(seg.length, MAX_PREFIX);
    for (let len = 2; len <= limit; len++) tokens.push(seg.slice(0, len));
  }
}

/** 将文本切分为索引 token */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  const lower = text.toLowerCase();
  let i = 0;
  while (i < lower.length) {
    const ch = lower[i];
    if (isCjkChar(ch)) {
      // 中文连续段
      let j = i;
      while (j < lower.length && isCjkChar(lower[j])) j++;
      const seg = lower.slice(i, j);
      if (seg.length === 1) {
        tokens.push(seg);
      } else {
        for (let k = 0; k < seg.length - 1; k++) tokens.push(seg.slice(k, k + 2));
        // 单字也入索引，支持单字检索
        for (let k = 0; k < seg.length; k++) tokens.push(seg[k]);
      }
      i = j;
    } else if (WORD.test(ch)) {
      let j = i;
      while (j < lower.length && WORD.test(lower[j])) j++;
      pushTokens(tokens, lower.slice(i, j));
      i = j;
    } else {
      i++;
    }
  }
  return tokens;
}

/** 用于精确校验的规范化文本 */
function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

export class FullTextIndex {
  /** token -> 资源 id 集合 */
  private index = new Map<string, Set<string>>();
  /** id -> 规范化后的可搜索文本（用于最终精确校验） */
  private docs = new Map<string, string>();
  /** id -> token 列表（删除时用） */
  private docTokens = new Map<string, string[]>();

  get size(): number {
    return this.docs.size;
  }

  get tokenCount(): number {
    return this.index.size;
  }

  /** 添加或更新一条文档 */
  upsert(doc: IndexableDoc): void {
    this.remove(doc.id);
    const raw = doc.fields.filter(Boolean).join(' ') as string;
    const norm = normalize(raw);
    const tokens = tokenize(raw);
    this.docs.set(doc.id, norm);
    this.docTokens.set(doc.id, tokens);
    for (const t of tokens) {
      let set = this.index.get(t);
      if (!set) {
        set = new Set<string>();
        this.index.set(t, set);
      }
      set.add(doc.id);
    }
  }

  /** 删除一条文档 */
  remove(id: string): void {
    const tokens = this.docTokens.get(id);
    if (!tokens) return;
    for (const t of tokens) {
      const set = this.index.get(t);
      if (!set) continue;
      set.delete(id);
      if (set.size === 0) this.index.delete(t);
    }
    this.docTokens.delete(id);
    this.docs.delete(id);
  }

  clear(): void {
    this.index.clear();
    this.docs.clear();
    this.docTokens.clear();
  }

  /**
   * 搜索。
   * @param query 原始查询串，可包含空格分词（空格内为 AND）
   * @param candidates 限定候选集合（如已被筛选条件过滤出的 id 列表）
   * @returns 命中的 id 列表
   */
  search(query: string, candidates?: Set<string> | null): string[] {
    const q = normalize(query);
    if (!q) return candidates ? [...candidates] : [...this.docs.keys()];

    // 以空格分词，段间 AND
    const segments = q.split(/\s+/).filter(Boolean);
    let result: Set<string> | null = null;

    for (const seg of segments) {
      const tokens = [...new Set(tokenize(seg))];
      let segSet: Set<string> | null = null;
      for (const t of tokens) {
        const set = this.index.get(t);
        if (!set) {
          segSet = new Set<string>();
          break;
        }
        if (segSet === null) {
          segSet = new Set(set);
        } else {
          // 多 token 求交
          const next: string[] = [];
          for (const id of segSet) if (set.has(id)) next.push(id);
          segSet = new Set(next);
          if (segSet.size === 0) break;
        }
      }
      if (segSet === null) {
        // 纯符号查询，退化为全量精确匹配
        segSet = new Set(this.docs.keys());
      }
      if (result === null) {
        result = segSet;
      } else {
        const inter: string[] = [];
        for (const id of result) if (segSet.has(id)) inter.push(id);
        result = new Set(inter);
      }
      if (result.size === 0) break;
    }

    let base = result ?? new Set(this.docs.keys());
    if (candidates) {
      base = new Set([...base].filter((id) => candidates.has(id)));
    }

    // 精确子串校验，消除 bigram 假阳性
    const out: string[] = [];
    for (const id of base) {
      const text = this.docs.get(id);
      if (text && segments.every((s) => text.includes(s))) out.push(id);
    }
    return out;
  }
}