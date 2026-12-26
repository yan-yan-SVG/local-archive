/**
 * View Transitions 的轻量封装。
 *
 * 用途：列表 ↔ 看板这类「整个主区换掉」的切换，
 * 原本是瞬间替换（啪一下），加过渡后旧内容淡出、新内容淡入并轻微缩放。
 *
 * 为什么用原生 API 而不是 framer-motion 之类的库：
 *  - 浏览器已内置，零依赖；
 *  - 不需要为它引入动画库（本项目刻意保持依赖精简）。
 *
 * 注意：Chromium 对同一时刻只能跑一个 view transition，且过渡期间
 * 会接管快照渲染 —— 所以绝不能在transition 里做数据加载，
 * 这里的用法是「先切状态，同一帧内交给浏览器接管」。
 */

type ViewName = 'list' | 'board';

/**
 * 方向类型。名字（list / board）只负责把新旧快照配成对，
 * 表达不了「去」还是「回」；types 才能在 CSS 里区分两者
 * （见 app.css 的 :active-view-transition-type()）。
 */
const DIRECTION: Record<ViewName, string> = { list: 'to-list', board: 'to-board' };

/**
 * 在一次 DOM 更新周围包一层 view-transition。
 *
 * @param name 本次切换要用的名字。列表与看板用同一个名字，
 *             浏览器会按新旧快照做交叉淡化，而不是两段独立动画。
 * @param apply 真正修改状态并触发渲染的回调。
 */
export function withViewTransition(name: ViewName, apply: () => void): void {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 尊重系统设置：用户要求减少动效时直接切换，不启动过渡。
  // 顺带避免在无 GPU 机器上白跑一次快照开销。
  if (reduce || !document.startViewTransition) {
    apply();
    return;
  }

  const root = document.documentElement;
  root.dataset.vt = name;
  // 对象形式（Chromium 125+）才能带 types。注意 data-vt 必须在调用之前设好：
  // 它决定 CSS 里给哪个容器挂 view-transition-name，而名字是「捕获那一刻」读的。
  const t = document.startViewTransition({
    update: apply,
    types: [DIRECTION[name]],
  });
  t.finished.finally(() => {
    delete root.dataset.vt;
  });
}
