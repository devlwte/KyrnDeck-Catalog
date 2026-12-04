export const formats = {
  'image/webp': { label: 'WebP', ext: 'webp' },
  'image/jpeg': { label: 'JPEG', ext: 'jpg' },
  'image/png': { label: 'PNG', ext: 'png' },
};

export function filename(original, type) {
  const basename = original.replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\p{C}]/gu, '-')
    .replace(/^[. ]+|[. ]+$/g, '').slice(0, 120) || 'Imagen';
  return basename + '-smolify.' + formats[type].ext;
}
