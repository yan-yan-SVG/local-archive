/**
 * 星图数学的单元测试：建模、三维投影、深度透明度、命中测试。
 *
 * 为什么值得单独测：这几件事全是「算出来的」，投影写错（比如深度符号反了、
 * 透视除法用了加法）画面依然「有东西」——肉眼只能看出「有点怪」，
 * 说清哪里怪很难。所以把 lib/galaxy.ts 做成纯函数，在这里逐条断言。
 *
 * 与其它 lib 测试一致：用 esbuild 现场编译 TS → CJS 再 require，
 * 保证测的就是渲染层真正跑的那份代码。
 */
const path = require('path');
const os = require('os');

const srcPath = path.resolve(__dirname, '../src/renderer/src/lib/galaxy.ts');
require('esbuild').buildSync({
  entryPoints: [srcPath, path.resolve(__dirname, '../src/renderer/src/lib/galaxyLayout.ts')],
  outdir: path.join(os.tmpdir(), 'rv-galaxy-test'),
  format: 'cjs',
  platform: 'node',
  bundle: true,
  logLevel: 'warning',
});
const { buildGalaxy, projectPoint, depthAlpha, hitTest } = require(
  path.join(os.tmpdir(), 'rv-galaxy-test/galaxy.js'),
);
const { layoutGalaxy } = require(path.join(os.tmpdir(), 'rv-galaxy-test/galaxyLayout.js'));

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
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/** 一条凭证记录的最小形状（buildGalaxy 只用到这几个字段） */
function secret(id, opts = {}) {
  return {
    id,
    title: opts.title ?? `凭据 ${id}`,
    kind: opts.kind ?? 'secret',
    category: opts.category,
    tags: opts.tags ?? [],
    credential: opts.provider === undefined ? null : { provider: opts.provider },
  };
}

console.log('\n=== 1. 建模：节点去重、枢纽加权、标签截断 ===');
{
  const model = buildGalaxy(
    [
      secret('a', { provider: 'OpenAI', category: 'AI', tags: ['工作', '付费', '重要'] }),
      secret('b', { provider: 'OpenAI', category: 'AI', tags: ['工作'] }),
      secret('c', { provider: 'Claude' }),
      // 非凭证类记录不参与「持有」关系
      { id: 'l1', title: '一个链接', kind: 'link', tags: ['工作'], credential: null },
    ],
    220,
  );

  const ids = model.nodes.map((n) => n.id);
  ok(ids.filter((i) => i === 'p:OpenAI').length === 1, '同一服务商只生成一个节点');
  ok(ids.includes('s:a') && ids.includes('s:b') && ids.includes('s:c'), '每条凭证都有节点');
  ok(!ids.includes('s:l1'), '链接/笔记不进入星图（没有持有关系）');
  ok(!model.truncated && model.dropped === 0, '未超上限时不标记截断');

  const openai = model.nodes.find((n) => n.id === 'p:OpenAI');
  const claude = model.nodes.find((n) => n.id === 'p:Claude');
  ok(openai.weight > claude.weight, '持有 2 条的服务商比持有 1 条的更大');
  const secretNode = model.nodes.find((n) => n.id === 's:a');
  ok(secretNode.weight < openai.weight, '凭证节点比枢纽节点小');
  ok(
    model.nodes.every((n) => n.kind !== 'secret' || n.weight === secretNode.weight),
    '凭证节点半径固定（不随度数变化）',
  );

  // 三级视觉层次：服务商 > 分类 > 标签 > 凭证。
  // 标签数量上接近凭证数，如果和服务商一样大，满屏都是大圆点，主次就没了。
  // 用「每类只出现一次」的数据看基准值，避免被枢纽加权的增量干扰
  const solo = buildGalaxy([secret('x', { provider: 'P', category: 'C', tags: ['T'] })], 220);
  const weightOf = (kind) => solo.nodes.find((n) => n.kind === kind).weight;
  ok(weightOf('provider') > weightOf('category'), '服务商比分类大（服务商是带光晕的主枢纽）');
  ok(weightOf('category') > weightOf('tag'), '分类比标签大');
  ok(weightOf('tag') > weightOf('secret'), '标签比凭证大（标签也是枢纽）');
  ok(weightOf('secret') === secretNode.weight, '基准值只有一处定义（与上面的凭证半径一致）');

  // 枢纽加权要有上限：出现几十次的服务商不能长成一块盖住全图的色斑
  const many = [];
  for (let i = 0; i < 30; i++) many.push(secret('m' + i, { provider: 'Hot' }));
  const hot = buildGalaxy(many, 220).nodes.find((n) => n.id === 'p:Hot');
  ok(hot.weight <= weightOf('provider') * 2, `枢纽半径最多长到基准的 2 倍（实际 ${hot.weight.toFixed(1)}）`);

  // 关系条数 = 每条凭证 1(服务商) + 有分类算 1 + 标签数(最多 3)：
  // a=1+1+3，b=1+1+1，c=1 → 9
  ok(model.links.length === 9, '关系条数与数据一致', `实际 ${model.links.length}`);
  ok(
    model.nodes.filter((n) => n.kind === 'tag').length === 3,
    '同一条记录的标签最多取 3 个',
  );
  ok(
    model.nodes.every((n) => typeof n.color === 'string' && n.color.startsWith('var(')),
    '节点颜色存的是 CSS 变量名（绘制时才解析）',
  );
}

