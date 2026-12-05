/* Bia App — estoque, fabricações, lista de compras e custo real dos potes.
   Usa as funções e dados globais de app.js (carregado antes). */
'use strict';

I.box = sv('<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>');
I.list = sv('<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>');
I.factory = sv('<path d="M3 21V10l5 3V10l5 3V7l8 4v10z"/><path d="M7 17h2M12 17h2M17 17h2"/>');

const UNID_ESTOQUE = ['g', 'kg', 'ml', 'L', 'un', 'lata', 'caixa', 'pacote', 'pote', 'embalagem', 'dúzia', 'bandeja', 'rolo', 'fardo'];
const CAT_ESTOQUE = ['Ingrediente', 'Embalagem', 'Outro'];
const K_LISTA = 'bia.lista.v1';

/* ================= conversão de medidas ================= */
const FAM = { g: ['m', 1], kg: ['m', 1000], ml: ['v', 1], L: ['v', 1000], 'xícara': ['v', 240], 'colher de sopa': ['v', 15], 'colher de sobremesa': ['v', 10], 'colher de chá': ['v', 5], 'copo americano': ['v', 190] };
const unidN = u => (u === 'unidade' || u === 'unidades') ? 'un' : u;
function fatorDireto(de, para) {
  de = unidN(de); para = unidN(para);
  if (de === para) return 1;
  const a = FAM[de], b = FAM[para];
  return a && b && a[0] === b[0] ? a[1] / b[1] : null;
}
/* ================= preparo (ex.: abacaxi descascado e cozido) =================
   Alguns itens são comprados inteiros e usados depois de preparados. A Bia pesa uma vez
   (ex.: 1 abacaxi com casca e coroa = 1.600 g; descascado e cozido = 900 g) e o app passa
   a guardar no estoque o peso PRONTO PARA USO. As receitas usam esse peso pronto. */
const ehPeso = u => !!FAM[unidN(u)] && FAM[unidN(u)][0] === 'm';
function rendimento(item) {
  const ps = (item && item.preparo && item.preparo.pesagens || []).slice(0, 5); // as 5 últimas pesagens
  const un = ps.reduce((t, x) => t + (x.un || 0), 0), bruto = ps.reduce((t, x) => t + (x.bruto || 0), 0), pronto = ps.reduce((t, x) => t + (x.pronto || 0), 0);
  if (!bruto || !pronto) return null;
  return { fator: pronto / bruto, porUn: un ? pronto / un : null, brutoPorUn: un ? bruto / un : null, n: ps.length, como: item.preparo.como || 'pronto para uso' };
}
/* compra -> estoque: o peso comprado (com casca) vira peso pronto; 1 unidade vira o peso pronto de uma */
function converterCompra(qtd, de, item) {
  const r = rendimento(item);
  if (r && ehPeso(de) && ehPeso(item.unidade)) return qtd * fatorDireto(de, 'g') * r.fator * fatorDireto('g', item.unidade);
  return converter(qtd, de, item);
}

/* converte qtd na unidade "de" para a unidade do item de estoque; null se não souber */
function converter(qtd, de, item) {
  if (!item) return null;
  const alvo = item.unidade;
  const f = fatorDireto(de, alvo); if (f != null) return qtd * f;
  const rp = unidN(de) === 'un' && ehPeso(alvo) ? rendimento(item) : null; // 1 abacaxi = peso pronto de um
  if (rp && rp.porUn) return qtd * rp.porUn * fatorDireto('g', alvo);
  for (const c of (item.conv || [])) {
    if (!c.qtd) continue;
    const f1 = fatorDireto(de, c.medida);
    if (f1 != null) { const f2 = fatorDireto(c.unidade, alvo); if (f2 != null) return qtd * f1 * c.qtd * f2; }
    const r1 = fatorDireto(de, c.unidade);
    if (r1 != null) { const r2 = fatorDireto(c.medida, alvo); if (r2 != null) return qtd * r1 / c.qtd * r2; }
  }
  return null;
}
const arred = n => Math.round(n * 1000) / 1000;
const PLURAL_UN = { embalagem: 'embalagens', lata: 'latas', caixa: 'caixas', pacote: 'pacotes', pote: 'potes', bandeja: 'bandejas', rolo: 'rolos', fardo: 'fardos', 'dúzia': 'dúzias', 'xícara': 'xícaras' };
const qtdEst = (q, u) => { const t = fmtQtd(Math.abs(q), FRACIONAVEL.has(u) || u === 'un' ? 'unidade' : u) || '0'; return (q < 0 ? '−' : '') + t + ' ' + (Math.abs(q) > 1 && PLURAL_UN[u] ? PLURAL_UN[u] : u); };

/* ================= estoque ================= */
const nomeParecido = (a, b) => { a = norm(a); b = norm(b); if (!a || !b) return false; if (a === b) return true; const [m, M] = a.length < b.length ? [a, b] : [b, a]; return m.length >= 5 && M.startsWith(m); };
function itemPorNome(nome) {
  const its = list('estoque');
  return its.find(i => norm(i.nome) === norm(nome)) || its.find(i => nomeParecido(i.nome, nome)) || null;
}
/* preço por unidade de estoque (centavos), pela última compra ou pelo custo informado */
function precoItem(item) {
  if (!item) return null;
  const prods = Object.values(historicoProdutos()).filter(p => nomeParecido(p.nome, item.nome));
  let ult = null;
  prods.forEach(p => { const x = p.compras[0]; if (x && (!ult || x.data > ult.data)) ult = x; });
  if (ult) { const f = converterCompra(1, ult.unidade, item); if (f) return ult.unit / f; }
  return item.custo || null;
}
function ultimaCompraItem(item) {
  let ult = null;
  Object.values(historicoProdutos()).filter(p => nomeParecido(p.nome, item.nome)).forEach(p => { const x = p.compras[0]; if (x && (!ult || x.data > ult.data)) ult = x; });
  return ult;
}
function statusItem(it) {
  const pills = [];
  if (it.minimo && it.qtd <= it.minimo) pills.push(['bad', it.qtd <= 0 ? 'Acabou' : 'Acabando']);
  if (it.validade) {
    const d = diffDias(it.validade, hoje());
    if (d < 0) pills.push(['bad', 'Vencido']);
    else if (d <= 7) pills.push(['warn', d === 0 ? 'Vence hoje' : 'Vence em ' + d + (d === 1 ? ' dia' : ' dias')]);
  }
  return pills;
}
function movimentar(item, delta, motivo) {
  const novo = Math.max(0, arred((item.qtd || 0) + delta));
  const movs = [{ d: nowIso(), q: arred(novo - (item.qtd || 0)), m: motivo }].concat(item.movs || []).slice(0, 40);
  return put('estoque', Object.assign(item, { qtd: novo, movs }));
}

/* ---------- custo ---------- */
function custoFicha(f) {
  let total = 0; const semPreco = [];
  (f.ingredientes || []).forEach(i => {
    if (i.unidade === 'a gosto') return;
    const it = itemPorNome(i.nome), q = converter(i.qtd || 0, i.unidade, it), pr = precoItem(it);
    if (q == null || pr == null) { semPreco.push(i.nome); return; }
    total += q * pr;
  });
  return { total: Math.round(total), semPreco };
}
function custoSabor(s) {
  if (!s || !(s.composicao || []).length) return null;
  let total = 0; const semPreco = [];
  s.composicao.forEach(c => {
    if (c.tipo === 'ficha') {
      const f = get('fichas', c.fichaId); if (!f) return;
      const potesR = c.potes || f.rendimento || 0;
      const cf = custoFicha(f);
      if (!potesR) { semPreco.push(f.nome + ' (sem rendimento)'); return; }
      total += cf.total / potesR; semPreco.push(...cf.semPreco);
    } else {
      const it = get('estoque', c.estoqueId), q = converter(c.qtd || 0, c.unidade, it), pr = precoItem(it);
      if (q == null || pr == null) { semPreco.push(it ? it.nome : 'item'); return; }
      total += q * pr;
    }
  });
  return { valor: Math.round(total), semPreco };
}
const custoPoteBase = s => { if (!s) return 0; const c = custoSabor(s); return c && c.valor > 0 ? c.valor : (s.custo || 0); };
const custoPote = s => s ? custoPoteBase(s) + rateioPote() : 0;

