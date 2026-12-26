/** API Key / 凭证使用方登记的共享约束。主进程与渲染进程使用同一套归一化规则。 */

export const USED_BY_LIMIT = 20;
export const USED_BY_MAX_LENGTH = 80;

/**
 * 清理使用方名称：去空白、压缩连续空格、忽略大小写去重、限制长度与数量。
 * 该字段是用户输入的展示文本，不参与加密；API Key 本身仍由 DPAPI 单独加密。
 */
export function normalizeUsedBy(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim().replace(/\s+/g, ' ').slice(0, USED_BY_MAX_LENGTH);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= USED_BY_LIMIT) break;
  }
  return out;
}
