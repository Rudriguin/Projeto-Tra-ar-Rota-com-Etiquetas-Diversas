const $ = id => document.getElementById(id);
let stops = JSON.parse(localStorage.getItem('stops') || '[]');
const save = () => localStorage.setItem('stops', JSON.stringify(stops));
const status = t => ($('status').textContent = t);
const MAX = 50;
const full = () => stops.length >= MAX && (status(`Limite de ${MAX} endereços. Exclua os já entregues.`), true);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function toCanvas(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function barcode(canvas) {
  try {
    const source = new ZXing.HTMLCanvasElementLuminanceSource(canvas);
    const bitmap = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source));
    const reader = new ZXing.MultiFormatReader();
    return reader.decode(bitmap, new Map([[ZXing.DecodeHintType.TRY_HARDER, true]])).getText();
  } catch { return ''; }
}

async function ler(canvas) {
  const image = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  const send = () => fetch('/api/ler', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-codigo': encodeURIComponent(localStorage.getItem('codigo') || '') }, body: JSON.stringify({ image }) });
  let res = await send();
  if (res.status === 401) {
    localStorage.setItem('codigo', prompt('Código de acesso da equipe:') || '');
    res = await send();
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Erro ${res.status} no servidor.`);
  return body.entregas;
}

async function fillFromCep(stop) {
  if (stop.cep.length !== 8) return;
  try {
    const j = await (await fetch(`https://viacep.com.br/ws/${stop.cep}/json/`)).json();
    if (j.erro) return;
    stop.street = j.logradouro || stop.street;
    stop.district = j.bairro; stop.city = j.localidade; stop.uf = j.uf;
  } catch { /* sem rede: fica o que a câmera leu */ }
}

const address = s => [[s.street, s.number].filter(Boolean).join(', '), s.district, s.city, s.uf, s.cep, 'Brasil'].filter(Boolean).join(', ');

async function geocode(s) {
  const tries = [];
  if (s.street && s.city) tries.push([{ street: `${s.number} ${s.street}`.trim(), city: s.city, state: s.uf }, false]);
  if (s.cep) tries.push([{ postalcode: s.cep.replace(/(\d{5})/, '$1-') }, true]);
  if (s.street) tries.push([{ q: address(s) }, true]);
  for (const [params, approx] of tries) {
    await sleep(1100); // limite do serviço de mapas: 1 consulta por segundo
    const q = new URLSearchParams({ format: 'json', limit: '1', countrycodes: 'br', ...params });
    try {
      const [hit] = await (await fetch('https://nominatim.openstreetmap.org/search?' + q)).json();
      if (hit) return { lat: +hit.lat, lon: +hit.lon, approx };
    } catch { /* tenta a próxima forma */ }
  }
  return null;
}

function render() {
  const list = $('list');
  list.textContent = '';
  stops.forEach((s, i) => {
    const li = document.createElement('li');
    if (s.done) li.className = 'done';
    const title = document.createElement('b');
    title.textContent = `${i + 1}. ${s.name || 'Entrega'}${s.code ? ' · ' + s.code.slice(-13) : ''}`;
    li.append(title);
    for (const [key, label] of [['street', 'Rua'], ['number', 'Número'], ['cep', 'CEP'], ['city', 'Cidade']]) {
      const input = document.createElement('input');
      input.value = s[key] || ''; input.placeholder = label;
      input.setAttribute('aria-label', label);
      input.onchange = async () => {
        s[key] = key === 'cep' ? input.value.replace(/\D/g, '') : input.value.trim();
        delete s.lat;
        if (key === 'cep') await fillFromCep(s);
        save(); render();
      };
      li.append(input);
    }
    if (s.note) { const p = document.createElement('small'); p.textContent = s.note; li.append(p); }
    if (s.street || s.cep) {
      const a = document.createElement('a');
      a.href = Logic.mapsLinks([address(s)])[0]; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = 'Navegar';
      li.append(a);
    }
    for (const [label, action] of [
      [s.done ? 'Reabrir' : 'Entregue', () => (s.done = !s.done)],
      ['Excluir', () => stops.splice(i, 1)],
    ]) {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = () => { action(); save(); render(); };
      li.append(b);
    }
    list.append(li);
  });
  $('links').textContent = '';
}

let audio;
function beep(ok = true) {
  audio ||= new AudioContext();
  audio.resume();
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.frequency.value = ok ? 1200 : 300;
  gain.gain.value = 0.3;
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + (ok ? 0.15 : 0.4));
  navigator.vibrate?.(ok ? 80 : [80, 60, 80]);
}

const same = (a, b) => a.cep === b.cep && a.number === b.number && a.name === b.name && a.street === b.street;

