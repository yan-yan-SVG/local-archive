/**
 * postinstall：electron-builder 需要一个有效的 icon 文件。
 * 若缺失则自动生成，避免新手用户首次打包就报错。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ico = path.join(root, 'build', 'icon.ico');

if (!fs.existsSync(ico)) {
  try {
    execFileSync(process.execPath, [path.join(root, 'scripts', 'make-icon.cjs')], {
      stdio: 'inherit',
    });
  } catch (e) {
    console.warn('[postinstall] 图标自动生成失败，打包前请手动执行 npm run icon', e.message);
  }
} else {
  console.log('[postinstall] 图标已存在，跳过生成');
}
