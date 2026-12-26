/**
 * 仓储层集成测试：CRUD、筛选、排序、批量操作、分类标签联动、统计、迁移容错。
 * 运行：node scripts/test-repo.cjs
 */
const path = require('path');
const crypto = require('crypto');
const Module = require('module');

// ---------------------------------------------------------------------------
// Mock electron：测试环境无 Electron 运行时，
// 但 repository 依赖 crypto.ts → safeStorage。
// 这里注入一个等价的实现（XOR + 随机 IV，模拟 DPAPI 的"对称加密"语义），
// 用来验证「落盘是密文、reveal 能还原、密文不参与索引」这些不变量。
// ---------------------------------------------------------------------------
const SAFE_KEY = crypto.randomBytes(32);
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'electron') return 'electron-stub';
  return origResolve.call(this, request, ...rest);
};
require.cache['electron-stub'] = {
  id: 'electron-stub',
  filename: 'electron-stub',
  loaded: true,
  exports: {
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString(plain) {
        const iv = crypto.randomBytes(16);
        const c = crypto.createCipheriv('aes-256-cbc', SAFE_KEY, iv);
        return Buffer.concat([iv, c.update(plain, 'utf8'), c.final()]);
      },
      decryptString(buf) {
        const iv = buf.slice(0, 16);
        const d = crypto.createDecipheriv('aes-256-cbc', SAFE_KEY, iv);
        return Buffer.concat([d.update(buf.slice(16)), d.final()]).toString('utf8');
      },
    },
    app: { getPath: () => require('os').tmpdir() },
  },
};

const { Repository } = require('../dist-test/repository.js');
const { emptyDatabase } = require('../dist-test/defaults.js');
const cryptoMod = require('../dist-test/crypto.js');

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
function eq(a, b, name) {
  ok(JSON.stringify(a) === JSON.stringify(b), name, `\n      实际: ${JSON.stringify(a)}\n      期望: ${JSON.stringify(b)}`);
}

let persistCount = 0;
let lastPersisted = null;
function makeRepo(initial) {
  persistCount = 0;
  lastPersisted = null;
  return new Repository(
    initial ?? emptyDatabase(),
    (db, immediate) => {
      persistCount++;
      lastPersisted = JSON.parse(JSON.stringify(db));
      void immediate;
    },
    { onChanged: () => {}, getStorageBytes: () => 1024 },
  );
}

console.log('\n=== 1. 创建与分类标签联动 ===');
{
  const repo = makeRepo();
  const a = repo.create({
    title: 'Vue3 文档',
    kind: 'link',
    url: 'https://cn.vuejs.org/',
    category: '前端',
    tags: ['Vue', '框架'],
    favorite: true,
    custom: {},
  });
  ok(a.id && a.createdAt > 0 && a.updatedAt > 0, '创建返回带 id 与时间戳');
  ok(repo.categories().includes('前端'), '分类表自动同步');
  eq(repo.tags(), ['框架', 'Vue'], '标签表自动同步（按中文排序规则，汉字在英文前）');

  repo.create({ title: '纯笔记', kind: 'note', tags: [], favorite: false, custom: {}, notes: '随手记' });
  eq(repo.stats().total, 2, '统计总数正确');

  // 改名联动
  const n = repo.renameCategory('前端', '前端开发');
  eq(n, 1, '重命名分类返回影响条数');
  ok(repo.categories().includes('前端开发'), '分类表已更新');
  ok(!repo.categories().includes('前端'), '旧分类名已移除');
  eq(repo.list({ categories: ['前端开发'] }).length, 1, '按新分类名可检索到资源');

  // 删除分类不删资源
  repo.renameCategory('前端开发', '前端');
  repo.create({ title: 'React 文档', kind: 'link', url: 'https://react.dev/', category: '前端', tags: ['React'], favorite: false, custom: {} });
  const d = repo.deleteCategory('前端');
  eq(d, 2, '删除分类返回影响条数');
  ok(!repo.categories().includes('前端'), '分类表被清理');
  eq(repo.stats().total, 3, '删除分类后资源仍在');
  ok(repo.list({}).every((r) => !r.category), '资源分类被置空');
}

