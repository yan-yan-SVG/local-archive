import { useMemo } from 'react';
import type { SubscriptionAlert, AlertLevel } from '@shared/types';

interface Props {
  alerts: SubscriptionAlert[];
  /** 点击某条订阅（打开详情） */
  onPick: (id: string) => void;
}

const DAY = 86400000;
const MAX_ROWS = 9;

/** 语义等级 → 颜色 token（复用全局变量，明暗主题自动适配） */
const LEVEL_COLOR: Record<AlertLevel, string> = {
  expired: 'var(--danger)',
  critical: 'var(--warn)',
  warning: 'var(--caution)',
  ok: 'var(--ok)',
  none: 'var(--text-muted)',
};

const LEVEL_LABEL: Record<AlertLevel, string> = {
  expired: '已过期',
  critical: '7 天内到期',
  warning: '30 天内到期',
  ok: '运行中',
  none: '未知',
};

/**
 * 订阅到期时间轴（纯 SVG，零依赖）。
 *
 * 为什么不用 3D：到期日本质是一维时间，透视会主动降低可读性
 * （条长难比较、密集区被遮挡），且3D 引擎在无 GPU 环境下不可用——
 * 而这正是本项目需要兼容的机器。这里用 SVG 横向甘特图：
 * x 轴 = 时间，条 = 剩余有效期，颜色 = 紧迫度，一眼看出「下个月要续哪几个」。
 */
export function ExpiryTimeline({ alerts, onPick }: Props) {
  const model = useMemo(() => {
    const rows = alerts.filter((a) => a.expiresAt).slice(0, MAX_ROWS);
    if (!rows.length) return null;

    const now = Date.now();
    const maxExp = Math.max(...rows.map((a) => a.expiresAt!));
    // 时间轴范围：过去留 10 天（容纳已过期），未来到最远到期 + 10 天
    const t0 = now - 10 * DAY;
    const t1 = Math.max(maxExp, now + 30 * DAY) + 10 * DAY;

    const PAD_L = 4;
    const PAD_R = 4;
    const BAR_W = 560; // 内部逻辑宽度，配合 viewBox 缩放
    const ROW = 26;
    const TOP = 8;
    const AXIS_H = 22;
    const height = TOP + rows.length * ROW + AXIS_H;

    const x = (t: number) =>
      PAD_L + ((Math.min(Math.max(t, t0), t1) - t0) / (t1 - t0)) * (BAR_W - PAD_L - PAD_R);

    // 月度刻度
    const months: { x: number; label: string }[] = [];
    const cur = new Date(t0);
    cur.setDate(1);
    cur.setHours(0, 0, 0, 0);
    while (cur.getTime() < t1) {
      const label = `${cur.getMonth() + 1}月`;
      months.push({ x: x(cur.getTime()), label });
      cur.setMonth(cur.getMonth() + 1);
    }

    return { rows, t0, t1, x, months, ROW, TOP, AXIS_H, height, BAR_W, now };
  }, [alerts]);

  if (!model) return null;
  const { rows, x, months, ROW, TOP, height, BAR_W, now } = model;

  const truncated = alerts.filter((a) => a.expiresAt).length > MAX_ROWS;

  return (
    <div className="tl">
      <div className="tl-head">
        <span className="tl-title">到期时间轴</span>
        <span className="tl-sub">未来 12 个月 · 条长 = 剩余有效期</span>
      </div>
      <svg
        className="tl-svg"
        viewBox={`0 0 ${BAR_W} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`订阅到期时间轴，共 ${rows.length} 条订阅`}
      >
        {/* 月度网格 */}
        {months.map((m) => (
          <g key={m.label + m.x}>
            <line x1={m.x} y1={TOP - 4} x2={m.x} y2={TOP + rows.length * ROW} className="tl-grid" />
            <text x={m.x + 3} y={height - 6} className="tl-axis">
              {m.label}
            </text>
          </g>
        ))}

        {/* 今天 */}
        <line x1={x(now)} y1={TOP - 4} x2={x(now)} y2={TOP + rows.length * ROW} className="tl-today" />
        <text x={x(now) - 3} y={TOP + 2} className="tl-today-label" textAnchor="end">
          今天
        </text>

        {rows.map((a, i) => {
          const exp = a.expiresAt!;
          const expired = exp < now;
          // 已过期：条画在今天左侧；未过期：从今天延伸到到期日
          const x1 = expired ? x(exp) : x(now);
          const x2 = x(exp);
          const w = Math.max(3, x2 - x1);
          const y = TOP + i * ROW;
          const color = LEVEL_COLOR[a.level] || LEVEL_COLOR.none;
          const tip = expired
            ? `${a.title} · 已过期 ${Math.abs(a.daysLeft ?? 0)} 天`
            : `${a.title} · ${a.daysLeft ?? 0} 天后到期${a.autoRenew ? ' · 自动续费' : ''}`;
          return (
            <g
              key={a.id}
              className="tl-row"
              onClick={() => onPick(a.id)}
              tabIndex={0}
              role="button"
              aria-label={tip}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPick(a.id);
                }
              }}
            >
              <title>{`${tip}（${LEVEL_LABEL[a.level]}）`}</title>
              <rect x={0} y={y} width={BAR_W} height={ROW - 6} className="tl-hit" />
              <rect x={x1} y={y + 3} width={w} height={ROW - 14} rx={3} fill={color} className="tl-bar">
                {expired && <rect x={x1} y={y + 3} width={w} height={ROW - 14} rx={3} className="tl-bar-expired" />}
              </rect>
              {a.autoRenew && (
                <text x={x2 + 5} y={y + ROW / 2 - 1} className="tl-renew">
                  ↻
                </text>
              )}
              <text x={x1 - 5} y={y + ROW / 2} className="tl-name" textAnchor="end">
                {a.title.length > 12 ? `${a.title.slice(0, 12)}…` : a.title}
              </text>
            </g>
          );
        })}
      </svg>
      {truncated && <div className="tl-more">仅显示最近 {MAX_ROWS} 条，完整列表见下方</div>}
    </div>
  );
}