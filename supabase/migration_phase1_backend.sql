-- ============================================================
-- FASE 1 BACKEND — Migracao Aditiva: Bases, Financeiro e Logs
-- ------------------------------------------------------------
-- Execute no SQL Editor do Supabase (dev/prod e novas brands).
-- Migracao 100% ADITIVA e IDEMPOTENTE (nao altera nem apaga
-- nenhuma tabela existente):
--   1. public.bases              (sub-receitas PBA na nuvem)
--   2. public.financial_settings (parametros financeiros na nuvem)
--   3. public.access_logs        (historico imutavel de acessos)
-- ============================================================

-- 1. Tabela: bases (sub-receitas reutilizaveis PBA)
create table if not exists public.bases (
  id                 text primary key,
  codigo             text not null default '',
  nome               text not null,
  descricao          text not null default '',
  rendimento         numeric not null default 1,
  rendimento_unidade text not null default 'un',
  estoque_atual      numeric not null default 0,
  estoque_minimo     numeric,
  componentes        jsonb not null default '[]'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists bases_nome_idx on public.bases (nome);
alter table public.bases enable row level security;

drop policy if exists "bases_select_auth" on public.bases;
create policy "bases_select_auth" on public.bases
  for select to authenticated
  using (public.current_user_role() != 'inativo');

drop policy if exists "bases_insert_auth" on public.bases;
create policy "bases_insert_auth" on public.bases
  for insert to authenticated
  with check (public.current_user_role() != 'inativo');

drop policy if exists "bases_update_auth" on public.bases;
create policy "bases_update_auth" on public.bases
  for update to authenticated
  using (public.current_user_role() != 'inativo')
  with check (public.current_user_role() != 'inativo');

drop policy if exists "bases_delete_auth" on public.bases;
create policy "bases_delete_auth" on public.bases
  for delete to authenticated
  using (public.current_user_role() != 'inativo');

-- 2. Tabela: financial_settings (parametros de custo, equipe e metas)
create table if not exists public.financial_settings (
  id         text primary key default 'default',
  settings   jsonb not null default '{}'::jsonb,
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.financial_settings enable row level security;

drop policy if exists "financial_settings_select_auth" on public.financial_settings;
create policy "financial_settings_select_auth" on public.financial_settings
  for select to authenticated
  using (public.current_user_role() != 'inativo');

drop policy if exists "financial_settings_insert_admin" on public.financial_settings;
create policy "financial_settings_insert_admin" on public.financial_settings
  for insert to authenticated
  with check (public.current_user_role() in ('super_admin', 'brand_admin'));

drop policy if exists "financial_settings_update_admin" on public.financial_settings;
create policy "financial_settings_update_admin" on public.financial_settings
  for update to authenticated
  using (public.current_user_role() in ('super_admin', 'brand_admin'))
  with check (public.current_user_role() in ('super_admin', 'brand_admin'));

-- 3. Tabela: access_logs (historico imutavel de login, acesso e logout)
create table if not exists public.access_logs (
  id          bigint generated always as identity primary key,
  user_id     uuid not null,
  email       text not null,
  nome        text not null default '',
  role        text not null default 'operador',
  evento      text not null check (evento in ('login', 'acesso', 'logout')),
  dispositivo text not null default '',
  created_at  timestamptz not null default now()
);

create index if not exists access_logs_created_at_idx on public.access_logs (created_at desc);
create index if not exists access_logs_email_idx on public.access_logs (lower(email), created_at desc);

alter table public.access_logs enable row level security;

drop policy if exists "access_logs_insert_self" on public.access_logs;
create policy "access_logs_insert_self" on public.access_logs
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "access_logs_select_admin_or_self" on public.access_logs;
create policy "access_logs_select_admin_or_self" on public.access_logs
  for select to authenticated
  using (
    public.current_user_role() in ('super_admin', 'brand_admin')
    or auth.uid() = user_id
  );
