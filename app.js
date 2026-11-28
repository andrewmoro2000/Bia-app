/* Bia App — gestão de pedidos de bolo de pote da Biagourmet.
   Funciona offline (dados no aparelho) e sincroniza com o Supabase quando configurado. */
'use strict';

/* ================= utilidades ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const nowIso = () => new Date().toISOString();

const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = c => fmtBRL.format((c || 0) / 100);
const brlCurto = c => { const v = (c || 0) / 100; return Math.abs(v) >= 10000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : brl(c); };
function parseMoney(s) {
  if (typeof s === 'number') return Math.round(s * 100);
  s = String(s || '').trim().replace(/[^\d,.-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s); return isNaN(n) ? 0 : Math.round(n * 100);
}
const moneyVal = c => c ? (c / 100).toFixed(2).replace('.', ',') : '';

const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hoje = () => ymd(new Date());
const parseYmd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDias = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDias = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / 86400000);
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const mesDe = s => String(s || '').slice(0, 7);
const mesAtual = () => hoje().slice(0, 7);
const mesNome = m => { const [y, mm] = m.split('-').map(Number); return MESES[mm - 1] + ' ' + y; };
const mesShift = (m, n) => { const [y, mm] = m.split('-').map(Number); const d = new Date(y, mm - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
function dataCurta(s) { if (!s) return '—'; const d = parseYmd(s); return d.getDate() + ' ' + MES_C[d.getMonth()]; }
function quando(s) {
  if (!s) return '';
  const n = diffDias(s, hoje());
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  if (n < 0) return 'há ' + (-n) + ' dias';
  if (n < 7) return DIAS[parseYmd(s).getDay()];
  return 'em ' + n + ' dias';
}
const iniciais = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const byNome = (a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
const soDigitos = s => String(s || '').replace(/\D/g, '');

/* ================= logo ================= */
const LOGO = window.BIA_LOGO || 'icons/logo-240.png';
const logoImg = (cls) => `<img class="${cls}" src="${LOGO}" alt="Bia Gourmet" width="240" height="240">`;

/* ================= ícones ================= */
const I = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  pedidos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10l1 4H6z"/><path d="M6 7h12l-1.2 12.2A2 2 0 0 1 14.8 21H9.2a2 2 0 0 1-2-1.8z"/><path d="M6.6 12h10.8"/></svg>',
  cobrar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/></svg>',
  financas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  mais: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.8-1.4.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 12 12 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.3z"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>'
};

/* ================= dados ================= */
const TIPOS = ['clientes', 'sabores', 'pedidos', 'compras', 'receitas', 'ajustes'];
const K_DB = 'bia.db.v1', K_DIRTY = 'bia.dirty.v1', K_CFG = 'bia.cfg.v1', K_UI = 'bia.ui.v1';
const AJUSTES_ID = '00000000-0000-4000-8000-000000000001';
let db = LS.get(K_DB, null) || {};
TIPOS.forEach(t => { if (!db[t]) db[t] = {}; });
let dirty = LS.get(K_DIRTY, {});
let cfg = LS.get(K_CFG, {});
const persist = () => { LS.set(K_DB, db); LS.set(K_DIRTY, dirty); };
const saveCfg = () => LS.set(K_CFG, cfg);

const list = t => Object.values(db[t]).filter(r => !r.deleted);
const get = (t, id) => { const r = id && db[t][id]; return r && !r.deleted ? r : null; };
function put(t, rec) {
  if (!rec.id) rec.id = uid();
  if (!rec.criado_em) rec.criado_em = nowIso();
  rec.updated_at = nowIso();
  db[t][rec.id] = rec; dirty[t + ':' + rec.id] = 1;
  persist(); agendarSync();
  return rec;
}
function apagar(t, id) {
  const r = db[t][id]; if (!r) return;
  r.deleted = true; r.updated_at = nowIso(); dirty[t + ':' + id] = 1;
  persist(); agendarSync();
}
const ajustes = () => get('ajustes', AJUSTES_ID) || { id: AJUSTES_ID, empresa: 'Bia Gourmet', pix: '' };

