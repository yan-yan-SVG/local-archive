/**
 * 凭证关系图谱（2D 力导向，Canvas 渲染）。
 *
 * 为什么默认仍是 2D（这是调研后的明确决策，不是没试）：
 *  - WebGL 在无 GPU 机器上 getContext('webgl2') 单次阻塞约 2.5 秒，
 *    桌面凭证库「秒开」是底线；
 *  - 200 节点以内，3D 的空间分离度优势用不上，信息密度反而低于 2D；
 *  - GPU 进程崩溃会带走整个应用，而凭证管理器容错率为零。
 *  用 react-force-graph-2d（Canvas 2D，58KB gzip，零 three 依赖）。
 *
 * 需要 3D 时走的是 CredentialGalaxy（d3-force-3d 算布局 + Canvas2D 自投影，
 * 零 WebGL），看板上可与之切换：同一份数据、同一套关系语义，
 * 但那个视图是「看整体结构」用的，不承担默认视图的可读性责任。
 *
 * 图谱表达的关系（对凭证库真正有意义的）：
 *   服务商（中心节点） ← 持有 → 凭证记录
 *   分类 / 标签（次级节点） ← 归类 → 凭证记录
 * 这能回答「我在哪个平台存了几个密钥」「这些记录被哪些标签串在一起」。
 */
import { useMemo, useRef, useState, useEffect } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import type { Resource } from '@shared/types';
import { resolveColor, watchThemeForColors } from '../lib/canvasColor';

interface Props {
  resources: Resource[];
  /** 点击节点：凭证节点打开详情；聚合节点仅聚焦 */
  onPick?: (id: string) => void;
  width?: number;
  height?: number;
}

interface GNode {
  id: string;
  name: string;
  /** nodeVal 是 force-graph 内部的类型名；这里另设kind 区分语义 */
  kind: 'provider' | 'category' | 'tag' | 'secret';
  val: number;
  color: string;
  x?: number;
  y?: number;
}
interface GLink {
  source: string;
  target: string;
}

const MAX_NODES = 220;

/** 节点类型的中文名，供 tooltip 与读屏文本复用 */
const KIND_LABEL: Record<GNode['kind'], string> = {
  provider: '服务商',
  secret: '凭证',
  category: '分类',
  tag: '标签',
};

