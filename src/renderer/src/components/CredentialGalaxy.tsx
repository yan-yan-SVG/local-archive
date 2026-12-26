/**
 * 凭证星图：真三维布局 + Canvas 2D 透视投影（**零 WebGL**）。
 *
 * 为什么不是 three.js / react-force-graph-3d：
 *   同一份数据在 2D 关系图里已经能读，星图的价值在「一眼看出结构与体量」的展示性。
 *   为此引入 WebGL 引擎不划算 —— 无 GPU 的机器上 getContext('webgl2') 单次就要 2.5 秒
 *   （见 CredentialGraph.tsx 顶部注释），而凭证管理器的开屏时间是底线。
 *   这里用 d3-force-3d 算三维坐标，再自己做透视投影画到 2D 画布上：
 *   布局是真三维的，渲染是纯 CPU 的，没有 GPU 进程可崩，也没有着色器编译等待。
 *
 * 关于性能的两条硬约定：
 *   1) 力布局**只算一次**（同步预热 300 轮后 stop），不进入任何后台计时器。
 *      桌面应用不能像网页 demo 那样常驻跑物理引擎。
 *   2) 只在「自动旋转」或用户拖拽时才有 requestAnimationFrame；
 *      关掉自动旋转后画布是静态的，用户拖一下才重绘一次。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Resource } from '@shared/types';
import { resolveColor, watchThemeForColors } from '../lib/canvasColor';
import {
  buildGalaxy,
  depthAlpha,
  hitTest,
  KIND_LABEL,
  projectPoint,
  type GalaxyView,
} from '../lib/galaxy';
import { layoutGalaxy } from '../lib/galaxyLayout';

interface Props {
  resources: Resource[];
  /** 点击凭证节点：打开详情；聚合节点仅聚焦 */
  onPick?: (id: string) => void;
  /** 画布高度（宽度由容器决定，自适应三栏布局的变化） */
  height?: number;
}

/** 节点上限：超过之后星图会糊成一团，信息量反而下降 */
const MAX_NODES = 220;
/** 焦距与相机距离共同决定透视强度：camera/focal ≈ 0.69 是「有立体感但不夸张」的档位 */
const FOCAL = 900;
const CAMERA = 620;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.8;
/** 俯仰角上限：超过 1.15 弧度会接近正上方俯视，方位感消失、节点重叠 */
const PITCH_LIMIT = 1.15;
/** 自动旋转速度（弧度/帧），约 22 秒一圈 */
const SPIN = 0.0048;
/**
 * 非枢纽节点（凭证、标签）从多少缩放起才显示标签。
 * 平铺时全放出来会互相压住 —— 放大意味着用户正在细看，这时文字才有价值。
 */
