// Desenha o anel do DeCor e grava os ícones do app em public/icons.
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const background = '#05090a';
const lit = '#8fe3d4';
const unlit = '#304b4a';

const ticks = 24;
const litTicks = 16;

/**
 * Quadrado de 512 sem transparência: o iOS arredonda os cantos sozinho. O anel
 * vai até o raio 197, dentro dos 80 % centrais (raio 204) que um ícone
 * `maskable` nunca corta.
 */
function ringSvg({ width, inner, outer }) {
  const marks = Array.from({ length: ticks }, (_, i) => {
    const color = i < litTicks ? lit : unlit;
    return `<line x1="256" y1="${256 - outer}" x2="256" y2="${256 - inner}" stroke="${color}"
      transform="rotate(${(360 / ticks) * i} 256 256)"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect width="512" height="512" fill="${background}"/>
    <g stroke-width="${width}" stroke-linecap="round">${marks.join('')}</g>
  </svg>`;
}

const icon = ringSvg({ width: 18, inner: 142, outer: 188 });
// Em 32 px as marcas finas somem: o favicon usa as mesmas, mais grossas.
const favicon = ringSvg({ width: 30, inner: 150, outer: 230 });

const iconsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons');
mkdirSync(iconsDir, { recursive: true });

for (const [svg, name, size] of [
  [icon, 'icon-180x180.png', 180],
  [icon, 'icon-192x192.png', 192],
  [icon, 'icon-512x512.png', 512],
  [favicon, 'favicon-32x32.png', 32],
]) {
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .flatten({ background })
    .png()
    .toFile(join(iconsDir, name));
}
