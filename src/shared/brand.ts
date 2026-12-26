/** 品牌名称与身份常量的唯一来源；窗口、托盘、安装包与界面共用。 */
export const BRAND = {
  name: 'Local Archive',
  latin: 'PRIVATE INDEX',
  tagline: '让每个资源都有坐标。',
  version: '1.1.0',
  appId: 'com.localarchive.app',
  executableName: 'LocalArchive',
  backupPrefix: 'Local Archive Backup',
  legacyUserDataNames: ['拾藏', '资源库 Resource Vault', 'resource-vault'],
} as const;
