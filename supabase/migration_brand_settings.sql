-- ============================================================
-- WHITE LABEL — Migracao: Configuracoes da Brand e Permissoes
-- ------------------------------------------------------------
-- Aplicar no SQL Editor do Supabase (dev e producao).
-- Migracao ADITIVA e idempotente (pode rodar mais de uma vez):
--   1. Tabela public.user_roles (3 perfis: super_admin, brand_admin, operador)
--   2. Tabela public.brand_settings (identidade, tema, categorias, servicos)
--   3. View publica public.vw_brand_public (para login.html e cardapio.html)
--   4. Trigger e politicas RLS garantindo isolamento real por perfil
--   5. RPC public.upsert_user_role_by_email para gerenciar perfis pela UI
-- ============================================================

-- 1. Tabela de perfis de usuarios
create table if not exists public.user_roles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  nome       text not null default '',
  role       text not null check (role in ('super_admin', 'brand_admin', 'operador')),
  ativo      boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_roles_email_idx on public.user_roles (lower(email));
create index if not exists user_roles_role_idx on public.user_roles (role);

-- Funcao auxiliar: retorna o papel do usuario autenticado.
-- Fallback de migracao: se ainda nao existir nenhum registro em user_roles,
-- retorna 'super_admin' para nao bloquear o primeiro acesso apos a migracao.
create or replace function public.current_user_role()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_count bigint;
  v_role text;
  v_ativo boolean;
begin
  if auth.uid() is null then
    return 'anon';
  end if;

  select count(*) into v_count from public.user_roles;
  if v_count = 0 then
    return 'super_admin';
  end if;

  select role, ativo into v_role, v_ativo
  from public.user_roles
  where user_id = auth.uid()
  limit 1;

  if v_role is null then
    return 'operador';
  end if;

  if v_ativo = false then
    return 'inativo';
  end if;

  return v_role;
end;
$$;

grant execute on function public.current_user_role() to authenticated;

