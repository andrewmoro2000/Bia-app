/* Bia App — gestão de pedidos de bolo de pote da Bia Gourmet.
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
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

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
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

/* quantidades de receita: aceita "1", "0,5", "1/2", "1 1/2", "½" */
const FRAC_U = { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' };
function parseQtd(s) {
  if (typeof s === 'number') return s;
  s = String(s || '').replace(/[¼½¾⅓⅔]/g, m => ' ' + FRAC_U[m]).replace(',', '.').trim().replace(/\s+/g, ' ');
  if (!s) return 0;
  let m = s.match(/^(\d+(?:\.\d+)?) (\d+)\/(\d+)$/); if (m) return +m[1] + m[2] / m[3];
  m = s.match(/^(\d+)\/(\d+)$/); if (m) return m[1] / m[2];
  const n = parseFloat(s); return isNaN(n) ? 0 : n;
}
const UNID_RECEITA = ['xícara', 'colher de sopa', 'colher de chá', 'colher de sobremesa', 'copo americano', 'ml', 'L', 'g', 'kg', 'unidade', 'lata', 'caixa', 'pacote', 'gema', 'clara', 'pitada', 'a gosto'];
const FRACIONAVEL = new Set(['xícara', 'colher de sopa', 'colher de chá', 'colher de sobremesa', 'copo americano', 'unidade', 'lata', 'caixa', 'pacote', 'L', 'kg']);
function fmtQtd(n, unid) {
  if (!n) return '';
  if (FRACIONAVEL.has(unid)) {
    const i = Math.floor(n + 1e-6), f = n - i;
    if (f < 0.04) return String(i);
    for (const [v, t] of [[0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾']]) if (Math.abs(f - v) < 0.04) return (i ? i + ' ' : '') + t;
    if (f > 0.96) return String(i + 1);
  }
  if (n >= 20) return Math.round(n).toLocaleString('pt-BR');
  return (Math.round(n * 100) / 100).toLocaleString('pt-BR');
}
function qtdTexto(q, u) {
  if (u === 'a gosto') return 'a gosto';
  if (u === 'pitada') return q > 1 ? fmtQtd(q, 'unidade') + ' pitadas' : 'pitada';
  const t = fmtQtd(q, u); if (!t) return u;
  const plural = q > 1 && !['ml', 'L', 'g', 'kg'].includes(u);
  const pu = plural ? u.replace(/^colher /, 'colheres ').replace(/^xícara$/, 'xícaras').replace(/^copo /, 'copos ').replace(/^(unidade|lata|caixa|gema|clara)$/, '$1s').replace(/^pacote$/, 'pacotes') : u;
  return t + ' ' + pu;
}
const UNID_COMPRA = ['un', 'kg', 'g', 'L', 'ml', 'lata', 'caixa', 'pacote', 'pote', 'embalagem', 'dúzia', 'bandeja', 'fardo', 'rolo'];

const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hoje = () => ymd(new Date());
const parseYmd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDias = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDias = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / 86400000);
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const DIAS_C = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const mesDe = s => String(s || '').slice(0, 7);
const mesAtual = () => hoje().slice(0, 7);
const mesNome = m => { const [y, mm] = m.split('-').map(Number); return MESES[mm - 1] + ' ' + y; };
const mesShift = (m, n) => { const [y, mm] = m.split('-').map(Number); const d = new Date(y, mm - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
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
const byPreco = (a, b) => (a.preco || 0) - (b.preco || 0) || byNome(a, b);
const soDigitos = s => String(s || '').replace(/\D/g, '');

/* ================= logo e ícones ================= */
const LOGO = window.BIA_LOGO || 'icons/logo-240.png';
const logoImg = cls => `<img class="${cls}" src="${LOGO}" alt="Bia Gourmet" width="240" height="240">`;
const sv = (d, w = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  home: sv('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
  pedidos: sv('<path d="M7 3h10l1 4H6z"/><path d="M6 7h12l-1.2 12.2A2 2 0 0 1 14.8 21H9.2a2 2 0 0 1-2-1.8z"/><path d="M6.6 12h10.8"/>'),
  cobrar: sv('<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>'),
  financas: sv('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  mais: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
  plus: sv('<path d="M12 5v14M5 12h14"/>', 2.4),
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  left: sv('<path d="m15 6-6 6 6 6"/>', 2.2),
  right: sv('<path d="m9 6 6 6-6 6"/>', 2.2),
  search: sv('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 2),
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.8-1.4.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 12 12 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.3z"/></svg>',
  cal: sv('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  check: sv('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.2),
  x: sv('<path d="M6 6l12 12M18 6 6 18"/>', 2),
  pix: sv('<path d="m12 2.5 4.2 4.2-4.2 4.2-4.2-4.2z"/><path d="m12 13.1 4.2 4.2-4.2 4.2-4.2-4.2z"/><path d="M2.5 12l4.2-4.2 4.2 4.2-4.2 4.2zM13.1 12l4.2-4.2 4.2 4.2-4.2 4.2z"/>', 1.6),
  chef: sv('<path d="M7 14.5V20h10v-5.5"/><path d="M7 14.5a4 4 0 0 1-1.2-7.8A4.5 4.5 0 0 1 12 4a4.5 4.5 0 0 1 6.2 2.7A4 4 0 0 1 17 14.5z"/><path d="M7 17h10"/>'),
  book: sv('<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v16H5.5A1.5 1.5 0 0 0 4 20.5z"/><path d="M4 20.5A1.5 1.5 0 0 0 5.5 22H20"/><path d="M9 8h7M9 12h5"/>'),
  target: sv('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>'),
  camera: sv('<path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>'),
  hist: sv('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>'),
  store: sv('<path d="M4 9.5V20h16V9.5"/><path d="M3 9.5 5 4h14l2 5.5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/><path d="M10 20v-5h4v5"/>'),
  copy: sv('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5z"/></svg>',
  timer: sv('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>'),
  cart: sv('<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h2.7l2.4 11.3a1.5 1.5 0 0 0 1.5 1.2h8.5a1.5 1.5 0 0 0 1.4-1.1l1.8-7.4H6"/>')
};

/* ================= dados ================= */
const TIPOS = ['clientes', 'sabores', 'pedidos', 'compras', 'receitas', 'fichas', 'estoque', 'fabricacoes', 'ajustes'];
const K_DB = 'bia.db.v1', K_DIRTY = 'bia.dirty.v1', K_CFG = 'bia.cfg.v1', K_UI = 'bia.ui.v1', K_CONF = 'bia.conf.v1', K_ONLINE = 'bia.online.v1';
const AJUSTES_ID = '00000000-0000-4000-8000-000000000001';
let db = LS.get(K_DB, null) || {};
TIPOS.forEach(t => { if (!db[t]) db[t] = {}; });
let dirty = LS.get(K_DIRTY, {});
let cfg = LS.get(K_CFG, {});
let online = LS.get(K_ONLINE, []);
const persist = () => { LS.set(K_DB, db); LS.set(K_DIRTY, dirty); };
const saveCfg = () => LS.set(K_CFG, cfg);

const list = t => Object.values(db[t]).filter(r => !r.deleted);
const get = (t, id) => { const r = id && db[t][id]; return r && !r.deleted ? r : null; };
function put(t, rec) {
  if (!rec.id) rec.id = uid();
  if (!rec.criado_em) rec.criado_em = nowIso();
  rec.updated_at = nowIso();
  db[t][rec.id] = rec; dirty[t + ':' + rec.id] = 1;
  if (t === 'sabores' || t === 'ajustes') { cfg.cardapioPendente = true; saveCfg(); }
  persist(); agendarSync();
  return rec;
}
function apagar(t, id) {
  const r = db[t][id]; if (!r) return;
  r.deleted = true; r.updated_at = nowIso(); dirty[t + ':' + id] = 1;
  if (t === 'sabores') { cfg.cardapioPendente = true; saveCfg(); }
  persist(); agendarSync();
}
const AJ_PADRAO = { id: AJUSTES_ID, empresa: 'Bia Gourmet', pix: '', pixTipo: 'celular', pixNome: '', pixCidade: '', whatsapp: '', diasAviso: 2, metas: {}, lojaAberta: true, antecedencia: 1 };
const ajustes = () => Object.assign({}, AJ_PADRAO, get('ajustes', AJUSTES_ID) || {});
const saboresOrdenados = () => list('sabores').sort(byPreco);

/* ---------- pedidos ---------- */
const STATUS = {
  novo: { nome: 'Encomendado', cls: 'cocoa' },
  producao: { nome: 'Em produção', cls: 'warn' },
  pronto: { nome: 'Pronto', cls: 'acc' },
  entregue: { nome: 'Entregue', cls: 'ok' },
  cancelado: { nome: 'Cancelado', cls: '' }
};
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
const pago = p => pagosMap()[p.id] || 0;
/* 🎁 presente: a venda continua registrada, mas sem cobrar.
   - Pedido inteiro (p.presente): o que faltava pagar vira zero (se já pagou uma parte, o total fica sendo o que pagou).
   - Só uma parte: cada item guarda quantos bolos são presente (i.presente) e p.presenteTaxa diz se a entrega também é. */
const totalCheio = p => Math.max(0, subtotal(p) + (p.taxa || 0) - (p.desconto || 0));
const bolosPresente = p => (p.itens || []).reduce((s, i) => s + Math.min(i.qtd || 0, i.presente || 0), 0);
const valorPresenteParcial = p => (p.itens || []).reduce((s, i) => s + Math.min(i.qtd || 0, i.presente || 0) * (i.preco || 0), 0) + (p.presenteTaxa ? (p.taxa || 0) : 0);
const temPresente = p => !!p.presente || valorPresenteParcial(p) > 0 || bolosPresente(p) > 0;
const totalPedido = p => p.presente ? Math.min(totalCheio(p), pago(p)) : Math.max(0, totalCheio(p) - valorPresenteParcial(p));
function textoPresente(p) {
  if (p.presente) return 'pedido inteiro';
  const its = (p.itens || []).filter(i => i.presente > 0).map(i => Math.min(i.qtd, i.presente) + '× ' + nomeSabor(i));
  if (p.presenteTaxa && p.taxa) its.push('entrega');
  return its.join(', ');
}
const saldo = p => p.status === 'cancelado' ? 0 : Math.max(0, totalPedido(p) - pago(p));
const potes = p => (p.itens || []).reduce((s, i) => s + (i.qtd || 0), 0);
const custoPedido = p => (p.itens || []).reduce((s, i) => {
  const c = i.custo != null ? i.custo : (get('sabores', i.saborId)?.custo || 0);
  return s + (i.qtd || 0) * c;
}, 0);
const vencimento = p => p.vencimento || p.entrega || p.data;
const nomeCliente = p => get('clientes', p.clienteId)?.nome || p.clienteNome || 'Cliente sem nome';
const nomeSabor = i => i.nome || get('sabores', i.saborId)?.nome || 'sabor';
function resumoItens(p) {
  return (p.itens || []).filter(i => i.qtd > 0).map(i => i.qtd + '× ' + nomeSabor(i)).join(', ') || 'Sem itens';
}
function pagPill(p) {
  if (p.status === 'cancelado') return '<span class="pill">Cancelado</span>';
  if (p.presente) return '<span class="pill ok">🎁 Presente</span>';
  if (temPresente(p) && !totalPedido(p)) return '<span class="pill ok">🎁 Presente</span>';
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
/* precisa de atenção hoje: vencidas/hoje não avisadas hoje, ou que vencem em breve e ainda não foram avisadas */
function precisaAviso(x) {
  const n = ajustes().diasAviso ?? 2;
  if (x.d <= 0) return x.p.ultimoAviso !== hoje();
  return x.d <= n && !x.p.ultimoAviso;
}

/* ---------- metas ---------- */
function metaDo(m) {
  const metas = ajustes().metas || {};
  if (metas[m]) return metas[m];
  const ant = Object.keys(metas).filter(k => k < m).sort().pop();
  return ant ? metas[ant] : null;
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
  peds.forEach(p => (p.itens || []).forEach(i => { const n = nomeSabor(i); sabores[n] = (sabores[n] || 0) + (i.qtd || 0); }));
  const catGastos = {};
  comp.forEach(c => { const k = c.categoria || 'Outros'; catGastos[k] = (catGastos[k] || 0) + (c.valor || 0); });
  return { m, rec, comp, peds, recebido, gastos, lucro: recebido - gastos, vendas, custo, nPotes, sabores, catGastos, ticket: peds.length ? Math.round(vendas / peds.length) : 0 };
}

/* ---------- compras e histórico de preços ---------- */
function normCompra(c) {
  if (c.itens) return c;
  const q = String(c.quantidade || '');
  const un = q.replace(/[\d.,\s]/g, '').trim();
  return Object.assign({}, c, { local: c.local || c.fornecedor || '', itens: [{ produto: c.item || 'Compra', qtd: parseQtd(q) || 1, unidade: un || 'un', valor: c.valor || 0 }] });
}
const precoUnit = i => i.qtd ? Math.round(i.valor / i.qtd) : i.valor;
function historicoProdutos() {
  const map = {};
  list('compras').forEach(c0 => {
    const c = normCompra(c0);
    (c.itens || []).forEach(i => {
      const k = norm(i.produto); if (!k) return;
      (map[k] = map[k] || { chave: k, nome: i.produto, compras: [] }).compras.push({ data: c.data, local: c.local || '', qtd: i.qtd, unidade: i.unidade, valor: i.valor, unit: precoUnit(i), compraId: c.id, demo: c.demo });
    });
  });
  Object.values(map).forEach(p => p.compras.sort((a, b) => (a.data < b.data ? 1 : -1)));
  return map;
}
function historicoDe(produto, excetoCompra) {
  const p = historicoProdutos()[norm(produto)];
  return p ? p.compras.filter(x => x.compraId !== excetoCompra) : [];
}

/* ---------- receitas culinárias (fichas) ---------- */
const fichaDoSabor = sid => list('fichas').find(f => f.saborId === sid);

/* ================= estado da tela ================= */
const ui = Object.assign({ tab: 'inicio', sub: null, mes: mesAtual(), finSeg: 'resumo', pedFiltro: 'abertos', busca: '', buscaProd: '' }, LS.get(K_UI, {}));
ui.mes = mesAtual(); ui.sub = null; ui.busca = ''; ui.buscaProd = '';
const saveUi = () => LS.set(K_UI, { tab: ui.tab, finSeg: ui.finSeg, pedFiltro: ui.pedFiltro });
let conf = Object.assign({ ativo: false, dias: [], atrasados: true, sabores: [], excl: {}, vezes: {}, guia: null }, LS.get(K_CONF, {}));
const saveConf = () => LS.set(K_CONF, conf);
const abertos = new Set();

/* ================= casca ================= */
const TABS = [['inicio', 'Início', I.home], ['pedidos', 'Pedidos', I.pedidos], ['cobrar', 'Cobranças', I.cobrar], ['financas', 'Finanças', I.financas], ['mais', 'Mais', I.mais]];
function montarCasca() {
  $('#app').innerHTML = `
    <header class="top" id="top"><div class="top-in" id="topIn"></div></header>
    <main class="wrap" id="main"></main>
    <button class="fab" id="fab" data-act="novo-pedido" aria-label="Novo pedido">${I.plus}<span>Pedido</span></button>
    <nav class="tabs" id="tabs" aria-label="Seções"><div class="tabs-in">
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
  const c = cobrancas(), urg = c.filter(precisaAviso).length;
  const modo = conf.guia ? 'guia' : conf.ativo ? 'conf' : null;
  $('#tabs').hidden = !!modo;
  $$('.tabs button').forEach(b => {
    b.setAttribute('aria-current', b.dataset.id === ui.tab ? 'page' : 'false');
    const old = b.querySelector('.badge'); if (old) old.remove();
    if (b.dataset.id === 'cobrar' && urg) b.insertAdjacentHTML('beforeend', `<span class="badge">${urg}</span>`);
  });
  atualizarBadge(urg);
  const views = { inicio: vInicio, pedidos: vPedidos, cobrar: vCobrar, financas: vFinancas, mais: vMais };
  const r = modo === 'guia' ? vGuia() : modo === 'conf' ? vConfeiteira() : views[ui.tab]();
  document.body.classList.toggle('modo-guia', modo === 'guia');
  document.body.classList.toggle('modo-livre', !!modo);
  $('#topIn').innerHTML = (r.back ? `<button class="back" data-act="${r.back[0]}">${I.left}<span>${r.back[1]}</span></button>` : '') +
    (r.logo ? logoImg('top-logo') : '') + `<h1>${esc(r.title)}</h1>` + (modo ? '' : syncBadge() + botaoAssistente());
  $('#main').innerHTML = r.html;
  const fab = $('#fab');
  fab.hidden = !r.fab;
  if (r.fab) { fab.dataset.act = r.fab[0]; fab.querySelector('span').textContent = r.fab[1]; fab.setAttribute('aria-label', r.fab[2] || r.fab[1]); }
  if (r.mount) r.mount();
}
function atualizarBadge(n) {
  try { if ('setAppBadge' in navigator) { n ? navigator.setAppBadge(n).catch(() => {}) : navigator.clearAppBadge().catch(() => {}); } } catch (e) {}
}
const thumb = (s, cls = 'thumb') => s && s.foto ? `<img class="${cls}" src="${s.foto}" alt="">` : `<span class="${cls} ph">${esc(iniciais(s ? s.nome : '?'))}</span>`;

/* ================= Início ================= */
function vInicio() {
  const h = hoje(), d = new Date();
  const hora = d.getHours(), saud = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const a = ajustes(), N = a.diasAviso ?? 2;
  const cob = cobrancas(), venc = cob.filter(x => x.d <= 0), breve = cob.filter(x => x.d > 0 && x.d <= N);
  const entregas = list('pedidos').filter(p => !['entregue', 'cancelado'].includes(p.status) && p.entrega && diffDias(p.entrega, h) <= 7)
    .sort((a, b) => (a.entrega > b.entrega ? 1 : -1));
  const r = resumoMes(mesAtual());
  const vazio = !list('pedidos').length && !list('sabores').length;
  const frases = [];
  if (venc.length) frases.push(`<b>${venc.length} ${venc.length === 1 ? 'pagamento venceu' : 'pagamentos venceram'}</b>`);
  if (breve.length) frases.push(`<b>${breve.length} ${breve.length === 1 ? 'vence' : 'vencem'} nos próximos ${N} dias</b>`);
  let html = `<div class="hello"><span class="eyebrow">${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}</span>
    <p>${saud}! ${frases.length ? frases.join(' e ') + '.' : 'Nenhuma cobrança pendente por enquanto.'}</p></div>`;
  if (!cfg.session) html += `<div class="note acc"><div><b>Os dados estão só neste aparelho.</b> Configure a sincronização para ver os mesmos pedidos nos dois iPhones.<br><button class="btn small soft" data-act="ir-sub" data-id="sync">Configurar sincronização</button></div></div>`;
  if (vazio) {
    html += `<div class="empty">${logoImg('empty-logo')}<b>Vamos começar</b><p>Cadastre os sabores com preço e custo, depois registre o primeiro pedido.</p>
      <div class="card-actions"><button class="btn primary" data-act="novo-sabor">Cadastrar sabor</button><button class="btn" data-act="demo-load">Ver com dados de exemplo</button></div></div>`;
    return { title: a.empresa || 'Bia Gourmet', logo: true, html, fab: ['novo-pedido', 'Pedido', 'Novo pedido'] };
  }
  if (online.length) {
    html += `<section class="sec"><div class="sec-h"><h2>Pedidos pelo link</h2><span class="pill acc">${online.length} ${online.length === 1 ? 'novo' : 'novos'}</span></div>
      <div class="stack">${online.map(cardOnline).join('')}</div></section>`;
  }
  const prox = list('pedidos').filter(p => ['novo', 'producao'].includes(p.status) && p.entrega && diffDias(p.entrega, h) <= 2);
  const potesProx = prox.reduce((s, p) => s + potes(p), 0);
  html += `<button class="conf-cta" data-act="conf-on">${I.chef}<span><b>Ativar modo confeiteira</b><small>${potesProx ? `${potesProx} potes para produzir até ${DIAS[parseYmd(addDias(h, 2)).getDay()]}` : 'Veja o que produzir e siga as receitas passo a passo'}</small></span>${I.chev}</button>`;
  html += `<button class="conf-cta soft" data-act="assistente">${I.mic}<span><b>Falar com o assistente</b><small>“Comprei 2 latas de leite condensado” · “Tirar abacaxi do cardápio”</small></span>${I.chev}</button>`;
  html += cardFabricacaoInicio();
  html += cardMeta(mesAtual(), r);
  html += `<section class="sec"><div class="sec-h"><h2>Cobrar e avisar</h2><button class="link" data-act="tab" data-id="cobrar">Ver todas</button></div>`;
  const mostrar = venc.concat(breve).slice(0, 4);
  html += mostrar.length ? `<div class="stack">${mostrar.map(cardCobranca).join('')}</div>`
    : `<div class="empty"><p>Nada para cobrar nos próximos ${N} dias.</p></div>`;
  html += `</section>`;
  html += `<section class="sec"><div class="sec-h"><h2>Entregas da semana</h2><button class="link" data-act="tab" data-id="pedidos">Pedidos</button></div>`;
  html += entregas.length ? `<div class="list">${entregas.slice(0, 6).map(rowPedido).join('')}</div>` : `<div class="empty"><p>Nenhuma entrega marcada para os próximos 7 dias.</p></div>`;
  html += `</section>`;
  html += `<section class="sec"><div class="sec-h"><h2>${cap(MESES[d.getMonth()])} até agora</h2><button class="link" data-act="tab" data-id="financas">Finanças</button></div>
    <div class="kpis">
      <div class="kpi"><span class="l">Recebido</span><span class="n">${brlCurto(r.recebido)}</span></div>
      <div class="kpi"><span class="l">Gastos</span><span class="n">${brlCurto(r.gastos)}</span></div>
      <div class="kpi"><span class="l">Lucro</span><span class="n ${r.lucro < 0 ? 'down' : ''}">${brlCurto(r.lucro)}</span></div>
      <div class="kpi"><span class="l">Potes vendidos</span><span class="n">${r.nPotes}</span></div>
      ${(() => { const ab = cobrancas(), tot = ab.reduce((t, x) => t + x.s, 0); // tudo que ainda falta receber (de qualquer mês)
        return `<button class="kpi kpi-largo" data-act="tab" data-id="cobrar"><span class="l">Falta receber</span><span class="n">${brlCurto(tot)}</span>
          <span class="l">${ab.length ? ab.length + (ab.length === 1 ? ' pedido em aberto' : ' pedidos em aberto') + ' · ver cobranças ›' : 'Tudo recebido 🎉'}</span></button>`; })()}
    </div></section>`;
  return { title: a.empresa || 'Bia Gourmet', logo: true, html, fab: ['novo-pedido', 'Pedido', 'Novo pedido'] };
}

function cardMeta(m, r) {
  const meta = metaDo(m);
  const nomeM = MESES[Number(m.slice(5)) - 1];
  if (!meta || (!meta.valor && !meta.potes)) {
    return `<button class="conf-cta soft" data-act="meta" data-id="${m}">${I.target}<span><b>Definir meta de ${nomeM}</b><small>Acompanhe quanto falta para bater a meta de vendas</small></span>${I.chev}</button>`;
  }
  const atual = m === mesAtual();
  const fim = parseYmd(mesShift(m, 1) + '-01'); fim.setDate(0);
  const restam = atual ? Math.max(1, diffDias(ymd(fim), hoje()) + 1) : 0;
  const linha = (rotulo, feito, alvo, fmt) => {
    if (!alvo) return '';
    const p = pct(feito, alvo), falta = Math.max(0, alvo - feito);
    const det = p >= 100 ? `Meta batida! ${p}% do objetivo` : atual ? `${p}% · faltam ${fmt(falta)} em ${restam} ${restam === 1 ? 'dia' : 'dias'} (${fmt(Math.ceil(falta / restam))} por dia)` : `${p}% · ficaram faltando ${fmt(falta)}`;
    return `<div class="meta-l"><div class="kv"><span>${rotulo}</span><b>${fmt(feito)} de ${fmt(alvo)}</b></div>
      <div class="progress big ${p >= 100 ? 'done' : ''}"><i style="width:${Math.min(100, p)}%"></i></div><span class="meta-d">${det}</span></div>`;
  };
  return `<section class="meta-card"><div class="sec-h"><h2>${I.target}Meta de ${nomeM}</h2><button class="link" data-act="meta" data-id="${m}">Editar</button></div>
    ${linha('Vendas', r.vendas, meta.valor, brl)}${linha('Potes', r.nPotes, meta.potes, n => Math.round(n) + ' potes')}</section>`;
}

const totalOnline = o => { const en = (o.itens || [])[0] && o.itens[0]._entrega; return (o.itens || []).reduce((s, i) => s + (i.qtd || 0) * (i.preco || 0), 0) + (en && Number.isFinite(en.taxa) ? en.taxa : 0); };
function cardOnline(o) {
  const en = (o.itens || [])[0] && o.itens[0]._entrega, pg = en && en.pagamento;
  const tot = totalOnline(o);
  return `<div class="card online"><div class="card-top"><span class="main"><span class="t">${esc(o.cliente_nome)}</span><br>
    <span class="s">${esc((o.itens || []).map(i => i.qtd + '× ' + i.nome).join(', '))}</span><br>
    <span class="s">Para ${o.entrega ? dataCurta(o.entrega) + ' · ' + quando(o.entrega) : 'data a combinar'}${o.cliente_whatsapp ? ' · ' + esc(o.cliente_whatsapp) : ''}</span>
    ${o.obs ? `<br><span class="s">“${esc(o.obs)}”</span>` : ''}
    ${pg ? `<br><span class="pill ${pg.quando === 'agora' ? 'warn' : ''}">${pg.quando === 'agora' ? 'Pix antecipado · confira no banco' : 'Paga na entrega · ' + esc(pg.forma)}</span>` : ''}</span><span class="v">${brl(tot)}</span></div>
    <div class="card-actions"><button class="btn primary small" data-act="online-ok" data-id="${o.id}">${I.check}Aceitar pedido</button>
    <button class="btn small" data-act="online-no" data-id="${o.id}">Recusar</button></div></div>`;
}

function rowPedido(p) {
  const n = p.entrega ? diffDias(p.entrega, hoje()) : 0;
  const atrasada = !['entregue', 'cancelado'].includes(p.status) && n < 0;
  const doLink = p.origem === 'online';
  return `<button class="row ped ${doLink ? 'ped-link' : 'ped-nosso'}" data-act="edit-pedido" data-id="${p.id}">
    <span class="avatar">${esc(iniciais(nomeCliente(p)))}</span>
    <span class="main"><span class="t">${esc(nomeCliente(p))}${p.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
      <span class="s">${esc(resumoItens(p))}</span>
      <span class="s" ${atrasada ? 'style="color:var(--bad)"' : ''}>Entrega ${dataCurta(p.entrega)}${p.horario ? ' · ' + esc(p.horario) : ''} · ${quando(p.entrega)}</span>
      <span class="origem">${doLink ? '📲 Pedido feito pelo link' : '✍️ Cadastrado por vocês'}</span></span>
    <span class="end"><span class="v">${brl(totalPedido(p))}</span>${statusPill(p)}${pagPill(p)}</span>
  </button>`;
}

function cardCobranca(x) {
  const { p, s, d, v } = x;
  const cls = d < 0 ? 'late' : d === 0 ? 'today' : 'soon';
  const lbl = d < 0 ? `Venceu ${quando(v)} (${dataCurta(v)})` : d === 0 ? 'Vence hoje' : `Vence ${quando(v)} · ${dataCurta(v)}`;
  const aviso = p.ultimoAviso ? `<span class="pill ${p.ultimoAviso === hoje() ? 'ok' : ''}">Avisado ${p.ultimoAviso === hoje() ? 'hoje' : 'em ' + dataCurta(p.ultimoAviso)}</span>` : '';
  return `<div class="card ${cls}">
    <button class="card-top" data-act="edit-pedido" data-id="${p.id}" style="border:0;background:none;padding:0;text-align:left;width:100%">
      <span class="main"><span class="t">${esc(nomeCliente(p))}${p.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span><br>
      <span class="s">${lbl}</span><br><span class="s">${esc(resumoItens(p))}</span></span>
      <span class="end"><span class="v">${brl(s)}</span>${aviso}</span>
    </button>
    <div class="card-actions">
      <button class="btn wa small" data-act="wa" data-id="${p.id}">${I.wa}${d > 0 ? 'Avisar' : 'Cobrar'}</button>
      <button class="btn small" data-act="pix" data-id="${p.id}">${I.pix}Pix</button>
      <button class="btn small" data-act="lembrete" data-id="${p.id}" aria-label="Lembrete no Calendário">${I.cal}</button>
      <button class="btn soft small" data-act="receber" data-id="${p.id}">${I.check}Recebi</button>
      <button class="btn small" data-act="presente" data-id="${p.id}">🎁 Presente</button>
    </div></div>`;
}

/* ================= Pedidos ================= */
/* ----- pedidos por sabor ----- */
const chaveSabor = i => i.saborId || 'n:' + norm(nomeSabor(i));
const NOMES_FILTRO = { abertos: 'em aberto', receber: 'a receber', entregues: 'entregues', todos: '' };
function pedidosDoFiltro(f) {
  let ps = list('pedidos');
  if (f === 'abertos') ps = ps.filter(p => !['entregue', 'cancelado'].includes(p.status));
  if (f === 'receber') ps = ps.filter(p => saldo(p) > 0);
  if (f === 'entregues') ps = ps.filter(p => p.status === 'entregue');
  return ps;
}
/* quantas unidades de cada sabor há nos pedidos (ex.: Abacaxi: 12 em 5 pedidos) */
function totaisPorSabor(ps) {
  const t = {};
  ps.forEach(p => (p.itens || []).filter(i => i.qtd > 0).forEach(i => {
    const k = chaveSabor(i), x = t[k] || (t[k] = { chave: k, nome: get('sabores', i.saborId)?.nome || nomeSabor(i), qtd: 0, pedidos: new Set() });
    x.qtd += i.qtd; x.pedidos.add(p.id);
  }));
  return Object.values(t).map(x => Object.assign(x, { pedidos: x.pedidos.size })).sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, 'pt-BR'));
}
const qtdDoSabor = (p, k) => (p.itens || []).filter(i => chaveSabor(i) === k).reduce((s, i) => s + (i.qtd || 0), 0);
function escolherSabor() {
  const f = ui.pedFiltro, tot = totaisPorSabor(pedidosDoFiltro(f));
  abrirFolha('Ver pedidos de qual sabor?', tot.length ? `<div class="list">
      <button class="row" data-act="ped-sabor-ok" data-id=""><span class="main"><span class="t">Todos os sabores</span></span>${ui.pedSabor ? '' : '<span class="pill ok">Agora</span>'}</button>
      ${tot.map(x => `<button class="row" data-act="ped-sabor-ok" data-id="${esc(x.chave)}"><span class="main"><span class="t">${esc(x.nome)}</span><span class="s">${x.pedidos} ${x.pedidos === 1 ? 'pedido' : 'pedidos'}</span></span><span class="end"><b class="num">${fmtQtd(x.qtd, 'unidade')}</b></span></button>`).join('')}</div>
      <p class="hint">Quantidades dos pedidos ${NOMES_FILTRO[f] || 'de todos os tipos'}. Os mais pedidos aparecem primeiro.</p>`
    : `<div class="empty"><b>Nenhum pedido ${esc(NOMES_FILTRO[f] || '')}</b></div>`);
}

function vPedidos() {
  const f = ui.pedFiltro, q = norm(ui.busca), k = ui.pedSabor;
  let ps = pedidosDoFiltro(f);
  if (q) ps = ps.filter(p => norm(nomeCliente(p) + ' ' + resumoItens(p)).includes(q));
  const sab = k ? totaisPorSabor(ps).find(x => x.chave === k) || { chave: k, nome: get('sabores', k)?.nome || 'Sabor', qtd: 0, pedidos: 0 } : null;
  if (k) ps = ps.filter(p => qtdDoSabor(p, k) > 0);
  ps.sort((a, b) => f === 'abertos' ? ((a.entrega || '') > (b.entrega || '') ? 1 : -1) : ((a.entrega || '') < (b.entrega || '') ? 1 : -1));
  const chips = [['abertos', 'Em aberto'], ['receber', 'A receber'], ['entregues', 'Entregues'], ['todos', 'Todos']];
  let html = online.length ? `<section class="sec"><div class="sec-h"><h2>🔔 Esperando você aceitar</h2><span class="pill acc">${online.length}</span></div>
      <div class="stack">${online.map(cardOnline).join('')}</div></section>` : '';
  html += `<div class="chips"><button data-act="ped-sabor" aria-pressed="${!!k}">🍰 ${k ? esc(sab.nome) + ' ✕' : 'Sabor'}</button>${chips.map(([c, n]) => `<button data-act="ped-filtro" data-id="${c}" aria-pressed="${f === c}">${n}</button>`).join('')}</div>
    <label class="search">${I.search}<input id="busca" type="search" placeholder="Buscar cliente ou sabor" value="${esc(ui.busca)}" autocomplete="off"></label>`;
  if (sab) {
    const texto = `${sab.nome}: ${fmtQtd(sab.qtd, 'unidade')} ${NOMES_FILTRO[f] ? '(pedidos ' + NOMES_FILTRO[f] + ')' : ''}\n\n` + ps.map(p => `• ${nomeCliente(p)}: ${fmtQtd(qtdDoSabor(p, k), 'unidade')}${p.entrega ? ' · entrega ' + dataCurta(p.entrega) : ''}`).join('\n');
    html += `<div class="kpis"><div class="kpi hero"><span class="l">${esc(sab.nome)} · ${esc(NOMES_FILTRO[f] || 'todos os pedidos')}</span><span class="n">${fmtQtd(sab.qtd, 'unidade')} <small>${sab.qtd === 1 ? 'unidade' : 'unidades'}</small></span>
      <span class="d">${sab.pedidos} ${sab.pedidos === 1 ? 'pedido' : 'pedidos'}${ps[0] && ps[0].entrega && f === 'abertos' ? ' · próxima entrega ' + dataCurta(ps[0].entrega) : ''}</span></div></div>
      ${ps.length ? `<a class="btn wa block" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">${I.wa}Mandar este resumo no WhatsApp</a>` : ''}`;
  }
  html += ps.length ? `<div class="list">${ps.map(p => k ? rowPedido(p).replace('<span class="end">', `<span class="end"><b class="num">${fmtQtd(qtdDoSabor(p, k), 'unidade')} un</b>`) : rowPedido(p)).join('')}</div>`
    : `<div class="empty"><b>Nenhum pedido aqui</b><p>${q ? 'Nada encontrado para essa busca.' : 'Toque em “Pedido” para registrar uma encomenda.'}</p></div>`;
  return { title: 'Pedidos', html, fab: ['novo-pedido', 'Pedido', 'Novo pedido'], mount() { ligarBusca('#busca', v => { ui.busca = v; }); } };
}
function ligarBusca(sel, set) {
  const b = $(sel); if (!b) return;
  b.addEventListener('input', () => { set(b.value); const pos = b.selectionStart; render(); const nb = $(sel); nb.focus(); try { nb.setSelectionRange(pos, pos); } catch (e) {} });
}

/* ================= Cobranças ================= */
function vCobrar() {
  const c = cobrancas(), N = ajustes().diasAviso ?? 2;
  const grupos = [
    ['Atrasadas', c.filter(x => x.d < 0), 'Já passou da data de pagamento'],
    ['Vencem hoje', c.filter(x => x.d === 0), ''],
    [`Avisar antes · próximos ${N} dias`, c.filter(x => x.d > 0 && x.d <= N), 'Mande um lembrete gentil antes de vencer'],
    ['Mais adiante', c.filter(x => x.d > N), '']
  ];
  const total = c.reduce((s, x) => s + x.s, 0);
  let html = `<div class="kpis"><div class="kpi hero"><span class="l">Total a receber</span><span class="n">${brl(total)}</span>
    <span class="d">${c.length} ${c.length === 1 ? 'pedido' : 'pedidos'} em aberto · ${brl(c.filter(x => x.d < 0).reduce((s, x) => s + x.s, 0))} atrasado</span></div></div>`;
  if (!c.length) html += `<div class="empty">${logoImg('empty-logo')}<b>Tudo recebido</b><p>Quando um pedido tiver valor em aberto, ele aparece aqui na data de cobrança.</p></div>`;
  grupos.forEach(([nome, xs, sub]) => {
    if (!xs.length) return;
    html += `<section class="sec"><div class="sec-h"><h2>${nome}</h2><span class="eyebrow">${brl(xs.reduce((s, x) => s + x.s, 0))}</span></div>
      ${sub ? `<p class="sub">${sub}</p>` : ''}<div class="stack">${xs.map(cardCobranca).join('')}</div></section>`;
  });
  html += `<div class="note"><div>O número vermelho no ícone mostra quem precisa de aviso hoje. Ao tocar em <b>Avisar</b> ou <b>Cobrar</b>, o app registra o aviso e a cliente sai da contagem. A antecedência dos lembretes se ajusta em <b>Mais → Empresa, Pix e mensagens</b>.</div></div>`;
  return { title: 'Cobranças', html, fab: null };
}

/* ================= Finanças ================= */
function vFinancas() {
  const m = ui.mes, seg = ui.finSeg;
  let html = `<div class="monthnav"><button data-act="mes" data-id="-1" aria-label="Mês anterior">${I.left}</button><b>${mesNome(m)}</b>
    <button data-act="mes" data-id="1" aria-label="Próximo mês" ${m >= mesAtual() ? 'disabled style="opacity:.3"' : ''}>${I.right}</button></div>
    <div class="seg">${[['resumo', 'Resumo'], ['entradas', 'Entradas'], ['compras', 'Compras']].map(([k, n]) => `<button data-act="fin-seg" data-id="${k}" aria-pressed="${seg === k}">${n}</button>`).join('')}</div>`;
  const r = resumoMes(m);
  if (seg === 'resumo') {
    const ant = resumoMes(mesShift(m, -1));
    const difLucro = r.lucro - ant.lucro;
    const margem = pct(r.lucro, r.recebido);
    const aReceber = cobrancas().reduce((s, x) => s + x.s, 0);
    const lucroPed = r.vendas - r.custo;
    html += `<div class="kpis">
      <div class="kpi hero"><span class="l">Lucro do mês</span><span class="n">${brl(r.lucro)}</span>
        <span class="d">Recebido ${brl(r.recebido)} − gastos ${brl(r.gastos)}</span>
        <span class="d">${r.recebido ? `Margem: ${margem}% de tudo que entrou virou lucro` : 'Nenhuma entrada no mês'}</span>
        <span class="d">${ant.recebido || ant.gastos ? `<span class="${difLucro >= 0 ? 'up' : 'down'}">${difLucro >= 0 ? '▲' : '▼'} ${brl(Math.abs(difLucro))}</span> ${difLucro >= 0 ? 'a mais' : 'a menos'} que em ${MESES[parseYmd(ant.m + '-01').getMonth()]} (${brl(ant.lucro)})` : 'Sem dados do mês anterior para comparar'}</span></div>
    </div>`;
    html += cardMeta(m, r);
    html += `<div class="kpis">
      <div class="kpi"><span class="l">Recebido</span><span class="n">${brlCurto(r.recebido)}</span><span class="d">${r.rec.length} entradas</span></div>
      <div class="kpi"><span class="l">Gastos com compras</span><span class="n">${brlCurto(r.gastos)}</span><span class="d">${r.comp.length} compras</span></div>
      <div class="kpi"><span class="l">Vendido em pedidos</span><span class="n">${brlCurto(r.vendas)}</span><span class="d">${r.peds.length} pedidos · ${r.nPotes} potes</span></div>
      <div class="kpi"><span class="l">Ticket médio</span><span class="n">${brlCurto(r.ticket)}</span><span class="d">por pedido</span></div>
      <div class="kpi"><span class="l">Lucro pelos sabores</span><span class="n">${brlCurto(lucroPed)}</span><span class="d">vendas − custo dos potes · margem ${pct(lucroPed, r.vendas)}%</span></div>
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
    html += `<div class="note"><div><b>Como o lucro é calculado.</b> “Lucro do mês” é o dinheiro que entrou menos o que foi gasto em compras no mês. “Margem” é a parte de cada R$ 100 recebidos que virou lucro. “Lucro pelos sabores” usa o custo por pote cadastrado em cada sabor.</div></div>`;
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
  const cs = r.comp.map(normCompra).sort((a, b) => (a.data < b.data ? 1 : -1));
  html += `<div class="kpis"><div class="kpi"><span class="l">Gasto no mês</span><span class="n">${brl(r.gastos)}</span></div><div class="kpi"><span class="l">Compras</span><span class="n">${cs.length}</span></div></div>
    <button class="conf-cta" data-act="colar-nota">${I.camera}<span><b>Registrar pela foto da nota</b><small>O Claude lê a nota e você cola aqui</small></span>${I.chev}</button>
    <button class="conf-cta soft" data-act="ir-sub" data-id="produtos">${I.hist}<span><b>Preços dos produtos</b><small>Último preço pago, onde comprou e histórico</small></span>${I.chev}</button>`;
  html += cs.length ? `<div class="list">${cs.map(x => `<button class="row" data-act="edit-compra" data-id="${x.id}"><span class="main"><span class="t">${esc(x.local || x.itens[0]?.produto || 'Compra')}${x.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
      <span class="s">${dataCurta(x.data)} · ${x.itens.length} ${x.itens.length === 1 ? 'produto' : 'produtos'}: ${esc(x.itens.map(i => i.produto).join(', '))}</span></span>
      <span class="end"><span class="v">− ${brl(x.valor)}</span></span></button>`).join('')}</div>`
    : `<div class="empty"><p>Nenhuma compra registrada em ${mesNome(m)}.</p></div>`;
  return { title: 'Finanças', html, fab: ['nova-compra', 'Compra', 'Nova compra'] };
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
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${abrev(v)}</text>`;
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
function niceStep(raw) { raw = Math.max(raw, 100); const p = Math.pow(10, Math.floor(Math.log10(raw))); const f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
function abrev(c) { const v = c / 100; return Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k' : Math.round(v).toString(); }

/* ================= Mais ================= */
function vMais() {
  const subs = { clientes: vClientes, sabores: vSabores, sync: vSync, empresa: vEmpresa, backup: vBackup, fichas: vFichas, produtos: vProdutos, loja: vLoja, estoque: vEstoque, fabricacoes: vFabricacoes, lista: vListaCompras, custos: vCustos, ia: vIA };
  if (subs[ui.sub]) return subs[ui.sub]();
  const item = (id, ic, t, s) => `<button class="row" data-act="ir-sub" data-id="${id}"><span class="ico">${ic}</span><span class="main"><span class="t">${t}</span><span class="s">${s}</span></span>${I.chev}</button>`;
  const temDemo = TIPOS.some(t => list(t).some(r => r.demo));
  const a = ajustes();
  let html = `<div class="brand">${logoImg('brand-logo')}<div><b>${esc(a.empresa || 'Bia Gourmet')}</b><span>Bolos de pote · ${list('pedidos').filter(p => p.status !== 'cancelado').length} pedidos registrados</span></div></div>
  <button class="conf-cta" data-act="conf-on">${I.chef}<span><b>Ativar modo confeiteira</b><small>Quantos potes fazer e receita passo a passo</small></span>${I.chev}</button>
  <div class="list">
    ${item('clientes', I.pedidos, 'Clientes', list('clientes').length + ' cadastradas')}
    ${item('sabores', I.camera, 'Sabores, fotos e preços', list('sabores').length + ' sabores')}
    ${item('fichas', I.book, 'Caderno de receitas', list('fichas').length + ' receitas')}
    ${item('produtos', I.cart, 'Preços dos produtos', 'Histórico das compras de ingredientes')}
  </div>
  <div class="list">
    ${item('estoque', I.box, 'Estoque', (() => { const n = list('estoque').filter(i => statusItem(i).length).length; return list('estoque').length + ' itens' + (n ? ' · ' + n + ' acabando ou vencendo' : ''); })())}
    ${item('fabricacoes', I.factory, 'Fabricações', (() => { const f = fabsPlanejadas()[0]; return f ? 'Próxima: ' + dataCurta(f.data) + ' · ' + resumoFab(f) : 'Marque o dia e as receitas'; })())}
    ${item('lista', I.list, 'Lista de compras', 'O que falta comprar para fabricar')}
    ${item('custos', I.financas, 'Gás, luz e gasolina', (() => { const r = rateioPote(); return r ? brl(r) + ' por pote de custos indiretos' : 'Custos indiretos divididos por pote'; })())}
  </div>
  <div class="list">
    ${item('ia', I.spark, 'Assistente e Gemini', geminiAtivo() ? 'Gemini ligado (grátis)' : 'Ligar o Gemini grátis')}
    ${item('loja', I.store, 'Pedidos pelo link', 'Link para as clientes pedirem sozinhas')}
    ${item('empresa', I.pix, 'Empresa, Pix e mensagens', 'Chave Pix, lembretes e textos de cobrança')}
    ${item('sync', I.hist, 'Sincronização', cfg.session ? 'Conectado como ' + esc(cfg.session.email) : 'Dados só neste aparelho')}
    ${item('backup', I.copy, 'Backup', 'Salvar ou restaurar uma cópia dos dados')}
  </div>`;
  if (temDemo) html += `<div class="note"><div><b>Há dados de exemplo no app.</b> Apague quando for começar a usar de verdade.<br><button class="btn small danger" data-act="demo-clear">Apagar dados de exemplo</button></div></div>`;
  html += `<section class="sec"><div class="sec-h"><h2>Instalar no iPhone</h2></div><div class="note"><ol class="steps">
    <li>Abra o endereço do app no <b>Safari</b>.</li><li>Toque em <b>Compartilhar</b> (quadrado com seta para cima).</li>
    <li>Escolha <b>Adicionar à Tela de Início</b> e toque em <b>Adicionar</b>.</li></ol></div></section>
    <p class="eyebrow" style="text-align:center">Bia App · versão ${VERSAO}</p>`;
  return { title: 'Mais', html, fab: null };
}
const voltar = ['voltar', 'Voltar'];

function vClientes() {
  const cs = list('clientes').sort(byNome);
  const peds = list('pedidos');
  const html = cs.length ? `<div class="list">${cs.map(c => {
    const ps = peds.filter(p => p.clienteId === c.id && p.status !== 'cancelado');
    const ab = ps.reduce((s, p) => s + saldo(p), 0);
    return `<button class="row" data-act="ver-cliente" data-id="${c.id}"><span class="avatar">${esc(iniciais(c.nome))}</span>
      <span class="main"><span class="t">${esc(c.nome)}${c.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span><span class="s">${ps.length} ${ps.length === 1 ? 'pedido' : 'pedidos'}${c.whatsapp ? ' · ' + esc(c.whatsapp) : ''}</span></span>
      <span class="end">${ab ? `<span class="pill warn">${brl(ab)}</span>` : ''}</span>${I.chev}</button>`;
  }).join('')}</div>` : `<div class="empty"><b>Nenhuma cliente ainda</b><p>Clientes também podem ser criadas direto no pedido.</p></div>`;
  return { title: 'Clientes', back: voltar, html, fab: ['novo-cliente', 'Cliente', 'Nova cliente'] };
}

function vSabores() {
  const ss = saboresOrdenados();
  const html = (ss.length ? `<p class="sub">Do mais barato para o mais caro.</p><div class="list">${ss.map(s => {
    const cp = custoPote(s), lucro = (s.preco || 0) - cp;
    const f = fichaDoSabor(s.id), calc = custoSabor(s);
    return `<button class="row" data-act="edit-sabor" data-id="${s.id}">${thumb(s)}<span class="main"><span class="t">${esc(s.nome)}${s.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
      <span class="s">Custo ${brl(cp)}${calc && calc.valor ? ' (real)' : ''} · lucro ${brl(lucro)} por pote</span><span class="s">Margem ${pct(lucro, s.preco)}%${f ? ' · tem receita' : ''}</span></span>
      <span class="end"><span class="v">${brl(s.preco)}</span>${s.ativo === false ? '<span class="pill">Fora do cardápio</span>' : ''}</span></button>`;
  }).join('')}</div>` : `<div class="empty"><b>Nenhum sabor cadastrado</b><p>Cadastre cada sabor com foto, preço de venda e custo para fazer um pote. É assim que o app calcula o lucro.</p></div>`)
    + `<div class="note"><div><b>Margem</b> é quanto do preço de venda sobra de lucro. Ex.: vende por R$ 15,00 e custa R$ 5,00 → lucro de R$ 10,00 → margem de 67%. Mudar o preço não altera pedidos antigos.</div></div>`;
  return { title: 'Sabores', back: voltar, html, fab: ['novo-sabor', 'Sabor', 'Novo sabor'] };
}

function vFichas() {
  const fs = list('fichas').sort(byNome);
  const html = fs.length ? `<div class="list">${fs.map(f => {
    const s = get('sabores', f.saborId);
    return `<button class="row" data-act="ver-ficha" data-id="${f.id}">${s ? thumb(s) : `<span class="thumb ph">${I.book}</span>`}<span class="main"><span class="t">${esc(f.nome)}${f.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
      <span class="s">${(f.ingredientes || []).length} ingredientes · ${(f.passos || []).length} passos${f.rendimento ? ' · rende ' + fmtQtd(f.rendimento, 'unidade') + ' ' + esc(f.unidadeRend || 'potes') : ''}</span></span>${I.chev}</button>`;
  }).join('')}</div>` : `<div class="empty">${I.book}<b>Caderno de receitas vazio</b><p>Anote cada receita com os ingredientes e o modo de preparo. No modo confeiteira, o app calcula as quantidades e acompanha passo a passo.</p></div>`;
  return { title: 'Receitas', back: voltar, html, fab: ['nova-ficha', 'Receita', 'Nova receita'] };
}

function vProdutos() {
  const q = norm(ui.buscaProd);
  const ps = Object.values(historicoProdutos()).filter(p => !q || p.chave.includes(q)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  let html = `<label class="search">${I.search}<input id="buscaProd" type="search" placeholder="Buscar produto" value="${esc(ui.buscaProd)}" autocomplete="off"></label>`;
  html += ps.length ? `<div class="list">${ps.map(p => {
    const u = p.compras[0], menor = p.compras.reduce((m, x) => x.unit < m.unit ? x : m, p.compras[0]);
    return `<button class="row" data-act="hist-prod" data-id="${esc(p.chave)}"><span class="main"><span class="t">${esc(p.nome)}${u.demo ? '<span class="demo-tag">exemplo</span>' : ''}</span>
      <span class="s">Última: ${brl(u.unit)}/${esc(u.unidade)} · ${esc(u.local || 'local não informado')} · ${dataCurta(u.data)}</span>
      <span class="s">${p.compras.length} ${p.compras.length === 1 ? 'compra' : 'compras'}${menor !== u ? ` · menor preço ${brl(menor.unit)} em ${esc(menor.local || '—')}` : ''}</span>${idealChip(p.nome)}</span>${I.chev}</button>`;
  }).join('')}</div>` : `<div class="empty"><b>${q ? 'Nada encontrado' : 'Nenhum produto ainda'}</b><p>Registre as compras em Finanças → Compras, com o valor de cada produto.</p></div>`;
  return { title: 'Preços', back: voltar, html, fab: ['nova-compra', 'Compra', 'Nova compra'], mount() { ligarBusca('#buscaProd', v => { ui.buscaProd = v; }); } };
}

function vEmpresa() {
  const a = ajustes();
  const html = `<form class="f" id="fEmpresa">
    ${fld('e-nome', 'Nome da empresa', inp('e-nome', 'empresa', a.empresa))}
    ${fld('e-wa', 'WhatsApp da empresa', inp('e-wa', 'whatsapp', a.whatsapp, 'inputmode="tel" placeholder="(11) 90000-0000"'), 'As clientes que pedirem pelo link falam com este número.')}
    <h3 class="form-h">${I.pix} Pix</h3>
    <div class="grid2">${fld('e-ptipo', 'Tipo de chave', sel('e-ptipo', 'pixTipo', [['celular', 'Celular'], ['cpf', 'CPF ou CNPJ'], ['email', 'E-mail'], ['aleatoria', 'Aleatória']], a.pixTipo))}
      ${fld('e-pix', 'Chave Pix', inp('e-pix', 'pix', a.pix, 'autocapitalize="off" autocorrect="off"'))}</div>
    <div class="grid2">${fld('e-pnome', 'Nome do titular', inp('e-pnome', 'pixNome', a.pixNome, 'placeholder="Como está no banco"'))}
      ${fld('e-pcid', 'Cidade', inp('e-pcid', 'pixCidade', a.pixCidade, 'placeholder="Ex.: São Paulo"'))}</div>
    <p class="hint">Com chave, titular e cidade preenchidos, o app gera o <b>QR Code</b> e o <b>Pix copia e cola</b> já com o valor de cada pedido.</p>
    <h3 class="form-h">${I.cobrar} Lembretes de pagamento</h3>
    ${fld('e-dias', 'Avisar a cliente quantos dias antes de vencer', sel('e-dias', 'diasAviso', [[0, 'Só no dia'], [1, '1 dia antes'], [2, '2 dias antes'], [3, '3 dias antes'], [5, '5 dias antes'], [7, '7 dias antes']], a.diasAviso ?? 2))}
    ${fld('e-lemb', 'Mensagem de lembrete (antes de vencer)', `<textarea id="e-lemb" name="msgLembrete" rows="5">${esc(a.msgLembrete || MSG_LEMBRETE)}</textarea>`)}
    ${fld('e-msg', 'Mensagem de cobrança (no dia ou atrasado)', `<textarea id="e-msg" name="msg" rows="5">${esc(a.msg || MSG_COBRANCA)}</textarea>`,
      'Use {nome}, {valor}, {pedido}, {data}, {vence} e {pix}. O Pix copia e cola vai no final da mensagem automaticamente.')}
    <button class="btn primary block">Salvar</button></form>`;
  return {
    title: 'Empresa e Pix', back: voltar, html, mount() {
      $('#fEmpresa').addEventListener('submit', e => {
        e.preventDefault(); const fd = new FormData(e.target);
        put('ajustes', Object.assign(ajustes(), {
          empresa: fd.get('empresa').trim() || 'Bia Gourmet', whatsapp: fd.get('whatsapp').trim(), pixTipo: fd.get('pixTipo'), pix: fd.get('pix').trim(),
          pixNome: fd.get('pixNome').trim(), pixCidade: fd.get('pixCidade').trim(), diasAviso: Number(fd.get('diasAviso')), msg: fd.get('msg'), msgLembrete: fd.get('msgLembrete')
        }));
        toast('Dados salvos'); ui.sub = null; render();
      });
    }
  };
}

function vBackup() {
  const html = `<div class="note">O backup é um arquivo com todos os pedidos, clientes, sabores, receitas, compras e entradas. Guarde no app Arquivos ou no iCloud Drive.</div>
    <button class="btn primary block" data-act="export">Salvar backup agora</button>
    <label class="btn block" for="importFile">Restaurar de um arquivo</label>
    <input type="file" id="importFile" accept=".json,application/json" hidden>
    <p class="eyebrow">${cfg.ultimoBackup ? 'Último backup: ' + new Date(cfg.ultimoBackup).toLocaleString('pt-BR') : 'Nenhum backup feito neste aparelho'}</p>`;
  return {
    title: 'Backup', back: voltar, html, mount() {
      $('#importFile').addEventListener('change', async e => {
        const f = e.target.files[0]; if (!f) return;
        try {
          const dados = JSON.parse(await f.text());
          if (!dados || dados.app !== 'bia-app') throw new Error('Este arquivo não é um backup do Bia App.');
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
      ${syncErro ? `<div class="note"><div><b>Erro:</b> ${esc(syncErro)}</div></div>` : ''}
      <div class="note"><div>${Object.keys(dirty).length ? `<b>${Object.keys(dirty).length}</b> alterações esperando para enviar.` : 'Tudo enviado. Para usar no outro iPhone, instale o app e entre com o mesmo e-mail e senha.'}</div></div>
      <button class="btn primary block" data-act="sync-agora">Sincronizar agora</button>
      <button class="btn block danger" data-act="logout">Sair desta conta</button>`;
  } else {
    html = `<div class="brand center">${logoImg('brand-logo')}</div><div class="note">Entre com a conta da Bia Gourmet para que os dois iPhones vejam os mesmos dados. Sem internet o app continua funcionando e envia as mudanças depois.</div>
      <form class="f" id="fSync">
        <div class="fld"><label for="s-url">Endereço do projeto Supabase</label><input id="s-url" name="url" value="${esc(cfg.url || DEFAULT_SUPABASE.url)}" placeholder="https://xxxx.supabase.co" autocapitalize="off" autocorrect="off" inputmode="url"></div>
        <div class="fld"><label for="s-key">Chave pública (anon ou publishable)</label><input id="s-key" name="key" value="${esc(cfg.key || DEFAULT_SUPABASE.key)}" autocapitalize="off" autocorrect="off" class="mono"></div>
        <div class="fld"><label for="s-email">E-mail</label><input id="s-email" name="email" type="email" autocomplete="username" value="${esc(cfg.ultimoEmail || '')}" autocapitalize="off"></div>
        <div class="fld"><label for="s-senha">Senha</label><input id="s-senha" name="senha" type="password" autocomplete="current-password"></div>
        <button class="btn primary block" id="s-btn">Entrar e sincronizar</button>
        <p class="hint" id="s-err" style="color:var(--bad);margin:0" hidden></p>
      </form>`;
  }
  return {
    title: 'Sincronização', back: voltar, html, mount() {
      const f = $('#fSync'); if (!f) return;
      f.addEventListener('submit', async e => {
        e.preventDefault(); const fd = new FormData(f), btn = $('#s-btn'), err = $('#s-err');
        btn.disabled = true; btn.textContent = 'Entrando…'; err.hidden = true;
        try {
          cfg.url = fd.get('url').trim().replace(/\/+$/, ''); cfg.key = fd.get('key').trim(); cfg.ultimoEmail = fd.get('email').trim();
          await login(cfg.ultimoEmail, fd.get('senha'));
          TIPOS.forEach(t => Object.keys(db[t]).forEach(id => { dirty[t + ':' + id] = 1; }));
          cfg.lastPull = null; cfg.cardapioPendente = true; saveCfg(); persist();
          toast('Conectado! Sincronizando…'); render(); await sincronizar(true);
        } catch (ex) {
          err.textContent = ex.message; err.hidden = false; btn.disabled = false; btn.textContent = 'Entrar e sincronizar';
        }
      });
    }
  };
}

function linkLoja() {
  const base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  return base + 'pedir.html?l=' + userId();
}
function vLoja() {
  const a = ajustes();
  if (!cfg.session) {
    return {
      title: 'Pedidos pelo link', back: voltar, html: `<div class="empty">${I.store}<b>Falta ligar a sincronização</b>
      <p>O link de pedidos usa a mesma conta da sincronização: as clientes veem só o cardápio, e os pedidos chegam direto aqui no app.</p>
      <button class="btn primary" data-act="ir-sub" data-id="sync">Configurar sincronização</button></div>`
    };
  }
  const link = linkLoja(), en = BiaEntrega.config(a.entrega);
  const html = `<div class="note acc"><div><b>Como funciona.</b> Você manda o link para as clientes. Elas veem só o cardápio com fotos e preços, escolhem os sabores e a data. O pedido aparece no <b>Início</b> para você aceitar ou recusar. Ninguém de fora vê seus pedidos, clientes ou finanças.</div></div>
    <div class="paybox"><span class="lbl">Link para as clientes</span><div class="copia mono" id="lojaLink">${esc(link)}</div>
      <div class="card-actions"><button class="btn soft small" data-act="copiar" data-id="lojaLink">${I.copy}Copiar link</button>
      <a class="btn wa small" href="https://wa.me/?text=${encodeURIComponent('Faça seu pedido de bolo de pote da ' + a.empresa + ' por aqui: ' + link)}" target="_blank" rel="noopener">${I.wa}Enviar</a>
      <a class="btn small" href="${esc(link)}" target="_blank" rel="noopener">Abrir</a></div></div>
    <form class="f" id="fLoja">
      <label class="check"><input type="checkbox" name="lojaAberta" ${a.lojaAberta !== false ? 'checked' : ''}> Aceitando pedidos pelo link</label>
      <section class="sec"><div class="sec-h"><h2>Dias de entrega</h2></div>
        <div class="chips chips-wrap" id="diasEnt"></div>
        <div class="fld"><div class="linha-campo"><input type="date" id="novoDia" min="${hoje()}" aria-label="Novo dia de entrega"><button type="button" class="btn soft" id="addDia">${I.plus}Adicionar</button></div></div>
        <span class="hint">Só estes dias aparecem no link para a cliente escolher. Os que já passaram somem sozinhos. Sem nenhum dia, a cliente escolhe qualquer data (respeitando a antecedência abaixo).</span></section>
      ${fld('l-ant', 'Antecedência mínima (quando não há dias de entrega)', sel('l-ant', 'antecedencia', [[0, 'Pode ser para hoje'], [1, '1 dia'], [2, '2 dias'], [3, '3 dias'], [5, '5 dias'], [7, '7 dias']], a.antecedencia ?? 1))}
      <section class="sec"><div class="sec-h"><h2>Entrega</h2></div>
        <div class="fld"><label for="l-saida">Endereço de onde sai a entrega</label><div class="linha-campo"><input id="l-saida" name="saida" value="${esc(en.saida || '')}" placeholder="Rua, número, bairro, cidade" autocomplete="off"><button type="button" class="btn soft" id="localizar">Localizar</button></div>
          <span class="hint" id="saidaInfo">${en.lat ? '📍 Localizado' + (en.cidade ? ' em ' + esc(en.cidade) : '') + '. Não aparece no link: só serve para medir a distância.' : 'Toque em Localizar. Sem isso, só os bairros grátis têm a taxa calculada; nos outros, a taxa é combinada no WhatsApp.'}</span></div>
        ${fld('l-gratis', 'Bairros com entrega grátis', `<input id="l-gratis" name="gratis" value="${esc(en.gratis.join(', '))}" placeholder="Separe por vírgula">`, 'Ex.: Vitória Régia, Vila Verde')}
        <p class="sub">Nos outros bairros, a taxa é calculada como num app de moto: tarifa base + valor por km + valor por minuto, nunca menos que a tarifa mínima.</p>
        <div class="grid2">${fld('l-base', 'Tarifa base', moneyInp('l-base', 'base', en.base))}${fld('l-km', 'Por km', moneyInp('l-km', 'porKm', en.porKm))}</div>
        <div class="grid2">${fld('l-min', 'Por minuto', moneyInp('l-min', 'porMin', en.porMin))}${fld('l-minima', 'Tarifa mínima', moneyInp('l-minima', 'minima', en.minima))}</div>
        <div class="grid2">${fld('l-desc', 'Desconto por bolo a mais', moneyInp('l-desc', 'descontoPorBolo', en.descontoPorBolo), '2 bolos = 1 desconto, 3 bolos = 2…')}${fld('l-gq', 'Entrega grátis a partir de', `<div class="linha-campo"><input id="l-gq" name="gratisAPartir" inputmode="numeric" value="${esc(en.gratisAPartir || '')}" placeholder="0"><span>bolos</span></div>`, '0 = sem entrega grátis por quantidade')}</div>
        <label class="check"><input type="checkbox" name="retirada" ${en.retirada ? 'checked' : ''}> A cliente também pode escolher retirar</label>
        <div class="paybox"><span class="lbl">Testar a taxa</span>
          <div class="grid2">${fld('t-rua', 'Rua e número', inp('t-rua', 'tRua', '', 'autocomplete="off"'))}${fld('t-bairro', 'Bairro', inp('t-bairro', 'tBairro', '', 'autocomplete="off"'))}</div>
          <div class="fld"><div class="linha-campo"><input id="t-bolos" name="tBolos" inputmode="numeric" value="1" aria-label="Quantidade de bolos"><span>bolos</span><button type="button" class="btn soft" id="testarTaxa">Calcular</button></div></div>
          <span class="hint" id="testeRes"></span></div></section>
      ${fld('l-msg', 'Recado no topo do cardápio', `<textarea id="l-msg" name="lojaMsg" rows="3" placeholder="Ex.: Entregamos no bairro. Retirada de seg a sáb.">${esc(a.lojaMsg || '')}</textarea>`)}
      <button class="btn primary block">Salvar e atualizar cardápio</button></form>
    <p class="hint">O cardápio mostra os sabores marcados como “no cardápio”, com foto e preço, do mais barato para o mais caro. ${cfg.cardapioPendente ? 'Há mudanças esperando para publicar.' : cfg.cardapioEm ? 'Atualizado em ' + new Date(cfg.cardapioEm).toLocaleString('pt-BR') + '.' : ''}</p>
    ${lojaErro ? `<div class="note"><div><b>Erro no link:</b> ${esc(lojaErro)}</div></div>` : ''}`;
  return {
    title: 'Pedidos pelo link', back: voltar, html, mount() {
      const f = $('#fLoja');
      // dias de entrega: lista com ✕ para tirar
      let dias = (a.diasEntrega || []).filter(d => d >= hoje()).sort();
      const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
      const mostrarDias = () => {
        $('#diasEnt').innerHTML = dias.length ? dias.map(d => `<button type="button" data-rm-dia="${d}" aria-label="Tirar ${dataCurta(d)}">${SEM[new Date(d + 'T12:00:00').getDay()]} ${d.slice(8)}/${d.slice(5, 7)} ✕</button>`).join('')
          : '<span class="hint">Nenhum dia escolhido.</span>';
      };
      mostrarDias();
      $('#diasEnt').addEventListener('click', e => { const b = e.target.closest('[data-rm-dia]'); if (b) { dias = dias.filter(d => d !== b.dataset.rmDia); mostrarDias(); } });
      $('#addDia').addEventListener('click', () => {
        const d = $('#novoDia').value;
        if (!d || d < hoje()) { toast('Escolha um dia de hoje em diante'); return; }
        if (!dias.includes(d)) dias = dias.concat(d).sort();
        $('#novoDia').value = ''; mostrarDias();
      });
      // ponto de saída da entrega
      let saida = { lat: en.lat || null, lon: en.lon || null, cidade: en.cidade || '' };
      f.saida.addEventListener('input', () => { saida = { lat: null, lon: null, cidade: '' }; $('#saidaInfo').textContent = 'Toque em Localizar para achar o endereço no mapa.'; });
      $('#localizar').addEventListener('click', async () => {
        const t = f.saida.value.trim(); if (!t) { toast('Digite o endereço'); f.saida.focus(); return; }
        $('#saidaInfo').textContent = 'Procurando no mapa…';
        try {
          const r = await BiaEntrega.geocodificar(t);
          if (!r) { $('#saidaInfo').textContent = 'Não achei esse endereço. Tente com rua, número, bairro e cidade.'; return; }
          saida = { lat: r.lat, lon: r.lon, cidade: r.cidade };
          $('#saidaInfo').textContent = '📍 Achei: ' + r.nome + '. Confira se está certo.';
        } catch (e) { $('#saidaInfo').textContent = 'Sem conexão com o mapa agora. Tente de novo.'; }
      });
      const lerEntrega = () => ({
        saida: f.saida.value.trim(), lat: saida.lat, lon: saida.lon, cidade: saida.cidade,
        gratis: f.gratis.value.split(',').map(x => x.trim()).filter(Boolean),
        base: parseMoney(f.base.value), porKm: parseMoney(f.porKm.value), porMin: parseMoney(f.porMin.value), minima: parseMoney(f.minima.value),
        descontoPorBolo: parseMoney(f.descontoPorBolo.value), gratisAPartir: Math.max(0, parseInt(f.gratisAPartir.value, 10) || 0), retirada: f.retirada.checked
      });
      $('#testarTaxa').addEventListener('click', async () => {
        const n = Math.max(1, parseInt(f.tBolos.value, 10) || 1), res = $('#testeRes');
        if (!f.tBairro.value.trim()) { toast('Digite o bairro'); return; }
        res.textContent = 'Calculando…';
        const r = await BiaEntrega.calcular(lerEntrega(), { rua: f.tRua.value.trim(), bairro: f.tBairro.value.trim() }, n);
        res.innerHTML = r.erro ? esc(r.erro) : r.gratis === 'bairro' ? 'Grátis (bairro com entrega grátis).'
          : `${r.km.toFixed(1).replace('.', ',')} km · ~${Math.round(r.min)} min · taxa cheia ${brl(r.taxaCheia)}${r.desconto ? ` − ${brl(r.desconto)} de desconto por ${n} bolos` : ''} = <b>${r.taxa ? brl(r.taxa) : 'grátis'}</b>`;
      });
      f.addEventListener('submit', async e => {
        e.preventDefault(); const fd = new FormData(e.target);
        put('ajustes', Object.assign(ajustes(), { lojaAberta: !!fd.get('lojaAberta'), antecedencia: Number(fd.get('antecedencia')), lojaMsg: fd.get('lojaMsg').trim(), diasEntrega: dias, entrega: lerEntrega() }));
        await sincronizar(true); render();
      });
    }
  };
}

/* ================= modo confeiteira ================= */
function candidatosProducao() {
  const dias = new Set(conf.dias), h = hoje();
  return list('pedidos').filter(p => ['novo', 'producao'].includes(p.status) && p.entrega && (dias.has(p.entrega) || (conf.atrasados && p.entrega < h)))
    .sort((a, b) => (a.entrega > b.entrega ? 1 : -1));
}
function planoProducao() {
  const cand = candidatosProducao();
  const map = {};
  cand.forEach(p => (p.itens || []).forEach(i => {
    if (!i.qtd) return;
    const sid = i.saborId || ('nome:' + nomeSabor(i));
    const g = map[sid] = map[sid] || { sid, sabor: get('sabores', i.saborId) || { nome: nomeSabor(i) }, potes: 0, linhas: [] };
    g.linhas.push({ p, qtd: i.qtd });
    if (!conf.excl[p.id]) g.potes += i.qtd;
  }));
  let grupos = Object.values(map).sort((a, b) => b.potes - a.potes);
  const todosSabores = grupos.map(g => g.sid);
  if (conf.sabores.length) grupos = grupos.filter(g => conf.sabores.includes(g.sid));
  grupos.forEach(g => {
    g.ficha = fichaDoSabor(g.sid);
    const rend = g.ficha && g.ficha.rendimento;
    g.sugerido = rend ? Math.max(1, Math.ceil(g.potes / rend)) : 1;
    g.vezes = conf.vezes[g.sid] || g.sugerido;
    g.rende = rend ? Math.round(rend * g.vezes * 10) / 10 : null;
  });
  return { cand, grupos, todosSabores, map };
}
function vConfeiteira() {
  const h = hoje();
  if (!conf.dias.length) { conf.dias = [addDias(h, 1)]; saveConf(); }
  const { cand, grupos, todosSabores, map } = planoProducao();
  const atrasados = list('pedidos').filter(p => ['novo', 'producao'].includes(p.status) && p.entrega && p.entrega < h).length;
  const dias = Array.from({ length: 14 }, (_, i) => addDias(h, i));
  const ativos = new Set(conf.dias);
  const qtdDia = d => list('pedidos').filter(p => ['novo', 'producao'].includes(p.status) && p.entrega === d).reduce((s, p) => s + potes(p), 0);
  const presets = [['hoje', 'Hoje'], ['amanha', 'Amanhã'], ['3', 'Próx. 3 dias'], ['7', 'Próx. 7 dias'], ['limpar', 'Limpar']];
  let html = `<section class="sec"><div class="sec-h"><h2>Entregas de quais dias?</h2></div>
    <div class="chips">${presets.map(([k, n]) => `<button data-act="conf-preset" data-id="${k}">${n}</button>`).join('')}</div>
    <div class="days">${dias.map(d => { const dd = parseYmd(d), q = qtdDia(d); return `<button class="day" data-act="conf-dia" data-id="${d}" aria-pressed="${ativos.has(d)}"><small>${d === h ? 'hoje' : DIAS_C[dd.getDay()]}</small><b>${dd.getDate()}</b><span>${q ? q + ' potes' : '—'}</span></button>`; }).join('')}</div>
    ${atrasados ? `<label class="check"><input type="checkbox" data-act="conf-atras" ${conf.atrasados ? 'checked' : ''}> Incluir ${atrasados} ${atrasados === 1 ? 'pedido atrasado' : 'pedidos atrasados'} (entrega já passou)</label>` : ''}
    <p class="sub">Toque em vários dias para produzir pedidos de datas diferentes de uma vez.</p></section>`;
  if (todosSabores.length > 1) {
    html += `<section class="sec"><div class="sec-h"><h2>Sabores</h2></div><div class="chips chips-wrap">
      <button data-act="conf-sabor" data-id="" aria-pressed="${!conf.sabores.length}">Todos</button>
      ${todosSabores.map(sid => `<button data-act="conf-sabor" data-id="${esc(sid)}" aria-pressed="${conf.sabores.includes(sid)}">${esc(map[sid].sabor.nome)}</button>`).join('')}</div></section>`;
  }
  const totPotes = grupos.reduce((s, g) => s + g.potes, 0);
  const nPed = new Set(grupos.flatMap(g => g.linhas.filter(l => !conf.excl[l.p.id]).map(l => l.p.id))).size;
  if (!cand.length) {
    html += `<div class="empty">${I.chef}<b>Nenhum pedido para esses dias</b><p>Escolha outros dias acima. Entram pedidos “Encomendado” e “Em produção”.</p></div>`;
  } else {
    html += `<div class="kpis"><div class="kpi hero"><span class="l">Para produzir</span><span class="n">${totPotes} potes</span><span class="d">${nPed} ${nPed === 1 ? 'pedido' : 'pedidos'} · ${grupos.length} ${grupos.length === 1 ? 'sabor' : 'sabores'}</span></div></div>`;
    html += `<div class="stack">${grupos.map(cardProducao).join('')}</div>`;
    const rp = receitasDosPedidos(grupos);
    if (rp.itens.length) {
      const nec = necessidades([{ itens: rp.itens, extras: rp.extras }]);
      html += `<section class="sec"><div class="sec-h"><h2>Receitas para esses pedidos</h2></div>
        <div class="list">${rp.itens.map(r => `<div class="row"><span class="main"><span class="t">${fmtQtd(r.vezes, 'unidade')}× ${esc(get('fichas', r.fichaId).nome)}</span></span></div>`).join('')}${rp.extras.map(x => `<div class="row"><span class="main"><span class="s">${esc(x.nome)}</span></span><span class="end"><b class="num">${esc(qtdEst(x.qtd, x.unidade))}</b></span></div>`).join('')}</div>
        <button class="btn primary" data-act="conf-fab">${I.factory}Marcar fabricação com esses pedidos</button></section>`;
      if (nec.length) html += `<section class="sec"><div class="sec-h"><h2>Tem no estoque?</h2><span class="eyebrow">somado</span></div><div class="list">${nec.map(linhaNec).join('')}</div></section>`;
    }
  }
  return { title: 'Modo confeiteira', back: ['conf-off', 'Sair'], html };
}
function cardProducao(g) {
  const s = g.sabor, ab = abertos.has(g.sid);
  const datas = Array.from(new Set(g.linhas.filter(l => !conf.excl[l.p.id]).map(l => dataCurta(l.p.entrega)))).join(', ');
  let rec;
  if (g.ficha) {
    const sobra = g.rende - g.potes;
    rec = `<div class="vezes"><span>Receitas</span><div class="stepper"><button type="button" data-act="conf-vezes" data-id="${esc(g.sid)}" data-v="-1" aria-label="Menos">−</button><input value="${g.vezes}" readonly aria-label="Quantas receitas"><button type="button" data-act="conf-vezes" data-id="${esc(g.sid)}" data-v="1" aria-label="Mais">+</button></div>
      <span class="${sobra < 0 ? 'down' : 'muted'}">rende ${fmtQtd(g.rende, 'unidade')} ${esc(g.ficha.unidadeRend || 'potes')}${sobra < 0 ? ` · faltam ${fmtQtd(-sobra, 'unidade')}` : sobra > 0 ? ` · sobram ${fmtQtd(sobra, 'unidade')}` : ''}</span></div>
      <button class="btn primary" data-act="guia-start" data-id="${esc(g.sid)}">${I.play}Fazer ${esc(g.ficha.nome)} passo a passo</button>`;
  } else {
    rec = `<div class="note"><div>Sem receita cadastrada para este sabor.<br><button class="btn small soft" data-act="nova-ficha" data-id="${esc(g.sid)}">Cadastrar receita</button></div></div>`;
  }
  return `<div class="card prod"><div class="card-top">${thumb(s, 'thumb lg')}<span class="main"><span class="t">${esc(s.nome)}</span><br><span class="s">${g.linhas.length} ${g.linhas.length === 1 ? 'pedido' : 'pedidos'} · entrega ${datas || '—'}</span></span><span class="v">${g.potes}<small> potes</small></span></div>
    ${rec}
    <button class="link" data-act="conf-abrir" data-id="${esc(g.sid)}">${ab ? 'Esconder pedidos' : `Ver pedidos (${g.linhas.length})`}</button>
    ${ab ? `<div class="list">${g.linhas.map(l => `<label class="row"><input type="checkbox" class="chk" data-act="conf-excl" data-id="${l.p.id}" ${conf.excl[l.p.id] ? '' : 'checked'}>
      <span class="main"><span class="t">${esc(nomeCliente(l.p))}</span><span class="s">Entrega ${dataCurta(l.p.entrega)} · ${quando(l.p.entrega)}${l.p.status === 'producao' ? ' · em produção' : ''}</span></span><span class="end"><b class="num">${l.qtd} potes</b></span></label>`).join('')}</div>
      <p class="sub">Desmarque o pedido que vai ficar para outra fornada.</p>` : ''}</div>`;
}
function ingredientesTotais(grupos) {
  const m = {};
  grupos.forEach(g => (g.ficha?.ingredientes || []).forEach(i => {
    const k = norm(i.nome) + '|' + i.unidade;
    const x = m[k] = m[k] || { nome: i.nome, unidade: i.unidade, qtd: 0 };
    x.qtd += (i.qtd || 0) * g.vezes;
  }));
  return Object.values(m).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/* ---------- passo a passo ---------- */
let wakeLock = null, audioCtx = null, timerAvisado = false;
async function manterTelaAcesa(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}
function iniciarGuia(fichaId, vezes, pedidos, origem) {
  conf.guia = { fichaId, vezes: vezes || 1, pedidos: pedidos || [], etapa: 0, checks: {}, timerFim: null, origem: origem || null };
  saveConf();
  (pedidos || []).forEach(id => { const p = get('pedidos', id); if (p && p.status === 'novo') put('pedidos', Object.assign(p, { status: 'producao' })); });
  manterTelaAcesa(true); render(); window.scrollTo(0, 0);
}
function vGuia() {
  const g = conf.guia, f = get('fichas', g.fichaId);
  if (!f) { conf.guia = null; saveConf(); return vInicio(); }
  const passos = f.passos || [], n = passos.length, et = g.etapa;
  const total = n + 2;
  const barra = `<div class="progress big"><i style="width:${Math.round(et / (total - 1) * 100)}%"></i></div>`;
  const titulo = `${f.nome}${g.vezes !== 1 ? ' · ' + fmtQtd(g.vezes, 'unidade') + '×' : ''}`;
  let html = barra;
  if (et === 0) {
    const ings = f.ingredientes || [];
    const feitos = ings.filter((_, i) => g.checks[i]).length;
    html += `<div class="guia-h"><span class="eyebrow">Antes de começar</span><h2>Separe os ingredientes</h2><p class="sub">${feitos} de ${ings.length} separados${f.rendimento ? ` · rende ${fmtQtd(f.rendimento * g.vezes, 'unidade')} ${esc(f.unidadeRend || 'potes')}` : ''}</p></div>
      <div class="list guia-list">${ings.map((i, k) => `<label class="row"><input type="checkbox" class="chk" data-act="guia-check" data-id="${k}" ${g.checks[k] ? 'checked' : ''}>
        <span class="main"><span class="t ${g.checks[k] ? 'feito' : ''}">${esc(i.nome)}</span></span><span class="end"><b class="num">${esc(qtdTexto((i.qtd || 0) * g.vezes, i.unidade))}</b></span></label>`).join('')}</div>`;
  } else if (et <= n) {
    const p = passos[et - 1];
    html += `<div class="guia-h"><span class="eyebrow">Passo ${et} de ${n}</span></div><div class="guia-passo">${esc(p.texto).replace(/\n/g, '<br>')}</div>`;
    if (p.min) {
      const rest = g.timerFim ? Math.max(0, g.timerFim - Date.now()) : null;
      html += `<div class="timer">${I.timer}<b id="timerTxt">${rest == null ? p.min + ':00' : fmtTempo(rest)}</b>
        ${rest == null ? `<button class="btn primary" data-act="timer" data-id="${p.min}">Iniciar ${p.min} min</button>` : `<button class="btn" data-act="timer-stop">Parar</button>`}</div>`;
    }
    const ings = (f.ingredientes || []).filter(i => { const w = norm(i.nome).split(' ')[0]; return w.length > 3 && norm(p.texto).includes(w); });
    if (ings.length) html += `<div class="note"><div><b>Neste passo:</b> ${ings.map(i => esc(qtdTexto((i.qtd || 0) * g.vezes, i.unidade)) + ' de ' + esc(i.nome)).join(' · ')}</div></div>`;
  } else {
    const peds = g.pedidos.map(id => get('pedidos', id)).filter(Boolean);
    html += `<div class="guia-h center">${logoImg('empty-logo')}<h2>Receita concluída!</h2><p class="sub">${esc(f.nome)}${f.rendimento ? ' · ' + fmtQtd(f.rendimento * g.vezes, 'unidade') + ' ' + esc(f.unidadeRend || 'potes') : ''}</p></div>
      ${(f.ingredientes || []).some(i => converter(i.qtd || 0, i.unidade, itemPorNome(i.nome)) != null) ? `<label class="check"><input type="checkbox" name="baixar" checked> Descontar os ingredientes do estoque</label>` : ''}
      ${peds.length ? `<span class="lbl">Marcar estes pedidos como prontos</span><div class="list">${peds.map(p => `<label class="row"><input type="checkbox" class="chk" name="prontos" value="${p.id}" checked><span class="main"><span class="t">${esc(nomeCliente(p))}</span><span class="s">${esc(resumoItens(p))} · entrega ${dataCurta(p.entrega)}</span></span></label>`).join('')}</div>` : ''}`;
  }
  html += `<div class="guia-nav">${et > 0 ? `<button class="btn" data-act="guia-nav" data-id="-1">${I.left}Voltar</button>` : '<span></span>'}
    ${et <= n ? `<button class="btn primary" data-act="guia-nav" data-id="1">${et === 0 ? 'Começar' : et === n ? 'Terminar' : 'Próximo passo'}${I.right}</button>` : `<button class="btn primary" data-act="guia-fim">${I.check}Concluir</button>`}</div>`;
  return { title: titulo, back: ['guia-sair', 'Sair'], html };
}
const fmtTempo = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + pad(s % 60); };
function bip() {
  try {
    if (audioCtx) [0, 0.35, 0.7].forEach(t => { const o = audioCtx.createOscillator(), gn = audioCtx.createGain(); o.frequency.value = 880; o.connect(gn); gn.connect(audioCtx.destination); gn.gain.setValueAtTime(0.25, audioCtx.currentTime + t); gn.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + t + 0.3); o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.3); });
  } catch (e) {}
  try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch (e) {}
}
setInterval(() => {
  const g = conf.guia; if (!g || !g.timerFim) return;
  const rest = g.timerFim - Date.now(), el = $('#timerTxt');
  if (el) el.textContent = fmtTempo(Math.max(0, rest));
  if (rest <= 0 && !timerAvisado) { timerAvisado = true; bip(); toast('Tempo esgotado!'); }
}, 500);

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
const opts = (lst, v) => lst.map(o => { const [val, txt] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(txt)}</option>`; }).join('');
const sel = (id, name, lst, v) => `<select id="${id}" name="${name}">${opts(lst, v)}</select>`;
const btnExcluir = () => `<button type="button" class="btn block danger" data-del>Excluir</button>`;
function ligarExcluir(root, fn) {
  const b = root.querySelector('[data-del]'); if (!b) return;
  b.addEventListener('click', () => {
    if (b.classList.contains('armed')) { fn(); return; }
    b.classList.add('armed'); b.textContent = 'Toque de novo para confirmar';
    setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Excluir'; } }, 4000);
  });
}

/* ---------- busca de cliente que completa sozinha ---------- */
function sugerirClientes(texto) {
  const q = norm(texto); if (!q) return [];
  return list('clientes').map(c => {
    const n = norm(c.nome);
    const rank = n.startsWith(q) ? 0 : n.split(' ').some(w => w.startsWith(q)) ? 1 : (soDigitos(q).length >= 3 && soDigitos(c.whatsapp).includes(soDigitos(q))) ? 2 : 9;
    return { c, rank };
  }).filter(x => x.rank < 9).sort((a, b) => a.rank - b.rank || byNome(a.c, b.c)).slice(0, 6).map(x => x.c);
}

/* ---------- pedido ---------- */
function formPedido(id, preset = {}) {
  const orig = get('pedidos', id);
  const p = orig ? JSON.parse(JSON.stringify(orig)) : Object.assign({ data: hoje(), entrega: addDias(hoje(), 1), status: 'novo', itens: [], taxa: 0, desconto: 0 }, preset);
  const ativos = saboresOrdenados().filter(s => s.ativo !== false);
  const temSabores = list('sabores').length > 0;
  if (!p.itens.length && ativos[0]) p.itens = [{ saborId: ativos[0].id, nome: ativos[0].nome, qtd: 1, preco: ativos[0].preco || 0, custo: custoPote(ativos[0]) }];
  const cli0 = get('clientes', p.clienteId);
  const optSabores = sid => {
    const lst = ativos.slice(); const atual = get('sabores', sid);
    if (atual && atual.ativo === false) lst.push(atual);
    return lst.map(s => `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${esc(s.nome)} — ${brl(s.preco)}</option>`).join('');
  };
  const itemRow = it => `<div class="item-row" data-presente="${it.presente || 0}">
      <select name="saborId" aria-label="Sabor">${optSabores(it.saborId)}</select>
      <button type="button" class="rm" data-rm aria-label="Remover sabor">${I.x}</button>
      <div class="sub">
        <div class="stepper"><button type="button" data-step="-1" aria-label="Menos">−</button><input name="qtd" inputmode="numeric" value="${it.qtd || 1}" aria-label="Quantidade"><button type="button" data-step="1" aria-label="Mais">+</button></div>
        <div class="money"><input name="preco" inputmode="decimal" value="${moneyVal(it.preco)}" aria-label="Preço por pote"></div>
        <span class="item-sum"></span>
      </div></div>`;
  const pagos = orig ? list('receitas').filter(r => r.pedidoId === orig.id).sort((a, b) => (a.data > b.data ? 1 : -1)) : [];
  const html = `<form class="f" id="fPed" novalidate>
    <div class="fld ac"><label for="p-cli">Cliente</label>
      <input id="p-cli" name="clienteNome" value="${esc(cli0 ? cli0.nome : '')}" placeholder="Digite o nome da cliente" autocomplete="off" autocapitalize="words">
      <input type="hidden" name="clienteId" value="${esc(cli0 ? cli0.id : '')}">
      <div class="ac-list" id="acList" hidden></div>
      <span class="hint" id="cliStatus"></span>
    </div>
    <div id="novoCli" hidden>${fld('p-cw', 'WhatsApp da cliente nova', inp('p-cw', 'novoWhats', '', 'inputmode="tel" placeholder="(11) 90000-0000"'))}</div>
    <div class="fld"><span class="lbl">Sabores</span>
      ${temSabores ? `<div class="items" id="itens">${p.itens.map(itemRow).join('')}</div>
      <button type="button" class="btn soft" id="addItem">${I.plus}Adicionar sabor</button>`
      : `<div class="note">Cadastre os sabores primeiro em <b>Mais → Sabores, fotos e preços</b>.</div>`}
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
    ${fld('p-venc', 'Data do pagamento', inp('p-venc', 'vencimento', p.vencimento || '', 'type="date"'), 'O app lembra de avisar a cliente antes dessa data e de cobrar quando chegar. Em branco, usa a data de entrega.')}
    ${fld('p-st', 'Situação', sel('p-st', 'status', Object.entries(STATUS).map(([k, v]) => [k, v.nome]), p.status))}
    ${!orig ? `<label class="check"><input type="checkbox" name="jaPago" id="p-pago"> Já foi pago</label>
      <label class="check"><input type="checkbox" name="presente" id="p-presente"> 🎁 É presente (não cobrar)</label>
      <div id="formaBox" hidden>${fld('p-forma', 'Forma de pagamento', sel('p-forma', 'forma', FORMAS, 'Pix'))}</div>` : ''}
    ${fld('p-obs', 'Observações', `<textarea id="p-obs" name="obs" placeholder="Endereço, recado no pote, horário…">${esc(p.obs || '')}</textarea>`)}
    ${orig ? `<div class="paybox"><div class="kv"><span>Pagamento</span>${pagPill(orig)}</div>
      <div class="progress"><i style="width:${Math.min(100, pct(pago(orig), totalPedido(orig)))}%"></i></div>
      <div class="kv"><span>Recebido</span><b>${brl(pago(orig))} de ${brl(totalPedido(orig))}</b></div>
      ${pagos.map(r => `<div class="kv"><span>${dataCurta(r.data)} · ${esc(r.forma || '')}</span><b>${brl(r.valor)}</b></div>`).join('')}
      ${saldo(orig) > 0 ? `<div class="card-actions"><button type="button" class="btn soft small" data-act="receber" data-id="${orig.id}">${I.check}Registrar pagamento</button>
        <button type="button" class="btn wa small" data-act="wa" data-id="${orig.id}">${I.wa}Cobrar</button>
        <button type="button" class="btn small" data-act="pix" data-id="${orig.id}">${I.pix}Pix</button>
        <button type="button" class="btn small" data-act="presente" data-id="${orig.id}">🎁 Presente</button></div>` : ''}
      ${temPresente(orig) ? `<div class="kv"><span>🎁 Presente: ${esc(textoPresente(orig))} (valor cheio ${brl(totalCheio(orig))})</span><button type="button" class="link" data-act="desfazer-presente" data-id="${orig.id}">Desfazer</button></div>` : ''}
    </div>` : ''}
    <div class="form-actions"><button class="btn primary block">${orig ? 'Salvar alterações' : 'Salvar pedido'}</button>${orig ? btnExcluir() : ''}</div>
  </form>`;
  abrirFolha(orig ? 'Pedido de ' + nomeCliente(orig) : 'Novo pedido', html, root => {
    const f = $('#fPed', root), itens = $('#itens', root);
    const nomeIn = f.clienteNome, acList = $('#acList', root), novo = $('#novoCli', root), st = $('#cliStatus', root);
    const atualizarCli = () => {
      const txt = nomeIn.value.trim();
      const escolhido = get('clientes', f.clienteId.value);
      if (escolhido && norm(escolhido.nome) !== norm(txt)) f.clienteId.value = '';
      const sug = f.clienteId.value ? [] : sugerirClientes(txt);
      acList.innerHTML = sug.map(c => `<button type="button" data-cli="${c.id}"><span class="avatar sm">${esc(iniciais(c.nome))}</span><span><b>${esc(c.nome)}</b>${c.whatsapp ? `<small>${esc(c.whatsapp)}</small>` : ''}</span></button>`).join('');
      acList.hidden = !sug.length;
      const exato = list('clientes').find(c => norm(c.nome) === norm(txt));
      const ehNovo = txt && !f.clienteId.value && !exato;
      novo.hidden = !ehNovo;
      const cSel = get('clientes', f.clienteId.value);
      st.textContent = cSel ? (cSel.whatsapp ? 'WhatsApp: ' + cSel.whatsapp : '') : ehNovo ? (sug.length ? 'Toque numa sugestão ou continue para cadastrar uma cliente nova.' : 'Cliente nova: será cadastrada ao salvar.') : txt ? '' : 'Comece a digitar: o app sugere as clientes já cadastradas.';
    };
    nomeIn.addEventListener('input', atualizarCli);
    acList.addEventListener('click', e => {
      const b = e.target.closest('[data-cli]'); if (!b) return;
      const c = get('clientes', b.dataset.cli); f.clienteId.value = c.id; nomeIn.value = c.nome; atualizarCli();
    });
    if (!orig && !cli0) setTimeout(() => nomeIn.focus(), 250);
    const lerItens = () => itens ? $$('.item-row', itens).map(r => {
      const s = get('sabores', $('[name=saborId]', r).value);
      const qtd = Math.max(0, parseInt($('[name=qtd]', r).value, 10) || 0), pres = Math.min(qtd, Number(r.dataset.presente) || 0);
      return Object.assign({ saborId: s?.id, nome: s?.nome, qtd, preco: parseMoney($('[name=preco]', r).value), custo: custoPote(s) }, pres ? { presente: pres } : {});
    }) : [];
    const recalc = () => {
      const its = lerItens();
      if (itens) $$('.item-row', itens).forEach((r, i) => { $('.item-sum', r).textContent = '= ' + brl(its[i].qtd * its[i].preco); });
      const t = Math.max(0, its.reduce((s, i) => s + i.qtd * i.preco, 0) + parseMoney(f.taxa.value) - parseMoney(f.desconto.value));
      const inteiro = (orig && orig.presente) || (f.presente && f.presente.checked); // 🎁 mostra o valor cheio riscado e o que vale
      const parcial = !inteiro && orig ? its.reduce((s, i) => s + (i.presente || 0) * i.preco, 0) + (orig.presenteTaxa ? parseMoney(f.taxa.value) : 0) : 0;
      const pres = inteiro || parcial > 0;
      const v = inteiro ? Math.min(t, orig ? pago(orig) : 0) : Math.max(0, t - parcial);
      $('#pTotal', root).innerHTML = pres ? `<small style="opacity:.7;text-decoration:line-through;font-weight:500">${brl(t)}</small> 🎁 ${brl(v)}` : brl(t);
    };
    if (itens) {
      itens.addEventListener('click', e => {
        const stp = e.target.closest('[data-step]');
        if (stp) { const q = stp.parentElement.querySelector('[name=qtd]'); q.value = Math.max(1, (parseInt(q.value, 10) || 0) + Number(stp.dataset.step)); recalc(); }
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
    f.addEventListener('input', e => { if (e.target !== nomeIn) recalc(); });
    const pg = $('#p-pago', root), pr = $('#p-presente', root);
    if (pg) pg.addEventListener('change', () => { $('#formaBox', root).hidden = !pg.checked; if (pg.checked) pr.checked = false; });
    if (pr) pr.addEventListener('change', () => { if (pr.checked) { pg.checked = false; $('#formaBox', root).hidden = true; } recalc(); });
    recalc(); atualizarCli();
    ligarExcluir(root, () => {
      list('receitas').filter(r => r.pedidoId === orig.id).forEach(r => apagar('receitas', r.id));
      apagar('pedidos', orig.id); fecharFolha(); toast('Pedido excluído'); render();
    });
    f.addEventListener('submit', e => {
      e.preventDefault();
      let clienteId = f.clienteId.value;
      const nome = nomeIn.value.trim();
      if (!clienteId && nome) {
        const exato = list('clientes').find(c => norm(c.nome) === norm(nome));
        clienteId = exato ? exato.id : put('clientes', { nome, whatsapp: f.novoWhats.value.trim() }).id;
      }
      if (!clienteId) { toast('Digite o nome da cliente'); nomeIn.focus(); return; }
      const its = lerItens().filter(i => i.qtd > 0 && i.saborId);
      if (!its.length) { toast('Adicione pelo menos um sabor'); return; }
      const novoP = Object.assign(orig ? JSON.parse(JSON.stringify(orig)) : {}, {
        clienteId, itens: its, taxa: parseMoney(f.taxa.value), desconto: parseMoney(f.desconto.value),
        data: f.data.value || hoje(), entrega: f.entrega.value || f.data.value || hoje(), vencimento: f.vencimento.value || '',
        status: f.status.value, obs: f.obs.value.trim()
      });
      if (!orig && f.presente && f.presente.checked) novoP.presente = true;
      if (orig && vencimento(orig) !== vencimento(novoP)) delete novoP.ultimoAviso;
      const salvo = put('pedidos', novoP);
      if (!orig && f.jaPago && f.jaPago.checked) {
        put('receitas', { data: hoje(), valor: totalPedido(salvo), pedidoId: salvo.id, forma: f.forma.value, categoria: 'Pagamento de pedido' });
      }
      fecharFolha(); _pagos = null; render();
      if (!orig && saldo(salvo) > 0) toast('Pedido salvo', ['Lembrete no Calendário', () => lembreteCalendario(salvo)]);
      else toast(orig ? 'Pedido atualizado' : 'Pedido salvo');
    });
  });
}

/* ---------- 🎁 presente: não cobrar a pessoa ---------- */
function presentear(id) {
  const p = get('pedidos', id); if (!p) return;
  _pagos = null;
  const its = (p.itens || []).map((i, k) => ({ k, nome: nomeSabor(i), qtd: i.qtd || 0, preco: i.preco || 0, ja: p.presente ? (i.qtd || 0) : Math.min(i.qtd || 0, i.presente || 0) })).filter(i => i.qtd > 0);
  const linha = i => `<div class="pres-row" data-k="${i.k}"><span><b>${esc(i.nome)}</b><small>${i.qtd} no pedido · ${brl(i.preco)} cada</small></span>
    <div class="stepper"><button type="button" data-pstep="-1" aria-label="Menos">−</button><input inputmode="numeric" value="${i.ja}" data-max="${i.qtd}" aria-label="Bolos de presente de ${esc(i.nome)}"><button type="button" data-pstep="1" aria-label="Mais">+</button></div></div>`;
  abrirFolha('🎁 Dar de presente', `<form class="f" id="fPres">
    <p class="sub">Escolha quantos bolos de cada sabor são presente para <b>${esc(nomeCliente(p))}</b>. A venda continua registrada; só não cobra a parte do presente.</p>
    <div class="chips"><button type="button" class="chip" id="presTudo">🎁 Tudo</button><button type="button" class="chip" id="presNada">Nada</button></div>
    <div class="stack">${its.map(linha).join('')}</div>
    ${p.taxa ? `<label class="check"><input type="checkbox" name="taxa" ${p.presente || p.presenteTaxa ? 'checked' : ''}> A entrega (${brl(p.taxa)}) também é presente</label>` : ''}
    <div class="totalbox"><span>Fica para pagar</span><b id="presResto"></b></div>
    <p class="hint" id="presInfo"></p>
    <div class="form-actions"><button class="btn primary block">🎁 Confirmar presente</button></div></form>`, root => {
    const f = $('#fPres', root), ins = $$('.pres-row input', root);
    const lim = x => Math.max(0, Math.min(Number(x.dataset.max), parseInt(x.value, 10) || 0));
    const conta = () => {
      const val = ins.reduce((s, x, n) => s + lim(x) * its[n].preco, 0) + (f.taxa && f.taxa.checked ? p.taxa : 0);
      const tudo = ins.every(x => lim(x) === Number(x.dataset.max)) && (!f.taxa || f.taxa.checked);
      const venda = tudo ? Math.min(totalCheio(p), pago(p)) : Math.max(0, totalCheio(p) - val);
      $('#presResto', root).textContent = brl(Math.max(0, venda - pago(p)));
      $('#presInfo', root).textContent = `Presente: ${brl(Math.max(0, totalCheio(p) - venda))}${pago(p) ? ' · já pago: ' + brl(pago(p)) : ''} · a venda fica com ${brl(venda)}.`;
      return tudo;
    };
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-pstep]'); if (!b) return;
      const x = b.parentElement.querySelector('input');
      x.value = Math.max(0, Math.min(Number(x.dataset.max), (parseInt(x.value, 10) || 0) + Number(b.dataset.pstep)));
      conta();
    });
    $('#presTudo', root).addEventListener('click', () => { ins.forEach(x => { x.value = x.dataset.max; }); if (f.taxa) f.taxa.checked = true; conta(); });
    $('#presNada', root).addEventListener('click', () => { ins.forEach(x => { x.value = 0; }); if (f.taxa) f.taxa.checked = false; conta(); });
    f.addEventListener('input', conta); conta();
    f.addEventListener('submit', e => {
      e.preventDefault();
      const antes = JSON.parse(JSON.stringify(p)), tudo = conta();
      ins.forEach((x, n) => { const it = p.itens[its[n].k], v = lim(x); if (v && !tudo) it.presente = v; else delete it.presente; });
      if (tudo) { p.presente = true; delete p.presenteTaxa; } else { delete p.presente; if (f.taxa && f.taxa.checked) p.presenteTaxa = true; else delete p.presenteTaxa; }
      put('pedidos', p); _pagos = null; fecharFolha();
      const voltar = () => { delete p.presente; delete p.presenteTaxa; put('pedidos', Object.assign(p, antes)); _pagos = null; render(); };
      toast(temPresente(p) ? '🎁 Presente registrado' : 'Sem presente neste pedido', ['Desfazer', voltar]);
      render();
    });
  });
}

/* ---------- entrada (receita financeira) ---------- */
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
    <div class="form-actions"><button class="btn primary block">${orig ? 'Salvar' : 'Registrar entrada'}</button>${orig ? btnExcluir() : ''}
      ${!orig ? `<button type="button" class="btn block" id="rPresente" ${r.pedidoId ? '' : 'hidden'}>🎁 Foi presente (não cobrar)</button>` : ''}</div></form>`;
  abrirFolha(orig ? 'Entrada' : 'Registrar pagamento', html, root => {
    const f = $('#fRec', root), bPres = $('#rPresente', root);
    if (bPres) {
      f.pedidoId.addEventListener('change', () => { bPres.hidden = !f.pedidoId.value; });
      bPres.addEventListener('click', () => { const id = f.pedidoId.value; fecharFolha(); presentear(id); });
    }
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

/* ---------- compra com vários produtos ---------- */
function linhaHist(x) {
  return `<div class="hist-row"><span><b>${dataCurta(x.data)}</b> · ${esc(x.local || 'sem local')}</span><span class="num">${esc(fmtQtd(x.qtd, 'unidade'))} ${esc(x.unidade)} · ${brl(x.valor)} <small>(${brl(x.unit)}/${esc(x.unidade)})</small></span></div>`;
}
function formCompra(id, preset) {
  const orig = get('compras', id);
  const c = orig ? JSON.parse(JSON.stringify(normCompra(orig))) : Object.assign({ data: hoje(), local: '', categoria: 'Ingredientes', itens: [{ produto: '', qtd: 1, unidade: 'un', valor: 0 }] }, preset || {});
  c.itens.forEach(i => { if (i.unidade && !UNID_COMPRA.includes(i.unidade) && unidN(i.unidade) === 'un') i.unidade = 'un'; });
  const prods = Object.values(historicoProdutos()).map(p => p.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const locais = Array.from(new Set(list('compras').map(x => normCompra(x).local).filter(Boolean))).sort();
  const itemRow = it => `<div class="cp-row"${it.emb ? ` data-embq="${esc(it.emb.qtd)}" data-embu="${esc(it.emb.unidade)}"` : ''}>
      <div class="cp-top"><input name="produto" list="dl-prod" placeholder="Produto (ex.: Leite condensado)" value="${esc(it.produto)}" autocomplete="off" aria-label="Produto">
      <button type="button" class="rm" data-rm aria-label="Remover produto">${I.x}</button></div>
      <div class="cp-sub"><input name="qtd" inputmode="decimal" value="${esc(fmtQtd(it.qtd, 'unidade') || '1')}" aria-label="Quantidade">
        <select name="unidade" aria-label="Unidade">${opts(UNID_COMPRA.includes(it.unidade) ? UNID_COMPRA : [it.unidade, ...UNID_COMPRA], it.unidade)}</select>
        <div class="money"><input name="valor" inputmode="decimal" placeholder="Valor pago" value="${moneyVal(it.valor)}" aria-label="Valor pago no produto"></div></div>
      <div class="cp-hint"></div><div class="cp-conv" hidden></div><div class="cp-hist" hidden></div></div>`;
  const html = `<form class="f" id="fComp">
    <div class="grid2">${fld('c-data', 'Data', inp('c-data', 'data', c.data, 'type="date"'))}${fld('c-cat', 'Categoria', sel('c-cat', 'categoria', CAT_COMPRA, c.categoria))}</div>
    ${fld('c-local', 'Onde comprou', inp('c-local', 'local', c.local, 'list="dl-local" placeholder="Ex.: Atacadão" autocomplete="off"'))}
    <datalist id="dl-local">${locais.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="dl-prod">${prods.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <div class="fld"><span class="lbl">Produtos (quantidade, unidade e valor pago)</span><div class="items" id="cpItens">${c.itens.map(itemRow).join('')}</div>
      <button type="button" class="btn soft" id="addProd">${I.plus}Adicionar produto</button></div>
    <div class="totalbox"><span>Total da compra</span><b id="cTotal">R$ 0,00</b></div>
    <label class="check"><input type="checkbox" name="darEntrada" ${!orig || (orig.estoqueAplicado || []).length ? 'checked' : ''}> Dar entrada no estoque</label>
    <div class="form-actions"><button class="btn primary block">${orig ? 'Salvar' : 'Registrar compra'}</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? 'Compra' : 'Nova compra', html, root => {
    const f = $('#fComp', root), box = $('#cpItens', root);
    const ler = r => Object.assign({ produto: $('[name=produto]', r).value.trim(), qtd: parseQtd($('[name=qtd]', r).value) || 1, unidade: $('[name=unidade]', r).value, valor: parseMoney($('[name=valor]', r).value) },
      r.dataset.embq ? { emb: { qtd: Number(r.dataset.embq), unidade: r.dataset.embu } } : {});
    const dica = r => {
      const it = ler(r), h = it.produto ? historicoDe(it.produto, orig && orig.id) : [];
      let t = '';
      if (it.valor) t += `<span>${brl(precoUnit(it))} por ${esc(it.unidade)}</span>`;
      const pi = it.produto && precoIdeal(it.produto);
      if (pi) {
        const est0 = itemPorNome(it.produto), fx = est0 ? converterCompra(1, it.unidade, est0) : (it.unidade === pi.unidade ? 1 : null), fi = est0 ? converterCompra(1, pi.unidade, est0) : 1;
        const meu = it.valor && fx && fi ? Math.round(precoUnit(it) / fx * fi) : null, dif = meu != null ? meu - pi.valor : 0;
        t += `<span><button type="button" class="ideal-chip" data-hist>${I.hist}Ideal ${brl(pi.valor)}/${esc(pi.unidade)}</button>${meu != null ? (dif > 0 ? ` <em class="down">${brl(dif)} acima do ideal</em>` : ' <em class="up">no preço ideal ou abaixo</em>') : ''}</span>`;
      }
      if (h.length) {
        const u = h[0], dif = it.valor && u.unidade === it.unidade ? precoUnit(it) - u.unit : 0;
        t += `<span>Última vez: <b>${brl(u.unit)}/${esc(u.unidade)}</b> em ${esc(u.local || '—')} (${dataCurta(u.data)})${dif ? ` <em class="${dif > 0 ? 'down' : 'up'}">${dif > 0 ? 'mais caro' : 'mais barato'} ${brl(Math.abs(dif))}</em>` : ''}</span>
          <button type="button" class="link" data-hist>${I.hist} Ver histórico de compras (${h.length})</button>`;
      } else if (it.produto) t += `<span class="muted">Primeira compra deste produto</span>`;
      // tamanho da embalagem: pergunta quando o estoque usa outra medida
      const est = it.produto ? itemPorNome(it.produto) : null, cv = $('.cp-conv', r);
      const entra = est ? converterCompra(it.qtd, it.unidade, est) : null;
      const rp = est && entra != null && rendimento(est);
      if (rp) t += `<span>Entra no estoque: <b>${esc(qtdEst(arred(entra), est.unidade))}</b> de ${esc(est.nome)} ${esc(rp.como)}</span>`;
      if (est && entra == null) {
        const chave = est.id + '|' + it.unidade;
        if (cv.dataset.k !== chave) {
          cv.dataset.k = chave;
          const fe = it.emb ? fatorDireto(it.emb.unidade, est.unidade) : null, pre = fe ? fmtQtd(it.emb.qtd * fe, 'g') : '';
          cv.innerHTML = `<span>Quanto tem <b>1 ${esc(it.unidade)}</b> de ${esc(est.nome)}?</span><div class="cp-conv-in"><input name="convq" inputmode="decimal" placeholder="Ex.: 500" value="${esc(pre)}" aria-label="Tamanho da embalagem"><b>${esc(est.unidade)}</b></div><small>${pre ? 'Valor lido da nota. Confira antes de salvar.' : 'O estoque é controlado em ' + esc(est.unidade) + '. Respondendo uma vez, o app guarda e não pergunta mais.'}</small>`;
        }
        cv.hidden = false;
        const q = parseQtd($('[name=convq]', cv).value);
        if (q) t += `<span class="up">Entra no estoque: ${esc(qtdEst(it.qtd * q, est.unidade))}${it.valor ? ` · ${brl(it.valor / (it.qtd * q) * (['g', 'ml'].includes(est.unidade) ? 100 : 1))} ${['g', 'ml'].includes(est.unidade) ? 'a cada 100 ' + esc(est.unidade) : 'por ' + esc(est.unidade)}` : ''}</span>`;
      } else {
        cv.hidden = true; cv.dataset.k = '';
        if (est && entra != null && unidN(it.unidade) !== est.unidade) t += `<span class="up">Entra no estoque: ${esc(qtdEst(entra, est.unidade))}</span>`;
      }
      const hintEl = $('.cp-hint', r);
      if (hintEl._t !== t) { hintEl.innerHTML = t; hintEl._t = t; }
      const hb = $('.cp-hist', r); if (!hb.hidden) hb.innerHTML = h.map(linhaHist).join('');
    };
    const total = () => { $('#cTotal', root).textContent = brl($$('.cp-row', box).reduce((s, r) => s + ler(r).valor, 0)); };
    box.addEventListener('input', e => { const r = e.target.closest('.cp-row'); if (r) dica(r); total(); });
    box.addEventListener('change', e => { const r = e.target.closest('.cp-row'); if (r) dica(r); });
    box.addEventListener('click', e => {
      const r = e.target.closest('.cp-row'); if (!r) return;
      if (e.target.closest('[data-rm]') && $$('.cp-row', box).length > 1) { r.remove(); total(); return; }
      if (e.target.closest('[data-hist]')) { const hb = $('.cp-hist', r); hb.hidden = !hb.hidden; dica(r); }
    });
    $('#addProd', root).addEventListener('click', () => { box.insertAdjacentHTML('beforeend', itemRow({ produto: '', qtd: 1, unidade: 'un', valor: 0 })); $$('.cp-row [name=produto]', box).pop().focus(); });
    $$('.cp-row', box).forEach(dica); total();
    ligarExcluir(root, () => { aplicarCompraEstoque(orig, false); apagar('compras', orig.id); fecharFolha(); toast('Compra excluída'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const its = $$('.cp-row', box).map(ler).filter(i => i.produto);
      if (!its.length) { toast('Digite pelo menos um produto'); return; }
      if (its.some(i => !i.valor)) { toast('Coloque o valor pago em cada produto'); return; }
      const novasConv = [];
      for (const r of $$('.cp-row', box)) {
        const cv = $('.cp-conv', r); if (cv.hidden) continue;
        const it = ler(r), est = itemPorNome(it.produto), q = parseQtd(($('[name=convq]', cv) || {}).value);
        if (!est) continue;
        if (!q) { if (f.darEntrada.checked) { toast(`Diga quanto tem 1 ${it.unidade} de ${est.nome}`); $('[name=convq]', cv).focus(); return; } continue; }
        novasConv.push([est, { medida: it.unidade, qtd: q, unidade: est.unidade }]);
      }
      novasConv.forEach(([est, c]) => put('estoque', Object.assign(est, { conv: (est.conv || []).filter(x => x.medida !== c.medida).concat(c) })));
      const rec = Object.assign(orig || {}, { data: f.data.value || hoje(), local: f.local.value.trim(), categoria: f.categoria.value, itens: its, valor: its.reduce((s, i) => s + i.valor, 0) });
      delete rec.item; delete rec.quantidade; delete rec.fornecedor; delete rec.limparLista; delete rec.manualIds;
      if (!rec.id) rec.id = uid();
      aplicarCompraEstoque(rec, f.darEntrada.checked);
      put('compras', rec);
      if (preset && preset.limparLista) LS.set(K_LISTA, {});
      if (preset && (preset.manualIds || []).length) { const aj = ajustes(); put('ajustes', Object.assign(aj, { listaManual: (aj.listaManual || []).filter(x => !preset.manualIds.includes(x.id)) })); }
      fecharFolha(); toast(f.darEntrada.checked ? 'Compra registrada e estoque atualizado' : 'Compra registrada'); render();
    });
  });
}
function verHistoricoProduto(chave) {
  const p = historicoProdutos()[chave]; if (!p) return;
  const cs = p.compras, u = cs[0];
  const menor = cs.reduce((m, x) => x.unit < m.unit ? x : m, u), media = Math.round(cs.reduce((s, x) => s + x.unit, 0) / cs.length);
  abrirFolha(p.nome, `<div class="kpis">
      <div class="kpi"><span class="l">Último preço</span><span class="n">${brl(u.unit)}</span><span class="d">por ${esc(u.unidade)} · ${esc(u.local || '—')}</span></div>
      <div class="kpi"><span class="l">Menor preço</span><span class="n">${brl(menor.unit)}</span><span class="d">${esc(menor.local || '—')} · ${dataCurta(menor.data)}</span></div>
      <div class="kpi"><span class="l">Preço médio</span><span class="n">${brl(media)}</span><span class="d">${cs.length} ${cs.length === 1 ? 'compra' : 'compras'}</span></div></div>
    <div class="sec"><div class="sec-h"><h2>Histórico de compras</h2></div>
    <div class="list">${cs.map(x => `<button class="row" data-act="edit-compra" data-id="${x.compraId}"><span class="main"><span class="t">${dataCurta(x.data)} · ${esc(x.local || 'local não informado')}</span>
      <span class="s">${esc(fmtQtd(x.qtd, 'unidade'))} ${esc(x.unidade)} · ${brl(x.unit)} por ${esc(x.unidade)}</span></span><span class="end"><span class="v">${brl(x.valor)}</span></span></button>`).join('')}</div></div>`);
}

/* ---------- cliente ---------- */
function formCliente(id) {
  const orig = get('clientes', id);
  const c = orig ? Object.assign({}, orig) : {};
  const html = `<form class="f" id="fCli">
    ${fld('cl-nome', 'Nome', inp('cl-nome', 'nome', c.nome, 'autocomplete="off" autocapitalize="words"'))}
    ${fld('cl-wa', 'WhatsApp', inp('cl-wa', 'whatsapp', c.whatsapp, 'inputmode="tel" placeholder="(11) 90000-0000"'))}
    ${fld('cl-end', 'Endereço', inp('cl-end', 'endereco', c.endereco, 'placeholder="Opcional"'))}
    ${fld('cl-obs', 'Observações', `<textarea id="cl-obs" name="obs" placeholder="Preferências, alergias, aniversário…">${esc(c.obs || '')}</textarea>`)}
    <div class="form-actions"><button class="btn primary block">Salvar</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? 'Editar cliente' : 'Nova cliente', html, root => {
    const f = $('#fCli', root);
    ligarExcluir(root, () => { apagar('clientes', orig.id); fecharFolha(); toast('Cliente excluída'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      if (!f.nome.value.trim()) { toast('Digite o nome'); f.nome.focus(); return; }
      put('clientes', Object.assign(orig || {}, { nome: f.nome.value.trim(), whatsapp: f.whatsapp.value.trim(), endereco: f.endereco.value.trim(), obs: f.obs.value.trim() }));
      fecharFolha(); toast('Cliente salva'); render();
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

/* ---------- sabor com foto ---------- */
async function lerFoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = err; i.src = url; });
    const max = 720, sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * sc), h = Math.round(img.naturalHeight * sc);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(img, 0, 0, w, h);
    return cv.toDataURL('image/jpeg', 0.72);
  } finally { URL.revokeObjectURL(url); }
}
const FOTO_VAZIA = `<span>${I.camera}<b>Adicionar foto</b><small>Tire uma foto ou escolha da galeria</small></span>`;
function compRow(c) {
  const fichas = list('fichas').sort(byNome), est = list('estoque').sort(byNome);
  const v = c.tipo === 'ficha' ? 'f:' + c.fichaId : c.estoqueId ? 'e:' + c.estoqueId : '';
  const f = c.tipo === 'ficha' && get('fichas', c.fichaId);
  return `<div class="comp-row"><select name="cref" aria-label="Receita ou item"><option value="">Escolha…</option>
      ${fichas.length ? `<optgroup label="Receitas">${fichas.map(x => `<option value="f:${x.id}" ${v === 'f:' + x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</optgroup>` : ''}
      ${est.length ? `<optgroup label="Estoque">${est.map(x => `<option value="e:${x.id}" ${v === 'e:' + x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</optgroup>` : ''}</select>
    <button type="button" class="rm" data-rm aria-label="Remover">${I.x}</button>
    <div class="comp-sub" data-tipo="${c.tipo === 'ficha' ? 'ficha' : 'item'}">
      <span class="ficha-q"><span>Rende</span><input name="cpotes" inputmode="text" value="${esc(c.potes ? fmtQtd(c.potes, 'unidade') : '')}" placeholder="${f && f.rendimento ? fmtQtd(f.rendimento, 'unidade') : '?'}" aria-label="Potes por receita"><span>potes</span></span>
      <span class="item-q"><input name="cqtd" inputmode="decimal" value="${esc(c.qtd ? fmtQtd(c.qtd, 'g') : '1')}" aria-label="Quantidade por pote"><select name="cun" aria-label="Unidade">${opts([...UNID_ESTOQUE, 'xícara', 'colher de sopa', 'colher de chá'], c.unidade || 'un')}</select><span>por pote</span></span>
    </div></div>`;
}
function formSabor(id) {
  const orig = get('sabores', id);
  const s = orig ? Object.assign({}, orig) : { ativo: true };
  const ficha = orig && fichaDoSabor(orig.id);
  const html = `<form class="f" id="fSab">
    <div class="photo-pick"><label for="sb-foto" id="sbFotoBox">${s.foto ? `<img src="${s.foto}" alt="Foto do sabor">` : FOTO_VAZIA}</label>
      <input type="file" id="sb-foto" accept="image/*" hidden>
      <button type="button" class="link" id="sbFotoRm" ${s.foto ? '' : 'hidden'}>Remover foto</button></div>
    ${fld('sb-nome', 'Nome do sabor', inp('sb-nome', 'nome', s.nome, 'placeholder="Ex.: Ninho com Nutella" autocomplete="off"'))}
    ${fld('sb-desc', 'Descrição', `<textarea id="sb-desc" name="descricao" rows="2" placeholder="Ex.: Massa de chocolate, creme de Ninho e Nutella">${esc(s.descricao || '')}</textarea>`, 'Aparece no cardápio do link de pedidos.')}
    <div class="grid2">${fld('sb-preco', 'Preço de venda', moneyInp('sb-preco', 'preco', s.preco))}${fld('sb-custo', 'Custo por pote', moneyInp('sb-custo', 'custo', s.custo), 'Ingredientes + pote + colher')}</div>
    <div class="fld"><span class="lbl">Do que é feito cada pote (para o custo real)</span><div class="items" id="sbComp">${(s.composicao || []).map(compRow).join('')}</div>
      <button type="button" class="btn soft" id="addComp">${I.plus}Adicionar receita ou item</button>
      <span class="hint">Coloque a <b>massa</b> e o <b>recheio</b> com quantos potes rendem (pode ser uma faixa, como <b>15 a 20</b>), e o que vai <b>só neste sabor</b>: cobertura (30 g de coco, 20 g de Nutella, 1/8 de abacaxi), pote, colher e etiqueta. O app soma pelo último preço pago.</span></div>
    <div class="lucro-box" id="sbLucro"></div>
    <label class="check"><input type="checkbox" name="ativo" ${s.ativo !== false ? 'checked' : ''}> Está no cardápio</label>
    ${orig ? `<div class="note"><div>${ficha ? `Receita: <b>${esc(ficha.nome)}</b>. <button type="button" class="link" data-act="ver-ficha" data-id="${ficha.id}">Abrir receita</button>` : `Sem receita ligada. <button type="button" class="link" data-act="nova-ficha" data-id="${orig.id}">Cadastrar receita</button>`}</div></div>` : ''}
    <div class="form-actions"><button class="btn primary block">Salvar sabor</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? 'Editar sabor' : 'Novo sabor', html, root => {
    const f = $('#fSab', root);
    let foto = s.foto || '';
    const box = $('#sbFotoBox', root), rmF = $('#sbFotoRm', root);
    $('#sb-foto', root).addEventListener('change', async e => {
      const file = e.target.files[0]; if (!file) return;
      box.innerHTML = '<span><b>Carregando foto…</b></span>';
      try { foto = await lerFoto(file); box.innerHTML = `<img src="${foto}" alt="Foto do sabor">`; rmF.hidden = false; }
      catch (err) { toast('Não foi possível abrir essa foto'); box.innerHTML = FOTO_VAZIA; }
    });
    rmF.addEventListener('click', () => { foto = ''; box.innerHTML = FOTO_VAZIA; rmF.hidden = true; });
    const comp = $('#sbComp', root);
    const lerComp = () => $$('.comp-row', comp).map(r => {
      const v = $('[name=cref]', r).value; if (!v) return null;
      return v[0] === 'f' ? { tipo: 'ficha', fichaId: v.slice(2), potes: parseFaixa($('[name=cpotes]', r).value) } : { tipo: 'item', estoqueId: v.slice(2), qtd: parseQtd($('[name=cqtd]', r).value), unidade: $('[name=cun]', r).value };
    }).filter(Boolean);
    comp.addEventListener('change', e => {
      if (e.target.name !== 'cref') return;
      const sub = e.target.closest('.comp-row').querySelector('.comp-sub'), v = e.target.value;
      sub.dataset.tipo = v[0] === 'f' ? 'ficha' : 'item';
      if (v[0] === 'e') { const it = get('estoque', v.slice(2)); if (it) sub.querySelector('[name=cun]').value = it.unidade; }
      if (v[0] === 'f') { const fi = get('fichas', v.slice(2)); sub.querySelector('[name=cpotes]').placeholder = fi && fi.rendimento ? fmtQtd(fi.rendimento, 'unidade') : '?'; }
    });
    comp.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { b.parentElement.remove(); rc(); } });
    $('#addComp', root).addEventListener('click', () => { comp.insertAdjacentHTML('beforeend', compRow({ tipo: 'item', unidade: 'un', qtd: 1 })); });
    const rc = () => {
      const calc = custoSabor({ composicao: lerComp() });
      const usaCalc = calc && calc.valor > 0;
      const ind = rateioPote(), base = usaCalc ? calc.valor : parseMoney(f.custo.value);
      const p = parseMoney(f.preco.value), c = base + ind, l = p - c, sug = precoSugerido(c);
      $('#sbLucro', root).innerHTML = (usaCalc ? `<div class="kv"><span>Ingredientes e embalagem</span><b>${brl(calc.valor)}</b></div>${calc.semPreco.length ? `<span class="hint">Sem preço ainda: ${esc(Array.from(new Set(calc.semPreco)).join(', '))}</span>` : ''}` : '') +
        (ind ? `<div class="kv"><span>Gás, luz e gasolina <button type="button" class="link" data-act="ir-custos">ajustar</button></span><b>${brl(ind)}</b></div><div class="kv"><span><b>Custo real por pote</b></span><b>${brl(c)}</b></div>` : `<div class="kv"><span>Gás, luz e gasolina</span><button type="button" class="link" data-act="ir-custos">Calcular</button></div>`) +
        (sug ? `<div class="kv"><span>Preço sugerido (margem de ${custosCfg().margemAlvo}%)</span><b>${brl(sug)}</b></div>` : '') +
        `<div class="kv"><span>Lucro por pote</span><b class="${l < 0 ? 'down' : ''}">${brl(l)}</b></div>
        <div class="kv"><span>Margem (parte do preço que é lucro)</span><b>${pct(l, p)}%</b></div>
        <div class="kv"><span>Ganho sobre o custo</span><b>${c ? pct(l, c) + '%' : '—'}</b></div>`;
    };
    f.addEventListener('input', rc); f.addEventListener('change', rc); rc();
    ligarExcluir(root, () => { apagar('sabores', orig.id); fecharFolha(); toast('Sabor excluído'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      if (!f.nome.value.trim()) { toast('Digite o nome do sabor'); f.nome.focus(); return; }
      put('sabores', Object.assign(orig || {}, { nome: f.nome.value.trim(), descricao: f.descricao.value.trim(), foto, preco: parseMoney(f.preco.value), custo: parseMoney(f.custo.value), ativo: f.ativo.checked, composicao: lerComp() }));
      fecharFolha(); toast('Sabor salvo'); render();
    });
  });
}

/* ---------- caderno de receitas ---------- */
function formFicha(id, saborPreset) {
  const orig = get('fichas', id);
  const sab0 = get('sabores', saborPreset);
  const f0 = orig ? JSON.parse(JSON.stringify(orig)) : { nome: sab0 ? sab0.nome : '', saborId: sab0 ? sab0.id : '', rendimento: '', unidadeRend: 'potes', ingredientes: [{ qtd: '', unidade: 'xícara', nome: '' }], passos: [{ texto: '', min: '' }], obs: '' };
  if (!f0.ingredientes.length) f0.ingredientes = [{ qtd: '', unidade: 'xícara', nome: '' }];
  if (!f0.passos.length) f0.passos = [{ texto: '', min: '' }];
  const ingRow = i => `<div class="ing-row"><input name="iqtd" inputmode="text" placeholder="Qtd" value="${esc(i.qtd ? fmtQtd(i.qtd, i.unidade) : '')}" aria-label="Quantidade">
      <select name="iun" aria-label="Medida">${opts(UNID_RECEITA.includes(i.unidade) ? UNID_RECEITA : [i.unidade, ...UNID_RECEITA], i.unidade)}</select>
      <button type="button" class="rm" data-rm aria-label="Remover ingrediente">${I.x}</button>
      <input name="inome" list="dl-est-f" placeholder="Ingrediente ou embalagem" value="${esc(i.nome)}" aria-label="Ingrediente"></div>`;
  const passoRow = (p, k) => `<div class="passo-row"><span class="num-badge">${k + 1}</span>
      <textarea name="ptexto" rows="2" placeholder="O que fazer neste passo" aria-label="Passo">${esc(p.texto)}</textarea>
      <button type="button" class="rm" data-rm aria-label="Remover passo">${I.x}</button>
      <label class="min"><span>Timer</span><input name="pmin" inputmode="numeric" placeholder="—" value="${esc(p.min || '')}" aria-label="Minutos"><span>min</span></label></div>`;
  const html = `<form class="f" id="fFicha">
    ${fld('fi-nome', 'Nome da receita', inp('fi-nome', 'nome', f0.nome, 'placeholder="Ex.: Prestígio" autocomplete="off"'))}
    ${fld('fi-sab', 'Usada no sabor', sel('fi-sab', 'saborId', [['', 'Nenhum'], ...saboresOrdenados().map(s => [s.id, s.nome])], f0.saborId), 'Ligando a um sabor, o modo confeiteira sabe quantas receitas fazer.')}
    <div class="grid2">${fld('fi-rend', 'Rende', inp('fi-rend', 'rendimento', f0.rendimento ? fmtQtd(f0.rendimento, 'unidade') : '', 'inputmode="decimal" placeholder="Ex.: 10"'))}
      ${fld('fi-urend', 'Unidade', inp('fi-urend', 'unidadeRend', f0.unidadeRend || 'potes'))}</div>
    <datalist id="dl-est-f">${list('estoque').sort(byNome).map(x => `<option value="${esc(x.nome)}">`).join('')}</datalist>
    <div class="fld"><span class="lbl">Ingredientes e embalagens</span><div class="items" id="ings">${f0.ingredientes.map(ingRow).join('')}</div>
      <button type="button" class="btn soft" id="addIng">${I.plus}Adicionar ingrediente</button>
      <span class="hint">Aceita frações: 1/2, 1 1/2, 0,5. Use os nomes do estoque (aparecem como sugestão) para o app descontar e calcular o custo.</span></div>
    <div class="fld"><span class="lbl">Modo de preparo</span><div class="items" id="passos">${f0.passos.map(passoRow).join('')}</div>
      <button type="button" class="btn soft" id="addPasso">${I.plus}Adicionar passo</button>
      <span class="hint">Coloque minutos nos passos que precisam de tempo (forno, geladeira, ponto): o app mostra um timer.</span></div>
    ${fld('fi-obs', 'Dicas e observações', `<textarea id="fi-obs" name="obs" rows="3">${esc(f0.obs || '')}</textarea>`)}
    <div class="form-actions"><button class="btn primary block">Salvar receita</button>${orig ? btnExcluir() : ''}</div></form>`;
  abrirFolha(orig ? 'Editar receita' : 'Nova receita', html, root => {
    const f = $('#fFicha', root), ings = $('#ings', root), passos = $('#passos', root);
    const renumerar = () => $$('.num-badge', passos).forEach((b, k) => { b.textContent = k + 1; });
    [ings, passos].forEach(box => box.addEventListener('click', e => {
      const b = e.target.closest('[data-rm]'); if (!b) return;
      if (box.children.length > 1) { b.parentElement.remove(); renumerar(); }
    }));
    $('#addIng', root).addEventListener('click', () => { ings.insertAdjacentHTML('beforeend', ingRow({ qtd: '', unidade: 'xícara', nome: '' })); $$('[name=iqtd]', ings).pop().focus(); });
    $('#addPasso', root).addEventListener('click', () => { passos.insertAdjacentHTML('beforeend', passoRow({ texto: '', min: '' }, passos.children.length)); $$('[name=ptexto]', passos).pop().focus(); });
    f.saborId.addEventListener('change', () => { const s = get('sabores', f.saborId.value); if (s && !f.nome.value.trim()) f.nome.value = s.nome; });
    ligarExcluir(root, () => { apagar('fichas', orig.id); fecharFolha(); toast('Receita excluída'); render(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      if (!f.nome.value.trim()) { toast('Digite o nome da receita'); f.nome.focus(); return; }
      const ingredientes = $$('.ing-row', ings).map(r => ({ qtd: parseQtd($('[name=iqtd]', r).value), unidade: $('[name=iun]', r).value, nome: $('[name=inome]', r).value.trim() })).filter(i => i.nome);
      const ps = $$('.passo-row', passos).map(r => ({ texto: $('[name=ptexto]', r).value.trim(), min: parseInt($('[name=pmin]', r).value, 10) || 0 })).filter(p => p.texto);
      const saborId = f.saborId.value;
      if (saborId) list('fichas').filter(x => x.saborId === saborId && (!orig || x.id !== orig.id)).forEach(x => put('fichas', Object.assign(x, { saborId: '' })));
      const salvo = put('fichas', Object.assign(orig || {}, { nome: f.nome.value.trim(), saborId, rendimento: parseQtd(f.rendimento.value), unidadeRend: f.unidadeRend.value.trim() || 'potes', ingredientes, passos: ps, obs: f.obs.value.trim() }));
      fecharFolha(); toast('Receita salva'); render();
      if (!conf.ativo) verFicha(salvo.id);
    });
  });
}
function verFicha(id, vezes = 1) {
  const f = get('fichas', id); if (!f) return;
  const s = get('sabores', f.saborId);
  const corpo = v => `<div class="chips">${[0.5, 1, 2, 3, 4].map(x => `<button type="button" data-vezes="${x}" aria-pressed="${x === v}">${x === 0.5 ? '½ receita' : x + '×'}</button>`).join('')}</div>
    ${f.rendimento ? `<p class="sub">Rende ${fmtQtd(f.rendimento * v, 'unidade')} ${esc(f.unidadeRend || 'potes')}</p>` : ''}
    <div class="sec"><div class="sec-h"><h2>Ingredientes</h2>${(() => { const c = custoFicha(f); return c.total ? `<span class="eyebrow">custo ${brl(c.total * v)}</span>` : ''; })()}</div><div class="list">${(f.ingredientes || []).map(i => {
      const it = itemPorNome(i.nome), q = converter((i.qtd || 0) * v, i.unidade, it);
      const est = !it ? '<span class="pill warn">Fora do estoque</span>' : q == null ? '<span class="pill warn">Sem conversão</span>' : (it.qtd || 0) >= q ? `<span class="pill ok">Tem ${esc(qtdEst(it.qtd || 0, it.unidade))}</span>` : `<span class="pill bad">Tem ${esc(qtdEst(it.qtd || 0, it.unidade))}</span>`;
      return `<div class="row"><span class="main"><span class="t">${esc(i.nome)}</span>${i.unidade === 'a gosto' ? '' : est}</span><span class="end"><b class="num">${esc(qtdTexto((i.qtd || 0) * v, i.unidade))}</b></span></div>`;
    }).join('') || '<div class="row"><span class="s">Sem ingredientes ainda. Toque em Editar receita.</span></div>'}</div></div>
    <div class="sec"><div class="sec-h"><h2>Modo de preparo</h2></div><ol class="passos">${(f.passos || []).map(p => `<li>${esc(p.texto)}${p.min ? ` <span class="pill">${I.timer}${p.min} min</span>` : ''}</li>`).join('')}</ol></div>
    ${f.obs ? `<div class="note"><div><b>Dicas:</b> ${esc(f.obs)}</div></div>` : ''}
    <div class="form-actions"><button class="btn primary block" data-act="guia-ficha" data-id="${f.id}" data-v="${v}">${I.play}Fazer agora, passo a passo</button>
    <button class="btn block" data-act="edit-ficha" data-id="${f.id}">Editar receita</button></div>`;
  abrirFolha(f.nome, `${s ? `<div class="ficha-top">${thumb(s, 'thumb lg')}<span>Receita do sabor <b>${esc(s.nome)}</b></span></div>` : ''}<div id="fichaCorpo">${corpo(vezes)}</div>`, root => {
    root.addEventListener('click', e => { const b = e.target.closest('[data-vezes]'); if (b) $('#fichaCorpo', root).innerHTML = corpo(Number(b.dataset.vezes)); });
  });
}

/* ---------- meta ---------- */
function formMeta(m) {
  const meta = metaDo(m) || {};
  const ant = resumoMes(mesShift(m, -1));
  const html = `<form class="f" id="fMeta"><p class="sub">Meta de vendas de ${mesNome(m)}. Ela continua valendo nos próximos meses até você mudar.</p>
    ${fld('m-val', 'Vender quanto no mês', moneyInp('m-val', 'valor', meta.valor), ant.vendas ? `No mês passado: ${brl(ant.vendas)}` : '')}
    ${fld('m-pot', 'Quantos potes no mês', inp('m-pot', 'potes', meta.potes || '', 'inputmode="numeric" placeholder="Opcional"'), ant.nPotes ? `No mês passado: ${ant.nPotes} potes` : '')}
    <div class="form-actions"><button class="btn primary block">Salvar meta</button>${meta.valor || meta.potes ? '<button type="button" class="btn block danger" id="mRm">Remover meta</button>' : ''}</div></form>`;
  abrirFolha('Meta do mês', html, root => {
    const f = $('#fMeta', root);
    const salvar = v => { const a = ajustes(); const metas = Object.assign({}, a.metas || {}); metas[m] = v; put('ajustes', Object.assign(a, { metas })); fecharFolha(); render(); };
    const rm = $('#mRm', root); if (rm) rm.addEventListener('click', () => { salvar({ valor: 0, potes: 0 }); toast('Meta removida'); });
    f.addEventListener('submit', e => { e.preventDefault(); salvar({ valor: parseMoney(f.valor.value), potes: parseInt(f.potes.value, 10) || 0 }); toast('Meta salva'); });
  });
}

/* ================= cobrança: WhatsApp, Pix e Calendário ================= */
const MSG_COBRANCA = 'Oi, {nome}! Tudo bem? Passando para lembrar do pagamento do seu pedido de bolo de pote ({pedido}), entregue em {data}. O valor é {valor}.\n\nChave Pix: {pix}\n\nObrigada pela preferência!';
const MSG_LEMBRETE = 'Oi, {nome}! Tudo bem? Só um lembrete carinhoso: o pagamento do seu pedido ({pedido}) de {valor} vence {vence}.\n\nChave Pix: {pix}\n\nObrigada!';
function foneWa(f) { let d = soDigitos(f); if (d.length === 10 || d.length === 11) d = '55' + d; return d; }
function chavePixFormatada(a) {
  const k = String(a.pix || '').trim(); if (!k) return '';
  if (a.pixTipo === 'celular') { let d = soDigitos(k); if (d.length <= 11) d = '55' + d; return '+' + d; }
  if (a.pixTipo === 'cpf') return soDigitos(k);
  return k.toLowerCase();
}
function emv(idc, v) { v = String(v); return idc + pad(v.length) + v; }
function crc16(s) {
  let crc = 0xFFFF;
  for (let i = 0; i < s.length; i++) { crc ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF; }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
const limpaPix = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim();
function pixCopiaCola(valor, ref) {
  const a = ajustes(), chave = chavePixFormatada(a);
  if (!chave || !a.pixNome || !a.pixCidade) return '';
  const txid = (limpaPix(ref).replace(/\s/g, '') || '***').slice(0, 25);
  const p = emv('00', '01') + emv('26', emv('00', 'br.gov.bcb.pix') + emv('01', chave)) + emv('52', '0000') + emv('53', '986') +
    (valor > 0 ? emv('54', (valor / 100).toFixed(2)) : '') + emv('58', 'BR') + emv('59', limpaPix(a.pixNome).slice(0, 25)) + emv('60', limpaPix(a.pixCidade).slice(0, 15)) + emv('62', emv('05', txid)) + '6304';
  return p + crc16(p);
}
const refPix = p => 'BIA' + String(p.id).replace(/-/g, '').slice(0, 12).toUpperCase();
function mensagemCobranca(p) {
  const a = ajustes(), c = get('clientes', p.clienteId);
  const v = vencimento(p), d = diffDias(v || hoje(), hoje());
  let msg = (d > 0 ? (a.msgLembrete || MSG_LEMBRETE) : (a.msg || MSG_COBRANCA))
    .replace(/\{nome\}/g, (c?.nome || '').split(' ')[0])
    .replace(/\{valor\}/g, brl(saldo(p)))
    .replace(/\{pedido\}/g, resumoItens(p))
    .replace(/\{data\}/g, dataCurta(p.entrega))
    .replace(/\{vence\}/g, d === 0 ? 'hoje' : d === 1 ? 'amanhã' : v ? 'no dia ' + parseYmd(v).getDate() + '/' + pad(parseYmd(v).getMonth() + 1) : '')
    .replace(/\{pix\}/g, a.pix || '');
  if (!a.pix) msg = msg.replace(/\n*Chave Pix: *\n*/, '\n\n');
  const cc = pixCopiaCola(saldo(p), refPix(p));
  if (cc) msg += '\n\nPix copia e cola (já com o valor):\n' + cc;
  return msg;
}
function abrirWhatsApp(p) {
  const c = get('clientes', p.clienteId);
  const fone = c?.whatsapp ? foneWa(c.whatsapp) : '';
  window.open(`https://wa.me/${fone}?text=${encodeURIComponent(mensagemCobranca(p))}`, '_blank', 'noopener');
  put('pedidos', Object.assign(p, { ultimoAviso: hoje() }));
  setTimeout(() => { if ($('#sheet').hidden) render(); }, 400);
}
function mostrarPix(p) {
  const v = saldo(p), code = pixCopiaCola(v, refPix(p));
  if (!code) {
    abrirFolha('Pix', `<div class="empty">${I.pix}<b>Falta configurar o Pix</b><p>Preencha a chave, o nome do titular e a cidade para gerar o QR Code com o valor de cada pedido.</p>
      <button class="btn primary" data-act="ir-sub-folha" data-id="empresa">Configurar Pix</button></div>`);
    return;
  }
  let svg = '';
  try { const q = qrcode(0, 'M'); q.addData(code); q.make(); svg = q.createSvgTag({ cellSize: 6, margin: 3, scalable: true }); } catch (e) {}
  abrirFolha('Pix de ' + brl(v), `<div class="qr">${svg}</div>
    <p class="sub" style="text-align:center">${esc(nomeCliente(p))} · ${esc(resumoItens(p))}<br>A cliente lê o QR Code no app do banco e o valor já aparece preenchido.</p>
    <div class="copia mono" id="pixCode">${esc(code)}</div>
    <div class="form-actions"><button class="btn primary block" data-act="copiar" data-id="pixCode">${I.copy}Copiar Pix copia e cola</button>
    <button class="btn wa block" data-act="wa" data-id="${p.id}">${I.wa}Enviar cobrança no WhatsApp</button>
    <button class="btn soft block" data-act="receber" data-id="${p.id}">${I.check}Recebi o pagamento</button></div>`);
}
function copiarTexto(id) {
  const el = $('#' + id); if (!el) return;
  const t = el.textContent;
  const selecionar = () => { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Texto selecionado: toque em Copiar'); };
  try { navigator.clipboard.writeText(t).then(() => toast('Copiado!'), selecionar); } catch (e) { selecionar(); }
}
async function lembreteCalendario(p) {
  const v = vencimento(p) || hoje();
  const dia = diffDias(v, hoje()) < 0 ? hoje() : v;
  const d1 = dia.replace(/-/g, ''), d2 = addDias(dia, 1).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const escIcs = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const titulo = `Cobrar ${nomeCliente(p)} — ${brl(saldo(p))}`;
  const N = ajustes().diasAviso ?? 2;
  const alarmes = ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escIcs(titulo)}`, 'TRIGGER:PT9H', 'END:VALARM'];
  if (N > 0 && diffDias(dia, hoje()) > N) alarmes.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escIcs('Avisar ' + nomeCliente(p) + ' do pagamento')}`, `TRIGGER:-P${N}DT-9H`, 'END:VALARM');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bia Gourmet//Bia App//PT', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:cobranca-${p.id}@bia-app`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d1}`, `DTEND;VALUE=DATE:${d2}`,
    `SUMMARY:${escIcs(titulo)}`, `DESCRIPTION:${escIcs('Pedido: ' + resumoItens(p) + '\nEntrega: ' + dataCurta(p.entrega))}`,
    ...alarmes, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const nome = 'cobranca-' + d1 + '.ics';
  try {
    const file = new File([ics], nome, { type: 'text/calendar' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: titulo }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  const el = document.createElement('a'); el.href = url; el.download = nome; document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast('Abra o arquivo para adicionar ao Calendário');
}

/* ================= backup ================= */
async function exportar() {
  const dados = {}; TIPOS.forEach(t => { dados[t] = Object.values(db[t]); });
  const json = JSON.stringify({ app: 'bia-app', versao: VERSAO, gerado_em: nowIso(), dados });
  const nome = 'bia-app-backup-' + hoje() + '.json';
  cfg.ultimoBackup = nowIso(); saveCfg();
  try {
    const file = new File([json], nome, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Backup do Bia App' }); render(); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const el = document.createElement('a'); el.href = url; el.download = nome; document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  render();
}

/* ================= sincronização (Supabase) ================= */
const DEFAULT_SUPABASE = window.BIA_SUPABASE || { url: '', key: '' };
let syncando = false, syncErro = '', lojaErro = '', syncTimer = null;
function syncBadge() {
  if (!cfg.session) return '';
  const st = syncando ? 'busy' : syncErro ? 'err' : navigator.onLine === false ? '' : 'on';
  const txt = syncando ? 'Enviando' : syncErro ? 'Erro' : navigator.onLine === false ? 'Offline' : Object.keys(dirty).length ? 'Pendente' : 'Em dia';
  return `<button class="sync-dot ${st}" data-act="ir-sub" data-id="sync" aria-label="Sincronização: ${txt}"><i></i>${txt}</button>`;
}
function atualizarSyncBadge() { const b = $('.sync-dot'); if (b) b.outerHTML = syncBadge(); }
function userId() {
  try { const t = cfg.session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(t + '==='.slice((t.length + 3) % 4))).sub; } catch (e) { return ''; }
}
async function authFetch(path, body) {
  const res = await fetch(cfg.url + path, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = j.error_description || j.msg || j.message || ('Erro ' + res.status);
    throw new Error(/invalid login/i.test(m) ? 'E-mail ou senha incorretos.' : /email not confirmed/i.test(m) ? 'E-mail ainda não confirmado. No Supabase, crie o usuário com “Auto Confirm User”.' : m);
  }
  return j;
}
async function login(email, senha) {
  if (!cfg.url || !/^https:\/\//.test(cfg.url)) throw new Error('Confira o endereço do projeto (começa com https://).');
  if (!cfg.key) throw new Error('Cole a chave pública do projeto.');
  guardarSessao(await authFetch('/auth/v1/token?grant_type=password', { email, password: senha }));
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
    const tabela = (path.match(/^\/(\w+)/) || [])[1];
    if (res.status === 404 || /does not exist|Could not find the table/i.test(t)) throw new Error(`A tabela "${tabela}" não existe no Supabase. Rode o script supabase.sql de novo.`);
    throw new Error('Erro ' + res.status + ': ' + t.slice(0, 140));
  }
  const t = await res.text(); return t ? JSON.parse(t) : null;
}
function agendarSync(ms = 1500) { if (!cfg.session) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => sincronizar(), ms); }
async function sincronizar(avisar) {
  if (!cfg.session || syncando) return;
  if (navigator.onLine === false) { atualizarSyncBadge(); return; }
  syncando = true; atualizarSyncBadge();
  let mudou = false;
  try {
    const chaves = Object.keys(dirty);
    for (let i = 0; i < chaves.length; i += 100) {
      const lote = chaves.slice(i, i + 100), enviados = {};
      const rows = lote.map(k => {
        const [t, id] = k.split(':'); const r = db[t] && db[t][id]; if (!r) return null;
        enviados[k] = r.updated_at;
        return { id, tipo: t, dados: r, updated_at: r.updated_at, deleted: !!r.deleted };
      }).filter(Boolean);
      if (rows.length) await api('/registros?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
      lote.forEach(k => { const [t, id] = k.split(':'); if (!db[t] || !db[t][id] || db[t][id].updated_at === enviados[k]) delete dirty[k]; });
      persist();
    }
    let desde = cfg.lastPull ? new Date(Date.parse(cfg.lastPull) - 15000).toISOString() : '1970-01-01T00:00:00Z';
    for (let volta = 0; volta < 50; volta++) {
      const rows = await api(`/registros?select=id,tipo,dados,deleted,sincronizado_em&sincronizado_em=gt.${encodeURIComponent(desde)}&order=sincronizado_em.asc&limit=500`);
      rows.forEach(row => {
        if (!db[row.tipo]) db[row.tipo] = {};
        const loc = db[row.tipo][row.id], rem = Object.assign({}, row.dados, { deleted: !!row.deleted });
        if (!loc || Date.parse(rem.updated_at || 0) > Date.parse(loc.updated_at || 0)) { db[row.tipo][row.id] = rem; delete dirty[row.tipo + ':' + row.id]; mudou = true; }
      });
      if (rows.length) { desde = rows[rows.length - 1].sincronizado_em; cfg.lastPull = desde; }
      if (rows.length < 500) break;
    }
    cfg.ultimaSync = nowIso(); syncErro = ''; saveCfg(); persist();
    if (!cfg.seed512) { seedFabricacao512(); mudou = true; }
    if (!cfg.seed41) { seedItens41(); mudou = true; }
    if (!cfg.seed42) { seedItens42(); mudou = true; }
    if (!cfg.seed43) { seedItens43(); mudou = true; }
    if (!cfg.seed44) { seedItens44(); mudou = true; }
    if (!cfg.seed45) { seedEntrega45(); mudou = true; }
  } catch (e) {
    syncErro = e.message || 'Falha na sincronização';
  }
  if (!syncErro) {
    try {
      if (cfg.cardapioPendente) await publicarCardapio();
      for (const id of (cfg.onlinePend || []).slice()) { await marcarOnline(id); cfg.onlinePend = cfg.onlinePend.filter(x => x !== id); saveCfg(); }
      const antes = online.length;
      online = (await api('/pedidos_online?select=*&importado=eq.false&order=criado_em.asc&limit=100')) || [];
      online = online.filter(o => !(cfg.onlinePend || []).includes(o.id));
      LS.set(K_ONLINE, online);
      if (online.length !== antes) mudou = true;
      if (online.length > antes && cfg.avisouOnline !== online[online.length - 1].id) {
        cfg.avisouOnline = online[online.length - 1].id; saveCfg();
        try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) { /* sem vibrar */ }
        setTimeout(() => toast('🔔 Novo pedido pelo link!', ['Ver', () => { ui.tab = 'pedidos'; ui.sub = null; render(); }]), 300);
      }
      lojaErro = '';
    } catch (e) { lojaErro = e.message; }
  }
  syncando = false;
  if (avisar) toast(syncErro || 'Sincronizado');
  if ($('#sheet').hidden && (mudou || (ui.tab === 'mais' && ['sync', 'loja'].includes(ui.sub)))) render(); else atualizarSyncBadge();
}
/* regras de entrega que vão para o link (o ponto de saída vai arredondado, ~100 m, e sem o endereço escrito) */
function entregaPublica(e) {
  const c = BiaEntrega.config(e), r3 = n => n ? Math.round(n * 1000) / 1000 : null;
  return { lat: r3(c.lat), lon: r3(c.lon), cidade: c.cidade || '', gratis: c.gratis, base: c.base, porKm: c.porKm, porMin: c.porMin, minima: c.minima,
    descontoPorBolo: c.descontoPorBolo, gratisAPartir: c.gratisAPartir, retirada: !!c.retirada };
}
async function publicarCardapio() {
  const a = ajustes();
  const dados = {
    empresa: a.empresa, whatsapp: a.whatsapp || '', aberta: a.lojaAberta !== false, antecedencia: a.antecedencia ?? 1, recado: a.lojaMsg || '',
    dias: (a.diasEntrega || []).filter(d => d >= hoje()).sort(), entrega: entregaPublica(a.entrega),
    pix: chavePixFormatada(a) && a.pixNome && a.pixCidade ? { chave: chavePixFormatada(a), nome: a.pixNome, cidade: a.pixCidade } : null,
    sabores: saboresOrdenados().filter(s => s.ativo !== false && !s.demo).map(s => ({ id: s.id, nome: s.nome, preco: s.preco || 0, descricao: s.descricao || '', foto: s.foto || '' })),
    atualizado_em: nowIso()
  };
  await api('/cardapio?on_conflict=owner', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ owner: userId(), dados, atualizado_em: nowIso() }) });
  cfg.cardapioPendente = false; cfg.cardapioEm = nowIso(); saveCfg();
}
async function marcarOnline(id, recusado) {
  await api(`/pedidos_online?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ importado: true, recusado: !!recusado }) });
}
/* Aceitar pedido do link (como no iFood): escolhe o horário da entrega e manda a confirmação no WhatsApp da cliente */
function formAceitar(id) {
  const o = online.find(x => x.id === id); if (!o) return;
  const en = (o.itens || [])[0] && o.itens[0]._entrega, pg = en && en.pagamento, agora = pg && pg.quando === 'agora';
  const html = `<form class="f" id="fAceitar">
    <div class="note"><div><b>${esc(o.cliente_nome)}</b> · ${esc((o.itens || []).map(i => i.qtd + '× ' + i.nome).join(', '))}<br>
      Para ${o.entrega ? dataCurta(o.entrega) : 'data a combinar'} · total ${brl(totalOnline(o))}${en && en.endereco ? '<br>' + esc(en.endereco) : ''}</div></div>
    <div class="grid2">${fld('ac-de', 'Entrega a partir de', inp('ac-de', 'de', '14:00', 'type="time"'))}${fld('ac-ate', 'Até', inp('ac-ate', 'ate', '17:00', 'type="time"'))}</div>
    ${agora ? `<label class="check"><input type="checkbox" name="pago"> Já recebi o Pix de ${brl(totalOnline(o))} (confira no banco)</label>` : ''}
    ${o.cliente_whatsapp ? '<label class="check"><input type="checkbox" name="avisar" checked> Mandar a confirmação no WhatsApp da cliente</label>' : '<p class="hint">A cliente não deixou WhatsApp.</p>'}
    <div class="form-actions"><button class="btn primary block">${I.check}Aceitar pedido</button></div></form>`;
  abrirFolha('Aceitar pedido', html, root => {
    $('#fAceitar', root).addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target;
      const horario = f.de.value && f.ate.value ? f.de.value + ' às ' + f.ate.value : f.de.value || '';
      const avisar = f.avisar && f.avisar.checked, janela = avisar ? window.open('', '_blank') : null; // abre já (o iPhone só deixa abrir logo depois do toque)
      fecharFolha();
      const ped = await resolverOnline(id, true, { horario, pago: !!(f.pago && f.pago.checked) });
      if (avisar && ped) {
        const url = `https://wa.me/${foneWa(o.cliente_whatsapp)}?text=${encodeURIComponent(mensagemAceite(ped, o))}`;
        if (janela) janela.location.href = url; else window.open(url, '_blank', 'noopener');
      } else if (janela) janela.close();
    });
  });
}
function mensagemAceite(p, o) {
  const a = ajustes(), en = (o.itens || [])[0] && o.itens[0]._entrega, pg = en && en.pagamento, dt = p.entrega ? new Date(p.entrega + 'T12:00:00') : null;
  const SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const pagoJa = pagosMap()[p.id] > 0;
  return [`Oi, ${String(o.cliente_nome).split(' ')[0]}! 😊 Seu pedido na ${a.empresa || 'Bia Gourmet'} foi *aceito* ✅`, '',
    resumoItens(p),
    dt ? `🛵 Entrega: ${SEM[dt.getDay()]}, ${dataCurta(p.entrega)}${p.horario ? ', das ' + p.horario.replace(' às ', ' às ') : ''}` : '',
    en && en.endereco ? `📍 ${en.endereco}` : '',
    `💰 Total: ${brl(totalPedido(p))}${p.taxa ? ' (entrega ' + brl(p.taxa) + ')' : ''}`,
    pg ? (pg.quando === 'agora' ? (pagoJa ? 'Pix recebido, obrigada! 💖' : 'Assim que o Pix cair, a gente confirma por aqui.') : `Pagamento na entrega (${pg.forma.toLowerCase()}).`) : '',
    '', 'Obrigada pela preferência! 💖'].filter((x, i, l) => x !== '' || (l[i - 1] !== '' && i > 0)).join('\n');
}
function formRecusar(id) {
  const o = online.find(x => x.id === id); if (!o) return;
  abrirFolha('Recusar pedido', `<form class="f" id="fRecusar"><p class="sub">O pedido de <b>${esc(o.cliente_nome)}</b> sai da lista.</p>
    ${o.cliente_whatsapp ? '<label class="check"><input type="checkbox" name="avisar" checked> Avisar a cliente no WhatsApp</label>' : ''}
    <div class="form-actions"><button class="btn danger block">Recusar pedido</button></div></form>`, root => {
    $('#fRecusar', root).addEventListener('submit', e => {
      e.preventDefault(); const avisar = e.target.avisar && e.target.avisar.checked;
      const msg = `Oi, ${String(o.cliente_nome).split(' ')[0]}! Obrigada pelo pedido 💖 Infelizmente não vamos conseguir atender ${o.entrega ? 'para ' + dataCurta(o.entrega) : 'desta vez'}. Podemos combinar outro dia?`;
      if (avisar) window.open(`https://wa.me/${foneWa(o.cliente_whatsapp)}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
      fecharFolha(); resolverOnline(id, false);
    });
  });
}
async function resolverOnline(id, aceitar, extra = {}) {
  const o = online.find(x => x.id === id); if (!o) return;
  let novoPed = null;
  if (aceitar) {
    const tel = soDigitos(o.cliente_whatsapp);
    let cli = (tel.length >= 8 && list('clientes').find(c => soDigitos(c.whatsapp).slice(-8) === tel.slice(-8))) || list('clientes').find(c => norm(c.nome) === norm(o.cliente_nome));
    if (!cli) cli = put('clientes', { nome: String(o.cliente_nome).trim(), whatsapp: o.cliente_whatsapp || '' });
    else if (!cli.whatsapp && o.cliente_whatsapp) put('clientes', Object.assign(cli, { whatsapp: o.cliente_whatsapp }));
    const itens = (o.itens || []).map(i => { const s = get('sabores', i.saborId); return { saborId: s ? s.id : i.saborId, nome: s ? s.nome : i.nome, qtd: Math.max(1, parseInt(i.qtd, 10) || 1), preco: Number.isFinite(i.preco) ? i.preco : (s ? s.preco : 0), custo: s ? custoPote(s) : 0 }; });
    const en = (o.itens || [])[0] && o.itens[0]._entrega, taxa = en && Number.isFinite(en.taxa) ? Math.min(Math.max(0, Math.round(en.taxa)), 20000) : 0;
    if (en && en.endereco && !cli.endereco) put('clientes', Object.assign(cli, { endereco: String(en.endereco).slice(0, 200) }));
    const pg = en && en.pagamento;
    novoPed = put('pedidos', { clienteId: cli.id, itens, data: hoje(), entrega: o.entrega || addDias(hoje(), 1), horario: extra.horario || '', status: 'novo', obs: o.obs || '', origem: 'online', taxa, desconto: 0,
      pagamento: pg ? (pg.quando === 'agora' ? 'Pix antecipado' : 'Na entrega · ' + pg.forma) : '' });
    if (extra.pago) put('receitas', { data: hoje(), valor: totalPedido(novoPed), pedidoId: novoPed.id, forma: 'Pix', categoria: 'Pagamento de pedido' });
  }
  online = online.filter(x => x.id !== id); LS.set(K_ONLINE, online);
  try { await marcarOnline(id, !aceitar); } catch (e) { cfg.onlinePend = (cfg.onlinePend || []).concat(id); saveCfg(); }
  render();
  if (novoPed) toast('Pedido aceito', ['Abrir', () => formPedido(novoPed.id)]); else toast('Pedido recusado');
  return novoPed;
}

/* ================= dados de exemplo ================= */
function carregarExemplo() {
  const h = hoje(), D = n => addDias(h, n);
  const S = {}, C = {};
  [['Brigadeiro', 1200, 380, 'Massa de chocolate com brigadeiro cremoso'], ['Limão', 1200, 360, 'Massa branca, mousse de limão e raspas'], ['Prestígio', 1300, 430, 'Chocolate com creme de coco'],
    ['Morango com Ninho', 1400, 560, 'Creme de Ninho com morangos frescos'], ['Ninho com Nutella', 1500, 520, 'Creme de Ninho e Nutella'], ['Red Velvet', 1500, 610, 'Massa red velvet com cream cheese']]
    .forEach(([nome, preco, custo, descricao]) => { S[nome] = put('sabores', { nome, preco, custo, descricao, ativo: true, demo: true }); });
  [['Ana Ribeiro', '(11) 98765-4321'], ['Carla Mendes', '(11) 97654-3210'], ['Escritório Lumen', '(11) 3333-4444'], ['Júlia Santos', '(11) 96543-2109'], ['Marcos Oliveira', '(11) 95432-1098'], ['Patrícia Lima', '(11) 94321-0987'], ['Ana Paula Costa', '(11) 93210-9876']]
    .forEach(([nome, whatsapp]) => { C[nome] = put('clientes', { nome, whatsapp, demo: true }); });
  const it = (nome, qtd) => ({ saborId: S[nome].id, nome, qtd, preco: S[nome].preco, custo: S[nome].custo });
  const ped = (cli, itens, data, entrega, status, pagoN, venc, forma = 'Pix') => {
    const p = put('pedidos', { clienteId: C[cli].id, itens, data, entrega, status, vencimento: venc || '', taxa: 0, desconto: 0, demo: true });
    const t = totalPedido(p), v = pagoN === true ? t : pagoN || 0;
    if (v > 0) put('receitas', { data: entrega <= h ? entrega : data, valor: v, pedidoId: p.id, forma, categoria: 'Pagamento de pedido', demo: true });
    return p;
  };
  const nomes = Object.keys(C), sab = Object.keys(S);
  for (let k = 160; k > 12; k -= 4) {
    const itens = [it(sab[k % sab.length], 2 + (k % 5)), it(sab[(k + 2) % sab.length], 1 + (k % 3))];
    if (k % 3 === 0) itens.push(it(sab[(k + 4) % sab.length], 4));
    ped(nomes[k % nomes.length], itens, D(-k - 2), D(-k), 'entregue', true, '', k % 2 ? 'Pix' : 'Dinheiro');
  }
  ped('Ana Ribeiro', [it('Ninho com Nutella', 4), it('Brigadeiro', 2)], D(-12), D(-9), 'entregue', 0, D(-4));
  ped('Escritório Lumen', [it('Red Velvet', 10), it('Limão', 10), it('Prestígio', 10)], D(-8), D(-6), 'entregue', 20000, D(-1), 'Transferência');
  ped('Carla Mendes', [it('Morango com Ninho', 3)], D(-4), D(-2), 'entregue', 0, D(0));
  ped('Marcos Oliveira', [it('Brigadeiro', 6)], D(-3), D(-1), 'entregue', 0, D(2));
  ped('Júlia Santos', [it('Ninho com Nutella', 5), it('Prestígio', 3)], D(-1), D(0), 'pronto', 0, D(0));
  ped('Patrícia Lima', [it('Prestígio', 6), it('Limão', 2)], D(0), D(1), 'producao', true, '');
  ped('Ana Paula Costa', [it('Prestígio', 4), it('Brigadeiro', 4)], D(0), D(1), 'novo', 0, D(1));
  ped('Escritório Lumen', [it('Ninho com Nutella', 15), it('Brigadeiro', 15)], D(0), D(3), 'novo', 0, D(10));
  ped('Ana Ribeiro', [it('Morango com Ninho', 6), it('Prestígio', 2)], D(0), D(5), 'novo', 3000, D(5));
  const P = { lc: ['Leite condensado', 'lata', 790], cl: ['Creme de leite', 'caixa', 450], ninho: ['Leite Ninho 750g', 'lata', 3290], nut: ['Nutella 650g', 'pote', 3590],
    potes: ['Potes 250 ml com tampa', 'un', 48], col: ['Colheres descartáveis', 'pacote', 890], mor: ['Morango', 'bandeja', 790], choc: ['Chocolate em pó 50%', 'kg', 3990], coco: ['Coco ralado', 'pacote', 590] };
  const lojas = ['Atacadão', 'Assaí'];
  for (let k = 150; k >= 3; k -= 11) {
    const base = [['lc', 6], ['cl', 6], ['coco', 1]];
    if (k % 2) base.push(['ninho', 1]); else base.push(['choc', 1]);
    if (k % 3 === 0) base.push(['potes', 100], ['col', 2]);
    if (k % 4 === 0) base.push(['mor', 4]);
    const fator = 1 + ((k % 5) - 2) * 0.03;
    const itens = base.map(([key, q]) => { const [produto, unidade, preco] = P[key]; return { produto, unidade, qtd: q, valor: Math.round(preco * fator * q) }; });
    put('compras', { data: D(-k), local: lojas[k % 2], categoria: 'Ingredientes', itens, valor: itens.reduce((s, i) => s + i.valor, 0), demo: true });
  }
  put('compras', { data: D(-40), local: 'Ultragaz', categoria: 'Gás e energia', itens: [{ produto: 'Botijão de gás', unidade: 'un', qtd: 1, valor: 11000 }], valor: 11000, demo: true });
  put('receitas', { data: D(-20), valor: 6000, categoria: 'Venda avulsa', forma: 'Dinheiro', descricao: 'Feirinha do bairro', demo: true });
  put('fichas', {
    nome: 'Prestígio', saborId: S['Prestígio'].id, rendimento: 10, unidadeRend: 'potes', demo: true,
    ingredientes: [{ qtd: 2, unidade: 'lata', nome: 'Leite condensado' }, { qtd: 1, unidade: 'caixa', nome: 'Creme de leite' }, { qtd: 1, unidade: 'pacote', nome: 'Coco ralado' }, { qtd: 2, unidade: 'colher de sopa', nome: 'Manteiga' }, { qtd: 3, unidade: 'xícara', nome: 'Bolo de chocolate em cubos' }, { qtd: 0.5, unidade: 'xícara', nome: 'Calda de chocolate' }],
    passos: [{ texto: 'Leve ao fogo 1 lata de leite condensado, a manteiga e o coco ralado. Mexa sem parar até desgrudar do fundo.', min: 12 },
      { texto: 'Desligue e deixe o creme de coco esfriar.', min: 20 }, { texto: 'Leve ao fogo a outra lata de leite condensado com o creme de leite para o creme de chocolate.', min: 10 },
      { texto: 'Monte os potes: bolo, calda, creme de coco, bolo e creme de chocolate por cima.', min: 0 }, { texto: 'Tampe, etiquete e leve à geladeira.', min: 60 }],
    obs: 'O creme de coco fica no ponto quando aparece o fundo da panela.'
  });
  put('fichas', {
    nome: 'Brigadeiro', saborId: S['Brigadeiro'].id, rendimento: 12, unidadeRend: 'potes', demo: true,
    ingredientes: [{ qtd: 2, unidade: 'lata', nome: 'Leite condensado' }, { qtd: 1, unidade: 'caixa', nome: 'Creme de leite' }, { qtd: 4, unidade: 'colher de sopa', nome: 'Chocolate em pó 50%' }, { qtd: 1, unidade: 'colher de sopa', nome: 'Manteiga' }, { qtd: 3, unidade: 'xícara', nome: 'Bolo de chocolate em cubos' }],
    passos: [{ texto: 'Misture o leite condensado, o chocolate em pó e a manteiga na panela.', min: 0 }, { texto: 'Cozinhe em fogo baixo mexendo até engrossar.', min: 10 },
      { texto: 'Desligue, junte o creme de leite e misture bem.', min: 0 }, { texto: 'Monte os potes intercalando bolo e brigadeiro.', min: 0 }, { texto: 'Finalize com granulado e leve à geladeira.', min: 30 }]
  });
  const a = ajustes(); const metas = Object.assign({}, a.metas); metas[mesAtual()] = { valor: 300000, potes: 220 };
  put('ajustes', Object.assign(a, { metas }));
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
  if (acao) t.querySelector('button').onclick = () => { t.hidden = true; acao[1](); };
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, acao ? 8000 : 2600);
}

/* ================= eventos ================= */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  const naFolha = !!el.closest('#sheet');
  const depois = fn => { if (naFolha) { sheetOnClose = fn; fecharFolha(); } else fn(); };
  const P = () => get('pedidos', id);
  switch (act) {
    case 'tab': ui.tab = id; ui.sub = null; saveUi(); if (!$('#sheet').hidden) fecharFolha(); render(); window.scrollTo(0, 0); break;
    case 'ir-sub': ui.tab = 'mais'; ui.sub = id; render(); window.scrollTo(0, 0); break;
    case 'ir-sub-folha': depois(() => { ui.tab = 'mais'; ui.sub = id; conf.ativo = false; saveConf(); render(); window.scrollTo(0, 0); }); break;
    case 'voltar': ui.sub = null; render(); break;
    case 'fechar': fecharFolha(); break;
    case 'novo-pedido': depois(() => formPedido(null, id ? { clienteId: id } : {})); break;
    case 'edit-pedido': depois(() => formPedido(id)); break;
    case 'receber': { const p = P(); depois(() => formReceita(null, { pedidoId: id, valor: p ? saldo(p) : 0, categoria: 'Pagamento de pedido' })); break; }
    case 'presente': depois(() => presentear(id)); break;
    case 'desfazer-presente': { const p = P(); if (p) { delete p.presente; delete p.presenteTaxa; (p.itens || []).forEach(i => { delete i.presente; }); put('pedidos', p); _pagos = null; fecharFolha(); toast('Presente desfeito: o pedido voltou a ser cobrado'); render(); } break; }
    case 'wa': { const p = P(); if (p) abrirWhatsApp(p); break; }
    case 'pix': { const p = P(); if (p) depois(() => mostrarPix(p)); break; }
    case 'lembrete': { const p = P(); if (p) lembreteCalendario(p); break; }
    case 'copiar': copiarTexto(id); break;
    case 'novo-cliente': formCliente(); break;
    case 'edit-cliente': depois(() => formCliente(id)); break;
    case 'ver-cliente': verCliente(id); break;
    case 'novo-sabor': formSabor(); break;
    case 'edit-sabor': formSabor(id); break;
    case 'nova-compra': formCompra(null); break;
    case 'edit-compra': depois(() => formCompra(id)); break;
    case 'hist-prod': verHistoricoProduto(id); break;
    case 'nova-receita': formReceita(null, {}); break;
    case 'edit-receita': formReceita(id); break;
    case 'nova-ficha': depois(() => formFicha(null, id)); break;
    case 'edit-ficha': depois(() => formFicha(id)); break;
    case 'ver-ficha': depois(() => verFicha(id)); break;
    case 'guia-ficha': depois(() => iniciarGuia(id, Number(el.dataset.v) || 1, [])); break;
    case 'meta': depois(() => formMeta(id || mesAtual())); break;
    case 'mes': ui.mes = mesShift(ui.mes, Number(id)); if (ui.mes > mesAtual()) ui.mes = mesAtual(); render(); break;
    case 'fin-seg': ui.finSeg = id; saveUi(); render(); break;
    case 'ped-filtro': ui.pedFiltro = id; saveUi(); render(); break;
    case 'ped-sabor': if (ui.pedSabor) { ui.pedSabor = ''; render(); } else escolherSabor(); break;
    case 'ped-sabor-ok': ui.pedSabor = id; fecharFolha(); render(); break;
    case 'sync-agora': sincronizar(true); break;
    case 'logout': cfg.session = null; cfg.lastPull = null; syncErro = ''; saveCfg(); toast('Você saiu. Os dados continuam neste aparelho.'); render(); break;
    case 'export': exportar(); break;
    case 'demo-load': carregarExemplo(); render(); break;
    case 'demo-clear': apagarExemplo(); render(); break;
    case 'online-ok': formAceitar(id); break;
    case 'online-no': formRecusar(id); break;
    case 'conf-on': conf.ativo = true; saveConf(); render(); window.scrollTo(0, 0); break;
    case 'conf-off': conf.ativo = false; saveConf(); render(); window.scrollTo(0, 0); break;
    case 'conf-dia': { const s = new Set(conf.dias.filter(d => d !== '0000-00-00')); s.has(id) ? s.delete(id) : s.add(id); conf.dias = Array.from(s).sort(); if (!conf.dias.length) conf.dias = ['0000-00-00']; conf.excl = {}; saveConf(); render(); break; }
    case 'conf-preset': {
      const h = hoje();
      conf.dias = id === 'limpar' ? ['0000-00-00'] : id === 'hoje' ? [h] : id === 'amanha' ? [addDias(h, 1)] : Array.from({ length: Number(id) }, (_, i) => addDias(h, i));
      conf.excl = {}; saveConf(); render(); break;
    }
    case 'conf-atras': conf.atrasados = el.checked; saveConf(); render(); break;
    case 'conf-sabor': { if (!id) conf.sabores = []; else { const s = new Set(conf.sabores); s.has(id) ? s.delete(id) : s.add(id); conf.sabores = Array.from(s); } saveConf(); render(); break; }
    case 'conf-abrir': abertos.has(id) ? abertos.delete(id) : abertos.add(id); render(); break;
    case 'conf-excl': { if (el.checked) delete conf.excl[id]; else conf.excl[id] = true; saveConf(); render(); break; }
    case 'conf-vezes': { const g = planoProducao().grupos.find(x => x.sid === id); if (g) { conf.vezes[id] = Math.max(1, g.vezes + Number(el.dataset.v)); saveConf(); render(); } break; }
    case 'guia-start': {
      const g = planoProducao().grupos.find(x => x.sid === id); if (!g || !g.ficha) break;
      iniciarGuia(g.ficha.id, g.vezes, Array.from(new Set(g.linhas.filter(l => !conf.excl[l.p.id]).map(l => l.p.id)))); break;
    }
    case 'guia-check': conf.guia.checks[id] = el.checked; saveConf(); render(); break;
    case 'guia-nav': conf.guia.etapa = Math.max(0, conf.guia.etapa + Number(id)); conf.guia.timerFim = null; timerAvisado = false; saveConf(); render(); window.scrollTo(0, 0); break;
    case 'timer': {
      try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch (er) {}
      conf.guia.timerFim = Date.now() + Number(id) * 60000; timerAvisado = false; saveConf(); render(); break;
    }
    case 'timer-stop': conf.guia.timerFim = null; saveConf(); render(); break;
    case 'guia-fim': {
      const marcados = $$('[name=prontos]:checked').map(x => x.value);
      const g = conf.guia, fi = get('fichas', g.fichaId), bx = $('[name=baixar]');
      let baixa = null;
      if (fi && bx && bx.checked) baixa = baixarFicha(fi, g.vezes || 1, 'Receita ' + fi.nome);
      if (g.origem && g.origem.fabId) { const fb = get('fabricacoes', g.origem.fabId); if (fb && fb.itens[g.origem.k]) { fb.itens[g.origem.k].feito = true; if (fb.itens.every(r => r.feito)) fb.status = 'concluida'; put('fabricacoes', fb); } }
      marcados.forEach(pid => { const p = get('pedidos', pid); if (p && ['novo', 'producao'].includes(p.status)) put('pedidos', Object.assign(p, { status: 'pronto' })); });
      conf.guia = null; saveConf(); manterTelaAcesa(false); render(); window.scrollTo(0, 0);
      toast((marcados.length ? `${marcados.length} ${marcados.length === 1 ? 'pedido marcado' : 'pedidos marcados'} como pronto` : 'Receita concluída') + (baixa && baixa.ok ? ' · estoque atualizado' : ''));
      break;
    }
    case 'guia-sair': conf.guia = null; saveConf(); manterTelaAcesa(false); render(); window.scrollTo(0, 0); break;
  }
});
document.addEventListener('click', e => { if (e.target.id === 'sheetBg') fecharFolha(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) fecharFolha(); });
window.addEventListener('online', () => { atualizarSyncBadge(); agendarSync(300); });
window.addEventListener('offline', atualizarSyncBadge);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (ui._dia !== hoje()) { ui._dia = hoje(); if ($('#sheet').hidden) render(); }
    if (conf.guia) manterTelaAcesa(true);
    agendarSync(200);
  }
});
setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 60000);

/* ================= início ================= */
const VERSAO = '4.6.3';
function iniciar() {
  montarCasca();
  ui._dia = hoje();
  if (window.BIA_DEMO && !list('pedidos').length && !list('sabores').length) carregarExemplo();
  if (!cfg.session) { seedFabricacao512(); seedItens41(); seedItens42(); seedItens43(); seedItens44(); seedEntrega45(); }
  render();
  if (conf.guia) manterTelaAcesa(true);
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
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else setTimeout(iniciar, 0);