/* ---------- regras do negócio ---------- */
const STATUS = {
  novo: { nome: 'Encomendado', cls: 'cocoa' },
  producao: { nome: 'Em produção', cls: 'warn' },
  pronto: { nome: 'Pronto', cls: 'acc' },
  entregue: { nome: 'Entregue', cls: 'ok' },
  cancelado: { nome: 'Cancelado', cls: '' }
};
const ORDEM_STATUS = ['novo', 'producao', 'pronto', 'entregue'];
const FORMAS = ['Pix', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Outro'];
const CAT_COMPRA = ['Ingredientes', 'Embalagens', 'Gás e energia', 'Transporte', 'Equipamentos', 'Outros'];
const CAT_ENTRADA = ['Pagamento de pedido', 'Venda avulsa', 'Outra entrada'];

let _pagos = null;
const pagosMap = () => {
  if (_pagos) return _pagos;
  _pagos = {};
  list('receitas').forEach(r => { if (r.pedidoId) _pagos[r.pedidoId] = (_pagos[r.pedidoId] || 0) + (r.valor || 0); });
  return _pagos;
};
const subtotal = p => (p.itens || []).reduce((s, i) => s + (i.qtd || 0) * (i.preco || 0), 0);
const totalPedido = p => Math.max(0, subtotal(p) + (p.taxa || 0) - (p.desconto || 0));
const pago = p => pagosMap()[p.id] || 0;
const saldo = p => p.status === 'cancelado' ? 0 : Math.max(0, totalPedido(p) - pago(p));
const potes = p => (p.itens || []).reduce((s, i) => s + (i.qtd || 0), 0);
const custoPedido = p => (p.itens || []).reduce((s, i) => {
  const c = i.custo != null ? i.custo : (get('sabores', i.saborId)?.custo || 0);
  return s + (i.qtd || 0) * c;
}, 0);
const vencimento = p => p.vencimento || p.entrega || p.data;
const nomeCliente = p => get('clientes', p.clienteId)?.nome || p.clienteNome || 'Cliente sem nome';
function resumoItens(p) {
  return (p.itens || []).filter(i => i.qtd > 0).map(i => i.qtd + '× ' + (i.nome || get('sabores', i.saborId)?.nome || 'sabor')).join(', ') || 'Sem itens';
}
function pagPill(p) {
  if (p.status === 'cancelado') return '<span class="pill">Cancelado</span>';
  const t = totalPedido(p), pg = pago(p);
  if (t > 0 && pg >= t) return '<span class="pill ok">Pago</span>';
  const v = vencimento(p), n = v ? diffDias(v, hoje()) : 1;
  if (pg > 0) return `<span class="pill ${n < 0 ? 'bad' : 'warn'}">Falta ${brl(t - pg)}</span>`;
  if (n < 0) return '<span class="pill bad">Atrasado</span>';
  if (n === 0) return '<span class="pill warn">Cobrar hoje</span>';
  return '<span class="pill">A receber</span>';
}
const statusPill = p => { const s = STATUS[p.status] || STATUS.novo; return `<span class="pill ${s.cls}">${s.nome}</span>`; };

function cobrancas() {
  const h = hoje();
  return list('pedidos').filter(p => saldo(p) > 0).map(p => ({ p, v: vencimento(p), s: saldo(p), d: diffDias(vencimento(p) || h, h) }))
    .sort((a, b) => a.d - b.d || b.s - a.s);
}

function resumoMes(m) {
  const rec = list('receitas').filter(r => mesDe(r.data) === m);
  const comp = list('compras').filter(c => mesDe(c.data) === m);
  const peds = list('pedidos').filter(p => p.status !== 'cancelado' && mesDe(p.entrega || p.data) === m);
  const recebido = rec.reduce((s, r) => s + (r.valor || 0), 0);
  const gastos = comp.reduce((s, c) => s + (c.valor || 0), 0);
  const vendas = peds.reduce((s, p) => s + totalPedido(p), 0);
  const custo = peds.reduce((s, p) => s + custoPedido(p), 0);
  const nPotes = peds.reduce((s, p) => s + potes(p), 0);
  const sabores = {};
  peds.forEach(p => (p.itens || []).forEach(i => {
    const n = i.nome || get('sabores', i.saborId)?.nome || 'Outro';
    sabores[n] = (sabores[n] || 0) + (i.qtd || 0);
  }));
  const catGastos = {};
  comp.forEach(c => { const k = c.categoria || 'Outros'; catGastos[k] = (catGastos[k] || 0) + (c.valor || 0); });
  return { m, rec, comp, peds, recebido, gastos, lucro: recebido - gastos, vendas, custo, nPotes, sabores, catGastos, ticket: peds.length ? Math.round(vendas / peds.length) : 0 };
}

/* ================= estado da tela ================= */
const ui = Object.assign({ tab: 'inicio', sub: null, mes: mesAtual(), finSeg: 'resumo', pedFiltro: 'abertos', busca: '' }, LS.get(K_UI, {}));
ui.mes = mesAtual(); ui.sub = null;
const saveUi = () => LS.set(K_UI, { tab: ui.tab, finSeg: ui.finSeg, pedFiltro: ui.pedFiltro });

/* ================= casca ================= */
const TABS = [['inicio', 'Início', I.home], ['pedidos', 'Pedidos', I.pedidos], ['cobrar', 'Cobranças', I.cobrar], ['financas', 'Finanças', I.financas], ['mais', 'Mais', I.mais]];
function montarCasca() {
  const app = $('#app');
  app.innerHTML = `
    <header class="top" id="top"><div class="top-in" id="topIn"></div></header>
    <main class="wrap" id="main"></main>
    <button class="fab" id="fab" data-act="novo-pedido" aria-label="Novo pedido">${I.plus}<span>Pedido</span></button>
    <nav class="tabs" aria-label="Seções"><div class="tabs-in">
      ${TABS.map(([k, n, ic]) => `<button data-act="tab" data-id="${k}">${ic}<span>${n}</span></button>`).join('')}
    </div></nav>
    <div class="sheet-bg" id="sheetBg" hidden></div>
    <section class="sheet" id="sheet" hidden role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
      <div class="sheet-head"><h2 id="sheetTitle"></h2><button type="button" data-act="fechar">Fechar</button></div>
      <div class="sheet-body" id="sheetBody"></div>
    </section>
    <div class="toast" id="toast" hidden role="status"></div>
    <div class="splash" id="splash" aria-hidden="true">${logoImg('splash-logo')}</div>`;
  setTimeout(() => { const sp = $('#splash'); if (sp) { sp.classList.add('out'); setTimeout(() => sp.remove(), 450); } }, 700);
  window.addEventListener('scroll', () => $('#top').classList.toggle('scrolled', window.scrollY > 4), { passive: true });
}

function render() {
  _pagos = null;
  const c = cobrancas(), urgentes = c.filter(x => x.d <= 0).length;
  $$('.tabs button').forEach(b => {
    b.setAttribute('aria-current', b.dataset.id === ui.tab ? 'page' : 'false');
    const old = b.querySelector('.badge'); if (old) old.remove();
    if (b.dataset.id === 'cobrar' && urgentes) b.insertAdjacentHTML('beforeend', `<span class="badge">${urgentes}</span>`);
  });
  atualizarBadge(urgentes);
  const views = { inicio: vInicio, pedidos: vPedidos, cobrar: vCobrar, financas: vFinancas, mais: vMais };
  const r = views[ui.tab]();
  $('#topIn').innerHTML = (r.back ? `<button class="back" data-act="voltar">${I.left}<span>Voltar</span></button>` : '') +
    (r.logo ? logoImg('top-logo') : '') + `<h1>${esc(r.title)}</h1>` + syncBadge();
  $('#main').innerHTML = r.html;
  const fab = $('#fab');
  fab.hidden = !r.fab;
  if (r.fab) { fab.dataset.act = r.fab[0]; fab.querySelector('span').textContent = r.fab[1]; fab.setAttribute('aria-label', r.fab[2] || r.fab[1]); }
  if (r.mount) r.mount();
}

function atualizarBadge(n) {
  try { if ('setAppBadge' in navigator) { n ? navigator.setAppBadge(n).catch(() => {}) : navigator.clearAppBadge().catch(() => {}); } } catch (e) {}
}

/* ================= telas ================= */
function vInicio() {
  const h = hoje(), d = new Date();
  const hora = d.getHours(), saud = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const cob = cobrancas(), urg = cob.filter(x => x.d <= 0), prox = cob.filter(x => x.d > 0 && x.d <= 3);
  const entregas = list('pedidos').filter(p => !['entregue', 'cancelado'].includes(p.status) && p.entrega && diffDias(p.entrega, h) <= 7)
    .sort((a, b) => (a.entrega > b.entrega ? 1 : -1));
  const r = resumoMes(mesAtual());
  const vazio = !list('pedidos').length && !list('sabores').length;
  let html = `<div class="hello"><span class="eyebrow">${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}</span>
    <p>${saud}! ${urg.length ? `Você tem <b>${urg.length} ${urg.length === 1 ? 'cobrança' : 'cobranças'}</b> para fazer hoje.` : 'Nenhuma cobrança atrasada.'}</p></div>`;
  if (!cfg.session) html += `<div class="note acc"><div><b>Os dados estão só neste aparelho.</b> Configure a sincronização para ver os mesmos pedidos nos dois iPhones.<br><button class="btn small soft" data-act="ir-sub" data-id="sync">Configurar sincronização</button></div></div>`;
  if (vazio) {
    html += `<div class="empty">${logoImg('empty-logo')}<b>Vamos começar</b><p>Cadastre os sabores com preço e custo, depois registre o primeiro pedido.</p>
      <div class="card-actions"><button class="btn primary" data-act="novo-sabor">Cadastrar sabor</button><button class="btn" data-act="demo-load">Ver com dados de exemplo</button></div></div>`;
    return { title: ajustes().empresa || 'Bia Gourmet', logo: true, html, fab: ['novo-pedido', 'Pedido', 'Novo pedido'] };
  }
  html += `<section class="sec"><div class="sec-h"><h2>Cobrar</h2><button class="link" data-act="tab" data-id="cobrar">Ver todas</button></div>`;
  const mostrar = urg.concat(prox).slice(0, 4);
  html += mostrar.length ? `<div class="stack">${mostrar.map(cardCobranca).join('')}</div>`
    : `<div class="empty"><p>Nada para cobrar nos próximos dias.</p></div>`;
  html += `</section>`;
  html += `<section class="sec"><div class="sec-h"><h2>Entregas da semana</h2><button class="link" data-act="tab" data-id="pedidos">Pedidos</button></div>`;
  html += entregas.length ? `<div class="list">${entregas.slice(0, 6).map(rowPedido).join('')}</div>` : `<div class="empty"><p>Nenhuma entrega marcada para os próximos 7 dias.</p></div>`;
  html += `</section>`;
  html += `<section class="sec"><div class="sec-h"><h2>${MESES[d.getMonth()][0].toUpperCase() + MESES[d.getMonth()].slice(1)} até agora</h2><button class="link" data-act="tab" data-id="financas">Finanças</button></div>
    <div class="kpis">
      <div class="kpi"><span class="l">Recebido</span><span class="n">${brlCurto(r.recebido)}</span></div>
      <div class="kpi"><span class="l">Gastos</span><span class="n">${brlCurto(r.gastos)}</span></div>
      <div class="kpi"><span class="l">Lucro</span><span class="n ${r.lucro < 0 ? 'down' : ''}">${brlCurto(r.lucro)}</span></div>
      <div class="kpi"><span class="l">Potes vendidos</span><span class="n">${r.nPotes}</span></div>
    </div></section>`;
  return { title: ajustes().empresa || 'Bia Gourmet', logo: true, html, fab: ['novo-pedido', 'Pedido', 'Novo pedido'] };
}

function rowPedido(p) {
  const n = p.entrega ? diffDias(p.entrega, hoje()) : 0;
  const atrasada = !['entregue', 'cancelado'].includes(p.status) && n < 0;
  return `<button class="row" data-act="edit-pedido" data-id="${p.id}">
    <span class="avatar">${esc(iniciais(nomeCliente(p)))}</span>
    <span class="main"><span class="t">${esc(nomeCliente(p))}${p.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
      <span class="s">${esc(resumoItens(p))}</span>
      <span class="s" ${atrasada ? 'style="color:var(--bad)"' : ''}>Entrega ${dataCurta(p.entrega)} · ${quando(p.entrega)}</span></span>
    <span class="end"><span class="v">${brl(totalPedido(p))}</span>${statusPill(p)}${pagPill(p)}</span>
  </button>`;
}

function cardCobranca(x) {
  const { p, s, d, v } = x;
  const cls = d < 0 ? 'late' : d === 0 ? 'today' : '';
  const lbl = d < 0 ? `Venceu ${quando(v)} (${dataCurta(v)})` : d === 0 ? 'Vence hoje' : `Vence ${quando(v)} · ${dataCurta(v)}`;
  return `<div class="card ${cls}">
    <button class="card-top" data-act="edit-pedido" data-id="${p.id}" style="border:0;background:none;padding:0;text-align:left;width:100%">
      <span class="main"><span class="t">${esc(nomeCliente(p))}${p.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span><br>
      <span class="s">${lbl}</span><br><span class="s">${esc(resumoItens(p))}</span></span>
      <span class="v">${brl(s)}</span>
    </button>
    <div class="card-actions">
      <button class="btn wa small" data-act="wa" data-id="${p.id}">${I.wa}WhatsApp</button>
      <button class="btn small" data-act="lembrete" data-id="${p.id}">${I.cal}Lembrete</button>
      <button class="btn soft small" data-act="receber" data-id="${p.id}">${I.check}Recebi</button>
    </div></div>`;
}

function vPedidos() {
  const f = ui.pedFiltro, q = ui.busca.trim().toLowerCase();
  let ps = list('pedidos');
  if (f === 'abertos') ps = ps.filter(p => !['entregue', 'cancelado'].includes(p.status));
  if (f === 'receber') ps = ps.filter(p => saldo(p) > 0);
  if (f === 'entregues') ps = ps.filter(p => p.status === 'entregue');
  if (q) ps = ps.filter(p => (nomeCliente(p) + ' ' + resumoItens(p)).toLowerCase().includes(q));
  ps.sort((a, b) => f === 'abertos' ? ((a.entrega || '') > (b.entrega || '') ? 1 : -1) : ((a.entrega || '') < (b.entrega || '') ? 1 : -1));
  const chips = [['abertos', 'Em aberto'], ['receber', 'A receber'], ['entregues', 'Entregues'], ['todos', 'Todos']];
  let html = `<div class="chips">${chips.map(([k, n]) => `<button data-act="ped-filtro" data-id="${k}" aria-pressed="${f === k}">${n}</button>`).join('')}</div>
    <label class="search">${I.search}<input id="busca" type="search" placeholder="Buscar cliente ou sabor" value="${esc(ui.busca)}" autocomplete="off"></label>`;
  html += ps.length ? `<div class="list" id="pedList">${ps.map(rowPedido).join('')}</div>`
    : `<div class="empty"><b>Nenhum pedido aqui</b><p>${q ? 'Nada encontrado para essa busca.' : 'Toque em “Pedido” para registrar uma encomenda.'}</p></div>`;
  return {
    title: 'Pedidos', html, fab: ['novo-pedido', 'Pedido', 'Novo pedido'],
    mount() {
      const b = $('#busca');
      b.addEventListener('input', () => { ui.busca = b.value; const pos = b.selectionStart; render(); const nb = $('#busca'); nb.focus(); try { nb.setSelectionRange(pos, pos); } catch (e) {} });
    }
  };
}

function vCobrar() {
  const c = cobrancas();
  const grupos = [
    ['Atrasadas', c.filter(x => x.d < 0)],
    ['Hoje', c.filter(x => x.d === 0)],
    ['Próximos 7 dias', c.filter(x => x.d > 0 && x.d <= 7)],
    ['Mais adiante', c.filter(x => x.d > 7)]
  ];
  const total = c.reduce((s, x) => s + x.s, 0);
  let html = `<div class="kpis"><div class="kpi hero"><span class="l">Total a receber</span><span class="n">${brl(total)}</span>
    <span class="d">${c.length} ${c.length === 1 ? 'pedido' : 'pedidos'} em aberto · ${brl(c.filter(x => x.d < 0).reduce((s, x) => s + x.s, 0))} atrasado</span></div></div>`;
  if (!c.length) html += `<div class="empty">${logoImg('empty-logo')}<b>Tudo recebido</b><p>Quando um pedido tiver valor em aberto, ele aparece aqui na data de cobrança.</p></div>`;
  grupos.forEach(([nome, xs]) => {
    if (!xs.length) return;
    html += `<section class="sec"><div class="sec-h"><h2>${nome}</h2><span class="eyebrow">${brl(xs.reduce((s, x) => s + x.s, 0))}</span></div>
      <div class="stack">${xs.map(cardCobranca).join('')}</div></section>`;
  });
  html += `<div class="note">O número vermelho no ícone do app mostra quantas cobranças estão para hoje ou atrasadas. Use <b>Lembrete</b> para criar um aviso no Calendário do iPhone.</div>`;
  return { title: 'Cobranças', html, fab: null };
}

function vFinancas() {
  const m = ui.mes, seg = ui.finSeg;
  let html = `<div class="monthnav"><button data-act="mes" data-id="-1" aria-label="Mês anterior">${I.left}</button><b>${mesNome(m)}</b>
    <button data-act="mes" data-id="1" aria-label="Próximo mês" ${m >= mesAtual() ? 'disabled style="opacity:.3"' : ''}>${I.right}</button></div>
    <div class="seg">${[['resumo', 'Resumo'], ['entradas', 'Entradas'], ['compras', 'Compras']].map(([k, n]) => `<button data-act="fin-seg" data-id="${k}" aria-pressed="${seg === k}">${n}</button>`).join('')}</div>`;
  const r = resumoMes(m);
  if (seg === 'resumo') {
    const ant = resumoMes(mesShift(m, -1));
    const delta = ant.lucro ? Math.round((r.lucro - ant.lucro) / Math.abs(ant.lucro) * 100) : null;
    const margem = r.recebido ? Math.round(r.lucro / r.recebido * 100) : 0;
    const aReceber = cobrancas().reduce((s, x) => s + x.s, 0);
    html += `<div class="kpis">
      <div class="kpi hero"><span class="l">Lucro do mês (recebido − gastos)</span><span class="n">${brl(r.lucro)}</span>
        <span class="d">${delta === null ? 'Sem lucro no mês anterior para comparar' : `<span class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}%</span> em relação a ${MESES[parseYmd(ant.m + '-01').getMonth()]}`} · margem ${margem}%</span></div>
      <div class="kpi"><span class="l">Recebido</span><span class="n">${brlCurto(r.recebido)}</span><span class="d">${r.rec.length} entradas</span></div>
      <div class="kpi"><span class="l">Gastos com compras</span><span class="n">${brlCurto(r.gastos)}</span><span class="d">${r.comp.length} compras</span></div>
      <div class="kpi"><span class="l">Vendido em pedidos</span><span class="n">${brlCurto(r.vendas)}</span><span class="d">${r.peds.length} pedidos · ${r.nPotes} potes</span></div>
      <div class="kpi"><span class="l">Ticket médio</span><span class="n">${brlCurto(r.ticket)}</span><span class="d">por pedido</span></div>
      <div class="kpi"><span class="l">Lucro estimado nos pedidos</span><span class="n">${brlCurto(r.vendas - r.custo)}</span><span class="d">vendas − custo dos sabores</span></div>
      <div class="kpi"><span class="l">A receber (total)</span><span class="n">${brlCurto(aReceber)}</span><span class="d">todos os meses</span></div>
    </div>`;
    html += `<section class="sec"><div class="sec-h"><h2>Últimos 6 meses</h2></div>${graficoMeses(m)}</section>`;
    const top = Object.entries(r.sabores).sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (top.length) {
      const mx = top[0][1];
      html += `<section class="sec"><div class="sec-h"><h2>Sabores mais vendidos</h2><span class="eyebrow">potes</span></div><div class="bars">
        ${top.map(([n, q]) => `<div class="bar-row"><span>${esc(n)}</span><b class="num">${q}</b><div class="track"><div class="fill" style="width:${Math.max(3, q / mx * 100)}%"></div></div></div>`).join('')}</div></section>`;
    }
    const cats = Object.entries(r.catGastos).sort((a, b) => b[1] - a[1]);
    if (cats.length) {
      const mx = cats[0][1];
      html += `<section class="sec"><div class="sec-h"><h2>Para onde foi o dinheiro</h2></div><div class="bars">
        ${cats.map(([n, v]) => `<div class="bar-row"><span>${esc(n)}</span><b class="num">${brl(v)}</b><div class="track"><div class="fill" style="width:${Math.max(3, v / mx * 100)}%;background:var(--cocoa)"></div></div></div>`).join('')}</div></section>`;
    }
    return { title: 'Finanças', html, fab: null };
  }
  if (seg === 'entradas') {
    const rs = r.rec.slice().sort((a, b) => (a.data < b.data ? 1 : -1));
    html += `<div class="kpis"><div class="kpi"><span class="l">Recebido no mês</span><span class="n">${brl(r.recebido)}</span></div><div class="kpi"><span class="l">Entradas</span><span class="n">${rs.length}</span></div></div>`;
    html += rs.length ? `<div class="list">${rs.map(x => {
      const p = get('pedidos', x.pedidoId);
      return `<button class="row" data-act="edit-receita" data-id="${x.id}"><span class="main"><span class="t">${esc(x.descricao || (p ? 'Pedido de ' + nomeCliente(p) : x.categoria || 'Entrada'))}${x.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
        <span class="s">${dataCurta(x.data)} · ${esc(x.forma || '')}</span></span><span class="end"><span class="v up">+ ${brl(x.valor)}</span></span></button>`;
    }).join('')}</div>` : `<div class="empty"><p>Nenhuma entrada em ${mesNome(m)}. Pagamentos de pedidos entram aqui automaticamente.</p></div>`;
    return { title: 'Finanças', html, fab: ['nova-receita', 'Entrada', 'Nova entrada'] };
  }
  const cs = r.comp.slice().sort((a, b) => (a.data < b.data ? 1 : -1));
  html += `<div class="kpis"><div class="kpi"><span class="l">Gasto no mês</span><span class="n">${brl(r.gastos)}</span></div><div class="kpi"><span class="l">Compras</span><span class="n">${cs.length}</span></div></div>`;
  html += cs.length ? `<div class="list">${cs.map(x => `<button class="row" data-act="edit-compra" data-id="${x.id}"><span class="main"><span class="t">${esc(x.item || 'Compra')}${x.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
      <span class="s">${dataCurta(x.data)} · ${esc(x.categoria || '')}${x.quantidade ? ' · ' + esc(x.quantidade) : ''}${x.fornecedor ? ' · ' + esc(x.fornecedor) : ''}</span></span>
      <span class="end"><span class="v">− ${brl(x.valor)}</span></span></button>`).join('')}</div>`
    : `<div class="empty"><p>Nenhuma compra de insumos em ${mesNome(m)}.</p></div>`;
  return { title: 'Finanças', html, fab: ['nova-compra', 'Compra', 'Nova compra de insumos'] };
}

function graficoMeses(fim) {
  const ms = [-5, -4, -3, -2, -1, 0].map(n => mesShift(fim, n)).map(resumoMes);
  const W = 340, H = 190, L = 44, R = 8, T = 12, B = 26;
  const maxV = Math.max(1, ...ms.map(x => Math.max(x.recebido, x.gastos)));
  const minV = Math.min(0, ...ms.map(x => x.lucro));
  const passo = niceStep((maxV - minV) / 4);
  const top = Math.ceil(maxV / passo) * passo, bot = Math.floor(minV / passo) * passo;
  const y = v => T + (top - v) / (top - bot) * (H - T - B);
  const cw = (W - L - R) / ms.length, bw = Math.min(16, cw * 0.3);
  let g = '';
  for (let v = bot; v <= top + 1; v += passo) {
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/>
      <text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${abrev(v)}</text>`;
  }
  const pts = [];
  ms.forEach((x, i) => {
    const cx = L + cw * i + cw / 2;
    g += `<rect x="${cx - bw - 1}" y="${y(Math.max(0, x.recebido))}" width="${bw}" height="${Math.max(0, y(0) - y(x.recebido))}" rx="3" fill="var(--accent)"/>
      <rect x="${cx + 1}" y="${y(Math.max(0, x.gastos))}" width="${bw}" height="${Math.max(0, y(0) - y(x.gastos))}" rx="3" fill="var(--cocoa)" opacity=".55"/>
      <text x="${cx}" y="${H - 8}" text-anchor="middle" ${x.m === fim ? 'style="font-weight:700;fill:var(--fg)"' : ''}>${MES_C[Number(x.m.slice(5)) - 1]}</text>`;
    pts.push([cx, y(x.lucro)]);
  });
  g += `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--ok)" stroke-width="2.2" stroke-linejoin="round"/>`;
  pts.forEach((p, i) => { g += `<circle cx="${p[0]}" cy="${p[1]}" r="${i === pts.length - 1 ? 4.5 : 3}" fill="var(--ok)" stroke="var(--surface)" stroke-width="1.5"/>`; });
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Recebido, gastos e lucro nos últimos 6 meses">${g}</svg>
    <div class="legend"><span><i style="background:var(--accent)"></i>Recebido</span><span><i style="background:var(--cocoa);opacity:.55"></i>Gastos</span><span><i style="background:var(--ok)"></i>Lucro</span></div></div>`;
}
function niceStep(raw) {
  raw = Math.max(raw, 100); const p = Math.pow(10, Math.floor(Math.log10(raw))); const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
function abrev(c) { const v = c / 100; return Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k' : Math.round(v).toString(); }

/* ---------- Mais ---------- */
function vMais() {
  if (ui.sub === 'clientes') return vClientes();
  if (ui.sub === 'sabores') return vSabores();
  if (ui.sub === 'sync') return vSync();
  if (ui.sub === 'empresa') return vEmpresa();
  if (ui.sub === 'backup') return vBackup();
  const item = (id, t, s) => `<button class="row" data-act="ir-sub" data-id="${id}"><span class="main"><span class="t">${t}</span><span class="s">${s}</span></span>${I.chev}</button>`;
  const temDemo = TIPOS.some(t => list(t).some(r => r.demo));
  const a = ajustes();
  let html = `<div class="brand">${logoImg('brand-logo')}<div><b>${esc(a.empresa || 'Bia Gourmet')}</b><span>Bolos de pote · ${list('pedidos').filter(p => p.status !== 'cancelado').length} pedidos registrados</span></div></div>
  <div class="list">
    ${item('clientes', 'Clientes', list('clientes').length + ' cadastrados')}
    ${item('sabores', 'Sabores e preços', list('sabores').length + ' sabores')}
  </div>
  <div class="list">
    ${item('empresa', 'Dados da empresa', 'Nome e chave Pix das cobranças')}
    ${item('sync', 'Sincronização', cfg.session ? 'Conectado como ' + esc(cfg.session.email) : 'Dados só neste aparelho')}
    ${item('backup', 'Backup', 'Salvar ou restaurar uma cópia dos dados')}
  </div>`;
  if (temDemo) html += `<div class="note"><div><b>Há dados de exemplo no app.</b> Apague quando for começar a usar de verdade.<br><button class="btn small danger" data-act="demo-clear">Apagar dados de exemplo</button></div></div>`;
  html += `<section class="sec"><div class="sec-h"><h2>Instalar no iPhone</h2></div><div class="note"><ol class="steps">
    <li>Abra o endereço do app no <b>Safari</b>.</li><li>Toque em <b>Compartilhar</b> (quadrado com seta para cima).</li>
    <li>Escolha <b>Adicionar à Tela de Início</b> e toque em <b>Adicionar</b>.</li></ol></div></section>
    <p class="eyebrow" style="text-align:center">Bia App · versão ${VERSAO}</p>`;
  return { title: 'Mais', html, fab: null };
}

function vClientes() {
  const cs = list('clientes').sort(byNome);
  const peds = list('pedidos');
  const html = cs.length ? `<div class="list">${cs.map(c => {
    const ps = peds.filter(p => p.clienteId === c.id && p.status !== 'cancelado');
    const ab = ps.reduce((s, p) => s + saldo(p), 0);
    return `<button class="row" data-act="ver-cliente" data-id="${c.id}"><span class="avatar">${esc(iniciais(c.nome))}</span>
      <span class="main"><span class="t">${esc(c.nome)}${c.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span><span class="s">${ps.length} ${ps.length === 1 ? 'pedido' : 'pedidos'}${c.whatsapp ? ' · ' + esc(c.whatsapp) : ''}</span></span>
      <span class="end">${ab ? `<span class="pill warn">${brl(ab)}</span>` : ''}</span>${I.chev}</button>`;
  }).join('')}</div>` : `<div class="empty"><b>Nenhum cliente ainda</b><p>Clientes também podem ser criados direto no pedido.</p></div>`;
  return { title: 'Clientes', back: true, html, fab: ['novo-cliente', 'Cliente', 'Novo cliente'] };
}

function vSabores() {
  const ss = list('sabores').sort(byNome);
  const html = (ss.length ? `<div class="list">${ss.map(s => {
    const lucro = (s.preco || 0) - (s.custo || 0), mg = s.preco ? Math.round(lucro / s.preco * 100) : 0;
    return `<button class="row" data-act="edit-sabor" data-id="${s.id}"><span class="main"><span class="t">${esc(s.nome)}${s.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
      <span class="s">Custo ${brl(s.custo)} · lucro ${brl(lucro)} por pote (${mg}%)</span></span>
      <span class="end"><span class="v">${brl(s.preco)}</span>${s.ativo === false ? '<span class="pill">Fora do cardápio</span>' : ''}</span></button>`;
  }).join('')}</div>` : `<div class="empty"><b>Nenhum sabor cadastrado</b><p>Cadastre cada sabor com o preço de venda e o custo para fazer um pote. É assim que o app calcula o lucro dos pedidos.</p></div>`)
    + `<div class="note">Mudar o preço de um sabor não altera pedidos antigos: cada pedido guarda o preço do dia em que foi feito.</div>`;
  return { title: 'Sabores', back: true, html, fab: ['novo-sabor', 'Sabor', 'Novo sabor'] };
}

function vEmpresa() {
  const a = ajustes();
  const html = `<form class="f" id="fEmpresa">
    <div class="fld"><label for="e-nome">Nome da empresa</label><input id="e-nome" name="empresa" value="${esc(a.empresa)}"></div>
    <div class="fld"><label for="e-pix">Chave Pix</label><input id="e-pix" name="pix" value="${esc(a.pix)}" placeholder="CPF, celular, e-mail ou chave aleatória">
      <span class="hint">Vai junto na mensagem de cobrança pelo WhatsApp.</span></div>
    <div class="fld"><label for="e-msg">Mensagem de cobrança</label><textarea id="e-msg" name="msg" rows="5">${esc(a.msg || MSG_PADRAO)}</textarea>
      <span class="hint">Use {nome}, {valor}, {pedido}, {data} e {pix} para preencher automaticamente.</span></div>
    <button class="btn primary block">Salvar</button></form>`;
  return {
    title: 'Empresa', back: true, html, mount() {
      $('#fEmpresa').addEventListener('submit', e => {
        e.preventDefault(); const fd = new FormData(e.target);
        put('ajustes', Object.assign(ajustes(), { empresa: fd.get('empresa').trim() || 'Bia Gourmet', pix: fd.get('pix').trim(), msg: fd.get('msg') }));
        toast('Dados da empresa salvos'); ui.sub = null; render();
      });
    }
  };
}

function vBackup() {
  const html = `<div class="note">O backup é um arquivo com todos os pedidos, clientes, sabores, compras e entradas. Guarde no app Arquivos ou no iCloud Drive.</div>
    <button class="btn primary block" data-act="export">Salvar backup agora</button>
    <label class="btn block" for="importFile">Restaurar de um arquivo</label>
    <input type="file" id="importFile" accept=".json,application/json" hidden>
    <p class="eyebrow">${cfg.ultimoBackup ? 'Último backup: ' + new Date(cfg.ultimoBackup).toLocaleString('pt-BR') : 'Nenhum backup feito neste aparelho'}</p>`;
  return {
    title: 'Backup', back: true, html, mount() {
      $('#importFile').addEventListener('change', async e => {
        const f = e.target.files[0]; if (!f) return;
        try {
          const dados = JSON.parse(await f.text());
          if (!dados || !dados.app || dados.app !== 'bia-app') throw new Error('Este arquivo não é um backup do Bia App.');
          let n = 0;
          TIPOS.forEach(t => (dados.dados[t] || []).forEach(r => {
            const loc = db[t][r.id];
            if (!loc || Date.parse(r.updated_at || 0) >= Date.parse(loc.updated_at || 0)) { db[t][r.id] = r; dirty[t + ':' + r.id] = 1; n++; }
          }));
          persist(); agendarSync(); toast(n + ' registros restaurados'); render();
        } catch (err) { toast(err.message || 'Não foi possível ler o arquivo.'); }
      });
    }
  };
}

function vSync() {
  const s = cfg.session;
  let html;
  if (s) {
    html = `<div class="kpis"><div class="kpi hero"><span class="l">Conectado como</span><span class="n" style="font-size:20px">${esc(s.email)}</span>
      <span class="d">${cfg.ultimaSync ? 'Última sincronização: ' + new Date(cfg.ultimaSync).toLocaleString('pt-BR') : 'Ainda não sincronizado'}</span></div></div>
      ${syncErro ? `<div class="note"><b>Erro:</b>&nbsp;${esc(syncErro)}</div>` : ''}
      <div class="note">${Object.keys(dirty).length ? `<b>${Object.keys(dirty).length}</b>&nbsp;alterações esperando para enviar.` : 'Tudo enviado. Para usar no outro iPhone, instale o app e entre com o mesmo e-mail e senha.'}</div>
      <button class="btn primary block" data-act="sync-agora">Sincronizar agora</button>
      <button class="btn block danger" data-act="logout">Sair desta conta</button>`;
  } else {
    html = `<div class="brand center">${logoImg('brand-logo')}</div><div class="note">Entre com a conta da Biagourmet para que os dois iPhones vejam os mesmos dados. Sem internet o app continua funcionando e envia as mudanças depois.</div>
      <form class="f" id="fSync">
        <div class="fld"><label for="s-url">Endereço do projeto Supabase</label><input id="s-url" name="url" value="${esc(cfg.url || DEFAULT_SUPABASE.url)}" placeholder="https://xxxx.supabase.co" autocapitalize="off" autocorrect="off" inputmode="url"></div>
        <div class="fld"><label for="s-key">Chave pública (anon key)</label><input id="s-key" name="key" value="${esc(cfg.key || DEFAULT_SUPABASE.key)}" autocapitalize="off" autocorrect="off" class="mono"></div>
        <div class="fld"><label for="s-email">E-mail</label><input id="s-email" name="email" type="email" autocomplete="username" value="${esc(cfg.ultimoEmail || '')}" autocapitalize="off"></div>
        <div class="fld"><label for="s-senha">Senha</label><input id="s-senha" name="senha" type="password" autocomplete="current-password"></div>
        <button class="btn primary block" id="s-btn">Entrar e sincronizar</button>
        <p class="hint" id="s-err" style="color:var(--bad);margin:0" hidden></p>
      </form>`;
  }
  return {
    title: 'Sincronização', back: true, html, mount() {
      const f = $('#fSync'); if (!f) return;
      f.addEventListener('submit', async e => {
        e.preventDefault(); const fd = new FormData(f), btn = $('#s-btn'), err = $('#s-err');
        btn.disabled = true; btn.textContent = 'Entrando…'; err.hidden = true;
        try {
          cfg.url = fd.get('url').trim().replace(/\/+$/, ''); cfg.key = fd.get('key').trim(); cfg.ultimoEmail = fd.get('email').trim();
          await login(cfg.ultimoEmail, fd.get('senha'));
          // todos os dados locais sobem para a nuvem
          TIPOS.forEach(t => Object.keys(db[t]).forEach(id => { dirty[t + ':' + id] = 1; }));
          cfg.lastPull = null; saveCfg(); persist();
          toast('Conectado! Sincronizando…'); render(); await sincronizar(true);
        } catch (ex) {
          err.textContent = ex.message; err.hidden = false; btn.disabled = false; btn.textContent = 'Entrar e sincronizar';
        }
      });
    }
  };
}

/* ================= folha / formulários ================= */
let sheetOnClose = null;
function abrirFolha(titulo, html, mount) {
  $('#sheetTitle').textContent = titulo;
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false; $('#sheetBg').hidden = false;
  document.body.style.overflow = 'hidden';
  $('#sheetBody').scrollTop = 0;
  if (mount) mount($('#sheetBody'));
}
function fecharFolha() {
  $('#sheet').hidden = true; $('#sheetBg').hidden = true; document.body.style.overflow = '';
  $('#sheetBody').innerHTML = '';
  if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
}
const fld = (id, label, input, hint) => `<div class="fld"><label for="${id}">${label}</label>${input}${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
const inp = (id, name, v, extra = '') => `<input id="${id}" name="${name}" value="${esc(v ?? '')}" ${extra}>`;
const moneyInp = (id, name, c, extra = '') => `<div class="money"><input id="${id}" name="${name}" inputmode="decimal" placeholder="0,00" value="${moneyVal(c)}" ${extra}></div>`;
const sel = (id, name, opts, v) => `<select id="${id}" name="${name}">${opts.map(o => { const [val, txt] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(txt)}</option>`; }).join('')}</select>`;
const btnExcluir = () => `<button type="button" class="btn block danger" data-del>Excluir</button>`;
function ligarExcluir(root, fn) {
  const b = root.querySelector('[data-del]'); if (!b) return;
  b.addEventListener('click', () => {
    if (b.classList.contains('armed')) { fn(); return; }
    b.classList.add('armed'); b.textContent = 'Toque de novo para confirmar';
    setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Excluir'; } }, 4000);
  });
}

/* ---------- pedido ---------- */
function formPedido(id, preset = {}) {
  const orig = get('pedidos', id);
  const p = orig ? JSON.parse(JSON.stringify(orig)) : Object.assign({ data: hoje(), entrega: addDias(hoje(), 1), status: 'novo', itens: [], taxa: 0, desconto: 0 }, preset);
  const sabores = list('sabores').sort(byNome);
  const ativos = sabores.filter(s => s.ativo !== false);
  if (!p.itens.length && ativos[0]) p.itens = [{ saborId: ativos[0].id, nome: ativos[0].nome, qtd: 1, preco: ativos[0].preco || 0, custo: ativos[0].custo || 0 }];
  const clientes = list('clientes').sort(byNome);
  const optSabores = sid => {
    const lst = ativos.slice(); const atual = get('sabores', sid);
    if (atual && atual.ativo === false) lst.push(atual);
    return lst.map(s => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.nome)} — ${brl(s.preco)}</option>`).join('');
  };
  const itemRow = it => `<div class="item-row">
      <select name="saborId" aria-label="Sabor">${optSabores(it.saborId)}</select>
      <button type="button" class="rm" data-rm aria-label="Remover sabor">${I.x}</button>
      <div class="sub">
        <div class="stepper"><button type="button" data-step="-1" aria-label="Menos">−</button><input name="qtd" inputmode="numeric" value="${it.qtd || 1}" aria-label="Quantidade"><button type="button" data-step="1" aria-label="Mais">+</button></div>
        <div class="money"><input name="preco" inputmode="decimal" value="${moneyVal(it.preco)}" aria-label="Preço por pote"></div>
        <span class="item-sum"></span>
      </div></div>`;
  const pagos = orig ? list('receitas').filter(r => r.pedidoId === orig.id).sort((a, b) => (a.data > b.data ? 1 : -1)) : [];
  const html = `<form class="f" id="fPed" novalidate>
    ${fld('p-cli', 'Cliente', sel('p-cli', 'clienteId', [['', 'Escolha o cliente…'], ...clientes.map(c => [c.id, c.nome]), ['__novo', '+ Novo cliente']], p.clienteId || (clientes.length ? '' : '__novo')))}
    <div id="novoCli" class="grid2" hidden>
      ${fld('p-cn', 'Nome', inp('p-cn', 'novoNome', '', 'autocomplete="off"'))}
      ${fld('p-cw', 'WhatsApp', inp('p-cw', 'novoWhats', '', 'inputmode="tel" placeholder="(11) 90000-0000"'))}
    </div>
    <div class="fld"><span class="lbl">Sabores</span>
      ${sabores.length ? `<div class="items" id="itens">${p.itens.map(itemRow).join('')}</div>
      <button type="button" class="btn soft" id="addItem">${I.plus}Adicionar sabor</button>`
      : `<div class="note">Cadastre os sabores primeiro em <b>Mais → Sabores e preços</b>.</div>`}
    </div>
    <div class="grid2">
      ${fld('p-taxa', 'Taxa de entrega', moneyInp('p-taxa', 'taxa', p.taxa))}
      ${fld('p-desc', 'Desconto', moneyInp('p-desc', 'desconto', p.desconto))}
    </div>
    <div class="totalbox"><span>Total do pedido</span><b id="pTotal">R$ 0,00</b></div>
    <div class="grid2">
      ${fld('p-data', 'Data do pedido', inp('p-data', 'data', p.data, 'type="date"'))}
      ${fld('p-ent', 'Entrega', inp('p-ent', 'entrega', p.entrega, 'type="date"'))}
    </div>
    ${fld('p-venc', 'Cobrar em', inp('p-venc', 'vencimento', p.vencimento || '', 'type="date"'), 'Data em que o app vai lembrar de cobrar. Em branco, usa a data de entrega.')}
    ${fld('p-st', 'Situação', sel('p-st', 'status', Object.entries(STATUS).map(([k, v]) => [k, v.nome]), p.status))}
    ${!orig ? `<label class="check"><input type="checkbox" name="jaPago" id="p-pago"> Já foi pago</label>
      <div id="formaBox" hidden>${fld('p-forma', 'Forma de pagamento', sel('p-forma', 'forma', FORMAS, 'Pix'))}</div>` : ''}
    ${fld('p-obs', 'Observações', `<textarea id="p-obs" name="obs" placeholder="Endereço, recado no pote, horário…">${esc(p.obs || '')}</textarea>`)}
    ${orig ? `<div class="paybox"><div class="kv"><span>Pagamento</span>${pagPill(orig)}</div>
      <div class="progress"><i style="width:${Math.min(100, totalPedido(orig) ? pago(orig) / totalPedido(orig) * 100 : 0)}%"></i></div>
      <div class="kv"><span>Recebido</span><b>${brl(pago(orig))} de ${brl(totalPedido(orig))}</b></div>
      ${pagos.map(r => `<div class="kv"><span>${dataCurta(r.data)} · ${esc(r.forma || '')}</span><b>${brl(r.valor)}</b></div>`).join('')}
      ${saldo(orig) > 0 ? `<div class="card-actions"><button type="button" class="btn soft small" data-act="receber" data-id="${orig.id}">${I.check}Registrar pagamento</button>
        <button type="button" class="btn wa small" data-act="wa" data-id="${orig.id}">${I.wa}Cobrar</button></div>` : ''}
    </div>` : ''}
    <div class="form-actions"><button class="btn primary block">${orig ? 'Salvar alterações' : 'Salvar pedido'}</button>${orig ? btnExcluir() : ''}</div>
  </form>`;
  abrirFolha(orig ? 'Pedido de ' + nomeCliente(orig) : 'Novo pedido', html, root => {
    const f = $('#fPed', root), itens = $('#itens', root);
    const lerItens = () => itens ? $$('.item-row', itens).map(r => {
      const s = get('sabores', $('[name=saborId]', r).value);
      return { saborId: s?.id, nome: s?.nome, qtd: Math.max(0, parseInt($('[name=qtd]', r).value, 10) || 0), preco: parseMoney($('[name=preco]', r).value), custo: s?.custo || 0 };
    }) : [];
    const recalc = () => {
      const its = lerItens();
      if (itens) $$('.item-row', itens).forEach((r, i) => { $('.item-sum', r).textContent = '= ' + brl(its[i].qtd * its[i].preco); });
      const t = Math.max(0, its.reduce((s, i) => s + i.qtd * i.preco, 0) + parseMoney(f.taxa.value) - parseMoney(f.desconto.value));
      $('#pTotal', root).textContent = brl(t);
    };
    const cliSel = f.clienteId, novoBox = $('#novoCli', root);
    const toggleCli = () => { novoBox.hidden = cliSel.value !== '__novo'; if (!novoBox.hidden) $('#p-cn', root).focus(); };
    cliSel.addEventListener('change', toggleCli); novoBox.hidden = cliSel.value !== '__novo';
    if (itens) {
      itens.addEventListener('click', e => {
        const st = e.target.closest('[data-step]');
        if (st) { const q = st.parentElement.querySelector('[name=qtd]'); q.value = Math.max(1, (parseInt(q.value, 10) || 0) + Number(st.dataset.step)); recalc(); }
        const rm = e.target.closest('[data-rm]');
        if (rm && $$('.item-row', itens).length > 1) { rm.closest('.item-row').remove(); recalc(); }
      });
      itens.addEventListener('change', e => {
        if (e.target.name === 'saborId') { const s = get('sabores', e.target.value); if (s) e.target.closest('.item-row').querySelector('[name=preco]').value = moneyVal(s.preco); }
        recalc();
      });
      $('#addItem', root).addEventListener('click', () => {
        const s = ativos[0]; if (!s) return;
        itens.insertAdjacentHTML('beforeend', itemRow({ saborId: s.id, qtd: 1, preco: s.preco }));
        recalc();
      });
    }
    f.addEventListener('input', recalc);
    const pg = $('#p-pago', root); if (pg) pg.addEventListener('change', () => { $('#formaBox', root).hidden = !pg.checked; });
    recalc();
    ligarExcluir(root, () => {
      list('receitas').filter(r => r.pedidoId === orig.id).forEach(r => apagar('receitas', r.id));
      apagar('pedidos', orig.id); fecharFolha(); toast('Pedido excluído'); render();
    });
    f.addEventListener('submit', e => {
      e.preventDefault();
      let clienteId = cliSel.value;
      if (clienteId === '__novo') {
        const nome = f.novoNome.value.trim();
        if (!nome) { toast('Digite o nome do cliente'); f.novoNome.focus(); return; }
        clienteId = put('clientes', { nome, whatsapp: f.novoWhats.value.trim() }).id;
      }
      if (!clienteId) { toast('Escolha o cliente'); cliSel.focus(); return; }
      const its = lerItens().filter(i => i.qtd > 0 && i.saborId);
      if (!its.length) { toast('Adicione pelo menos um sabor'); return; }
      const novo = Object.assign(orig ? JSON.parse(JSON.stringify(orig)) : {}, {
        clienteId, itens: its, taxa: parseMoney(f.taxa.value), desconto: parseMoney(f.desconto.value),
        data: f.data.value || hoje(), entrega: f.entrega.value || f.data.value || hoje(), vencimento: f.vencimento.value || '',
        status: f.status.value, obs: f.obs.value.trim()
      });
      const salvo = put('pedidos', novo);
      if (!orig && f.jaPago && f.jaPago.checked) {
        put('receitas', { data: hoje(), valor: totalPedido(salvo), pedidoId: salvo.id, forma: f.forma.value, categoria: 'Pagamento de pedido' });
      }
      fecharFolha(); toast(orig ? 'Pedido atualizado' : 'Pedido salvo'); render();
    });
  });
}

