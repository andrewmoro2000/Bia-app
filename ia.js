/* Bia App — assistente por texto ou voz.
   Comandos comuns são entendidos no próprio aparelho (sem custo).
   Com a função "assistente" ativa no Supabase, o Claude entende qualquer pedido e usa as mesmas ações. */
'use strict';

I.spark = sv('<path d="M12 3l1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9z"/><path d="M19 15l.8 2.1L22 18l-2.2.9L19 21l-.8-2.1L16 18l2.2-.9z"/>');
I.mic = sv('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>');
I.send = sv('<path d="M4 12 20 4l-6 16-2.5-6.5z"/><path d="M11.5 13.5 20 4"/>');

const iaEstado = { msgs: [], hist: [], gHist: [], pendente: null, ocupado: false, aberto: false, ouvindo: null };
const botaoAssistente = () => `<button class="assist-btn" data-act="assistente" aria-label="Abrir assistente">${I.spark}</button>`;

/* ================= utilidades de texto ================= */
const NUM_PALAVRA = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quinhentos: 500, mil: 1000 };
const UN_FALA = { lata: 'lata', latas: 'lata', caixa: 'caixa', caixas: 'caixa', caixinha: 'caixa', caixinhas: 'caixa', pacote: 'pacote', pacotes: 'pacote', pacotinho: 'pacote', pacotinhos: 'pacote', saco: 'pacote', sacos: 'pacote', quilo: 'kg', quilos: 'kg', kg: 'kg', kilo: 'kg', kilos: 'kg', grama: 'g', gramas: 'g', g: 'g', gr: 'g', litro: 'L', litros: 'L', l: 'L', ml: 'ml', mililitro: 'ml', mililitros: 'ml', unidade: 'un', unidades: 'un', un: 'un', pote: 'pote', potes: 'pote', duzia: 'dúzia', duzias: 'dúzia', bandeja: 'bandeja', bandejas: 'bandeja', rolo: 'rolo', rolos: 'rolo', fardo: 'fardo', fardos: 'fardo', vidro: 'pote', vidros: 'pote', barra: 'un', barras: 'un', garrafa: 'un', garrafas: 'un' };
function numerosPorExtenso(t) {
  t = t.replace(/\bmeio quilo\b/g, '0.5 kg').replace(/\bmeia duzia\b/g, '6 un').replace(/\b(\d+) e (meio|meia)\b/g, (m, n) => String(+n + 0.5))
    .replace(/\b(meio|meia)\s+(?=(quilo|kg|litro|pacote|lata|caixa|xicara|colher|grama|barra|pote|garrafa)s?\b)/g, '0.5 ');
  t = t.replace(/\b(vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa) e (um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove)\b/g, (m, a, b) => String(NUM_PALAVRA[a] + NUM_PALAVRA[b]));
  t = t.replace(/\b(cento|duzentos|trezentos|quinhentos) e (\w+)\b/g, (m, a, b) => NUM_PALAVRA[b] ? String(NUM_PALAVRA[a] + NUM_PALAVRA[b]) : m);
  return t.replace(/\b[a-z]+\b/g, w => NUM_PALAVRA[w] != null ? String(NUM_PALAVRA[w]) : w);
}
const NUM_RE = Object.keys(NUM_PALAVRA).join('|');
const numBR = s => parseFloat(String(s).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
function valorFalado(t) {
  let m = t.match(/(?:r\$|reais)?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:reais)?\s*(?:e\s*(\d{1,2})\s*centavos)?/);
  const mr = t.match(/r\$\s*(\d+(?:[.,]\d{1,2})?)|(\d+(?:[.,]\d{1,2})?)\s*reais(?:\s*e\s*(\d{1,2})(?:\s*centavos)?)?/);
  if (mr) return Math.round((numBR(mr[1] || mr[2]) + (mr[3] ? +mr[3] / 100 : 0)) * 100);
  m = t.match(/(\d+(?:[.,]\d{1,2})?)/);
  return m ? Math.round(numBR(m[1]) * 100) : 0;
}
const acharSabor = nome => { const n = norm(nome); const ss = list('sabores'); return ss.find(s => norm(s.nome) === n) || ss.find(s => nomeParecido(s.nome, nome)) || ss.find(s => n.length >= 4 && norm(s.nome).includes(n)) || null; };
const acharFicha = nome => { const n = norm(nome); const fs = list('fichas'); return fs.find(f => norm(f.nome) === n) || fs.find(f => nomeParecido(f.nome, nome)) || null; };
const acharCliente = nome => { const n = norm(nome); const cs = list('clientes'); return cs.find(c => norm(c.nome) === n) || cs.find(c => norm(c.nome).startsWith(n)) || cs.find(c => norm(c.nome).split(' ').includes(n)) || null; };
const titulo = s => String(s || '').trim().replace(/^./, c => c.toUpperCase());

