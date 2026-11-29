-- Bia App: rode este script uma vez no Supabase (SQL Editor → New query → Run).

create table if not exists public.registros (
  id uuid primary key,
  tipo text not null,
  dados jsonb not null,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  sincronizado_em timestamptz not null default clock_timestamp(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade
);

create index if not exists registros_owner_sync on public.registros (owner, sincronizado_em);

-- Mantém sempre a versão mais nova de cada registro e marca a hora da sincronização.
create or replace function public.registros_antes_de_gravar() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      return old;
    end if;
    new.owner := old.owner;
  end if;
  new.sincronizado_em := clock_timestamp();
  return new;
end $$;

drop trigger if exists registros_antes_de_gravar on public.registros;
create trigger registros_antes_de_gravar before insert or update on public.registros
for each row execute function public.registros_antes_de_gravar();

-- Segurança: cada conta só enxerga os próprios dados.
alter table public.registros enable row level security;

drop policy if exists "ler os proprios" on public.registros;
drop policy if exists "inserir os proprios" on public.registros;
drop policy if exists "alterar os proprios" on public.registros;
create policy "ler os proprios" on public.registros for select to authenticated using (owner = auth.uid());
create policy "inserir os proprios" on public.registros for insert to authenticated with check (owner = auth.uid());
create policy "alterar os proprios" on public.registros for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

-- ============================================================
-- Pedidos pelo link (cardápio público + pedidos das clientes)
-- ============================================================

-- Cardápio que as clientes veem: só nome, descrição, foto e preço dos sabores.
create table if not exists public.cardapio (
  owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  dados jsonb not null,
  atualizado_em timestamptz not null default now()
);
alter table public.cardapio enable row level security;
drop policy if exists "cardapio publico" on public.cardapio;
drop policy if exists "dona grava cardapio" on public.cardapio;
drop policy if exists "dona altera cardapio" on public.cardapio;
create policy "cardapio publico" on public.cardapio for select to anon, authenticated using (true);
create policy "dona grava cardapio" on public.cardapio for insert to authenticated with check (owner = auth.uid());
create policy "dona altera cardapio" on public.cardapio for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

-- Pedidos enviados pelas clientes. Elas só conseguem ENVIAR; ninguém de fora consegue ler.
create table if not exists public.pedidos_online (
  id uuid primary key default gen_random_uuid(),
  loja uuid not null references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now(),
  cliente_nome text not null check (char_length(cliente_nome) between 1 and 80),
  cliente_whatsapp text check (char_length(cliente_whatsapp) <= 30),
  itens jsonb not null check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) between 1 and 30),
  entrega date,
  obs text check (char_length(obs) <= 500),
  importado boolean not null default false,
  recusado boolean not null default false
);
create index if not exists pedidos_online_loja on public.pedidos_online (loja, importado);
alter table public.pedidos_online enable row level security;
drop policy if exists "cliente envia pedido" on public.pedidos_online;
drop policy if exists "dona le pedidos" on public.pedidos_online;
drop policy if exists "dona marca pedidos" on public.pedidos_online;
create policy "cliente envia pedido" on public.pedidos_online for insert to anon, authenticated
  with check (importado = false and recusado = false and exists (select 1 from public.cardapio c where c.owner = loja and coalesce((c.dados->>'aberta')::boolean, true)));
create policy "dona le pedidos" on public.pedidos_online for select to authenticated using (loja = auth.uid());
create policy "dona marca pedidos" on public.pedidos_online for update to authenticated using (loja = auth.uid()) with check (loja = auth.uid());

-- Permissões de acesso (necessárias em projetos novos do Supabase)
grant select, insert, update on public.registros to authenticated;
grant select on public.cardapio to anon, authenticated;
grant insert, update on public.cardapio to authenticated;
grant insert on public.pedidos_online to anon, authenticated;
grant select, update on public.pedidos_online to authenticated;
