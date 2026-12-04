import { filename, formats } from './imaging.mjs';

const $ = (id) => document.getElementById(id);
const queue = [];
let nextId = 1;
let selected;
let working = false;
let cancelled = false;
let side = false;
let request;
const sourceTypes = /\.(?:jpe?g|png|webp|avif|gif)$/i;
const sourceMime = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']);
const megabyte = 1024 * 1024;
const number = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });

function bytes(size) {
  if (size < 1024) return size + ' B';
  return size < megabyte ? number.format(size / 1024) + ' KB' : number.format(size / megabyte) + ' MB';
}

function status(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}

async function processImage(file, options) {
  request = new AbortController();
  const query = new URLSearchParams({
    format: options.type.replace('image/', ''),
    quality: options.quality,
    maximum: options.maximum,
    effort: options.effort,
    advanced: options.advanced ? '1' : '0',
  });
  try {
    const response = await fetch('/process?' + query, {
      method: 'POST', body: file, signal: request.signal,
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    if (response.status === 204) return { blob: file, original: true };
    if (!response.ok) throw new Error('Sharp no pudo procesar esta imagen.');
    const blob = await response.blob();
    return {
      blob, type: blob.type,
      width: Number(response.headers.get('X-Smolify-Width')),
      height: Number(response.headers.get('X-Smolify-Height')),
      method: decodeURIComponent(response.headers.get('X-Smolify-Method') ?? ''),
    };
  } finally {
    request = undefined;
  }
}

function queueRow(item) {
  const row = document.createElement('li');
  row.className = 'item';
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'item-main';
  open.dataset.item = item.id;
  open.setAttribute('aria-pressed', item === selected);
  const thumb = document.createElement('img');
  thumb.src = item.url;
  thumb.alt = '';
  const text = document.createElement('span');
  text.textContent = item.file.name;
  text.title = item.file.name;
  const meta = document.createElement('small');
  meta.className = 'item-meta';
  meta.textContent = bytes(item.file.size) + (item.progress ? ' · ' + item.progress
    : item.result ? ' → ' + bytes(item.result.blob.size) : item.error ? ' · Error' : '');
  text.append(meta);
  open.append(thumb, text);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'item-remove';
  remove.dataset.remove = item.id;
  remove.setAttribute('aria-label', 'Quitar ' + item.file.name);
  remove.textContent = '×';
  remove.disabled = working;
  row.append(open, remove);
  return row;
}

function render() {
  const focused = document.activeElement?.dataset.item;
  $('items').replaceChildren(...queue.map(queueRow));
  if (focused) $('items').querySelector('[data-item="' + focused + '"]')?.focus({ preventScroll: true });
  $('count').textContent = queue.length + (queue.length === 1 ? ' imagen' : ' imágenes');
  $('queue-empty').hidden = queue.length > 0;
  $('empty').hidden = Boolean(selected);
  $('comparison').hidden = !selected;
  $('current-title').hidden = !selected;
  $('viewer-placeholder').hidden = Boolean(selected);
  $('current-title').textContent = selected?.file.name ?? '';

  const result = selected?.result;
  $('stage').classList.toggle('complete', Boolean(result));
  $('stage').classList.toggle('side', side);
  $('split-value').hidden = !result || side;
  $('split').setAttribute('aria-pressed', !side);
  $('side').setAttribute('aria-pressed', side);
  if (selected) {
    if ($('original').src !== selected.url) $('original').src = selected.url;
    $('original-stat').textContent = bytes(selected.file.size);
  } else $('original').removeAttribute('src');
  if (result) {
    if ($('result').src !== result.url) $('result').src = result.url;
    const reduction = (selected.file.size - result.blob.size) / selected.file.size * 100;
    const label = result.original ? 'Original conservado' : formats[result.type].label;
    $('result-stat').textContent = label + ' · ' + bytes(result.blob.size)
      + (result.width ? ' · ' + result.width + ' × ' + result.height : '')
      + (result.method ? ' · ' + result.method : '');
    $('difference').textContent = reduction === 0 ? 'Sin ahorro'
      : reduction > 0 ? '−' + number.format(reduction) + '%' : '+' + number.format(-reduction) + '%';
    $('difference').classList.toggle('growth', reduction < 0);
  } else {
    $('result').removeAttribute('src');
    $('result-stat').textContent = 'Pendiente';
    $('difference').textContent = '';
  }
  $('convert').disabled = working || !selected;
  $('batch').disabled = working || queue.length < 2;
  $('cancel').hidden = !working;
  $('clear').disabled = working || !queue.length;
  $('download').disabled = working || !result;
}

function addFiles(files) {
  let rejected = 0;
  let total = queue.reduce((sum, item) => sum + item.file.size, 0);
  for (const file of files) {
    if ((!sourceMime.has(file.type) && !sourceTypes.test(file.name)) || !file.size
      || file.size > 40 * megabyte || total + file.size > 256 * megabyte || queue.length >= 64) {
      rejected++;
      continue;
    }
    total += file.size;
    const item = { id: nextId++, file, url: URL.createObjectURL(file) };
    queue.push(item);
    selected ??= item;
  }
  status(rejected ? rejected + ' archivo(s) fuera del formato o de los límites (40 MB por imagen, 256 MB y 64 archivos por lote).' : '', rejected > 0);
  render();
}

function release(item) {
  URL.revokeObjectURL(item.url);
  if (item.result) URL.revokeObjectURL(item.result.url);
}

async function processItems(items) {
  if (working || !items.length) return;
  working = true;
  cancelled = false;
  const options = {
    type: $('format').value,
    quality: Number($('quality').value),
    maximum: Number($('maximum').value),
    effort: $('settings').elements.effort.value,
    advanced: $('format').value === 'lossless' && $('advanced').checked,
  };
  let completed = 0;
  try {
    for (const [index, item] of items.entries()) {
      item.progress = 'Procesando';
      status('Procesando ' + (index + 1) + ' de ' + items.length + ' · ' + item.file.name);
      render();
      try {
        const result = await processImage(item.file, options);
        if (item.result) URL.revokeObjectURL(item.result.url);
        item.result = { ...result, url: URL.createObjectURL(result.blob) };
        item.error = undefined;
        completed++;
      } catch (error) {
        if (!cancelled) item.error = error.message;
      } finally {
        item.progress = undefined;
      }
      if (cancelled) break;
    }
    const failed = items.length - completed;
    status(cancelled ? 'Procesamiento detenido. Puedes descargar las imágenes que ya estaban listas.'
      : failed ? completed + ' procesadas. ' + failed + ' con error. ' + items.find((item) => item.error)?.error
      : completed === 1 ? 'Imagen lista para descargar.' : completed + ' imágenes listas para descargar.', failed > 0 && !cancelled);
  } finally {
    working = false;
    render();
  }
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

$('add').addEventListener('click', () => $('files').click());
$('files').addEventListener('change', () => {
  addFiles($('files').files);
  $('files').value = '';
});
const hasFiles = (event) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
document.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  document.body.classList.add('drop-ready');
});
document.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) document.body.classList.remove('drop-ready');
});
document.addEventListener('drop', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  document.body.classList.remove('drop-ready');
  addFiles(event.dataTransfer.files);
});
$('items').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.item) {
    selected = queue.find((item) => item.id === Number(button.dataset.item));
    if (!working) status(selected?.error ?? '', Boolean(selected?.error));
    render();
  } else if (!working && button.dataset.remove) {
    const index = queue.findIndex((item) => item.id === Number(button.dataset.remove));
    if (index < 0) return;
    const [item] = queue.splice(index, 1);
    release(item);
    if (item === selected) selected = queue[index] ?? queue[index - 1];
    status('');
    render();
  }
});
$('clear').addEventListener('click', () => {
  queue.splice(0).forEach(release);
  selected = undefined;
  status('');
  render();
});
$('split').addEventListener('click', () => { side = false; render(); });
$('side').addEventListener('click', () => { side = true; render(); });
$('split-value').addEventListener('input', (event) => $('stage').style.setProperty('--split', event.target.value + '%'));

