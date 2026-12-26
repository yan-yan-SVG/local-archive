/**
 * 备份链路回归测试。
 *
 * 重点覆盖两个曾经导致真实数据风险的问题：
 *  1. before-quit 用 async 写盘，Electron 不等待 Promise，留下 0 字节备份；
 *  2. 0 字节坏备份仍出现在备份列表里，恢复时才发现不可用。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'local-archive-backup-test-'));
let pass = 0;
let fail = 0;

function ok(cond, name, extra = '') {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    console.log(`  ❌ ${name}${extra ? ` ${extra}` : ''}`);
  }
}

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'electron') return 'electron-stub';
  return originalResolve.call(this, request, ...rest);
};
require.cache['electron-stub'] = {
  id: 'electron-stub',
  filename: 'electron-stub',
  loaded: true,
  exports: {
    app: {
      getPath(name) {
        if (name !== 'userData') throw new Error(`unexpected path request: ${name}`);
        return profile;
      },
    },
    dialog: {},
  },
};

const {
  createBackup,
  createBackupSync,
  listBackups,
  pruneBackups,
  readBackup,
} = require('../dist-test/backup.cjs');

const db = {
  version: 2,
  resources: Array.from({ length: 13 }, (_, index) => ({
    id: `r-${index}`,
    title: `资源 ${index + 1}`,
    tags: [],
  })),
  categories: [],
  tags: [],
  savedFilters: [],
  settings: { autoBackup: true, backupKeep: 3 },
};

async function main() {
  console.log('\n=== 1. 同步备份（exit 路径）===');
  const syncPath = createBackupSync(db, 10);
  const syncStat = fs.statSync(syncPath);
  ok(syncStat.isFile() && syncStat.size > 0, '退出同步备份不是 0 字节', `${syncStat.size} B`);
  ok((await readBackup(syncPath)).resources.length === 13, '同步备份可被正常读取');
  ok(
    !fs.readdirSync(path.join(profile, 'backups')).some((name) => name.endsWith('.tmp')),
    '同步备份没有遗留临时文件',
  );

  console.log('\n=== 2. 异步备份（手动备份路径）===');
  const asyncPath = await createBackup(db, 10);
  ok(fs.statSync(asyncPath).size > 0, '手动备份不是 0 字节');
  ok((await readBackup(asyncPath)).resources.length === 13, '手动备份可被正常读取');

  console.log('\n=== 3. 损坏备份过滤与清理 ===');
  const dir = path.join(profile, 'backups');
  const broken = path.join(dir, 'vault-backup-20000101-000000.json');
  fs.writeFileSync(broken, '');
  const listed = await listBackups();
  ok(!listed.some((item) => item.path === broken), '0 字节备份不出现在备份列表');
  await pruneBackups(10);
  ok(!fs.existsSync(broken), '清理流程会删除 0 字节备份');

  console.log('\n=== 4. 保留份数与有效备份 ===');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const [index, stamp] of ['20260101-000001', '20260101-000002', '20260101-000003'].entries()) {
    const file = path.join(dir, `vault-backup-${stamp}.json`);
    fs.writeFileSync(file, JSON.stringify({ ...db, marker: index }), 'utf8');
  }
  fs.writeFileSync(path.join(dir, 'vault-backup-20260101-000004.json'), '');
  await pruneBackups(2);
  const kept = fs.readdirSync(dir).sort();
  ok(kept.length === 2, '只保留指定数量的有效备份', `实际 ${kept.join(', ')}`);
  ok(kept.every((name) => fs.statSync(path.join(dir, name)).size > 0), '保留下来的备份均非空');

  console.log('\n=== 5. 退出路径静态约束 ===');
  const indexSource = fs.readFileSync(path.join(root, 'src/main/index.ts'), 'utf8');
  ok(indexSource.includes('createBackupSync'), '退出流程使用同步备份函数');
  ok(
    /app\.on\('before-quit',\s*\(\)\s*=>/.test(indexSource),
    'before-quit 不再是 async 回调',
  );
  ok(
    /app\.on\('before-quit',\s*\(\)\s*=>\s*\{[\s\S]{0,200}isQuitting\s*=\s*true/.test(indexSource),
    '退出事件会先关闭 closeToTray 分支',
  );

  console.log(`\n${'='.repeat(50)}`);
  console.log(`通过 ${pass} 项，失败 ${fail} 项`);
  console.log('='.repeat(50));
}

main()
  .catch((error) => {
    fail++;
    console.error('测试异常:', error);
  })
  .finally(() => {
    fs.rmSync(profile, { recursive: true, force: true });
    process.exit(fail === 0 ? 0 : 1);
  });