/* ================= ações (usadas pelo modo local e pelo Claude) ================= */
function addConv(it, medida, emb) {
  put('estoque', Object.assign(it, { conv: (it.conv || []).filter(c => c.medida !== medida).concat({ medida, qtd: emb.qtd, unidade: emb.unidade }) }));
}
function planoEstoque(x) {
  const op = x.operacao || 'adicionar', un = unidN(normUn(x.unidade || 'un')), qtd = Number(x.quantidade) || 0;
  const emb = x.tamanho_embalagem && Number(x.tamanho_embalagem.quantidade) ? { qtd: Number(x.tamanho_embalagem.quantidade), unidade: normUn(x.tamanho_embalagem.unidade) } : null;
  const it = itemPorNome(x.nome);
  const usaEmb = emb && FAM[emb.unidade] && !FAM[un];
  const alvo = it || { unidade: usaEmb ? emb.unidade : un, conv: usaEmb ? [{ medida: un, qtd: emb.qtd, unidade: emb.unidade }] : [] };
  const tmp = Object.assign({}, alvo, { conv: (alvo.conv || []).concat(it && emb && FAM[emb.unidade] ? [{ medida: un, qtd: emb.qtd, unidade: emb.unidade }] : []) });
  const q = converter(qtd, un, tmp);
  return { op, un, qtd, emb, it, usaEmb, q, unidadeFinal: alvo.unidade, novo: !it };
}
const ACOES = {
  estoque_movimentar: {
    descrever: a => (a.itens || []).map(x => {
      const p = planoEstoque(x), verbo = { adicionar: 'Somar', remover: 'Tirar', definir: 'Deixar' }[p.op] || 'Somar';
      const nome = p.it ? p.it.nome : titulo(original(x.nome));
      const conta = p.q != null && unidN(p.un) !== p.unidadeFinal ? ` (= ${qtdEst(p.q, p.unidadeFinal)})` : '';
      return p.op === 'definir' ? `${verbo} ${p.it ? nome : titulo(original(x.nome))} com ${qtdEst(p.qtd, p.un)}${conta}` : `${verbo} ${qtdEst(p.qtd, p.un)}${conta} de ${nome}${p.novo ? ' · item novo no estoque' : ''}`;
    }),
    executar: a => (a.itens || []).map(x => {
      const p = planoEstoque(x);
      let it = p.it;
      if (!it) {
        if (p.op === 'remover') return `${titulo(x.nome)} não está no estoque.`;
        it = put('estoque', { nome: titulo(original(x.nome)), unidade: p.unidadeFinal, qtd: 0, minimo: 0, categoria: /pote|colher|etiqueta|tampa|saco|embalag|fita|caixa de papel/i.test(x.nome) ? 'Embalagem' : 'Ingrediente', conv: p.usaEmb ? [{ medida: p.un, qtd: p.emb.qtd, unidade: p.emb.unidade }] : [], movs: [] });
      } else if (p.emb && FAM[p.emb.unidade] && converter(1, p.un, it) == null) addConv(it, p.un, p.emb);
      const q = converter(p.qtd, p.un, it);
      if (q == null) return `${it.nome}: não sei quanto tem 1 ${p.un} em ${it.unidade}. Diga o tamanho da embalagem.`;
      movimentar(it, p.op === 'remover' ? -q : p.op === 'definir' ? q - (it.qtd || 0) : q, 'Assistente');
      return `${it.nome}: agora tem ${qtdEst(it.qtd, it.unidade)}.`;
    })
  },
  estoque_conversao: {
    descrever: a => [`Ensinar que 1 ${a.medida} de ${a.nome} = ${qtdEst(Number(a.quantidade), normUn(a.unidade))}`],
    executar: a => { const it = itemPorNome(a.nome); if (!it) return [`${a.nome} não está no estoque.`]; addConv(it, normUn(a.medida), { qtd: Number(a.quantidade), unidade: normUn(a.unidade) }); return [`Conversão salva em ${it.nome}.`]; }
  },
  estoque_item: {
    descrever: a => [`${itemPorNome(a.nome) ? 'Atualizar' : 'Cadastrar'} no estoque: ${titulo(a.nome)}${a.unidade ? ' (em ' + normUn(a.unidade) + ')' : ''}${a.minimo != null ? ', mínimo ' + a.minimo : ''}${a.validade ? ', validade ' + a.validade.split('-').reverse().join('/') : ''}`],
    executar: a => {
      const it = itemPorNome(a.nome);
      const rec = Object.assign(it || { nome: titulo(a.nome), qtd: 0, conv: [], movs: [], unidade: 'un', categoria: 'Ingrediente' },
        a.unidade && !it ? { unidade: normUn(a.unidade) } : {}, a.minimo != null ? { minimo: Number(a.minimo) } : {}, a.validade ? { validade: a.validade } : {}, a.categoria ? { categoria: a.categoria } : {});
      put('estoque', rec); return [`${rec.nome} salvo no estoque.`];
    }
  },
  sabor_salvar: {
    descrever: a => { const s = acharSabor(a.nome); const p = []; if (a.preco != null) p.push('preço ' + brl(Math.round(a.preco * 100))); if (a.custo != null) p.push('custo ' + brl(Math.round(a.custo * 100))); if (a.descricao) p.push('descrição “' + a.descricao + '”'); if (a.no_cardapio != null) p.push(a.no_cardapio ? 'no cardápio' : 'fora do cardápio'); return [`${s ? 'Atualizar o sabor ' + s.nome : 'Criar o sabor ' + titulo(a.nome)}${p.length ? ': ' + p.join(', ') : ''}`]; },
    executar: a => {
      const s = acharSabor(a.nome);
      const rec = Object.assign(s || { nome: titulo(a.nome), ativo: true, preco: 0, custo: 0 }, a.preco != null ? { preco: Math.round(a.preco * 100) } : {}, a.custo != null ? { custo: Math.round(a.custo * 100) } : {}, a.descricao ? { descricao: a.descricao } : {}, a.no_cardapio != null ? { ativo: !!a.no_cardapio } : {});
      put('sabores', rec); return [`Sabor ${rec.nome} salvo${rec.ativo === false ? ' (fora do cardápio)' : ''}.`];
    }
  },
  sabor_cardapio: {
    descrever: a => [`${a.disponivel ? 'Colocar' : 'Tirar'} ${(acharSabor(a.nome) || { nome: titulo(a.nome) }).nome} ${a.disponivel ? 'no' : 'do'} cardápio`],
    executar: a => { const s = acharSabor(a.nome); if (!s) return [`Não achei o sabor ${a.nome}.`]; put('sabores', Object.assign(s, { ativo: !!a.disponivel })); return [`${s.nome} ${a.disponivel ? 'voltou para o' : 'saiu do'} cardápio.`]; }
  },
  sabor_composicao: {
    descrever: a => [`Definir do que é feito cada pote de ${(acharSabor(a.sabor) || { nome: a.sabor }).nome}:`].concat((a.itens || []).map(c => c.tipo === 'receita' ? `• ${c.nome}, rende ${fmtQtd(Number(c.potes_por_receita), 'g')} potes` : `• ${qtdEst(Number(c.quantidade_por_pote), normUn(c.unidade || 'un'))} de ${c.nome} por pote`)),
    executar: a => {
      const s = acharSabor(a.sabor); if (!s) return [`Não achei o sabor ${a.sabor}.`];
      const avisos = [];
      const comp = (a.itens || []).map(c => {
        if (c.tipo === 'receita') {
          let f = acharFicha(c.nome);
          if (!f) { f = put('fichas', { nome: titulo(c.nome), saborId: '', rendimento: Number(c.potes_por_receita) || 0, unidadeRend: 'potes', ingredientes: [], passos: [], obs: '' }); avisos.push(`Receita ${f.nome} criada no caderno (sem ingredientes ainda).`); }
          return { tipo: 'ficha', fichaId: f.id, potes: Number(c.potes_por_receita) || 0 };
        }
        let it = itemPorNome(c.nome);
        if (!it) { it = put('estoque', { nome: titulo(c.nome), unidade: normUn(c.unidade || 'un'), qtd: 0, minimo: 0, categoria: 'Ingrediente', conv: [], movs: [] }); avisos.push(`${it.nome} cadastrado no estoque.`); }
        return { tipo: 'item', estoqueId: it.id, qtd: Number(c.quantidade_por_pote) || 0, unidade: normUn(c.unidade || it.unidade) };
      });
      put('sabores', Object.assign(s, { composicao: comp }));
      const c = custoSabor(s);
      return [`Composição de ${s.nome} salva. Custo real por pote: ${brl(custoPote(s))}${c && c.semPreco.length ? ' (sem preço ainda: ' + Array.from(new Set(c.semPreco)).join(', ') + ')' : ''}.`].concat(avisos);
    }
  },
  receita_salvar: {
    descrever: a => [`${acharFicha(a.nome) ? 'Atualizar' : 'Criar'} a receita ${titulo(a.nome)}${a.rendimento ? ', rende ' + a.rendimento + ' potes' : ''}${(a.ingredientes || []).length ? ', ' + a.ingredientes.length + ' ingredientes' : ''}${(a.passos || []).length ? ', ' + a.passos.length + ' passos' : ''}`],
    executar: a => {
      const f = acharFicha(a.nome), s = a.sabor ? acharSabor(a.sabor) : null;
      const rec = Object.assign(f || { nome: titulo(a.nome), saborId: '', unidadeRend: 'potes', ingredientes: [], passos: [], obs: '' },
        a.rendimento ? { rendimento: Number(a.rendimento) } : {}, s ? { saborId: s.id } : {},
        (a.ingredientes || []).length ? { ingredientes: a.ingredientes.map(i => ({ nome: titulo(i.nome), qtd: Number(i.quantidade) || 0, unidade: UNID_RECEITA.includes(i.unidade) ? i.unidade : normUn(i.unidade || 'unidade') })) } : {},
        (a.passos || []).length ? { passos: a.passos.map(p => typeof p === 'string' ? { texto: p, min: 0 } : { texto: p.texto, min: Number(p.minutos) || 0 }) } : {});
      put('fichas', rec); return [`Receita ${rec.nome} salva.`];
    }
  },
  compra_registrar: {
    descrever: a => [`Registrar compra${a.local ? ' no ' + a.local : ''}${a.data ? ' de ' + a.data.split('-').reverse().join('/') : ''} · ${brl((a.itens || []).reduce((s, i) => s + Math.round((Number(i.valor_total) || 0) * 100), 0))}`].concat((a.itens || []).map(i => `• ${qtdEst(Number(i.quantidade) || 1, normUn(i.unidade || 'un'))} de ${i.produto} · ${brl(Math.round((Number(i.valor_total) || 0) * 100))}${i.tamanho_embalagem ? ' (' + i.tamanho_embalagem.quantidade + ' ' + i.tamanho_embalagem.unidade + ' cada)' : ''}`)).concat(['O estoque será atualizado.']),
    executar: a => {
      const itens = (a.itens || []).map(i => Object.assign({ produto: titulo(i.produto), qtd: Number(i.quantidade) || 1, unidade: normUn(i.unidade || 'un'), valor: Math.round((Number(i.valor_total) || 0) * 100) },
        i.tamanho_embalagem && Number(i.tamanho_embalagem.quantidade) ? { emb: { qtd: Number(i.tamanho_embalagem.quantidade), unidade: normUn(i.tamanho_embalagem.unidade) } } : {})).filter(i => i.valor > 0);
      itens.forEach(i => { const it = itemPorNome(i.produto); if (it && i.emb && FAM[i.emb.unidade] && converter(1, i.unidade, it) == null) addConv(it, i.unidade, i.emb); });
      const rec = { id: uid(), data: a.data || hoje(), local: a.local || '', categoria: CAT_COMPRA.includes(a.categoria) ? a.categoria : 'Ingredientes', itens, valor: itens.reduce((s, i) => s + i.valor, 0) };
      aplicarCompraEstoque(rec, true); put('compras', rec);
      const fora = itens.filter(i => { const it = itemPorNome(i.produto); return !it || converter(i.qtd, i.unidade, it) == null; });
      return [`Compra de ${brl(rec.valor)} registrada e estoque atualizado.`].concat(fora.length ? [`Sem entrada no estoque (falta o tamanho da embalagem): ${fora.map(i => i.produto).join(', ')}.`] : []);
    }
  },
  pedido_criar: {
    descrever: a => { const c = acharCliente(a.cliente); return [`Novo pedido de ${c ? c.nome : titulo(a.cliente) + ' (cliente nova)'} para ${(a.entrega || addDias(hoje(), 1)).split('-').reverse().join('/')}`].concat((a.itens || []).map(i => { const s = acharSabor(i.sabor); return `• ${i.quantidade}× ${s ? s.nome + ' · ' + brl(s.preco * i.quantidade) : i.sabor + ' (sabor não encontrado)'}`; })); },
    executar: a => {
      let c = acharCliente(a.cliente); if (!c) c = put('clientes', { nome: titulo(a.cliente), whatsapp: a.whatsapp || '' });
      const itens = [], falta = [];
      (a.itens || []).forEach(i => { const s = acharSabor(i.sabor); if (!s) { falta.push(i.sabor); return; } itens.push({ saborId: s.id, nome: s.nome, qtd: Number(i.quantidade) || 1, preco: s.preco || 0, custo: custoPote(s) }); });
      if (!itens.length) return [`Nenhum sabor encontrado: ${falta.join(', ')}.`];
      const p = put('pedidos', { clienteId: c.id, itens, data: hoje(), entrega: a.entrega || addDias(hoje(), 1), vencimento: a.pagamento_data || '', status: 'novo', obs: a.observacoes || '', taxa: 0, desconto: 0 });
      return [`Pedido de ${c.nome} salvo: ${brl(totalPedido(p))}.`].concat(falta.length ? [`Sabores não encontrados: ${falta.join(', ')}.`] : []);
    }
  },
  pagamento_registrar: {
    descrever: a => { const c = acharCliente(a.cliente); const ab = c ? list('pedidos').filter(p => p.clienteId === c.id && saldo(p) > 0) : []; const tot = ab.reduce((s, p) => s + saldo(p), 0); return [`Registrar pagamento de ${c ? c.nome : a.cliente}: ${brl(a.valor != null ? Math.round(a.valor * 100) : tot)}${a.forma ? ' (' + a.forma + ')' : ''}${!c ? ' · cliente não encontrada' : ab.length ? '' : ' · ela não tem nada em aberto'}`]; },
    executar: a => {
      const c = acharCliente(a.cliente); if (!c) return [`Não achei a cliente ${a.cliente}.`];
      _pagos = null;
      const ab = list('pedidos').filter(p => p.clienteId === c.id && saldo(p) > 0).sort((x, y) => (vencimento(x) > vencimento(y) ? 1 : -1));
      let resto = a.valor != null ? Math.round(a.valor * 100) : ab.reduce((s, p) => s + saldo(p), 0);
      if (!ab.length) { put('receitas', { data: hoje(), valor: resto, forma: a.forma || 'Pix', categoria: 'Outra entrada', descricao: 'Pagamento de ' + c.nome }); return [`${c.nome} não tinha pedidos em aberto. Registrei ${brl(resto)} como entrada.`]; }
      ab.forEach(p => { if (resto <= 0) return; const v = Math.min(resto, saldo(p)); put('receitas', { data: hoje(), valor: v, pedidoId: p.id, forma: a.forma || 'Pix', categoria: 'Pagamento de pedido' }); resto -= v; _pagos = null; });
      if (resto > 0) put('receitas', { data: hoje(), valor: resto, forma: a.forma || 'Pix', categoria: 'Outra entrada', descricao: 'Pagamento a mais de ' + c.nome });
      return [`Pagamento de ${c.nome} registrado.`];
    }
  },
  fabricacao_criar: {
    descrever: a => [`Marcar fabricação para ${(a.data || hoje()).split('-').reverse().join('/')}: ${(a.receitas || []).map(r => r.vezes + '× ' + r.nome).join(', ')}`].concat((a.extras || []).map(x => `• ${qtdEst(Number(x.quantidade), normUn(x.unidade || 'un'))} de ${x.nome}`)),
    executar: a => {
      const itens = (a.receitas || []).map(r => { let f = acharFicha(r.nome); if (!f) f = put('fichas', { nome: titulo(r.nome), saborId: '', rendimento: 0, unidadeRend: 'potes', ingredientes: [], passos: [], obs: '' }); return { fichaId: f.id, vezes: Number(r.vezes) || 1 }; });
      put('fabricacoes', { data: a.data || hoje(), nome: '', status: 'planejada', itens, extras: (a.extras || []).map(x => ({ nome: titulo(x.nome), qtd: Number(x.quantidade) || 0, unidade: normUn(x.unidade || 'un') })), obs: '' });
      return ['Fabricação marcada.'];
    }
  },
  meta_definir: {
    descrever: a => [`Meta de ${MESES[Number(mesAtual().slice(5)) - 1]}: ${a.valor ? brl(Math.round(a.valor * 100)) : ''}${a.valor && a.potes ? ' e ' : ''}${a.potes ? a.potes + ' potes' : ''}`],
    executar: a => { const aj = ajustes(); const metas = Object.assign({}, aj.metas); metas[mesAtual()] = { valor: Math.round((a.valor || 0) * 100), potes: Number(a.potes) || 0 }; put('ajustes', Object.assign(aj, { metas })); return ['Meta salva.']; }
  }
};

