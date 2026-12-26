/**
 * 颜色的感知计算：OKLab / OKLCH 与 APCA 对比度。
 *
 * 纯函数、无 DOM、无依赖 —— 由 scripts/test-color.cjs 直接断言（与 galaxy.ts、
 * notify.ts 同一个套路：算出来的东西肉眼验不了，就让它可被断言）。
 *
 * 为什么要有这个文件：
 *  1) **「跟随系统强调色」需要一个明度可控的落点**。systemPreferences 返回的强调色
 *     明度完全不可控：可能是 Windows 的亮黄 #fff100，也可能是一块深到发黑的紫。
 *     直接写进 --accent，按钮、边框、图标会有一半场合看不清。OKLCH 的 L 是感知亮度，
 *     把 L 夹进可读区间、色相原样保留，就得到「还是那个色，但一定读得清」的结果。
 *     只改 L 不改 H 的意义也在这里：夹色相会让「跟随系统」变成「跟错系统」。
 *  2) **文字对比度此前用 WCAG 2 的比值当尺子**（app.css 的注释里写着 3.1:1 / 4.5:1）。
 *     比值对中文小字号偏乐观：同等比值下细笔画方块字比拉丁字母吃力。
 *     APCA 按字号与极性算 Lc，是 WCAG 3 草案采用的计算方式，更贴近实际观感。
 *
 * 坐标与公式来源：Björn Ottosson 的 OKLab 常量、APCA-W3 0.1.9 的常量表。
 */

export interface Oklch {
  /** 感知亮度 0–1 */
  l: number;
  /** 彩度，0 起 */
  c: number;
  /** 色相角（度） */
  h: number;
}

export type Rgb = [number, number, number];