// lê uma imagem e acrescenta as entregas novas; devolve quantas entraram
async function addFrom(canvas) {
  const code = barcode(canvas);
  const found = await ler(canvas);
  let added = 0;
  for (const entrega of found) {
    if (full()) break;
    const stop = { ...entrega, cep: String(entrega.cep || '').replace(/\D/g, ''), code: found.length === 1 ? code : '' };
    await fillFromCep(stop);
    if (stops.some(s => same(s, stop))) continue;
    stops.push(stop);
    added++;
    save(); render();
  }
  beep(added > 0);
  if (!added) status(found.length ? 'Essa etiqueta já está na lista.' : 'Não li o endereço. Aproxime e tente de novo.');
  else status(`Lida! ${stops.length} na lista.`);
  return added;
}

$('photo').onchange = $('gallery').onchange = async e => {
  const files = [...e.target.files];
  e.target.value = '';
  for (const [n, file] of files.entries()) {
    if (full()) break;
    status(`Lendo etiqueta ${n + 1} de ${files.length}…`);
    try {
      await addFrom(await toCanvas(file));
    } catch (err) {
      console.error(err);
      beep(false);
      status(err.message);
    }
  }
};

// câmera dentro do site: lê sozinha quando vê um código, ou pelo botão
let stream, busy = false, armed = true, clear = 0;

function frame() {
  const video = $('video'), c = document.createElement('canvas');
  const k = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
  c.width = video.videoWidth * k; c.height = video.videoHeight * k;
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c;
}

async function capture(canvas) {
  if (busy || full()) return;
  if (!canvas.width) return status('A câmera ainda está abrindo. Toque de novo.');
  busy = true; armed = false; clear = 0;
  $('shot').disabled = true;
  status('Lendo etiqueta…');
  try {
    await addFrom(canvas);
  } catch (err) {
    console.error(err);
    beep(false);
    status(err.message);
  }
  busy = false;
  $('shot').disabled = false;
}

async function watch() {
  while (stream) {
    await sleep(400);
    if (busy || !$('video').videoWidth) continue;
    const canvas = frame();
    // só lê de novo depois que o código anterior sair da tela, para não gastar em dobro
    if (!barcode(canvas)) { if (++clear >= 3) armed = true; }
    else if (armed) await capture(canvas);
    else clear = 0;
  }
}

function closeCamera() {
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  $('camera').hidden = true;
}

$('open').onclick = async () => {
  if (stream) return;
  audio ||= new AudioContext(); // o som precisa nascer de um toque
  audio.resume();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch {
    return status('Não consegui abrir a câmera. Libere o acesso ou use a foto da galeria.');
  }
  $('video').srcObject = stream;
  $('camera').hidden = false;
  await $('video').play();
  armed = true;
  status('Aponte para a etiqueta. Se não ler sozinho, toque em Ler etiqueta.');
  watch();
};
$('shot').onclick = () => capture(frame());
$('close').onclick = closeCamera;

$('clear').onclick = () => {
  if (!confirm('Apagar todos os endereços deste aparelho?')) return;
  stops = []; save(); render();
};

$('add').onclick = () => { if (full()) return; stops.push({ name: '', street: '', number: '', cep: '' }); save(); render(); };

// tempo de carro pelas ruas; sem resposta, usa linha reta
async function roadCost(points) {
  try {
    const coords = points.map(p => `${p.lon},${p.lat}`).join(';');
    const { code, durations } = await (await fetch(`https://router.project-osrm.org/table/v1/driving/${coords}`)).json();
    if (code !== 'Ok') return null;
    const index = new Map(points.map((p, i) => [p, i]));
    return (a, b) => durations[index.get(a)][index.get(b)] ?? 1e9;
  } catch { return null; }
}

$('route').onclick = async () => {
  const open = stops.filter(s => !s.done);
  if (!open.length) return status('Nenhuma entrega pendente.');
  $('route').disabled = true;
  const start = await new Promise(res => navigator.geolocation.getCurrentPosition(
    p => res({ lat: p.coords.latitude, lon: p.coords.longitude }), () => res(null), { timeout: 8000 }));
  for (const [i, s] of open.entries()) {
    status(`Localizando ${i + 1} de ${open.length}…`);
    if (s.lat === undefined) Object.assign(s, await geocode(s));
    s.note = s.lat === undefined ? 'Endereço não localizado: corrija e monte a rota de novo.'
      : s.approx ? 'Posição aproximada: confira o número.' : '';
  }
  const located = open.filter(s => s.lat !== undefined);
  status('Calculando o melhor percurso…');
  const cost = located.length > 1 ? await roadCost(start ? [start, ...located] : located) : null;
  const found = Logic.optimize(start, located, cost || undefined);
  const lost = open.filter(s => s.lat === undefined);
  stops = [...found, ...lost, ...stops.filter(s => s.done)];
  save(); render();
  Logic.mapsLinks(found.map(address)).forEach((url, i) => {
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = `Abrir trecho ${i + 1} no Google Maps`;
    $('links').append(a);
  });
  status(`${found.length} paradas em ordem` + (lost.length ? `, ${lost.length} sem localização` : '') + (cost ? '.' : ' (linha reta: serviço de ruas indisponível).'));
  $('route').disabled = false;
};

render();
