/* Página pública de pedidos da Bia Gourmet: mostra só o cardápio e envia o pedido. */
'use strict';
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = c => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((c || 0) / 100);
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const soDigitos = s => String(s || '').replace(/\D/g, '');
  const cfg = window.BIA_SUPABASE || {};
  const loja = new URLSearchParams(location.search).get('l') || '';
  const main = $('#loja');
  const qtd = {};
  let cardapio = null;
  const E = window.BiaEntrega;
  const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const dataBr = d => d.split('-').reverse().join('/');
  /* ----- Pix copia e cola (o mesmo padrão do app do banco: BR Code do Banco Central) ----- */
  const emv = (id, v) => { v = String(v); return id + pad(v.length) + v; };
  function crc16(t) {
    let c = 0xFFFF;
    for (let i = 0; i < t.length; i++) { c ^= t.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; }
    return c.toString(16).toUpperCase().padStart(4, '0');
  }
  const limpa = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim();
  function pixCopiaCola(pix, valor, ref) {
    const p = emv('00', '01') + emv('26', emv('00', 'br.gov.bcb.pix') + emv('01', pix.chave)) + emv('52', '0000') + emv('53', '986') +
      emv('54', (valor / 100).toFixed(2)) + emv('58', 'BR') + emv('59', limpa(pix.nome).slice(0, 25)) + emv('60', limpa(pix.cidade).slice(0, 15)) +
      emv('62', emv('05', (limpa(ref).replace(/\s/g, '') || '***').slice(0, 25))) + '6304';
    return p + crc16(p);
  }
  const novoId = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));

  // taxa de entrega: o cálculo pelo mapa (taxaCheia) e o resultado com o desconto pela quantidade
  let ent = null, calculando = null, timerEnt = null;

  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3000); }
  function falha(msg) { $('#recado').textContent = msg; }

  async function carregar() {
    if (!cfg.url || !cfg.key || !/^[0-9a-f-]{36}$/i.test(loja)) { falha('Este link de pedidos está incompleto. Peça um link novo para a Bia Gourmet.'); return; }
    try {
      const r = await fetch(`${cfg.url}/rest/v1/cardapio?select=dados&owner=eq.${loja}`, { headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key } });
      const rows = await r.json();
      if (!r.ok || !rows.length) throw new Error();
      cardapio = rows[0].dados;
    } catch (e) { falha('Não foi possível carregar o cardápio agora. Tente de novo em alguns minutos.'); return; }
    montar();
  }

  function montar() {
    const c = cardapio;
    document.title = (c.empresa || 'Bia Gourmet') + ' · Faça seu pedido';
    const wa = soDigitos(c.whatsapp);
    const waLink = wa ? 'https://wa.me/' + (wa.length <= 11 ? '55' + wa : wa) : '';
    if (!c.aberta) {
      falha('No momento não estamos recebendo pedidos pelo link.');
      if (waLink) main.insertAdjacentHTML('beforeend', `<a class="btn wa block" href="${waLink}" target="_blank" rel="noopener">Falar no WhatsApp</a>`);
      return;
    }
    $('#recado').textContent = c.recado || 'Escolha os sabores, a quantidade e a data. A gente confirma pelo WhatsApp.';
    const min = new Date(); min.setDate(min.getDate() + (Number(c.antecedencia) || 0));
    // dias de entrega escolhidos pela loja (ex.: 5, 6 e 7 e depois 19, 20 e 21): só eles aparecem
    const dias = (c.dias || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= ymd(new Date())).sort();
    const ce = E.config(c.entrega), retirada = !!ce.retirada;
    const campoData = dias.length
      ? `<div class="fld"><span class="lbl">Para quando?</span><div class="dias" role="radiogroup" aria-label="Dia da entrega">${dias.map(d => {
          const dt = new Date(d + 'T12:00:00');
          return `<label class="dia"><input class="sr" type="radio" name="data" value="${d}"><span><small>${SEMANA[dt.getDay()]}</small><b>${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}</b></span></label>`;
        }).join('')}</div><span class="hint">Entregamos só nestes dias.</span></div>`
      : `<div class="fld"><label for="c-data">Para quando?</label><input id="c-data" name="data" type="date" min="${ymd(min)}" value="${ymd(min)}" required>
          <span class="hint">${Number(c.antecedencia) ? 'Pedidos com pelo menos ' + c.antecedencia + (Number(c.antecedencia) === 1 ? ' dia' : ' dias') + ' de antecedência.' : ''}</span></div>`;
    const gratisTxt = ce.gratis.length ? 'Entrega grátis: ' + ce.gratis.join(', ') + '.' : '';
    const qtdTxt = ce.gratisAPartir > 0 ? ` Levando ${ce.gratisAPartir} bolos ou mais, a entrega é grátis em qualquer lugar${ce.descontoPorBolo ? `; antes disso, cada bolo a mais desconta ${brl(ce.descontoPorBolo)} da entrega` : ''}.` : '';
    main.insertAdjacentHTML('beforeend', `
      <section class="sec"><div class="sec-h"><h2>Sabores</h2><span class="eyebrow">preço por pote</span></div>
        <div class="stack">${(c.sabores || []).map(s => `<div class="sabor" data-id="${esc(s.id)}">
          ${s.foto ? `<img class="foto" src="${s.foto}" alt="${esc(s.nome)}">` : `<span class="foto">${esc((s.nome || '?')[0])}</span>`}
          <div class="info"><b>${esc(s.nome)}</b>${s.descricao ? `<small>${esc(s.descricao)}</small>` : ''}
            <div class="linha"><span class="preco">${brl(s.preco)}</span>
              <div class="stepper"><button type="button" data-q="-1" aria-label="Menos ${esc(s.nome)}">−</button><input value="0" readonly aria-label="Quantidade de ${esc(s.nome)}"><button type="button" data-q="1" aria-label="Mais ${esc(s.nome)}">+</button></div></div></div></div>`).join('') || '<div class="empty"><p>Nenhum sabor disponível agora.</p></div>'}</div></section>
      <form class="f" id="fPedir" novalidate>
        <div class="sec-h"><h2>Seus dados</h2></div>
        <div class="fld"><label for="c-nome">Seu nome</label><input id="c-nome" name="nome" autocomplete="name" autocapitalize="words" required maxlength="80"></div>
        <div class="fld"><label for="c-wa">WhatsApp</label><input id="c-wa" name="wa" inputmode="tel" autocomplete="tel" placeholder="(11) 90000-0000" required maxlength="30"></div>
        ${campoData}
        ${retirada ? `<div class="fld"><label for="c-modo">Entrega ou retirada?</label><select id="c-modo" name="modo"><option>Entrega</option><option>Retirada</option></select></div>` : '<input type="hidden" name="modo" value="Entrega">'}
        <div id="endBox">
          <div class="fld"><label for="c-rua">Rua e número da entrega</label><input id="c-rua" name="rua" autocomplete="address-line1" placeholder="Ex.: Rua das Flores, 123" maxlength="120" required></div>
          <div class="fld"><label for="c-bairro">Bairro</label><input id="c-bairro" name="bairro" autocomplete="address-level3" placeholder="Ex.: Vila Verde" maxlength="60" required></div>
          <div class="fld"><label for="c-comp">Complemento ou ponto de referência</label><input id="c-comp" name="comp" placeholder="Opcional" maxlength="80"></div>
          <div class="taxa-box" id="taxaBox" aria-live="polite"><span class="hint">${esc(gratisTxt + qtdTxt)}</span></div>
        </div>
        <div class="fld"><span class="lbl">Pagamento</span>
          <div class="pagar">
            <label class="opcao"><input type="radio" name="quando" value="entrega" checked><span><b>Pagar na entrega</b><small>Pix, dinheiro ou cartão na hora de receber</small></span></label>
            ${c.pix ? `<label class="opcao"><input type="radio" name="quando" value="agora"><span><b>Pagar agora pelo Pix</b><small>Depois de enviar, aparece o código Pix com o valor certinho</small></span></label>` : ''}
          </div>
          <div id="formaBox"><label for="c-forma" class="sub">Como vai pagar na entrega?</label><select id="c-forma" name="forma"><option>Pix</option><option>Dinheiro</option><option>Cartão de crédito</option><option>Cartão de débito</option></select></div>
        </div>
        <div class="fld"><label for="c-obs">Observações</label><textarea id="c-obs" name="obs" rows="2" maxlength="300" placeholder="Ex.: é presente, horário preferido…"></textarea></div>
      </form>
      ${waLink ? `<p class="sub" style="text-align:center">Dúvidas? <a href="${waLink}" target="_blank" rel="noopener">Fale no WhatsApp</a></p>` : ''}`);
    document.body.insertAdjacentHTML('beforeend', `<div class="barra"><div class="barra-in"><span><small id="nPotes">Nenhum pote escolhido</small><b id="tot">${brl(0)}</b></span>
      <button class="btn primary" id="enviar" type="button">Enviar pedido</button></div></div>`);
    main.addEventListener('click', e => {
      const b = e.target.closest('[data-q]'); if (!b) return;
      const card = b.closest('.sabor'), id = card.dataset.id;
      qtd[id] = Math.max(0, (qtd[id] || 0) + Number(b.dataset.q));
      card.querySelector('input').value = qtd[id];
      card.classList.toggle('on', qtd[id] > 0);
      mostrarTaxa(); total();
    });
    document.querySelectorAll('input[name="quando"]').forEach(r => r.addEventListener('change', () => { $('#formaBox').hidden = $('#fPedir').quando.value !== 'entrega'; }));
    if ($('#c-modo')) $('#c-modo').addEventListener('change', e => { $('#endBox').hidden = e.target.value !== 'Entrega'; ent = null; mostrarTaxa(); total(); });
    ['#c-rua', '#c-bairro'].forEach(sel => $(sel).addEventListener('input', () => { clearTimeout(timerEnt); ent = null; mostrarTaxa(); total(); timerEnt = setTimeout(calcularEntrega, 1200); }));
    ['#c-rua', '#c-bairro'].forEach(sel => $(sel).addEventListener('change', () => { clearTimeout(timerEnt); calcularEntrega(); }));
    $('#enviar').addEventListener('click', enviar);
  }

  const bolos = () => itens().reduce((s, i) => s + i.qtd, 0);
  const ehEntrega = () => $('#fPedir').modo.value === 'Entrega';

  /* acha o endereço e calcula a taxa cheia (o desconto pela quantidade entra em mostrarTaxa) */
  function calcularEntrega() {
    const f = $('#fPedir');
    if (!ehEntrega() || !f.bairro.value.trim()) { ent = null; mostrarTaxa(); total(); return Promise.resolve(); }
    const chave = E.norm(f.rua.value + '|' + f.bairro.value);
    if (ent && ent.chave === chave) return Promise.resolve();
    $('#taxaBox').innerHTML = '<span class="hint">Calculando a entrega…</span>';
    const p = E.calcular(cardapio.entrega, { rua: f.rua.value.trim(), bairro: f.bairro.value.trim() }, 1).then(r => {
      if (calculando !== p) return;
      ent = Object.assign({ chave }, r); mostrarTaxa(); total();
    });
    calculando = p;
    return p;
  }
  /* valor da entrega com o desconto pela quantidade de bolos de agora */
  function taxaAtual() {
    if (!ent || ent.erro || !ehEntrega()) return null;
    if (ent.gratis === 'bairro') return { taxa: 0, desconto: 0, motivo: 'bairro' };
    const d = E.comDesconto(cardapio.entrega, ent.taxaCheia, bolos());
    return Object.assign(d, { motivo: d.gratisPorQtd ? 'quantidade' : '' });
  }
  function mostrarTaxa() {
    const box = $('#taxaBox'); if (!box || !ehEntrega()) return;
    if (!ent) return;
    if (ent.erro) { box.innerHTML = `<span class="hint">${esc(ent.erro)}</span>`; return; }
    const t = taxaAtual(), falta = E.faltamParaGratis(cardapio.entrega, bolos());
    if (t.motivo === 'bairro') { box.innerHTML = '<b class="gratis">🛵 Entrega grátis no seu bairro!</b>'; return; }
    box.innerHTML = `<div class="kv"><span>🛵 Entrega (${ent.km.toFixed(1).replace('.', ',')} km)</span><b>${t.taxa ? brl(t.taxa) : 'Grátis!'}</b></div>
      ${t.desconto && t.taxa ? `<span class="hint">${brl(ent.taxaCheia)} − ${brl(t.desconto)} de desconto por levar ${bolos()} bolos</span>` : ''}
      ${t.motivo === 'quantidade' ? `<span class="hint">Grátis por levar ${bolos()} bolos 🎉</span>` : ''}
      ${falta && t.taxa ? `<span class="hint">Com mais ${falta} ${falta === 1 ? 'bolo' : 'bolos'}, a entrega fica grátis.</span>` : ''}`;
  }

  function itens() { return (cardapio.sabores || []).filter(s => qtd[s.id] > 0).map(s => ({ saborId: s.id, nome: s.nome, qtd: qtd[s.id], preco: s.preco })); }
  function total() {
    const its = itens(), n = its.reduce((s, i) => s + i.qtd, 0), t = n ? taxaAtual() : null;
    $('#tot').textContent = brl(its.reduce((s, i) => s + i.qtd * i.preco, 0) + (t ? t.taxa : 0));
    $('#nPotes').textContent = n ? n + (n === 1 ? ' pote' : ' potes') + (t ? (t.taxa ? ' + entrega' : ' · entrega grátis') : '') : 'Nenhum pote escolhido';
  }

  async function enviar() {
    const f = $('#fPedir'), its = itens();
    if (!its.length) { toast('Escolha pelo menos um sabor'); return; }
    if (!f.nome.value.trim()) { toast('Digite seu nome'); f.nome.focus(); return; }
    if (soDigitos(f.wa.value).length < 10) { toast('Digite seu WhatsApp com DDD'); f.wa.focus(); return; }
    const data = f.data && f.data.value !== undefined ? f.data.value : '';
    const campoData = $('#c-data');
    if (campoData) { if (!data || data < campoData.min) { toast('Escolha uma data a partir de ' + dataBr(campoData.min)); campoData.focus(); return; } }
    else if (!data) { toast('Escolha o dia da entrega'); $('.dias').scrollIntoView({ block: 'center' }); return; }
    if (ehEntrega()) {
      if (!f.rua.value.trim()) { toast('Digite a rua e o número da entrega'); f.rua.focus(); return; }
      if (!f.bairro.value.trim()) { toast('Digite o bairro'); f.bairro.focus(); return; }
    }
    const btn = $('#enviar'); btn.disabled = true; btn.textContent = 'Enviando…';
    clearTimeout(timerEnt);
    if (ehEntrega()) { try { await calcularEntrega(); if (calculando) await calculando; } catch (e) { /* segue sem taxa */ } }
    const t = taxaAtual();
    const endereco = ehEntrega() ? [f.rua.value.trim(), f.bairro.value.trim(), f.comp.value.trim()].filter(Boolean).join(' - ') : '';
    const entTxt = ehEntrega() ? 'Entrega: ' + endereco + (t ? ' · ' + (ent.km ? ent.km.toFixed(1).replace('.', ',') + ' km · ' : '') + 'taxa ' + (t.taxa ? brl(t.taxa) : 'grátis') + (t.desconto && t.taxa ? ' (desconto ' + brl(t.desconto) + ')' : '') : ' · taxa a combinar') : 'Retirada';
    const agora = f.quando.value === 'agora' && cardapio.pix;
    const pagamento = agora ? { quando: 'agora', forma: 'Pix' } : { quando: 'entrega', forma: f.forma.value };
    const pagTxt = agora ? 'Pagamento: Pix agora (antecipado)' : 'Pagamento: na entrega, ' + pagamento.forma.toLowerCase();
    const obs = [entTxt, pagTxt, f.obs.value.trim()].filter(Boolean).join(' · ');
    const id = novoId();
    const totalFinal = its.reduce((s2, i) => s2 + i.qtd * i.preco, 0) + (t ? t.taxa : 0);
    // dados da entrega vão junto do 1º item (o app da loja lê e põe a taxa no pedido)
    its[0]._entrega = { modo: ehEntrega() ? 'entrega' : 'retirada', endereco: endereco.slice(0, 200), bairro: ehEntrega() ? f.bairro.value.trim().slice(0, 60) : '',
      km: ent && ent.km ? Math.round(ent.km * 10) / 10 : null, taxa: t ? t.taxa : null, desconto: t ? t.desconto : 0, pagamento };
    try {
      const r = await fetch(`${cfg.url}/rest/v1/pedidos_online`, {
        method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ id, loja, cliente_nome: f.nome.value.trim().slice(0, 80), cliente_whatsapp: f.wa.value.trim().slice(0, 30), itens: its, entrega: data, obs: obs.slice(0, 500) })
      });
      if (!r.ok) throw new Error();
    } catch (e) { btn.disabled = false; btn.textContent = 'Enviar pedido'; toast('Não foi possível enviar. Confira a internet e tente de novo.'); return; }
    const wa = soDigitos(cardapio.whatsapp);
    const resumo = its.map(i => i.qtd + '× ' + i.nome).join(', ');
    const msg = `Oi! Acabei de fazer um pedido pelo link: ${resumo}, para ${dataBr(data)}. Meu nome é ${f.nome.value.trim()}.` + (agora ? ' Já fiz o Pix de ' + brl(totalFinal) + ', segue o comprovante.' : '');
    const codigo = agora ? pixCopiaCola(cardapio.pix, totalFinal, 'BIA' + id.replace(/-/g, '').slice(0, 12).toUpperCase()) : '';
    document.querySelector('.barra').remove();
    main.innerHTML = `<div class="loja-h"><img src="icons/logo-240.png" alt="Bia Gourmet" width="240" height="240"></div>
      <div class="ok-box"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m7.5 12.5 3 3 6-6.5"/></svg>
      <h2>Pedido enviado!</h2><p class="sub">${esc(resumo)}<br>Agora é só esperar: a ${esc(cardapio.empresa || 'Bia Gourmet')} vai aceitar o pedido e confirmar pelo WhatsApp, com o horário da entrega.</p>
      ${codigo ? `<div class="pix-box"><span class="sub">Valor do Pix</span><b class="pix-valor">${brl(totalFinal)}</b>
        <p class="sub">Toque em <b>Copiar código Pix</b>, abra o app do seu banco, escolha <b>Pix → Pix copia e cola</b> e cole o código. O valor já vai certinho.</p>
        <textarea class="pix-codigo" id="pixCodigo" readonly rows="3">${esc(codigo)}</textarea>
        <button class="btn primary block" id="copiarPix" type="button">Copiar código Pix</button>
        <p class="sub">Recebedor: ${esc(cardapio.pix.nome)}</p></div>` : ''}
      ${wa ? `<a class="btn wa block" href="https://wa.me/${wa.length <= 11 ? '55' + wa : wa}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${codigo ? 'Mandar o comprovante no WhatsApp' : 'Avisar no WhatsApp'}</a>` : ''}
      <button class="btn block" onclick="location.reload()">Fazer outro pedido</button></div>`;
    window.scrollTo(0, 0);
    const bc = $('#copiarPix');
    if (bc) bc.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(codigo); } catch (e) { const ta = $('#pixCodigo'); ta.select(); document.execCommand('copy'); }
      bc.textContent = '✓ Código copiado'; toast('Código Pix copiado. Agora cole no app do banco.');
    });
  }
  carregar();
})();
