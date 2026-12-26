/**
 * Canvas 绘制取色工具。
 *
 * Canvas 的 fillStyle / strokeStyle 不认 `var(--x)`，必须先解析成真实颜色值。
 * 解析结果要缓存（每帧解析上百次 getComputedStyle 会拖垮绘制），
 * 但缓存又必须在主题切换后失效 —— 否则图谱会一直用旧主题的颜色，
 * 在深色下画出浅色的节点。
 */
const cache = new Map<string, string>();

const FALLBACK = '#8b95a5';

/**
 * 从 `var(--accent)` 里取出变量名（含 `--`）。
 *
 * 必须连前缀一起带了：getPropertyValue() 要的是自定义属性的全名，
 * 传 `accent` 而不是 `--accent` 不会报错，只会返回空串，
 * 于是每个颜色都静默落到 FALLBACK —— 图谱里四种节点全是同一种灰，
 * 而画面「有东西」，很难看出是坏了。scripts/screenshot.cjs 会断言画布上
 * 真的出现了多种颜色，防止它再悄悄退回去。
 */
function cssVarName(value: string): string | null {
  const m = value.match(/var\(\s*(--[\w-]+)\s*\)/);
  return m ? m[1] : null;
}

/**
 * 把颜色规范化为 Canvas 一定认的形式。
 *
 * 为什么要用哨兵色探测，而不是直接字符串判断：主题 Token 已经改成 oklch()
 * （Chromium 152 的 fillStyle 认，但这不是所有环境都成立的假设），
 * 而 fillStyle 遇到不认识的值时**不报错**，会静默保留上一次的赋值 ——
 * 表现是整个图谱画成黑块。所以先写哨兵再写目标色，读回来还是哨兵
 * 就说明这次赋值没被接受，原样交还给浏览器（至少不会画成黑的）。
 */
const SENTINEL = '#010203';
let probe: CanvasRenderingContext2D | null | undefined;

function canonical(color: string): string {
  if (probe === undefined) {
    probe = document.createElement('canvas').getContext('2d');
  }
  if (!probe) return color;
  probe.fillStyle = SENTINEL;
  probe.fillStyle = color;
  const got = String(probe.fillStyle).toLowerCase();
  return got === SENTINEL ? color : got;
}

/** 把 `var(--accent)` 这类值解析成真实颜色；非变量值原样返回 */
export function resolveColor(value: string): string {
  const hit = cache.get(value);
  if (hit) return hit;
  const name = cssVarName(value);
  const raw = name
    ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() || FALLBACK
    : value;
  const real = canonical(raw);
  cache.set(value, real);
  return real;
}

export function clearColorCache(): void {
  cache.clear();
}

/**
 * 监听主题切换并在变化时清空缓存。
 * 返回取消监听的函数（组件卸载时调用）。
 */
export function watchThemeForColors(): () => void {
  const mo = new MutationObserver(() => clearColorCache());
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-oled'],
  });
  return () => mo.disconnect();
}
