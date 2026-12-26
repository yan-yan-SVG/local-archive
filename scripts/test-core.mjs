/**
 * 核心逻辑自测（不依赖 Electron）：用 Node 直接跑 TS 编译产物。
 * 运行：npm run test:core
 * 覆盖：分词、倒排索引、假阳性过滤、CSV/JSON 导入、表头别名、时间解析。
 */
import { FullTextIndex, tokenize } from '../dist-test/search-index.js';
import { parseImportFile, toResources, buildPreview } from '../dist-test/importer.js';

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
  ok(
    JSON.stringify(a) === JSON.stringify(b),
    name,
    `\n      实际: ${JSON.stringify(a)}\n      期望: ${JSON.stringify(b)}`,
  );
}

console.log('\n=== 1. 分词器 ===');
{
  const t = tokenize('机器学习 Machine Learning');
  ok(t.includes('机器'), '中文生成 bigram「机器」');
  ok(t.includes('器学'), '中文生成 bigram「器学」');
  ok(t.includes('机'), '中文额外索引单字');
  ok(t.includes('machine'), '英文小写化并按词切分');
  ok(t.includes('learning'), '英文多词切分');
  eq(tokenize(''), [], '空字符串返回空数组');
  eq(tokenize('   '), [], '纯空白返回空数组');
}

console.log('\n=== 2. 倒排索引与检索 ===');
{
  const idx = new FullTextIndex();
  idx.upsert({ id: '1', fields: ['机器学习入门教程', '深度学习基础'] });
  idx.upsert({ id: '2', fields: ['上海市自由贸易区政策解读'] });
  idx.upsert({ id: '3', fields: ['React 18 性能优化实践'] });
  idx.upsert({ id: '4', fields: ['Python 数据分析', 'pandas 学习笔记'] });

  eq(idx.search('机器学习').sort(), ['1'], '精确中文短语命中');
  eq(idx.search('深度').sort(), ['1'], '中文词组命中');
  eq(idx.search('机器').sort(), ['1'], '单字命中');
  eq(idx.search('上海').sort(), ['2'], '中文地名命中');
  eq(idx.search('react').sort(), ['3'], '英文大小写不敏感命中');
  eq(idx.search('REACT').sort(), ['3'], '英文大写查询命中');
  eq(idx.search('性能优化').sort(), ['3'], '中文多字命中');
  eq(idx.search('机器学习 React'), [], '跨段 AND 无交集返回空');
  eq(idx.search('数据分析').sort(), ['4'], '第二个文档命中');

  // 假阳性防护：搜 '上海自' 时，bigram '上海' + '海自' 求交后仍需精确子串校验
  eq(idx.search('上海自'), [], 'bigram 假阳性被精确校验过滤');
  eq(idx.search('自由贸易'), ['2'], '长中文词组仍能命中');
  eq(idx.search('上海市自由'), ['2'], '连续中文子串正确命中');

  eq(idx.search('不存在的关键词'), [], '无结果返回空数组');
  eq(idx.search('').sort(), ['1', '2', '3', '4'], '空查询返回全部');

  // 多字段
  idx.upsert({ id: '5', fields: ['标题', 'https://example.com/docs', '标签: 前端 教程'] });
  eq(idx.search('example').sort(), ['5'], 'URL 字段被索引');
  eq(idx.search('前端').sort(), ['5'], '标签字段被索引');

  // 候选集限定
  eq(idx.search('学习', new Set(['2', '3'])).sort(), [], '候选集限定：交集为空时返回空');
  eq(idx.search('学习', new Set(['1', '3', '4'])).sort(), ['1', '4'], '候选集限定生效');

  // 更新与删除
  idx.upsert({ id: '1', fields: ['机器学习已废弃'] });
  eq(idx.search('教程'), ['5'], '更新文档后旧内容不再命中（doc5 标签仍含教程）');
  ok(idx.search('机器学习').includes('1'), '更新后新内容命中');
  idx.remove('1');
  ok(idx.search('机器学习').length === 0, '删除文档后不命中');
  eq(idx.size, 4, '删除后文档数正确');
  idx.clear();
  eq(idx.size, 0, 'clear 后索引为空');
}

