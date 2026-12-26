/**
 * 到期提醒的计算逻辑（纯函数，不碰 Electron API）。
 *
 * 单独拆出来的原因：这部分规则最容易被后续改动破坏，而它又没法靠肉眼验证，
 * 因此保持纯函数形态，由 scripts/test-notify.cjs 直接覆盖。
 *
 * 设计取舍：
 *  1) **一天只提醒一次**，而不是每次启动都弹。常驻托盘的应用反复打扰用户，
 *     结果就是用户直接把通知关掉，功能等于没有；
 *  2) 去重键是「条目 + 等级 + 日期」。同一天内等级变坏（warning → expired）
 *     会再提醒一次 —— 这是实质变化，值得再说一遍；
 *  3) 已过期超过 30 天的条目**不再提醒**：那时提醒已经没有行动价值，
 *     留在应用内的看板里即可，否则一个不负责任的旧记录会天天弹窗；
 *  4) 文案按紧迫度排序，最多列 3 条，其余用「等 N 项」收尾 ——
 *     系统通知的正文超过 3 行就会被系统截断，与其被截断不如自己控制。
 */
import type { SubscriptionAlert } from '../shared/types';

/** 超过这个天数仍未处理的过期项不再打扰（仅保留在应用内看板） */
export const STALE_EXPIRED_DAYS = 30;
/** 去重记录保留天数，超过即可清理 */
export const RECORD_TTL_DAYS = 14;
/** 通知正文最多列举的条目数 */
const MAX_BODY_ITEMS = 3;

/** 本地日期键 YYYY-MM-DD（注意不能用 toISOString，那是 UTC，跨时区会错一天） */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 从 now 起的下一个 hour 整点（若今天该时刻已过则顺延到明天） */
export function nextCheckAt(now: number, hour: number): number {
  const h = Math.min(23, Math.max(0, Math.floor(hour)));
  const d = new Date(now);
  d.setHours(h, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** 清理过期的去重记录，避免记录无限增长 */
export function pruneRecord(sent: Record<string, number>, now: number): Record<string, number> {
  const cutoff = now - RECORD_TTL_DAYS * 86400000;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(sent)) {
    if (typeof v === 'number' && v >= cutoff) out[k] = v;
  }
  return out;
}

/** 单条提醒的短文案 */
function describe(a: SubscriptionAlert): string {
  const d = a.daysLeft;
  if (d == null) return a.title;
  if (d < 0) return `${a.title}（已过期 ${Math.abs(d)} 天）`;
  if (d === 0) return `${a.title}（今天到期）`;
  return `${a.title}（还有 ${d} 天）`;
}

export interface PendingNotification {
  /** 本次提醒覆盖的去重键，发送成功后写回记录 */
  keys: string[];
  title: string;
  body: string;
  /** 本次提醒涉及的条目 */
  items: SubscriptionAlert[];
}

/**
 * 挑出「今天还没提醒过」的到期条目并组装通知文案。
 * 没有任何待提醒项时返回 null（调用方据此跳过发送）。
 */
export function collectPending(
  alerts: SubscriptionAlert[],
  sent: Record<string, number>,
  now: number,
): PendingNotification | null {
  const day = dayKey(now);
  const actionable = alerts.filter((a) => {
    if (a.level !== 'expired' && a.level !== 'critical' && a.level !== 'warning') return false;
    // 早已过期且没人处理的条目不再打扰
    if (a.daysLeft != null && a.daysLeft < -STALE_EXPIRED_DAYS) return false;
    return true;
  });

  const pending = actionable.filter((a) => !( `${a.id}|${a.level}|${day}` in sent));
  if (!pending.length) return null;

  // 最紧急的排最前：先按剩余天数升序
  pending.sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));

  const expired = pending.filter((a) => a.level === 'expired').length;
  const critical = pending.filter((a) => a.level === 'critical').length;
  const warning = pending.filter((a) => a.level === 'warning').length;

  const parts: string[] = [];
  if (expired) parts.push(`${expired} 项已过期`);
  if (critical) parts.push(`${critical} 项 7 天内到期`);
  if (warning) parts.push(`${warning} 项 30 天内到期`);
  const title = parts.join(' · ') || '有订阅需要处理';

  const shown = pending.slice(0, MAX_BODY_ITEMS).map(describe);
  const rest = pending.length - shown.length;
  const body = rest > 0 ? `${shown.join('、')} 等 ${pending.length} 项` : shown.join('、');

  return {
    keys: pending.map((a) => `${a.id}|${a.level}|${day}`),
    title,
    body,
    items: pending,
  };
}
