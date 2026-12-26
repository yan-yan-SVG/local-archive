/**
 * 主题色一致性测试（回归防护）。
 *
 * 背景：窗口是圆角的，主进程BrowserWindow.backgroundColor 必须与CSS 里的
 * --bg 精确一致。对不上时Windows 上圆角四角会露出一条色差，
 * 且 show:false →首帧这段时间会看到底色闪一下。
 * 这个值曾长期不一致（主进程 #16181d/#f5f6f8 vs CSS #14161b/#f4f6f9），
 * 因此做成测试，防止改 CSS 时忘了同步主进程。
 *
 * 另外校验语义色的「可读文本变体」确实存在于双主题下 —— 少了定义，
 * 文字就会回落到基色，在浅色背景上不达AA。
 *
 * 用法：node scripts/test-theme-consistency.cjs
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'src/renderer/src/styles/app.css'), 'utf8');
const main = fs.readFileSync(path.join(root, 'src/main/index.ts'), 'utf8');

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

/** 取: 块内第一条 `--name: value;` */
function cssVar(block, name) {
  const m = block.match(new RegExp(`--${name}:\\s*([^;]+);`));
  return m ? m[1].trim() : null;
}

const rootBlock = css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
const darkBlock = css.match(/:root\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';

console.log('\n=== 1. 窗口底色与 CSS --bg 一致 ===');
const lightBg = cssVar(rootBlock, 'bg');
const darkBg = cssVar(darkBlock, 'bg');
ok(Boolean(lightBg) && /^#[0-9a-f]{6}$/i.test(lightBg), `浅色 --bg 是合法十六进制：${lightBg}`);
ok(Boolean(darkBg) && /^#[0-9a-f]{6}$/i.test(darkBg), `深色 --bg 是合法十六进制：${darkBg}`);

// 主进程现在统一走 windowBackground()，这里确认它返回的就是 CSS 的两个值
const usesHelper = (main.match(/backgroundColor:\s*windowBackground\(/g) ?? []).length;
// 快速添加窗口铺满的是面板色，用面板色是合理的，单独放行
const quickWindowOk = /backgroundColor:\s*['"]#(?:191c20|faf8f3)['"]/.test(main);
ok(
  usesHelper >= 2 || quickWindowOk,
  '主进程窗口底色统一走 windowBackground()',
  `windowBackground 调用 ${usesHelper} 次`,
);
ok(
  main.includes(`'#${lightBg}'`) || main.includes(lightBg),
  `windowBackground 浅色值与 CSS 一致（${lightBg}）`,
);
ok(
  main.includes(`'#${darkBg}'`) || main.includes(darkBg),
  `windowBackground 深色值与 CSS 一致（${darkBg}）`,
);
// 旧的不一致值不能再出现
ok(!/#16181d/.test(main), '旧的不一致底色 #16181d 已清除');
ok(!/#f5f6f8/.test(main), '旧的不一致底色 #f5f6f8 已清除');

console.log('\n=== 2. 语义色可读文本变体已定义 ===');
for (const name of ['danger-text', 'ok-text', 'warn-text', 'star-text']) {
  ok(Boolean(cssVar(rootBlock, name)), `浅色主题定义了 --${name}：${cssVar(rootBlock, name)}`);
  ok(
    Boolean(cssVar(darkBlock, name)),
    `深色主题定义了 --${name}：${cssVar(darkBlock, name)}`,
  );
}

console.log('\n=== 3. 语义色文字用法已切到可读变体 ===');
// 基色仍允许出现在边框/背景/图标上，但不能作为 color
const badColor = (css.match(/color:\s*var\(--(?:danger|ok|warn|star)\);/g) ?? []);
ok(
  badColor.length === 0,
  '不存在直接用语义基色作为文字色的写法',
  `残留 ${badColor.length} 处`,
);

console.log('\n=== 4. 滚动容器隔离 ===');
ok(
  (css.match(/overscroll-behavior:\s*contain/g) ?? []).length >= 3,
  '列表/详情/侧栏滚动容器均设置了 overscroll-behavior: contain',
  `实际 ${(css.match(/overscroll-behavior:\s*contain/g) ?? []).length} 处`,
);

console.log('\n=== 5. 动效降级为分级而非一锅端 ===');
const rmBlock = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
ok(rmBlock.length > 0, '存在 prefers-reduced-motion 降级块');
ok(
  /\.sk\s*\{[^}]*animation:\s*none/.test(rmBlock),
  '骨架屏流光在降级下停止循环（避免无限运动）',
);
ok(
  /@keyframes/.test(rmBlock),
  '降级块内重定义了位移动画为纯淡入（分级降级而非全砍）',
);

console.log('\n=== 6. 模态退场动画 ===');
// 出入场已从成对的 -in/-out keyframes 换成 @starting-style + transition。
// 换的理由不只是「少几个关键帧」：keyframes 版退场从 opacity:1 起手，
// 入场中途被打断时会先跳到全不透明再往回收。这里钉住新机制不被改回去。
ok(css.includes('@starting-style'), '入场用 @starting-style 声明首帧状态');
ok(
  !/@keyframes\s+(mask|modal)-(in|out)\b/.test(css),
  '不再维护成对的 mask-in/modal-in/mask-out/modal-out 关键帧',
);
ok(/\.mask\[data-closing\]\s*\{[^}]*opacity:\s*0/.test(css), '退场由 data-closing 属性驱动');
ok(
  /\.mask\[data-closing\][\s\S]{0,200}?--motion-2/.test(css),
  '退场（--motion-2）比入场快，符合「用户已在等」的节奏',
);

const modalSrc = fs.readFileSync(path.join(root, 'src/renderer/src/components/Modal.tsx'), 'utf8');
ok(
  /data-closing/.test(modalSrc),
  'Modal 组件在关闭态标记 data-closing（否则动画不会触发）',
);
ok(
  /closeRef/.test(modalSrc),
  'Modal 暴露 closeRef，让页脚按钮也能走退场流程',
);
ok(
  !/onClick=\{onClose\}/.test(modalSrc),
  '页脚/关闭按钮不再直接调 onClose（会跳过退场）',
);
// 组件里的 EXIT_MS 必须与 CSS 的 --motion-2 对齐，否则要么被提前卸载（动画看不到），
// 要么残留一帧空窗
ok(
  new RegExp(`EXIT_MS\\s*=\\s*${parseInt(cssVar(rootBlock, 'motion-2'), 10)}`).test(modalSrc),
  `Modal 的 EXIT_MS 与 CSS --motion-2（${cssVar(rootBlock, 'motion-2')}）一致`,
);

// Toast 同理：以前是从数组里删掉就直接不渲染，提示语「啪」地消失
const toastSrc = fs.readFileSync(path.join(root, 'src/renderer/src/components/Toast.tsx'), 'utf8');
ok(/data-leaving/.test(toastSrc), 'Toast 关闭时先标记 data-leaving 再移除');
ok(/\.toast\[data-leaving\]/.test(css), 'CSS 定义了 Toast 的退场状态');
ok(
  new RegExp(`EXIT_MS\\s*=\\s*${parseInt(cssVar(rootBlock, 'motion-2'), 10)}`).test(toastSrc),
  'Toast 的 EXIT_MS 与 CSS --motion-2 一致',
);

console.log('\n=== 7. 可视化组件的必要约定 ===');

const read = (rel) => {
  const p = path.join(root, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
};
const dial = read('src/renderer/src/components/StrengthDial.tsx');
const meter = read('src/renderer/src/components/StrengthMeter.tsx');
const graph = read('src/renderer/src/components/CredentialGraph.tsx');
const lanes = read('src/renderer/src/components/ExpiryLanes.tsx');

// Canvas 内容屏幕阅读器读不到，必须有等价文本（WCAG 1.1.1）
ok(dial.includes('role="img"'), 'StrengthDial 标注 role=img');
ok(dial.includes('aria-label'), 'StrengthDial 提供 aria-label');
ok(
  meter.includes('sr-only') && meter.includes('aria-live'),
  'StrengthMeter 提供可被朗读的等价文本',
);
ok(css.includes('.sr-only'), '全局存在 .sr-only 工具类');
ok(
  /\.sr-only\s*\{[^}]*clip-path/.test(css),
  'sr-only 用 clip-path 隐藏（display:none 会从无障碍树移除内容）',
);
// 性能约定：仪表不能进 rAF 循环。
// 断言只看代码行 —— 注释里提到 requestAnimationFrame 是为了说明「刻意不用」，
// 直接全文匹配会被注释误判为违规。
const dialCode = dial
  .split('\n')
  .filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('//') && !l.trim().startsWith('/*'))
  .join('\n');
ok(
  !/requestAnimationFrame/.test(dialCode),
  'StrengthDial 代码中不使用 rAF（静态终值，只在值变化时重绘）',
);
ok(dial.includes('useEffect'), 'StrengthDial 用 useEffect 按值变化重绘');
// 图谱必须停止模拟，否则空闲时持续占 CPU
ok(
  /cooldownTicks/.test(graph),
  'CredentialGraph 设置 cooldownTicks（静止后停止物理引擎）',
);
ok(graph.includes('resolveColor'), 'CredentialGraph 解析 CSS 变量为真实颜色（Canvas 不认 var()）');
ok(graph.includes('sr-only'), 'CredentialGraph 提供无障碍等价文本');
ok(lanes.includes('tabIndex={0}'), 'ExpiryLanes 条目可 Tab 聚焦');
ok(lanes.includes('onKeyDown'), 'ExpiryLanes 支持键盘触发');
ok(
  lanes.includes('aria-label'),
  'ExpiryLanes 每条都有 aria-label（服务商 + 天数）',
);

console.log('\n=== 8. 新增 CSS 能力已按版本可用性启用 ===');
ok(css.includes('@property --urgency'), '@property 注册 --urgency（可插值的数值类型）');
ok(/@property[\s\S]*?syntax:\s*'<number>'/.test(css), '--urgency 声明为 <number> 而非字符串');
ok(css.includes('view-transition-old'), '定义 View Transitions 动画');
ok(
  /prefers-reduced-motion[\s\S]*?::view-transition/.test(css),
  'View Transitions 在 reduced-motion 下关闭',
);
ok(css.includes('container-type'), '看板建立容器查询上下文');
ok(css.includes('text-wrap'), '使用 text-wrap 处理中文折行');
ok(css.includes(':has(:focus-visible)'), '列表整行焦点高亮已启用');

console.log('\n=== 9. 桌面标题栏与品牌图标回归 ===');
const appSrc = read('src/renderer/src/App.tsx');
const bootSrc = read('src/renderer/src/components/BootSkeleton.tsx');
const quickSrc = read('src/renderer/src/QuickApp.tsx');
const settingsSrc = read('src/renderer/src/SettingsApp.tsx');
const brandMarkSrc = read('src/renderer/src/components/BrandMark.tsx');
ok(
  /\.titlebar\s*\{[^}]*app-region:\s*drag/.test(css),
  '标题栏空白区仍可拖动窗口',
);
ok(
  /\.titlebar button[\s\S]*?app-region:\s*no-drag/.test(css),
  '标题栏按钮显式退出拖拽区（真实鼠标可点击）',
);
ok(
  /\.quick \.q-head button[\s\S]*?app-region:\s*no-drag/.test(css),
  '快速添加窗口按钮同样退出拖拽区',
);
ok(
  fs.existsSync(path.join(root, 'src/renderer/src/assets/icon.png')) &&
    brandMarkSrc.includes('assets/icon.png') &&
    [appSrc, bootSrc, quickSrc, settingsSrc].every(
      (src) => src.includes('BrandMark') && src.includes('<BrandMark'),
    ),
  '主界面、骨架屏、快速添加与设置页统一使用同款品牌图标',
);
const windowIconCalls = (main.match(/icon:\s*windowIcon\(\)/g) ?? []).length;
ok(windowIconCalls >= 3, `主窗口/快速窗口/设置窗口均设置统一图标（${windowIconCalls} 处）`);

console.log('\n=== 10. 详情页补录凭证回归 ===');
const detailSrc = read('src/renderer/src/components/DetailPanel.tsx');
ok(detailSrc.includes('onEditSecret: (r: Resource) => void'), '详情页暴露编辑凭证回调');
ok(
  /\{!resource\.secret\?\.cipherValue && \(/.test(detailSrc) &&
    !/\{!resource\.secret\?\.cipherValue && !resource\.secret\?\.cipherPassword/.test(detailSrc),
  '缺少 API Key 时始终显示补录入口（不再被登录密码挡住）',
);
ok(
  /补录 API Key/.test(detailSrc) && /onEditSecret\(resource\)/.test(detailSrc),
  '补录按钮实际打开凭证编辑器，而不是只修改 kind',
);
ok(
  /onEditSecret=\{\(r\) => setDialog\(\{ kind: 'secret', resource: r \}\)\}/.test(appSrc),
  '主界面把详情页编辑入口接到 SecretEditor',
);

console.log('\n=== 11. 多 DPI 托盘图标资源 ===');
const builder = read('electron-builder.yml');
const traySizes = [16, 20, 24, 32, 40, 48, 64];
function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}
for (const size of traySizes) {
  const file = path.join(root, 'build', `tray-${size}.png`);
  const dim = fs.existsSync(file) ? pngSize(file) : null;
  ok(dim?.width === size && dim?.height === size, `托盘资源 tray-${size}.png 为真实 ${size}x${size}`);
}
ok(main.includes('image.addRepresentation'), '主进程把托盘图合并为多倍率 NativeImage');
ok(main.includes('tray-${size}.png'), '主进程按 DPI 档位读取托盘 PNG');
ok(/tray-\*\.png/.test(builder), '打包配置包含全部 DPI 托盘资源');

console.log(`\n${'='.repeat(50)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(50));
process.exit(fail === 0 ? 0 : 1);