console.log('\n=== 2. 建模：缺服务商与超上限 ===');
{
  const noProvider = buildGalaxy([secret('x')], 220);
  ok(
    noProvider.nodes.some((n) => n.id === 'p:未标注服务商'),
    '未填服务商时归入「未标注服务商」，而不是丢掉这条凭证',
  );

  const many = Array.from({ length: 12 }, (_, i) => secret(`s${i}`, { provider: 'P' }));
  const capped = buildGalaxy(many, 5);
  ok(capped.truncated === true, '超过上限时标记 truncated');
  ok(capped.dropped === 7, 'dropped 记录被截掉的数量', `实际 ${capped.dropped}`);
  ok(
    capped.nodes.filter((n) => n.kind === 'secret').length === 5,
    '凭证节点被截到上限内',
  );
  ok(
    capped.links.every((l) => capped.nodes.some((n) => n.id === l.source)),
    '截断后不存在指向已删除节点的悬空关系',
  );
}

console.log('\n=== 3. 投影：中心、透视方向、旋转 ===');
{
  const view = { width: 800, height: 600, yaw: 0, pitch: 0, zoom: 1, focal: 900, camera: 620 };
  const center = projectPoint(0, 0, 0, view);
  ok(near(center.x, 400) && near(center.y, 300), '原点投影到画布中心');
  ok(near(center.depth, 0), '原点深度为 0');
  ok(near(center.scale, 900 / 620), '缩放系数 = 焦距 / 相机距离');

  // z 指向观察者：+z 更近、更大；这才是「近大远小」而不是反过来
  const nearPt = projectPoint(0, 0, 100, view);
  const farPt = projectPoint(0, 0, -100, view);
  ok(nearPt.depth > center.depth && center.depth > farPt.depth, '深度随 z 单调（z 越大越近）');
  ok(nearPt.scale > center.scale, '近处的点被放大');
  ok(farPt.scale < center.scale, '远处的点被缩小');
  ok(near(nearPt.x, 400) && near(nearPt.y, 300), '沿视线方向移动不改变屏幕位置');

  // 偏航 90°：+x 轴上的点转到深度轴上（转到画面中心方向）
  const yawed = projectPoint(100, 0, 0, { ...view, yaw: Math.PI / 2 });
  ok(near(yawed.x, 400) && near(yawed.depth, -100), '偏航 90° 把 +x 转到 -z（背离观察者）');

  // 俯仰 90°：+y（屏幕向下）转到 +z（朝向观察者）
  const pitched = projectPoint(0, 100, 0, { ...view, pitch: Math.PI / 2 });
  ok(near(pitched.y, 300) && near(pitched.depth, 100), '俯仰 90° 把 +y 转到 +z');

  const zoomed = projectPoint(100, 0, 0, { ...view, zoom: 2 });
  ok(near(zoomed.x, 400 + 2 * 100 * (900 / 620)), 'zoom 线性放大屏幕位移');
  ok(near(zoomed.depth, 0), 'zoom 不影响深度排序');

  // 相机必须始终在点前方：否则除法会翻号，图会「里外颠倒」
  const behind = projectPoint(0, 0, 5000, { ...view, camera: 620, focal: 900 });
  ok(behind.scale > 0, '点跑到相机之后也不会出现负缩放');
}

