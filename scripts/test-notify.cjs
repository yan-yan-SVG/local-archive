/**
 * 到期提醒的计算规则测试。
 *
 * 这段逻辑的失败方式是「静默的」：去重键写错 → 每天重复弹同一件事；
 * 过期豁免写错 → 一个两年前的旧记录天天提醒，用户只能把通知关掉。
 * 两种都不会报错，只会让功能变成负资产，所以逐条钉住。
 *
 * 用法：node scripts/test-notify.cjs
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const srcPath = path.resolve(__dirname, '../src/main/notify.ts');
require('esbuild').buildSync({
  entryPoints: [srcPath],
  outfile: path.join(os.tmpdir(), 'rv-notify.cjs'),
  format: 'cjs',
  platform: 'node',
  bundle: true,
  logLevel: 'warning',
});
const N = require(path.join(os.tmpdir(), 'rv-notify.cjs'));
const { dayKey, nextCheckAt, pruneRecord, collectPending, STALE_EXPIRED_DAYS } = N;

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

/** 本地时间构造时间戳（测试里所有时间都必须是本地时间，否则跨时区会飘） */
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();

function alert(id, level, daysLeft, title = `订阅 ${id}`) {
  return { id, title, level, daysLeft };
}

console.log('\n=== 1. dayKey：必须是本地日期 ===');
{
  ok(dayKey(at(2026, 1, 5, 23, 30)) === '2026-01-05', '深夜的时间仍算当天');
  ok(dayKey(at(2026, 1, 6, 0, 30)) === '2026-01-06', '凌晨的时间算新的一天');
  ok(dayKey(at(2026, 12, 31, 12)) === '2026-12-31', '月份与日期补零');
  const src = fs.readFileSync(srcPath, 'utf8');
  // toISOString 是 UTC：东八区凌晨 0:30 会被算成前一天，去重就废了。
  // 只查代码部分 —— 注释里正是用「不要用 toISOString」来说明原因的，全文匹配会误判。
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok(!/toISOString/.test(codeOnly), '不使用 toISOString（UTC 会跨时区错一天）');
}

console.log('\n=== 2. nextCheckAt：下一个整点 ===');
{
  const nine = at(2026, 3, 10, 9);
  ok(nextCheckAt(at(2026, 3, 10, 8, 0), 9) === nine, '当天还没到点 → 排到今天');
  ok(nextCheckAt(at(2026, 3, 10, 10, 0), 9) === at(2026, 3, 11, 9), '当天已过点 → 顺延到明天');
  ok(nextCheckAt(nine, 9) === at(2026, 3, 11, 9), '正好到点 → 排到明天（避免立刻重跑）');
  ok(
    nextCheckAt(at(2026, 3, 10, 8, 59), 9) === nine,
    '差一分钟也算今天',
  );
  const clamped = nextCheckAt(at(2026, 3, 10, 8, 30), 99);
  const maxAt = new Date(clamped);
  ok(maxAt.getHours() === 23 && maxAt.getMinutes() === 0, '小时越界夹到 23');
  ok(nextCheckAt(at(2026, 3, 10, 8, 30), -5) === at(2026, 3, 11, 0), '负数小时夹到 0 并顺延');
  const t = new Date(nextCheckAt(at(2026, 3, 10, 8, 30), 9));
  ok(t.getMinutes() === 0 && t.getSeconds() === 0 && t.getMilliseconds() === 0, '分秒毫秒归零');
}

console.log('\n=== 3. pruneRecord：去重记录不能无限增长 ===');
{
  const now = at(2026, 3, 20, 10);
  const day = 86400000;
  const kept = pruneRecord(
    {
      fresh: now - day,
      edge: now - N.RECORD_TTL_DAYS * day,
      old: now - (N.RECORD_TTL_DAYS * day + 1),
      broken: 'not-a-number',
    },
    now,
  );
  ok(kept.fresh === now - day, `保留 ${N.RECORD_TTL_DAYS} 天内的记录`);
  ok(kept.edge === now - N.RECORD_TTL_DAYS * day, '恰好到期的记录保留（边界不提前清）');
  ok(!('old' in kept), '超过保留期的记录被清理');
  ok(!('broken' in kept), '非数值的脏数据被清理');
}