export function CredentialGraph({ resources, onPick, width = 560, height = 380 }: Props) {
  const [focus, setFocus] = useState<string | null>(null);
  const [hover, setHover] = useState<GNode | null>(null);
  const graphRef = useRef<any>(null);
  /** 已经为当前这批数据自动装过画面了吗（每次换数据只装一次，之后交给用户自己缩） */
  const fittedRef = useRef(false);

  const { nodes, links } = useMemo(() => {
    const ns: GNode[] = [];
    const ls: GLink[] = [];

    // 只取凭证类记录 —— 链接/文件/笔记之间没有「持有」关系
    const secrets = resources.filter((r) => r.kind === 'secret');

    /** 按 id 去重建节点；已存在则直接返回，不重复插入 */
    const ensure = (id: string, name: string, kind: GNode['kind'], color: string) => {
      if (!ns.find((n) => n.id === id)) ns.push({ id, name, kind, val: 1, color });
      return id;
    };

    const capped = secrets.slice(0, MAX_NODES);

    for (const r of capped) {
      const pid = ensure(
        `p:${r.credential?.provider ?? 'unknown'}`,
        r.credential?.provider ?? '未分类服务商',
        'provider',
        'var(--accent)',
      );
      ensure(`s:${r.id}`, r.title, 'secret', 'var(--ok)');
      ls.push({ source: pid, target: `s:${r.id}` });

      if (r.category) {
        const cid = ensure(`c:${r.category}`, r.category, 'category', 'var(--warn)');
        ls.push({ source: cid, target: `s:${r.id}` });
      }
      for (const t of r.tags.slice(0, 3)) {
        const tid = ensure(`t:${t}`, t, 'tag', 'var(--text-muted)');
        ls.push({ source: tid, target: `s:${r.id}` });
      }
    }

    // 节点大小：服务商与其分类按关联数放大，凭证固定
    const deg = new Map<string, number>();
    for (const l of ls) {
      deg.set(l.source, (deg.get(l.source) ?? 0) + 1);
      deg.set(l.target, (deg.get(l.target) ?? 0) + 1);
    }
    for (const n of ns) {
      const d = deg.get(n.id) ?? 1;
      n.val = n.kind === 'secret' ? 3 : Math.min(10, 3 + d);
    }

    return { nodes: ns, links: ls };
  }, [resources]);

  // 首帧预热，避免打开瞬间节点堆在中心再炸开（force-graph 的常见观感问题）
  useEffect(() => {
    const g = graphRef.current;
    if (!g) return;
    fittedRef.current = false;
    g.d3ReheatSimulation?.();
    let ticks = 0;
    const id = setInterval(() => {
      ticks++;
      g.d3Force?.('charge')?.strength?.(ticks > 60 ? 0 : -70);
      if (ticks >= 60) clearInterval(id);
    }, 0);

    // 布局收敛后把整张图装进画布。
    // 力导向的坐标尺度由节点数与斥力决定，不装一下只有几百个单位 ——
    // 画在 800x400 的画布上就是中间一小团，四周全是空白。
    // 主路径是 onEngineStop；定时器是兜底：隐藏窗口里 rAF 被节流，
    // 引擎的冷却计数可能永远走不完，onEngineStop 也就不来了（截图脚本正是这种情况）。
    const fit = () => {
      if (fittedRef.current) return;
      fittedRef.current = true;
      g.zoomToFit?.(0, 40);
    };
    const fallback = setTimeout(fit, 2500);

    return () => {
      clearInterval(id);
      clearTimeout(fallback);
    };
  }, [nodes]);

  // 主题切换后 CSS 变量值会变，颜色缓存必须失效，否则图谱仍是旧主题的颜色
  useEffect(() => watchThemeForColors(), []);

  if (!nodes.length) return null;

  // 聚焦时只显示该节点的邻居
  const neighbors = useMemo(() => {
    if (!focus) return null;
    const set = new Set<string>([focus]);
    for (const l of links) {
      if (l.source === focus) set.add(l.target);
      if (l.target === focus) set.add(l.source);
    }
    return set;
  }, [focus, links]);

  const dim = (id: string) => (neighbors && !neighbors.has(id) ? 0.16 : 1);

  /**
   * 画节点标签。单独放在所有节点之后画，有两个理由：
   *  1) 标签需要避让，得先知道整帧有哪些位置被占了 —— 分散在 nodeCanvasObject 里画，
   *     就变成「谁先被遍历到谁就压在上面」，同一个图每次刷新糊的地方还不一样；
   *  2) 位置紧张时要能按优先级取舍：枢纽（服务商/分类）的名字比一串凭证名值得读。
   * 判据用 globalScale（缩放）而不是节点大小：缩得小的时候文字本身就糊在一起了。
   */
  const drawLabels = (ctx: CanvasRenderingContext2D, globalScale: number) => {
    const showLeaves = globalScale > 1.1;
    const ordered = nodes
      .map((n) => {
        const r = Math.max(2.5, (n.val as number) * 1.15);
        return {
          n,
          r,
          // 正在交互的节点必须能读到名字
          hot: n.id === focus || n.id === hover?.id || (neighbors?.has(n.id) ?? false),
          hub: n.kind !== 'secret',
        };
      })
      .filter((c) => c.hot || c.hub || showLeaves)
      .sort((a, b) => Number(b.hot) - Number(a.hot) || Number(b.hub) - Number(a.hub));

    const fs = Math.max(9 / globalScale, 2.4);
    ctx.font = `${fs}px 'Microsoft YaHei UI', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = resolveColor('var(--text)');

    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const c of ordered) {
      const x = c.n.x ?? 0;
      const y = (c.n.y ?? 0) + c.r + 1.2;
      const half = ctx.measureText(c.n.name).width / 2;
      const box = { x0: x - half - 1, y0: y - 1, x1: x + half + 1, y1: y + fs + 2 };
      if (!c.hot && placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) {
        continue;
      }
      placed.push(box);
      ctx.globalAlpha = dim(c.n.id) * 0.92;
      ctx.fillText(c.n.name, x, y);
    }
    ctx.globalAlpha = 1;
  };

  return (
    <div className="graph-wrap">
      <div className="graph-toolbar">
        <span className="graph-stats">
          {nodes.length} 个节点 · {links.length} 条关系
          {resources.filter((r) => r.kind === 'secret').length > MAX_NODES &&
            `（仅显示前 ${MAX_NODES} 条）`}
        </span>
        <div className="graph-legend">
          <span><i style={{ background: 'var(--accent)' }} />服务商</span>
          <span><i style={{ background: 'var(--ok)' }} />凭证</span>
          <span><i style={{ background: 'var(--warn)' }} />分类</span>
          <span><i style={{ background: 'var(--text-muted)' }} />标签</span>
          {focus && (
            <button className="btn ghost sm" onClick={() => setFocus(null)}>
              取消聚焦
            </button>
          )}
        </div>
      </div>

      <ForceGraph2D
        ref={graphRef}
        width={width}
        height={height}
        graphData={{ nodes, links }}
        nodeId="id"
        // 关闭持续模拟：数据静止后停止 rAF，空闲时不占 CPU。
        // 这是桌面应用与网页 demo 的关键区别 —— 不能一直跑物理引擎。
        cooldownTicks={120}
        linkColor={() => 'rgba(140,150,170,0.35)'}
        linkWidth={1}
        linkDirectionalArrowLength={0}
        // 引擎冷却结束时补一次装画面（兜底的定时器在预热 effect 里）
        onEngineStop={() => {
          if (fittedRef.current) return;
          fittedRef.current = true;
          graphRef.current?.zoomToFit?.(0, 40);
        }}
        nodeCanvasObject={(node: any, ctx) => {
          const n = node as GNode;
          const alpha = dim(n.id);
          const r = Math.max(2.5, (n.val as number) * 1.15);

          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(n.x ?? 0, n.y ?? 0, r, 0, Math.PI * 2);
          // Canvas 不认 var(--x)，必须先解析成真实颜色
          ctx.fillStyle = resolveColor(n.color);
          ctx.fill();
          ctx.globalAlpha = 1;
        }}
        // 标签统一放到节点画完之后画（见 drawLabels）：这样才有机会按优先级
        // 决定谁先占位置，而不是「谁先被遍历到谁就压在上面」
        onRenderFramePost={(ctx: any, globalScale: number) => drawLabels(ctx, globalScale)}
        nodePointerAreaPaint={(node: any, color, ctx) => {
          const n = node as GNode;
          const r = Math.max(3.5, (n.val as number) * 1.15);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(n.x ?? 0, n.y ?? 0, r + 3, 0, Math.PI * 2);
          ctx.fill();
        }}
        onNodeHover={(node: any) => setHover((node as GNode) ?? null)}
        onNodeClick={(node: any) => {
          const n = node as GNode;
          if (n.kind === 'secret' && onPick) onPick(n.id.slice(2));
          else setFocus((f) => (f === n.id ? null : n.id));
        }}
      />

      {/* 图谱的文本等价物：Canvas 内容屏幕阅读器读不到 */}
      <p className="sr-only" aria-live="polite">
        凭证关系图谱，共 {nodes.length} 个节点、{links.length} 条关系。
        {hover ? `当前指向：${hover.name}（${KIND_LABEL[hover.kind]}）` : ''}
        {focus ? `已聚焦 ${focus}，点击同一节点或按取消聚焦可退出。` : ''}
      </p>
      {hover && (
        <div className="graph-tip" role="status">
          {hover.name}
          <span className="graph-tip-kind">{KIND_LABEL[hover.kind]}</span>
        </div>
      )}
    </div>
  );
}
