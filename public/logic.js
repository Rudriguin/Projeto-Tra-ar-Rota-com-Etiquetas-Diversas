// Funções puras: ordenar a rota e montar os links
(function (root) {
  function km(a, b) {
    const r = Math.PI / 180;
    const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }

  // vizinho mais próximo + 2-opt + mudança de posição, a partir de onde o entregador está
  function optimize(start, stops, cost = km) {
    const left = [...stops], route = [];
    let cur = start || left[0];
    while (left.length) {
      let best = 0;
      left.forEach((s, i) => { if (cost(cur, s) < cost(cur, left[best])) best = i; });
      cur = left.splice(best, 1)[0];
      route.push(cur);
    }
    const total = r => r.reduce((t, s, i) => t + (i ? cost(r[i - 1], s) : start ? cost(start, s) : 0), 0);
    let best = total(route), improved = true;
    const attempt = cand => {
      const t = total(cand);
      if (t < best - 1e-9) { route.splice(0, route.length, ...cand); best = t; improved = true; }
    };
    while (improved) {
      improved = false;
      for (let i = 0; i < route.length; i++)
        for (let j = 0; j < route.length; j++) {
          if (j > i) attempt([...route.slice(0, i), ...route.slice(i, j + 1).reverse(), ...route.slice(j + 1)]);
          if (j !== i) { const c = [...route]; c.splice(j, 0, ...c.splice(i, 1)); attempt(c); }
        }
    }
    return route;
  }

  // o Google Maps aceita poucas paradas por link: divide em trechos de 10
  function mapsLinks(addresses) {
    const links = [];
    for (let i = 0; i < addresses.length; i += 10) {
      const part = addresses.slice(i, i + 10);
      const q = new URLSearchParams({ api: '1', travelmode: 'driving', destination: part[part.length - 1] });
      if (part.length > 1) q.set('waypoints', part.slice(0, -1).join('|'));
      links.push('https://www.google.com/maps/dir/?' + q);
    }
    return links;
  }

  const api = { km, optimize, mapsLinks };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
