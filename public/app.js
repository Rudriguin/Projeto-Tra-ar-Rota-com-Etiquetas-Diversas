const $ = id => document.getElementById(id);
let stops = JSON.parse(localStorage.getItem('stops') || '[]');
let routeId = Number(localStorage.getItem('routeId')) || 0;
const save = () => {
  localStorage.setItem('stops', JSON.stringify(stops));
  localStorage.setItem('routeId', routeId);
  if (routeId && stops.length) Store.saveRoute(routeId, stops);
};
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

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const button = (text, onclick) => el('button', { textContent: text, onclick });
const day = t => new Date(t).toLocaleDateString('pt-BR');
const mapsTo = s => s.fixed ? `${s.lat},${s.lon}` : address(s);
const REASONS = ['Cliente ausente', 'Endereço não encontrado', 'Número errado', 'Recusado', 'Acesso difícil', 'Outro'];

function savePosition(s) {
  status('Pegando sua posição…');
  navigator.geolocation.getCurrentPosition(p => {
    const pos = { lat: p.coords.latitude, lon: p.coords.longitude };
    Store.fix(s, pos);
    Object.assign(s, pos, { fixed: true, approx: false, note: '' });
    save(); render();
    status('Local salvo: nas próximas rotas uso essa posição.');
  }, () => status('Não consegui pegar a posição. Libere a localização.'), { enableHighAccuracy: true, timeout: 10000 });
}

function render() {
  const list = $('list');
  list.textContent = '';
  stops.forEach((s, i) => {
    const li = el('li', { className: s.done ? 'done' : '' });
    li.append(el('b', { textContent: `${i + 1}. ${s.name || 'Entrega'}${s.code ? ' · ' + s.code.slice(-13) : ''}` }));
    const problem = Store.problemFor(s);
    if (problem) {
      const last = problem.reasons[problem.reasons.length - 1];
      li.append(el('small', { textContent: `⚠️ Já deu problema aqui: ${last.reason} (${day(last.date)})` }));
    }
    for (const [key, label] of [['street', 'Rua'], ['number', 'Número'], ['cep', 'CEP'], ['city', 'Cidade']]) {
      const input = el('input', { value: s[key] || '', placeholder: label, ariaLabel: label });
      input.onchange = async () => {
        s[key] = key === 'cep' ? input.value.replace(/\D/g, '') : input.value.trim();
        delete s.lat; delete s.fixed;
        if (key === 'cep') await fillFromCep(s);
        save(); render();
      };
      li.append(input);
    }
    if (s.note) li.append(el('small', { textContent: s.note }));
    if (s.street || s.cep) {
      li.append(el('a', { textContent: 'Navegar', href: Logic.mapsLinks([mapsTo(s)])[0], target: '_blank', rel: 'noopener' }));
    }
    li.append(
      button(s.done ? 'Reabrir' : 'Entregue', () => { s.done = !s.done; Store.visit(s, s.done ? 1 : -1); save(); render(); }),
      button('Excluir', () => { stops.splice(i, 1); save(); render(); }),
    );
    if (s.street || s.cep) {
      const select = el('select', { ariaLabel: 'Relatar problema' },
        el('option', { textContent: 'Relatar problema…', value: '' }),
        ...REASONS.map(r => el('option', { textContent: r })));
      select.onchange = () => { Store.problem(s, select.value); render(); };
      li.append(select, button('Salvar local aqui', () => savePosition(s)));
    }
    list.append(li);
  });
  $('finish').hidden = !stops.length;
  $('links').textContent = '';
}

const card = (title, ...children) => el('div', { className: 'card' }, el('b', { textContent: title }), ...children);
const line = text => el('p', { textContent: text });

const views = {
  entregas: render,
  rotas() {
    const box = $('routes');
    box.textContent = '';
    const routes = Store.routes();
    if (!routes.length) box.append(line('Nenhuma rota ainda. Elas aparecem aqui depois de montar a primeira.'));
    for (const r of routes) {
      const done = r.stops.filter(s => s.done).length;
      box.append(card(`${day(r.id)} · ${r.stops.length} paradas · ${done} entregues`,
        line(r.stops.slice(0, 3).map(s => s.street).filter(Boolean).join(', ') + (r.stops.length > 3 ? '…' : '')),
        button('Repetir', () => {
          if (stops.length && !confirm('Substituir a lista atual por esta rota?')) return;
          stops = r.stops.map(s => ({ ...s, done: false }));
          routeId = 0; save(); show('entregas');
        }),
        button('Apagar', () => {
          Store.removeRoute(r.id);
          if (r.id === routeId) { routeId = 0; save(); }
          views.rotas();
        })));
    }
  },
  lugares() {
    const box = $('places');
    box.textContent = '';
    const places = Store.places().slice(0, 30);
    if (!places.length) box.append(line('Marque entregas como "Entregue" para ver os lugares mais visitados.'));
    places.forEach((p, i) => box.append(card(`${i + 1}º · ${p.count} entrega(s)`, line(p.label), el('small', { textContent: `Última: ${day(p.last)}` }))));
  },
  problemas() {
    const box = $('problems');
    box.textContent = '';
    const problems = Store.problems();
    if (!problems.length) box.append(line('Nenhum endereço problemático.'));
    for (const [key, p] of problems.sort((a, b) => b[1].reasons.length - a[1].reasons.length)) {
      box.append(card(p.label,
        ...p.reasons.slice().reverse().map(r => line(`${day(r.date)}: ${r.reason}`)),
        button('Resolvido', () => { Store.resolve(key); views.problemas(); })));
    }
  },
};

function show(name) {
  if (name !== 'entregas') closeCamera();
  for (const view of Object.keys(views)) $('view-' + view).hidden = view !== name;
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.view === name);
  views[name]();
  scrollTo(0, 0);
}

for (const b of document.querySelectorAll('nav button')) b.onclick = () => show(b.dataset.view);

$('finish').onclick = () => {
  if (!confirm('Finalizar a rota e limpar a lista?')) return;
  if (!routeId) routeId = Date.now();
  save();
  stops = []; routeId = 0; save(); render();
  status('Rota guardada em "Rotas".');
};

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
  if (!confirm('Apagar entregas, histórico, lugares e problemas deste aparelho?')) return;
  stops = []; routeId = 0; Store.wipe(); show('entregas');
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
    const fixed = Store.fixFor(s);
    if (fixed) Object.assign(s, fixed, { fixed: true, approx: false });
    else if (s.lat === undefined) Object.assign(s, await geocode(s));
    if (s.lat === undefined) Store.problem(s, 'Endereço não localizado no mapa');
    s.note = s.lat === undefined ? 'Endereço não localizado: corrija e monte a rota de novo.'
      : s.approx ? 'Posição aproximada: confira o número.' : '';
  }
  const located = open.filter(s => s.lat !== undefined);
  status('Calculando o melhor percurso…');
  const cost = located.length > 1 ? await roadCost(start ? [start, ...located] : located) : null;
  const found = Logic.optimize(start, located, cost || undefined);
  const lost = open.filter(s => s.lat === undefined);
  stops = [...found, ...lost, ...stops.filter(s => s.done)];
  routeId ||= Date.now();
  save(); render();
  Logic.mapsLinks(found.map(mapsTo)).forEach((url, i) => {
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = `Abrir trecho ${i + 1} no Google Maps`;
    $('links').append(a);
  });
  status(`${found.length} paradas em ordem` + (lost.length ? `, ${lost.length} sem localização` : '') + (cost ? '.' : ' (linha reta: serviço de ruas indisponível).'));
  $('route').disabled = false;
};

show('entregas');
