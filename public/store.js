// Histórico de rotas, lugares visitados, problemas e posições salvas (só neste aparelho)
(function (root) {
  const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const key = s => {
    if (!s.street && !s.cep) return '';
    return (s.cep ? [s.cep, s.number] : [s.street, s.number, s.city]).map(norm).join('|');
  };
  const label = s => [[s.street, s.number].filter(Boolean).join(', '), s.district, s.city, s.cep].filter(Boolean).join(' · ');

  const read = (name, empty) => JSON.parse(localStorage.getItem(name) || empty);
  const write = (name, value) => localStorage.setItem(name, JSON.stringify(value));

  function visit(s, delta) {
    const k = key(s);
    if (!k) return;
    const places = read('places', '{}');
    const p = places[k] || { count: 0 };
    p.count += delta; p.label = label(s); p.last = Date.now();
    if (p.count > 0) places[k] = p; else delete places[k];
    write('places', places);
  }

  function problem(s, reason) {
    const k = key(s);
    if (!k) return;
    const all = read('problems', '{}');
    const p = all[k] || { reasons: [] };
    p.label = label(s);
    p.reasons = [...p.reasons, { reason, date: Date.now() }].slice(-10);
    all[k] = p;
    write('problems', all);
  }

  // cria ou atualiza a rota atual no histórico
  function saveRoute(id, stops) {
    const routes = read('routes', '[]');
    const i = routes.findIndex(r => r.id === id);
    const route = { id, stops };
    if (i >= 0) routes[i] = route; else routes.unshift(route);
    write('routes', routes.slice(0, 60));
  }

  const resolve = k => { const all = read('problems', '{}'); delete all[k]; write('problems', all); };
  const fix = (s, pos) => { const all = read('fixes', '{}'); all[key(s)] = pos; write('fixes', all); };

  const api = {
    key, label, visit, problem, saveRoute, resolve, fix,
    routes: () => read('routes', '[]'),
    places: () => Object.values(read('places', '{}')).sort((a, b) => b.count - a.count || b.last - a.last),
    problems: () => Object.entries(read('problems', '{}')),
    problemFor: s => read('problems', '{}')[key(s)],
    fixFor: s => read('fixes', '{}')[key(s)],
    removeRoute: id => write('routes', read('routes', '[]').filter(r => r.id !== id)),
    wipe: () => ['stops', 'routeId', 'routes', 'places', 'problems', 'fixes'].forEach(n => localStorage.removeItem(n)),
  };
  if (typeof module !== 'undefined') module.exports = api; else root.Store = api;
})(this);
