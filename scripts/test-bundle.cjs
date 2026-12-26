/**
 * 账号包解析器测试。
 *
 * 用用户实际提供的数据作为主测试样本——这类来自交易/交付场景的字符串
 * 格式不统一，解析器必须能容忍多种变体。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const out = path.join(os.tmpdir(), 'rv-bundle.cjs');
require('esbuild').buildSync({
  entryPoints: [path.resolve(__dirname, '../src/renderer/src/lib/bundle.ts')],
  outfile: out,
  format: 'cjs',
  platform: 'node',
  bundle: true,
  logLevel: 'warning',
});
const B = require(out);

let pass = 0;
let fail = 0;
function ok(cond, name, extra = '') {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name}${extra ? ' ' + extra : ''}`); }
}
function eq(a, b, name) {
  ok(a === b, name, `实际=${JSON.stringify(a)} 期望=${JSON.stringify(b)}`);
}

console.log('\n=== 1. 用户真实数据（主样本）===');
{
  const pwdText = `密码：rapidtrial----8urxhIAVnmK1s----QPHWF37377PMF6PL
密码：stunningtoo----MO08Buz72tK1s----CAF27LIAQ3BADE5E
密码：dryalloy----yYzSrpzLjwK1s----O2Q2T2QPC3YZF7SJ`;

  const accs = B.parseAccountBundle(pwdText);
  eq(accs.length, 3, '解析出 3 条记录');

  eq(accs[0].username, 'rapidtrial', '第 1 条账号正确');
  eq(accs[0].password, '8urxhIAVnmK1s', '第 1 条密码正确');
  eq(accs[0].totpSecret, 'QPHWF37377PMF6PL', '第 1 条 2FA 种子正确');

  eq(accs[1].username, 'stunningtoo', '第 2 条账号正确');
  eq(accs[1].totpSecret, 'CAF27LIAQ3BADE5E', '第 2 条 2FA 种子正确');

  eq(accs[2].username, 'dryalloy', '第 3 条账号正确');
  eq(accs[2].password, 'yYzSrpzLjwK1s', '第 3 条密码正确');

  // 关键：含小写的段绝不能被误判为 TOTP 种子
  for (const a of accs) {
    ok(!/[a-z]/.test(a.totpSecret || ''), `${a.username} 的 2FA 种子不含小写`);
    ok(a.password && /[a-z]/.test(a.password), `${a.username} 的密码保留原样（含小写）`);
  }
}

console.log('\n=== 2. 余额行解析与合并 ===');
{
  const balText = `2079255138@qq.com对应的AgentRouter还有24元
2707933776@qq.com对应的AgentRouter还有9元
rapidtrial对应的AgentRouter还有31元
stunningtoo对应的AgentRouter还有9元
dryalloy对应的AgentRouter还有24元`;

  const base = B.parseAccountBundle(`密码：rapidtrial----8urxhIAVnmK1s----QPHWF37377PMF6PL
密码：stunningtoo----MO08Buz72tK1s----CAF27LIAQ3BADE5E`);
  const merged = B.mergeBalanceLines(base, balText);

  eq(merged[0].balance, 31, 'rapidtrial 余额 31');
  eq(merged[0].currency, 'CNY', 'rapidtrial 币种 CNY');
  eq(merged[1].balance, 9, 'stunningtoo 余额 9');

  // 邮箱型账号也应能被解析
  const mailOnly = B.parseAccountBundle('2079255138@qq.com 还有 24 元');
  eq(mailOnly.length, 1, '邮箱余额行解析出 1 条');
  ok(mailOnly[0].username.includes('@'), '邮箱被正确识别为账号');
}

console.log('\n=== 3. 分隔符变体 ===');
{
  const variants = [
    'user----pass----ABCDEFGHIJKLMNOP',
    'user__pass__ABCDEFGHIJKLMNOP',
    'user | pass | ABCDEFGHIJKLMNOP',
    'user----pass----ABCDEFGH IJKLMNO',
    'user\tpass\tABCDEFGHIJKLMNOP',
  ];
  for (const v of variants) {
    const r = B.parseAccountBundle(v);
    ok(r.length === 1 && r[0].username === 'user' && r[0].password === 'pass',
      `分隔符变体解析正确：${v.replace(/\t/g, '\\t').slice(0, 24)}`);
  }
}

console.log('\n=== 4. 边界输入不崩溃 ===');
{
  const cases = ['', '   ', '\n\n', '单个词', 'a----b', '----', '----abc', 'a----', 'x'.repeat(500)];
  for (const c of cases) {
    try {
      const r = B.parseAccountBundle(c);
      ok(Array.isArray(r), `输入「${c.slice(0, 16)}」安全处理（${r.length} 条）`);
    } catch (e) {
      fail++;
      console.log(`  ❌ 输入「${c.slice(0, 16)}」抛异常: ${e.message}`);
    }
  }
}

console.log('\n=== 5. 多行与空行处理 ===');
{
  const text = `a----p1----ABCDEFGHIJKLMNOP

b----p2----BCDEFGHIJKLMNOPQ

`;
  const r = B.parseAccountBundle(text);
  eq(r.length, 2, '空行被正确忽略');
  eq(r[0].username, 'a', '第 1 条账号');
  eq(r[1].username, 'b', '第 2 条账号');
}

console.log('\n=== 6. TOTP 种子识别判据 ===');
{
  // 标准 16 位 Base32 种子
  const r1 = B.parseAccountBundle('user----pw----JBSWY3DPEHPK3PXP');
  eq(r1[0].totpSecret, 'JBSWY3DPEHPK3PXP', '标准 16 位种子被识别');

  // 含小写 → 必是密码
  const r2 = B.parseAccountBundle('user----p@ssw0rd----JBSWY3DPEHPK3PXP');
  eq(r2[0].password, 'p@ssw0rd', '含小写段判为密码');
  eq(r2[0].totpSecret, 'JBSWY3DPEHPK3PXP', '后面的种子仍被正确识别');

  // 只有账号密码两段
  const r3 = B.parseAccountBundle('user----mypassword');
  eq(r3[0].username, 'user', '两段时账号正确');
  eq(r3[0].password, 'mypassword', '两段时密码正确');
  eq(r3[0].totpSecret, undefined, '两段时无种子');

  // Base32 不允许的字符（0/1/8/9）→ 不能当种子
  const r4 = B.parseAccountBundle('user----018901890189018901890189');
  ok(r4[0].totpSecret === undefined, '含 0/1/8/9 的长串不判为种子');
}

console.log('\n=== 7. 余额格式变体 ===');
{
  const cases = [
    ['user 还有 24 元', 24, 'CNY'],
    ['user 还有24块', 24, 'CNY'],
    ['user 余额 24', 24, undefined],
    ['user 还有 $9.5', 9.5, 'USD'],
    ['user 还有 9 USD', 9, 'USD'],
    ['user 还有9美元', 9, 'USD'],
    ['user 没有余额', undefined, undefined],
  ];
  for (const [line, expBal, expCur] of cases) {
    const r = B.parseAccountBundle(line);
    eq(r[0]?.balance, expBal, `「${line}」余额=${expBal}`);
    if (expCur !== undefined) eq(r[0]?.currency, expCur, `「${line}」币种=${expCur}`);
  }
}

console.log('\n=== 8. 发货格式导出（往返一致性）===');
{
  const original = `rapidtrial----8urxhIAVnmK1s----QPHWF37377PMF6PL
stunningtoo----MO08Buz72tK1s----CAF27LIAQ3BADE5E
dryalloy----yYzSrpzLjwK1s----O2Q2T2QPC3YZF7SJ`;
  const accs = B.parseAccountBundle(original);
  const exported = B.formatBundleForDelivery(accs);
  eq(exported, original, '导出内容与原始输入逐字一致');

  // 再次解析导出结果应得到相同数据
  const reparsed = B.parseAccountBundle(exported);
  eq(reparsed.length, 3, '导出后可再次解析出 3 条');
  eq(reparsed[0].totpSecret, accs[0].totpSecret, '往返后种子不变');
  eq(reparsed[2].password, accs[2].password, '往返后密码不变');

  // 缺字段时的格式
  eq(B.formatForDelivery({ username: 'u', password: 'p', ok: true, raw: '' }),
    'u----p----', '缺失种子时格式仍稳定（末尾留空）');
}

console.log('\n=== 9. ok 标志 ===');
{
  const r1 = B.parseAccountBundle('user----pass');
  ok(r1[0].ok === true, '有账号有密码 → ok');
  const r2 = B.parseAccountBundle('user');
  ok(r2[0].ok === false, '只有账号 → 非 ok');
  const r3 = B.parseAccountBundle('user----pass----JBSWY3DPEHPK3PXP');
  ok(r3[0].ok === true, '有密码与种子 → ok');
}

console.log('\n=== 10. 多行标签块 ===');
{
  const text = `账号: user@site.com
密码: mypassword
2FA: jbswy3dpehpk3pxp
余额: 24元
恢复码: ABCD-1234, EFGH-5678
服务商: AgentRouter
分类: AI 工具
标签: 主力, 备用
备注: 月付账号
网址: https://example.com

账号: second@site.com
密码: second-pass
2FA: QPHWF37377PMF6PL`;
  const r = B.parseAccountBundle(text);
  eq(r.length, 2, '空行分隔的两个标签块解析为 2 条');
  eq(r[0].username, 'user@site.com', '标签块账号正确');
  eq(r[0].password, 'mypassword', '标签块密码正确');
  eq(r[0].totpSecret, 'JBSWY3DPEHPK3PXP', '小写 2FA 种子规范为大写');
  eq(r[0].balance, 24, '标签块余额正确');
  eq(r[0].currency, 'CNY', '标签块币种正确');
  eq(r[0].recoveryCodes, 'ABCD-1234\nEFGH-5678', '恢复码保留为多行');
  eq(r[0].provider, 'AgentRouter', '服务商字段正确');
  eq(r[0].category, 'AI 工具', '分类字段正确');
  eq(r[0].tags?.join('|'), '主力|备用', '标签拆分正确');
  eq(r[0].notes, '月付账号', '备注字段正确');
  eq(r[0].url, 'https://example.com', '网址字段正确');
  eq(r[1].username, 'second@site.com', '第二个标签块账号正确');
  eq(r[1].totpSecret, 'QPHWF37377PMF6PL', '第二个标签块 2FA 正确');
}

console.log('\n=== 11. 行内标签任意顺序 ===');
{
  const r = B.parseAccountBundle('账号: rapidtrial 密码: abc123 2FA: QPHWF37377PMF6PL 余额: $9.5 服务商: AgentRouter');
  eq(r.length, 1, '行内标签解析为 1 条');
  eq(r[0].username, 'rapidtrial', '行内账号正确');
  eq(r[0].password, 'abc123', '行内密码正确');
  eq(r[0].totpSecret, 'QPHWF37377PMF6PL', '行内 2FA 正确');
  eq(r[0].balance, 9.5, '行内余额正确');
  eq(r[0].currency, 'USD', '行内币种正确');
  eq(r[0].provider, 'AgentRouter', '行内服务商正确');
}

console.log('\n=== 12. JSON（含嵌套 credential / secret）===');
{
  const text = JSON.stringify([
    {
      username: 'json@example.com',
      credential: { provider: 'OpenAI', balance: 12.5, currency: 'EUR', planName: 'Pro' },
      secret: { password: 'json-pass', totpSecret: 'JBSWY3DPEHPK3PXP' },
      tags: ['主号', '月付'],
      notes: 'JSON 备注',
      url: 'https://platform.openai.com',
    },
  ]);
  const r = B.parseAccountBundle(text);
  eq(r.length, 1, 'JSON 数组解析为 1 条');
  eq(r[0].username, 'json@example.com', 'JSON 账号正确');
  eq(r[0].password, 'json-pass', 'JSON 嵌套密码正确');
  eq(r[0].totpSecret, 'JBSWY3DPEHPK3PXP', 'JSON 嵌套 2FA 正确');
  eq(r[0].balance, 12.5, 'JSON 嵌套余额正确');
  eq(r[0].currency, 'EUR', 'JSON 嵌套币种正确');
  eq(r[0].provider, 'OpenAI', 'JSON 嵌套服务商正确');
  eq(r[0].planName, 'Pro', 'JSON 套餐字段正确');
  eq(r[0].tags?.join('|'), '主号|月付', 'JSON 标签正确');
  eq(r[0].notes, 'JSON 备注', 'JSON 备注正确');
}

console.log('\n=== 13. CSV / TSV（含引号与中文表头）===');
{
  const csv = `账号,密码,2FA,余额,币种,标签,备注
"user,1@example.com",pass123,JBSWY3DPEHPK3PXP,31,CNY,"主力,备用","含逗号, 的账号"`;
  const r = B.parseAccountBundle(csv);
  eq(r.length, 1, 'CSV 解析为 1 条');
  eq(r[0].username, 'user,1@example.com', 'CSV 引号内逗号保留');
  eq(r[0].password, 'pass123', 'CSV 密码正确');
  eq(r[0].totpSecret, 'JBSWY3DPEHPK3PXP', 'CSV 2FA 正确');
  eq(r[0].balance, 31, 'CSV 余额正确');
  eq(r[0].currency, 'CNY', 'CSV 币种正确');
  eq(r[0].tags?.join('|'), '主力|备用', 'CSV 标签正确');
  eq(r[0].notes, '含逗号, 的账号', 'CSV 引号内备注逗号保留');

  const tsv = `username\tpassword\ttotp\tbalance
b@example.com\tpw2\tBCDEFGHIJKLMNOPQ\t9`;
  const t = B.parseAccountBundle(tsv);
  eq(t.length, 1, 'TSV 解析为 1 条');
  eq(t[0].username, 'b@example.com', 'TSV 账号正确');
  eq(t[0].password, 'pw2', 'TSV 密码正确');
}

console.log('\n=== 14. otpauth 与单空格三字段 ===');
{
  const otp = B.parseAccountBundle('otpauth://totp/AgentRouter:user@example.com?secret=JBSWY3DPEHPK3PXP&issuer=AgentRouter');
  eq(otp.length, 1, 'otpauth 解析为 1 条');
  eq(otp[0].username, 'user@example.com', 'otpauth 标签中的账号正确');
  eq(otp[0].totpSecret, 'JBSWY3DPEHPK3PXP', 'otpauth secret 正确');
  eq(otp[0].provider, 'AgentRouter', 'otpauth issuer 作为服务商');
  ok(otp[0].ok, 'otpauth 记录视为可用账号');

  const spaced = B.parseAccountBundle('user@example.com mypassword JBSWY3DPEHPK3PXP');
  eq(spaced[0].username, 'user@example.com', '单空格账号正确');
  eq(spaced[0].password, 'mypassword', '单空格密码正确');
  eq(spaced[0].totpSecret, 'JBSWY3DPEHPK3PXP', '单空格 2FA 正确');

  const spacedPwd = B.parseAccountBundle('user@example.com my password JBSWY3DPEHPK3PXP');
  eq(spacedPwd[0].password, 'my password', '密码中含空格也可保留');
}

console.log('\n=== 15. 多币种与余额合并补充字段 ===');
{
  const eur = B.parseAccountBundle('user 还有 €12.5');
  eq(eur[0].currency, 'EUR', '欧元符号识别为 EUR');
  const gbp = B.parseAccountBundle('user 还有 £8');
  eq(gbp[0].currency, 'GBP', '英镑符号识别为 GBP');
  const hkd = B.parseAccountBundle('user 还有 HK$50');
  eq(hkd[0].currency, 'HKD', 'HK$ 不会误判为 USD');
  const jpy = B.parseAccountBundle('user 还有 3000 JPY');
  eq(jpy[0].currency, 'JPY', 'JPY 币种识别正确');

  const base = B.parseAccountBundle('rapidtrial----pass----QPHWF37377PMF6PL');
  const merged = B.mergeBalanceLines(base, 'rapidtrial对应的AgentRouter还有31元');
  eq(merged[0].balance, 31, '余额合并正确');
  eq(merged[0].provider, 'AgentRouter', '余额行中的服务商合并到记录');
}

console.log('\n=== 16. 无表头的多行竖线数据不被误判为 CSV ===');
{
  const text = `user | pass | ABCDEFGHIJKLMNOP
second | pass2 | BCDEFGHIJKLMNOPQ`;
  const r = B.parseAccountBundle(text);
  eq(r.length, 2, '两行无表头竖线数据解析为 2 条');
  eq(r[0].username, 'user', '第 1 条账号正确');
  eq(r[1].username, 'second', '第 2 条账号正确');
}

console.log('\n=== 17. 导入载荷映射与敏感字段 ===');
{
  const sample = `账号: alpha@example.com
密码: AlphaPass123!
2FA: JBSWY3DPEHPK3PXP
余额: 24元
恢复码: ABCD-1234, EFGH-5678
服务商: AgentRouter
分类: AI 工具
标签: 主力, 备用
备注: 月付账号
网址: https://example.com/alpha

账号: beta@example.com
密码: BetaPass456!
套餐: Plus
到期: 2026-12-31`;
  const [alpha, beta] = B.parseAccountBundle(sample);
  const payload = B.buildBatchImportPayload(alpha, { tags: '精选, 备用' });

  eq(payload.kind, 'secret', '载荷类型为 secret');
  eq(payload.source, 'import', '载荷来源标记为 import');
  eq(payload.credential.provider, 'AgentRouter', '服务商写入 credential');
  eq(payload.credential.balance, 24, '余额写入 credential');
  eq(payload.credential.currency, 'CNY', '币种写入 credential');
  eq(payload.category, 'AI 工具', '分类写入资源');
  ok(payload.tags.includes('AgentRouter'), '服务商进入检索标签');
  ok(payload.tags.includes('精选'), '用户标签进入资源');
  ok(payload.tags.includes('2FA'), '2FA 状态进入检索标签');
  eq(payload.url, 'https://example.com/alpha', '网址写入资源');
  ok(payload.notes.includes('月付账号'), '普通备注保留');
  ok(!payload.notes.includes('ABCD-1234'), '恢复码不进入明文备注');
  eq(payload.secret.recoveryCodes, 'ABCD-1234\nEFGH-5678', '恢复码进入加密 secret 载荷');
  eq(payload.secret.password, 'AlphaPass123!', '密码进入 secret 载荷');
  eq(payload.secret.totpSecret, 'JBSWY3DPEHPK3PXP', '2FA 种子进入 secret 载荷');

  const betaPayload = B.buildBatchImportPayload(beta);
  eq(betaPayload.credential.planName, 'Plus', '套餐写入 credential');
  ok(betaPayload.credential.expiresAt > 0, '到期时间写入 credential');
  const overridden = B.buildBatchImportPayload(beta, {
    provider: 'CustomProvider',
    category: '自定义分类',
    tags: '自定义',
  });
  eq(overridden.credential.provider, 'CustomProvider', '服务商可被录入选项覆盖');
  eq(overridden.category, '自定义分类', '分类可被录入选项覆盖');
}

console.log('\n=== 18. 四段式：账号 / 密码 / 密钥 / 余额 ===');
{
  const r = B.parseAccountBundle('rapidtrial----8urxhIAVnmK1s----QPHWF37377PMF6PL----31元');
  eq(r.length, 1, '四段式解析为 1 条');
  eq(r[0].username, 'rapidtrial', '四段式账号正确');
  eq(r[0].password, '8urxhIAVnmK1s', '四段式密码正确');
  eq(r[0].totpSecret, 'QPHWF37377PMF6PL', '四段式密钥正确');
  eq(r[0].balance, 31, '四段式余额正确');
  eq(r[0].currency, 'CNY', '四段式币种正确');
  eq(r[0].recoveryCodes, undefined, '余额不会被误存为恢复码');

  const bare = B.parseAccountBundle('user@site.com | pass123 | JBSWY3DPEHPK3PXP | 24');
  eq(bare[0].password, 'pass123', '裸数字余额不吞掉密码');
  eq(bare[0].balance, 24, '裸数字余额被识别');

  const noBalance = B.parseAccountBundle('user----pass123----JBSWY3DPEHPK3PXP');
  eq(noBalance[0].balance, undefined, '三段式没有余额');

  // 纯数字密码不能被当成余额
  const numPwd = B.parseAccountBundle('user----12345678----JBSWY3DPEHPK3PXP');
  eq(numPwd[0].password, '12345678', '纯数字密码保留为密码');
  eq(numPwd[0].balance, undefined, '纯数字密码没被当成余额');

  const spaced = B.parseAccountBundle('user@site.com mypassword JBSWY3DPEHPK3PXP $9.5');
  eq(spaced[0].password, 'mypassword', '空格分隔四段：密码正确');
  eq(spaced[0].totpSecret, 'JBSWY3DPEHPK3PXP', '空格分隔四段：密钥正确');
  eq(spaced[0].balance, 9.5, '空格分隔四段：余额正确');
  eq(spaced[0].currency, 'USD', '空格分隔四段：币种正确');

  const labeled = B.parseAccountBundle('账号: a@b.com\n密码: p1\n密钥: JBSWY3DPEHPK3PXP\n余额: 12元');
  eq(labeled[0].totpSecret, 'JBSWY3DPEHPK3PXP', '「密钥」标签识别为密钥');
  eq(labeled[0].balance, 12, '「余额」标签识别为余额');
}

console.log('\n=== 19. 四段式真实格式：账号 密码 sk-密钥 余额 ===');
{
  // 结构与用户实际交付文本一致，值全部为假数据
  const HEX = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const rows = `user1@example.com    mypassword1.    sk-${HEX}    300
user2@example.com    mypassword1.    sk-${HEX}    300`;
  const r = B.parseAccountBundle(rows);
  eq(r.length, 2, '四空格分隔的两行解析为 2 条');
  eq(r[0].username, 'user1@example.com', '账号正确');
  eq(r[0].password, 'mypassword1.', '密码正确');
  eq(r[0].secretKey, `sk-${HEX}`, 'sk- 密钥识别为 API Key');
  eq(r[0].totpSecret, undefined, 'API Key 不会被当成 2FA 种子');
  eq(r[0].balance, 300, '余额 300 正确');
  eq(r[1].secretKey, `sk-${HEX}`, '第 2 条密钥正确');
  ok(r[0].ok, '账号+密码+密钥视为可用记录');
  eq(r[0].issues, undefined, '无解析告警');

  const label = B.parseAccountBundle(`账号: user1@example.com
密码: mypassword1.
密钥: sk-${HEX}
余额: 300`);
  eq(label[0].secretKey, `sk-${HEX}`, '「密钥: sk-…」标签写入密钥');

  const totpLabel = B.parseAccountBundle('账号: a@b.com\n密钥: JBSWY3DPEHPK3PXP');
  eq(totpLabel[0].totpSecret, 'JBSWY3DPEHPK3PXP', '「密钥」写成 Base32 时仍归 2FA');
  eq(totpLabel[0].secretKey, undefined, 'Base32 不会被当成 API Key');

  const payload = B.buildBatchImportPayload(r[0]);
  eq(payload.secret.secretValue, `sk-${HEX}`, '密钥写入 secret.secretValue');
  eq(payload.secret.totpSecret, undefined, '未凭空生成 2FA 种子');
  eq(payload.secret.password, 'mypassword1.', '密码写入 secret.password');
  eq(payload.credential.balance, 300, '余额写入 credential');
  ok(B.formatForDelivery(r[0]).endsWith(`----sk-${HEX}`), '发货格式第三段是密钥');
}

console.log(`\n${'='.repeat(50)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(50));
if (fail > 0) process.exit(1);