-- 2. Tabela de configuracoes gerais da brand (registro unico id = 'default')
create table if not exists public.brand_settings (
  id          text primary key default 'default',
  identidade  jsonb not null default '{}'::jsonb,
  tema        jsonb not null default '{}'::jsonb,
  categorias  jsonb not null default '[]'::jsonb,
  servicos    jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- 3. Trigger que impede nao-super_admin de alterar servicos/feature flags
create or replace function public.protect_brand_services_column()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  -- Permite execucao direta pelo SQL Editor (service_role / postgres sem auth.uid)
  if auth.uid() is null then
    new.updated_at := now();
    return new;
  end if;

  v_role := public.current_user_role();

  if tg_op = 'UPDATE' then
    if (old.servicos is distinct from new.servicos) and v_role != 'super_admin' then
      raise exception 'Apenas Super Admin pode alterar permissoes de servicos da brand.';
    end if;
  elsif tg_op = 'INSERT' then
    if v_role not in ('super_admin', 'brand_admin') then
      raise exception 'Sem permissao para inicializar configuracoes da brand.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_brand_services on public.brand_settings;
create trigger trg_protect_brand_services
  before insert or update on public.brand_settings
  for each row
  execute function public.protect_brand_services_column();

-- 4. Row Level Security — brand_settings
alter table public.brand_settings enable row level security;

do $$
begin
  create policy "brand_settings_select_auth" on public.brand_settings
    for select to authenticated using (true);
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy "brand_settings_insert_admin" on public.brand_settings
    for insert to authenticated
    with check (public.current_user_role() in ('super_admin', 'brand_admin'));
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy "brand_settings_update_admin" on public.brand_settings
    for update to authenticated
    using (public.current_user_role() in ('super_admin', 'brand_admin'))
    with check (public.current_user_role() in ('super_admin', 'brand_admin'));
exception when duplicate_object then null;
end $$;

-- 5. Row Level Security — user_roles
alter table public.user_roles enable row level security;

do $$
begin
  create policy "user_roles_select_self_or_admin" on public.user_roles
    for select to authenticated
    using (
      user_id = auth.uid()
      or public.current_user_role() in ('super_admin', 'brand_admin')
    );
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy "user_roles_manage_super_admin" on public.user_roles
    for all to authenticated
    using (public.current_user_role() = 'super_admin')
    with check (public.current_user_role() = 'super_admin');
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy "user_roles_brand_admin_operador_insert" on public.user_roles
    for insert to authenticated
    with check (
      public.current_user_role() = 'brand_admin'
      and role = 'operador'
    );
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy "user_roles_brand_admin_operador_update" on public.user_roles
    for update to authenticated
    using (
      public.current_user_role() = 'brand_admin'
      and role = 'operador'
    )
    with check (
      public.current_user_role() = 'brand_admin'
      and role = 'operador'
    );
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy "user_roles_brand_admin_operador_delete" on public.user_roles
    for delete to authenticated
    using (
      public.current_user_role() = 'brand_admin'
      and role = 'operador'
    );
exception when duplicate_object then null;
end $$;

-- 6. View publica segura para login.html e cardapio.html (somente leitura)
create or replace view public.vw_brand_public as
select
  b.id,
  b.identidade,
  b.tema,
  b.categorias,
  jsonb_build_object(
    'cardapio', coalesce((b.servicos->>'cardapio')::boolean, true),
    'fidelidade', coalesce((b.servicos->>'fidelidade')::boolean, true)
  ) as servicos_publicos,
  b.updated_at
from public.brand_settings b
where b.id = 'default';

grant select on public.vw_brand_public to anon, authenticated;

-- 7. RPC para vincular/atualizar perfil de um usuario existente do Supabase Auth por e-mail
create or replace function public.upsert_user_role_by_email(
  p_email text,
  p_nome text default '',
  p_role text default 'operador',
  p_ativo boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_caller_role text;
  v_caller_email text;
  v_roles_count bigint;
  v_target_uid uuid;
  v_target_email text;
  v_existing_role text;
  v_result jsonb;
begin
  v_caller_role := public.current_user_role();

  if v_caller_role not in ('super_admin', 'brand_admin') then
    raise exception 'Sem permissao para gerenciar usuarios.';
  end if;

  if p_role not in ('super_admin', 'brand_admin', 'operador') then
    raise exception 'Perfil invalido.';
  end if;

  if v_caller_role = 'brand_admin' and p_role != 'operador' then
    raise exception 'Admin da Brand pode atribuir apenas o perfil Operador.';
  end if;

  -- Protecao anti-lockout: se user_roles ainda estiver vazia, registra automaticamente
  -- o proprio usuario autenticado como super_admin antes de vincular terceiros.
  select count(*) into v_roles_count from public.user_roles;
  if v_roles_count = 0 and auth.uid() is not null then
    select u.email into v_caller_email from auth.users u where u.id = auth.uid() limit 1;
    if v_caller_email is not null then
      insert into public.user_roles (user_id, email, nome, role, ativo, created_at, updated_at)
      values (auth.uid(), v_caller_email, 'Super Admin', 'super_admin', true, now(), now())
      on conflict (user_id) do nothing;
    end if;
  end if;

  select u.id, u.email into v_target_uid, v_target_email
  from auth.users u
  where lower(u.email) = lower(trim(p_email))
  limit 1;

  if v_target_uid is null then
    raise exception 'Usuario nao encontrado no Supabase Auth. Crie o acesso em Authentication -> Users primeiro.';
  end if;

  select r.role into v_existing_role
  from public.user_roles r
  where r.user_id = v_target_uid;

  if v_caller_role = 'brand_admin' and v_existing_role in ('super_admin', 'brand_admin') then
    raise exception 'Admin da Brand nao pode alterar perfis administrativos.';
  end if;

  -- Impede rebaixar ou desativar o ultimo Super Admin ativo
  if v_existing_role = 'super_admin' and (p_role != 'super_admin' or coalesce(p_ativo, true) = false) then
    select count(*) into v_roles_count
    from public.user_roles
    where role = 'super_admin'
      and ativo = true
      and user_id != v_target_uid;
    if v_roles_count = 0 then
      raise exception 'Nao e possivel rebaixar ou desativar o ultimo Super Admin ativo.';
    end if;
  end if;

  insert into public.user_roles (user_id, email, nome, role, ativo, created_at, updated_at)
  values (
    v_target_uid,
    v_target_email,
    trim(coalesce(p_nome, '')),
    p_role,
    coalesce(p_ativo, true),
    now(),
    now()
  )
  on conflict (user_id) do update set
    email = excluded.email,
    nome = case when trim(excluded.nome) != '' then excluded.nome else public.user_roles.nome end,
    role = excluded.role,
    ativo = excluded.ativo,
    updated_at = now()
  returning to_jsonb(user_roles.*) into v_result;

  return v_result;
end;
$$;

grant execute on function public.upsert_user_role_by_email(text, text, text, boolean) to authenticated;