/* ---------- necessidades de uma ou mais fabricações ---------- */
function necessidades(fabs) {
  const m = {};
  const somar = (nome, qtd, unidade) => {
    if (!nome || !qtd || unidade === 'a gosto') return;
    const it = itemPorNome(nome), q = it ? converter(qtd, unidade, it) : null;
    const k = it && q != null ? 'e:' + it.id : 'n:' + norm(nome) + '|' + unidade;
    const x = m[k] = m[k] || { nome: it && q != null ? it.nome : nome, unidade: it && q != null ? it.unidade : unidade, precisa: 0, item: it && q != null ? it : null, cadastrado: !!it, semConv: !!it && q == null };
    x.precisa += q != null ? q : qtd;
  };
  fabs.forEach(fb => {
    (fb.itens || []).forEach(r => { if (r.feito) return; const f = get('fichas', r.fichaId); if (f) (f.ingredientes || []).forEach(i => somar(i.nome, (i.qtd || 0) * (r.vezes || 1), i.unidade)); });
    (fb.extras || []).forEach(e => somar(e.nome, e.qtd, e.unidade));
  });
  return Object.values(m).map(x => {
    const tem = x.item ? x.item.qtd || 0 : null;
    return Object.assign(x, { precisa: arred(x.precisa), tem, falta: arred(Math.max(0, x.precisa - (tem || 0))) });
  }).sort((a, b) => (b.falta > 0) - (a.falta > 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
}
const fabsPlanejadas = () => list('fabricacoes').filter(f => f.status !== 'concluida').sort((a, b) => (a.data > b.data ? 1 : -1));
const nomeFab = fb => fb.nome || 'Fabricação de ' + dataCurta(fb.data);
const resumoFab = fb => (fb.itens || []).map(r => { const f = get('fichas', r.fichaId); return fmtQtd(r.vezes || 1, 'unidade') + '× ' + (f ? f.nome : 'receita'); }).join(', ') || 'Sem receitas';

/* ================= baixa no estoque ================= */
function baixarFicha(f, vezes, motivo) {
  let ok = 0, fora = 0;
  (f.ingredientes || []).forEach(i => {
    if (i.unidade === 'a gosto' || !i.qtd) return;
    const it = itemPorNome(i.nome), q = converter(i.qtd * vezes, i.unidade, it);
    if (q == null) { fora++; return; }
    movimentar(it, -q, motivo); ok++;
  });
  return { ok, fora };
}
/* compra: entrada no estoque, desfazendo a entrada anterior quando a compra é editada */
function aplicarCompraEstoque(compra, darEntrada) {
  (compra.estoqueAplicado || []).forEach(a => { const it = get('estoque', a.id); if (it) movimentar(it, -a.qtd, 'Compra editada'); });
  compra.estoqueAplicado = [];
  if (!darEntrada || compra.deleted) return compra;
  (compra.itens || []).forEach(i => {
    let it = itemPorNome(i.produto);
    if (!it) {
      const emb = i.emb && i.emb.qtd > 0 && FAM[i.emb.unidade] && !FAM[unidN(i.unidade)] ? i.emb : null;
      it = put('estoque', { nome: i.produto, unidade: emb ? emb.unidade : unidN(i.unidade) || 'un', qtd: 0, minimo: 0, categoria: compra.categoria === 'Embalagens' ? 'Embalagem' : 'Ingrediente', conv: emb ? [{ medida: unidN(i.unidade), qtd: emb.qtd, unidade: emb.unidade }] : [], movs: [], demo: compra.demo });
    }
    const q = converterCompra(i.qtd || 0, i.unidade, it);
    if (q == null) return;
    const r = rendimento(it), pronto = r ? ' · ' + fmtQtd(i.qtd || 0, 'unidade') + ' ' + i.unidade + ' inteiro → ' + r.como : '';
    movimentar(it, q, 'Compra ' + (compra.local ? 'no ' + compra.local : '') + ' (' + dataCurta(compra.data) + ')' + pronto);
    compra.estoqueAplicado.push({ id: it.id, qtd: arred(q) });
  });
  return compra;
}

/* ================= telas ================= */
function vEstoque() {
  const f = ui.estFiltro || 'todos', q = norm(ui.buscaEst || '');
  const todos = list('estoque');
  let its = todos;
  if (f === 'ingredientes') its = its.filter(i => (i.categoria || 'Ingrediente') === 'Ingrediente');
  if (f === 'embalagens') its = its.filter(i => i.categoria === 'Embalagem');
  if (f === 'alerta') its = its.filter(i => statusItem(i).length);
  if (q) its = its.filter(i => norm(i.nome).includes(q));
  its.sort((a, b) => (statusItem(b).length > 0) - (statusItem(a).length > 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const alerta = todos.filter(i => statusItem(i).length).length;
  const valor = todos.reduce((s, i) => { const p = precoItem(i); return s + (p ? p * (i.qtd || 0) : 0); }, 0);
  const chips = [['todos', 'Todos'], ['alerta', `Acabando ou vencendo${alerta ? ' (' + alerta + ')' : ''}`], ['ingredientes', 'Ingredientes'], ['embalagens', 'Embalagens']];
  let html = `<div class="kpis"><div class="kpi"><span class="l">Itens no estoque</span><span class="n">${todos.length}</span><span class="d">${alerta ? alerta + ' precisam de atenção' : 'tudo em ordem'}</span></div>
    <div class="kpi"><span class="l">Valor estimado</span><span class="n">${brlCurto(valor)}</span><span class="d">pelo último preço pago</span></div></div>
    <button class="conf-cta soft" data-act="ir-sub" data-id="lista">${I.list}<span><b>Lista de compras</b><small>O que falta para as próximas fabricações</small></span>${I.chev}</button>
    <div class="chips">${chips.map(([k, n]) => `<button data-act="est-filtro" data-id="${k}" aria-pressed="${f === k}">${n}</button>`).join('')}</div>
    <label class="search">${I.search}<input id="buscaEst" type="search" placeholder="Buscar item" value="${esc(ui.buscaEst || '')}" autocomplete="off"></label>`;
  html += its.length ? `<div class="list">${its.map(i => {
    const p = precoItem(i), st = statusItem(i);
    return `<button class="row" data-act="edit-estoque" data-id="${i.id}"><span class="ico">${i.categoria === 'Embalagem' ? I.box : I.cart}</span>
      <span class="main"><span class="t">${esc(i.nome)}${i.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
      <span class="s">${rendimento(i) ? esc(rendimento(i).como) + ' · ' : ''}${i.minimo ? 'Mínimo ' + esc(qtdEst(i.minimo, i.unidade)) : 'Sem mínimo'}</span>${idealChip(i.nome)}</span>
      <span class="end"><span class="v">${esc(qtdEst(i.qtd || 0, i.unidade))}</span>${st.map(([c, t]) => `<span class="pill ${c}">${t}</span>`).join('')}</span></button>`;
  }).join('')}</div>` : `<div class="empty">${I.box}<b>${q || f !== 'todos' ? 'Nada aqui' : 'Estoque vazio'}</b><p>Cadastre os ingredientes e embalagens que vocês têm. Cada compra registrada também entra no estoque sozinha.</p></div>`;
  return { title: 'Estoque', back: voltar, html, fab: ['novo-estoque', 'Item', 'Novo item no estoque'], mount() { ligarBusca('#buscaEst', v => { ui.buscaEst = v; }); } };
}

function vFabricacoes() {
  const plan = fabsPlanejadas(), feitas = list('fabricacoes').filter(f => f.status === 'concluida').sort((a, b) => (a.data < b.data ? 1 : -1)).slice(0, 15);
  const row = fb => {
    const nec = fb.status === 'concluida' ? [] : necessidades([fb]), faltam = nec.filter(n => n.falta > 0).length;
    const d = diffDias(fb.data, hoje());
    return `<button class="row" data-act="ver-fab" data-id="${fb.id}"><span class="day-mini ${fb.status === 'concluida' ? 'ok' : d < 0 ? 'late' : ''}"><small>${DIAS_C[parseYmd(fb.data).getDay()]}</small><b>${parseYmd(fb.data).getDate()}</b></span>
      <span class="main"><span class="t">${esc(nomeFab(fb))}${fb.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span><span class="s">${esc(resumoFab(fb))}</span>
      <span class="s">${fb.status === 'concluida' ? 'Concluída' : quando(fb.data)}</span></span>
      <span class="end">${fb.status === 'concluida' ? '<span class="pill ok">Feita</span>' : faltam ? `<span class="pill bad">Faltam ${faltam}</span>` : '<span class="pill ok">Tem tudo</span>'}</span></button>`;
  };
  let html = plan.length ? `<section class="sec"><div class="sec-h"><h2>Próximas</h2></div><div class="list">${plan.map(row).join('')}</div></section>`
    : `<div class="empty">${I.factory}<b>Nenhuma fabricação marcada</b><p>Marque o dia e as receitas que vão ser feitas. O app compara com o estoque e diz o que precisa comprar.</p></div>`;
  if (feitas.length) html += `<section class="sec"><div class="sec-h"><h2>Já feitas</h2></div><div class="list">${feitas.map(row).join('')}</div></section>`;
  return { title: 'Fabricações', back: voltar, html, fab: ['nova-fab', 'Fabricação', 'Nova fabricação'] };
}

function linhaNec(n) {
  const cls = !n.cadastrado ? 'warn' : n.falta > 0 ? 'bad' : 'ok';
  const st = !n.cadastrado ? 'Não está no estoque' : n.semConv ? 'Medida sem conversão' : n.falta > 0 ? 'Falta ' + qtdEst(n.falta, n.unidade) : 'Tem';
  return `<div class="row nec"><span class="main"><span class="t">${esc(n.nome)}</span>
    <span class="s">Precisa ${esc(n.item ? qtdEst(n.precisa, n.unidade) : qtdTexto(n.precisa, n.unidade))}${n.tem != null ? ' · tem ' + esc(qtdEst(n.tem, n.unidade)) : ''}</span>${idealChip(n.nome)}</span>
    <span class="end"><span class="pill ${cls}">${esc(st)}</span>${!n.cadastrado ? `<button class="link" data-act="novo-estoque" data-id="${esc(n.nome)}" data-u="${esc(n.unidade)}">Cadastrar</button>` : ''}</span></div>`;
}

function vListaCompras() {
  const plan = fabsPlanejadas();
  if (ui.listaFabs == null) ui.listaFabs = plan.map(f => f.id);
  const escolhidas = plan.filter(f => ui.listaFabs.includes(f.id));
  const nec = necessidades(escolhidas);
  const checks = LS.get(K_LISTA, {});
  const linhas = [];
  nec.forEach(n => {
    const it = n.item, minimo = it ? it.minimo || 0 : 0;
    const comprar = it ? arred(Math.max(0, n.precisa + minimo - (it.qtd || 0))) : n.precisa;
    if (comprar > 0) linhas.push({ k: it ? 'e:' + it.id : 'n:' + norm(n.nome), nome: n.nome, unidade: n.unidade, comprar, it, motivo: it ? 'para a fabricação' + (minimo ? ' + mínimo de ' + qtdEst(minimo, it.unidade) : '') : 'não está no estoque' });
  });
  list('estoque').forEach(it => {
    if (linhas.some(l => l.it && l.it.id === it.id)) return;
    if (it.minimo && (it.qtd || 0) <= it.minimo) linhas.push({ k: 'e:' + it.id, nome: it.nome, unidade: it.unidade, comprar: arred(Math.max(it.minimo * 2 - (it.qtd || 0), it.minimo - (it.qtd || 0), 1)), it, motivo: 'estoque abaixo do mínimo' });
  });
  (ajustes().listaManual || []).forEach(x => {
    const it = itemPorNome(x.nome), k = it ? 'e:' + it.id : 'n:' + norm(x.nome);
    const ex = linhas.find(l => l.k === k);
    if (ex) { ex.manual = x.id; ex.motivo += ' · você pôs na lista'; return; }
    linhas.push({ k, nome: it ? it.nome : x.nome, unidade: x.unidade, comprar: x.qtd, it, motivo: 'você pôs na lista', manual: x.id });
  });
  linhas.forEach(l => {
    // mostra na embalagem do mercado (pote, pacote, embalagem) quando der
    if (l.it) {
      const uc = (l.it.custoRef && l.it.custoRef.por) || (ultimaCompraItem(l.it) || {}).unidade;
      const rp = rendimento(l.it);
      const fEmb = uc && (uc !== l.unidade || rp) ? converterCompra(1, uc, l.it) : null, qEst = converter(l.comprar, l.unidade, l.it);
      if (fEmb && qEst != null && !['g', 'kg', 'ml', 'L'].includes(uc)) { l.precisa = qtdEst(qEst, l.it.unidade) + (rp ? ' ' + rp.como : ''); l.comprar = Math.max(1, Math.ceil(qEst / fEmb - 1e-6)); l.unidade = uc; l.emCompra = true; }
      else if (fEmb && qEst != null && rp && ehPeso(uc)) { l.precisa = qtdEst(qEst, l.it.unidade) + ' ' + rp.como; l.comprar = arred(qEst / fEmb); l.unidade = uc; l.emCompra = true; }
    }
    const discreta = !['g', 'kg', 'ml', 'L'].includes(l.unidade);
    if (discreta) l.comprar = Math.ceil(l.comprar - 1e-6);
    const pi = precoIdeal(l.nome), u = l.it ? ultimaCompraItem(l.it) : null;
    const fi = pi && l.it ? converterCompra(1, pi.unidade, l.it) : null, fl = l.it ? (l.emCompra ? converterCompra : converter)(l.comprar, l.unidade, l.it) : null;
    if (pi && fi && fl != null) l.estimado = Math.round(pi.valor / fi * fl);
    else if (pi && pi.unidade === l.unidade) l.estimado = Math.round(pi.valor * l.comprar);
    else { const p = l.it ? precoItem(l.it) : null; l.estimado = p && fl != null ? Math.round(p * fl) : null; }
    l.semRef = !pi; l.onde = u ? u.local : '';
  });
  linhas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const total = linhas.reduce((s, l) => s + (l.estimado || 0), 0), marcados = linhas.filter(l => checks[l.k]);
  let html = '';
  if (plan.length) html += `<section class="sec"><div class="sec-h"><h2>Para quais fabricações?</h2></div><div class="chips chips-wrap">${plan.map(f => `<button data-act="lista-fab" data-id="${f.id}" aria-pressed="${ui.listaFabs.includes(f.id)}">${esc(dataCurta(f.data))} · ${esc(resumoFab(f))}</button>`).join('')}</div></section>`;
  else html += `<div class="note"><div>Nenhuma fabricação marcada. A lista mostra só os itens abaixo do mínimo. <button class="link" data-act="nova-fab">Marcar fabricação</button></div></div>`;
  const semReceita = escolhidas.flatMap(fb => (fb.itens || []).map(r => get('fichas', r.fichaId)).filter(f => f && !(f.ingredientes || []).length));
  if (semReceita.length) html += `<div class="note acc"><div><b>${semReceita.map(f => esc(f.nome)).join(', ')}</b> ${semReceita.length === 1 ? 'ainda não tem' : 'ainda não têm'} ingredientes. Complete no caderno de receitas para entrarem na lista.
    <br><button class="btn small soft" data-act="edit-ficha" data-id="${semReceita[0].id}">Completar ${esc(semReceita[0].nome)}</button></div></div>`;
  const btnPor = `<button class="btn soft block" data-act="lista-add">${I.plus}Pôr um item na lista</button>`;
  if (!linhas.length) {
    if (!semReceita.length) html += `<div class="empty">${I.check}<b>Não falta nada</b><p>O estoque tem tudo para as fabricações escolhidas.</p></div>`;
    html += btnPor;
    return { title: 'Lista de compras', back: voltar, html };
  }
  const semRef = linhas.filter(l => l.semRef);
  html += `<div class="kpis"><div class="kpi hero"><span class="l">Estimativa da compra</span><span class="n">${brl(total)}</span><span class="d">${linhas.length} itens · pelo valor ideal de cada um${semRef.length ? ` · ${semRef.length} sem valor de referência` : ''}</span></div></div>
    ${semRef.length ? `<div class="note"><div><b>Sem valor de referência:</b> ${semRef.map(l => esc(l.nome)).join(', ')}. Toque em “sem referência” no item para informar quanto costuma pagar.</div></div>` : ''}
    <div class="list">${linhas.map(l => `<label class="row"><input type="checkbox" class="chk" data-act="lista-check" data-id="${esc(l.k)}" ${checks[l.k] ? 'checked' : ''}>
      <span class="main"><span class="t ${checks[l.k] ? 'feito' : ''}">${esc(l.nome)}</span><span class="s">${esc(l.motivo)}${l.precisa ? ' (precisa ' + esc(l.precisa) + ')' : ''}${l.onde ? ' · última vez no ' + esc(l.onde) : ''}</span>
        ${l.semRef ? `<span class="ideal-chip sem" role="button" tabindex="0" data-act="ref-item" data-id="${esc(l.nome)}" data-u="${esc(l.unidade)}">Sem referência · informar</span>` : idealChip(l.nome)}
        ${l.manual ? `<span class="tirar-lista" role="button" tabindex="0" data-act="lista-tirar" data-id="${esc(l.manual)}">Tirar da lista</span>` : ''}</span>
      <span class="end"><b class="num">${esc(qtdEst(l.comprar, l.unidade))}</b>${l.estimado != null ? `<span class="s">~${brl(l.estimado)}</span>` : ''}</span></label>`).join('')}</div>
    ${btnPor}
    <div class="form-actions"><button class="btn primary block" data-act="lista-registrar" ${marcados.length ? '' : 'disabled'}>${I.check}Registrar compra dos ${marcados.length || ''} itens marcados</button>
    <a class="btn wa block" href="https://wa.me/?text=${encodeURIComponent('Lista de compras · ' + ajustes().empresa + '\n\n' + linhas.map(l => { const pi = precoIdeal(l.nome); return '▢ ' + l.nome + ': ' + qtdEst(l.comprar, l.unidade) + (pi ? ' (ideal ' + brl(pi.valor) + '/' + pi.unidade + ')' : ''); }).join('\n'))}" target="_blank" rel="noopener">${I.wa}Mandar lista no WhatsApp</a></div>
    <p class="hint">Vá marcando no mercado. No fim, “Registrar compra” abre a compra já preenchida para você conferir os preços, e o estoque é atualizado.</p>`;
  vListaCompras._linhas = linhas;
  return { title: 'Lista de compras', back: voltar, html };
}

/* ================= formulários ================= */
function formEstoque(id, preset = {}) {
  const orig = get('estoque', id);
  const it = orig ? JSON.parse(JSON.stringify(orig)) : Object.assign({ nome: '', unidade: 'un', qtd: 0, minimo: 0, categoria: 'Ingrediente', conv: [] }, preset);
  const convRow = c => `<div class="conv-row"><span>1</span><select name="cm" aria-label="Medida">${opts([...UNID_RECEITA.filter(u => !['pitada', 'a gosto'].includes(u)), ...UNID_ESTOQUE].filter((v, i, a) => a.indexOf(v) === i), c.medida)}</select><span>=</span>
      <input name="cq" inputmode="decimal" value="${esc(c.qtd ? fmtQtd(c.qtd, 'g') : '')}" placeholder="0" aria-label="Quantidade"><select name="cu" aria-label="Unidade">${opts(UNID_ESTOQUE, c.unidade)}</select>
      <button type="button" class="rm" data-rm aria-label="Remover conversão">${I.x}</button></div>`;
  const u = orig && ultimaCompraItem(orig), p = orig && precoItem(orig);
  const html = `<form class="f" id="fEst">
    ${fld('es-nome', 'Nome', inp('es-nome', 'nome', it.nome, 'placeholder="Ex.: Leite condensado" autocomplete="off"'), 'Use o mesmo nome das receitas e das compras, assim o app liga tudo sozinho.')}
    <div class="grid2">${fld('es-cat', 'Tipo', sel('es-cat', 'categoria', CAT_ESTOQUE, it.categoria))}${fld('es-un', 'Controlar em', sel('es-un', 'unidade', UNID_ESTOQUE.includes(it.unidade) ? UNID_ESTOQUE : [it.unidade, ...UNID_ESTOQUE], it.unidade))}</div>
    <div class="grid2">${fld('es-qtd', 'Quanto tem agora', inp('es-qtd', 'qtd', fmtQtd(it.qtd, 'g') || '0', 'inputmode="decimal"'))}${fld('es-min', 'Avisar quando tiver menos que', inp('es-min', 'minimo', it.minimo ? fmtQtd(it.minimo, 'g') : '', 'inputmode="decimal" placeholder="Opcional"'))}</div>
    ${fld('es-val', 'Validade', inp('es-val', 'validade', it.validade || '', 'type="date"'))}
    <div class="fld"><label for="es-custo">Valor de referência (preço bom para comprar)</label><div class="preco-row">${moneyInp('es-custo', 'custo', it.custoRef ? it.custoRef.valor : it.custo)}<span>por</span>
      <input name="custoQtd" inputmode="decimal" value="${esc(it.custoRef ? fmtQtd(it.custoRef.qtd, 'g') : '1')}" aria-label="Quantidade">
      <select name="custoPor" aria-label="Unidade do preço">${opts(UNID_ESTOQUE, it.custoRef ? it.custoRef.por : it.unidade)}</select></div>
      ${orig ? idealChip(orig.nome) : ''}<span class="hint" id="esPrecoHint">${u ? 'Aparece como valor ideal na lista de compras. O custo dos potes usa a última compra.' : 'Ex.: R$ 47,00 por 1 pote. Aparece como valor ideal na lista de compras. Se o pote não é a unidade de controle, adicione a conversão abaixo (1 pote = 750 g).'}</span></div>
    ${u ? `<div class="note"><div>Última compra: <b>${brl(u.unit)}/${esc(u.unidade)}</b> no ${esc(u.local || '—')} (${dataCurta(u.data)})${p ? ` · ${brl(p)} por ${esc(it.unidade)}` : ''}</div></div>` : ''}
    <details class="fld preparo" ${(it.preparo && (it.preparo.pesagens || []).length) ? 'open' : ''}><summary class="lbl">Preparo antes de usar (descascar, cozinhar…)</summary>
      <span class="hint">Para itens comprados inteiros e usados depois de preparados. Ex.: pese <b>1 abacaxi com casca e coroa</b> e depois de <b>descascado e cozido</b>. Daí em diante, cada compra entra no estoque já como peso pronto para uso, e as receitas usam esse peso.</span>
      ${fld('es-como', 'Como fica pronto', inp('es-como', 'prepComo', (it.preparo && it.preparo.como) || '', 'placeholder="Ex.: descascado e cozido" autocomplete="off"'))}
      <div class="list" id="pesagens"></div>
      <span class="lbl">Nova pesagem</span>
      <div class="pesagem-row">${fld('es-pun', 'Quantos', inp('es-pun', 'prepUn', '1', 'inputmode="decimal"'))}${fld('es-pbr', 'Peso inteiro (g)', inp('es-pbr', 'prepBruto', '', 'inputmode="decimal" placeholder="1600"'))}${fld('es-ppr', 'Peso pronto (g)', inp('es-ppr', 'prepPronto', '', 'inputmode="decimal" placeholder="900"'))}</div>
      <p class="hint" id="prepResumo"></p></details>
    <div class="fld"><span class="lbl">Conversões de medida</span><div class="items" id="convs">${(it.conv || []).map(convRow).join('')}</div>
      <button type="button" class="btn soft" id="addConv">${I.plus}Adicionar conversão</button>
      <span class="hint">Ensine o app a trocar medidas. Ex.: <b>1 xícara = 120 g</b> (farinha), <b>1 lata = 395 g</b>, <b>1 caixa = 12 lata</b>. Gramas, quilos, ml e litros o app já sabe converter.</span></div>
    ${orig && (orig.movs || []).length ? `<div class="fld"><span class="lbl">Últimas movimentações</span><div class="list">${orig.movs.slice(0, 8).map(m => `<div class="row"><span class="main"><span class="t">${esc(m.m)}</span><span class="s">${new Date(m.d).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span><span class="end"><b class="num ${m.q < 0 ? 'down' : 'up'}">${m.q > 0 ? '+' : ''}${esc(qtdEst(m.q, it.unidade))}</b></span></div>`).join('')}</div></div>` : ''}
    <div class="form-actions"><button class="btn primary block">Salvar</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? it.nome : 'Novo item no estoque', html, root => {
    const f = $('#fEst', root), box = $('#convs', root);
    box.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) b.parentElement.remove(); });
    $('#addConv', root).addEventListener('click', () => box.insertAdjacentHTML('beforeend', convRow({ medida: 'xícara', qtd: '', unidade: f.unidade.value === 'kg' ? 'g' : f.unidade.value })));
    // pesagens do preparo (as 5 últimas contam para a média)
    let pesagens = ((it.preparo && it.preparo.pesagens) || []).slice();
    const novaPesagem = () => { const un = parseQtd(f.prepUn.value) || 0, bruto = parseQtd(f.prepBruto.value), pronto = parseQtd(f.prepPronto.value); return bruto > 0 && pronto > 0 ? { d: hoje(), un, bruto, pronto } : null; };
    const preparoAtual = () => { const n = novaPesagem(), ps = n ? [n].concat(pesagens) : pesagens; return ps.length ? { como: f.prepComo.value.trim() || 'pronto para uso', pesagens: ps.slice(0, 20) } : null; };
    const mostrarPesagens = () => {
      $('#pesagens', root).innerHTML = pesagens.map((x, i) => `<div class="row"><span class="main"><span class="t">${dataCurta(x.d)} · ${x.un ? esc(fmtQtd(x.un, 'unidade')) + ' un · ' : ''}${esc(fmtQtd(x.bruto, 'g'))} g → ${esc(fmtQtd(x.pronto, 'g'))} g</span><span class="s">Rendeu ${Math.round(x.pronto / x.bruto * 100)}%${i >= 5 ? ' · antiga, não conta mais' : ''}</span></span><button type="button" class="rm" data-rm-pes="${i}" aria-label="Apagar pesagem">${I.x}</button></div>`).join('');
      const r = rendimento({ preparo: preparoAtual() });
      $('#prepResumo', root).innerHTML = r ? `Rende <b>${Math.round(r.fator * 100)}%</b>${r.porUn ? ` · 1 unidade inteira (~${esc(fmtQtd(Math.round(r.brutoPorUn), 'g'))} g) dá <b>~${esc(fmtQtd(Math.round(r.porUn), 'g'))} g</b> ${esc(r.como)}` : ''}${r.n > 1 ? ` · média de ${r.n} pesagens` : ''}` : '';
    };
    $('#pesagens', root).addEventListener('click', e => { const b = e.target.closest('[data-rm-pes]'); if (b) { pesagens.splice(Number(b.dataset.rmPes), 1); mostrarPesagens(); } });
    ['prepUn', 'prepBruto', 'prepPronto', 'prepComo'].forEach(n => f[n].addEventListener('input', mostrarPesagens));
    mostrarPesagens();
    const lerConv = () => $$('.conv-row', box).map(r => ({ medida: $('[name=cm]', r).value, qtd: parseQtd($('[name=cq]', r).value), unidade: $('[name=cu]', r).value })).filter(c => c.qtd > 0 && c.medida !== c.unidade);
    const precoUn = () => {
      const v = parseMoney(f.custo.value), q = parseQtd(f.custoQtd.value) || 1;
      if (!v) return { ok: true, custo: 0 };
      const fator = converterCompra(q, f.custoPor.value, { unidade: f.unidade.value, conv: lerConv(), preparo: preparoAtual() });
      return fator ? { ok: true, custo: v / fator } : { ok: false };
    };
    const dica = () => {
      const r = precoUn(), h = $('#esPrecoHint', root);
      if (!parseMoney(f.custo.value)) return;
      const miudo = ['g', 'ml'].includes(f.unidade.value) && r.custo < 100;
      h.innerHTML = r.ok ? (miudo ? `= <b>${brl(r.custo * 100)}</b> a cada 100 ${esc(f.unidade.value)}` : `= <b>${brl(r.custo)}</b> por ${esc(f.unidade.value)}`) +(parseQtd(f.qtd.value) ? ` · o que tem vale ${brl(r.custo * parseQtd(f.qtd.value))}` : '')
        : `<span class="down">Falta a conversão: adicione “1 ${esc(f.custoPor.value)} = … ${esc(f.unidade.value)}” abaixo.</span>`;
    };
    f.addEventListener('input', dica); f.addEventListener('change', dica); box.addEventListener('click', () => setTimeout(dica, 0)); dica();
    ligarExcluir(root, () => { apagar('estoque', orig.id); fecharFolha(); toast('Item excluído'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const nome = f.nome.value.trim(); if (!nome) { toast('Digite o nome do item'); f.nome.focus(); return; }
      const dup = list('estoque').find(x => norm(x.nome) === norm(nome) && (!orig || x.id !== orig.id));
      if (dup) { toast('Já existe “' + dup.nome + '” no estoque'); return; }
      let qtd = parseQtd(f.qtd.value);
      const preparo = preparoAtual();
      if (preparo && !ehPeso(f.unidade.value)) {
        // com preparo, o estoque é o peso pronto: quem estava em unidades passa a gramas
        const r = rendimento({ preparo });
        const q = converter(qtd, f.unidade.value, { unidade: 'g', conv: lerConv(), preparo }); qtd = q != null ? q : 0;
        f.unidade.value = 'g';
        toast('Agora o estoque de ' + nome + ' é controlado em gramas (pronto para uso)');
      }
      const conv = $$('.conv-row', box).map(r => ({ medida: $('[name=cm]', r).value, qtd: parseQtd($('[name=cq]', r).value), unidade: $('[name=cu]', r).value })).filter(c => c.qtd > 0 && c.medida !== c.unidade);
      const pr = precoUn();
      if (!pr.ok) { toast('Adicione a conversão do ' + f.custoPor.value + ' para calcular o preço'); return; }
      const valorPago = parseMoney(f.custo.value);
      const rec = Object.assign(orig || { movs: [] }, { nome, categoria: f.categoria.value, unidade: f.unidade.value, minimo: parseQtd(f.minimo.value), validade: f.validade.value || '', custo: pr.custo, custoRef: valorPago ? { valor: valorPago, qtd: parseQtd(f.custoQtd.value) || 1, por: f.custoPor.value } : null, conv, preparo });
      const antes = orig ? orig.qtd || 0 : 0;
      if (arred(qtd) !== arred(antes)) rec.movs = [{ d: nowIso(), q: arred(qtd - antes), m: orig ? 'Ajuste manual' : 'Cadastro' }].concat(rec.movs || []).slice(0, 40);
      rec.qtd = arred(qtd);
      put('estoque', rec); fecharFolha(); toast('Estoque salvo'); render();
    });
  });
}

function formFabricacao(id, preset = {}) {
  const orig = get('fabricacoes', id);
  const fb = orig ? JSON.parse(JSON.stringify(orig)) : Object.assign({ data: addDias(hoje(), 1), nome: '', itens: [{ fichaId: '', vezes: 1 }], extras: [], obs: '' }, preset);
  if (!fb.itens.length) fb.itens = [{ fichaId: '', vezes: 1 }];
  const fichas = list('fichas').sort(byNome), est = list('estoque').sort(byNome);
  const recRow = r => { const f = get('fichas', r.fichaId); return `<div class="fab-row"><input name="rnome" list="dl-fichas" value="${esc(f ? f.nome : r.nome || '')}" placeholder="Receita (ex.: Massa branca)" autocomplete="off" aria-label="Receita">
      <div class="stepper"><button type="button" data-st="-1" aria-label="Menos">−</button><input name="rvezes" inputmode="decimal" value="${esc(fmtQtd(r.vezes || 1, 'unidade'))}" aria-label="Quantas receitas"><button type="button" data-st="1" aria-label="Mais">+</button></div>
      <button type="button" class="rm" data-rm aria-label="Remover receita">${I.x}</button>${r.feito ? '<input type="hidden" name="rfeito" value="1">' : '<input type="hidden" name="rfeito" value="">'}</div>`; };
  const extRow = x => `<div class="ext-row"><input name="xnome" list="dl-est" value="${esc(x.nome)}" placeholder="Ex.: Potes 250 ml" autocomplete="off" aria-label="Item">
      <input name="xqtd" inputmode="decimal" value="${esc(x.qtd ? fmtQtd(x.qtd, 'g') : '')}" placeholder="Qtd" aria-label="Quantidade">
      <select name="xun" aria-label="Unidade">${opts(UNID_ESTOQUE.includes(x.unidade) ? UNID_ESTOQUE : [x.unidade, ...UNID_ESTOQUE], x.unidade || 'un')}</select>
      <button type="button" class="rm" data-rm aria-label="Remover item">${I.x}</button></div>`;
  const html = `<form class="f" id="fFab">
    <div class="grid2">${fld('fb-data', 'Dia de fabricar', inp('fb-data', 'data', fb.data, 'type="date"'))}${fld('fb-nome', 'Nome', inp('fb-nome', 'nome', fb.nome, 'placeholder="Opcional"'))}</div>
    <datalist id="dl-fichas">${fichas.map(f => `<option value="${esc(f.nome)}">`).join('')}</datalist>
    <datalist id="dl-est">${est.map(x => `<option value="${esc(x.nome)}">`).join('')}</datalist>
    <div class="fld"><span class="lbl">Receitas e quantas vezes cada uma</span><div class="items" id="fbRecs">${fb.itens.map(recRow).join('')}</div>
      <button type="button" class="btn soft" id="addRec">${I.plus}Adicionar receita</button>
      <span class="hint">Pode digitar uma receita nova: ela é criada no caderno para você completar os ingredientes depois.</span></div>
    <div class="fld"><span class="lbl">Embalagens e outros itens</span><div class="items" id="fbExt">${(fb.extras || []).map(extRow).join('')}</div>
      <button type="button" class="btn soft" id="addExt">${I.plus}Adicionar embalagem ou item</button>
      <span class="hint">Ex.: 40 potes, 40 colheres, 40 etiquetas. Também são descontados do estoque ao concluir.</span></div>
    ${fld('fb-obs', 'Observações', `<textarea id="fb-obs" name="obs" rows="2">${esc(fb.obs || '')}</textarea>`)}
    <div class="form-actions"><button class="btn primary block">${orig ? 'Salvar' : 'Marcar fabricação'}</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? 'Editar fabricação' : 'Nova fabricação', html, root => {
    const f = $('#fFab', root), recs = $('#fbRecs', root), ext = $('#fbExt', root);
    [recs, ext].forEach(b => b.addEventListener('click', e => {
      const rm = e.target.closest('[data-rm]'); if (rm) { rm.closest('.fab-row, .ext-row').remove(); return; }
      const st = e.target.closest('[data-st]'); if (st) { const q = st.parentElement.querySelector('input'), v = parseQtd(q.value) || 1, up = Number(st.dataset.st) > 0; q.value = fmtQtd(up ? (v < 1 ? 1 : v + 1) : (v <= 1 ? 0.5 : v - 1), 'unidade'); }
    }));
    $('#addRec', root).addEventListener('click', () => { recs.insertAdjacentHTML('beforeend', recRow({ vezes: 1 })); $$('[name=rnome]', recs).pop().focus(); });
    $('#addExt', root).addEventListener('click', () => { ext.insertAdjacentHTML('beforeend', extRow({ nome: '', qtd: '', unidade: 'un' })); $$('[name=xnome]', ext).pop().focus(); });
    ext.addEventListener('change', e => { if (e.target.name === 'xnome') { const it = itemPorNome(e.target.value); if (it) e.target.parentElement.querySelector('[name=xun]').value = it.unidade; } });
    ligarExcluir(root, () => { apagar('fabricacoes', orig.id); fecharFolha(); toast('Fabricação excluída'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const criadas = [];
      const itens = $$('.fab-row', recs).map(r => {
        const nome = $('[name=rnome]', r).value.trim(); if (!nome) return null;
        let fi = list('fichas').find(x => norm(x.nome) === norm(nome));
        if (!fi) { fi = put('fichas', { nome, saborId: '', rendimento: 0, unidadeRend: 'potes', ingredientes: [], passos: [], obs: '' }); criadas.push(nome); }
        return { fichaId: fi.id, vezes: parseQtd($('[name=rvezes]', r).value) || 1, feito: !!$('[name=rfeito]', r).value };
      }).filter(Boolean);
      if (!itens.length) { toast('Adicione pelo menos uma receita'); return; }
      const extras = $$('.ext-row', ext).map(r => ({ nome: $('[name=xnome]', r).value.trim(), qtd: parseQtd($('[name=xqtd]', r).value), unidade: $('[name=xun]', r).value })).filter(x => x.nome && x.qtd > 0);
      const salvo = put('fabricacoes', Object.assign(orig || { status: 'planejada' }, { data: f.data.value || hoje(), nome: f.nome.value.trim(), itens, extras, obs: f.obs.value.trim() }, preset.pedidos && !orig ? { pedidos: preset.pedidos } : {}));
      fecharFolha(); render();
      toast(criadas.length ? `Fabricação marcada. ${criadas.length === 1 ? 'Receita criada' : 'Receitas criadas'} no caderno: ${criadas.join(', ')}` : 'Fabricação marcada');
      setTimeout(() => verFabricacao(salvo.id), 300);
    });
  });
}

function verFabricacao(id) {
  const fb = get('fabricacoes', id); if (!fb) return;
  const concl = fb.status === 'concluida';
  const nec = concl ? [] : necessidades([fb]);
  const faltam = nec.filter(n => n.falta > 0 || !n.cadastrado);
  let custo = 0, semPreco = 0;
  (fb.itens || []).forEach(r => { const f = get('fichas', r.fichaId); if (!f) return; const c = custoFicha(f); custo += c.total * (r.vezes || 1); semPreco += c.semPreco.length; });
  (fb.extras || []).forEach(x => { const it = itemPorNome(x.nome), q = converter(x.qtd, x.unidade, it), p = precoItem(it); if (q != null && p) custo += q * p; else semPreco++; });
  const html = `<div class="kpis"><div class="kpi hero"><span class="l">${cap(DIAS[parseYmd(fb.data).getDay()])}, ${dataCurta(fb.data)} · ${concl ? 'concluída' : quando(fb.data)}</span><span class="n">${(fb.itens || []).reduce((s, r) => s + (r.vezes || 1), 0)} receitas</span>
      <span class="d">Custo estimado ${brl(custo)}${semPreco ? ` · ${semPreco} itens sem preço` : ''}</span></div></div>
    <section class="sec"><div class="sec-h"><h2>Receitas</h2></div><div class="list">${(fb.itens || []).map((r, k) => {
      const f = get('fichas', r.fichaId); if (!f) return '';
      const vazia = !(f.ingredientes || []).length;
      return `<div class="row"><span class="main"><span class="t ${r.feito ? 'feito' : ''}">${fmtQtd(r.vezes || 1, 'unidade')}× ${esc(f.nome)}</span>
        <span class="s">${r.feito ? 'Feita' : vazia ? 'Ainda sem ingredientes' : (f.ingredientes || []).length + ' ingredientes · ' + (f.passos || []).length + ' passos'}</span></span>
        <span class="end">${vazia ? `<button class="btn small soft" data-act="edit-ficha" data-id="${f.id}">Completar</button>` : !r.feito && !concl ? `<button class="btn small primary" data-act="guia-fab" data-id="${fb.id}" data-k="${k}">${I.play}Fazer</button>` : r.feito ? `<span class="pill ok">Feita</span>` : ''}</span></div>`;
    }).join('')}</div></section>
    ${(fb.extras || []).length ? `<section class="sec"><div class="sec-h"><h2>Embalagens e itens</h2></div><div class="list">${fb.extras.map(x => `<div class="row"><span class="main"><span class="t">${esc(x.nome)}</span></span><span class="end"><b class="num">${esc(qtdEst(x.qtd, x.unidade))}</b></span></div>`).join('')}</div></section>` : ''}
    ${!concl ? `<section class="sec"><div class="sec-h"><h2>Tem no estoque?</h2>${faltam.length ? `<span class="pill bad">${faltam.length} ${faltam.length === 1 ? 'pendência' : 'pendências'}</span>` : nec.length ? '<span class="pill ok">Tem tudo</span>' : ''}</div>
      ${nec.length ? `<div class="list">${nec.map(linhaNec).join('')}</div>` : `<p class="sub">Complete os ingredientes das receitas para o app comparar com o estoque.</p>`}</section>` : ''}
    ${fb.obs ? `<div class="note"><div>${esc(fb.obs)}</div></div>` : ''}
    <div class="form-actions">
      ${!concl ? `<button class="btn primary block" data-act="ir-lista-fab" data-id="${fb.id}">${I.list}Lista de compras desta fabricação</button>
      <button class="btn soft block" data-act="fab-concluir" data-id="${fb.id}">${I.check}Concluir e descontar do estoque</button>` : ''}
      <button class="btn block" data-act="edit-fab" data-id="${fb.id}">Editar</button></div>`;
  abrirFolha(nomeFab(fb), html);
}

function concluirFabricacao(id) {
  const fb = get('fabricacoes', id); if (!fb) return;
  let ok = 0, fora = 0;
  const motivo = 'Fabricação de ' + dataCurta(fb.data);
  (fb.itens || []).forEach(r => { if (r.feito) return; const f = get('fichas', r.fichaId); if (!f) return; const b = baixarFicha(f, r.vezes || 1, motivo); ok += b.ok; fora += b.fora; r.feito = true; });
  (fb.extras || []).forEach(x => { const it = itemPorNome(x.nome), q = converter(x.qtd, x.unidade, it); if (q == null) { fora++; return; } movimentar(it, -q, motivo); ok++; });
  put('fabricacoes', Object.assign(fb, { status: 'concluida', concluidaEm: nowIso() }));
  fecharFolha(); render();
  toast(`Fabricação concluída. ${ok} ${ok === 1 ? 'item descontado' : 'itens descontados'} do estoque${fora ? ` · ${fora} fora do estoque` : ''}`);
}

/* ---------- cartão no Início ---------- */
function cardFabricacaoInicio() {
  const fb = fabsPlanejadas()[0];
  const alerta = list('estoque').filter(i => statusItem(i).length).length;
  let html = '';
  if (fb) {
    const nec = necessidades([fb]), faltam = nec.filter(n => n.falta > 0 || !n.cadastrado).length, d = diffDias(fb.data, hoje());
    html += `<section class="fab-card"><div class="sec-h"><h2>${I.factory}Próxima fabricação</h2><button class="link" data-act="ir-sub" data-id="fabricacoes">Ver todas</button></div>
      <button class="fab-body" data-act="ver-fab" data-id="${fb.id}"><span class="day-mini ${d < 0 ? 'late' : ''}"><small>${DIAS_C[parseYmd(fb.data).getDay()]}</small><b>${parseYmd(fb.data).getDate()}</b></span>
        <span class="main"><span class="t">${esc(resumoFab(fb))}</span><span class="s">${quando(fb.data)} · ${faltam ? `<b class="down">${faltam} ${faltam === 1 ? 'item falta' : 'itens faltam'}</b>` : nec.length ? 'tem tudo no estoque' : 'receitas sem ingredientes ainda'}</span></span>${I.chev}</button>
      <div class="card-actions"><button class="btn small primary" data-act="ir-lista-fab" data-id="${fb.id}">${I.list}Lista de compras</button><button class="btn small" data-act="ir-sub" data-id="estoque">${I.box}Estoque${alerta ? ` <span class="pill bad">${alerta}</span>` : ''}</button></div></section>`;
  } else {
    html += `<button class="conf-cta soft" data-act="nova-fab">${I.factory}<span><b>Marcar próxima fabricação</b><small>O app compara com o estoque e monta a lista de compras</small></span>${I.chev}</button>`;
  }
  return html;
}

/* ---------- produção a partir dos pedidos (modo confeiteira) ---------- */
function receitasDosPedidos(grupos) {
  const m = {}, extras = {};
  grupos.forEach(g => {
    const s = get('sabores', g.sid), comp = (s && s.composicao) || [];
    if (comp.length) {
      comp.forEach(c => {
        if (c.tipo === 'ficha') { const f = get('fichas', c.fichaId); const pr = c.potes || (f && f.rendimento) || 0; if (f && pr) m[f.id] = (m[f.id] || 0) + g.potes / pr; }
        else { const it = get('estoque', c.estoqueId); if (it) { const k = it.id; extras[k] = extras[k] || { nome: it.nome, qtd: 0, unidade: c.unidade }; extras[k].qtd += (c.qtd || 0) * g.potes; } }
      });
    } else if (g.ficha) m[g.ficha.id] = (m[g.ficha.id] || 0) + g.vezes;
  });
  return { itens: Object.entries(m).map(([fichaId, v]) => ({ fichaId, vezes: Math.max(0.5, Math.ceil(v * 2 - 1e-6) / 2) })), extras: Object.values(extras).map(x => Object.assign(x, { qtd: arred(x.qtd) })) };
}

/* ================= receitas iniciais da Bia (5/12) ================= */
const SEED = { mb: 'b1a00000-0000-4000-8000-0000000000a1', mp: 'b1a00000-0000-4000-8000-0000000000a2', rec: 'b1a00000-0000-4000-8000-0000000000a3', milho: 'b1a00000-0000-4000-8000-0000000000a4', fab: 'b1a00000-0000-4000-8000-0000000000b1' };
function seedFabricacao512() {
  if (window.BIA_DEMO || cfg.seed512) return;
  if (cfg.session && !cfg.lastPull) return; // espera a primeira sincronização para não duplicar
  const novaFicha = (id, nome) => { if (!db.fichas[id]) put('fichas', { id, nome, saborId: '', rendimento: 0, unidadeRend: 'potes', ingredientes: [], passos: [], obs: '' }); };
  novaFicha(SEED.mb, 'Massa branca'); novaFicha(SEED.mp, 'Massa preta'); novaFicha(SEED.rec, 'Recheio'); novaFicha(SEED.milho, 'Bolo de milho');
  if (!db.fabricacoes[SEED.fab]) put('fabricacoes', { id: SEED.fab, data: '2026-12-05', nome: '', status: 'planejada', obs: '',
    itens: [{ fichaId: SEED.mb, vezes: 1 }, { fichaId: SEED.mp, vezes: 1 }, { fichaId: SEED.rec, vezes: 1 }, { fichaId: SEED.milho, vezes: 2 }], extras: [] });
  cfg.seed512 = true; saveCfg();
}

/* ================= ações ================= */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  const naFolha = !!el.closest('#sheet');
  const depois = fn => { if (naFolha) { sheetOnClose = fn; fecharFolha(); } else fn(); };
  switch (act) {
    case 'est-filtro': ui.estFiltro = id; render(); break;
    case 'novo-estoque': depois(() => formEstoque(null, id ? { nome: id, unidade: UNID_ESTOQUE.includes(unidN(el.dataset.u)) ? unidN(el.dataset.u) : 'un' } : {})); break;
    case 'edit-estoque': depois(() => formEstoque(id)); break;
    case 'nova-fab': depois(() => formFabricacao(null)); break;
    case 'edit-fab': depois(() => formFabricacao(id)); break;
    case 'ver-fab': depois(() => verFabricacao(id)); break;
    case 'fab-concluir': {
      if (!el.classList.contains('armed')) { el.classList.add('armed', 'danger'); el.textContent = 'Toque de novo para descontar do estoque'; setTimeout(() => { if (el.isConnected) { el.classList.remove('armed', 'danger'); el.textContent = 'Concluir e descontar do estoque'; } }, 4000); break; }
      concluirFabricacao(id); break;
    }
    case 'guia-fab': {
      const fb = get('fabricacoes', id), r = fb && fb.itens[Number(el.dataset.k)];
      if (r) depois(() => iniciarGuia(r.fichaId, r.vezes || 1, fb.pedidos || [], { fabId: fb.id, k: Number(el.dataset.k) }));
      break;
    }
    case 'ir-lista-fab': depois(() => { ui.listaFabs = [id]; conf.ativo = false; saveConf(); ui.tab = 'mais'; ui.sub = 'lista'; render(); window.scrollTo(0, 0); }); break;
    case 'lista-fab': { const s = new Set(ui.listaFabs || []); s.has(id) ? s.delete(id) : s.add(id); ui.listaFabs = Array.from(s); render(); break; }
    case 'lista-check': { const c = LS.get(K_LISTA, {}); if (el.checked) c[id] = true; else delete c[id]; LS.set(K_LISTA, c); render(); break; }
    case 'lista-registrar': {
      const c = LS.get(K_LISTA, {}), linhas = (vListaCompras._linhas || []).filter(l => c[l.k]);
      if (!linhas.length) break;
      formCompra(null, { local: linhas.find(l => l.onde)?.onde || '', categoria: linhas.every(l => l.it && l.it.categoria === 'Embalagem') ? 'Embalagens' : 'Ingredientes', itens: linhas.map(l => ({ produto: l.nome, qtd: l.comprar, unidade: l.unidade, valor: l.estimado || 0 })), limparLista: true, manualIds: linhas.map(l => l.manual).filter(Boolean) });
      break;
    }
    case 'conf-fab': {
      const { grupos } = planoProducao(), r = receitasDosPedidos(grupos);
      const pedidos = Array.from(new Set(grupos.flatMap(g => g.linhas.filter(l => !conf.excl[l.p.id]).map(l => l.p.id))));
      const primeira = conf.dias.filter(d => d !== '0000-00-00').sort()[0];
      formFabricacao(null, { data: primeira && primeira > hoje() ? addDias(primeira, -1) : hoje(), itens: r.itens, extras: r.extras, pedidos });
      break;
    }
  }
});

/* ================= dados de exemplo do estoque ================= */
const _carregarExemplo = carregarExemplo;
carregarExemplo = function () {
  _carregarExemplo();
  const h = hoje(), E = {};
  [['Leite condensado', 'Ingrediente', 'lata', 8, 6, [{ medida: 'lata', qtd: 395, unidade: 'g' }]], ['Creme de leite', 'Ingrediente', 'caixa', 3, 6, [{ medida: 'caixa', qtd: 200, unidade: 'g' }]],
    ['Coco ralado', 'Ingrediente', 'pacote', 1, 2, [{ medida: 'pacote', qtd: 100, unidade: 'g' }]], ['Manteiga', 'Ingrediente', 'g', 400, 200, [{ medida: 'colher de sopa', qtd: 14, unidade: 'g' }]],
    ['Chocolate em pó 50%', 'Ingrediente', 'kg', 0.4, 0.5, [{ medida: 'colher de sopa', qtd: 7, unidade: 'g' }]], ['Leite Ninho', 'Ingrediente', 'lata', 1, 1, []],
    ['Potes 250 ml com tampa', 'Embalagem', 'un', 60, 50, []], ['Colheres descartáveis', 'Embalagem', 'pacote', 2, 1, [{ medida: 'pacote', qtd: 50, unidade: 'un' }]], ['Etiquetas', 'Embalagem', 'un', 30, 40, []]]
    .forEach(([nome, categoria, unidade, qtd, minimo, conv]) => { E[nome] = put('estoque', { nome, categoria, unidade, qtd, minimo, conv, movs: [], demo: true, validade: nome === 'Creme de leite' ? addDias(h, 4) : '' }); });
  const pre = list('fichas').find(f => f.nome === 'Prestígio' && f.demo), bri = list('fichas').find(f => f.nome === 'Brigadeiro' && f.demo);
  const sp = list('sabores').find(s => s.nome === 'Prestígio' && s.demo);
  if (sp && pre) put('sabores', Object.assign(sp, { composicao: [{ tipo: 'ficha', fichaId: pre.id, potes: 10 }, { tipo: 'item', estoqueId: E['Potes 250 ml com tampa'].id, qtd: 1, unidade: 'un' }, { tipo: 'item', estoqueId: E['Etiquetas'].id, qtd: 1, unidade: 'un' }] }));
  if (pre && bri) put('fabricacoes', { data: addDias(h, 3), nome: '', status: 'planejada', demo: true, obs: '',
    itens: [{ fichaId: pre.id, vezes: 2 }, { fichaId: bri.id, vezes: 1 }], extras: [{ nome: 'Potes 250 ml com tampa', qtd: 32, unidade: 'un' }, { nome: 'Etiquetas', qtd: 32, unidade: 'un' }] });
};


/* ================= preço ideal de compra ================= */
const DIAS_IDEAL = 180;
function comprasDoItem(nome) {
  const item = itemPorNome(nome), base = item ? item.nome : nome;
  const cs = Object.values(historicoProdutos()).filter(p => nomeParecido(p.nome, base)).flatMap(p => p.compras.map(x => Object.assign({ produto: p.nome }, x)));
  cs.sort((x, y) => (x.data < y.data ? 1 : x.data > y.data ? -1 : 0));
  if (item) cs.forEach(x => { const f = converterCompra(1, x.unidade, item); x.porEst = f ? x.unit / f : null; });
  return { item, cs };
}
/* menor preço pago nos últimos 6 meses, mostrado na embalagem da última compra */
function precoIdeal(nome) {
  const { item, cs } = comprasDoItem(nome);
  if (item && item.custoRef && item.custoRef.valor) {
    const r = item.custoRef, q = r.qtd || 1;
    return { valor: Math.round(r.valor / q), unidade: r.por || item.unidade, ref: true, n: cs.length, nome: item.nome };
  }
  if (!cs.length) return null;
  const recentes = cs.filter(x => diffDias(hoje(), x.data) <= DIAS_IDEAL), base = recentes.length ? recentes : cs;
  const un = cs[0].unidade;
  if (item) {
    const cands = base.filter(x => x.porEst != null), f = converterCompra(1, un, item);
    if (cands.length && f) {
      const best = cands.reduce((m, x) => x.porEst < m.porEst ? x : m);
      return { valor: Math.round(best.porEst * f), unidade: un, data: best.data, local: best.local, n: cs.length, nome: item.nome };
    }
  }
  const cands = base.filter(x => x.unidade === un);
  const best = cands.reduce((m, x) => x.unit < m.unit ? x : m);
  return { valor: best.unit, unidade: un, data: best.data, local: best.local, n: cs.length, nome: item ? item.nome : nome };
}
function idealChip(nome) {
  const pi = nome && precoIdeal(nome);
  if (!pi) return '';
  return `<span class="ideal-chip" role="button" tabindex="0" data-act="ver-ideal" data-id="${esc(nome)}" aria-label="Ver histórico de preços de ${esc(pi.nome)}">${I.hist}Ideal ${brl(pi.valor)}/${esc(pi.unidade)}</span>`;
}
function verHistoricoIdeal(nome) {
  const { item, cs } = comprasDoItem(nome);
  const pi = precoIdeal(nome);
  if (!pi) { toast('Ainda não há compras nem valor de referência deste produto'); return; }
  if (!cs.length) {
    abrirFolha(pi.nome, `<div class="kpis"><div class="kpi hero"><span class="l">Valor de referência</span><span class="n">${brl(pi.valor)} <small>por ${esc(pi.unidade)}</small></span>
      <span class="d">Informado por vocês. Quando registrarem compras, o histórico aparece aqui.</span></div></div>
      ${item ? `<button class="btn block" data-act="edit-estoque" data-id="${item.id}">Mudar valor de referência</button>` : ''}`);
    return;
  }
  const un = pi.unidade, f = item ? converterCompra(1, un, item) : null;
  const naEmb = x => item && x.porEst != null && f ? Math.round(x.porEst * f) : (x.unidade === un ? x.unit : null);
  const vals = cs.map(naEmb).filter(v => v != null);
  const media = vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
  const ult = naEmb(cs[0]);
  const por100 = item && ['g', 'ml'].includes(item.unidade);
  abrirFolha(pi.nome, `<div class="kpis">
      <div class="kpi hero"><span class="l">${pi.ref ? 'Valor de referência' : 'Preço ideal de compra'}</span><span class="n">${brl(pi.valor)} <small>por ${esc(un)}</small></span>
        <span class="d">${pi.ref ? 'Informado por vocês' + (item ? ` · <button class="link" data-act="edit-estoque" data-id="${item.id}" style="color:inherit;text-decoration:underline">mudar</button>` : '') : `Menor preço pago nos últimos 6 meses · ${esc(pi.local || 'local não informado')}, ${dataCurta(pi.data)}`}</span></div>
      <div class="kpi"><span class="l">Última compra</span><span class="n">${ult != null ? brl(ult) : '—'}</span><span class="d">${esc(cs[0].local || '—')} · ${dataCurta(cs[0].data)}${ult != null && ult > pi.valor ? ` · <span class="down">+${brl(ult - pi.valor)}</span>` : ''}</span></div>
      <div class="kpi"><span class="l">Preço médio</span><span class="n">${media != null ? brl(media) : '—'}</span><span class="d">${cs.length} ${cs.length === 1 ? 'compra' : 'compras'}</span></div></div>
    <section class="sec"><div class="sec-h"><h2>Histórico de compras</h2><span class="eyebrow">por ${esc(un)}</span></div>
    <div class="list">${cs.map(x => {
      const v = naEmb(x), acima = v != null && v > pi.valor;
      return `<button class="row" data-act="edit-compra" data-id="${x.compraId}"><span class="main"><span class="t">${dataCurta(x.data)} · ${esc(x.local || 'local não informado')}</span>
        <span class="s">${esc(fmtQtd(x.qtd, 'unidade'))} ${esc(x.unidade)} · pagou ${brl(x.valor)}${por100 && x.porEst != null ? ` · ${brl(x.porEst * 100)} a cada 100 ${esc(item.unidade)}` : ''}</span></span>
        <span class="end"><span class="v">${v != null ? brl(v) : brl(x.unit) + '/' + esc(x.unidade)}</span>${v != null ? (v === pi.valor ? '<span class="pill ok">Ideal</span>' : acima ? `<span class="pill">+${brl(v - pi.valor)}</span>` : '') : ''}</span></button>`;
    }).join('')}</div></section>`);
}
verHistoricoProduto = function (chave) { const p = historicoProdutos()[chave]; if (p) verHistoricoIdeal(p.nome); };
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act="ver-ideal"]'); if (!el) return;
  e.preventDefault();
  const id = el.dataset.id;
  if (el.closest('#sheet')) { sheetOnClose = () => verHistoricoIdeal(id); fecharFolha(); } else verHistoricoIdeal(id);
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.ideal-chip')) { e.preventDefault(); e.target.click(); } });


/* ================= compra pela foto da nota (via Claude) ================= */
const UN_ALIAS = { und: 'un', unid: 'un', unidade: 'un', unidades: 'un', uni: 'un', pc: 'un', pç: 'un', 'peça': 'un', 'peças': 'un', latas: 'lata', caixas: 'caixa', cx: 'caixa', pacotes: 'pacote', pct: 'pacote', pcte: 'pacote', potes: 'pote', 'dúzias': 'dúzia', duzia: 'dúzia', bandejas: 'bandeja', fardos: 'fardo', rolos: 'rolo', l: 'L', lt: 'L', litro: 'L', litros: 'L', quilo: 'kg', quilos: 'kg', gramas: 'g', gr: 'g' };
const normUn = u => { u = String(u || '').trim().replace(/\.$/, ''); const lu = u.toLowerCase(); return UN_ALIAS[lu] || (UNID_COMPRA.includes(lu) ? lu : lu === 'l' ? 'L' : u || 'un'); };
const numNota = s => { s = String(s || '').trim(); if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, ''); return parseQtd(s); };
function lerTextoNota(txt) {
  const r = { itens: [] };
  String(txt || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(l => {
    if (/^(```|BIA-COMPRA)/i.test(l)) return;
    const m = l.match(/^(data|local|loja|mercado|categoria)\s*:\s*(.+)$/i);
    if (m) {
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === 'data') { const d = v.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/), iso = v.match(/\d{4}-\d{2}-\d{2}/); r.data = iso ? iso[0] : d ? (d[3].length === 2 ? '20' + d[3] : d[3]) + '-' + pad(d[2]) + '-' + pad(d[1]) : ''; }
      else if (k === 'categoria') r.categoria = CAT_COMPRA.find(c => norm(c) === norm(v)) || 'Ingredientes';
      else r.local = v;
      return;
    }
    if (!l.includes('|')) return;
    const c = l.split('|').map(x => x.trim());
    if (c.length < 4 || !c[0] || /^produto$/i.test(c[0])) return;
    const item = { produto: c[0].replace(/^[-*•\d.)\s]+(?=\D)/, '').trim(), qtd: numNota(c[1]) || 1, unidade: normUn(c[2]), valor: parseMoney(c[3]) };
    const e = c[4] && c[4].match(/([\d.,]+)\s*([A-Za-zçÇ]+)/);
    if (e) { const un = normUn(e[2]); if (FAM[un]) item.emb = { qtd: numNota(e[1]), unidade: un }; }
    if (item.produto && item.valor > 0) r.itens.push(item);
  });
  return r;
}
function pedidoParaClaude() {
  const nomes = list('estoque').filter(i => !i.demo).map(i => i.nome).sort((x, y) => x.localeCompare(y, 'pt-BR'));
  return `Leia a foto da nota fiscal que vou mandar e me devolva SOMENTE um bloco de texto neste formato, para eu colar no Bia App:

BIA-COMPRA
data: DD/MM/AAAA
local: nome do mercado
categoria: Ingredientes
Produto | quantidade | unidade | valor total pago | tamanho de 1 embalagem

Regras:
- Uma linha por produto, separando os campos com a barra vertical |.
- unidade: un, kg, g, L, ml, lata, caixa, pacote, pote, dúzia, bandeja, fardo ou rolo.
- valor total pago = o que paguei naquela linha, já com descontos. Use vírgula nos centavos (ex.: 37,80) e não use ponto de milhar.
- tamanho de 1 embalagem: o peso ou volume de uma unidade quando aparecer na descrição (ex.: 500 g, 395 g, 1 L). Se não souber, deixe vazio.
- categoria: Ingredientes, Embalagens, Gás e energia, Transporte, Equipamentos ou Outros (a que tiver mais itens).
- Escreva o nome do produto de forma simples, sem códigos.${nomes.length ? ' Quando for um destes itens do meu estoque, use exatamente o mesmo nome: ' + nomes.join(', ') + '.' : ''}
- Se alguma coisa estiver ilegível, escreva a linha mesmo assim e me avise embaixo do bloco.`;
}
function colarNota() {
  abrirFolha('Compra pela foto da nota', `<ol class="passos-nota">
      <li><b>Copie o pedido</b> e abra o app do Claude.<button type="button" class="btn primary block" id="ntCopiar">${I.copy}Copiar pedido para o Claude</button><div class="copia" id="ntPedido" hidden></div></li>
      <li><b>No Claude</b>, cole o pedido, anexe a foto da nota e envie.</li>
      <li><b>Copie a resposta</b> do Claude (o bloco que começa com BIA-COMPRA) e volte aqui.</li>
      <li><b>Cole abaixo</b> e toque em Montar compra.
        <textarea id="ntTexto" rows="7" placeholder="BIA-COMPRA&#10;data: 02/12/2026&#10;local: Atacadão&#10;Leite condensado | 12 | lata | 89,40 | 395 g"></textarea>
        <div class="card-actions"><button type="button" class="btn soft" id="ntColar">${I.copy}Colar</button><button type="button" class="btn primary" id="ntMontar">${I.check}Montar compra</button></div>
        <p class="hint" id="ntInfo"></p></li></ol>
    <p class="hint">Na próxima tela você confere cada produto e o preço antes de salvar. Ao salvar, o estoque é atualizado.</p>`, root => {
    const ta = $('#ntTexto', root), info = $('#ntInfo', root);
    try { const salvo = sessionStorage.getItem('bia.nota'); if (salvo) ta.value = salvo; } catch (e) {}
    const atualizar = () => {
      try { sessionStorage.setItem('bia.nota', ta.value); } catch (e) {}
      const r = lerTextoNota(ta.value);
      info.textContent = ta.value.trim() ? (r.itens.length ? `${r.itens.length} ${r.itens.length === 1 ? 'produto encontrado' : 'produtos encontrados'} · total ${brl(r.itens.reduce((s, i) => s + i.valor, 0))}` : 'Nenhum produto encontrado. Confira se colou o bloco inteiro.') : '';
    };
    ta.addEventListener('input', atualizar); atualizar();
    $('#ntCopiar', root).addEventListener('click', () => {
      const txt = pedidoParaClaude(), box = $('#ntPedido', root);
      const mostrar = () => { box.textContent = txt; box.hidden = false; const rg = document.createRange(); rg.selectNodeContents(box); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); toast('Texto selecionado: toque em Copiar'); };
      try { navigator.clipboard.writeText(txt).then(() => toast('Pedido copiado! Agora abra o Claude.'), mostrar); } catch (e) { mostrar(); }
    });
    $('#ntColar', root).addEventListener('click', async () => {
      try { const t = await navigator.clipboard.readText(); if (t) { ta.value = t; atualizar(); return; } } catch (e) {}
      ta.focus(); toast('Toque e segure no campo e escolha Colar');
    });
    $('#ntMontar', root).addEventListener('click', () => {
      const r = lerTextoNota(ta.value);
      if (!r.itens.length) { toast('Nenhum produto encontrado no texto colado'); ta.focus(); return; }
      try { sessionStorage.removeItem('bia.nota'); } catch (e) {}
      sheetOnClose = () => formCompra(null, { data: r.data || hoje(), local: r.local || '', categoria: r.categoria || 'Ingredientes', itens: r.itens });
      fecharFolha();
    });
  });
}
document.addEventListener('click', e => { if (e.target.closest('[data-act="colar-nota"]')) colarNota(); });


/* ================= custos indiretos: gás, luz, gasolina ================= */
const CUSTOS_PADRAO = { ativo: true, gas: { preco: 0, dias: 30 }, tarifa: 95, aparelhos: [], gasolina: { viagens: 0, km: 0, consumo: 10, preco: 0 }, outros: [], potesMes: 0, margemAlvo: 60 };
const custosCfg = () => { const c = ajustes().custos || {}; return Object.assign({}, CUSTOS_PADRAO, c, { gas: Object.assign({}, CUSTOS_PADRAO.gas, c.gas), gasolina: Object.assign({}, CUSTOS_PADRAO.gasolina, c.gasolina) }); };
/* faixa "15 a 20" ou "15-20" vira a média */
function parseFaixa(s) {
  const m = String(s || '').match(/^\s*(\d+(?:[.,]\d+)?)\s*(?:-|a|até|ate|~)\s*(\d+(?:[.,]\d+)?)\s*$/i);
  return m ? (parseQtd(m[1]) + parseQtd(m[2])) / 2 : parseQtd(s);
}
function custosMensais(c = custosCfg()) {
  const gas = c.gas.preco && c.gas.dias ? Math.round(c.gas.preco * 30 / c.gas.dias) : 0;
  const energia = Math.round((c.aparelhos || []).reduce((s, x) => s + (x.watts || 0) / 1000 * (x.horas || 0), 0) * (c.tarifa || 0));
  const g = c.gasolina, gasolina = g.viagens && g.km && g.consumo && g.preco ? Math.round(g.viagens * g.km / g.consumo * g.preco) : 0;
  const outros = (c.outros || []).reduce((s, x) => s + (x.valor || 0), 0);
  return { gas, energia, gasolina, outros, total: gas + energia + gasolina + outros };
}
function potesPorMes(c = custosCfg()) {
  if (c.potesMes) return { n: c.potesMes, auto: false };
  const ms = [1, 2, 3].map(i => resumoMes(mesShift(mesAtual(), -i)).nPotes).filter(n => n > 0);
  return { n: ms.length ? Math.round(ms.reduce((s, n) => s + n, 0) / ms.length) : 0, auto: true };
}
let _rateio = null;
function rateioPote() {
  if (_rateio && Date.now() - _rateio.t < 1500) return _rateio.v;
  const v = calcRateio(); _rateio = { t: Date.now(), v }; return v;
}
function calcRateio() {
  const c = custosCfg(); if (!c.ativo) return 0;
  const t = custosMensais(c).total, pm = potesPorMes(c).n;
  return t && pm ? Math.round(t / pm) : 0;
}
const precoSugerido = custo => { const m = custosCfg().margemAlvo || 0; return m > 0 && m < 95 ? Math.ceil(custo / (1 - m / 100) / 50) * 50 : 0; };

function vCustos() {
  const c = custosCfg(), cm = custosMensais(c), pm = potesPorMes(c);
  const apRow = x => `<div class="ap-row"><input name="apNome" value="${esc(x.nome || '')}" placeholder="Aparelho (ex.: batedeira)" aria-label="Aparelho">
    <label><input name="apW" inputmode="numeric" value="${esc(x.watts || '')}" placeholder="0" aria-label="Potência em watts"><span>W</span></label>
    <label><input name="apH" inputmode="decimal" value="${esc(x.horas ? fmtQtd(x.horas, 'g') : '')}" placeholder="0" aria-label="Horas por mês"><span>h/mês</span></label>
    <button type="button" class="rm" data-rm aria-label="Remover aparelho">${I.x}</button></div>`;
  const outRow = x => `<div class="out-row"><input name="ouNome" value="${esc(x.nome || '')}" placeholder="Ex.: MEI, internet, aluguel do espaço" aria-label="Despesa">
    <div class="money"><input name="ouValor" inputmode="decimal" value="${moneyVal(x.valor)}" placeholder="0,00" aria-label="Valor por mês"></div>
    <button type="button" class="rm" data-rm aria-label="Remover despesa">${I.x}</button></div>`;
  const html = `<div class="kpis"><div class="kpi hero"><span class="l">Custos indiretos por pote</span><span class="n" id="cuPote">${brl(rateioPote())}</span>
      <span class="d" id="cuResumo">${brl(cm.total)} por mês ÷ ${pm.n || '?'} potes${pm.auto ? ' (média dos últimos meses)' : ''}</span></div></div>
    <div class="note"><div>Gás, luz, gasolina e outras despesas não entram em um pote só. O app soma tudo no mês e divide pelos potes vendidos, e esse valor entra no <b>custo real</b> de cada sabor. O lucro das Finanças não muda: ele já conta o que vocês pagaram.</div></div>
    <form class="f" id="fCustos">
      <label class="check"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''}> Somar no custo dos potes</label>
      <h3 class="form-h">Gás do fogão</h3>
      <div class="grid2">${fld('cu-gp', 'Preço do botijão', moneyInp('cu-gp', 'gasPreco', c.gas.preco))}${fld('cu-gd', 'Dura quantos dias', inp('cu-gd', 'gasDias', c.gas.dias || '', 'inputmode="numeric" placeholder="Ex.: 45"'))}</div>
      <h3 class="form-h">Energia elétrica</h3>
      ${fld('cu-tar', 'Tarifa da luz (por kWh)', moneyInp('cu-tar', 'tarifa', c.tarifa), 'Está na conta de luz. Em média, R$ 0,80 a R$ 1,10.')}
      <div class="items" id="cuAps">${(c.aparelhos || []).map(apRow).join('')}</div>
      <button type="button" class="btn soft" id="cuAddAp">${I.plus}Adicionar aparelho</button>
      <span class="hint">A potência (W) está na etiqueta do aparelho. Ex.: batedeira 500 W, forno elétrico 1500 W, geladeira extra 150 W (24 h × 30 dias = 720 h/mês).</span>
      <h3 class="form-h">Gasolina das compras e entregas</h3>
      <div class="grid2">${fld('cu-gv', 'Viagens por mês', inp('cu-gv', 'gViagens', c.gasolina.viagens || '', 'inputmode="numeric" placeholder="Ex.: 8"'))}${fld('cu-gk', 'Km de cada viagem (ida e volta)', inp('cu-gk', 'gKm', c.gasolina.km || '', 'inputmode="decimal" placeholder="Ex.: 12"'))}</div>
      <div class="grid2">${fld('cu-gc', 'Carro faz quantos km/litro', inp('cu-gc', 'gConsumo', c.gasolina.consumo || '', 'inputmode="decimal"'))}${fld('cu-gl', 'Preço do litro', moneyInp('cu-gl', 'gPreco', c.gasolina.preco))}</div>
      <h3 class="form-h">Outras despesas do mês</h3>
      <div class="items" id="cuOut">${(c.outros || []).map(outRow).join('')}</div>
      <button type="button" class="btn soft" id="cuAddOut">${I.plus}Adicionar despesa</button>
      <h3 class="form-h">Base de cálculo</h3>
      <div class="grid2">${fld('cu-pm', 'Potes por mês', inp('cu-pm', 'potesMes', c.potesMes || '', `inputmode="numeric" placeholder="${pm.auto && pm.n ? 'Auto: ' + pm.n : 'Ex.: 200'}"`), 'Em branco: média dos últimos 3 meses.')}
        ${fld('cu-mg', 'Margem desejada', inp('cu-mg', 'margemAlvo', c.margemAlvo || '', 'inputmode="numeric" placeholder="Ex.: 60"'), '% do preço que vira lucro. Usada no preço sugerido.')}</div>
      <div class="lucro-box" id="cuDet"></div>
      <button class="btn primary block">Salvar</button></form>`;
  return {
    title: 'Gás, luz e gasolina', back: voltar, html, mount() {
      const f = $('#fCustos'), aps = $('#cuAps'), outs = $('#cuOut');
      const ler = () => ({
        ativo: f.ativo.checked, gas: { preco: parseMoney(f.gasPreco.value), dias: parseQtd(f.gasDias.value) }, tarifa: parseMoney(f.tarifa.value),
        aparelhos: $$('.ap-row', aps).map(r => ({ nome: $('[name=apNome]', r).value.trim(), watts: parseQtd($('[name=apW]', r).value), horas: parseQtd($('[name=apH]', r).value) })).filter(x => x.watts && x.horas),
        gasolina: { viagens: parseQtd(f.gViagens.value), km: parseQtd(f.gKm.value), consumo: parseQtd(f.gConsumo.value), preco: parseMoney(f.gPreco.value) },
        outros: $$('.out-row', outs).map(r => ({ nome: $('[name=ouNome]', r).value.trim(), valor: parseMoney($('[name=ouValor]', r).value) })).filter(x => x.valor),
        potesMes: parseInt(f.potesMes.value, 10) || 0, margemAlvo: parseInt(f.margemAlvo.value, 10) || 0
      });
      const atualizar = () => {
        const c2 = Object.assign({}, CUSTOS_PADRAO, ler()), m = custosMensais(c2), n = potesPorMes(c2).n, pote = c2.ativo && n ? Math.round(m.total / n) : 0;
        $('#cuPote').textContent = brl(pote);
        $('#cuResumo').textContent = `${brl(m.total)} por mês ÷ ${n || '?'} potes`;
        $('#cuDet').innerHTML = [['Gás', m.gas], ['Energia', m.energia], ['Gasolina', m.gasolina], ['Outras despesas', m.outros]].map(([k, v]) => `<div class="kv"><span>${k}</span><b>${brl(v)}/mês</b></div>`).join('') + `<div class="kv"><span><b>Total</b></span><b>${brl(m.total)}/mês</b></div>`;
      };
      [aps, outs].forEach(b => b.addEventListener('click', e => { const r = e.target.closest('[data-rm]'); if (r) { r.parentElement.remove(); atualizar(); } }));
      $('#cuAddAp').addEventListener('click', () => { aps.insertAdjacentHTML('beforeend', apRow({})); $$('[name=apNome]', aps).pop().focus(); });
      $('#cuAddOut').addEventListener('click', () => { outs.insertAdjacentHTML('beforeend', outRow({})); $$('[name=ouNome]', outs).pop().focus(); });
      f.addEventListener('input', atualizar); f.addEventListener('change', atualizar); atualizar();
      f.addEventListener('submit', e => { e.preventDefault(); put('ajustes', Object.assign(ajustes(), { custos: ler() })); toast('Custos salvos. O custo dos potes foi atualizado.'); ui.sub = null; render(); });
    }
  };
}
document.addEventListener('click', e => { if (e.target.closest('[data-act="ir-custos"]')) { ui.tab = 'mais'; ui.sub = 'custos'; if (!$('#sheet').hidden) fecharFolha(); render(); window.scrollTo(0, 0); } });


/* ---------- lista: pôr e tirar itens, informar referência ---------- */
function formListaAdd() {
  const est = list('estoque').sort(byNome);
  abrirFolha('Pôr item na lista', `<form class="f" id="fLA">
    ${fld('la-nome', 'Item', `<input id="la-nome" name="nome" list="dl-la" placeholder="Ex.: Morango" autocomplete="off">`, 'Escolha do estoque ou escreva um novo.')}
    <datalist id="dl-la">${est.map(x => `<option value="${esc(x.nome)}">`).join('')}</datalist>
    <div class="grid2">${fld('la-q', 'Quantidade', inp('la-q', 'qtd', '1', 'inputmode="decimal"'))}${fld('la-u', 'Unidade', sel('la-u', 'unidade', UNID_ESTOQUE, 'un'))}</div>
    <p class="hint" id="la-ideal"></p>
    <button class="btn primary block">Pôr na lista</button></form>`, root => {
    const f = $('#fLA', root);
    const at = () => { const it = itemPorNome(f.nome.value); if (it) { const u = (it.custoRef && it.custoRef.por) || (ultimaCompraItem(it) || {}).unidade || it.unidade; if (UNID_ESTOQUE.includes(u)) f.unidade.value = u; } const pi = f.nome.value && precoIdeal(f.nome.value); $('#la-ideal', root).innerHTML = pi ? `Valor ideal: <b>${brl(pi.valor)}/${esc(pi.unidade)}</b>` : f.nome.value ? 'Sem valor de referência ainda.' : ''; };
    f.nome.addEventListener('change', at); f.nome.addEventListener('input', at);
    setTimeout(() => f.nome.focus(), 250);
    f.addEventListener('submit', e => {
      e.preventDefault(); const nome = f.nome.value.trim(); if (!nome) { toast('Escreva o item'); return; }
      const it = itemPorNome(nome), aj = ajustes();
      put('ajustes', Object.assign(aj, { listaManual: (aj.listaManual || []).concat({ id: uid(), nome: it ? it.nome : titulo(nome), qtd: parseQtd(f.qtd.value) || 1, unidade: f.unidade.value }) }));
      fecharFolha(); toast('Item posto na lista'); render();
    });
  });
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act="lista-add"], [data-act="lista-tirar"], [data-act="ref-item"]'); if (!el) return;
  e.preventDefault();
  const act = el.dataset.act, id = el.dataset.id;
  if (act === 'lista-add') formListaAdd();
  if (act === 'lista-tirar') { const aj = ajustes(); put('ajustes', Object.assign(aj, { listaManual: (aj.listaManual || []).filter(x => x.id !== id) })); toast('Tirado da lista'); render(); }
  if (act === 'ref-item') { const it = itemPorNome(id); if (it) formEstoque(it.id); else formEstoque(null, { nome: id, unidade: UNID_ESTOQUE.includes(el.dataset.u) ? el.dataset.u : 'un' }); setTimeout(() => { const c = $('#es-custo'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); } }, 300); }
});

/* ================= itens pedidos pela Bia (dez/2026) ================= */
const SEED41 = { morango: 'b1a00000-0000-4000-8000-0000000000c1', abacaxi: 'b1a00000-0000-4000-8000-0000000000c2', nutella: 'b1a00000-0000-4000-8000-0000000000c3', leitepo: 'b1a00000-0000-4000-8000-0000000000c4', kitkat: 'b1a00000-0000-4000-8000-0000000000c5' };
function seedItens41() {
  if (window.BIA_DEMO || cfg.seed41 || (ajustes().seeds || {}).itens41) return;
  if (cfg.session && !cfg.lastPull) return; // espera a primeira sincronização
  const itens = [
    // id, nome, unidade de controle, quanto tem (na unidade de controle), conversões, valor de referência, quanto pôr na lista
    [SEED41.morango, 'Morango', 'bandeja', 0, [], null, { qtd: 1, unidade: 'bandeja' }],
    [SEED41.abacaxi, 'Abacaxi', 'un', 0, [], null, { qtd: 1, unidade: 'un' }],
    [SEED41.nutella, 'Nutella', 'g', 700, [{ medida: 'pote', qtd: 750, unidade: 'g' }], { valor: 4700, qtd: 1, por: 'pote' }, null],
    [SEED41.leitepo, 'Leite em pó', 'g', 0, [{ medida: 'lata', qtd: 380, unidade: 'g' }], null, { qtd: 1, unidade: 'lata' }],
    [SEED41.kitkat, 'Kit Kat', 'un', 0, [{ medida: 'embalagem', qtd: 4, unidade: 'un' }], { valor: 1300, qtd: 1, por: 'embalagem' }, { qtd: 1, unidade: 'embalagem' }]
  ];
  const lista = [];
  itens.forEach(([id, nome, unidade, qtd, conv, ref, naLista]) => {
    let it = db.estoque[id] && !db.estoque[id].deleted ? db.estoque[id] : itemPorNome(nome);
    if (!it) {
      const custo = ref ? ref.valor / (converter(ref.qtd, ref.por, { unidade, conv }) || 1) : 0;
      it = put('estoque', { id, nome, categoria: 'Ingrediente', unidade, qtd, minimo: 0, validade: '', conv, custo, custoRef: ref, movs: [{ d: nowIso(), q: qtd, m: 'Cadastro' }] });
    } else {
      const novasConv = conv.filter(c => !(it.conv || []).some(x => x.medida === c.medida));
      if (novasConv.length) it.conv = (it.conv || []).concat(novasConv);
      if (ref && !it.custoRef) { it.custoRef = ref; it.custo = ref.valor / (converter(ref.qtd, ref.por, it) || 1); }
      const q = converter(qtd, unidade, it);
      if (q != null && arred(q) !== arred(it.qtd || 0)) { movimentar(it, q - (it.qtd || 0), 'Informado pela Bia'); } else put('estoque', it);
    }
    if (naLista) lista.push({ id: uid(), nome: it.nome, qtd: naLista.qtd, unidade: naLista.unidade });
  });
  const aj = ajustes();
  put('ajustes', Object.assign(aj, { listaManual: (aj.listaManual || []).concat(lista.filter(x => !(aj.listaManual || []).some(y => norm(y.nome) === norm(x.nome)))), seeds: Object.assign({}, aj.seeds, { itens41: true }) }));
  cfg.seed41 = true; saveCfg();
}

/* ================= itens pedidos pela Bia (dez/2026, parte 2) ================= */
const SEED42 = { manteiga: 'b1a00000-0000-4000-8000-0000000000d1', aluminio: 'b1a00000-0000-4000-8000-0000000000d2', embMilho: 'b1a00000-0000-4000-8000-0000000000d3' };
function seedItens42() {
  if (window.BIA_DEMO || cfg.seed42 || (ajustes().seeds || {}).itens42) return;
  if (cfg.session && !cfg.lastPull) return;
  const criar = (id, nome, unidade, categoria, conv, ref) => {
    const ex = (db.estoque[id] && !db.estoque[id].deleted) ? db.estoque[id] : itemPorNome(nome);
    if (ex) { if (ref && !ex.custoRef) put('estoque', Object.assign(ex, { custoRef: ref, custo: ref.valor / (converter(ref.qtd, ref.por, ex) || 1), conv: (ex.conv || []).concat(conv.filter(c => !(ex.conv || []).some(x => x.medida === c.medida))) })); return ex; }
    return put('estoque', { id, nome, categoria, unidade, qtd: 0, minimo: 0, validade: '', conv, custoRef: ref, custo: ref ? ref.valor / (converter(ref.qtd, ref.por, { unidade, conv }) || 1) : 0, movs: [{ d: nowIso(), q: 0, m: 'Cadastro (contar e atualizar)' }] });
  };
  criar(SEED42.manteiga, 'Papel manteiga', 'rolo', 'Embalagem', [], null);
  criar(SEED42.aluminio, 'Papel alumínio', 'rolo', 'Embalagem', [], null);
  const emb = criar(SEED42.embMilho, 'Embalagem de alumínio 500 ml', 'un', 'Embalagem', [{ medida: 'pacote', qtd: 10, unidade: 'un' }], { valor: 1249, qtd: 1, por: 'pacote' });
  // bolo de milho: 1 embalagem por bolo
  const milho = list('sabores').find(s => norm(s.nome).includes('milho'));
  if (milho && !(milho.composicao || []).some(c => c.estoqueId === emb.id)) put('sabores', Object.assign(milho, { composicao: (milho.composicao || []).concat({ tipo: 'item', estoqueId: emb.id, qtd: 1, unidade: 'un' }) }));
  const aj = ajustes(); put('ajustes', Object.assign(aj, { seeds: Object.assign({}, aj.seeds, { itens42: true }) }));
  cfg.seed42 = true; saveCfg();
}

/* ================= itens pedidos pela Bia (dez/2026, parte 3) ================= */
function seedItens43() {
  if (window.BIA_DEMO || cfg.seed43 || (ajustes().seeds || {}).itens43) return;
  if (cfg.session && !cfg.lastPull) return;
  const id = 'b1a00000-0000-4000-8000-0000000000e1';
  if (!(db.estoque[id] && !db.estoque[id].deleted) && !itemPorNome('Achocolatado'))
    put('estoque', { id, nome: 'Achocolatado', categoria: 'Ingrediente', unidade: 'g', qtd: 0, minimo: 0, validade: '', conv: [], custo: 0, movs: [{ d: nowIso(), q: 0, m: 'Cadastro (contar e atualizar)' }] });
  const aj = ajustes(); put('ajustes', Object.assign(aj, { seeds: Object.assign({}, aj.seeds, { itens43: true }) }));
  cfg.seed43 = true; saveCfg();
}

/* ================= ajuste pedido pela Bia: Kit Kat R$ 3,50 a embalagem ================= */
function seedItens44() {
  if (window.BIA_DEMO || cfg.seed44 || (ajustes().seeds || {}).itens44) return;
  if (cfg.session && !cfg.lastPull) return;
  const it = (db.estoque[SEED41.kitkat] && !db.estoque[SEED41.kitkat].deleted) ? db.estoque[SEED41.kitkat] : itemPorNome('Kit Kat');
  if (it) {
    const conv = (it.conv || []).some(c => c.medida === 'embalagem') ? it.conv : (it.conv || []).concat({ medida: 'embalagem', qtd: 4, unidade: 'un' });
    const ref = { valor: 350, qtd: 1, por: 'embalagem' };
    put('estoque', Object.assign(it, { conv, custoRef: ref, custo: 350 / (converter(1, 'embalagem', Object.assign({}, it, { conv })) || 1) }));
  }
  const aj = ajustes(); put('ajustes', Object.assign(aj, { seeds: Object.assign({}, aj.seeds, { itens44: true }) }));
  cfg.seed44 = true; saveCfg();
}

/* ================= entregas a cada 15 dias (dez/2026) =================
   Combinado com a Bia: em dezembro, entregas só nos dias 5, 6 e 7 e 19, 20 e 21;
   entrega grátis no Vitória Régia e no Vila Verde. Roda uma vez só. */
function seedEntrega45() {
  if (window.BIA_DEMO || cfg.seed45 || (ajustes().seeds || {}).entrega45) return;
  if (cfg.session && !cfg.lastPull) return; // espera a primeira sincronização
  const aj = ajustes();
  const dias = (aj.diasEntrega || []).length ? aj.diasEntrega : ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-19', '2026-12-20', '2026-12-21'];
  const entrega = Object.assign({ gratis: ['Vitória Régia', 'Vila Verde'] }, aj.entrega);
  put('ajustes', Object.assign(aj, { diasEntrega: dias, entrega, seeds: Object.assign({}, aj.seeds, { entrega45: true }) }));
  cfg.seed45 = true; saveCfg();
}
