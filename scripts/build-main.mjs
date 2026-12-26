/**
 * 用 esbuild 打包主进程与 preload。
 * 主进程输出 CJS（Electron 兼容性最好），preload 也用 CJS（contextIsolation 要求）。
 */
import { build, context } from 'esbuild';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const watch = process.argv.includes('--watch');

/** electron 及 node 内置模块保持外部引用 */
const external = [
  'electron',
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
];

const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external,
  logLevel: 'info',
  define: {
    'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production'),
  },
};

const targets = [
  { entry: path.join(root, 'src/main/index.ts'), out: path.join(root, 'dist/main/index.js') },
  { entry: path.join(root, 'src/preload/index.ts'), out: path.join(root, 'dist/preload/index.js') },
];

async function run() {
  for (const t of targets) {
    if (watch) {
      const ctx = await context({ ...common, entryPoints: [t.entry], outfile: t.out });
      await ctx.watch();
      console.log(`[watch] ${path.basename(t.out)}`);
    } else {
      await build({ ...common, entryPoints: [t.entry], outfile: t.out });
    }
  }
  if (!watch) console.log('[build-main] 主进程与preload 构建完成');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});