console.log('\n=== 2. 检索与筛选 ===');
{
  const repo = makeRepo();
  const seed = [
    { title: '机器学习入门', url: 'https://ml.example.com', category: '技术', tags: ['AI', 'Python'], favorite: true, description: '深度学习基础教程' },
    { title: '上海市自由贸易区政策', url: 'https://gov.example.com', category: '政策', tags: ['经济'], favorite: false, notes: '区域发展研究' },
    { title: 'React 性能优化', url: 'https://react.dev', category: '技术', tags: ['JS', '前端'], favorite: true, notes: '渲染优化实践' },
    { title: 'D盘设计稿', filePath: 'C:\\design\\a.psd', category: '设计', tags: ['UI'], favorite: false },
  ];
  for (const s of seed) repo.create({ kind: 'link', tags: [], favorite: false, custom: {}, ...s });

  eq(repo.list({ text: '机器学习' }).length, 1, '全文搜索命中标题');
  eq(repo.list({ text: '深度学习' }).length, 1, '全文搜索命中描述');
  eq(repo.list({ text: '区域发展' }).length, 1, '全文搜索命中备注');
  eq(repo.list({ text: 'react' }).length, 1, '英文搜索大小写不敏感');
  eq(repo.list({ favorite: true }).length, 2, '按收藏筛选');
  eq(repo.list({ categories: ['技术'] }).length, 2, '按分类筛选');
  eq(repo.list({ tags: ['JS', '前端'] }).length, 1, '按标签任一命中');
  eq(repo.list({ tags: ['AI', 'Python'], tagMode: 'all' }).length, 1, '按标签全部命中');
  eq(repo.list({ tags: ['AI', 'JS'], tagMode: 'all' }).length, 0, '全部命中模式正确排除');
  eq(repo.list({ kind: 'file' }).length, 1, '按类型筛选 file');
  eq(repo.list({ kind: 'link' }).length, 3, '按类型筛选 link');

  // bigram 假阳性防护：
  // 标题「上海市自由贸易区政策」中，「上海自」被「市」隔开，不应命中
  eq(repo.list({ text: '上海自' }).length, 0, 'bigram 假阳性被精确子串校验过滤');
  eq(repo.list({ text: '市自由' }).length, 1, '连续子串「市自由」正确命中');
  eq(repo.list({ text: '上海市自由' }).length, 1, '长连续中文串命中');

  const now = Date.now();
  eq(repo.list({ from: now + 100000 }).length, 0, '未来起始时间返回空');
  eq(repo.list({ from: now - 1000, to: now + 1000 }).length, 4, '时间范围覆盖全部');

  // 组合筛选
  eq(repo.list({ text: '性能', favorite: true, categories: ['技术'] }).length, 1, '关键词+收藏+分类组合筛选');
  eq(repo.list({ text: '性能', favorite: false }).length, 0, '组合条件互斥时返回空');
}

console.log('\n=== 3. 排序 ===');
{
  const repo = makeRepo();
  repo.create({ title: 'B资源', kind: 'note', tags: [], favorite: false, custom: {} });
  repo.create({ title: 'A资源', kind: 'note', tags: [], favorite: false, custom: {} });
  repo.create({ title: 'C资源', kind: 'note', tags: [], favorite: false, custom: {} });

  eq(repo.list({ sortBy: 'title', sortOrder: 'asc' }).map((r) => r.title), ['A资源', 'B资源', 'C资源'], '按标题升序');
  eq(repo.list({ sortBy: 'title', sortOrder: 'desc' }).map((r) => r.title), ['C资源', 'B资源', 'A资源'], '按标题降序');

  const limited = repo.list({ sortBy: 'title', sortOrder: 'asc', limit: 2 });
  eq(limited.length, 2, 'limit 生效');
  eq(limited[0].title, 'A资源', 'limit 后排序仍正确');

  eq(repo.list({ sortBy: 'category', sortOrder: 'asc' }).length, 3, '按分类排序不报错');
  eq(repo.list({ sortBy: 'createdAt', sortOrder: 'asc' }).length, 3, '按创建时间排序不报错');
}

