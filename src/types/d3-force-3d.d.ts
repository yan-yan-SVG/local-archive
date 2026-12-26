/**
 * d3-force-3d 的最小类型声明。
 *
 * 上游包（v3.0.6）没有附带 .d.ts，也没有社区维护的 @types。
 * 这里只声明本项目实际用到的部分，而不是照搬整套 d3-force 类型 ——
 * 声明面越小，越不容易和真实实现漂移。
 */
declare module 'd3-force-3d' {
  export interface Node3D {
    index?: number;
    x?: number;
    y?: number;
    z?: number;
    vx?: number;
    vy?: number;
    vz?: number;
  }

  export interface Link3D<N> {
    source: N | string | number;
    target: N | string | number;
    index?: number;
  }

  export interface Simulation<N> {
    /** 手动推进若干轮（本项目一次性预热后停表，不留后台计时器） */
    tick(iterations?: number): this;
    stop(): this;
    restart(): this;
    nodes(): N[];
    alpha(): number;
    alpha(value: number): this;
    force(name: string): unknown;
    force(name: string, force: unknown): this;
  }

  export function forceSimulation<N extends Node3D>(nodes?: N[], dimensions?: number): Simulation<N>;

  export interface ForceManyBody {
    strength(value: number | ((node: never, i: number, nodes: never[]) => number)): ForceManyBody;
    distanceMax(value: number): ForceManyBody;
  }

  export interface ForceLink<N> {
    id(fn: (node: N, i: number, nodes: N[]) => string | number): ForceLink<N>;
    distance(
      value: number | ((link: never, i: number, links: never[]) => number),
    ): ForceLink<N>;
    strength(
      value: number | ((link: never, i: number, links: never[]) => number),
    ): ForceLink<N>;
  }

  export interface ForceCollide<N> {
    radius(value: number | ((node: N, i: number, nodes: N[]) => number)): ForceCollide<N>;
    strength(value: number): ForceCollide<N>;
  }

  export function forceManyBody(): ForceManyBody;

  export function forceLink<N, L extends Link3D<N>>(links?: L[]): ForceLink<N>;

  export function forceCenter(x?: number, y?: number, z?: number): unknown;

  export function forceCollide<N>(radius?: number): ForceCollide<N>;

  /** 单轴定心力：把节点往某个坐标上拽，强度按 alpha 衰减 */
  export interface ForcePosition {
    strength(value: number | ((node: never, i: number, nodes: never[]) => number)): ForcePosition;
  }

  export function forceRadial(radius: number, x?: number, y?: number, z?: number): unknown;
  export function forceX(x?: number): ForcePosition;
  export function forceY(y?: number): ForcePosition;
  export function forceZ(z?: number): ForcePosition;
}