/* ---------- leitura de dados (para responder dúvidas) ---------- */
function consultarDados(assunto, anon) {
  const L = [];
  const nomeC = p => anon ? 'Cliente ' + iniciais(get('clientes', p.clienteId)?.nome || '?') : nomeCliente(p);
  switch (assunto) {
    case 'estoque': list('estoque').sort(byNome).forEach(i => L.push(`${i.nome}: ${qtdEst(i.qtd || 0, i.unidade)}${i.minimo ? ', mínimo ' + qtdEst(i.minimo, i.unidade) : ''}${(i.conv || []).length ? ', conversões: ' + i.conv.map(c => `1 ${c.medida} = ${c.qtd} ${c.unidade}`).join('; ') : ''}${precoItem(i) ? ', preço ' + brl(precoItem(i)) + '/' + i.unidade : ''}${i.validade ? ', validade ' + i.validade : ''}`)); break;
    case 'sabores': saboresOrdenados().forEach(s => L.push(`${s.nome}: preço ${brl(s.preco)}, custo real ${brl(custoPote(s))}, ${s.ativo === false ? 'fora do cardápio' : 'no cardápio'}${(s.composicao || []).length ? ', composição: ' + s.composicao.map(c => c.tipo === 'ficha' ? (get('fichas', c.fichaId) || {}).nome + ' rende ' + c.potes : qtdEst(c.qtd, c.unidade) + ' de ' + (get('estoque', c.estoqueId) || {}).nome).join('; ') : ''}`)); break;
    case 'receitas': list('fichas').sort(byNome).forEach(f => L.push(`${f.nome}${f.rendimento ? ' (rende ' + f.rendimento + ' potes)' : ''}: ${(f.ingredientes || []).map(i => qtdTexto(i.qtd, i.unidade) + ' de ' + i.nome).join('; ') || 'sem ingredientes'}${(f.passos || []).length ? ' | ' + f.passos.length + ' passos' : ''}`)); break;
    case 'pedidos': list('pedidos').filter(p => !['entregue', 'cancelado'].includes(p.status)).sort((a, b) => (a.entrega > b.entrega ? 1 : -1)).forEach(p => L.push(`${nomeC(p)}: ${resumoItens(p)}, entrega ${p.entrega}, ${STATUS[p.status].nome}, total ${brl(totalPedido(p))}, falta pagar ${brl(saldo(p))}`)); break;
    case 'cobrancas': cobrancas().forEach(x => L.push(`${nomeC(x.p)}: ${brl(x.s)}, vence ${x.v}${x.d < 0 ? ' (atrasado)' : ''}`)); break;
    case 'financas': { const r = resumoMes(mesAtual()), ant = resumoMes(mesShift(mesAtual(), -1)), meta = metaDo(mesAtual()); L.push(`Mês atual: recebido ${brl(r.recebido)}, gastos ${brl(r.gastos)}, lucro ${brl(r.lucro)}, vendido ${brl(r.vendas)} em ${r.peds.length} pedidos (${r.nPotes} potes).`, `Mês anterior: recebido ${brl(ant.recebido)}, gastos ${brl(ant.gastos)}, lucro ${brl(ant.lucro)}.`, meta ? `Meta: ${brl(meta.valor)} / ${meta.potes} potes.` : 'Sem meta.', `A receber: ${brl(cobrancas().reduce((s, x) => s + x.s, 0))}.`); break; }
    case 'compras': list('compras').map(normCompra).sort((a, b) => (a.data < b.data ? 1 : -1)).slice(0, 15).forEach(c => L.push(`${c.data} ${c.local || ''}: ${c.itens.map(i => qtdEst(i.qtd, i.unidade) + ' ' + i.produto + ' ' + brl(i.valor)).join('; ')}`)); break;
    case 'fabricacoes': fabsPlanejadas().forEach(f => { const n = necessidades([f]).filter(x => x.falta > 0 || !x.cadastrado); L.push(`${f.data}: ${resumoFab(f)}${n.length ? ' | falta: ' + n.map(x => x.nome + ' ' + (x.item ? qtdEst(x.falta, x.unidade) : '(fora do estoque)')).join('; ') : ' | tem tudo'}`); }); break;
    case 'clientes': if (anon) { L.push(`${list('clientes').length} clientes cadastradas (nomes não são enviados).`); break; } list('clientes').sort(byNome).forEach(c => L.push(`${c.nome}${c.whatsapp ? ' ' + c.whatsapp : ''}`)); break;
    case 'custos': { const m = custosMensais(); L.push(`Custos indiretos por mês: gás ${brl(m.gas)}, energia ${brl(m.energia)}, gasolina ${brl(m.gasolina)}, outros ${brl(m.outros)}, total ${brl(m.total)}. Por pote: ${brl(rateioPote())}.`); break; }
  }
  return L.length ? L.join('\n') : 'Nada cadastrado.';
}