function renderControls() {
  const format = $('format').value;
  $('quality-value').value = $('quality').value;
  $('lossy').hidden = format === 'image/png' || format === 'lossless';
  $('lossless').hidden = format !== 'lossless';
  $('advanced-settings').hidden = format !== 'lossless';
  $('resize').hidden = format === 'lossless';
  $('jpeg-hint').hidden = format !== 'image/jpeg';
  for (const button of document.querySelectorAll('[data-quality]')) {
    button.setAttribute('aria-pressed', button.dataset.quality === $('quality').value);
  }
}
$('quality').addEventListener('input', renderControls);
$('format').addEventListener('change', renderControls);
for (const button of document.querySelectorAll('[data-quality]')) {
  button.addEventListener('click', () => { $('quality').value = button.dataset.quality; renderControls(); });
}
$('settings').addEventListener('submit', (event) => {
  event.preventDefault();
  if (selected) void processItems([selected]);
});
$('batch').addEventListener('click', () => void processItems([...queue]));
$('cancel').addEventListener('click', () => {
  if (!working) return;
  cancelled = true;
  request?.abort();
});
$('download').addEventListener('click', () => {
  const result = selected?.result;
  if (result) download(result.blob, result.original ? selected.file.name : filename(selected.file.name, result.type));
});

$('sample').addEventListener('click', () => {
  const canvas = document.createElement('canvas');
  canvas.width = 1440;
  canvas.height = 960;
  const context = canvas.getContext('2d');
  const sky = context.createLinearGradient(0, 0, 0, 960);
  sky.addColorStop(0, '#172d4b');
  sky.addColorStop(.52, '#976980');
  sky.addColorStop(1, '#f6a36e');
  context.fillStyle = sky;
  context.fillRect(0, 0, 1440, 960);
  context.fillStyle = '#f9cf95';
  context.beginPath();
  context.arc(1040, 430, 112, 0, Math.PI * 2);
  context.fill();
  for (const [index, color] of ['#6d5a74', '#4b465d', '#304452', '#20353d'].entries()) {
    context.fillStyle = color;
    context.beginPath();
    for (let x = 0; x <= 1440; x += 12) {
      context.lineTo(x, 570 + 82 * index + Math.sin(x / (128 - index * 12) + index) * 66
        + Math.sin(x / 24 + index) * (7 + index * 4));
    }
    context.lineTo(1440, 960);
    context.lineTo(0, 960);
    context.fill();
  }
  const image = context.getImageData(0, 0, 1440, 960);
  let seed = 4379;
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = (seed >>> 27) - 15;
    for (let channel = 0; channel < 3; channel++) image.data[i + channel] += noise;
  }
  context.putImageData(image, 0, 0);
  canvas.toBlob((blob) => {
    if (blob) addFiles([new File([blob], 'Horizonte de prueba.png', { type: 'image/png' })]);
  }, 'image/png');
});
renderControls();
render();
