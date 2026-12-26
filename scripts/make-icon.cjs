/**
 * Local Archive 品牌图标：坐标缎带。
 * 连续缎带表示「拾取 → 归档 → 再次检索」的路径；钴蓝竖笔是当前录入坐标，
 * 黄铜点是被保存的位置。深海蓝黑底与暖纸形成长期阅读所需的低眩光对比。
 * 32px 以上使用完整材质；16–24px 提高笔画对比；托盘使用透明底版本。
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const buildDir = path.join(root, 'build');
fs.mkdirSync(buildDir, { recursive: true });

const C = {
  ink: '#090e15',
  inkMid: '#131c26',
  inkLift: '#263647',
  rim: '#91a2b7',
  cobalt: '#4c67e8',
  cobaltLight: '#7188f6',
  cobaltDeep: '#243cbb',
  paper: '#fbf5e9',
  paperLight: '#fffaf1',
  paperShade: '#dccdb8',
  brass: '#d2a160',
  brassLight: '#f3d8a5',
  brassDeep: '#a66e32',
};

// 用户选定的缎带轮廓。只调色与材质，不改变造型和比例。
const RIBBON = 'M64 82c0-14 11-25 25-25h52c22 0 35 25 22 43l-45 63c-9 12-2 29 14 29h38c14 0 25 11 25 25';
const OFFSET = 'translate(-2 -8)';

function defs() {
  return `<defs>
    <radialGradient id="tile" gradientUnits="userSpaceOnUse" cx="70" cy="44" r="252">
      <stop offset="0" stop-color="${C.inkLift}"/>
      <stop offset="0.48" stop-color="${C.inkMid}"/>
      <stop offset="1" stop-color="${C.ink}"/>
    </radialGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${C.rim}" stop-opacity="0.34"/>
      <stop offset="0.55" stop-color="${C.rim}" stop-opacity="0.08"/>
      <stop offset="1" stop-color="${C.rim}" stop-opacity="0.16"/>
    </linearGradient>
    <linearGradient id="cobalt" gradientUnits="userSpaceOnUse" x1="94" y1="50" x2="94" y2="205">
      <stop offset="0" stop-color="${C.cobaltLight}"/>
      <stop offset="0.42" stop-color="${C.cobalt}"/>
      <stop offset="1" stop-color="${C.cobaltDeep}"/>
    </linearGradient>
    <linearGradient id="paper" gradientUnits="userSpaceOnUse" x1="58" y1="48" x2="202" y2="212">
      <stop offset="0" stop-color="${C.paperLight}"/>
      <stop offset="0.56" stop-color="${C.paper}"/>
      <stop offset="1" stop-color="${C.paperShade}"/>
    </linearGradient>
    <radialGradient id="brass" gradientUnits="userSpaceOnUse" cx="173" cy="90" r="16">
      <stop offset="0" stop-color="${C.brassLight}"/>
      <stop offset="0.56" stop-color="${C.brass}"/>
      <stop offset="1" stop-color="${C.brassDeep}"/>
    </radialGradient>
  </defs>`;
}

function ribbonMark({ rich, paper, cobalt, brass, outline = false }) {
  const shadow = rich
    ? `<path d="${RIBBON}" transform="${OFFSET}" fill="none" stroke="#02060b" stroke-opacity="0.5" stroke-width="34" stroke-linecap="round"/>`
    : '';
  const edge = outline
    ? `<path d="${RIBBON}" transform="${OFFSET}" fill="none" stroke="#060b11" stroke-width="42" stroke-linecap="round"/>`
    : '';
  return `${edge}${shadow}
    <path d="${RIBBON}" transform="${OFFSET}" fill="none" stroke="${paper}" stroke-width="30" stroke-linecap="round"/>
    <rect x="84" y="54" width="20" height="147" rx="10" transform="${OFFSET}" fill="${cobalt}"/>
    <circle cx="177" cy="95" r="9" transform="${OFFSET}" fill="${brass}" stroke="#0a1017" stroke-opacity="0.28" stroke-width="2"/>`;
}

function detailedIcon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
    ${defs()}
    <rect x="16" y="16" width="224" height="224" rx="56" fill="url(#tile)"/>
    <rect x="16.75" y="16.75" width="222.5" height="222.5" rx="55.25" fill="none" stroke="url(#rim)" stroke-width="1.5"/>
    ${ribbonMark({ rich: true, paper: 'url(#paper)', cobalt: 'url(#cobalt)', brass: 'url(#brass)' })}
  </svg>`;
}

function compactIcon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
    <rect x="16" y="16" width="224" height="224" rx="56" fill="${C.inkMid}"/>
    <rect x="16.75" y="16.75" width="222.5" height="222.5" rx="55.25" fill="none" stroke="${C.rim}" stroke-opacity="0.24" stroke-width="2"/>
    <path d="${RIBBON}" transform="${OFFSET}" fill="none" stroke="${C.paper}" stroke-width="34" stroke-linecap="round"/>
    <rect x="82" y="51" width="24" height="153" rx="12" transform="${OFFSET}" fill="${C.cobalt}"/>
    <circle cx="177" cy="95" r="11" transform="${OFFSET}" fill="${C.brassLight}"/>
  </svg>`;
}

function trayGlyph(rich) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
    ${rich ? defs() : ''}
    ${ribbonMark({
      rich,
      paper: rich ? 'url(#paper)' : C.paper,
      cobalt: rich ? 'url(#cobalt)' : C.cobalt,
      brass: rich ? 'url(#brass)' : C.brassLight,
      outline: true,
    })}
  </svg>`;
}

function encodeICO(items) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(items.length, 4);
  const entries = [];
  let offset = 6 + items.length * 16;
  for (const { size, data } of items) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...items.map((item) => item.data)]);
}

async function render(svg, size) {
  return sharp(Buffer.from(svg), { density: 900 })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

async function main() {
  const appSizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
  const appItems = [];
  for (const size of appSizes) {
    appItems.push({ size, data: await render(size <= 24 ? compactIcon() : detailedIcon(), size) });
  }
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), encodeICO(appItems));
  fs.writeFileSync(path.join(buildDir, 'icon.png'), appItems.at(-1).data);

  const traySizes = [16, 20, 24, 32, 40, 48, 64];
  const trayItems = [];
  for (const size of traySizes) {
    const data = await render(trayGlyph(size >= 32), size);
    trayItems.push({ size, data });
    fs.writeFileSync(path.join(buildDir, `tray-${size}.png`), data);
  }
  fs.writeFileSync(path.join(buildDir, 'tray.ico'), encodeICO(trayItems));
  fs.writeFileSync(path.join(buildDir, 'tray.png'), trayItems[0].data);
  fs.writeFileSync(path.join(buildDir, 'tray@2x.png'), trayItems.find((item) => item.size === 32).data);
  fs.copyFileSync(path.join(buildDir, 'icon.png'), path.join(root, 'src/renderer/src/assets/icon.png'));
  console.log('[icon] Local Archive 坐标缎带已生成：build/icon.ico + 透明托盘 + renderer asset');
}

main().catch((error) => {
  console.error('[icon] generation failed:', error);
  process.exit(1);
});