/* ================= modo local: comandos sem internet ================= */
const EXEMPLOS = ['Comprei 2 pacotes de granulado de 500 gramas', 'Usei 3 latas de leite condensado', 'Tenho 218 gramas de granulado', 'Tirar abacaxi do cardápio', 'Novo sabor abacaxi 14 reais', 'Quanto tenho de creme de leite?'];
function separarItens(t) { return t.split(/,|;|\s+e\s+(?=\d)/).map(s => s.trim()).filter(Boolean); }
function lerItemFalado(s) {
  s = s.replace(/^(mais|tambem|tb)\s+/, '');
  const m = s.match(/^(\d+(?:[.,]\d+)?)\s*([a-zçá]+)?\s*(?:de\s+)?(.*)$/);
  if (!m) return null;
  let qtd = numBR(m[1]), un = m[2] && UN_FALA[m[2]] ? UN_FALA[m[2]] : null, resto = (m[2] && !UN_FALA[m[2]] ? m[2] + ' ' : '') + (m[3] || '');
  let emb = null;
  // "pacote de 500 g de granulado" ou "granulado de 500 g"
  const e1 = resto.match(/^(\d+(?:[.,]\d+)?)\s*(gramas?|g|kg|quilos?|ml|litros?|l)\s+(?:de\s+)?(.+)$/);
  const e2 = resto.match(/^(.+?)\s+de\s+(\d+(?:[.,]\d+)?)\s*(gramas?|g|kg|quilos?|ml|litros?|l)$/);
  if (un && e1) { emb = { quantidade: numBR(e1[1]), unidade: UN_FALA[e1[2]] }; resto = e1[3]; }
  else if (un && e2) { emb = { quantidade: numBR(e2[2]), unidade: UN_FALA[e2[3]] }; resto = e2[1]; }
  resto = resto.replace(/^(de|do|da)\s+/, '').replace(/\s+(no|ao|pro|para o)\s+estoque$/, '').trim();
  if (!resto) return null;
  if (!un) { const it = itemPorNome(resto); un = it ? it.unidade : 'un'; }
  return { nome: resto, quantidade: qtd, unidade: un, tamanho_embalagem: emb };
}
let _orig = { t0: '', tl: '' };
/* devolve o trecho com acentos e maiúsculas como a pessoa escreveu */
function original(trecho) {
  const i = _orig.t0.indexOf(trecho);
  return i >= 0 ? _orig.tl.slice(i, i + trecho.length) : trecho;
}
function motorLocal(textoOriginal) {
  const t0 = norm(textoOriginal).replace(/[?!.]+$/, '');
  _orig = { t0, tl: String(textoOriginal || '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[?!.]+$/, '') };
  if (_orig.tl.length !== t0.length) _orig.tl = t0;
  const t = numerosPorExtenso(t0);
  // resposta a uma pergunta pendente
  const pend = iaEstado.pendente;
  if (pend) {
    iaEstado.pendente = null;
    if (/^(cancela|cancelar|deixa|esquece|nao)$/.test(t)) return { texto: 'Tudo bem, cancelei.' };
    if (pend.tipo === 'preco') { const v = valorFalado(t); if (!v) { iaEstado.pendente = pend; return { texto: 'Não entendi o valor. Diga, por exemplo, “14 reais” ou “15,90”.' }; } return { acao: 'sabor_salvar', args: Object.assign(pend.args, { preco: v / 100 }) }; }
    if (pend.tipo === 'embalagem') { const m = t.match(/(\d+(?:[.,]\d+)?)\s*(gramas?|g|kg|quilos?|ml|litros?|l)/); if (!m) { iaEstado.pendente = pend; return { texto: `Diga o tamanho, por exemplo “500 gramas”.` }; } pend.args.itens[pend.k].tamanho_embalagem = { quantidade: numBR(m[1]), unidade: UN_FALA[m[2]] }; return verificarEstoque(pend.args); }
  }
  let m;
  if (/^(ajuda|o que voce faz|como funciona|exemplos?)$/.test(t)) return { texto: 'Posso fazer, por exemplo:\n• ' + EXEMPLOS.join('\n• ') };
  // cardápio
  if ((m = t0.match(/^(?:tira|tirar|retira|retirar|remove|remover|desativa|desativar)\s+(?:o\s+)?(?:sabor\s+)?(?:de\s+)?(.+?)\s+(?:do|no)\s+cardapio$/)) || (m = t0.match(/^(?:acabou|esgotou)\s+(?:o\s+)?(?:sabor\s+)?(?:de\s+)?(.+)$/)))
    return acharSabor(m[1]) ? { acao: 'sabor_cardapio', args: { nome: m[1], disponivel: false } } : { texto: `Não achei o sabor “${m[1]}”.` };
  if ((m = t0.match(/^(?:coloca|colocar|volta|voltar|ativa|ativar|adiciona|adicionar|inclui|incluir|bota|botar)\s+(?:o\s+)?(?:sabor\s+)?(?:de\s+)?(.+?)\s+(?:no|ao|pro|para o|de volta ao|de volta no)\s+cardapio$/)))
    return acharSabor(m[1]) ? { acao: 'sabor_cardapio', args: { nome: m[1], disponivel: true } } : { texto: `Não achei o sabor “${m[1]}”. Para criar, diga “novo sabor ${m[1]} 14 reais”.` };
  // novo sabor / preço
  if ((m = t0.match(/^(?:novo sabor|cadastra(?:r)? (?:o )?sabor|adiciona(?:r)? (?:o )?sabor|cria(?:r)? (?:o )?sabor)\s+(?:de\s+)?(.+)$/))) {
    let resto = m[1], preco = null;
    const pm = resto.match(/\s+(?:por|a|custa|custando|preco|valor|de|vale)?\s*(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:reais)?(?:\s*e\s*(\d{1,2})\s*centavos)?$/) ||
      resto.match(new RegExp(`\\s+(?:por|a|custa|custando|preco|valor|de|vale)?\\s*((?:(?:${NUM_RE})(?:\\s+e\\s+|\\s+)?)+)\\s*reais(?:\\s+e\\s+(?:(?:${NUM_RE})\\s*(?:e\\s+)?)+centavos)?$`));
    if (pm) { const v = valorFalado(numerosPorExtenso(pm[0])); if (v) { preco = v / 100; resto = resto.slice(0, pm.index); } }
    const nome = titulo(original(resto.trim()));
    if (!nome) return { texto: 'Qual o nome do sabor?' };
    const args = { nome, no_cardapio: true };
    if (preco == null) { iaEstado.pendente = { tipo: 'preco', args }; return { texto: `Qual o preço de venda do pote de ${nome}?` }; }
    return { acao: 'sabor_salvar', args: Object.assign(args, { preco }) };
  }
  if ((m = t0.match(/^(?:o\s+)?(?:preco|valor)\s+(?:do|de)\s+(?:sabor\s+)?(.+?)\s+(?:agora\s+)?(?:e|eh|para|pra|passa a ser|vai ser|fica)\s+(.+)$/))) {
    const s = acharSabor(m[1]); if (!s) return { texto: `Não achei o sabor “${m[1]}”.` };
    const v = valorFalado(numerosPorExtenso(m[2])); return v ? { acao: 'sabor_salvar', args: { nome: s.nome, preco: v / 100 } } : { texto: 'Não entendi o valor.' };
  }
  // consultas
  if ((m = t.match(/^quant[oa]s?\s+(?:eu\s+|a gente\s+)?(?:tenho|tem|temos|sobrou|resta)\s+(?:de\s+)?(.+?)(?:\s+no estoque)?$/))) {
    const it = itemPorNome(m[1]); if (!it) return { texto: `“${m[1]}” não está no estoque.` };
    return { texto: `${it.nome}: ${qtdEst(it.qtd || 0, it.unidade)}${it.minimo ? ` (mínimo ${qtdEst(it.minimo, it.unidade)})` : ''}.${statusItem(it).length ? ' ' + statusItem(it).map(x => x[1]).join(', ') + '.' : ''}` };
  }
  if (/(quem|quanto|o que).*(receber|me deve|devem|devendo|deve|pagar)/.test(t)) { const c = cobrancas(); return { texto: c.length ? `A receber: ${brl(c.reduce((s, x) => s + x.s, 0))}.\n` + c.slice(0, 8).map(x => `• ${nomeCliente(x.p)}: ${brl(x.s)} (${x.d < 0 ? 'venceu ' + quando(x.v) : 'vence ' + quando(x.v)})`).join('\n') : 'Ninguém está devendo.' }; }
  if (/(o que|quanto).*(falta|precisa).*(comprar)|lista de compras/.test(t)) { const fb = fabsPlanejadas(); const n = necessidades(fb).filter(x => x.falta > 0); return { texto: n.length ? 'Falta comprar:\n' + n.map(x => `• ${x.nome}: ${x.item ? qtdEst(x.falta, x.unidade) : qtdTexto(x.precisa, x.unidade)}`).join('\n') : 'Para as fabricações marcadas, não falta nada no estoque.' }; }
  // estoque
  let op = null, corpo = null;
  if ((m = t.match(/^(?:comprei|chegou|chegaram|entrou|entraram|adiciona|adicionar|coloca|colocar|acrescenta|acrescentar|soma|somar|bota|botar|poe|por|inclui|incluir|ganhei|recebi)\s+(?:no estoque\s+)?(.+)$/))) { op = 'adicionar'; corpo = m[1]; }
  else if ((m = t.match(/^(?:usei|gastei|tira|tirar|remove|remover|retira|retirar|saiu|sairam|baixa|baixar|perdi|estragou|estragaram|desconta|descontar|joguei fora)\s+(?:do estoque\s+)?(.+)$/))) { op = 'remover'; corpo = m[1]; }
  else if ((m = t.match(/^(?:tenho|temos|tem|ficou|ficaram|sobrou|sobraram|agora tem|agora tenho|o estoque de .+? e)\s+(.+)$/))) { op = 'definir'; corpo = m[1]; }
  if (op) {
    const itens = separarItens(corpo).map(lerItemFalado).filter(Boolean);
    if (!itens.length) return { texto: 'Não entendi a quantidade. Diga, por exemplo, “comprei 2 latas de leite condensado”.' };
    return verificarEstoque({ itens: itens.map(i => Object.assign(i, { operacao: op })) });
  }
  return null;
}
function verificarEstoque(args) {
  for (let k = 0; k < args.itens.length; k++) {
    const x = args.itens[k], p = planoEstoque(x);
    if (p.q == null && !(p.novo && !p.emb)) { iaEstado.pendente = { tipo: 'embalagem', args, k }; return { texto: `Quanto tem 1 ${p.un} de ${p.it ? p.it.nome : titulo(x.nome)}? (o estoque é controlado em ${p.unidadeFinal})` }; }
  }
  return { acao: 'estoque_movimentar', args };
}

/* ================= Claude (via função no Supabase) ================= */
const IA_SISTEMA = `Você é o assistente do Bia App, o aplicativo de gestão da Bia Gourmet, uma confeitaria caseira de bolos de pote no Brasil. Quem fala com você é a Bia ou o marido dela, pelo celular, muitas vezes por voz (o texto pode vir com erros de ditado).

Como trabalhar:
- Responda em português do Brasil, curto e direto, como numa conversa de WhatsApp. Valores em reais no formato R$ 12,50.
- Para mudar algo no app, use as ferramentas. O app mostra um cartão de confirmação para a pessoa antes de gravar, então chame a ferramenta direto, sem perguntar "posso?".
- Se faltar uma informação necessária (por exemplo, o preço de um sabor novo, a quantidade de um item, a data de entrega), pergunte antes de chamar a ferramenta. Pergunte uma coisa de cada vez.
- Para responder dúvidas sobre os dados do negócio, use a ferramenta consultar antes de responder. Não invente números.
- Use os nomes que já existem no app (estoque, sabores, receitas, clientes) quando a pessoa se referir a eles, mesmo com pequenas diferenças.

Medidas e conversões:
- Unidades de estoque: g, kg, ml, L, un, lata, caixa, pacote, pote, dúzia, bandeja, rolo, fardo. Nas receitas também: xícara, colher de sopa, colher de chá, colher de sobremesa, copo americano, pitada, a gosto.
- Gramas/quilos e mililitros/litros o app converte sozinho. Para embalagens (pacote, lata, caixa) informe tamanho_embalagem quando a pessoa disser ou quando o tamanho for padrão e conhecido (lata de leite condensado 395 g, caixinha de creme de leite 200 g, lata de leite em pó Ninho 380 g, pote de Nutella 350 g). Diga qual tamanho você usou.
- Para medidas caseiras de ingredientes controlados em peso, use estoque_conversao com referências comuns (1 xícara: farinha de trigo 120 g, açúcar 180 g, chocolate em pó 90 g, coco ralado 80 g, leite 240 ml; 1 colher de sopa: açúcar 12 g, chocolate em pó 6 g, manteiga 14 g) e avise a pessoa.

Como o custo dos potes é montado:
- Cada sabor tem uma composição por pote (sabor_composicao): receitas de massa e recheio com quantos potes cada receita rende (se a pessoa disser uma faixa como 15 a 20, use a média), mais os itens só daquele sabor (cobertura como coco, Nutella, confete, amendoim, granulado, abacaxi) e embalagens (pote, colher, etiqueta) por pote.
- Gás, luz e gasolina são divididos por pote na tela "Gás, luz e gasolina" (Mais). Explique isso quando perguntarem.

Compras pela foto da nota fiscal: leia os itens, quantidades e valores pagos por linha (com descontos) e chame compra_registrar. Avise se alguma linha estiver ilegível.`;
const IA_FERRAMENTAS = [
  { name: 'consultar', description: 'Lê dados do app para responder dúvidas. Use antes de responder perguntas sobre estoque, sabores, receitas, pedidos, cobranças, finanças, compras, fabricações, clientes ou custos.', input_schema: { type: 'object', properties: { assunto: { type: 'string', enum: ['estoque', 'sabores', 'receitas', 'pedidos', 'cobrancas', 'financas', 'compras', 'fabricacoes', 'clientes', 'custos'] } }, required: ['assunto'] } },
  { name: 'estoque_movimentar', description: 'Soma, tira ou define a quantidade de itens no estoque. Cria o item se não existir (ao adicionar).', input_schema: { type: 'object', properties: { itens: { type: 'array', items: { type: 'object', properties: { nome: { type: 'string' }, quantidade: { type: 'number' }, unidade: { type: 'string', description: 'g, kg, ml, L, un, lata, caixa, pacote, pote, dúzia, bandeja, rolo ou fardo' }, operacao: { type: 'string', enum: ['adicionar', 'remover', 'definir'] }, tamanho_embalagem: { type: 'object', description: 'Peso ou volume de 1 unidade da embalagem, ex.: {quantidade: 500, unidade: "g"}', properties: { quantidade: { type: 'number' }, unidade: { type: 'string' } }, required: ['quantidade', 'unidade'] } }, required: ['nome', 'quantidade', 'unidade', 'operacao'] } } }, required: ['itens'] } },
  { name: 'estoque_conversao', description: 'Ensina ao app quanto vale uma medida para um item do estoque. Ex.: 1 xícara de farinha = 120 g; 1 pacote de granulado = 500 g.', input_schema: { type: 'object', properties: { nome: { type: 'string', description: 'Item do estoque' }, medida: { type: 'string' }, quantidade: { type: 'number' }, unidade: { type: 'string' } }, required: ['nome', 'medida', 'quantidade', 'unidade'] } },
  { name: 'estoque_item', description: 'Cadastra ou atualiza um item do estoque (unidade de controle, mínimo para avisar, validade, categoria) sem mexer na quantidade.', input_schema: { type: 'object', properties: { nome: { type: 'string' }, unidade: { type: 'string' }, minimo: { type: 'number' }, validade: { type: 'string', description: 'AAAA-MM-DD' }, categoria: { type: 'string', enum: ['Ingrediente', 'Embalagem', 'Outro'] } }, required: ['nome'] } },
  { name: 'sabor_salvar', description: 'Cria um sabor novo ou altera um existente. Preço de venda é obrigatório para sabor novo.', input_schema: { type: 'object', properties: { nome: { type: 'string' }, preco: { type: 'number', description: 'Preço de venda do pote em reais' }, custo: { type: 'number', description: 'Custo por pote em reais, se a pessoa informar' }, descricao: { type: 'string' }, no_cardapio: { type: 'boolean' } }, required: ['nome'] } },
  { name: 'sabor_cardapio', description: 'Coloca ou tira um sabor do cardápio (do link de pedidos das clientes e da lista de sabores ativos).', input_schema: { type: 'object', properties: { nome: { type: 'string' }, disponivel: { type: 'boolean' } }, required: ['nome', 'disponivel'] } },
  { name: 'sabor_composicao', description: 'Define do que é feito cada pote de um sabor, para calcular o custo real: receitas (massa, recheio) com quantos potes cada uma rende, e itens por pote (coberturas, frutas, embalagens). Substitui a composição anterior.', input_schema: { type: 'object', properties: { sabor: { type: 'string' }, itens: { type: 'array', items: { type: 'object', properties: { tipo: { type: 'string', enum: ['receita', 'item'] }, nome: { type: 'string' }, potes_por_receita: { type: 'number', description: 'Só para tipo receita' }, quantidade_por_pote: { type: 'number', description: 'Só para tipo item' }, unidade: { type: 'string', description: 'Só para tipo item' } }, required: ['tipo', 'nome'] } } }, required: ['sabor', 'itens'] } },
  { name: 'receita_salvar', description: 'Cria ou atualiza uma receita do caderno (ingredientes com quantidade e medida, modo de preparo, rendimento em potes).', input_schema: { type: 'object', properties: { nome: { type: 'string' }, rendimento: { type: 'number' }, sabor: { type: 'string', description: 'Sabor ligado a esta receita, se houver' }, ingredientes: { type: 'array', items: { type: 'object', properties: { nome: { type: 'string' }, quantidade: { type: 'number' }, unidade: { type: 'string' } }, required: ['nome', 'quantidade', 'unidade'] } }, passos: { type: 'array', items: { type: 'object', properties: { texto: { type: 'string' }, minutos: { type: 'number' } }, required: ['texto'] } } }, required: ['nome'] } },
  { name: 'compra_registrar', description: 'Registra uma compra (de nota fiscal ou contada pela pessoa) e dá entrada no estoque.', input_schema: { type: 'object', properties: { data: { type: 'string', description: 'AAAA-MM-DD' }, local: { type: 'string' }, categoria: { type: 'string', enum: ['Ingredientes', 'Embalagens', 'Gás e energia', 'Transporte', 'Equipamentos', 'Outros'] }, itens: { type: 'array', items: { type: 'object', properties: { produto: { type: 'string' }, quantidade: { type: 'number' }, unidade: { type: 'string' }, valor_total: { type: 'number', description: 'Total pago na linha, em reais' }, tamanho_embalagem: { type: 'object', properties: { quantidade: { type: 'number' }, unidade: { type: 'string' } }, required: ['quantidade', 'unidade'] } }, required: ['produto', 'quantidade', 'unidade', 'valor_total'] } } }, required: ['itens'] } },
  { name: 'pedido_criar', description: 'Registra uma encomenda.', input_schema: { type: 'object', properties: { cliente: { type: 'string' }, whatsapp: { type: 'string' }, itens: { type: 'array', items: { type: 'object', properties: { sabor: { type: 'string' }, quantidade: { type: 'number' } }, required: ['sabor', 'quantidade'] } }, entrega: { type: 'string', description: 'AAAA-MM-DD' }, pagamento_data: { type: 'string', description: 'AAAA-MM-DD, se for diferente da entrega' }, observacoes: { type: 'string' } }, required: ['cliente', 'itens', 'entrega'] } },
  { name: 'pagamento_registrar', description: 'Registra que uma cliente pagou. Sem valor, quita tudo o que ela deve.', input_schema: { type: 'object', properties: { cliente: { type: 'string' }, valor: { type: 'number', description: 'Em reais' }, forma: { type: 'string', enum: ['Pix', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Outro'] } }, required: ['cliente'] } },
  { name: 'fabricacao_criar', description: 'Marca um dia de fabricação com receitas (e quantas vezes cada uma) e embalagens.', input_schema: { type: 'object', properties: { data: { type: 'string', description: 'AAAA-MM-DD' }, receitas: { type: 'array', items: { type: 'object', properties: { nome: { type: 'string' }, vezes: { type: 'number' } }, required: ['nome', 'vezes'] } }, extras: { type: 'array', items: { type: 'object', properties: { nome: { type: 'string' }, quantidade: { type: 'number' }, unidade: { type: 'string' } }, required: ['nome', 'quantidade', 'unidade'] } } }, required: ['data', 'receitas'] } },
  { name: 'meta_definir', description: 'Define a meta de vendas do mês atual.', input_schema: { type: 'object', properties: { valor: { type: 'number', description: 'Em reais' }, potes: { type: 'number' } } } }
];
const iaDisponivel = () => !!cfg.session && !!cfg.iaOk && !cfg.iaOff && !(cfg.iaFalhou && Date.now() - cfg.iaFalhou < 10 * 60000);
async function chamarIA(messages) {
  const tk = await token();
  const res = await fetch(cfg.url + '/functions/v1/assistente', {
    method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' },
    body: JSON.stringify({ system: IA_SISTEMA, tools: IA_FERRAMENTAS, messages })
  });
  const j = await res.json().catch(() => ({}));
  if (res.status === 404) { const e = new Error('A função “assistente” ainda não foi criada no Supabase.'); e.semFuncao = true; throw e; }
  if (!res.ok) throw new Error(j.erro || j.message || j.msg || 'Erro ' + res.status);
  return j;
}
function contextoInicial() {
  const d = new Date();
  return `[Hoje: ${DIAS[d.getDay()]}, ${hoje().split('-').reverse().join('/')} (${hoje()}). Sabores: ${saboresOrdenados().map(s => s.nome).join(', ') || 'nenhum'}. Estoque: ${list('estoque').map(i => i.nome).join(', ') || 'vazio'}. Receitas: ${list('fichas').map(f => f.nome).join(', ') || 'nenhuma'}.]`;
}
async function conversarIA(texto, imagem) {
  const blocos = [];
  if (imagem) blocos.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imagem } });
  blocos.push({ type: 'text', text: (iaEstado.hist.length ? `[Hoje: ${hoje()}] ` : contextoInicial() + '\n') + (texto || 'Registre a compra desta nota fiscal.') });
  iaEstado.hist.push({ role: 'user', content: blocos });
  for (let volta = 0; volta < 8; volta++) {
    const r = await chamarIA(iaEstado.hist);
    iaEstado.hist.push({ role: 'assistant', content: r.content });
    r.content.filter(b => b.type === 'text' && b.text.trim()).forEach(b => bolha('ia', b.text));
    if (r.stop_reason === 'refusal') { bolha('ia', 'Não consigo ajudar com esse pedido.'); return; }
    if (r.stop_reason === 'max_tokens') { bolha('ia', 'A resposta ficou longa demais. Pode dividir o pedido em partes?'); return; }
    const usos = r.content.filter(b => b.type === 'tool_use');
    if (!usos.length) return;
    const resultados = [];
    usos.filter(u => u.name === 'consultar').forEach(u => resultados.push({ type: 'tool_result', tool_use_id: u.id, content: consultarDados(u.input && u.input.assunto) }));
    const escritas = usos.filter(u => ACOES[u.name]);
    usos.filter(u => u.name !== 'consultar' && !ACOES[u.name]).forEach(u => resultados.push({ type: 'tool_result', tool_use_id: u.id, content: 'Ferramenta desconhecida.', is_error: true }));
    if (escritas.length) {
      let linhas;
      try { linhas = escritas.flatMap(u => ACOES[u.name].descrever(u.input || {})); } catch (e) { linhas = null; }
      if (!linhas) escritas.forEach(u => resultados.push({ type: 'tool_result', tool_use_id: u.id, content: 'Dados incompletos para esta ação.', is_error: true }));
      else {
        const ok = await confirmar(linhas);
        escritas.forEach(u => {
          let out;
          if (!ok) out = 'A pessoa cancelou esta ação. Não tente de novo sem ela pedir.';
          else { try { out = ACOES[u.name].executar(u.input || {}).join(' '); } catch (e) { out = 'Erro ao executar: ' + e.message; } }
          resultados.push({ type: 'tool_result', tool_use_id: u.id, content: out });
        });
        if (ok) render();
      }
    }
    iaEstado.hist.push({ role: 'user', content: resultados });
  }
}

/* ================= Gemini (Google, faixa gratuita) ================= */
const G_URL = 'https://generativelanguage.googleapis.com/v1beta';
const geminiCfg = () => Object.assign({ key: '', model: 'gemini-2.5-flash', ligado: true }, ajustes().gemini || {});
const geminiAtivo = () => { const g = geminiCfg(); return !!g.key && g.ligado !== false && navigator.onLine !== false; };
function esquemaGemini(sc) {
  if (!sc || typeof sc !== 'object') return sc;
  const o = {};
  if (sc.type) o.type = String(sc.type).toUpperCase();
  if (sc.description) o.description = sc.description;
  if (sc.enum) o.enum = sc.enum;
  if (sc.properties) { o.properties = {}; Object.keys(sc.properties).forEach(k => { o.properties[k] = esquemaGemini(sc.properties[k]); }); }
  if (sc.items) o.items = esquemaGemini(sc.items);
  if (sc.required) o.required = sc.required;
  return o;
}
const G_FERRAMENTAS = () => [{ functionDeclarations: IA_FERRAMENTAS.map(f => ({ name: f.name, description: f.description, parameters: esquemaGemini(f.input_schema) })) }];
const G_SISTEMA = () => IA_SISTEMA + '\n\nPrivacidade: nos dados que você recebe, as clientes aparecem só com as iniciais. Quando a pessoa disser o nome de uma cliente, use o nome como ela disse.';
let _gModelos = null;
async function modelosGemini(key) {
  if (_gModelos && _gModelos.key === key) return _gModelos.lista;
  const r = await fetch(`${G_URL}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || 'Não consegui listar os modelos do Gemini.');
  const ver = n => (n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1] * 1;
  // flash primeiro (melhor), depois flash-lite (mais leve), do mais novo para o mais antigo
  const lista = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini-[\d.]+-flash/i.test(m.name) && !/image|tts|audio|live|embed|exp|preview|thinking/i.test(m.name))
    .map(m => m.name.replace(/^models\//, ''))
    .sort((x, y) => (/lite/.test(x) - /lite/.test(y)) || ver(y) - ver(x));
  _gModelos = { key, lista };
  return lista;
}
async function escolherModeloGemini(key) {
  const l = await modelosGemini(key);
  if (!l.length) throw new Error('Nenhum modelo Gemini disponível para esta chave.');
  return l[0];
}
const esperar = ms => new Promise(r => setTimeout(r, ms));
/* pensar menos = responder mais rápido (cada geração do Gemini aceita um ajuste diferente) */
let _semThinking = {};
function configGeracao(m) {
  const c = { temperature: 0.3 };
  if (_semThinking[m]) return c;
  if (/gemini-2\.5-flash/.test(m)) c.thinkingConfig = { thinkingBudget: 0 };
  else if (/gemini-[3-9]/.test(m)) c.thinkingConfig = { thinkingLevel: 'low' };
  return c;
}
function statusIA(t) { const b = $('#iaLoad'); if (b) b.dataset.txt = t || ''; }
async function chamarGemini(contents, tent = 0, modelo = null) {
  const g = geminiCfg(), m = modelo || g.model;
  const comFoto = JSON.stringify(contents).includes('inlineData');
  const prazo = comFoto ? 45000 : 25000;
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), prazo);
  let res, j, demorou = false;
  statusIA(tent ? 'Tentando outro modelo do Gemini…' : comFoto ? 'Lendo a foto…' : 'Pensando…');
  try {
    res = await fetch(`${G_URL}/models/${encodeURIComponent(m)}:generateContent`, {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': g.key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: G_SISTEMA() }] }, contents, tools: G_FERRAMENTAS(), generationConfig: configGeracao(m) })
    });
    j = await res.json().catch(() => ({}));
  } catch (e) {
    if (e.name !== 'AbortError') { clearTimeout(timer); throw new Error('Sem conexão com o Gemini. Confira a internet.'); }
    demorou = true;
  }
  clearTimeout(timer);
  if (demorou) {
    if (tent < 2) {
      let lista = []; try { lista = await modelosGemini(g.key); } catch (e) {}
      const prox = lista.find(x => x !== m && /lite/.test(x)) || lista.find(x => x !== m);
      if (prox) return chamarGemini(contents, tent + 1, prox);
    }
    throw new Error('O Gemini demorou demais para responder. Tente de novo daqui a pouco.');
  }
  if (res.ok) { j._modelo = m; return j; }
  const msg = (j.error && j.error.message) || '';
  if (res.status === 400 && /thinking/i.test(msg) && !_semThinking[m]) { _semThinking[m] = true; return chamarGemini(contents, tent, m); }
  // modelo que não existe mais: escolhe outro e guarda
  if ((res.status === 404 || /not found|is not supported/i.test(msg)) && !modelo && tent === 0) {
    const novo = await escolherModeloGemini(g.key);
    put('ajustes', Object.assign(ajustes(), { gemini: Object.assign(geminiCfg(), { model: novo }) }));
    return chamarGemini(contents, 1, novo);
  }
  // sobrecarga ou limite do modelo: espera, tenta de novo e depois troca de modelo grátis
  const sobrecarga = res.status === 503 || res.status === 500 || /high demand|overloaded|unavailable|try again later/i.test(msg);
  const limite = res.status === 429;
  if ((sobrecarga || limite) && tent < 4) {
    if (sobrecarga && tent === 0) { await esperar(1500); return chamarGemini(contents, 1, m); }
    let lista = [];
    try { lista = await modelosGemini(g.key); } catch (e) {}
    const prox = lista[lista.indexOf(m) + 1] || lista.find(x => x !== m && x !== g.model);
    if (prox && prox !== m) return chamarGemini(contents, tent + 1, prox);
  }
  if (sobrecarga) throw new Error('O Gemini está com muita procura agora. Tente de novo em alguns minutos.');
  if (limite) throw new Error('O limite grátis do Gemini acabou por hoje. Amanhã volta; até lá, use “Copiar para o Claude”.');
  if (/api key|api_key|invalid.*key|unauthenticated/i.test(msg) || res.status === 401) throw new Error('A chave do Gemini não foi aceita. Confira se copiou inteira em Mais → Assistente.');
  if (res.status === 403) throw new Error('A chave do Gemini não tem permissão. Crie outra em aistudio.google.com/apikey.');
  throw new Error('O Gemini respondeu com erro (' + res.status + '). Tente de novo.');
}
async function conversarGemini(texto, imagem) {
  const parts = [];
  if (imagem) parts.push({ inlineData: { mimeType: 'image/jpeg', data: imagem } });
  parts.push({ text: (iaEstado.gHist.length ? `[Hoje: ${hoje()}] ` : contextoInicial() + '\n') + (texto || 'Registre a compra desta nota fiscal.') });
  iaEstado.gHist.push({ role: 'user', parts });
  for (let volta = 0; volta < 8; volta++) {
    const r = await chamarGemini(iaEstado.gHist);
    const cand = r.candidates && r.candidates[0];
    if (!cand || !cand.content || !(cand.content.parts || []).length) {
      iaEstado.gHist.pop();
      bolha('ia', cand && /SAFETY|BLOCK|PROHIBITED/.test(cand.finishReason || '') ? 'Não consigo ajudar com esse pedido.' : 'Não recebi resposta do Gemini. Tente de novo.');
      return;
    }
    iaEstado.gHist.push(Object.assign({ role: 'model' }, cand.content));
    const ps = cand.content.parts;
    ps.filter(p => p.text && !p.thought && p.text.trim()).forEach(p => bolha('ia', p.text.trim()));
    const calls = ps.filter(p => p.functionCall).map(p => p.functionCall);
    if (!calls.length) return;
    const resp = calls.map(c => ({ c, out: null }));
    resp.forEach(x => { if (x.c.name === 'consultar') x.out = consultarDados(x.c.args && x.c.args.assunto, true); else if (!ACOES[x.c.name]) x.out = 'Ação desconhecida.'; });
    const escritas = resp.filter(x => x.out == null);
    if (escritas.length) {
      let linhas = null;
      try { linhas = escritas.flatMap(x => ACOES[x.c.name].descrever(x.c.args || {})); } catch (e) {}
      if (!linhas) escritas.forEach(x => { x.out = 'Dados incompletos para esta ação. Pergunte o que falta.'; });
      else {
        const ok = await confirmar(linhas);
        escritas.forEach(x => {
          if (!ok) { x.out = 'A pessoa cancelou esta ação. Não tente de novo sem ela pedir.'; return; }
          try { x.out = ACOES[x.c.name].executar(x.c.args || {}).join(' '); } catch (e) { x.out = 'Erro ao executar: ' + e.message; }
        });
        if (ok) render();
      }
    }
    iaEstado.gHist.push({ role: 'user', parts: resp.map(x => ({ functionResponse: Object.assign(x.c.id ? { id: x.c.id } : {}, { name: x.c.name, response: { resultado: x.out } }) })) });
  }
}

/* ================= ponte grátis com o app do Claude (plano Pro) ================= */
function pedidoLivre(pergunta) {
  const d = new Date();
  let dados = ['sabores', 'estoque', 'receitas', 'fabricacoes', 'pedidos', 'cobrancas', 'financas', 'custos'].map(x => `## ${x}\n${consultarDados(x)}`).join('\n\n');
  if (dados.length > 16000) dados = dados.slice(0, 16000) + '\n(…dados cortados)';
  const acoes = IA_FERRAMENTAS.filter(f => f.name !== 'consultar').map(f => `- ${f.name}: ${f.description} Campos: ${JSON.stringify(f.input_schema.properties)}`).join('\n');
  return `Você está me ajudando com o Bia App, o aplicativo da minha confeitaria de bolos de pote (Bia Gourmet). Hoje é ${DIAS[d.getDay()]}, ${hoje().split('-').reverse().join('/')}.

MEU PEDIDO: ${pergunta}

Responda em português, curto, como no WhatsApp. Use os dados do app que estão no fim desta mensagem; não invente números.
Se o pedido for para mudar algo no app, termine a resposta com um bloco exatamente neste formato (eu copio e colo no app, que pede minha confirmação antes de gravar):

BIA-ACOES
[{"acao": "nome_da_acao", "dados": {}}]

Ações que o app entende:
${acoes}

Regras do bloco: JSON válido; use exatamente os nomes que já existem nos dados abaixo; valores em reais como número (ex.: 14.5); datas AAAA-MM-DD; se faltar alguma informação, me pergunte antes de montar o bloco.
Conversões comuns que você pode usar avisando: lata de leite condensado 395 g, caixinha de creme de leite 200 g, lata de leite em pó 380 g; 1 xícara: farinha 120 g, açúcar 180 g, chocolate em pó 90 g, coco ralado 80 g; 1 colher de sopa: açúcar 12 g, chocolate em pó 6 g, manteiga 14 g.
Custo dos potes: cada sabor tem uma composição (sabor_composicao) com as receitas de massa e recheio e quantos potes cada uma rende (faixa "15 a 20" vira a média), mais o que vai só naquele sabor por pote (cobertura, fruta, pote, colher, etiqueta). Gás, luz e gasolina são divididos por pote em Mais → Gás, luz e gasolina.

DADOS ATUAIS DO APP:
${dados}`;
}
async function processarRespostaClaude(txt) {
  const i = txt.indexOf('BIA-ACOES');
  const antes = txt.slice(0, i).replace(/```[a-z]*\s*$/i, '').trim();
  if (antes) bolha('ia', antes.length > 600 ? antes.slice(0, 600) + '…' : antes);
  const resto = txt.slice(i + 9), ini = resto.indexOf('['), fim = resto.lastIndexOf(']');
  let arr = null;
  try { arr = JSON.parse(resto.slice(ini, fim + 1)); } catch (e) {}
  if (!Array.isArray(arr)) { bolha('ia', 'Não consegui ler o bloco BIA-ACOES. Copie a resposta inteira do Claude e cole de novo.'); return; }
  const validas = arr.filter(x => x && ACOES[x.acao]), ignoradas = arr.length - validas.length;
  if (!validas.length) { bolha('ia', 'O bloco não tem nenhuma ação que o app conheça.'); return; }
  let linhas;
  try { linhas = validas.flatMap(x => ACOES[x.acao].descrever(x.dados || {})); } catch (e) { bolha('ia', 'Alguma ação veio com dados incompletos. Peça ao Claude para conferir o bloco.'); return; }
  if (ignoradas) linhas.push(`(${ignoradas} ${ignoradas === 1 ? 'ação desconhecida será ignorada' : 'ações desconhecidas serão ignoradas'})`);
  const ok = await confirmar(linhas);
  if (!ok) { bolha('ia', 'Cancelado. Nada foi gravado.'); return; }
  const res = [];
  validas.forEach(x => { try { res.push(...ACOES[x.acao].executar(x.dados || {})); } catch (e) { res.push('Erro: ' + e.message); } });
  bolha('ia', res.join('\n')); render();
}
function oferecerClaude(pergunta, motivo) {
  iaEstado.ultimaPergunta = pergunta;
  bolha('ia', (motivo ? motivo + '\n\n' : '') + 'Posso montar essa pergunta para o app do Claude, grátis no seu plano:\n1. Toque em “Copiar para o Claude”.\n2. No app do Claude, cole e envie.\n3. Copie a resposta e toque em “Colar resposta” aqui.',
    `<div class="card-actions" style="margin-top:8px"><button type="button" class="btn primary small" data-livre="copiar">${I.copy}Copiar para o Claude</button><button type="button" class="btn small" data-livre="colar">Colar resposta</button></div>`);
}

/* ================= tela do assistente ================= */
function bolha(quem, texto, extra) {
  iaEstado.msgs.push({ quem, texto, extra });
  const log = $('#iaLog'); if (!log) return;
  log.insertAdjacentHTML('beforeend', htmlBolha(iaEstado.msgs[iaEstado.msgs.length - 1], iaEstado.msgs.length - 1));
  log.scrollTop = log.scrollHeight;
}
const htmlBolha = (m) => `<div class="bolha ${m.quem}">${esc(m.texto).replace(/\n/g, '<br>')}${m.extra || ''}</div>`;
let confirmarResolve = null;
function confirmar(linhas) {
  return new Promise(res => {
    const id = 'cf' + Date.now();
    confirmarResolve = v => { const c = $('#' + id); if (c) c.querySelectorAll('button').forEach(b => { b.disabled = true; }); if (c) c.insertAdjacentHTML('beforeend', `<span class="cf-res ${v ? 'up' : 'muted'}">${v ? 'Confirmado' : 'Cancelado'}</span>`); confirmarResolve = null; res(v); };
    bolha('cf', 'Confirma?', `<div class="cf" id="${id}"><ul>${linhas.map(l => /^•\s*/.test(l) ? `<li class="sub">${esc(l.replace(/^•\s*/, ''))}</li>` : `<li>${esc(l)}</li>`).join('')}</ul><div class="card-actions"><button type="button" class="btn primary small" data-cf="1">${I.check}Confirmar</button><button type="button" class="btn small" data-cf="0">Cancelar</button></div></div>`);
  });
}
async function processar(texto, imagem) {
  if (iaEstado.ocupado) return;
  texto = (texto || '').trim();
  if (!texto && !imagem) return;
  if (/BIA-ACOES/.test(texto)) {
    bolha('eu', 'Resposta do Claude colada');
    iaEstado.ocupado = true; carregando(true);
    try { await processarRespostaClaude(texto); } catch (e) { bolha('ia', 'Deu um erro: ' + e.message); }
    iaEstado.ocupado = false; carregando(false); return;
  }
  bolha('eu', texto || 'Foto da nota fiscal', imagem ? '<span class="anexo">📷 foto anexada</span>' : '');
  iaEstado.ocupado = true; carregando(true);
  try {
    const emConversa = iaEstado.hist.length || iaEstado.gHist.length;
    const local = !imagem && !emConversa ? motorLocal(texto) : null;
    if (local && (local.acao || !(iaDisponivel() || geminiAtivo()) || iaEstado.pendente)) {
      if (local.texto) bolha('ia', local.texto);
      if (local.acao) {
        const ok = await confirmar(ACOES[local.acao].descrever(local.args));
        if (ok) { bolha('ia', ACOES[local.acao].executar(local.args).join('\n')); render(); }
      }
    } else if (geminiAtivo()) {
      try { await conversarGemini(texto, imagem); }
      catch (e) {
        iaEstado.gHist = [];
        if (local && local.texto) bolha('ia', local.texto);
        else oferecerClaude(texto, e.message);
      }
    } else if (iaDisponivel()) {
      try { await conversarIA(texto, imagem); cfg.iaFalhou = 0; cfg.iaOk = true; saveCfg(); }
      catch (e) {
        if (e.semFuncao) { cfg.iaFalhou = Date.now(); saveCfg(); }
        iaEstado.hist = [];
        if (local && local.texto) bolha('ia', local.texto);
        else oferecerClaude(texto, e.semFuncao ? '' : 'Não consegui falar com a inteligência artificial: ' + e.message);
      }
    } else if (local && local.texto) {
      bolha('ia', local.texto);
    } else {
      oferecerClaude(texto, 'Esse pedido eu não consigo resolver sozinho aqui no aparelho.');
    }
  } catch (e) { bolha('ia', 'Deu um erro: ' + e.message); }
  iaEstado.ocupado = false; carregando(false);
}
function carregando(on) { const b = $('#iaLoad'); if (b) { b.hidden = !on; if (!on) b.dataset.txt = ''; } const s = $('#iaEnviar'); if (s) s.disabled = on; }
function abrirAssistente() {
  const modoIA = geminiAtivo() || (iaDisponivel() && cfg.iaOk);
  abrirFolha('Assistente', `<div class="ia-wrap">
    <div class="ia-log" id="iaLog">${iaEstado.msgs.length ? iaEstado.msgs.map(htmlBolha).join('') : `<div class="bolha ia">Oi! Pode falar ou escrever. ${modoIA ? 'Posso mexer no app, tirar dúvidas e ler fotos de nota fiscal.' : 'Resolvo aqui mesmo, por exemplo:<br>• ' + EXEMPLOS.slice(0, 5).map(esc).join('<br>• ') + '<br><br>Para dúvidas e pedidos livres, eu preparo a pergunta para o app do Claude, grátis no seu plano.'}</div>`}
      <div class="bolha ia carregando" id="iaLoad" hidden><i></i><i></i><i></i></div></div>
    <div class="ia-barra">
      ${geminiAtivo() || iaDisponivel() ? `<label class="ia-ic" for="iaFoto" aria-label="Foto da nota fiscal">${I.camera}</label><input type="file" id="iaFoto" accept="image/*" hidden>` : ''}
      <textarea id="iaTexto" rows="1" placeholder="Fale ou escreva…" enterkeyhint="send"></textarea>
      <button type="button" class="ia-ic mic" id="iaMic" aria-label="Falar">${I.mic}</button>
      <button type="button" class="ia-ic env" id="iaEnviar" aria-label="Enviar">${I.send}</button>
    </div>
    <div class="ia-rodape"><span>${geminiAtivo() ? 'Com Gemini (grátis)' : modoIA ? 'Com inteligência artificial (API paga)' : 'Grátis · comandos no aparelho e perguntas pelo app do Claude'}</span>${iaEstado.msgs.length ? '<button type="button" class="link" id="iaNova">Nova conversa</button>' : ''}</div></div>`, root => {
    root.classList.add('ia-body');
    const ta = $('#iaTexto', root), log = $('#iaLog', root);
    log.scrollTop = log.scrollHeight;
    const enviar = () => { const t = ta.value; ta.value = ''; ta.style.height = ''; processar(t); };
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } });
    ta.addEventListener('input', () => { ta.style.height = ''; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; });
    $('#iaEnviar', root).addEventListener('click', enviar);
    $('#iaMic', root).addEventListener('click', () => ouvir(ta, enviar));
    const nova = $('#iaNova', root); if (nova) nova.addEventListener('click', () => { iaEstado.msgs = []; iaEstado.hist = []; iaEstado.gHist = []; iaEstado.pendente = null; fecharFolha(); abrirAssistente(); });
    const foto = $('#iaFoto', root);
    if (foto) foto.addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return; foto.value = '';
      if (!geminiAtivo() && !iaDisponivel()) { bolha('ia', 'Para ler a foto de graça: Finanças → Compras → Registrar pela foto da nota. Lá eu preparo o pedido para o app do Claude.'); return; }
      try { const b64 = (await lerFotoGrande(f)).split(',')[1]; processar(ta.value, b64); ta.value = ''; } catch (er) { toast('Não foi possível abrir a foto'); }
    });
    log.addEventListener('click', async e => {
      const b = e.target.closest('[data-cf]'); if (b && confirmarResolve) { confirmarResolve(b.dataset.cf === '1'); return; }
      const l = e.target.closest('[data-livre]'); if (!l) return;
      if (l.dataset.livre === 'copiar') {
        const txt = pedidoLivre(iaEstado.ultimaPergunta || '');
        try { await navigator.clipboard.writeText(txt); toast('Copiado! Abra o app do Claude e cole.'); }
        catch (er) { ta.value = txt; ta.select(); toast('Texto selecionado: toque em Copiar'); }
      } else {
        try { const t = await navigator.clipboard.readText(); if (t && /BIA-ACOES/.test(t)) { processar(t); return; } if (t) { toast('A resposta copiada não tem o bloco BIA-ACOES'); return; } } catch (er) {}
        ta.focus(); toast('Toque e segure na caixa de texto, escolha Colar e envie');
      }
    });
    if (!('ontouchstart' in window)) setTimeout(() => ta.focus(), 200);
  });
  sheetOnClose = () => { pararOuvir(); if (confirmarResolve) confirmarResolve(false); };
}
async function lerFotoGrande(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = err; i.src = url; });
    const sc = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- microfone ---------- */
function pararOuvir() { if (iaEstado.ouvindo) { try { iaEstado.ouvindo.stop(); } catch (e) {} iaEstado.ouvindo = null; } const m = $('#iaMic'); if (m) m.classList.remove('on'); }
function ouvir(ta, enviar) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (iaEstado.ouvindo) { pararOuvir(); return; }
  if (!SR) { ta.focus(); toast('Toque no microfone do teclado para ditar'); return; }
  const r = new SR(); r.lang = 'pt-BR'; r.interimResults = true; r.continuous = false;
  let final = '';
  r.onresult = e => { let t = ''; for (const res of e.results) { t += res[0].transcript; if (res.isFinal) final = t; } ta.value = t; };
  r.onerror = e => { pararOuvir(); if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { ta.focus(); toast('Microfone bloqueado. Use o microfone do teclado.'); } };
  r.onend = () => { const tinha = !!iaEstado.ouvindo; pararOuvir(); if (tinha && (final || ta.value).trim()) enviar(); };
  try { r.start(); iaEstado.ouvindo = r; $('#iaMic').classList.add('on'); } catch (e) { ta.focus(); toast('Toque no microfone do teclado para ditar'); }
}

/* ---------- configuração da inteligência artificial ---------- */
function vIA() {
  const ok = cfg.iaOk && !cfg.iaOff, g = geminiCfg();
  const html = `<div class="kpis"><div class="kpi hero"><span class="l">Gemini (grátis)</span><span class="n" style="font-size:22px">${g.key ? (g.ligado === false ? 'Desligado' : 'Ligado') : 'Ainda não configurado'}</span>
      <span class="d">${g.key ? 'O assistente entende qualquer pedido, tira dúvidas, lê fotos de nota e muda o app depois que você confirma.' : 'Crie uma chave grátis do Google e cole abaixo.'}</span></div></div>
    <form class="f" id="fGem">
      ${fld('g-key', 'Chave do Gemini', `<input id="g-key" name="key" value="${esc(g.key)}" placeholder="Cole aqui a chave (começa com AIza…)" autocapitalize="off" autocorrect="off" spellcheck="false" class="mono">`, 'A chave fica guardada na conta da Bia Gourmet e vale para os dois iPhones.')}
      ${g.key ? `<label class="check"><input type="checkbox" name="ligado" ${g.ligado === false ? '' : 'checked'}> Usar o Gemini no assistente</label>` : ''}
      <button class="btn primary block">${I.spark}Salvar e testar</button><p class="hint" id="gRes">${g.key ? 'Modelo: ' + esc(g.model) : ''}</p></form>
    <section class="sec"><div class="sec-h"><h2>Como criar a chave grátis</h2></div><div class="note"><ol class="steps">
      <li>Abra <b>aistudio.google.com/apikey</b> no Safari e entre com sua conta Google (o Gmail).</li>
      <li>Toque em <b>Create API key</b> (Criar chave de API). Se pedir, aceite os termos e crie um projeto.</li>
      <li>Copie a chave (começa com <b>AIza</b>), cole acima e toque em <b>Salvar e testar</b>.</li></ol></div>
      <div class="note"><div><b>Grátis:</b> não cadastre cartão no Google. Sem cartão, nada é cobrado; se passar do limite do dia, o Gemini só para até o dia seguinte. <b>Privacidade:</b> o app não envia nomes nem telefones das clientes; na faixa grátis o Google pode usar as conversas para melhorar os produtos dele.</div></div></section>
    <details class="sec"><summary class="eyebrow">Claude direto no app (pago, opcional)</summary>
    <div class="kpis"><div class="kpi"><span class="l">Claude pela API</span><span class="n" style="font-size:18px"><div class="kpis"><div class="kpi hero"><span class="l">Inteligência artificial</span>${!cfg.session ? 'Falta a sincronização' : cfg.iaOff ? 'Desligada' : ok ? 'Ligada' : 'Não configurada'}</span>
      <span class="d">${ok ? 'O assistente entende qualquer pedido, tira dúvidas e lê fotos de nota.' : 'Sem ela, o assistente já entende os comandos mais comuns de estoque, sabores e cardápio.'}</span></div></div>
    <div class="note acc"><div><b>Não precisa ligar isto para usar o assistente.</b> Ele já funciona de graça: entende os comandos mais comuns no próprio aparelho e, para o resto, prepara a pergunta para você colar no app do Claude do seu plano Pro. Esta opção abaixo é só para quem quiser a IA direto dentro do app, que é <b>paga à parte</b>.</div></div>
    ${cfg.session ? `<button class="btn primary block" id="iaTestar">${I.spark}Testar conexão</button><p class="hint" id="iaTesteRes"></p>` : '<button class="btn primary block" data-act="ir-sub" data-id="sync">Configurar sincronização primeiro</button>'}
    ${cfg.session ? `<label class="check"><input type="checkbox" id="iaLigada" ${cfg.iaOff ? '' : 'checked'}> Usar a inteligência artificial no assistente</label>` : ''}
    <section class="sec"><div class="sec-h"><h2>Como ligar (uma vez só)</h2></div><div class="note"><ol class="steps">
      <li>Crie uma conta em <b>console.anthropic.com</b>, coloque créditos (a partir de US$ 5) e crie uma <b>API key</b>. É separado do plano Pro do Claude.</li>
      <li>No Supabase, abra <b>Edge Functions → Secrets</b> e crie o segredo <b>ANTHROPIC_API_KEY</b> com essa chave. Ela fica só no servidor, nunca no app.</li>
      <li>Em <b>Edge Functions → Deploy a new function → Via Editor</b>, dê o nome <b>assistente</b>, cole o código do arquivo <b>supabase/functions/assistente/index.ts</b> do GitHub do app e toque em <b>Deploy</b>.</li>
      <li>Volte aqui e toque em <b>Testar conexão</b>.</li></ol></div></section>
    <div class="note"><div><b>Custo:</b> cada mensagem custa alguns centavos de real, cobrados pela Anthropic. Não é necessário: o Gemini acima é grátis.</div></div></details>`;
  return {
    title: 'Assistente', back: voltar, html, mount() {
      $('#fGem').addEventListener('submit', async e => {
        e.preventDefault();
        const f = e.target, key = f.key.value.trim(), out = $('#gRes'), bt = f.querySelector('button');
        if (!key) { put('ajustes', Object.assign(ajustes(), { gemini: Object.assign(geminiCfg(), { key: '' }) })); toast('Chave removida'); render(); return; }
        put('ajustes', Object.assign(ajustes(), { gemini: Object.assign(geminiCfg(), { key, ligado: f.ligado ? f.ligado.checked : true }) }));
        bt.disabled = true; out.textContent = 'Testando…';
        try {
          const r = await chamarGemini([{ role: 'user', parts: [{ text: 'Responda só: tudo certo' }] }]);
          const t = ((r.candidates || [])[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join(' ').trim();
          render(); const o2 = $('#gRes'); if (o2) o2.innerHTML = `<span class="up">Funcionando! Modelo ${esc(r._modelo || geminiCfg().model)} respondeu: “${esc(t)}”</span>`;
        } catch (er) { render(); const o2 = $('#gRes'); if (o2) o2.innerHTML = `<span class="down">${esc(er.message)}</span>`; }
      });
      const lig = $('#iaLigada'); if (lig) lig.addEventListener('change', () => { cfg.iaOff = !lig.checked; saveCfg(); render(); });
      const bt = $('#iaTestar'); if (!bt) return;
      bt.addEventListener('click', async () => {
        const out = $('#iaTesteRes'); bt.disabled = true; out.textContent = 'Testando…';
        try {
          const r = await chamarIA([{ role: 'user', content: 'Responda só: tudo certo' }]);
          const t = (r.content || []).filter(b => b.type === 'text').map(b => b.text).join(' ');
          cfg.iaOk = true; cfg.iaFalhou = 0; cfg.iaOff = false; saveCfg(); out.innerHTML = `<span class="up">Funcionando! Resposta: “${esc(t.trim())}”</span>`;
        } catch (e) { cfg.iaOk = false; saveCfg(); out.innerHTML = `<span class="down">${esc(e.message)}</span>`; }
        bt.disabled = false;
      });
    }
  };
}

document.addEventListener('click', e => {
  if (e.target.closest('[data-act="assistente"]')) { if (!$('#sheet').hidden) { sheetOnClose = abrirAssistente; fecharFolha(); } else abrirAssistente(); }
});
