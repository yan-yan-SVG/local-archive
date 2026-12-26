import fs from 'node:fs';
import path from 'node:path';

const CORE_FILES = [
  'vault-data.json',
  'vault-data.json.bak',
  'health.json',
  'notify-state.json',
  'notify-state.json.bak',
  // safeStorage（Windows DPAPI）的解密密钥存放在 Chromium 的 Local State 中。
  // 只搬业务数据而漏掉它，会让新目录生成另一把密钥，旧凭证全部无法解密。
  'Local State',
] as const;

function copyDirectory(source: string, destination: string): void {
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyDirectory(from, to);
    else if (entry.isFile()) fs.copyFileSync(from, to);
  }
}

export interface UserDataMigrationOptions {
  appDataPath: string;
  targetPath: string;
  legacyNames: readonly string[];
  explicitUserDataPath: boolean;
}

export interface UserDataMigrationResult {
  migratedFrom: string | null;
  copiedFiles: string[];
  error: string | null;
}

/**
 * 品牌更名会让 Electron 的默认 userData 目录随之改变。
 * 只在目标目录尚无主数据文件时，从旧品牌目录复制核心 JSON、加密密钥
 * 与备份目录，不搬运 Chromium 缓存；旧目录保持原样，作为升级失败时的人工回退点。
 */
export function migrateLegacyUserData(options: UserDataMigrationOptions): UserDataMigrationResult {
  const { appDataPath, targetPath, legacyNames, explicitUserDataPath } = options;
  const result: UserDataMigrationResult = { migratedFrom: null, copiedFiles: [], error: null };
  if (explicitUserDataPath) return result;

  const targetData = path.join(targetPath, 'vault-data.json');
  if (fs.existsSync(targetData)) return result;

  for (const name of legacyNames) {
    const legacyPath = path.join(appDataPath, name);
    const legacyData = path.join(legacyPath, 'vault-data.json');
    if (!fs.existsSync(legacyData)) continue;

    try {
      fs.mkdirSync(targetPath, { recursive: true });
      for (const file of CORE_FILES) {
        const source = path.join(legacyPath, file);
        const destination = path.join(targetPath, file);
        if (!fs.existsSync(source) || fs.existsSync(destination)) continue;
        fs.copyFileSync(source, destination);
        result.copiedFiles.push(file);
      }

      const legacyBackups = path.join(legacyPath, 'backups');
      const targetBackups = path.join(targetPath, 'backups');
      if (fs.existsSync(legacyBackups) && !fs.existsSync(targetBackups)) {
        copyDirectory(legacyBackups, targetBackups);
        result.copiedFiles.push('backups/');
      }
      result.migratedFrom = legacyPath;
    } catch (error) {
      result.error = error instanceof Error ? error.message : String(error);
    }
    return result;
  }
  return result;
}
