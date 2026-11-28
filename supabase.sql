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