console.log('\n=== 4. 更新与批量操作 ===');
{
  const repo = makeRepo();
  const a = repo.create({ title: '原标题', kind: 'link', url: 'https://a.com', tags: ['x'], favorite: false, custom: {} });
  const b = repo.create({ title: 'B', kind: 'link', url: 'https://b.com', tags: ['y'], favorite: false, custom: {} });
  const c = repo.create({ title: 'C', kind: 'link', url: 'https://c.com', tags: ['z'], favorite: false, custom: {} });

  const updated = repo.update(a.id, { title: '新标题' });
  eq(updated.title, '新标题', '更新标题生效');
  ok(updated.updatedAt >= updated.createdAt, '更新时间不早于创建时间');
  eq(repo.get(a.id).title, '新标题', '更新后读回一致');

  // createdAt 不可被 update 篡改
  const fake = repo.update(a.id, { title: '再改', createdAt: 0 });
  eq(fake.createdAt, updated.createdAt, 'update 不能篡改创建时间');

  eq(repo.update('nonexistent-id', { title: 'x' }), null, '更新不存在的 id 返回 null');

  // 批量收藏
  eq(repo.batch([a.id, b.id], { type: 'favorite', value: true }), 2, '批量收藏影响 2 条');
  eq(repo.list({ favorite: true }).length, 2, '批量收藏后筛选正确');

  // 批量加标签
  repo.batch([a.id, b.id, c.id], { type: 'addTags', tags: ['批量'] });
  eq(repo.list({ tags: ['批量'] }).length, 3, '批量加标签生效');

  // 去重：重复加同一标签不重复计数
  eq(repo.batch([a.id], { type: 'addTags', tags: ['批量'] }), 0, '重复添加已存在的标签不计入影响数');
  eq(repo.get(a.id).tags.filter((t) => t === '批量').length, 1, '标签未重复');

  // 移除标签
  repo.batch([a.id, b.id], { type: 'removeTags', tags: ['批量'] });
  eq(repo.list({ tags: ['批量'] }).length, 1, '批量移除标签生效');

  // 移动分类
  repo.batch([a.id], { type: 'setCategory', category: '归档' });
  eq(repo.get(a.id).category, '归档', '批量设置分类生效');
  eq(repo.categories().includes('归档'), true, '新分类自动入表');

  repo.batch([a.id], { type: 'clearCategory' });
  eq(repo.get(a.id).category, undefined, '清除分类生效');

  // 标签重命名联动
  const rn = repo.renameTag('批量', '通用');
  ok(rn >= 1, '重命名标签返回影响条数');
  eq(repo.get(c.id).tags.includes('通用'), true, '资源标签已同步改名');
  eq(repo.tags().includes('批量'), false, '旧标签名已从标签表移除');

  // 批量删除
  const del = repo.batch([b.id, c.id], { type: 'delete' });
  eq(del, 2, '批量删除影响 2 条');
  eq(repo.stats().total, 1, '删除后剩余条数正确');
}

console.log('\n=== 5. 标签删除联动 ===');
{
  const repo = makeRepo();
  repo.create({ title: 'A', kind: 'note', tags: ['临时', '保留'], favorite: false, custom: {} });
  repo.create({ title: 'B', kind: 'note', tags: ['临时'], favorite: false, custom: {} });
  const n = repo.deleteTag('临时');
  eq(n, 2, '删除标签返回影响条数');
  eq(repo.tags(), ['保留'], '标签表已清理');
  eq(repo.get(repo.list({})[0].id).tags.includes('临时'), false, '资源上标签已移除');
}

console.log('\n=== 6. 保存的筛选条件 ===');
{
  const repo = makeRepo();
  const f = repo.saveFilter('技术收藏', { text: 'react', favorite: true, sortBy: 'title' });
  ok(f.id && f.name === '技术收藏', '保存筛选条件成功');
  eq(repo.listFilters().length, 1, '筛选条件列表正确');

  repo.saveFilter('技术收藏', { text: 'vue' });
  eq(repo.listFilters().length, 1, '同名条件覆盖而非新增');
  eq(repo.listFilters()[0].query.text, 'vue', '覆盖后内容更新');

  ok(repo.deleteFilter(f.id), '删除筛选条件成功');
  eq(repo.listFilters().length, 0, '删除后列表为空');
  eq(repo.deleteFilter(f.id), false, '重复删除返回 false');
}