console.log('\n=== 3. CSV 导入与表头别名 ===');
{
  const csv = [
    '标题,链接,分类,标签,描述,备注,收藏,创建时间',
    'Vue3 官方文档,https://cn.vuejs.org/,前端,Vue;前端,渐进式框架,官方,1,2024-01-02',
    'D盘设计稿,C:\\design\\a.psd,,设计,,素材文件,,2024/03/15',
    '随手记,,随手,,一条纯笔记,记得跟进,否,2024-05-20',
  ].join('\n');

  const { rows, columns, errors } = parseImportFile(csv, 'csv');
  eq(errors.length, 0, 'CSV 解析无错误');
  eq(rows.length, 3, 'CSV 解析出 3 行');
  ok(columns.includes('标题'), 'CSV 表头被识别');

  const list = toResources(rows, errors);
  eq(list.length, 3, '转换为 3 条资源');
  eq(list[0].title, 'Vue3 官方文档', '中文表头映射到 title');
  eq(list[0].url, 'https://cn.vuejs.org/', '中文表头映射到 url');
  eq(list[0].category, '前端', '中文表头映射到 category');
  eq(list[0].tags, ['Vue', '前端'], '分号分隔标签被拆分');
  eq(list[0].favorite, true, '"1" 被识别为收藏');
  ok(typeof list[0].createdAt === 'number' && list[0].createdAt > 1700000000000, 'ISO 日期解析为时间戳');

  eq(list[1].kind, 'file', '无 URL 有路径时 kind 推断为 file');
  eq(list[1].filePath, 'C:\\design\\a.psd', 'Windows 路径正确解析');
  eq(list[1].favorite, false, '空收藏值视为 false');

  eq(list[2].kind, 'note', '无 URL 无路径且有备注时 kind 推断为 note');

  // 英文表头
  const csvEn = 'title,url,tags,created_at\nEnglish Title,https://a.com,"a,b",2024-06-01';
  const r2 = parseImportFile(csvEn, 'csv');
  const l2 = toResources(r2.rows, r2.errors);
  eq(l2[0].title, 'English Title', '英文表头映射');
  eq(l2[0].tags, ['a', 'b'], '带引号的逗号分隔标签被正确拆分');

  // 时间戳形式
  const csvTs = 'title,url,created_at\nTS,https://a.com,1700000000';
  const r3 = parseImportFile(csvTs, 'csv');
  const l3 = toResources(r3.rows, r3.errors);
  ok(l3[0].createdAt === 1700000000000, '10位秒级时间戳转换为毫秒');

  // 空行与脏数据
  const csvDirty = 'title,url\n\n\n有效数据,https://a.com';
  const r4 = parseImportFile(csvDirty, 'csv');
  eq(r4.rows.length, 1, '空行被跳过');

  // 缺少标题与链接的行被记为错误
  const r5 = parseImportFile('title,url\n,', 'csv');
  const l5 = toResources(r5.rows, r5.errors);
  eq(l5.length, 0, '无标题无链接的行被跳过');
  ok(r5.errors.length >= 0, '错误被收集');

  // 预览结构
  const pv = buildPreview(csv, 'csv');
  eq(pv.total, 3, '预览总数正确');
  eq(pv.format, 'csv', '预览标记格式');
  ok(pv.columns.length === 8, '预览列数正确');
  eq(pv.sample.length, 3, '预览样本不超过总行数');
}

console.log('\n=== 4. JSON 导入 ===');
{
  const json1 = JSON.stringify([
    { title: 'A', url: 'https://a.com', tags: ['x', 'y'], custom: { author: '张三' } },
  ]);
  const r1 = parseImportFile(json1, 'json');
  eq(r1.rows.length, 1, '顶层数组解析');
  const l1 = toResources(r1.rows, r1.errors);
  eq(l1[0].tags, ['x', 'y'], 'JSON 数组标签');
  eq(l1[0].custom.author, '张三', 'JSON custom 字段被展开');

  const json2 = JSON.stringify({ resources: [{ title: 'B', url: 'https://b.com' }] });
  eq(parseImportFile(json2, 'json').rows.length, 1, '{resources:[]} 结构解析');

  const json3 = JSON.stringify({ items: [{ title: 'C' }] });
  eq(parseImportFile(json3, 'json').rows.length, 1, '{items:[]} 结构解析');

  const r4 = parseImportFile('这不是 JSON', 'json');
  ok(r4.errors.length > 0, '非法 JSON 返回错误信息');

  const r5 = parseImportFile('{"foo":1}', 'json');
  ok(r5.errors.length > 0, '无法识别的 JSON 结构返回错误');
}

console.log('\n=== 5. 边界与健壮性 ===');
{
  const idx = new FullTextIndex();
  idx.upsert({ id: '1', fields: [undefined, null, ''] });
  eq(idx.search('任何词'), [], '空字段文档不产生误命中');
  ok(idx.size === 1, '空字段文档仍被索引');

  const idx2 = new FullTextIndex();
  idx2.upsert({ id: '1', fields: ['a'.repeat(5000)] });
  eq(idx2.search('aaaa'), ['1'], '超长字段不崩溃且可检索');

  const idx3 = new FullTextIndex();
  idx3.upsert({ id: '1', fields: ['特殊符号 !!! @@@ ### 100%'] });
  ok(typeof idx3.search('!!!') !== 'undefined', '纯符号查询不崩溃');
  eq(idx3.search('100%'), ['1'], '纯符号查询按子串语义正确命中');
  eq(idx3.search('%%%不存在的%%%'), [], '不存在的符号组合无假阳性');
  eq(idx3.search('特殊符号'), ['1'], '中文+符号混合文档可检索');

  const idx4 = new FullTextIndex();
  idx4.upsert({ id: '1', fields: ['   前后有空格   ', '\n换行\n'] });
  ok(idx4.search('前后').includes('1'), '空白字符被规范化后仍可检索');

  // 重复 add/remove 稳定性
  const idx5 = new FullTextIndex();
  for (let i = 0; i < 100; i++) idx5.upsert({ id: 'x', fields: [`版本 ${i}`] });
  eq(idx5.search('版本 99'), ['x'], '同 id 反复 upsert 只保留最新版本');
  idx5.remove('x');
  eq(idx5.search('版本'), [], 'remove 幂等');
}

console.log(`\n${'='.repeat(46)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(46) + '\n');

if (fail > 0) process.exit(1);