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
        <div class="fld"><label for="c-data">Para quando?</label><input id="c-data" name="data" type="date" min="${ymd(min)}" value="${ymd(min)}" required>
          <span class="hint">${Number(c.antecedencia) ? 'Pedidos com pelo menos ' + c.antecedencia + (Number(c.antecedencia) === 1 ? ' dia' : ' dias') + ' de antecedência.' : ''}</span></div>
        <div class="fld"><label for="c-modo">Entrega ou retirada?</label><select id="c-modo" name="modo"><option>Retirada</option><option>Entrega</option></select></div>
        <div class="fld" id="endBox" hidden><label for="c-end">Endereço de entrega</label><input id="c-end" name="endereco" autocomplete="street-address" maxlength="200"></div>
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
      total();
    });
    $('#c-modo').addEventListener('change', e => { $('#endBox').hidden = e.target.value !== 'Entrega'; });
    $('#enviar').addEventListener('click', enviar);
  }

  function itens() { return (cardapio.sabores || []).filter(s => qtd[s.id] > 0).map(s => ({ saborId: s.id, nome: s.nome, qtd: qtd[s.id], preco: s.preco })); }
  function total() {
    const its = itens(), n = its.reduce((s, i) => s + i.qtd, 0);
    $('#tot').textContent = brl(its.reduce((s, i) => s + i.qtd * i.preco, 0));
    $('#nPotes').textContent = n ? n + (n === 1 ? ' pote' : ' potes') : 'Nenhum pote escolhido';
  }

  async function enviar() {
    const f = $('#fPedir'), its = itens();
    if (!its.length) { toast('Escolha pelo menos um sabor'); return; }
    if (!f.nome.value.trim()) { toast('Digite seu nome'); f.nome.focus(); return; }
    if (soDigitos(f.wa.value).length < 10) { toast('Digite seu WhatsApp com DDD'); f.wa.focus(); return; }
    if (!f.data.value || f.data.value < f.data.min) { toast('Escolha uma data a partir de ' + f.data.min.split('-').reverse().join('/')); f.data.focus(); return; }
    const obs = [f.modo.value + (f.modo.value === 'Entrega' && f.endereco.value.trim() ? ': ' + f.endereco.value.trim() : ''), f.obs.value.trim()].filter(Boolean).join(' · ');
    const btn = $('#enviar'); btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      const r = await fetch(`${cfg.url}/rest/v1/pedidos_online`, {
        method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ loja, cliente_nome: f.nome.value.trim().slice(0, 80), cliente_whatsapp: f.wa.value.trim().slice(0, 30), itens: its, entrega: f.data.value, obs: obs.slice(0, 500) })
      });
      if (!r.ok) throw new Error();
    } catch (e) { btn.disabled = false; btn.textContent = 'Enviar pedido'; toast('Não foi possível enviar. Confira a internet e tente de novo.'); return; }
    const wa = soDigitos(cardapio.whatsapp);
    const resumo = its.map(i => i.qtd + '× ' + i.nome).join(', ');
    const msg = `Oi! Acabei de fazer um pedido pelo link: ${resumo}, para ${f.data.value.split('-').reverse().join('/')}. Meu nome é ${f.nome.value.trim()}.`;
    document.querySelector('.barra').remove();
    main.innerHTML = `<div class="loja-h"><img src="icons/logo-240.png" alt="Bia Gourmet" width="240" height="240"></div>
      <div class="ok-box"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m7.5 12.5 3 3 6-6.5"/></svg>
      <h2>Pedido enviado!</h2><p class="sub">${esc(resumo)}<br>A ${esc(cardapio.empresa || 'Bia Gourmet')} vai confirmar pelo WhatsApp.</p>
      ${wa ? `<a class="btn wa block" href="https://wa.me/${wa.length <= 11 ? '55' + wa : wa}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Avisar no WhatsApp</a>` : ''}
      <button class="btn block" onclick="location.reload()">Fazer outro pedido</button></div>`;
    window.scrollTo(0, 0);
  }
  carregar();
})();