console.log('\n=== 4. collectPending：什么时候该提醒 ===');
{
  const now = at(2026, 3, 10, 9, 30);
  const today = dayKey(now);

  ok(collectPending([], {}, now) === null, '没有任何提醒项 → 不发送');
  ok(collectPending([alert('a', 'ok', 100)], {}, now) === null, '安全期（ok）不打扰');
  ok(
    collectPending([{ id: 'a', title: 'A', level: 'none' }], {}, now) === null,
    '无到期日的记录不打扰',
  );

  const stale = alert('old', 'expired', -(STALE_EXPIRED_DAYS + 1));
  const edge = alert('edge', 'expired', -STALE_EXPIRED_DAYS);
  ok(collectPending([stale], {}, now) === null, `过期超过 ${STALE_EXPIRED_DAYS} 天不再打扰`);
  ok(collectPending([edge], {}, now) !== null, '恰好第 30 天仍提醒（边界值）');

  // 去重：同一天同等级只提醒一次；换一天、或等级变坏（实质变化）要再提醒
  const a = alert('a', 'critical', 3);
  ok(collectPending([a], {}, now) !== null, '今天没提醒过 → 发送');
  ok(
    collectPending([a], { [`a|critical|${today}`]: now }, now) === null,
    '今天已经提醒过同一条 → 跳过',
  );
  ok(
    collectPending([a], { [`a|critical|${dayKey(at(2026, 3, 9))}`]: now - 86400000 }, now) !== null,
    '昨天提醒过 → 今天重新提醒',
  );
  ok(
    collectPending([alert('a', 'expired', -1)], { [`a|critical|${today}`]: now }, now) !== null,
    '同一天等级变坏（critical → expired）要再提醒一次',
  );
  ok(
    collectPending([alert('a', 'critical', -1)], { [`a|expired|${today}`]: now }, now) !== null,
    '等级变好（expired → critical）同样视为新状态',
  );
}

console.log('\n=== 5. collectPending：文案与排序 ===');
{
  const now = at(2026, 3, 10, 9, 30);
  const pending = collectPending(
    [
      alert('w', 'warning', 21, '网盘会员'),
      alert('e', 'expired', -2, 'API 额度'),
      alert('c', 'critical', 2, '设计工具'),
      alert('w2', 'warning', 12, '音乐会员'),
    ],
    {},
    now,
  );
  ok(pending !== null, '有内容时返回待提醒对象');
  ok(
    pending.title === '1 项已过期 · 1 项 7 天内到期 · 2 项 30 天内到期',
    '标题按等级汇总数量',
    `实际 ${pending && pending.title}`,
  );
  // 最紧急的排最前：已过期 → 2 天 → 12 天
  ok(
    pending.body.startsWith('API 额度（已过期 2 天）、设计工具（还有 2 天）'),
    '正文按紧迫度排序，且带天数说明',
    `实际 ${pending && pending.body}`,
  );
  ok(pending.items.length === 4 && pending.keys.length === 4, 'keys 与条目一一对应');
  ok(
    pending.keys.every((k) => k.endsWith(`|${dayKey(now)}`)),
    '去重键带当天日期（隔天自动失效）',
  );

  const many = collectPending(
    Array.from({ length: 9 }, (_, i) => alert(`m${i}`, 'warning', i + 1)),
    {},
    now,
  );
  ok(
    many.body.endsWith('等 9 项') && many.body.split('、').length === 3,
    '正文最多列举 3 条，其余用「等 N 项」收尾',
    `实际 ${many && many.body}`,
  );
}

console.log(`\n${'='.repeat(46)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(46));
process.exit(fail === 0 ? 0 : 1);