console.log('\n=== 4. 深度透明：近实远虚 ===');
{
  ok(near(depthAlpha(10, 10), 1), '最近处完全不透明');
  ok(near(depthAlpha(-10, 10), 0.28), '最远处保留 28% 不透明（不会整块消失）');
  ok(depthAlpha(0, 10) > depthAlpha(-5, 10), '透明度随深度单调');
  ok(near(depthAlpha(0, 0), 1), '半径为 0 时不做深度衰减（避免除零）');
  ok(depthAlpha(1e6, 10) === 1 && depthAlpha(-1e6, 10) === 0.28, '超出范围时夹紧到两端');
  ok(near(depthAlpha(0, 10, 0.5), 0.75), '下限可配（min=0.5 时中点正好 75%）');
}

console.log('\n=== 5. 命中测试：最近优先、命中半径含余量 ===');
{
  const pts = [
    { id: 'a', x: 0, y: 0, r: 3 },
    { id: 'b', x: 10, y: 0, r: 6 },
  ];
  ok(hitTest([], 0, 0) === null, '空集合返回 null');
  ok(hitTest(pts, 1, 0) === 'a', '落在 a 的半径内命中 a');
  ok(hitTest(pts, 9, 0) === 'b', '落在 b 的半径内命中 b');
  ok(hitTest(pts, 100, 100) === null, '远离所有节点返回 null');

  // 两个节点覆盖同一处时，取屏幕距离更近的那个
  ok(hitTest(pts, 6, 0) === 'b', '重叠区域取距离更近的节点');
  ok(
    hitTest([{ id: 'a', x: 0, y: 0, r: 3 }], 3 + 4 - 0.01, 0) === 'a' &&
      hitTest([{ id: 'a', x: 0, y: 0, r: 3 }], 30, 0) === null,
    '命中半径 = 节点半径 + slack（小节点仍可点中）',
  );
  // 上限：给 slack 传 0 时，刚好贴边算命中、超出即不算
  ok(hitTest(pts, 3, 0, 0) === 'a' && hitTest(pts, 3.5, 0, 0) === null, 'slack 可调');
}

