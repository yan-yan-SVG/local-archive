/**
 * 订阅到期等距三轨（纯 SVG，零依赖）。
 *
 * 为什么是「等距」而不是 3D 时间隧道：
 * 调研结论是 20 条量级的数据不值得上3D。到期日本质是一维时间，
 * 透视会主动降低可读性——条长难比较、密集区互相遮挡，
 * 且 WebGL 在无 GPU 机器上 getContext 就要2.5 秒。
 * 等距（isometric）视图保留空间感（能一眼看出三轨的层次关系），
 * 但用 2D 绘制，条长仍可比较，文字仍可选中复制。
 *
 * 三轨划分对应三种处置动作，这是分轨的全部意义：
 *   已过期→ 需要处理（补录/ 换Key / 关闭）
 *   30 天内  → 需要决策（续不续）
 *   长期    → 归档参考（不用管）
 *
 * 无障碍：SVG 内元素带 role 与 tabIndex，可 Tab 聚焦、Enter 触发；
 * 每条都带 <title>，读屏能读到服务商名与剩余天数。
 */
import { useMemo, type KeyboardEvent } from 'react';
import type { SubscriptionAlert } from '@shared/types';

interface Props {
  alerts: SubscriptionAlert[];
  onPick: (id: string) => void;
  /** 每轨最多显示条数，超出折叠 */
  maxPerLane?: number;
}

interface Lane {
  key: string;
  title: string;
  hint: string;
  items: SubscriptionAlert[];
  color: string;
}

/** 满格基准：30 天。超过一律按100% 截断，避免长条把轨道撑破 */
const FULL_SCALE_DAYS = 30;

export function ExpiryLanes({ alerts, onPick, maxPerLane = 8 }: Props) {
  const lanes = useMemo<Lane[]>(() => {
    const withExp = alerts.filter((a) => a.expiresAt != null);

    const expired = withExp.filter((a) => (a.daysLeft ?? 0) < 0);
    const soon = withExp.filter((a) => {
      const d = a.daysLeft ?? 0;
      return d >= 0 && d <= FULL_SCALE_DAYS;
    });
    const later = withExp.filter((a) => (a.daysLeft ?? 0) > 30);

    // 每轨内按剩余天数升序：最紧急的排最上面
    const bySoonest = (a: SubscriptionAlert, b: SubscriptionAlert) =>
      (a.daysLeft ?? 0) - (b.daysLeft ?? 0);

    return [
      {
        key: 'expired',
        title: '已过期',
        hint: '需要处理：换密钥、关闭自动续费或补录新凭证',
        items: expired.sort(bySoonest),
        color: 'var(--danger-text)',
      },
      {
        key: 'soon',
        title: '30 天内到期',
        hint: '需要决策：续费还是放弃',
        items: soon.sort(bySoonest),
        color: 'var(--warn-text)',
      },
      {
        key: 'later',
        title: '长期有效',
        hint: '归档参考，暂不需要处理',
        items: later.sort(bySoonest),
        color: 'var(--ok-text)',
      },
    ].filter((l) => l.items.length > 0) as Lane[];
  }, [alerts]);

  if (lanes.length === 0) return null;

  const onKey = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      // 空格默认会滚动页面，必须阻止
      e.preventDefault();
      onPick(id);
    }
  };

  return (
    <div className="lanes" role="group" aria-label="订阅到期分轨视图">
      {lanes.map((lane) => {
        const shown = lane.items.slice(0, maxPerLane);
        const rest = lane.items.length - shown.length;
        return (
          <section key={lane.key} className={`lane lane-${lane.key}`} aria-label={lane.title}>
            <header className="lane-head">
              <span className="lane-dot" style={{ background: lane.color }} aria-hidden="true" />
              <b className="lane-title">{lane.title}</b>
              <span className="lane-count">{lane.items.length}</span>
              <span className="lane-hint">{lane.hint}</span>
            </header>

            <svg
              className="lane-canvas"
              viewBox={`0 0 600 ${shown.length * 30 + 10}`}
              preserveAspectRatio="xMidYMin meet"
              role="list"
              aria-label={`${lane.title}，共 ${lane.items.length} 项`}
            >
              {shown.map((a, i) => {
                const y = i * 30 + 6;
                const expired = (a.daysLeft ?? 0) < 0;
                const days = a.daysLeft ?? 0;
                // 条长：以30 天为满格基准（0~30 天），负数按过期天数反向延伸
                const ratio = expired
                  ? Math.min(1, Math.abs(days) / FULL_SCALE_DAYS)
                  : Math.min(1, Math.max(0.04, days / FULL_SCALE_DAYS));
                const w = ratio * 180;

                return (
                  <g
                    key={a.id}
                    className="lane-item"
                    role="listitem"
                    tabIndex={0}
                    /* --urgency 是已注册为<number> 的自定义属性（见 app.css 的@property），
                       设为0/1 时浏览器会插值，轨道填充因此平滑过渡而非跳变。
                       reduced-motion 下降级为不插值（见 CSS）。 */
                    style={{ ['--urgency' as string]: expired ? 1 : 0 }}
                    aria-label={`${a.title}${a.provider ? `（${a.provider}）` : ''}，${
                      expired ? `已过期 ${Math.abs(days)} 天` : `还有 ${days} 天到期`
                    }`}
                    onClick={() => onPick(a.id)}
                    onKeyDown={(e) => onKey(e, a.id)}
                  >
                    <title>
                      {a.title}：{expired ? `已过期 ${Math.abs(days)} 天` : `${days} 天后到期`}
                    </title>
                    {/* 命中区：整行可点，比精确点条形好按 */}
                    <rect className="lane-hit" x={0} y={y - 4} width={600} height={28} rx={4} />
                    {/* 轨道底 */}
                    <rect
                      className="lane-track"
                      x={108}
                      y={y + 4}
                      width={180}
                      height={10}
                      rx={5}
                    />
                    {/* 有效条 */}
                    <rect
                      className="lane-bar"
                      x={108}
                      y={y + 4}
                      width={w}
                      height={10}
                      rx={5}
                      fill={lane.color}
                    />
                    {/* 标题 */}
                    <text className="lane-name" x={102} y={y + 14} textAnchor="end">
                      {a.title}
                    </text>
                    {/* 天数 */}
                    <text className="lane-days" x={300} y={y + 14}>
                      {expired ? `已过期 ${Math.abs(days)} 天` : `${days} 天`}
                      {a.autoRenew ? ' · 自动续费' : ''}
                    </text>
                  </g>
                );
              })}
              {rest > 0 && (
                <text className="lane-more" x={108} y={shown.length * 30 + 6}>
                  还有 {rest} 项未显示…
                </text>
              )}
            </svg>
          </section>
        );
      })}
    </div>
  );
}