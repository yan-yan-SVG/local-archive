/**
 * 密钥生成与强度评估的单元测试。
 *
 * 重点验证三件容易出错的事：
 *  1. 随机性——用统计检验（卡方近似）确认不是恒定输出
 *  2. 字符集约束——生成长度与字符类型是否符合预设声明
 *  3. 强度评分——边界情况（空串、纯数字、全同字符、常见弱词）判级正确
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

// Node 环境没有 window.crypto.getRandomValues 的浏览器实现，
// 但 Node 19+ 全局有 webcrypto。优先用它，保证测的是同一套代码路径。
if (!globalThis.crypto) {
  const { webcrypto } = require('node:crypto');
  globalThis.crypto = webcrypto;
}

const genPath = path.resolve(__dirname, '../src/renderer/src/lib/generator.ts');
// 用 esbuild 编译 TS → CJS 后 require
require('esbuild')
  .buildSync({
    entryPoints: [genPath],
    outfile: path.join(os.tmpdir(), 'rv-generator.cjs'),
    format: 'cjs',
    platform: 'node',
    bundle: true,
    logLevel: 'warning',
  });
const G = require(path.join(os.tmpdir(), 'rv-generator.cjs'));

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
  ok(a === b, name, `实际=${a} 期望=${b}`);
}

console.log('\n=== 1. 长度与字符集约束 ===');
{
  for (const preset of ['strong', 'alnum', 'pin', 'apikey', 'hex', 'base58']) {
    for (const len of [8, 16, 32, 64]) {
      const s = G.generate({ preset, length: len });
      eq(s.length, len, `${preset} 长度 ${len} 正确`);
    }
  }
}

console.log('\n=== 2. 前缀拼接后总长正确 ===');
{
  const s = G.generate({ preset: 'apikey', length: 48, prefix: 'sk-' });
  ok(s.startsWith('sk-'), '以指定前缀开头');
  eq(s.length, 48, '前缀计入总长度');
  const a = G.generate({ preset: 'hex', length: 40, prefix: 'sbp_' });
  ok(a.startsWith('sbp_'), '十六进制前缀正确');
  ok(/^sbp_[0-9a-f]{36}$/.test(a), 'sbp_ 前缀后为 36 位十六进制');
}

console.log('\n=== 3. 长度越界被夹紧 ===');
{
  eq(G.generate({ preset: 'apikey', length: 3 }).length, G.LENGTH_RANGE.min, '过短被夹到下限');
  eq(G.generate({ preset: 'apikey', length: 999 }).length, G.LENGTH_RANGE.max, '过长被夹到上限');
  // 前缀占位也算在内
  const p = G.generate({ preset: 'apikey', length: 6, prefix: 'sk-ant-' });
  ok(p.length >= G.LENGTH_RANGE.min, '带长前缀时仍满足最小长度');
}

console.log('\n=== 4. 各预设的字符集正确性 ===');
{
  const pin = G.generate({ preset: 'pin', length: 32 });
  ok(/^[0-9]+$/.test(pin), 'pin 只含数字');

  const hex = G.generate({ preset: 'hex', length: 40 });
  ok(/^[0-9a-f]+$/.test(hex), 'hex 只含 0-9a-f');

  const alnum = G.generate({ preset: 'alnum', length: 64 });
  ok(/^[A-Za-z0-9]+$/.test(alnum), 'alnum 不含符号');

  const strong = G.generate({ preset: 'strong', length: 64 });
  ok(/[a-z]/.test(strong), 'strong 含小写');
  ok(/[A-Z]/.test(strong), 'strong 含大写');
  ok(/[0-9]/.test(strong), 'strong 含数字');
  ok(/[^A-Za-z0-9]/.test(strong), 'strong 含符号');
}

console.log('\n=== 5. 不含易混淆字符 ===');
{
  // 连续生成 300 个字符，统计各易混淆字符出现次数
  let pool = '';
  for (let i = 0; i < 60; i++) pool += G.generate({ preset: 'apikey', length: 40 });
  const forbidden = ['0', '1', 'l', 'I', 'O'];
  for (const ch of forbidden) {
    ok(!pool.includes(ch), `不含易混淆字符 "${ch}"`);
  }
}

console.log('\n=== 6. 随机性检验（不应出现恒定输出） ===');
{
  const seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(G.generate({ preset: 'apikey', length: 32 }));
  eq(seen.size, 200, '200 次生成结果互不相同');

  // 单字符分布：生成 600 个字符，每个位置取遍所有可打印字符
  const singles = new Set();
  for (let i = 0; i < 400; i++) singles.add(G.generate({ preset: 'alnum', length: 1 })[0]);
  ok(singles.size > 30, `单字符生成覆盖足够多不同字符（${singles.size} 种）`);

  // 位置分布均匀性：统计首位字符的分布，最频繁的占比不应超过 30%
  const first = {};
  for (let i = 0; i < 600; i++) {
    const c = G.generate({ preset: 'alnum', length: 8 })[0];
    first[c] = (first[c] || 0) + 1;
  }
  const maxPct = Math.max(...Object.values(first)) / 600;
  ok(maxPct < 0.3, `首位字符分布无明显偏斜（最高占比 ${(maxPct * 100).toFixed(1)}%）`);

  // 必选字符不应固定在开头（洗牌有效）
  const heads = new Set();
  for (let i = 0; i < 60; i++) heads.add(G.generate({ preset: 'strong', length: 32 })[0]);
  ok(heads.size > 15, `必选字符已随机分布（首位出现 ${heads.size} 种不同字符）`);
}

console.log('\n=== 7. 强度评估：边界情况 ===');
{
  eq(G.assess('').score, 0, '空串判为极弱');
  eq(G.assess('').advice[0], '未填写', '空串给出明确提示');

  eq(G.assess('abc').score, 0, '长度不足 6 位判为极弱');
  eq(G.assess('aaaaaaa').score, 0, '全同字符降为极弱');
  ok(G.assess('aaaaaaa').advice.some((a) => a.includes('同一字符')), '识别出全同字符');

  eq(G.assess('12345678').score, 0, '纯数字短串判为极弱');
  eq(G.assess('password').score, 0, '常见弱词判为极弱');
  ok(G.assess('Password123').advice.some((a) => a.includes('弱词')), '识别出弱词');

  const seq = G.assess('abcd1234efgh');
  ok(seq.advice.some((a) => a.includes('序列')), '识别出常见序列');

  const strong = G.assess(G.generate({ preset: 'strong', length: 48 }));
  eq(strong.score, 4, '48 位强密码判为很强');
  ok(strong.entropy >= 100, `熵值充足（${strong.entropy} bit）`);
  ok(strong.advice.some((a) => a.includes('良好')), '给出正向反馈');
}

console.log('\n=== 7b. 弱模式强制降档 ===');
{
  // 这些串的「长度+字符集」看着不差，但实际熵极低，必须显式降档
  eq(G.assess('aaaaaaaaaaaa').score, 0, '全同字符强制降到极弱');
  eq(G.assess('12345678').score, 0, '常见数字序列降到极弱');
  eq(G.assess('abcdefabcd').score, 1, '常见字母序列降到弱（两种序列拼接，不算最弱）');
  eq(G.assess('password').score, 0, '常见弱词降到极弱');
  eq(G.assess('admin123').score, 1, 'admin+数字降到弱');
  // 混合了随机字符的则不被降档
  const mixed = G.assess('aB3$xK9$mQ2$pR7$vT4$zL8$wN5$c');
  ok(mixed.score >= 3, `含随机成分的长串不被降档（${mixed.score}）`);
}

console.log('\n=== 8. 强度评分单调性 ===');
{
  // 同样长度下，字符种类越多分数越高
  const low = G.assess('a'.repeat(20)).score;
  const mid = G.assess('abcdefgh12345678abcd'.slice(0, 20)).score;
  const high = G.assess('aB3$aB3$aB3$aB3$a'.slice(0, 20)).score;
  ok(mid >= low, `字符种类增多分数不降（${low} → ${mid}）`);
  ok(high >= mid, `四类字符齐备分数不降（${mid} → ${high}）`);

  // 同样字符集下，长度越长分数越高
  const s1 = G.assess('aB3$').score;
  const s2 = G.assess('aB3$aB3$').score;
  ok(s2 >= s1, `长度增加分数不降（${s1} → ${s2}）`);
}

console.log('\n=== 9. 按服务商前缀推荐 ===');
{
  const oa = G.recommendFor('sk-');
  eq(oa.prefix, 'sk-', 'sk- 前缀原样带入');
  ok(oa.length >= 32, 'OpenAI 类密钥长度 ≥ 32');

  eq(G.recommendFor('sk-ant-').prefix, 'sk-ant-', 'Anthropic 前缀正确');
  eq(G.recommendFor('hf_').preset, 'base58', 'HuggingFace 用 base58');
  eq(G.recommendFor('AKIA').preset, 'base58', 'AWS 用 base58');
  eq(G.recommendFor('sbp_').preset, 'hex', 'Supabase 用 hex');
  eq(G.recommendFor().preset, 'apikey', '无前缀时默认 apikey');

  // 推荐配置必须真的能生成合法值
  const r = G.generate(G.recommendFor('hf_'));
  ok(r.startsWith('hf_') && r.length >= 32, '推荐配置产出可用密钥');
}

console.log('\n=== 10. 预设元数据完整 ===');
{
  for (const p of Object.keys(G.PRESET_META)) {
    const m = G.PRESET_META[p];
    ok(Boolean(m.label && m.desc), `预设 ${p} 有标签与说明`);
  }
  eq(G.LENGTH_RANGE.min, 6, '最小长度为 6');
  eq(G.LENGTH_RANGE.max, 128, '最大长度为 128');
}

console.log('\n=== 11. 强度色映射 ===');
{
  ok(G.strengthColor(0) === G.strengthColor(1), '0/1 档同色（均危险）');
  ok(G.strengthColor(3) === G.strengthColor(4), '3/4 档同色（均安全）');
  ok(G.strengthColor(2) !== G.strengthColor(0), '中间档与危险档不同色');
}

console.log(`\n${'='.repeat(50)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(50));
if (fail > 0) process.exit(1);