/* ---------- entrada (receita) ---------- */
function formReceita(id, preset = {}) {
  const orig = get('receitas', id);
  const r = orig ? Object.assign({}, orig) : Object.assign({ data: hoje(), forma: 'Pix', categoria: 'Pagamento de pedido' }, preset);
  _pagos = null;
  const peds = list('pedidos').filter(p => saldo(p) > 0 || p.id === r.pedidoId).sort((a, b) => (a.entrega < b.entrega ? 1 : -1));
  const html = `<form class="f" id="fRec">
    ${fld('r-val', 'Valor recebido', moneyInp('r-val', 'valor', r.valor, 'required'))}
    ${fld('r-ped', 'Pedido', sel('r-ped', 'pedidoId', [['', 'Nenhum (venda avulsa ou outra entrada)'], ...peds.map(p => [p.id, nomeCliente(p) + ' · ' + dataCurta(p.entrega) + ' · falta ' + brl(saldo(p))])], r.pedidoId))}
    <div class="grid2">${fld('r-data', 'Data', inp('r-data', 'data', r.data, 'type="date"'))}${fld('r-forma', 'Forma', sel('r-forma', 'forma', FORMAS, r.forma))}</div>
    ${fld('r-cat', 'Tipo', sel('r-cat', 'categoria', CAT_ENTRADA, r.categoria))}
    ${fld('r-desc', 'Descrição', inp('r-desc', 'descricao', r.descricao, 'placeholder="Opcional"'))}
    <div class="form-actions"><button class="btn primary block">${orig ? 'Salvar' : 'Registrar entrada'}</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? 'Entrada' : 'Registrar pagamento', html, root => {
    const f = $('#fRec', root);
    f.pedidoId.addEventListener('change', () => {
      const p = get('pedidos', f.pedidoId.value);
      if (p && !orig) f.valor.value = moneyVal(saldo(p));
      f.categoria.value = p ? 'Pagamento de pedido' : (f.categoria.value === 'Pagamento de pedido' ? 'Venda avulsa' : f.categoria.value);
    });
    if (!orig && !r.pedidoId) f.categoria.value = 'Venda avulsa';
    ligarExcluir(root, () => { apagar('receitas', orig.id); fecharFolha(); toast('Entrada excluída'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const valor = parseMoney(f.valor.value);
      if (valor <= 0) { toast('Digite o valor recebido'); f.valor.focus(); return; }
      put('receitas', Object.assign(orig || {}, { valor, pedidoId: f.pedidoId.value || null, data: f.data.value || hoje(), forma: f.forma.value, categoria: f.categoria.value, descricao: f.descricao.value.trim() }));
      _pagos = null;
      const p = get('pedidos', f.pedidoId.value);
      fecharFolha(); toast(p && saldo(p) === 0 ? 'Pedido quitado' : 'Entrada registrada'); render();
    });
  });
}

/* ---------- compra ---------- */
function formCompra(id) {
  const orig = get('compras', id);
  const c = orig ? Object.assign({}, orig) : { data: hoje(), categoria: 'Ingredientes' };
  const itensConhecidos = Array.from(new Set(list('compras').map(x => x.item).filter(Boolean))).sort();
  const forn = Array.from(new Set(list('compras').map(x => x.fornecedor).filter(Boolean))).sort();
  const html = `<form class="f" id="fComp">
    ${fld('c-item', 'O que foi comprado', inp('c-item', 'item', c.item, 'list="dl-itens" placeholder="Ex.: Leite condensado" autocomplete="off"'))}
    <datalist id="dl-itens">${itensConhecidos.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <div class="grid2">${fld('c-val', 'Valor total', moneyInp('c-val', 'valor', c.valor))}${fld('c-qtd', 'Quantidade', inp('c-qtd', 'quantidade', c.quantidade, 'placeholder="Ex.: 12 latas"'))}</div>
    <div class="grid2">${fld('c-data', 'Data', inp('c-data', 'data', c.data, 'type="date"'))}${fld('c-cat', 'Categoria', sel('c-cat', 'categoria', CAT_COMPRA, c.categoria))}</div>
    ${fld('c-forn', 'Onde comprou', inp('c-forn', 'fornecedor', c.fornecedor, 'list="dl-forn" placeholder="Opcional" autocomplete="off"'))}
    <datalist id="dl-forn">${forn.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <div class="form-actions"><button class="btn primary block">${orig ? 'Salvar' : 'Registrar compra'}</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? 'Compra' : 'Nova compra de insumos', html, root => {
    const f = $('#fComp', root);
    ligarExcluir(root, () => { apagar('compras', orig.id); fecharFolha(); toast('Compra excluída'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const valor = parseMoney(f.valor.value);
      if (!f.item.value.trim()) { toast('Diga o que foi comprado'); f.item.focus(); return; }
      if (valor <= 0) { toast('Digite o valor da compra'); f.valor.focus(); return; }
      put('compras', Object.assign(orig || {}, { item: f.item.value.trim(), valor, quantidade: f.quantidade.value.trim(), data: f.data.value || hoje(), categoria: f.categoria.value, fornecedor: f.fornecedor.value.trim() }));
      fecharFolha(); toast('Compra registrada'); render();
    });
  });
}

/* ---------- cliente ---------- */
function formCliente(id) {
  const orig = get('clientes', id);
  const c = orig ? Object.assign({}, orig) : {};
  const html = `<form class="f" id="fCli">
    ${fld('cl-nome', 'Nome', inp('cl-nome', 'nome', c.nome, 'autocomplete="off"'))}
    ${fld('cl-wa', 'WhatsApp', inp('cl-wa', 'whatsapp', c.whatsapp, 'inputmode="tel" placeholder="(11) 90000-0000"'))}
    ${fld('cl-end', 'Endereço', inp('cl-end', 'endereco', c.endereco, 'placeholder="Opcional"'))}
    ${fld('cl-obs', 'Observações', `<textarea id="cl-obs" name="obs" placeholder="Preferências, alergias, aniversário…">${esc(c.obs || '')}</textarea>`)}
    <div class="form-actions"><button class="btn primary block">Salvar</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? 'Editar cliente' : 'Novo cliente', html, root => {
    const f = $('#fCli', root);
    ligarExcluir(root, () => { apagar('clientes', orig.id); fecharFolha(); toast('Cliente excluído'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      if (!f.nome.value.trim()) { toast('Digite o nome'); f.nome.focus(); return; }
      put('clientes', Object.assign(orig || {}, { nome: f.nome.value.trim(), whatsapp: f.whatsapp.value.trim(), endereco: f.endereco.value.trim(), obs: f.obs.value.trim() }));
      fecharFolha(); toast('Cliente salvo'); render();
    });
  });
}

function verCliente(id) {
  const c = get('clientes', id); if (!c) return;
  const ps = list('pedidos').filter(p => p.clienteId === id).sort((a, b) => (a.entrega < b.entrega ? 1 : -1));
  const validos = ps.filter(p => p.status !== 'cancelado');
  const total = validos.reduce((s, p) => s + totalPedido(p), 0), ab = validos.reduce((s, p) => s + saldo(p), 0);
  const html = `<div class="kpis">
      <div class="kpi"><span class="l">Já comprou</span><span class="n">${brlCurto(total)}</span><span class="d">${validos.length} pedidos · ${validos.reduce((s, p) => s + potes(p), 0)} potes</span></div>
      <div class="kpi"><span class="l">Em aberto</span><span class="n ${ab ? 'down' : ''}">${brlCurto(ab)}</span><span class="d">${ab ? 'a receber' : 'nada pendente'}</span></div></div>
    ${c.whatsapp || c.endereco || c.obs ? `<div class="paybox">${c.whatsapp ? `<div class="kv"><span>WhatsApp</span><b>${esc(c.whatsapp)}</b></div>` : ''}${c.endereco ? `<div class="kv"><span>Endereço</span><b style="text-align:right">${esc(c.endereco)}</b></div>` : ''}${c.obs ? `<div class="kv"><span>Obs.</span><b style="text-align:right;font-weight:500">${esc(c.obs)}</b></div>` : ''}</div>` : ''}
    <div class="card-actions"><button class="btn primary" data-act="novo-pedido" data-id="${c.id}">${I.plus}Novo pedido</button><button class="btn" data-act="edit-cliente" data-id="${c.id}">Editar</button>
      ${c.whatsapp ? `<a class="btn wa" href="https://wa.me/${foneWa(c.whatsapp)}" target="_blank" rel="noopener">${I.wa}WhatsApp</a>` : ''}</div>
    <div class="sec"><div class="sec-h"><h2>Pedidos</h2></div>${ps.length ? `<div class="list">${ps.map(rowPedido).join('')}</div>` : '<div class="empty"><p>Nenhum pedido ainda.</p></div>'}</div>`;
  abrirFolha(c.nome, html);
}

/* ---------- sabor ---------- */
function formSabor(id) {
  const orig = get('sabores', id);
  const s = orig ? Object.assign({}, orig) : { ativo: true };
  const html = `<form class="f" id="fSab">
    ${fld('sb-nome', 'Nome do sabor', inp('sb-nome', 'nome', s.nome, 'placeholder="Ex.: Ninho com Nutella" autocomplete="off"'))}
    <div class="grid2">${fld('sb-preco', 'Preço de venda', moneyInp('sb-preco', 'preco', s.preco))}${fld('sb-custo', 'Custo por pote', moneyInp('sb-custo', 'custo', s.custo), 'Ingredientes + pote + colher')}</div>
    <div class="totalbox"><span>Lucro por pote</span><b id="sbLucro">R$ 0,00</b></div>
    <label class="check"><input type="checkbox" name="ativo" ${s.ativo !== false ? 'checked' : ''}> Está no cardápio</label>
    <div class="form-actions"><button class="btn primary block">Salvar sabor</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? 'Editar sabor' : 'Novo sabor', html, root => {
    const f = $('#fSab', root);
    const rc = () => { const l = parseMoney(f.preco.value) - parseMoney(f.custo.value), p = parseMoney(f.preco.value); $('#sbLucro', root).textContent = brl(l) + (p ? ` (${Math.round(l / p * 100)}%)` : ''); };
    f.addEventListener('input', rc); rc();
    ligarExcluir(root, () => { apagar('sabores', orig.id); fecharFolha(); toast('Sabor excluído'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      if (!f.nome.value.trim()) { toast('Digite o nome do sabor'); f.nome.focus(); return; }
      put('sabores', Object.assign(orig || {}, { nome: f.nome.value.trim(), preco: parseMoney(f.preco.value), custo: parseMoney(f.custo.value), ativo: f.ativo.checked }));
      fecharFolha(); toast('Sabor salvo'); render();
    });
  });
}

/* ================= cobrança: WhatsApp e Calendário ================= */
const MSG_PADRAO = 'Oi, {nome}! Tudo bem? Passando para lembrar do pagamento do seu pedido de bolo de pote ({pedido}), entregue em {data}. O valor é {valor}.\n\nChave Pix: {pix}\n\nObrigada pela preferência!';
function foneWa(f) { let d = soDigitos(f); if (d.length === 10 || d.length === 11) d = '55' + d; return d; }
function mensagemCobranca(p) {
  const a = ajustes(), c = get('clientes', p.clienteId);
  let msg = (a.msg || MSG_PADRAO)
    .replace(/\{nome\}/g, (c?.nome || '').split(' ')[0])
    .replace(/\{valor\}/g, brl(saldo(p)))
    .replace(/\{pedido\}/g, resumoItens(p))
    .replace(/\{data\}/g, dataCurta(p.entrega))
    .replace(/\{pix\}/g, a.pix || '(cadastre a chave em Mais → Dados da empresa)');
  if (!a.pix) msg = msg.replace(/\n*Chave Pix: \(cadastre[^)]*\)\n*/, '\n\n');
  return msg;
}
function abrirWhatsApp(p) {
  const c = get('clientes', p.clienteId);
  const txt = encodeURIComponent(mensagemCobranca(p));
  const fone = c?.whatsapp ? foneWa(c.whatsapp) : '';
  window.open(`https://wa.me/${fone}?text=${txt}`, '_blank', 'noopener');
}
async function lembreteCalendario(p) {
  const v = vencimento(p) || hoje();
  const dia = diffDias(v, hoje()) < 0 ? hoje() : v;
  const d1 = dia.replace(/-/g, ''), d2 = addDias(dia, 1).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const escIcs = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const titulo = `Cobrar ${nomeCliente(p)} — ${brl(saldo(p))}`;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Biagourmet//Bia App//PT', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:cobranca-${p.id}@bia-app`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d1}`, `DTEND;VALUE=DATE:${d2}`,
    `SUMMARY:${escIcs(titulo)}`, `DESCRIPTION:${escIcs('Pedido: ' + resumoItens(p) + '\nEntrega: ' + dataCurta(p.entrega))}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escIcs(titulo)}`, 'TRIGGER:PT9H', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const nome = 'cobranca-' + soDigitos(d1) + '.ics';
  try {
    const file = new File([ics], nome, { type: 'text/calendar' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: titulo }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast('Abra o arquivo para adicionar ao Calendário');
}

/* ================= backup ================= */
async function exportar() {
  const dados = {}; TIPOS.forEach(t => { dados[t] = Object.values(db[t]); });
  const json = JSON.stringify({ app: 'bia-app', versao: VERSAO, gerado_em: nowIso(), dados }, null, 1);
  const nome = 'bia-app-backup-' + hoje() + '.json';
  cfg.ultimoBackup = nowIso(); saveCfg();
  try {
    const file = new File([json], nome, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Backup do Bia App' }); render(); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  render();
}

/* ================= sincronização (Supabase) ================= */
const DEFAULT_SUPABASE = window.BIA_SUPABASE || { url: '', key: '' };
let syncando = false, syncErro = '', syncTimer = null;
function syncBadge() {
  if (!cfg.session) return '';
  const st = syncando ? 'busy' : syncErro ? 'err' : navigator.onLine === false ? '' : 'on';
  const txt = syncando ? 'Enviando' : syncErro ? 'Erro' : navigator.onLine === false ? 'Offline' : Object.keys(dirty).length ? 'Pendente' : 'Em dia';
  return `<button class="sync-dot ${st}" data-act="ir-sub" data-id="sync" aria-label="Sincronização: ${txt}"><i></i>${txt}</button>`;
}
function atualizarSyncBadge() { const b = $('.sync-dot'); if (b) b.outerHTML = syncBadge(); }
async function authFetch(path, body) {
  const res = await fetch(cfg.url + path, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = j.error_description || j.msg || j.message || ('Erro ' + res.status);
    throw new Error(/invalid login/i.test(m) ? 'E-mail ou senha incorretos.' : m);
  }
  return j;
}
async function login(email, senha) {
  if (!cfg.url || !/^https:\/\//.test(cfg.url)) throw new Error('Confira o endereço do projeto (começa com https://).');
  if (!cfg.key) throw new Error('Cole a chave pública do projeto.');
  const j = await authFetch('/auth/v1/token?grant_type=password', { email, password: senha });
  guardarSessao(j);
}
function guardarSessao(j) {
  cfg.session = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: j.user?.email || cfg.session?.email || cfg.ultimoEmail };
  saveCfg();
}
async function token() {
  const s = cfg.session; if (!s) return null;
  if (Date.now() / 1000 > s.expires_at - 120) {
    try { guardarSessao(await authFetch('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh_token })); }
    catch (e) { if (navigator.onLine !== false) { cfg.session = null; saveCfg(); throw new Error('Sessão expirada. Entre novamente.'); } throw e; }
  }
  return cfg.session.access_token;
}
async function api(path, opts = {}) {
  const tk = await token();
  const res = await fetch(cfg.url + '/rest/v1' + path, Object.assign({}, opts, {
    headers: Object.assign({ apikey: cfg.key, Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, opts.headers || {})
  }));
  if (!res.ok) {
    const t = await res.text();
    if (res.status === 404 || /registros/.test(t) && /does not exist|not find/i.test(t)) throw new Error('A tabela "registros" não existe no Supabase. Rode o arquivo supabase.sql.');
    throw new Error('Erro ' + res.status + ': ' + t.slice(0, 140));
  }
  const t = await res.text(); return t ? JSON.parse(t) : null;
}
function agendarSync(ms = 1500) { if (!cfg.session) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => sincronizar(), ms); }
async function sincronizar(avisar) {
  if (!cfg.session || syncando) return;
  if (navigator.onLine === false) { atualizarSyncBadge(); return; }
  syncando = true; atualizarSyncBadge();
  try {
    // 1) envia o que mudou aqui
    const chaves = Object.keys(dirty);
    for (let i = 0; i < chaves.length; i += 200) {
      const lote = chaves.slice(i, i + 200);
      const enviados = {};
      const rows = lote.map(k => {
        const [t, id] = k.split(':'); const r = db[t] && db[t][id]; if (!r) return null;
        enviados[k] = r.updated_at;
        return { id, tipo: t, dados: r, updated_at: r.updated_at, deleted: !!r.deleted };
      }).filter(Boolean);
      if (rows.length) await api('/registros?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
      lote.forEach(k => { const [t, id] = k.split(':'); if (!db[t] || !db[t][id] || db[t][id].updated_at === enviados[k]) delete dirty[k]; });
      persist();
    }
    // 2) recebe o que mudou no outro aparelho
    let desde = cfg.lastPull ? new Date(Date.parse(cfg.lastPull) - 15000).toISOString() : '1970-01-01T00:00:00Z';
    let mudou = false;
    for (let volta = 0; volta < 50; volta++) {
      const rows = await api(`/registros?select=id,tipo,dados,deleted,sincronizado_em&sincronizado_em=gt.${encodeURIComponent(desde)}&order=sincronizado_em.asc&limit=1000`);
      rows.forEach(row => {
        if (!db[row.tipo]) return;
        const loc = db[row.tipo][row.id], rem = Object.assign({}, row.dados, { deleted: !!row.deleted });
        if (!loc || Date.parse(rem.updated_at || 0) > Date.parse(loc.updated_at || 0)) { db[row.tipo][row.id] = rem; delete dirty[row.tipo + ':' + row.id]; mudou = true; }
      });
      if (rows.length) { desde = rows[rows.length - 1].sincronizado_em; cfg.lastPull = desde; }
      if (rows.length < 1000) break;
    }
    cfg.ultimaSync = nowIso(); syncErro = ''; saveCfg(); persist();
    if (mudou && $('#sheet').hidden) render();
    if (avisar) { toast('Sincronizado'); }
  } catch (e) {
    syncErro = e.message || 'Falha na sincronização';
    if (avisar) toast(syncErro);
  } finally {
    syncando = false;
    if ($('#sheet').hidden && ui.tab === 'mais' && ui.sub === 'sync') render(); else atualizarSyncBadge();
  }
}

/* ================= dados de exemplo ================= */
function carregarExemplo() {
  const h = hoje(), D = n => addDias(h, n);
  const S = {}, C = {};
  [['Ninho com Nutella', 1500, 520], ['Brigadeiro', 1200, 380], ['Morango com Ninho', 1400, 560], ['Prestígio', 1300, 430], ['Red Velvet', 1500, 610], ['Limão', 1200, 360]]
    .forEach(([nome, preco, custo]) => { S[nome] = put('sabores', { nome, preco, custo, ativo: true, demo: true }); });
  [['Ana Ribeiro', '(11) 98765-4321'], ['Carla Mendes', '(11) 97654-3210'], ['Escritório Lumen', '(11) 3333-4444'], ['Júlia Santos', '(11) 96543-2109'], ['Marcos Oliveira', '(11) 95432-1098'], ['Patrícia Lima', '(11) 94321-0987']]
    .forEach(([nome, whatsapp]) => { C[nome] = put('clientes', { nome, whatsapp, demo: true }); });
  const it = (nome, qtd) => ({ saborId: S[nome].id, nome, qtd, preco: S[nome].preco, custo: S[nome].custo });
  const ped = (cli, itens, data, entrega, status, pagoN, venc, forma = 'Pix') => {
    const p = put('pedidos', { clienteId: C[cli].id, itens, data, entrega, status, vencimento: venc || '', taxa: 0, desconto: 0, demo: true });
    const t = totalPedido(p), v = pagoN === true ? t : pagoN || 0;
    if (v > 0) put('receitas', { data: entrega <= h ? entrega : data, valor: v, pedidoId: p.id, forma, categoria: 'Pagamento de pedido', demo: true });
    return p;
  };
  const nomes = Object.keys(C), sab = Object.keys(S);
  // histórico dos últimos meses
  for (let k = 160; k > 12; k -= 4) {
    const cli = nomes[k % nomes.length];
    const itens = [it(sab[k % sab.length], 2 + (k % 5)), it(sab[(k + 2) % sab.length], 1 + (k % 3))];
    if (k % 3 === 0) itens.push(it(sab[(k + 4) % sab.length], 4));
    ped(cli, itens, D(-k - 2), D(-k), 'entregue', true, '', k % 2 ? 'Pix' : 'Dinheiro');
  }
  // pedidos recentes e futuros
  ped('Ana Ribeiro', [it('Ninho com Nutella', 4), it('Brigadeiro', 2)], D(-12), D(-9), 'entregue', 0, D(-4));
  ped('Escritório Lumen', [it('Red Velvet', 10), it('Limão', 10), it('Prestígio', 10)], D(-8), D(-6), 'entregue', 20000, D(-1), 'Transferência');
  ped('Carla Mendes', [it('Morango com Ninho', 3)], D(-4), D(-2), 'entregue', 0, D(0));
  ped('Marcos Oliveira', [it('Brigadeiro', 6)], D(-3), D(-1), 'entregue', 0, D(2));
  ped('Júlia Santos', [it('Ninho com Nutella', 5), it('Red Velvet', 3)], D(-1), D(0), 'pronto', 0, D(0));
  ped('Patrícia Lima', [it('Prestígio', 2), it('Limão', 2)], D(0), D(1), 'producao', true, '');
  ped('Escritório Lumen', [it('Ninho com Nutella', 15), it('Brigadeiro', 15)], D(0), D(3), 'novo', 0, D(10));
  ped('Ana Ribeiro', [it('Morango com Ninho', 6)], D(0), D(5), 'novo', 3000, D(5));
  // compras
  const comp = [['Leite condensado', 'Ingredientes', 8900, '12 latas', 'Atacadão'], ['Creme de leite', 'Ingredientes', 5400, '12 caixas', 'Atacadão'], ['Leite Ninho', 'Ingredientes', 6200, '2 latas 750g', 'Atacadão'],
    ['Nutella', 'Ingredientes', 7800, '3 potes 650g', 'Assaí'], ['Potes 250 ml com tampa', 'Embalagens', 9600, '200 un.', 'Casa das Embalagens'], ['Colheres e etiquetas', 'Embalagens', 3500, '200 un.', 'Casa das Embalagens'],
    ['Morangos', 'Ingredientes', 4200, '6 bandejas', 'Feira'], ['Botijão de gás', 'Gás e energia', 11000, '1 un.', 'Ultragaz'], ['Chocolate em pó 50%', 'Ingredientes', 3900, '1 kg', 'Assaí']];
  for (let k = 158; k >= 2; k -= 6) {
    const [item, categoria, valor, quantidade, fornecedor] = comp[k % comp.length];
    put('compras', { item, categoria, valor: valor + (k % 7) * 150, quantidade, fornecedor, data: D(-k), demo: true });
  }
  put('receitas', { data: D(-20), valor: 6000, categoria: 'Venda avulsa', forma: 'Dinheiro', descricao: 'Feirinha do bairro', demo: true });
  toast('Dados de exemplo carregados');
}
function apagarExemplo() {
  TIPOS.forEach(t => list(t).filter(r => r.demo).forEach(r => apagar(t, r.id)));
  toast('Dados de exemplo apagados');
}

/* ================= toast ================= */
let toastT = null;
function toast(msg, acao) {
  const t = $('#toast'); if (!t) return;
  t.innerHTML = `<span>${esc(msg)}</span>` + (acao ? `<button type="button">${esc(acao[0])}</button>` : '');
  if (acao) t.querySelector('button').onclick = acao[1];
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, acao ? 10000 : 2600);
}

/* ================= eventos ================= */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  const naFolha = !!el.closest('#sheet');
  const abrirDepois = fn => { if (naFolha) { sheetOnClose = fn; fecharFolha(); } else fn(); };
  switch (act) {
    case 'tab': ui.tab = id; ui.sub = null; saveUi(); fecharSeAberta(); render(); window.scrollTo(0, 0); break;
    case 'ir-sub': ui.tab = 'mais'; ui.sub = id; render(); window.scrollTo(0, 0); break;
    case 'voltar': ui.sub = null; render(); break;
    case 'fechar': fecharFolha(); break;
    case 'novo-pedido': abrirDepois(() => formPedido(null, id ? { clienteId: id } : {})); break;
    case 'edit-pedido': abrirDepois(() => formPedido(id)); break;
    case 'receber': {
      const p = get('pedidos', id);
      abrirDepois(() => formReceita(null, { pedidoId: id, valor: p ? saldo(p) : 0, categoria: 'Pagamento de pedido' }));
      break;
    }
    case 'wa': { const p = get('pedidos', id); if (p) abrirWhatsApp(p); break; }
    case 'lembrete': { const p = get('pedidos', id); if (p) lembreteCalendario(p); break; }
    case 'novo-cliente': formCliente(); break;
    case 'edit-cliente': abrirDepois(() => formCliente(id)); break;
    case 'ver-cliente': verCliente(id); break;
    case 'novo-sabor': formSabor(); break;
    case 'edit-sabor': formSabor(id); break;
    case 'nova-compra': formCompra(); break;
    case 'edit-compra': formCompra(id); break;
    case 'nova-receita': formReceita(null, {}); break;
    case 'edit-receita': formReceita(id); break;
    case 'mes': ui.mes = mesShift(ui.mes, Number(id)); if (ui.mes > mesAtual()) ui.mes = mesAtual(); render(); break;
    case 'fin-seg': ui.finSeg = id; saveUi(); render(); break;
    case 'ped-filtro': ui.pedFiltro = id; saveUi(); render(); break;
    case 'sync-agora': sincronizar(true); break;
    case 'logout': cfg.session = null; cfg.lastPull = null; syncErro = ''; saveCfg(); toast('Você saiu. Os dados continuam neste aparelho.'); render(); break;
    case 'export': exportar(); break;
    case 'demo-load': carregarExemplo(); render(); break;
    case 'demo-clear': apagarExemplo(); render(); break;
  }
});
function fecharSeAberta() { if (!$('#sheet').hidden) fecharFolha(); }
document.addEventListener('click', e => { if (e.target.id === 'sheetBg') fecharFolha(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) fecharFolha(); });
window.addEventListener('online', () => { atualizarSyncBadge(); agendarSync(300); });
window.addEventListener('offline', atualizarSyncBadge);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (ui.mes > mesAtual() || ui._dia !== hoje()) { ui._dia = hoje(); if ($('#sheet').hidden) render(); }
    agendarSync(200);
  }
});
setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 60000);

/* ================= início ================= */
const VERSAO = '1.1.0';
function iniciar() {
  montarCasca();
  ui._dia = hoje();
  if (window.BIA_DEMO && !list('pedidos').length && !list('sabores').length) carregarExemplo();
  render();
  if (cfg.session) sincronizar();
  if ('serviceWorker' in navigator && !window.BIA_DEMO && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing; if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Nova versão do app disponível', ['Atualizar', () => location.reload()]);
        });
      });
    }).catch(() => {});
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