const LABEL_ZOOM = 1.15;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 减少动效时不自动旋转（WCAG 2.3.3：不主动播放非必要的持续动画） */
function prefersReducedMotion(): boolean {
  if (document.documentElement.dataset.motion === '0') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface ProjectedNode {
  id: string;
  x: number;
  y: number;
  r: number;
}

export function CredentialGalaxy({ resources, onPick, height = 420 }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 620, h: height });
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(() => !prefersReducedMotion());
  /** 操作提示只在用户还没动过画布时显示 —— 用过一次就不必再教 */
  const [touched, setTouched] = useState(false);

  const viewRef = useRef({ yaw: 0.6, pitch: -0.28, zoom: 1 });
  /** 自适应缩放：按布局实际半径把图缩放到画布内，用户缩放叠乘在它之上 */
  const baseZoomRef = useRef(1);
  const projectedRef = useRef<ProjectedNode[]>([]);
  const drawRef = useRef<() => void>(() => {});

  const model = useMemo(() => buildGalaxy(resources, MAX_NODES), [resources]);

  // 一次性布局：数据不变就只算一次（力布局的细节与「为什么需要向心引力」见 lib/galaxyLayout.ts）
  const { nodes, links, worldRadius } = useMemo(() => layoutGalaxy(model), [model]);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  /** 聚焦时只高亮该节点的邻居 */
  const neighbors = useMemo(() => {
    if (!focus) return null;
    const set = new Set<string>([focus]);
    for (const l of links) {
      if (l.source === focus) set.add(l.target);
      if (l.target === focus) set.add(l.source);
    }
    return set;
  }, [focus, links]);

  // 容器尺寸自适应：详情面板宽度会随侧栏折叠 / 窗口缩放变化
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setSize({ w: Math.max(240, Math.round(rect.width)), h: Math.max(200, Math.round(rect.height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 主题切换后 CSS 变量值变了，颜色缓存必须失效，否则会沿用旧主题的颜色
  useEffect(() => watchThemeForColors(), []);

  /** 绘制一帧。所有坐标都经 projectPoint，保证与命中测试用的是同一套数学 */
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const { w, h } = size;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const view: GalaxyView = {
      width: w,
      height: h,
      yaw: viewRef.current.yaw,
      pitch: viewRef.current.pitch,
      zoom: viewRef.current.zoom * baseZoomRef.current,
      focal: FOCAL,
      camera: CAMERA,
    };

    const projected = nodes.map((n) => ({ n, p: projectPoint(n.x, n.y, n.z, view) }));
    // 远 → 近排序：后画的自然盖住先画的，形成遮挡关系
    projected.sort((a, b) => a.p.depth - b.p.depth);

    const dim = (id: string) => (neighbors && !neighbors.has(id) ? 0.14 : 1);
    // 投影结果按 id 建索引：连线两端要按 id 反查，直接在数组里 find 会让
    // 每帧成本从 O(N+L) 退化到 O(N*L)，220 节点时就是每帧几万次比较。
    const screenById = new Map(projected.map((x) => [x.n.id, x.p]));

    // 1) 连线：按两端平均深度渐隐，避免远景的毛线团干扰前景
    ctx.lineWidth = 1;
    for (const l of links) {
      const pa = screenById.get(l.source);
      const pb = screenById.get(l.target);
      if (!pa || !pb) continue;
      const depth = (pa.depth + pb.depth) / 2;
      const alpha = depthAlpha(depth, worldRadius, 0.12) * 0.5 * dim(l.source);
      if (alpha < 0.02) continue;
      // 透明度交给 globalAlpha：颜色 Token 可能是 oklch()/color-mix()，
      // 往字符串里塞 0.x 的 alpha 只有十六进制那条路走得通
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = resolveColor('var(--text-muted)');
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    // 2) 节点：光晕 → 本体（先光晕才能让恒星「亮」起来而不糊住自己的颜色）
    const hitPoints: ProjectedNode[] = [];
    for (const { n, p } of projected) {
      const alpha = dim(n.id) * depthAlpha(p.depth, worldRadius);
      const r = Math.max(1.4, n.weight * p.scale);
      const color = resolveColor(n.color);
      hitPoints.push({ id: n.id, x: p.x, y: p.y, r });

      if (n.kind === 'provider') {
        ctx.globalAlpha = alpha * 0.14;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.8, 0, Math.PI * 2);
        ctx.fill();
        // 二层光晕：单圈在深色底上会显得像一块糊斑
        ctx.globalAlpha = alpha * 0.1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 5.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();

      if (n.id === hoverId || n.id === focus) {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = resolveColor('var(--text)');
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 2.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    projectedRef.current = hitPoints;

    // 3) 文字最后画，保证不被任何节点盖住。
    //    只画「够大」或「与当前交互相关」的标签，否则密集区会糊成一团。
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = resolveColor('var(--text)');
    //    标签会互相压住，所以先按「值不值得读」排优先级，再逐个占位。
    //    注意判据用的是整体缩放而不是 p.scale：p.scale 里含透视，
    //    不缩放的画布上它也能超过 1，那样标签会在一开始就全放出来。
    const zoomEff = view.zoom;
    const candidates = projected
      .map(({ n, p }) => {
        const r = Math.max(1.4, n.weight * p.scale);
        return {
          n,
          p,
          r,
          // 正在交互的节点必须能读到名字，优先级最高
          hot: n.id === hoverId || n.id === focus || (neighbors?.has(n.id) ?? false),
          hub: n.kind === 'provider' || n.kind === 'category',
        };
      })
      .filter((c) => c.hot || c.hub || zoomEff >= LABEL_ZOOM)
      .sort(
        (a, b) =>
          Number(b.hot) - Number(a.hot) ||
          Number(b.hub) - Number(a.hub) ||
          b.p.depth - a.p.depth,
      );

    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const c of candidates) {
      const fs = clamp(11 * c.p.scale, 9, 13);
      ctx.font = `${fs}px 'Microsoft YaHei UI', system-ui, sans-serif`;
      const half = ctx.measureText(c.n.name).width / 2;
      const top = c.p.y + c.r + 2.5;
      const box = { x0: c.p.x - half - 2, y0: top - 1.5, x1: c.p.x + half + 2, y1: top + fs + 3 };
      // 交互中的标签无论压不压都画；其余的让位给已经放下的
      if (!c.hot && placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) {
        continue;
      }
      placed.push(box);
      ctx.globalAlpha = dim(c.n.id) * depthAlpha(c.p.depth, worldRadius) * 0.95;
      ctx.fillText(c.n.name, c.p.x, top);
    }
    ctx.globalAlpha = 1;
  }, [nodes, links, nodeById, size, hoverId, focus, neighbors, worldRadius]);

  // 每次渲染后同步最新的绘制函数，并立即重绘一帧。
  // 用 ref 而不是把 draw 塞进 rAF 依赖，是为了让旋转循环不因任何一次
  // hover / focus 引发的重渲染而重启。
  useEffect(() => {
    drawRef.current = draw;
    drawRef.current();
  });

  // 自适应缩放：布局或画布尺寸变化时重算一次
  useEffect(() => {
    const fit = Math.min(size.w, size.h) * 0.42;
    baseZoomRef.current = clamp(fit / Math.max(1, worldRadius * (FOCAL / CAMERA)), 0.25, 3);
    drawRef.current();
  }, [worldRadius, size.w, size.h]);

  // 自动旋转循环：只在开启时存在
  useEffect(() => {
    if (!autoRotate) return;
    let raf = 0;
    const loop = () => {
      viewRef.current.yaw += SPIN;
      drawRef.current();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [autoRotate]);

  // 滚轮缩放必须挂非被动监听：React 的 onWheel 是 passive 的，preventDefault 会失效
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setTouched(true);
      viewRef.current.zoom = clamp(
        viewRef.current.zoom * Math.exp(-e.deltaY * 0.0012),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      drawRef.current();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const dragRef = useRef<{ x: number; y: number; moved: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { x: e.clientX, y: e.clientY, moved: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const drag = dragRef.current;
    if (drag) {
      setTouched(true);
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      viewRef.current.yaw += dx * 0.0075;
      viewRef.current.pitch = clamp(viewRef.current.pitch + dy * 0.006, -PITCH_LIMIT, PITCH_LIMIT);
      e.currentTarget.style.cursor = 'grabbing';
      drawRef.current();
      return;
    }
    const id = hitTest(projectedRef.current, e.clientX - rect.left, e.clientY - rect.top);
    // 光标直接写 DOM：hover 每帧都会触发，走 state 会让整个组件重渲染
    e.currentTarget.style.cursor = id ? 'pointer' : '';
    setHoverId((prev) => (prev === id ? prev : id));
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    // 位移小于 4px 才当点击，否则一次拖拽结束就会误触发节点
    if (!drag || drag.moved >= 4) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const id = hitTest(projectedRef.current, e.clientX - rect.left, e.clientY - rect.top);
    if (!id) return;
    const node = nodeById.get(id);
    if (!node) return;
    if (node.kind === 'secret' && onPick) onPick(node.id.slice(2));
    else setFocus((f) => (f === id ? null : id));
  };

  const resetView = () => {
    viewRef.current = { yaw: 0.6, pitch: -0.28, zoom: 1 };
    setFocus(null);
    drawRef.current();
  };

  // 双击空白处重置视角。落在节点上的双击不算 —— 那两次点击已经足够
  // 触发节点自己的行为（打开详情 / 聚焦），再重置视角会像「点完图就跳」
  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (hitTest(projectedRef.current, e.clientX - rect.left, e.clientY - rect.top)) return;
    resetView();
  };

  if (!nodes.length) return null;
  const hoverNode = hoverId ? nodeById.get(hoverId) : undefined;

  return (
    <div className="galaxy-wrap">
      <div className="graph-toolbar">
        <span className="graph-stats">
          {nodes.length} 个节点 · {links.length} 条关系
          {model.truncated && `（仅显示前 ${MAX_NODES} 条凭证）`}
        </span>
        <div className="graph-legend">
          <span>
            <i style={{ background: 'var(--accent)' }} />
            服务商
          </span>
          <span>
            <i style={{ background: 'var(--ok)' }} />
            凭证
          </span>
          <span>
            <i style={{ background: 'var(--warn)' }} />
            分类
          </span>
          <span>
            <i style={{ background: 'var(--text-muted)' }} />
            标签
          </span>
          <button
            className="btn ghost sm"
            aria-pressed={autoRotate}
            title={autoRotate ? '暂停自动旋转' : '开始自动旋转'}
            onClick={() => setAutoRotate((v) => !v)}
          >
            {autoRotate ? '暂停旋转' : '自动旋转'}
          </button>
          <button className="btn ghost sm" onClick={resetView}>
            重置视角
          </button>
          {focus && (
            <button className="btn ghost sm" onClick={() => setFocus(null)}>
              取消聚焦
            </button>
          )}
        </div>
      </div>

      <div className="galaxy-stage" ref={wrapRef} style={{ height }}>
        <canvas
          ref={canvasRef}
          className="galaxy-canvas"
          role="img"
          aria-label={`凭证星图，${nodes.length} 个节点、${links.length} 条关系；可拖拽旋转、滚轮缩放`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
      onPointerLeave={() => setHoverId(null)}
      onDoubleClick={onDoubleClick}
        />
        {hoverNode && (
          <div className="graph-tip" role="status">
            {hoverNode.name}
            <span className="graph-tip-kind">{KIND_LABEL[hoverNode.kind]}</span>
          </div>
        )}
        {!touched && (
          <span className="galaxy-hint">拖拽旋转 · 滚轮缩放 · 双击重置</span>
        )}
      </div>

      {/* Canvas 内容屏幕阅读器读不到，补一份文本等价物 */}
      <p className="sr-only" aria-live="polite">
        凭证星图，共 {nodes.length} 个节点、{links.length} 条关系。
        {hoverNode ? `当前指向：${hoverNode.name}（${KIND_LABEL[hoverNode.kind]}）。` : ''}
        {focus ? `已聚焦 ${nodeById.get(focus)?.name ?? focus}。` : ''}
      </p>
    </div>
  );
}
