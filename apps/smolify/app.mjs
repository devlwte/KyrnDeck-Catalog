import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const maxBytes = 40 * 1024 * 1024;
const maxPixels = 40_000_000;
const advancedPngPixels = 12_000_000;
const formats = new Set(['lossless', 'png', 'jpeg', 'webp']);
const compression = new Map([
  ['fast', { png: 3, webp: 1, jpeg: false }],
  ['balanced', { png: 6, webp: 4, jpeg: true }],
  ['maximum', { png: 9, webp: 6, jpeg: true }],
]);

async function optimizePng(input, metadata) {
  const { width, height, depth, pages, orientation } = metadata;
  if (depth !== 'uchar' || pages > 1 || width * height > advancedPngPixels) return null;
  const source = sharp(input, { limitInputPixels: advancedPngPixels });
  const options = { compressionLevel: 9 };
  const candidates = [
    ['Filtro adaptativo', () => source.clone().keepMetadata().png({ ...options, adaptiveFiltering: true }).toBuffer()],
    ['Filtro fijo', () => source.clone().keepMetadata().png(options).toBuffer()],
    ['Paleta exacta', () => source.clone().keepMetadata().png({
      ...options, palette: true, effort: 10, dither: 0,
    }).toBuffer()],
    ['Paso por WebP', async () => {
      const intermediate = await source.clone().keepMetadata().webp({
        lossless: true, exact: true, effort: 6,
      }).toBuffer();
      return sharp(intermediate, { limitInputPixels: advancedPngPixels })
        .keepMetadata().png({ ...options, adaptiveFiltering: true }).toBuffer();
    }],
  ];

  let originalPixels;
  let best;
  for (const [method, encode] of candidates) {
    try {
      const data = await encode();
      if (data.length >= (best?.data.length ?? input.length)) continue;
      const candidate = sharp(data, { limitInputPixels: advancedPngPixels });
      const info = await candidate.metadata();
      if (info.format !== 'png' || info.width !== width || info.height !== height ||
          (info.orientation ?? 1) !== (orientation ?? 1) ||
          (metadata.icc && !metadata.icc.equals(info.icc ?? Buffer.alloc(0)))) continue;
      originalPixels ??= await source.clone().toColourspace('srgb').ensureAlpha().raw().toBuffer();
      const pixels = await candidate.toColourspace('srgb').ensureAlpha().raw().toBuffer();
      if (pixels.equals(originalPixels)) best = { data, info, method };
    } catch {
      // An unavailable encoding does not prevent trying the remaining candidates.
    }
  }
  return best;
}

async function processImage(request, response) {
  const { format, quality, maximum, effort = 'balanced', advanced = '0' } = request.query;
  const settings = compression.get(effort);
  const limit = Number(maximum);
  const level = Number(quality);
  if (!formats.has(format) || !settings || !['0', '1'].includes(advanced) ||
      (advanced === '1' && format !== 'lossless') || !Number.isInteger(limit) || limit < 0 || limit > 8192 ||
      !Number.isInteger(level) || level < 5 || level > 100 ||
      request.get('Content-Type') !== 'application/octet-stream') {
    response.status(400).end();
    return;
  }

  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > maxBytes) {
        response.status(413).end();
        request.resume();
        return;
      }
      chunks.push(chunk);
    }
    const input = Buffer.concat(chunks, size);
    const image = sharp(input, { limitInputPixels: maxPixels });
    const metadata = await image.metadata();
    if (!['jpeg', 'png', 'webp', 'heif', 'gif'].includes(metadata.format)) {
      response.status(415).end();
      return;
    }
    if (format === 'lossless' && advanced === '1' && metadata.format === 'png') {
      const best = await optimizePng(input, metadata);
      if (!best) {
        response.status(204).end();
        return;
      }
      response.set('Cache-Control', 'no-store');
      response.set('X-Smolify-Width', String(best.info.width));
      response.set('X-Smolify-Height', String(best.info.height));
      response.set('X-Smolify-Method', encodeURIComponent(best.method));
      response.type('image/png').send(best.data);
      return;
    }

    let output = format;
    if (format === 'lossless') {
      if (metadata.pages > 1 || metadata.depth !== 'uchar' ||
          Math.max(metadata.width, metadata.height) > 8192) {
        response.status(204).end();
        return;
      }
      output = metadata.format === 'png' ? 'png' : 'webp';
      image.keepMetadata();
    } else {
      image.autoOrient().resize({
        width: limit || 8192, height: limit || 8192, fit: 'inside', withoutEnlargement: true,
      });
    }

    if (output === 'png') image.png({ compressionLevel: settings.png, adaptiveFiltering: effort !== 'fast' });
    if (output === 'webp') {
      const lossless = format === 'lossless';
      image.webp({ quality: lossless ? 100 : level, lossless, exact: lossless, effort: settings.webp });
    }
    if (output === 'jpeg') {
      image.flatten({ background: '#ffffff' }).jpeg({
        quality: level, mozjpeg: settings.jpeg, trellisQuantisation: effort === 'maximum',
      });
    }
    const { data, info } = await image.toBuffer({ resolveWithObject: true });
    if (format === 'lossless' && data.length >= size) {
      response.status(204).end();
      return;
    }
    response.set('Cache-Control', 'no-store');
    response.set('X-Smolify-Width', String(info.width));
    response.set('X-Smolify-Height', String(info.height));
    response.type('image/' + output).send(data);
  } catch {
    if (!response.destroyed) response.status(422).end();
  }
}

const files = [
  ['/', 'html', new URL('./index.html', import.meta.url)],
  ['/studio.css', 'css', new URL('./studio.css', import.meta.url)],
  ['/studio.js', 'text/javascript', new URL('./studio.js', import.meta.url)],
  ['/imaging.mjs', 'text/javascript', new URL('./imaging.mjs', import.meta.url)],
  ['/icon.png', 'png', new URL('./icon.png', import.meta.url)],
];

export default async function createRoutes() {
  const routes = await Promise.all(files.map(async ([path, type, url]) => {
    const body = await readFile(url);
    return {
      method: 'get',
      path,
      handler(_request, response) {
        response.set('Cache-Control', 'no-store');
        response.set('X-Content-Type-Options', 'nosniff');
        response.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'");
        response.type(type).send(body);
      },
    };
  }));
  return [...routes, { method: 'post', path: '/process', handler: processImage }];
}
