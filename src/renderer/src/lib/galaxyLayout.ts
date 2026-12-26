/**
 * 星图的三维力布局：把 buildGalaxy 建出来的抽象图，算成一组真实坐标。
 *
 * 为什么从组件里挪出来：这段代码原来藏在 CredentialGalaxy 的 useMemo 里，
 * 肉眼只能看到「画出来小不小」。而布局本身有个静默失败的坑——图里只要出现
 * 互不相连的成分（比如三个服务商各自有一套独有的标签），成分之间只有电荷斥力、
 * 没有任何引力把它们拴在一起，于是它们会一路飘到几千世界单位外；
 * 画面依然「有东西」，只是整个星图缩成屏幕中间的一小团。
 * 抽成纯函数后，这些量可以由 scripts/test-galaxy.cjs 直接断言。
 *
 * 这里依赖 d3-force-3d，但依然不碰 DOM：同一份数据必然得到同一份坐标。
 */
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  forceZ,
} from 'd3-force-3d';
import type { GalaxyLink, GalaxyModel, GalaxyNode } from './galaxy';

/** 相连两节点的自然距离（世界单位） */
const LINK_DISTANCE = 48;
/** 节点间斥力。绝对值越大图铺得越开 */
const CHARGE = -95;
/**
 * 向心引力强度，这个值是本次修复的核心。
 * 电荷斥力是全图共享的（不相连的成分之间也在互相排斥），
 * 只有它没有对应的吸引力；补一个朝向原点的弱引力，成分才会停在有限距离内。
 * 取值依据见 scripts/test-galaxy.cjs 的「没有成分飘走」一节：
 * 0.02 时世界半径还有 658，0.04 起稳定在两百多。
 */
const GRAVITY = 0.055;
/** 预热轮数：同步跑完再交出去，避免用户看到节点从中心炸开的那一帧 */
const TICKS = 300;

export interface GalaxyLayout {
  nodes: GalaxyNode[];
  /** 关系两端仍是 id，方便调用方直接按 id 查投影结果 */
  links: GalaxyLink[];
  /** 布局半径（离原点最远的节点），调用方用它算自适应缩放 */
  worldRadius: number;
}

/**
 * 确定性地铺开初始位置，而不是让所有节点都从原点出发。
 *
 * d3 的电荷力在两点完全重合时会掺一点随机抖动来打破对称，
 * 也就是说「全部从原点出发」会让每次布局的结果都不一样（截图和测试都无法复现）。
 * 先在球面上按黄金角排一圈，既去掉了重合，也不再需要那个随机数。
 * 黄金角能让点在球面上分布得最均匀，且排布只取决于序号。
 */
function seedPositions(nodes: GalaxyNode[]): void {
  const golden = Math.PI * (3 - Math.sqrt(5));
  nodes.forEach((n, i) => {
    const y = 1 - (i / Math.max(1, nodes.length - 1)) * 2;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const r = 20 * Math.sqrt(i + 1);
    n.x = Math.cos(theta) * ring * r;
    n.y = y * r;
    n.z = Math.sin(theta) * ring * r;
  });
}

/**
 * 算一次布局。数据不变就只算一次，并且**不留后台计时器**：
 * 桌面应用不能像网页 demo 那样常驻跑物理引擎。
 */
export function layoutGalaxy(model: GalaxyModel): GalaxyLayout {
  const nodes = model.nodes.map((n) => ({ ...n }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const links = model.links.filter((l) => byId.has(l.source) && byId.has(l.target));
  const simLinks = links.map((l) => ({ source: l.source, target: l.target }));

  seedPositions(nodes);

  const sim = forceSimulation(nodes, 3)
    .force('charge', forceManyBody().strength(CHARGE).distanceMax(460))
    .force('link', forceLink<GalaxyNode, { source: string; target: string }>(simLinks).id((d) => d.id).distance(LINK_DISTANCE).strength(0.5))
    .force('collide', forceCollide<GalaxyNode>().radius((d) => d.weight + 6))
    .force('center', forceCenter(0, 0, 0))
    // 三个方向各一个弱引力。d3 里所有力都按 alpha 衰减，
    // 所以它和斥力是同步消长的，不会出现「后期突然被拽回来」
    .force('gx', forceX(0).strength(GRAVITY))
    .force('gy', forceY(0).strength(GRAVITY))
    .force('gz', forceZ(0).strength(GRAVITY));

  // 同步预热后彻底停表
  sim.tick(TICKS);
  sim.stop();

  let worldRadius = 1;
  for (const n of nodes) worldRadius = Math.max(worldRadius, Math.hypot(n.x, n.y, n.z));
  return { nodes, links, worldRadius };
}