console.log('\n=== 7. 设置与统计 ===');
{
  const repo = makeRepo();
  const s = repo.setSettings({ theme: 'dark', backupKeep: 3 });
  eq(s.theme, 'dark', '设置更新生效');
  eq(s.backupKeep, 3, '数值设置生效');
  eq(s.quickAddShortcut, repo.getSettings().quickAddShortcut, '未指定字段保持原值');

  repo.create({ title: 'A', kind: 'link', url: 'https://a.com', tags: ['t1', 't2', 't2'], favorite: false, custom: {} });
  repo.create({ title: 'B', kind: 'link', url: 'https://b.com', tags: ['t1'], favorite: false, custom: {} });
  const st = repo.stats();
  eq(st.total, 2, '统计总数');
  eq(st.links, 2, '统计链接数');
  eq(st.files, 0, '统计文件数');
  eq(st.notes, 0, '统计笔记数');
  eq(st.tags.find((x) => x.name === 't1').count, 2, '标签计数正确');
  eq(st.tags.find((x) => x.name === 't2').count, 1, '同资源内重复标签只计一次');
  eq(st.categories.length, 0, '无分类时统计为空');
  eq(st.storageBytes, 1024, '存储体积透传正确');
  ok(st.addedToday >= 2, '今日新增统计');
}

console.log('\n=== 8. 迁移与容错 ===');
{
  // 残缺数据
  const repo = makeRepo({ version: 1, resources: [{ id: 'x', title: '' }], categories: 'bad', tags: null });
  const all = repo.list({});
  eq(all.length, 1, '残缺数据仍能读出资源');
  eq(all[0].title, '未命名资源', '空标题被填充为占位名');
  ok(Array.isArray(repo.categories()), '非法 categories 被纠正为数组');
  eq(repo.tags(), [], 'null tags 被纠正为空数组');
  eq(all[0].tags, [], '资源缺 tags 时默认为空数组');

  // 完全空输入
  const repo2 = makeRepo({});
  eq(repo2.list({}).length, 0, '空输入不崩溃');
  ok(repo2.getSettings().quickAddShortcut, '空输入时套用默认设置');

  // 无效 JSON（模拟 {}）
  const repo3 = makeRepo(null);
  repo3.create({ title: 'X', kind: 'note', tags: [], favorite: false, custom: {} });
  eq(repo3.exportAll().resources.length, 1, 'exportAll 返回完整快照');

  // replaceAll 恢复
  const backup = repo3.exportAll();
  repo3.remove([repo3.list({})[0].id]);
  eq(repo3.stats().total, 0, '删除后为空');
  repo3.replaceAll(backup);
  eq(repo3.stats().total, 1, 'replaceAll 恢复数据成功');
  eq(repo3.list({ text: 'X' }).length, 1, '恢复后索引已重建可检索');
}

console.log('\n=== 9. 持久化回调 ===');
{
  const repo = makeRepo();
  const before = persistCount;
  repo.create({ title: 'A', kind: 'note', tags: [], favorite: false, custom: {} });
  ok(persistCount > before, '创建触发持久化');
  ok(lastPersisted && lastPersisted.resources.length === 1, '持久化内容包含新资源');

  const before2 = persistCount;
  repo.update(repo.list({})[0].id, { title: 'B' });
  ok(persistCount > before2, '更新触发持久化');

  // 无实际变化不应触发
  const before3 = persistCount;
  repo.batch([repo.list({})[0].id], { type: 'favorite', value: true });
  ok(persistCount > before3, '首次收藏触发持久化');
  const before4 = persistCount;
  const r = repo.batch([repo.list({})[0].id], { type: 'favorite', value: true });
  eq(r, 0, '重复收藏影响 0 条');
  eq(persistCount, before4, '无变化时不触发持久化（避免无谓磁盘写）');
}

