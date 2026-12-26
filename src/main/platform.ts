/**
 * Windows 桌面集成：能力探测与原生资源。
 *
 * 把「与操作系统版本强相关」的判断集中在这里，避免散落进窗口创建逻辑：
 *  - 云母材质（Mica）：Windows 11 22H2（内部版本 22621）起才有效，旧系统调用无反应，
 *    因此必须先探测再使用，否则会得到一个「设置打开了但没有任何变化」的假开关；
 *  - 系统通知：Windows 上通知的身份由进程的 AppUserModelId 决定，
 *    它必须与开始菜单快捷方式的 AUMID 一致，否则通知会被系统丢弃或显示为 Electron；
 *  - 开机自启：由 Electron 的 setLoginItemSettings 封装注册表 Run 项；
 *  - 系统强调色：返回不含 # 的 8 位 RGBA 十六进制（如 "aabbccdd"）。
 */
import { nativeImage, systemPreferences, type NativeImage } from 'electron';
import os from 'node:os';

/** 云母材质所需的最低 Windows 内部版本号（Windows 11 22H2 = 22621） */
const MICA_MIN_BUILD = 22621;

function windowsBuildNumber(): number {
  if (process.platform !== 'win32') return 0;
  // os.release() 形如 "10.0.22631"，第三段才是内部版本号
  const build = Number(os.release().split('.')[2]);
  return Number.isFinite(build) ? build : 0;
}

/** 当前系统是否支持云母背景材质 */
export function supportsMica(): boolean {
  return process.platform === 'win32' && windowsBuildNumber() >= MICA_MIN_BUILD;
}

/**
 * 系统强调色，返回 `#RRGGBB`；取不到时返回 null。
 * 注意 getAccentColor() 返回的是 "aabbccdd" 这种不带 # 的字符串。
 */
export function getSystemAccentColor(): string | null {
  try {
    const raw = systemPreferences.getAccentColor?.();
    if (!raw || raw.length < 6) return null;
    return `#${raw.slice(0, 6).toLowerCase()}`;
  } catch {
    return null;
  }
}

/** 16x16 的红色圆点徽标（带白边，保证在深浅任务栏上都清晰）。 */
const BADGE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAACXBIWXMAAAsTAAALEwEAmpwYAAABIklEQVQ4y6VTSW7CQBD0X1ifEcSFS5SAAjyC5R0QDI9JZCWfwPAGsIebgRswkZuu0Yw1mMVWaKmkOUxVL9XtODeCiMqMAWOmgXfJyQr+VGX8MCg+nUiu1iTXAcVSkg4P4vfIdcZehoKi0YTE2weFjVcFvKOxS1JsILJj1NLkCsiHuU+i2UmIaYhWlw7zhREp2wK/yPyIbIvoSjw7uyo7i2wQjadmJiUIDOPj8aLnzCre22rIHH0IzDDpvGQDGYQQcCHgyuAfAjwzjgkEBk+00DNbp3zOPcTPZIhF44QHa2BRHhv/NsrGr/Tu77AkmYvkL0HeJtktkRpEUAl8Rp92zyhbZwb5xXlwhZ46Jj4guANYx/R9lfmOUBFLwphq9BiFW3/Pdjtr8+3KB+MAAAAASUVORK5CYII=';

let badgeCache: NativeImage | null = null;

/** 任务栏角标图标（有到期项时叠加在任务栏图标右下角） */
export function expiryBadge(): NativeImage {
  if (!badgeCache) {
    badgeCache = nativeImage.createFromDataURL(`data:image/png;base64,${BADGE_PNG_BASE64}`);
  }
  return badgeCache;
}
