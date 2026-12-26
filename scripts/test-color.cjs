/**
 * 配色的两道闸门：oklch 换算是否无损、对比度是否达标。
 *
 * 为什么值得做成测试：
 *  1) app.css 里的 oklch() 是由十六进制精确换算来的（行尾注释保留了原值）。
 *     换算写错一两位，画面不会报错、只是「看着有点不一样」——人眼基本发现不了，
 *     却会让这次迁移的「无损」承诺悄悄失效。这里逐条断言还原误差 < 1/255。
 *  2) 对比度此前用 WCAG 2 比值当尺子，对 11–13px 的中文偏乐观。
 *     APCA（WCAG 3 草案）按字号与极性算 Lc，这里把每个文字 Token 的实际
 *     数值钉住，改配色时能立刻看出谁掉到了线下。
 *
 * 用法：node scripts/test-color.cjs
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const srcPath = path.resolve(__dirname, '../src/renderer/src/lib/oklch.ts');
require('esbuild').buildSync({
  entryPoints: [srcPath],
  outfile: path.join(os.tmpdir(), 'rv-oklch.cjs'),
  format: 'cjs',
  platform: 'node',
  bundle: true,
  logLevel: 'warning',
});
const O = require(path.join(os.tmpdir(), 'rv-oklch.cjs'));

const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'src/renderer/src/styles/app.css'), 'utf8');

let pass = 0;
let fail = 0;
function ok(cond, name, extra = '') {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    console.log(`  ❌ ${name} ${extra}`);
  }
}

/** 取 :root 块 / :root[data-theme='dark'] 块 */
const rootBlock = css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
const darkBlock = css.match(/:root\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';

function cssVar(block, name) {
  const m = block.match(new RegExp(`--${name}:\\s*([^;]+);`));
  return m ? m[1].trim() : null;
}

/** 把 Token 值（可能是 oklch()、#hex 或 var(--x)）解析成 #rrggbb */
function resolve(block, value, depth = 0) {
  if (!value || depth > 3) return null;
  const v = value.trim();
  const ref = v.match(/^var\(\s*--([\w-]+)\s*\)$/);
  if (ref) return resolve(block, cssVar(block, ref[1]), depth + 1);
  const ok = v.match(/^oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)$/);
  if (ok) {
    const rgb = O.oklchToSrgb({ l: +ok[1], c: +ok[2], h: +ok[3] });
    return rgb ? O.rgbToHex(rgb) : null;
  }
  return /^#[0-9a-f]{3,6}$/i.test(v) ? v : null;
}