console.log('\n=== 10. 凭证加密与掩码 ===');
{
  const repo = makeRepo();
  const PLAIN = 'sk-proj-abcdef1234567890abcdef1234567890';
  const r = repo.create({
    title: 'OpenAI API（生产）',
    kind: 'secret',
    category: 'AI 服务',
    tags: ['OpenAI'],
    favorite: false,
    custom: {},
    url: 'https://platform.openai.com',
    credential: { provider: 'openai', currency: 'USD', balance: 42.5 },
    secret: { secretValue: PLAIN, password: 'MyP@ssw0rd' },
  });

  // 落盘对象里不能出现明文
  const dumped = JSON.stringify(lastPersisted);
  ok(!dumped.includes(PLAIN), '数据文件中不含 API Key 明文');
  ok(!dumped.includes('MyP@ssw0rd'), '数据文件中不含密码明文');
  ok(dumped.includes('dpapi:'), '密文带 dpapi: 前缀标识');

  // 内存中的资源对象也不含明文
  const inMem = repo.get(r.id);
  ok(!JSON.stringify(inMem).includes(PLAIN), '返回的资源对象不含明文（列表安全）');
  ok(Boolean(inMem.secret.cipherValue), 'cipher 字段已写入');
  ok(inMem.secret.mask && inMem.secret.mask !== PLAIN, '掩码已生成且不等于明文');
  ok(inMem.secret.mask.startsWith('sk-'), '掩码保留前缀便于识别');
  ok(inMem.secret.mask.endsWith('7890'), '掩码保留后 4 位便于核对');

  // reveal 能还原
  const rev = repo.revealSecret(r.id);
  eq(rev.secretValue, PLAIN, 'revealSecret 正确还原 API Key');
  eq(rev.password, 'MyP@ssw0rd', 'revealSecret 正确还原密码');
  ok(rev.available, 'available 标记为真');
  eq(rev.failedFields, [], '成功解密时没有失败字段');

  // 不存在的 id
  eq(repo.revealSecret('nope').available, false, '不存在的 id 返回 available=false');

  // 密钥与当前账户不匹配时，必须明确标出失败字段，而不是伪装成“未保存”
  const broken = repo.create({
    title: '损坏密文',
    kind: 'secret',
    tags: [],
    favorite: false,
    custom: {},
    secret: { cipherValue: 'dpapi:not-a-valid-ciphertext' },
  });
  const brokenReveal = repo.revealSecret(broken.id);
  eq(brokenReveal.failedFields, ['secretValue'], '解密失败时标出具体字段');
  eq(brokenReveal.available, false, '全部字段解密失败时 available=false');

  // 密钥不参与全文索引
  eq(repo.list({ text: 'abcdef1234567890' }).length, 0, '密钥内容不参与全文检索');
  eq(repo.list({ text: 'OpenAI' }).length, 1, '服务商名可被检索到');
}

console.log('\n=== 11. 凭证更新与清空 ===');
{
  const repo = makeRepo();
  const r = repo.create({
    title: 'DeepSeek',
    kind: 'secret',
    tags: [],
    favorite: false,
    custom: {},
    credential: { provider: 'deepseek' },
    secret: { secretValue: 'sk-old-key-1234567890' },
  });

  const updated = repo.updateSecret(r.id, {
    secretValue: 'sk-new-key-0987654321',
    credential: { balance: 100, currency: 'CNY' },
  });
  eq(repo.revealSecret(r.id).secretValue, 'sk-new-key-0987654321', '密钥可被覆盖更新');
  eq(updated.credential.balance, 100, '订阅信息同步更新');
  eq(updated.credential.provider, 'deepseek', '未传的字段保留原值');

  // 传 undefined = 不修改
  repo.updateSecret(r.id, { password: 'pw123456' });
  repo.updateSecret(r.id, { credential: { quota: '100万 tokens/分钟' } });
  eq(repo.revealSecret(r.id).secretValue, 'sk-new-key-0987654321', '传 undefined 不影响已有密钥');
  eq(repo.get(r.id).credential.quota, '100万 tokens/分钟', '增量更新 credential 生效');

  // 传空串 = 清空
  repo.updateSecret(r.id, { secretValue: '' });
  eq(repo.revealSecret(r.id).secretValue, undefined, '传空串可清空密钥');
  ok(!repo.get(r.id).secret.cipherValue, 'cipher 字段已被移除');

  // 非凭证类型走普通 update
  const link = repo.create({ title: 'x', kind: 'link', url: 'https://a.com', tags: [], favorite: false, custom: {} });
  ok(repo.updateSecret(link.id, { secretValue: 'abc' }) !== null, '非凭证类型也能 updateSecret');
}