/** #rgb / #rrggbb → 0-255 三元组；非法输入返回 null */
export function hexToRgb(hex: string): Rgb | null {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((ch) => ch + ch).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

/** 0-255 三元组 → #rrggbb */
export function rgbToHex([r, g, b]: Rgb): string {
  const to = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** sRGB 分量（0-1）→ 线性光 */
function toLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** 线性光 → sRGB 分量（0-1） */
function toGamma(v: number): number {
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** sRGB（0-255）→ OKLCH */
export function srgbToOklch(rgb: Rgb): Oklch {
  const r = toLinear(rgb[0] / 255);
  const g = toLinear(rgb[1] / 255);
  const b = toLinear(rgb[2] / 255);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const okL = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const okA = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const okB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const c = Math.hypot(okA, okB);
  let h = (Math.atan2(okB, okA) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: okL, c, h };
}

/**
 * OKLCH → sRGB（0-255）。
 * 超出 sRGB 色域时返回 null —— 由调用方决定是压彩度还是四舍五入裁掉，
 * 而不是在这里悄悄夹紧（那样调用方无法区分「刚好在边界」与「溢出很多」）。
 */
export function oklchToSrgb({ l, c, h }: Oklch): Rgb | null {
  const rad = (h * Math.PI) / 180;
  const okA = c * Math.cos(rad);
  const okB = c * Math.sin(rad);

  const l_ = (l + 0.3963377774 * okA + 0.2158037573 * okB) ** 3;
  const m_ = (l - 0.1055613458 * okA - 0.0638541728 * okB) ** 3;
  const s_ = (l - 0.0894841775 * okA - 1.291485548 * okB) ** 3;

  const lin: Rgb = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  // 容差取 1e-4：边界上的颜色（比如纯黑的 -0.0000001）不该被判定为出界
  if (lin.some((v) => v < -1e-4 || v > 1 + 1e-4)) return null;
  return lin.map((v) => toGamma(Math.max(0, Math.min(1, v))) * 255) as Rgb;
}

/** 格式化成 CSS 的 oklch() 字面量，精度取到「来回转换误差 < 1/255」 */
export function formatOklch({ l, c, h }: Oklch): string {
  const round = (v: number, d: number) => Number(v.toFixed(d));
  return `oklch(${round(l, 4)} ${round(c, 4)} ${round(h, 2)})`;
}

/** 在给定 L、H 下，sRGB 色域内的最大彩度（二分；用于出界时保住色相） */
export function maxChroma(l: number, h: number): number {
  let lo = 0;
  let hi = 0.4;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (oklchToSrgb({ l, c: mid, h })) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** 主题对应的强调色可读区间（L 通道） */
export const ACCENT_L_BAND: Record<'light' | 'dark', [number, number]> = {
  // 浅色底：太亮会糊在白底上（对比度不足），太暗会失去「强调」的存在感
  light: [0.5, 0.72],
  // 深色底：反过来，太暗会糊在深色底上
  dark: [0.62, 0.84],
};

/**
 * 把外部来的强调色（系统色 / 用户粘贴的十六进制）归一化到可读区间。
 * 只动 L 与必要的彩度，色相原样保留；返回 #rrggbb（Canvas / 主进程都能直接用）。
 */
export function normalizeAccent(hex: string, theme: 'light' | 'dark' = 'light'): string {
  const rgb = hexToRgb(hex);
  // 解析失败时退回该主题自带的强调色（与 app.css 的 --accent 对齐）
  if (!rgb) return theme === 'dark' ? '#8da5ff' : '#2148ff';
  const base = srgbToOklch(rgb);
  const [lo, hi] = ACCENT_L_BAND[theme];
  const l = Math.min(hi, Math.max(lo, base.l));
  if (l === base.l && oklchToSrgb(base)) return rgbToHex(rgb);

  // 亮色夹暗/提亮之后常会跑出色域（尤其高彩度的黄与青）：压彩度而不是压 L，
  // 因为 L 是刚算出来的可读性保证，动它就白算了
  const c = Math.min(base.c, maxChroma(l, base.h));
  const out = oklchToSrgb({ l, c, h: base.h });
  return out ? rgbToHex(out) : rgbToHex(rgb);
}

/** APCA-W3 的亮度：注意指数固定 2.4，不做 sRGB 的分段处理（规范如此） */
function apcaY([r, g, b]: Rgb): number {
  const f = (v: number) => (v / 255) ** 2.4;
  return 0.2126729 * f(r) + 0.7151522 * f(g) + 0.072175 * f(b);
}

const BLK_THRS = 0.022;
const BLK_CLMP = 1.414;

function apcaSoftClamp(y: number): number {
  return y > BLK_THRS ? y : y + (BLK_THRS - y) ** BLK_CLMP;
}

/**
 * APCA 对比度（Lc）。正数=深字浅底，负数=浅字深底，绝对值 0–108。
 * 参考区间：Lc ≥ 60 大致相当于正文可读的底线，≥ 75 适合小字号中文，
 * 45 以下只够大字/非文本。
 */
export function apcaLc(text: string, bg: string): number {
  const t = hexToRgb(text);
  const b = hexToRgb(bg);
  if (!t || !b) return 0;

  const ytxt = apcaSoftClamp(apcaY(t));
  const ybg = apcaSoftClamp(apcaY(b));
  if (Math.abs(ybg - ytxt) < 0.0005) return 0;

  if (ybg > ytxt) {
    // 深色文字 / 浅色底
    const sapc = (ybg ** 0.56 - ytxt ** 0.57) * 1.14;
    return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  }
  // 浅色文字 / 深色底
  const sapc = (ybg ** 0.65 - ytxt ** 0.62) * 1.14;
  return sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
}

/**
 * 在给定底色上选一个读得清的前景色。
 * 用 APCA 而不是 WCAG 比值：浅色强调色（比如亮黄）上前景该用深色还是白色，
 * 两种算法偶尔会给出相反答案，而以中文小字号的实际观感为准时 APCA 更可靠。
 */
export function bestForeground(bg: string, light = '#ffffff', dark = '#0f1218'): string {
  return Math.abs(apcaLc(light, bg)) >= Math.abs(apcaLc(dark, bg)) ? light : dark;
}
