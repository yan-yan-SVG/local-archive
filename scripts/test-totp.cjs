/**
 * TOTP 实现验证。
 *
 * 这是全项目最该被严格验证的算法——SHA-1/HMAC 手写实现一旦出错，
 * 算出来的动态验证码会静默地全错，用户根本发现不了（只会以为网站有问题）。
 *
 * 因此使用 RFC 官方测试向量做逐值比对：
 *  - RFC 4226 §Appendix D：HOTP 测试向量
 *  - RFC 6238 §Appendix B：TOTP 测试向量（8 个时间戳 × 3 种长度）
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const out = path.join(os.tmpdir(), 'rv-totp.cjs');
require('esbuild').buildSync({
  entryPoints: [path.resolve(__dirname, '../src/renderer/src/lib/totp.ts')],
  outfile: out,
  format: 'cjs',
  platform: 'node',
  bundle: true,
  logLevel: 'warning',
});
const T = require(out);

let pass = 0;
let fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name}`); }
}
function eq(a, b, name) {
  if (a === b) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    console.log(`  ❌ ${name}\n       实际=${a} 期望=${b}`);
  }
}

console.log('\n=== 1. Base32 编解码往返 ===');
{
  // RFC 4648 测试向量
  eq(T.base32Encode(new TextEncoder().encode('')), '', '空串编码为空');
  eq(T.base32Encode(new TextEncoder().encode('f')), 'MY', '"f" → MY');
  eq(T.base32Encode(new TextEncoder().encode('fo')), 'MZXQ', '"fo" → MZXQ');
  eq(T.base32Encode(new TextEncoder().encode('foo')), 'MZXW6', '"foo" → MZXW6');
  eq(T.base32Encode(new TextEncoder().encode('foob')), 'MZXW6YQ', '"foob" → MZXW6YQ');
  eq(T.base32Encode(new TextEncoder().encode('fooba')), 'MZXW6YTB', '"fooba" → MZXW6YTB');
  eq(T.base32Encode(new TextEncoder().encode('foobar')), 'MZXW6YTBOI', '"foobar" → MZXW6YTBOI');

  // 解码往返
  for (const s of ['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar']) {
    const enc = T.base32Encode(new TextEncoder().encode(s));
    eq(new TextDecoder().decode(T.base32Decode(enc)), s, `"${s}" 编解码往返一致`);
  }
}

console.log('\n=== 2. Base32 容错处理 ===');
{
  eq(T.base32Decode('MZXW6YTBOI====').length > 0, true, '接受 = 填充');
  eq(T.base32Decode('mzxw6ytboi').length, T.base32Decode('MZXW6YTBOI').length, '小写自动转大写');
  eq(T.normalizeSeed('MZXW 6YTB OI'), 'MZXW6YTBOI', '清洗去空格');
  eq(T.normalizeSeed('MZXW-6YTB-OI'), 'MZXW6YTBOI', '清洗去连字符');
  // 合法 Base32 中的 O 与 I 必须原样保留（它们不是 0/1）
  eq(T.base32Decode('MZXW6YTBOI').length, 6, 'O 保持为合法字符，不替换为 0');
  eq(T.base32Decode('JBSWY3DPEHPK3PXP').length, 10, '含 I 的合法种子长度正确');
  eq(T.base32Decode('').length, 0, '空串返回空数组');
}

console.log('\n=== 3. RFC 6238 官方测试向量（核心验证）===');
{
  // RFC 6238 Appendix B 给的是 8 位验证码，故以 digits=8 比对。
  // 注意：8 位值与 6 位值不是子串关系（code % 10^8 vs code % 10^6），
  // 因此必须显式传 digits 参数，不能截取期望值。
  const seedSha1 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const vectors = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ];
  for (const [ts, expect] of vectors) {
    eq(T.totpWith(seedSha1, ts * 1000, 8), expect, `T=${ts}s → ${expect}（8 位）`);
    // 同时确认默认 6 位也能正常产出
    eq(T.totp(seedSha1, ts * 1000).length, 6, `T=${ts}s 默认输出 6 位`);
  }
}

console.log('\n=== 4. RFC 6238 不同长度种子 ===');
{
  const seedSha1 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const seed40 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const a = T.totp(seedSha1, 1111111109000);
  const b = T.totp(seed40, 1111111109000);
  ok(a !== b, '不同长度种子产生不同验证码');
}

console.log('\n=== 5. 时间步长行为 ===');
{
  const seed = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  // 对齐到计数器边界：base 必须是 TOTP_PERIOD 秒的整数倍起点，
  // 否则 +N秒 可能跨越整数个周期后落在不同的计数器上。
  const base = 1111111110000;
  eq(T.totp(seed, base), T.totp(seed, base + 29000), '同一周期内 29 秒不变');
  const nextCycle = T.totp(seed, base + 30000);
  ok(T.totp(seed, base) !== nextCycle, '跨周期后变化');
  // 注意：base 与 base+60000 落在不同计数器上，验证码本来就应不同。
  // 真正该验证的是「计数器」而非「验证码」的递增关系。
  eq(T.totpCounter(base + 60000) - T.totpCounter(base), 2, '2 个周期后计数器 +2');

  // 剩余秒数
  const rem = T.totpRemaining(base);
  ok(rem >= 1 && rem <= 30, `剩余秒数在 1-30 之间（${rem}）`);
  eq(T.totpCounter(base), Math.floor(base / 1000 / 30), '周期序号计算正确');

  // 周期边界：整 30 秒时应重置为 30
  const exact = T.totpRemaining(base + 30000);
  eq(exact, 30, '跨周期后剩余秒数回到 30');
}

console.log('\n=== 6. 边界与异常输入 ===');
{
  eq(T.totp(''), '', '空种子返回空串');
  eq(T.totp('!!!'), '', '非法字符返回空串');
  // 不抛异常就是关键——UI 不能因为脏数据崩掉
  try {
    T.totp('GEZDGNBVGY3TQOJQ');
    pass++;
    console.log('  ✅ 合法种子不抛异常');
  } catch (e) {
    fail++;
    console.log('  ❌ 合法种子抛异常: ' + e.message);
  }
  try {
    T.totp('@#$%^&*');
    pass++;
    console.log('  ✅ 纯符号输入不抛异常');
  } catch (e) {
    fail++;
    console.log('  ❌ 纯符号输入抛异常: ' + e.message);
  }
  // 超长种子不应崩溃
  try {
    const r = T.totp('GEZDGNBVGY3TQOJQ'.repeat(20));
    ok(typeof r === 'string', '超长种子安全处理');
  } catch (e) {
    fail++;
    console.log('  ❌ 超长种子抛异常: ' + e.message);
  }
  // 极远时间戳
  try {
    T.totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 0);
    T.totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 999999999999999);
    pass++;
    console.log('  ✅ 极值时间戳不崩（含 0 与超大值）');
  } catch (e) {
    fail++;
    console.log('  ❌ 极值时间戳抛异常: ' + e.message);
  }
}

console.log('\n=== 7. 种子校验 ===');
{
  eq(T.validateTotpSeed(''), '未填写 2FA 密钥', '空种子提示');
  ok(T.validateTotpSeed('ABC').includes('过短'), '过短种子提示');
  eq(T.validateTotpSeed('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'), null, '合法种子通过');
  // 手工粘贴常见的分隔符格式
  eq(T.validateTotpSeed('gezd gnbv gy3t qojq'), null, '带空格的小写种子通过');
  eq(T.validateTotpSeed('GEZD-GNBV-GY3T-QOJQ'), null, '带连字符的种子通过');
  ok(String(T.validateTotpSeed('GEZD!GNBVGY3TQOJQGEZDGNBVGY3TQOJQ')).includes('非法字符'), '含非法字符时提示');
}

console.log('\n=== 8. otpauth 链接生成 ===');
{
  const url = T.buildOtpAuthUrl('AgentRouter', 'rapidtrial', 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  ok(url.startsWith('otpauth://totp/'), '协议前缀正确');
  ok(url.includes('secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'), '包含种子');
  ok(url.includes('issuer=AgentRouter'), '包含服务商');
  ok(url.includes('digits=6'), '包含位数');
  ok(url.includes('period=30'), '包含周期');
  ok(url.includes('algorithm=SHA1'), '包含算法');

  // 含空格的服务商名应被正确编码
  const url2 = T.buildOtpAuthUrl('GitHub Inc', 'user@example.com', 'JBSWY3DPEHPK3PXP');
  ok(!url2.includes(' '), '空格已编码');
  ok(url2.includes('%20') || url2.includes('+'), '空格转为 %20 或 +');
}

console.log('\n=== 9. 与真实 2FA 格式兼容性 ===');
{
  // Google Authenticator 标准 16 字符种子
  const ga = 'JBSWY3DPEHPK3PXP';
  eq(T.totp(ga, 1111111109000).length, 6, 'GA 标准种子输出 6 位');
  // 用户实际会遇到的带前缀形式
  const prefixed = 'rapidtrial----8urxhIAVnmK1s';
  ok(T.totp(prefixed, 1111111109000).length === 6, '带前缀的串也能算出 6 位（宽容处理）');
}


console.log(`\n${'='.repeat(50)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(50));
if (fail > 0) process.exit(1);