console.log('\n=== 11b. 仅保存登录密码的凭证可补录 API Key ===');
{
  const repo = makeRepo();
  const r = repo.create({
    title: 'stunningtoo',
    kind: 'secret',
    tags: [],
    favorite: false,
    custom: {},
    credential: { provider: 'agentrouter', username: 'stunningtoo' },
    secret: { password: 'Only-Password-123' },
  });
  ok(!r.secret?.cipherValue, '初始状态下确实没有 API Key');
  ok(Boolean(r.secret?.cipherPassword), '登录密码已经保存');

  const patched = repo.updateSecret(r.id, { secretValue: 'sk-late-added-1234567890' });
  ok(Boolean(patched.secret?.cipherValue), '补录后写入 API Key 密文');
  ok(patched.secret?.mask?.endsWith('7890'), '补录后生成可核对的掩码');
  const revealed = repo.revealSecret(r.id);
  eq(revealed.secretValue, 'sk-late-added-1234567890', '补录的 API Key 可正确解密');
  eq(revealed.password, 'Only-Password-123', '补录 API Key 不会覆盖原登录密码');
}

console.log('\n=== 11c. API Key 使用方登记与解除 ===');
{
  const repo = makeRepo();
  const plain = 'sk-usage-record-1234567890';
  const r = repo.create({
    title: 'OpenAI 使用方测试',
    kind: 'secret',
    tags: [],
    favorite: false,
    custom: {},
    credential: {
      provider: 'openai',
      usedBy: [' Cursor ', 'cursor', 'CI 发布', '   '],
    },
    secret: { secretValue: plain },
  });

  eq(r.credential.usedBy, ['Cursor', 'CI 发布'], '使用方去空白、忽略大小写去重');
  eq(repo.list({ text: 'Cursor' }).map((item) => item.id), [r.id], '使用方名称进入全文检索');

  const patched = repo.update(r.id, {
    credential: { ...r.credential, usedBy: ['Cursor', '团队 Bot'] },
  });
  eq(patched.credential.usedBy, ['Cursor', '团队 Bot'], '详情面板式更新可写入使用方');

  const released = repo.updateSecret(r.id, { credential: { usedBy: ['Cursor'] } });
  eq(released.credential.usedBy, ['Cursor'], '可单独解除一个使用方');
  eq(repo.revealSecret(r.id).secretValue, plain, '更新使用方不影响 API Key');

  const cleared = repo.updateSecret(r.id, { credential: { usedBy: [] } });
  ok(!cleared.credential.usedBy, '全部解除后使用方字段被清理');
  const persisted = lastPersisted.resources.find((item) => item.id === r.id);
  ok(!persisted.credential.usedBy, '解除登记已持久化');

  const many = Array.from({ length: 25 }, (_, i) => `项目 ${i + 1}`);
  const limited = repo.create({
    title: '使用方上限',
    kind: 'secret',
    tags: [],
    favorite: false,
    custom: {},
    credential: { provider: 'custom', usedBy: many },
  });
  eq(limited.credential.usedBy.length, 20, '最多保留 20 个使用方');
}