console.log('\n=== 1. oklch() 与行尾注释里的十六进制一致 ===');
{
  const found = [...css.matchAll(/--([\w-]+):\s*(oklch\([^)]*\))\s*;\s*\/\*\s*(#[0-9a-f]{3,6})/gi)];
  ok(found.length >= 10, `app.css 里的 oklch Token 都被标注了原十六进制`, `实际 ${found.length} 条`);

  let worst = 0;
  let bad = 0;
  for (const [, name, lit, hex] of found) {
    const m = lit.match(/oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)/);
    if (!m) {
      bad++;
      continue;
    }
    const rgb = O.oklchToSrgb({ l: +m[1], c: +m[2], h: +m[3] });
    const want = O.hexToRgb(hex);
    if (!rgb || !want) {
      bad++;
      console.log(`     ⚠️ ${name} 无法解析：${lit} vs ${hex}`);
      continue;
    }
    const err = Math.max(...[0, 1, 2].map((i) => Math.abs(rgb[i] - want[i])));
    worst = Math.max(worst, err);
  }
  ok(bad === 0, '每个 oklch Token 都能还原');
  ok(worst <= 1, `还原误差在 1/255 以内（最大 ${worst.toFixed(3)}）`);
  // 还原误差达标 = 迁移前后观感一致；这条是「无损」这个前提的兜底
  ok(worst < 0.5, '还原误差实际远小于半个色阶');
}

console.log('\n=== 2. 文字 Token 的 APCA 对比度 ===');
{
  const pairs = [
    // [文字 Token, 底色 Token, 下限, 说明]
    ['text', 'bg', 75, '正文 / 窗口底'],
    ['text', 'bg-panel', 75, '正文 / 面板'],
    ['text-soft', 'bg', 60, '次级文字 / 窗口底'],
    ['text-soft', 'bg-panel', 60, '次级文字 / 面板'],
    ['text-muted', 'bg', 55, '提示文字 / 窗口底'],
    ['text-muted', 'bg-panel', 55, '提示文字 / 面板'],
    ['danger-text', 'bg-panel', 60, '危险语义文字'],
    ['ok-text', 'bg-panel', 60, '成功语义文字'],
    ['warn-text', 'bg-panel', 60, '警告语义文字'],
    ['star-text', 'bg-panel', 60, '收藏语义文字'],
    ['accent-text', 'accent', 55, '强调色按钮上的字'],
  ];

  for (const [theme, block] of [
    ['浅色', rootBlock],
    ['深色', darkBlock],
  ]) {
    console.log(`  -- ${theme} --`);
    for (const [fg, bg, min, label] of pairs) {
      const f = resolve(block, cssVar(block, fg));
      const b = resolve(block, cssVar(block, bg));
      const lc = f && b ? Math.abs(O.apcaLc(f, b)) : -1;
      ok(lc >= min, `${label}：Lc ${lc.toFixed(1)} ≥ ${min}`, `（${fg} on ${bg}）`);
    }
  }
}

console.log('\n=== 3. 三级文字层次没有被拉平 ===');
{
  for (const [theme, block] of [
    ['浅色', rootBlock],
    ['深色', darkBlock],
  ]) {
    const lc = (fg, bg) => {
      const f = resolve(block, cssVar(block, fg));
      const b = resolve(block, cssVar(block, bg));
      return Math.abs(O.apcaLc(f, b));
    };
    const t = lc('text', 'bg-panel');
    const s = lc('text-soft', 'bg-panel');
    const m = lc('text-muted', 'bg-panel');
    ok(t > s && s > m, `${theme}：正文 > 次级 > 提示 的对比度依次递减`, `${t.toFixed(1)} / ${s.toFixed(1)} / ${m.toFixed(1)}`);
  }
}

console.log('\n=== 4. 系统强调色归一化 ===');
{
  // 亮黄：Windows 上很常见的强调色，直接用在按钮上几乎看不见
  const yellow = '#fff100';
  const beforeLc = Math.abs(O.apcaLc(yellow, '#ffffff'));
  const light = O.normalizeAccent(yellow, 'light');
  const afterLc = Math.abs(O.apcaLc(light, '#ffffff'));
  ok(beforeLc < 15, `亮黄原样用在白底上确实不可读（Lc ${beforeLc.toFixed(1)}）`);
  ok(afterLc >= 45, `归一化后达到「大字号可用」档（Lc ${afterLc.toFixed(1)}）`);

  // 只动 L：色相必须保留，否则「跟随系统」就变成「跟错系统」
  const h1 = O.srgbToOklch(O.hexToRgb(yellow)).h;
  const h2 = O.srgbToOklch(O.hexToRgb(light)).h;
  ok(Math.abs(h1 - h2) < 4, `色相保持不变（${h1.toFixed(1)}° → ${h2.toFixed(1)}°）`);

  // 深色主题要往上提亮，而不是往下压暗
  const dark = O.normalizeAccent('#101010', 'dark');
  const dl = O.srgbToOklch(O.hexToRgb(dark)).l;
  ok(dl >= O.ACCENT_L_BAND.dark[0] - 1e-6, `近黑强调色在深色主题被提亮到 L=${dl.toFixed(3)}`);

  // 本就可读的颜色必须原样返回（不能因为「归一化」把好颜色也改掉）
  ok(O.normalizeAccent('#2148ff', 'light') === '#2148ff', '已在区间内的强调色原样返回');
  ok(O.normalizeAccent('not-a-color', 'light') === '#2148ff', '非法输入回退到主题强调色');
  ok(O.normalizeAccent('not-a-color', 'dark') === '#8da5ff', '深色主题回退到深色强调色');

  // 前景色：深底用白字、浅底用深字
  ok(O.bestForeground('#123a7a') === '#ffffff', '深色底选白字');
  ok(O.bestForeground('#ffe08a') === '#0f1218', '浅色底选深字');
}

console.log(`\n${'='.repeat(46)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(46));
process.exit(fail === 0 ? 0 : 1);
