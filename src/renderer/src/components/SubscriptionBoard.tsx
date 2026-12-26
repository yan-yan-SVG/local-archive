import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CalendarClock,
  ChevronRight,
  CreditCard,
  KeyRound,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import type { Resource, SubscriptionAlert, SubscriptionDashboard } from '@shared/types';
import { findPreset } from '@shared/providers';
import { api, daysLeft, expiryText, fmtMoney } from '../lib';
import { useToast } from './Toast';
import { ExpiryTimeline } from './ExpiryTimeline';
import { ExpiryLanes } from './ExpiryLanes';
import { CredentialGraph } from './CredentialGraph';
import { CredentialGalaxy } from './CredentialGalaxy';

interface Props {
  data: SubscriptionDashboard;
  onPick: (id: string) => void;
  onAdd: () => void;
  /** 全量资源，供关系图谱构建节点 */
  resources: Resource[];
}

export function SubscriptionBoard({ data, onPick, onAdd, resources }: Props) {
  const toast = useToast();
  const [expanded, setExpanded] = useState(false);
  // 图谱默认不渲染：Canvas + 力导向在看板首屏就启动会拖慢视图切换
  const [showGraph, setShowGraph] = useState(false);
  // 平面关系图信息密度高、可读性优先，是默认视图；
  // 立体星图是「看结构与体量」的展示视图，同一份数据、同一套关系语义。
  const [graphMode, setGraphMode] = useState<'flat' | 'galaxy'>('flat');

  const alerts = useMemo(
    () => [...data.expired, ...data.critical, ...data.warning],
    [data],
  );

  const openRenew = async (a: SubscriptionAlert) => {
    const r = a.renewUrl || findPreset(a.provider)?.billingUrl;
    if (r) await api.openExternal(r);
    else toast('这条记录没有填写续费链接', 'info');
  };

  if (data.total === 0) {
    return (
      <div className="board empty-board">
        <div className="board-empty-icon">
          <KeyRound size={22} />
        </div>
        <div className="board-empty-title">还没有记录任何凭证或订阅</div>
        <div className="board-empty-desc">
          把各平台的 API Key、账号密码、会员到期日与账户余额集中管理，
          到期前和余额不足时这里会提醒你。
        </div>
        <button className="btn primary" onClick={onAdd}>
          <KeyRound size={14} /> 添加第一条凭证
        </button>
      </div>
    );
  }

  return (
    <div className="board">
      {/* 概览卡片 */}
      <div className="board-stats">
        <div className="bs-card">
          <div className="bs-label">
            <Wallet size={12} /> 账户余额合计
          </div>
          {data.totalBalance.length ? (
            <div className="bs-value">
              {data.totalBalance.map((b) => (
                <span key={b.currency}>{fmtMoney(b.amount, b.currency)}</span>
              ))}
            </div>
          ) : (
            <div className="bs-value muted">未填写</div>
          )}
        </div>

        <div className="bs-card">
          <div className="bs-label">
            <CreditCard size={12} /> 订阅支出（按套餐名估算）
          </div>
          <div className="bs-value">
            {data.yearlySpend > 0 ? (
              <>
                {fmtMoney(data.yearlySpend, data.currency)}
                <span className="bs-unit">/年</span>
              </>
            ) : (
              <span className="muted">未识别到价格</span>
            )}
          </div>
          {data.monthlySpend > 0 && (
            <div className="bs-sub">月均 {fmtMoney(data.monthlySpend, data.currency)}</div>
          )}
        </div>

        <div className="bs-card">
          <div className="bs-label">
            <KeyRound size={12} /> 凭证完整度
          </div>
          <div className="bs-value">
            {data.withSecret}
            <span className="bs-unit">/ {data.total}</span>
          </div>
          {data.missingSecret > 0 && (
            <div className="bs-sub warn">
              <TrendingDown size={11} /> {data.missingSecret} 条缺密钥
            </div>
          )}
        </div>

        <div className="bs-card">
          <div className="bs-label">
            <CalendarClock size={12} /> 30 天内到期
          </div>
          <div className="bs-value">
            {data.expired.length + data.critical.length + data.warning.length}
          </div>
          {data.expired.length > 0 && (
            <div className="bs-sub danger">{data.expired.length} 条已过期</div>
          )}
        </div>
      </div>

      {/* 到期时间轴：把「什么时候续费」从列表问题变成时间问题 */}
      {data.timeline.length > 0 && (
        <section className="board-section">
          <ExpiryTimeline alerts={data.timeline} onPick={onPick} />
        </section>
      )}

      {/* 到期分轨：把「该做什么」按处置动作分三组。
          与上面时间轴互补 —— 时间轴回答"什么时候到期"，
          分轨回答"这条现在要不要管"，后者是真正驱动决策的视角。 */}
      {data.timeline.length > 0 && (
        <section className="board-section">
          <h4 className="bs-head">
            按处置优先级分轨
            <span className="bs-head-hint">从上到下：需要处理 → 需要决策 → 暂不关心</span>
          </h4>
          <ExpiryLanes alerts={data.timeline} onPick={onPick} />
        </section>
      )}

      {/* 凭证关系图谱：默认折叠。
          Canvas 图谱在看板首屏就渲染会拖慢切换，且大部分时候用不上，
          所以做成按需展开 —— 展开时才 mount，力导向才会启动。
          展开后可选平面/立体两种视图，二者共用数据层，切换不需要重新理解图例。 */}
      <section className="board-section">
        <div className="bs-head-row">
          <button
            className="bs-head bs-toggle"
            aria-expanded={showGraph}
            onClick={() => setShowGraph((v) => !v)}
          >
            <ChevronRight
              size={13}
              style={{ transform: showGraph ? 'rotate(90deg)' : 'none', transition: 'transform var(--motion-2)' }}
              aria-hidden="true"
            />
            凭证关系图谱
            <span className="bs-head-hint">
              看服务商、分类、标签之间的关联；点击服务商可聚焦
            </span>
          </button>
          {showGraph && (
            <div className="view-switch graph-mode" role="group" aria-label="图谱视图">
              <button
                className={`vs-btn${graphMode === 'flat' ? ' on' : ''}`}
                aria-pressed={graphMode === 'flat'}
                title="平面关系图：信息密度高，适合读具体关系"
                onClick={() => setGraphMode('flat')}
              >
                平面
              </button>
              <button
                className={`vs-btn${graphMode === 'galaxy' ? ' on' : ''}`}
                aria-pressed={graphMode === 'galaxy'}
                title="立体星图：零 WebGL 透视投影，适合看整体结构"
                onClick={() => setGraphMode('galaxy')}
              >
                星图
              </button>
            </div>
          )}
        </div>
        {showGraph && (
          <div className="graph-host">
            {graphMode === 'flat' ? (
              <CredentialGraph resources={resources} onPick={onPick} width={620} height={400} />
            ) : (
              <CredentialGalaxy resources={resources} onPick={onPick} height={400} />
            )}
          </div>
        )}
      </section>

      {/* 低余额 */}
      {data.lowBalance.length > 0 && (
        <section className="board-section">
          <h4 className="bs-head warn">
            <AlertTriangle size={13} /> 余额不足
          </h4>
          <div className="alert-list">
            {data.lowBalance.slice(0, expanded ? 99 : 3).map((a) => (
              <div key={a.id} className={`alert-row ${a.level}`} onClick={() => onPick(a.id)}>
                <ProviderBadge provider={a.provider} />
                <span className="al-title">{a.title}</span>
                <span className="al-meta">
                  {a.balance !== undefined ? (
                    <b className={a.balance <= 0 ? 'danger' : 'warn'}>
                      {fmtMoney(a.balance, a.currency)}
                    </b>
                  ) : null}
                  {a.autoRenew && <span className="tag-mini">自动续费</span>}
                </span>
                <button
                  className="btn ghost icon sm"
                  title="去续费 / 充值"
                  onClick={(e) => {
                    e.stopPropagation();
                    void openRenew(a);
                  }}
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 到期提醒 */}
      {alerts.length > 0 && (
        <section className="board-section">
          <h4 className="bs-head danger">
            <AlertOctagon size={13} /> 到期提醒
          </h4>
          <div className="alert-list">
            {alerts.slice(0, expanded ? 99 : 5).map((a) => (
              <div key={a.id} className={`alert-row ${a.level}`} onClick={() => onPick(a.id)}>
                <ProviderBadge provider={a.provider} />
                <span className="al-title">{a.title}</span>
                <span className="al-meta">
                  <b className={a.level}>{expiryText(a.expiresAt)}</b>
                  {a.autoRenew && <span className="tag-mini ok">自动续费</span>}
                </span>
                <button
                  className="btn ghost icon sm"
                  title="去续费"
                  onClick={(e) => {
                    e.stopPropagation();
                    void openRenew(a);
                  }}
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            ))}
            {alerts.length > 5 && (
              <button className="btn ghost sm board-more" onClick={() => setExpanded((v) => !v)}>
                {expanded ? '收起' : `展开其余 ${alerts.length - 5} 条`}
              </button>
            )}
          </div>
        </section>
      )}

      {/* 全部正常时给个正向反馈 */}
      {alerts.length === 0 && data.lowBalance.length === 0 && (
        <div className="board-ok">
          <CalendarClock size={15} />
          <span>
            {data.total > 0
              ? '近期没有到期或余额不足的凭证'
              : '添加订阅信息后即可在这里看到到期与余额提醒'}
          </span>
        </div>
      )}
    </div>
  );
}

/** 服务商彩色徽标 */
export function ProviderBadge({ provider, size = 18 }: { provider?: string; size?: number }) {
  const p = findPreset(provider);
  return (
    <span
      className="provider-badge"
      style={{
        background: p?.color ?? 'var(--text-muted)',
        width: size,
        height: size,
        fontSize: size <= 18 ? 9 : 10,
      }}
      title={p?.name ?? provider ?? '未知服务商'}
    >
      {p?.short ?? (provider ? provider.slice(0, 2).toUpperCase() : '?')}
    </span>
  );
}

/** 列表行内用的到期徽标 */
export function ExpiryBadge({ resource }: { resource: Resource }) {
  const e = resource.credential?.expiresAt;
  if (!e) return null;
  const d = daysLeft(e)!;
  const level = d < 0 ? 'expired' : d <= 7 ? 'critical' : d <= 30 ? 'warning' : 'ok';
  const label = d < 0 ? `过期 ${Math.abs(d)} 天` : d === 0 ? '今天到期' : `${d} 天`;
  return <span className={`expiry-badge ${level}`}>{label}</span>;
}