console.log('\n=== 12. 订阅看板：到期分级 ===');
{
  const repo = makeRepo();
  const DAY = 86400000;
  const now = Date.now();
  repo.setSettings({ expiryWarnDays: 30, lowBalanceThreshold: 10 });

  repo.create({
    title: '已过期', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'figma', expiresAt: now - 5 * DAY, balance: 50, currency: 'USD' },
    secret: { secretValue: 'k1' },
  });
  repo.create({
    title: '3天后到期', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'notion', expiresAt: now + 3 * DAY, balance: 5, currency: 'USD' },
    secret: { secretValue: 'k2' },
  });
  repo.create({
    title: '20天后到期', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'vercel', expiresAt: now + 20 * DAY, balance: 30, currency: 'USD' },
    secret: { secretValue: 'k3' },
  });
  repo.create({
    title: '半年后到期', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'github', expiresAt: now + 180 * DAY, balance: 8, currency: 'USD' },
    secret: { secretValue: 'k4' },
  });
  repo.create({
    title: '无到期日', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'custom' },
    secret: {},
  });

  const d = repo.dashboard();
  eq(d.total, 5, '看板统计凭证总数');
  eq(d.withSecret, 4, '统计有密钥的凭证数');
  eq(d.missingSecret, 1, '统计缺密钥的凭证数');
  eq(d.expired.length, 1, '已过期 1 条');
  eq(d.critical.length, 1, '7 天内到期 1 条');
  eq(d.warning.length, 1, '30 天内到期 1 条');
  eq(d.expired[0].title, '已过期', '已过期条目正确');
  ok(d.expired[0].daysLeft < 0, '已过期 daysLeft 为负');
  eq(d.critical[0].title, '3天后到期', '7 天内条目正确');

  // 余额按币种分开
  const usd = d.totalBalance.find((b) => b.currency === 'USD');
  ok(usd && Math.abs(usd.amount - 93) < 0.01, 'USD 余额按币种汇总（50+5+30+8=93）');
  eq(d.totalBalance.length, 1, '全部为 USD 时只产出一个币种分组');
  eq(d.lowBalance.length, 2, '低余额 2 条（5 与 8 低于阈值 10）');

  // 排序：最近的到期在前
  ok(d.critical[0].daysLeft <= (d.warning[0]?.daysLeft ?? Infinity), '按到期紧迫度排序');

  // 时间轴：收录全部带到期日的订阅（含窗口外），而非只取临近三组
  ok(d.timeline.length >= d.expired.length + d.critical.length + d.warning.length,
    '时间轴条数 ≥ 三个临近分组合计（收纳窗口外订阅）');
  ok(d.timeline.every((a) => typeof a.expiresAt === 'number'), '时间轴每条都带到期时间戳');
  ok(d.timeline.some((a) => a.level === 'expired'), '时间轴包含已过期条目（红条）');
  ok(d.timeline.some((a) => a.level === 'ok'), '时间轴包含窗口外的正常订阅（绿条）');
  // 按到期日升序
  ok(
    d.timeline.every((a, i) => i === 0 || d.timeline[i - 1].expiresAt <= a.expiresAt),
    '时间轴按到期日升序排列',
  );
}

console.log('\n=== 13. 订阅支出估算 ===');
{
  const repo = makeRepo();
  const DAY = 86400000;
  const now = Date.now();
  repo.create({
    title: 'ChatGPT Plus', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'chatgpt', planName: 'Plus $20/月', expiresAt: now + 10 * DAY, billingCycle: 'monthly' },
  });
  repo.create({
    title: '某年费服务', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'custom', planName: '¥480/年', expiresAt: now + 20 * DAY, billingCycle: 'yearly' },
  });
  repo.create({
    title: '按量计费', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'deepseek', planName: '按量计费', expiresAt: now + 30 * DAY },
  });

  const d = repo.dashboard();
  // 月付 20 + 年付 480/12=40 + 按量计费 0 = 60
  eq(d.monthlySpend, 60, '月均支出估算正确（含年付折算、按量计费计 0）');
  eq(d.yearlySpend, 720, '年度支出 = 月均 × 12');
}