console.log('\n=== 6. 力布局：确定性、不重叠、成分不会飘走 ===');
{
  const resources = [
    secret('a', { provider: 'OpenAI', category: 'AI', tags: ['工作', '付费'] }),
    secret('b', { provider: 'OpenAI', category: 'AI', tags: ['工作'] }),
    secret('c', { provider: 'Claude', tags: ['付费'] }),
  ];
  const model = buildGalaxy(resources, 220);
  const first = layoutGalaxy(model);
  const second = layoutGalaxy(model);

  // 布局里一旦掺随机数，「每次打开星图长得都不一样」，测试也没法断言任何东西
  const same = first.nodes.every((n, i) => {
    const m = second.nodes.find((x) => x.id === n.id);
    return m && n.x === m.x && n.y === m.y && n.z === m.z;
  });
  ok(same, '同一份数据两次布局的坐标完全一致（不掺随机数）');

  // 所有节点都从原点出发时电荷力会靠随机抖动打破对称，最终坐标也就跟着随机了
  ok(
    first.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y) && Number.isFinite(n.z)),
    '所有坐标都是有限数',
  );

  let minGap = Infinity;
  for (let i = 0; i < first.nodes.length; i++) {
    for (let j = i + 1; j < first.nodes.length; j++) {
      const a = first.nodes[i];
      const b = first.nodes[j];
      minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
    }
  }
  ok(minGap > 0, '没有两个节点重叠在同一坐标', `最近间距 ${minGap.toFixed(2)}`);

  const radiusOf = (layout) => {
    let r = 1;
    for (const n of layout.nodes) r = Math.max(r, Math.hypot(n.x, n.y, n.z));
    return r;
  };
  ok(near(radiusOf(first), first.worldRadius, 1e-9), 'worldRadius 就是最远节点的距离');
  ok(first.worldRadius > 0, 'worldRadius 恒为正（避免调用方除零）');

  // 悬空关系（两端有一端不在节点表里）不进布局
  const dangling = layoutGalaxy({ nodes: model.nodes, links: [...model.links, { source: 's:a', target: 's:不存在' }] });
  ok(dangling.links.length === first.links.length, '悬空关系被剔除，不参与布局');

  /**
   * 成分飘走是这次修复的核心：图里只要存在互不相连的成分
   * （比如三组各有独立标签的凭证），成分之间就只有斥力、没有吸引力，
   * 没有向心引力的话它们会一路飘到几千世界单位外，
   * 自适应缩放随即被顶到下限，整个星图缩成屏幕中间的一小团 —— 画面看着「有东西」，
   * 但其实是坏的。这里用「最远节点距离 ≤ 4 倍成分自身半径」把它钉住。
   */
  const checkNoRunaway = (name, resources, maxNodes) => {
    const layout = layoutGalaxy(buildGalaxy(resources, maxNodes));
    const adj = new Map(layout.nodes.map((n) => [n.id, []]));
    for (const l of layout.links) {
      adj.get(l.source).push(l.target);
      adj.get(l.target).push(l.source);
    }
    const seen = new Set();
    let within = 0;
    let components = 0;
    for (const node of layout.nodes) {
      if (seen.has(node.id)) continue;
      components++;
      const stack = [node.id];
      const members = [];
      seen.add(node.id);
      while (stack.length) {
        const id = stack.pop();
        members.push(layout.nodes.find((n) => n.id === id));
        for (const t of adj.get(id)) {
          if (!seen.has(t)) {
            seen.add(t);
            stack.push(t);
          }
        }
      }
      const cx = members.reduce((s, m) => s + m.x, 0) / members.length;
      const cy = members.reduce((s, m) => s + m.y, 0) / members.length;
      const cz = members.reduce((s, m) => s + m.z, 0) / members.length;
      for (const m of members) {
        within = Math.max(within, Math.hypot(m.x - cx, m.y - cy, m.z - cz));
      }
    }
    const ratio = layout.worldRadius / Math.max(1, within);
    ok(
      ratio <= 4,
      `${name}：布局没有被斥力炸开（${components} 个成分，最远距离 / 成分半径 = ${ratio.toFixed(2)}）`,
    );
    return layout;
  };

  // 12 条凭证各用各的服务商与标签 → 12 个互不相连的成分，是最容易炸开的一种数据
  const scattered = [];
  for (let i = 0; i < 12; i++) {
    scattered.push(secret('d' + i, { provider: 'prov' + i, category: 'cat' + i, tags: ['tag' + i] }));
  }
  const scatteredLayout = checkNoRunaway('全独立成分', scattered, 220);

  // 自适应缩放：截图那种画布（818x400）下不能触到 0.25 下限，
  // 否则再大的画布都只会画出一小团
  const fitZoom = (worldRadius, w, h) =>
    Math.min(3, Math.max(0.25, (Math.min(w, h) * 0.42) / Math.max(1, worldRadius * (900 / 620))));
  const zoom = fitZoom(scatteredLayout.worldRadius, 818, 400);
  ok(zoom > 0.25, `极端数据也不触到缩放下限（baseZoom ${zoom.toFixed(3)} > 0.25）`);

  const steady = layoutGalaxy(buildGalaxy(resources, 220));
  const steadyZoom = fitZoom(steady.worldRadius, 818, 400);
  const drawnRadius = steady.worldRadius * (900 / 620) * steadyZoom;
  ok(
    drawnRadius > 400 * 0.3 && drawnRadius <= 400 * 0.5,
    `常规数据能撑满舞台而不溢出（画布上的图半径 ${drawnRadius.toFixed(0)}px / 半高 200px）`,
  );
}

console.log(`\n${'='.repeat(46)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(46));
process.exit(fail === 0 ? 0 : 1);
