/**
 * 星图的数据建模与三维投影（纯函数，无 DOM、无依赖）。
 *
 * 单独成文件的理由和 notify.ts 一样：这部分是「算出来的」，肉眼只能看到结果，
 * 一旦投影写错（比如深度符号反了），画面依然「有东西」，很容易蒙混过关。
 * 抽成纯函数后可以由 scripts/test-galaxy.cjs 直接断言。
 *
 * 坐标约定：
 *   x 向右、y 向下（与屏幕一致，少一次翻转变换）、z 指向观察者
 *   depth 越大 = 越靠近相机 → 画得越大、越实、画在越上层
 */

/** 星图只需要资源的这几个字段，单独声明以便脱离 @shared 别名独立测试 */
export interface GalaxySource {
  id: string;
  title: string;
  kind: string;
  category?: string;
  tags: string[];
  credential?: { provider?: string } | null;
}

export interface GalaxyNode {
  id: string;
  name: string;
  kind: 'provider' | 'secret' | 'category' | 'tag';
  /** CSS 变量名，绘制时再解析成真实颜色 */
  color: string;
  /** 半径权重：服务商等枢纽节点更大 */
  weight: number;
  x: number;
  y: number;
  z: number;
}

export interface GalaxyLink {
  source: string;
  target: string;
}

export interface GalaxyModel {
  nodes: GalaxyNode[];
  links: GalaxyLink[];
  /** 是否因为超出上限而被截断 */
  truncated: boolean;
  /** 被截断掉的数量 */
  dropped: number;
}

const KIND_COLOR: Record<GalaxyNode['kind'], string> = {
  provider: 'var(--accent)',
  secret: 'var(--ok)',
  category: 'var(--warn)',
  tag: 'var(--text-muted)',
};

export const KIND_LABEL: Record<GalaxyNode['kind'], string> = {
  provider: '服务商',
  secret: '凭证',
  category: '分类',
  tag: '标签',
};

/**
 * 各类节点的基准半径，构成三级视觉层次：枢纽 > 标签 > 凭证。
 * 标签也参与多条关系（是枢纽），但数量上通常接近凭证数，
 * 给到和服务商一样大就会满屏大圆点、主次不分，所以单列一档。
 */
const RADIUS_BY_KIND: Record<GalaxyNode['kind'], number> = {
  provider: 5,
  category: 4.2,
  tag: 3.6,
  secret: 3.2,
};

/** 枢纽节点重复出现时最多长到基准值的几倍 */
const MAX_GROWTH = 2;

/**
 * 由资源列表构建星图模型。
 * 关系语义与二维关系图保持一致（服务商 ← 持有 → 凭证，分类/标签 ← 归类 → 凭证），
 * 这样两个视图讲的是同一件事，切换视图不会让用户重新理解一遍图例。
 */
export function buildGalaxy(resources: GalaxySource[], maxNodes: number): GalaxyModel {
  const nodes: GalaxyNode[] = [];
  const links: GalaxyLink[] = [];
  const index = new Map<string, GalaxyNode>();

  const ensure = (id: string, name: string, kind: GalaxyNode['kind']): string => {
    const hit = index.get(id);
    if (hit) {
      // 枢纽节点的度数越高画得越大：一眼能看出「哪个平台用得最多」
      hit.weight = Math.min(RADIUS_BY_KIND[hit.kind] * MAX_GROWTH, hit.weight + 0.7);
      return id;
    }
    const node: GalaxyNode = {
      id,
      name,
      kind,
      color: KIND_COLOR[kind],
      weight: RADIUS_BY_KIND[kind],
      x: 0,
      y: 0,
      z: 0,
    };
    index.set(id, node);
    nodes.push(node);
    return id;
  };

  // 只取凭证类记录：链接/文件/笔记之间没有「持有」关系
  const secrets = resources.filter((r) => r.kind === 'secret');
  const capped = secrets.slice(0, maxNodes);

  for (const r of capped) {
    const provider = r.credential?.provider || '未标注服务商';
    const pid = ensure(`p:${provider}`, provider, 'provider');
    ensure(`s:${r.id}`, r.title, 'secret');
    links.push({ source: pid, target: `s:${r.id}` });

    if (r.category) {
      const cid = ensure(`c:${r.category}`, r.category, 'category');
      links.push({ source: cid, target: `s:${r.id}` });
    }
    // 标签最多取 3 个：再多会让图变成一团毛线，信息量反而下降
    for (const t of r.tags.slice(0, 3)) {
      const tid = ensure(`t:${t}`, t, 'tag');
      links.push({ source: tid, target: `s:${r.id}` });
    }
  }

  return {
    nodes,
    links,
    truncated: secrets.length > capped.length,
    dropped: Math.max(0, secrets.length - capped.length),
  };
}

export interface GalaxyView {
  width: number;
  height: number;
  /** 偏航角（绕 Y 轴，弧度） */
  yaw: number;
  /** 俯仰角（绕 X 轴，弧度），调用方负责夹紧避免翻转 */
  pitch: number;
  zoom: number;
  /** 焦距。越大透视越弱；无穷大等于正交投影 */
  focal: number;
  /** 相机到原点的距离（世界单位），保证所有点都在相机前方 */
  camera: number;
}

export interface Projected {
  x: number;
  y: number;
  /** 透视缩放系数（近大远小） */
  scale: number;
  /** 旋转后的深度，越大越靠近相机 */
  depth: number;
}

/** 把世界坐标投影到屏幕坐标：先绕 Y 轴偏航，再绕 X 轴俯仰 */
export function projectPoint(px: number, py: number, pz: number, view: GalaxyView): Projected {
  const cosYaw = Math.cos(view.yaw);
  const sinYaw = Math.sin(view.yaw);
  const cosPitch = Math.cos(view.pitch);
  const sinPitch = Math.sin(view.pitch);

  const x1 = px * cosYaw + pz * sinYaw;
  const z1 = -px * sinYaw + pz * cosYaw;
  const y2 = py * cosPitch - z1 * sinPitch;
  const z2 = py * sinPitch + z1 * cosPitch;

  // 相机在 +z 方向俯视原点，dist 即相机到该点的距离
  const dist = Math.max(1, view.camera - z2);
  const scale = (view.focal / dist) * view.zoom;

  return {
    x: view.width / 2 + x1 * scale,
    y: view.height / 2 + y2 * scale,
    scale,
    depth: z2,
  };
}

/**
 * 深度 → 透明度：近实远虚。
 * 保留一个下限而不是淡到 0：远景节点完全消失的话，
 * 图谱看起来会「少了一半节点」，用户会以为数据丢了。
 */
export function depthAlpha(depth: number, radius: number, min = 0.28): number {
  if (radius <= 0) return 1;
  const t = Math.min(1, Math.max(0, (depth + radius) / (2 * radius)));
  return min + (1 - min) * t;
}

/** 命中测试：找出屏幕坐标下最近且在命中半径内的节点 */
export function hitTest(
  points: { id: string; x: number; y: number; r: number }[],
  sx: number,
  sy: number,
  slack = 4,
): string | null {
  let best: string | null = null;
  let bestDist = Infinity;
  for (const p of points) {
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d <= p.r + slack && d < bestDist) {
      bestDist = d;
      best = p.id;
    }
  }
  return best;
}