console.log('\n=== 14. 凭证相关筛选 ===');
{
  const repo = makeRepo();
  const DAY = 86400000;
  const now = Date.now();
  const a = repo.create({
    title: 'A', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'openai', expiresAt: now + 3 * DAY, balance: 100 },
    secret: { secretValue: 'ka' },
  });
  const b = repo.create({
    title: 'B', kind: 'secret', tags: [], favorite: false, custom: {},
    credential: { provider: 'anthropic', expiresAt: now + 200 * DAY, balance: 2 },
    secret: {},
  });
  const c = repo.create({ title: 'C', kind: 'link', url: 'https://c.com', tags: [], favorite: false, custom: {} });

  eq(repo.list({ kind: 'secret' }).length, 2, '按 kind=secret 筛选');
  eq(repo.list({ kinds: ['secret', 'link'] }).length, 3, '按 kinds 多选筛选');
  eq(repo.list({ expiringWithinDays: 30 }).length, 1, '按 30 天内到期筛选');
  eq(repo.list({ balanceBelow: 10 }).length, 1, '按余额低于阈值筛选');
  eq(repo.list({ missingSecret: true }).length, 1, '按缺少密钥筛选');

  // 按到期时间排序：未填到期时间的排最后
  const byExp = repo.list({ sortBy: 'expiresAt', sortOrder: 'asc' });
  eq(byExp[0].id, a.id, '按到期时间升序，最近的在前');
  eq(byExp[byExp.length - 1].kind, 'link', '无到期时间的记录排在最后');

  // 批量：延长到期
  const n = repo.batch([a.id], { type: 'extendExpiry', days: 30 });
  eq(n, 1, '批量延长到期影响条数');
  const a2 = repo.get(a.id);
  ok(a2.credential.expiresAt > now + 30 * DAY, '到期日已顺延');

  // 批量：转为非凭证类型会清掉敏感字段
  repo.batch([b.id], { type: 'setKind', kind: 'note' });
  const b2 = repo.get(b.id);
  eq(b2.kind, 'note', '批量转换类型生效');
  eq(b2.secret, undefined, '转出后敏感字段被清除');
  eq(b2.credential, undefined, '转出后订阅信息被清除');
  void c;
}

console.log('\n=== 15. 掩码与格式工具 ===');
{
  const long = 'sk-proj-1234567890abcdefghij';
  const m = cryptoMod.maskValue(long);
  ok(m.startsWith('sk-'), '长密钥掩码保留前缀');
  ok(m.endsWith('ghij'), '长密钥掩码保留后 4 位');
  ok(m.includes('•'), '掩码中间用圆点替代');
  ok(!m.includes('1234567890'), '掩码不含明文片段');
  eq(cryptoMod.maskValue(''), '', '空值掩码为空串');
  const short = cryptoMod.maskValue('abc');
  ok(short.length > 0 && !short.includes('abc'), '超短密钥也被完全遮蔽');

  // 服务商猜测
  eq(cryptoMod.guessProvider('sk-ant-api03-xxxxxxxxxxxx')?.id, 'anthropic', '识别 Anthropic 密钥');
  eq(cryptoMod.guessProvider('sk-or-v1-xxxxxxxxxxxxxxxxxxxx')?.id, 'openrouter', '识别 OpenRouter 密钥');
  eq(cryptoMod.guessProvider('ghp_abcdefghijklmnopqrstuvwxyz0123456789')?.id, 'github', '识别 GitHub Token');
  eq(cryptoMod.guessProvider('AKIAIOSFODNN7EXAMPLE')?.id, 'aws', '识别 AWS AccessKey');
  eq(cryptoMod.guessProvider('随便一段文字'), null, '无法识别时返回 null');

  // 格式校验
  eq(cryptoMod.validateSecretFormat('short').level, 'warn', '过短密钥给出警告');
  eq(cryptoMod.validateSecretFormat('has space in middle here').level, 'error', '含空格判为错误');
  eq(cryptoMod.validateSecretFormat('sk-1234567890abcdefghij').level, 'ok', '正常格式通过');
  eq(cryptoMod.validateSecretFormat('pk-1234567890abcdefghij', 'sk-').level, 'warn', '前缀不符给出警告');
}

console.log(`\n${'='.repeat(46)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(46));
if (fail > 0) process.exit(1);
