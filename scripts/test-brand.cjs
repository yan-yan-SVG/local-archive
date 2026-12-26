/** 品牌一致性回归：名称、图标、安装身份与数据迁移必须同步。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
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
function hash(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

console.log('\n=== 1. 品牌名称与安装身份 ===');
const pkg = JSON.parse(read('package.json'));
const builder = read('electron-builder.yml');
const { BRAND } = require(path.join(root, 'dist-test/brand/shared/brand.js'));
ok(pkg.name === 'local-archive', `包名：${pkg.name}`);
ok(pkg.productName === 'Local Archive', `产品名：${pkg.productName}`);
ok(pkg.version === '1.1.0', `版本：${pkg.version}`);
ok(BRAND.version === pkg.version, 'UI 版本号与 package.json 同源');
ok(BRAND.name === pkg.productName, '共享品牌名与 productName 同源');
ok(builder.includes('appId: com.localarchive.app'), '安装包 appId 已同步');
ok(builder.includes('productName: Local Archive'), '安装包产品名已同步');
ok(builder.includes('executableName: LocalArchive'), '可执行文件名已同步');
ok(builder.includes('shortcutName: Local Archive'), '开始菜单快捷方式已同步');

console.log('\n=== 2. 界面、主进程与测试脚本均已换名 ===');
const oldBrand = /(资源库|Resource Vault|ResourceVault|com\.resourcevault|拾藏|Shicang|shicang)/i;
const runtimeFiles = [
  'src/main/index.ts',
  'src/main/metadata.ts',
  'src/renderer/index.html',
  'src/renderer/quick.html',
  'src/renderer/settings.html',
  'src/renderer/src/App.tsx',
  'src/renderer/src/QuickApp.tsx',
  'src/renderer/src/SettingsApp.tsx',
  'src/renderer/src/components/BootSkeleton.tsx',
  'src/renderer/src/components/BrandMark.tsx',
  'scripts/smoke.cjs',
];
for (const file of runtimeFiles) {
  ok(!oldBrand.test(read(file)), `${file} 不含旧品牌字样`);
}
ok(read('src/renderer/index.html').includes('Local Archive'), '主窗口 HTML 标题已换名');
ok(read('src/renderer/src/components/BrandMark.tsx').includes("from '@shared/brand'"), '界面品牌来自共享常量');
ok(read('src/renderer/src/SettingsApp.tsx').includes('BRAND.version'), '设置页版本号来自共享常量');
ok(read('src/main/metadata.ts').includes('BRAND.version'), '抓取协议版本来自共享常量');

console.log('\n=== 3. 图标资源同步 ===');
const ico = path.join(root, 'build/icon.ico');
const png = path.join(root, 'build/icon.png');
const asset = path.join(root, 'src/renderer/src/assets/icon.png');
ok(fs.existsSync(ico) && fs.existsSync(png), '安装图标与渲染图标存在');
ok(fs.existsSync(asset) && hash(png) === hash(asset), '主进程与界面使用同一张品牌图标');
const icoHeader = fs.readFileSync(ico);
ok(icoHeader.readUInt16LE(0) === 0 && icoHeader.readUInt16LE(2) === 1, 'ICO 文件头合法');
ok(icoHeader.readUInt16LE(4) >= 9, `ICO 包含多尺寸（${icoHeader.readUInt16LE(4)} 档）`);

console.log('\n=== 4. 旧数据目录自动迁移 ===');
const { migrateLegacyUserData } = require(path.join(root, 'dist-test/brand/main/user-data-migration.js'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'local-archive-brand-test-'));
try {
  const appData = path.join(temp, 'appdata');
  const legacy = path.join(appData, '拾藏');
  const target = path.join(appData, 'Local Archive');
  fs.mkdirSync(path.join(legacy, 'backups'), { recursive: true });
  fs.writeFileSync(path.join(legacy, 'vault-data.json'), '{"version":2,"resources":[]}');
  fs.writeFileSync(path.join(legacy, 'vault-data.json.bak'), '{"version":2,"resources":[]}');
  fs.writeFileSync(path.join(legacy, 'notify-state.json'), '{"sent":{},"lastCheck":""}');
  fs.writeFileSync(path.join(legacy, 'Local State'), '{"os_crypt":{"encrypted_key":"legacy-key"}}');
  fs.writeFileSync(path.join(legacy, 'backups', 'b1.json'), 'backup');

  const first = migrateLegacyUserData({
    appDataPath: appData,
    targetPath: target,
    legacyNames: ['拾藏', '资源库 Resource Vault', 'resource-vault'],
    explicitUserDataPath: false,
  });
  ok(first.migratedFrom === legacy, '识别到旧品牌数据目录');
  ok(first.copiedFiles.includes('vault-data.json'), '复制主数据文件');
  ok(first.copiedFiles.includes('vault-data.json.bak'), '复制数据回退文件');
  ok(first.copiedFiles.includes('Local State'), '复制 safeStorage 加密密钥文件');
  ok(first.copiedFiles.includes('backups/'), '复制备份目录');
  ok(fs.existsSync(path.join(target, 'vault-data.json')), '新目录已有主数据文件');
  ok(
    fs.readFileSync(path.join(target, 'Local State'), 'utf8') ===
      fs.readFileSync(path.join(legacy, 'Local State'), 'utf8'),
    '加密密钥内容随数据一起迁移',
  );
  ok(fs.existsSync(path.join(legacy, 'vault-data.json')), '旧目录保留，便于人工回退');

  const second = migrateLegacyUserData({
    appDataPath: appData,
    targetPath: target,
    legacyNames: ['拾藏', '资源库 Resource Vault', 'resource-vault'],
    explicitUserDataPath: false,
  });
  ok(second.migratedFrom === null, '目标已有数据时不会重复覆盖');

  const explicitTarget = path.join(appData, 'explicit');
  const skipped = migrateLegacyUserData({
    appDataPath: appData,
    targetPath: explicitTarget,
    legacyNames: ['拾藏', '资源库 Resource Vault', 'resource-vault'],
    explicitUserDataPath: true,
  });
  ok(skipped.migratedFrom === null && !fs.existsSync(explicitTarget), '隔离测试目录不触发真实迁移');

  const oldestAppData = path.join(temp, 'oldest-appdata');
  const oldestLegacy = path.join(oldestAppData, '资源库 Resource Vault');
  const oldestTarget = path.join(oldestAppData, 'Local Archive');
  fs.mkdirSync(oldestLegacy, { recursive: true });
  fs.writeFileSync(path.join(oldestLegacy, 'vault-data.json'), '{"version":2,"resources":[]}');
  const oldest = migrateLegacyUserData({
    appDataPath: oldestAppData,
    targetPath: oldestTarget,
    legacyNames: ['拾藏', '资源库 Resource Vault', 'resource-vault'],
    explicitUserDataPath: false,
  });
  ok(oldest.migratedFrom === oldestLegacy, '无中文品牌目录时仍能回退到更早的数据目录');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

console.log(`\n${'='.repeat(50)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log('='.repeat(50));
process.exit(fail === 0 ? 0 : 1);
