/* Calculadora da taxa de entrega (parecida com a de um mototáxi por aplicativo).

   Usada pela página de pedidos das clientes (pedir.html) e pela tela "Pedidos pelo link" do app.
   - Bairros com entrega grátis (ex.: Vitória Régia, Vila Verde): taxa zero, sem precisar calcular.
   - Outros endereços: o app acha o endereço no mapa (OpenStreetMap, grátis), mede o caminho
     de moto (OSRM, grátis) e cobra: tarifa base + valor por km + valor por minuto, com uma
     tarifa mínima, arredondando para cima de 50 em 50 centavos.
   - Desconto progressivo: a cada bolo a mais, desconta um valor (ex.: R$ 1,00) da entrega;
     a partir de N bolos (configurável), a entrega fica grátis.
   Valores sempre em centavos. */
'use strict';
(function () {
  const PADRAO = { gratis: ['Vitória Régia', 'Vila Verde'], base: 200, porKm: 130, porMin: 12, minima: 600, descontoPorBolo: 100, gratisAPartir: 5, retirada: false };
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  function config(c) { return Object.assign({}, PADRAO, c || {}); }

  /* o bairro digitado é um dos bairros com entrega grátis? ("vitoria regia" = "Jardim Vitória Régia") */
  function bairroGratis(c, bairro) {
    const b = norm(bairro);
    return !!b && config(c).gratis.some(g => { const x = norm(g); return x && (b === x || b.includes(x) || (b.length >= 5 && x.includes(b))); });
  }

  /* acha o endereço no mapa (perto do ponto de saída, quando ele existe) */
  async function geocodificar(texto, perto) {
    const p = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'br', addressdetails: '1', 'accept-language': 'pt-BR', q: texto });
    if (perto && perto.lat) {
      const d = 0.35; // ~35 km para cada lado
      p.set('viewbox', [perto.lon - d, perto.lat + d, perto.lon + d, perto.lat - d].join(','));
      p.set('bounded', '1');
    }
    const r = await fetch('https://nominatim.openstreetmap.org/search?' + p.toString(), { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('mapa indisponível');
    const j = await r.json();
    if (!j || !j[0]) return null;
    const ad = j[0].address || {};
    return { lat: Number(j[0].lat), lon: Number(j[0].lon), nome: j[0].display_name || texto, cidade: ad.city || ad.town || ad.village || ad.municipality || '' };
  }

  /* distância em linha reta (km), usada se o cálculo do caminho falhar */
  function linhaReta(a, b) {
    const rad = x => x * Math.PI / 180, R = 6371;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /* caminho pelas ruas: km e minutos */
  async function rota(a, b) {
    try {
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`);
      const j = await r.json();
      const x = j && j.routes && j.routes[0];
      if (r.ok && x) return { km: x.distance / 1000, min: x.duration / 60 };
    } catch (e) { /* usa a linha reta */ }
    const km = linhaReta(a, b) * 1.35; // as ruas fazem curvas
    return { km, min: km / 25 * 60 }; // moto na cidade: ~25 km/h
  }

  /* taxa cheia pela distância (antes do desconto por quantidade) */
  function taxaPelaDistancia(c, km, min) {
    c = config(c);
    const v = Math.max(c.minima || 0, (c.base || 0) + (c.porKm || 0) * km + (c.porMin || 0) * min);
    return Math.ceil(v / 50) * 50;
  }

  /* desconto progressivo pela quantidade de bolos */
  function comDesconto(c, taxaCheia, bolos) {
    c = config(c);
    if (!taxaCheia) return { taxa: 0, desconto: 0 };
    if (c.gratisAPartir > 0 && bolos >= c.gratisAPartir) return { taxa: 0, desconto: taxaCheia, gratisPorQtd: true };
    const desconto = Math.min(taxaCheia, Math.max(0, bolos - 1) * (c.descontoPorBolo || 0));
    return { taxa: taxaCheia - desconto, desconto };
  }

  /* quantos bolos faltam para a entrega ficar grátis */
  function faltamParaGratis(c, bolos) {
    c = config(c);
    return c.gratisAPartir > 0 && bolos < c.gratisAPartir ? c.gratisAPartir - bolos : 0;
  }

  /* cálculo completo. Devolve { gratis: 'bairro'|'quantidade'|null, km, min, taxaCheia, desconto, taxa } ou { erro } */
  async function calcular(c, endereco, bolos) {
    c = config(c);
    if (bairroGratis(c, endereco.bairro)) return { gratis: 'bairro', taxaCheia: 0, desconto: 0, taxa: 0 };
    if (!c.lat || !c.lon) return { erro: 'A taxa de entrega será combinada pelo WhatsApp.' };
    const origem = { lat: c.lat, lon: c.lon };
    let destino = null;
    try {
      const partes = [endereco.rua, endereco.bairro, c.cidade].filter(Boolean).join(', ');
      destino = await geocodificar(partes, origem) || await geocodificar([endereco.bairro, c.cidade].filter(Boolean).join(', '), origem);
    } catch (e) { return { erro: 'Não deu para calcular a entrega agora. A taxa será combinada pelo WhatsApp.' }; }
    if (!destino) return { erro: 'Não achamos esse endereço no mapa. Confira a rua e o bairro, ou a taxa será combinada pelo WhatsApp.' };
    const r = await rota(origem, destino);
    const taxaCheia = taxaPelaDistancia(c, r.km, r.min), d = comDesconto(c, taxaCheia, bolos);
    return { gratis: d.gratisPorQtd ? 'quantidade' : null, km: r.km, min: r.min, taxaCheia, desconto: d.desconto, taxa: d.taxa };
  }

  window.BiaEntrega = { PADRAO, config, norm, bairroGratis, geocodificar, rota, linhaReta, taxaPelaDistancia, comDesconto, faltamParaGratis, calcular };
})();
