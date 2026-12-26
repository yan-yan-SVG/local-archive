/**
 * View Transitions 工具的降级行为测试。
 *
 * 这个函数决定「视图切换是否走动画」，而降级分支很容易在重构中被破坏：
 * 一旦在 prefers-reduced-motion 下仍然启动过渡，就会给关了动效的用户
 * 强行播放快照动画（WCAG 2.3.3 Animation from Interactions）。
 *
 * 用法：node scripts/test-view-transition.cjs
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(
  path.join(root, 'src/renderer/src/lib/viewTransition.ts'),
  'utf8',
);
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

console.log('\n=== 1. 降级分支 ===');
ok(
  /matchMedia\('\(prefers-reduced-motion:\s*reduce\)'\)/.test(src),
  '检查 prefers-reduced-motion 媒体查询',
);
ok(
  /if\s*\(reduce\s*\|\|\s*!document\.startViewTransition\)\s*\{\s*apply\(\);?\s*return;/s.test(src),
  '减少动效或 API 缺失时直接执行，不启动过渡',
);
ok(
  /startViewTransition\(\{[\s\S]*?update:\s*apply[\s\S]*?\}\)/.test(src),
  '正常路径把状态更新交给浏览器接管（对象形式）',
);
ok(
  /types:\s*\[[\s\S]*?DIRECTION\[/.test(src) && /to-board/.test(src) && /to-list/.test(src),
  '用 types 标记切换方向（去 / 回），供 CSS 区分',
);

console.log('\n=== 2. 标记清理 ===');
// 忘记清data-vt 会让后续所有切换都套用旧的过渡名称
ok(/root\.dataset\.vt\s*=/.test(src), '过渡期间写入 data-vt 标记');
ok(
  /t\.finished\.finally\([\s\S]*delete root\.dataset\.vt/.test(src),
  '过渡结束后清理标记（finally 保证异常时也清理）',
);
ok(
  /delete root\.dataset\.vt/.test(src) && !/root\.dataset\.vt\s*=\s*['"]board['"];?\s*\n\s*\}/.test(src),
  '标记清理写在 finally 而非仅在成功路径',
);

console.log('\n=== 3. CSS 侧约定 ===');
ok(/::view-transition-old\(list\)/.test(css), '定义了列表视图的旧快照动画');
ok(/::view-transition-new\(board\)/.test(css), '定义了看板视图的新快照动画');
// 只有动画、没有名字，等于没有动画：view-transition-name 缺失时
// 上面那些 ::view-transition-old(list) 选择器一个都命中不了，
// 用户看到的只是浏览器给根快照的默认淡入。这条断言就是防这个。
ok(
  /:root\[data-vt\][^{]*\{[^}]*view-transition-name:\s*list/.test(css),
  '过渡期间真的给列表容器挂了 view-transition-name: list',
);
ok(
  /:root\[data-vt\][^{]*\{[^}]*view-transition-name:\s*board/.test(css),
  '过渡期间真的给看板容器挂了 view-transition-name: board',
);
ok(
  /:active-view-transition-type\(to-board\)/.test(css) &&
    /:active-view-transition-type\(to-list\)/.test(css),
  '按 types 区分去程与回程的动效',
);
ok(
  /@media\s*\(prefers-reduced-motion:\s*no-preference\)/.test(css),
  '过渡动画包在 no-preference 里（减少动效时压根不定义）',
);
ok(
  /prefers-reduced-motion[\s\S]*?::view-transition-group\(\*\)/.test(css),
  '降级块里显式关闭 View Transition（双保险：JS 已拦，CSS 再关一次）',
);
ok(/@keyframes vt-out/.test(css) && /@keyframes vt-in/.test(css), '定义了 vt-in / vt-out 关键帧');

console.log(`\n${'='.repeat(46)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(46));
process.exit(fail === 0 ? 0 : 1);
