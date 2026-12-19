-- ============================================================
-- WHITE LABEL — Bootstrap Completo do Banco de Dados (Supabase)
-- ------------------------------------------------------------
-- Execute este arquivo UNICO no SQL Editor de qualquer novo
-- projeto Supabase para provisionar 100% do schema:
--   - Pedidos, Produtos, Producoes (Estoque)
--   - Insumos, Precificacoes, Compras em Lote
--   - Clientes (CRM), View e RPCs do Cardapio Publico
--   - Realtime (WebSockets na tabela orders)
--   - Configuracoes White Label (brand_settings + user_roles + RLS)
-- Script 100% idempotente (pode ser re-executado com seguranca).
-- ============================================================

-- ---------- 1. Tabela: orders ----------
create table if not exists public.orders (
  id              text primary key,
  numero          bigint not null,
  data            date,
  cliente         text not null,
  contato         text not null default '',
  itens           jsonb not null default '[]'::jsonb,
  quantidade      bigint not null default 0,
  desconto        numeric not null default 0,
  valor_total     numeric not null default 0,
  status          text not null default 'Pendente',
  pagamento       text not null default 'PIX',
  entrega         text not null default 'Retirada',
  observacoes     text not null default '',
  consome_estoque boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.orders add column if not exists consome_estoque boolean not null default false;
alter table public.orders add column if not exists desconto numeric not null default 0;
create index if not exists orders_numero_idx on public.orders (numero desc);

-- ---------- 2. Tabela: products ----------
create table if not exists public.products (
  id               text primary key,
  titulo           text not null,
  tipo_produto     text not null default 'Fatia',
  tamanho          text not null default '',
  valor            numeric not null default 0,
  detalhes         text not null default '',
  controla_estoque boolean not null default false,
  imagem_url       text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

alter table public.products add column if not exists controla_estoque boolean not null default false;
alter table public.products add column if not exists imagem_url text not null default '';

-- ---------- 3. Tabela: productions ----------
create table if not exists public.productions (
  id          text primary key,
  produto_id  text not null,
  quantidade  bigint not null default 0,
  data        date not null,
  observacao  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists productions_produto_idx on public.productions (produto_id);
create index if not exists productions_data_idx on public.productions (data);

-- ---------- 4. Tabela: insumos ----------
create table if not exists public.insumos (
  id          text primary key,
  nome        text not null,
  unidade     text not null default 'unidade',
  descricao   text not null default '',
  compras     jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists insumos_nome_idx on public.insumos (nome);

-- ---------- 5. Tabela: precificacoes ----------
create table if not exists public.precificacoes (
  id                   text primary key,
  produto_id           text not null unique,
  itens                jsonb not null default '[]'::jsonb,
  margem                 numeric not null default 25,
  multiplicador          numeric not null default 3,
  tempo_preparo_minutos  numeric,
  lucro_liquido_desejado numeric,
  preco_alvo             numeric,
  rendimento             numeric not null default 10,
  embalagem            numeric not null default 1,
  custo_adicional      numeric not null default 0,
  custo_adicional_obs  text not null default '',
  data_calculo         date,
  custo_ingredientes   numeric,
  custo_por_unidade    numeric,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists precificacoes_produto_idx on public.precificacoes (produto_id);

-- ---------- 6. Tabela: customers ----------
create table if not exists public.customers (
  id              text primary key,
  nome            text not null,
  contato         text not null default '',
  data_nascimento date,
  endereco        text not null default '',
  observacoes     text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists customers_nome_idx on public.customers (nome);
create index if not exists customers_data_nascimento_idx on public.customers (data_nascimento);

-- ---------- 7. Tabela: purchases ----------
create table if not exists public.purchases (
  id              text primary key,
  codigo          text not null,
  data            date not null,
  fornecedor      text not null default '',
  forma_pagamento text not null default 'PIX',
  observacoes     text not null default '',
  itens           jsonb not null default '[]'::jsonb,
  valor_total     numeric not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists purchases_codigo_idx on public.purchases (codigo);
create index if not exists purchases_data_idx on public.purchases (data desc);

-- ---------- 8. RLS padrao das tabelas operacionais ----------
alter table public.orders        enable row level security;
alter table public.products      enable row level security;
alter table public.productions   enable row level security;
alter table public.insumos       enable row level security;
alter table public.precificacoes enable row level security;
alter table public.customers     enable row level security;
alter table public.purchases     enable row level security;

do $$ begin create policy "orders_select_auth" on public.orders for select to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "orders_insert_auth" on public.orders for insert to authenticated with check (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "orders_update_auth" on public.orders for update to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "orders_delete_auth" on public.orders for delete to authenticated using (true); exception when duplicate_object then null; end $$;

do $$ begin create policy "products_select_auth" on public.products for select to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "products_insert_auth" on public.products for insert to authenticated with check (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "products_update_auth" on public.products for update to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "products_delete_auth" on public.products for delete to authenticated using (true); exception when duplicate_object then null; end $$;

do $$ begin create policy "productions_select_auth" on public.productions for select to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "productions_insert_auth" on public.productions for insert to authenticated with check (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "productions_update_auth" on public.productions for update to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "productions_delete_auth" on public.productions for delete to authenticated using (true); exception when duplicate_object then null; end $$;

do $$ begin create policy "insumos_select_auth" on public.insumos for select to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "insumos_insert_auth" on public.insumos for insert to authenticated with check (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "insumos_update_auth" on public.insumos for update to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "insumos_delete_auth" on public.insumos for delete to authenticated using (true); exception when duplicate_object then null; end $$;

do $$ begin create policy "precificacoes_select_auth" on public.precificacoes for select to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "precificacoes_insert_auth" on public.precificacoes for insert to authenticated with check (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "precificacoes_update_auth" on public.precificacoes for update to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "precificacoes_delete_auth" on public.precificacoes for delete to authenticated using (true); exception when duplicate_object then null; end $$;

do $$ begin create policy "customers_select_auth" on public.customers for select to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "customers_insert_auth" on public.customers for insert to authenticated with check (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "customers_update_auth" on public.customers for update to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "customers_delete_auth" on public.customers for delete to authenticated using (true); exception when duplicate_object then null; end $$;

do $$ begin create policy "purchases_select_auth" on public.purchases for select to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "purchases_insert_auth" on public.purchases for insert to authenticated with check (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "purchases_update_auth" on public.purchases for update to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "purchases_delete_auth" on public.purchases for delete to authenticated using (true); exception when duplicate_object then null; end $$;

-- ---------- 9. Cardapio Publico (View + Politicas Anon + RPCs) ----------
create or replace view public.vw_cardapio_produtos as
select
  p.id,
  p.titulo,
  p.tipo_produto,
  p.tamanho,
  p.valor,
  p.detalhes,
  p.controla_estoque,
  p.imagem_url,
  case
    when p.tipo_produto = 'Bolo Inteiro' then 9999
    else greatest(
      0,
      coalesce((select sum(pr.quantidade) from public.productions pr where pr.produto_id = p.id), 0)
      -
      coalesce((
        select sum((item->>'quantidade')::numeric)
        from public.orders o,
             jsonb_array_elements(o.itens) as item
        where o.consome_estoque = true
          and o.status != 'Cancelado'
          and (
            item->>'produtoId' = p.id
            or (
              coalesce(item->>'produtoId', '') = ''
              and item->>'tipoProduto' = p.tipo_produto
              and coalesce(item->>'tamanho', '') = coalesce(p.tamanho, '')
              and (item->>'valorUnitario')::numeric = p.valor
              and (
                coalesce(item->>'sabor', item->>'titulo', '') = ''
                or lower(trim(coalesce(item->>'sabor', item->>'titulo', ''))) = lower(trim(p.titulo))
              )
            )
          )
      ), 0)
    )
  end as estoque_disponivel
from public.products p;

grant select on public.vw_cardapio_produtos to anon, authenticated;

do $$ begin create policy "products_select_anon" on public.products for select to anon using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "orders_insert_anon" on public.orders for insert to anon with check (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "customers_insert_anon" on public.customers for insert to anon with check (true); exception when duplicate_object then null; end $$;

create or replace function public.get_customer_orders(p_contato text)
returns setof public.orders
language sql
security definer
set search_path = public
as $$
  select *
  from public.orders
  where regexp_replace(contato, '\D', '', 'g') = regexp_replace(p_contato, '\D', '', 'g')
    and regexp_replace(p_contato, '\D', '', 'g') != ''
  order by created_at desc;
$$;
grant execute on function public.get_customer_orders(text) to anon, authenticated;

create or replace function public.get_customer_by_phone(p_contato text)
returns setof public.customers
language sql
security definer
set search_path = public
as $$
  select *
  from public.customers
  where regexp_replace(contato, '\D', '', 'g') = regexp_replace(p_contato, '\D', '', 'g')
    and regexp_replace(p_contato, '\D', '', 'g') != ''
  limit 1;
$$;
grant execute on function public.get_customer_by_phone(text) to anon, authenticated;

create or replace function public.upsert_customer_profile(
  p_id text default '',
  p_nome text default '',
  p_contato text default '',
  p_endereco text default '',
  p_data_nascimento date default null,
  p_observacoes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_id text;
  v_clean_phone text;
  v_result jsonb;
begin
  v_clean_phone := regexp_replace(p_contato, '\D', '', 'g');
  if v_clean_phone = '' then
    raise exception 'Telefone/WhatsApp invalido';
  end if;

  select id into v_existing_id
  from public.customers
  where regexp_replace(contato, '\D', '', 'g') = v_clean_phone
  limit 1;

  if v_existing_id is not null then
    update public.customers
    set
      nome = coalesce(nullif(trim(p_nome), ''), nome),
      endereco = coalesce(nullif(trim(p_endereco), ''), endereco),
      data_nascimento = coalesce(p_data_nascimento, data_nascimento),
      observacoes = case when trim(p_observacoes) != '' then trim(p_observacoes) else observacoes end,
      updated_at = now()
    where id = v_existing_id;

    select to_jsonb(c) into v_result from public.customers c where c.id = v_existing_id;
  else
    insert into public.customers (id, nome, contato, endereco, data_nascimento, observacoes, created_at, updated_at)
    values (
      coalesce(nullif(trim(p_id), ''), 'cli_' || extract(epoch from now())::bigint || '_' || substr(md5(random()::text), 1, 4)),
      trim(p_nome),
      trim(p_contato),
      trim(p_endereco),
      p_data_nascimento,
      trim(p_observacoes),
      now(),
      now()
    )
    returning to_jsonb(customers.*) into v_result;
  end if;

  return v_result;
end;
$$;
grant execute on function public.upsert_customer_profile(text, text, text, text, date, text) to anon, authenticated;

create or replace function public.create_public_order(
  p_id text default '',
  p_data date default null,
  p_cliente text default '',
  p_contato text default '',
  p_itens jsonb default '[]'::jsonb,
  p_quantidade bigint default 1,
  p_valor_total numeric default 0,
  p_pagamento text default 'PIX',
  p_entrega text default 'Retirada',
  p_observacoes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next_num bigint;
  v_order_id text;
  v_result jsonb;
begin
  select coalesce(max(numero), 1000) + 1 into v_next_num from public.orders;
  v_order_id := coalesce(nullif(trim(p_id), ''), 'ped_' || extract(epoch from now())::bigint || '_' || substr(md5(random()::text), 1, 4));

  insert into public.orders (
    id, numero, data, cliente, contato, itens, quantidade, valor_total,
    status, pagamento, entrega, observacoes, consome_estoque, created_at, updated_at
  ) values (
    v_order_id, v_next_num, coalesce(p_data, current_date), trim(p_cliente), trim(p_contato),
    coalesce(p_itens, '[]'::jsonb), coalesce(p_quantidade, 1), coalesce(p_valor_total, 0),
    'Pendente', coalesce(nullif(trim(p_pagamento), ''), 'PIX'),
    coalesce(nullif(trim(p_entrega), ''), 'Retirada'), trim(p_observacoes), true, now(), now()
  )
  returning to_jsonb(orders.*) into v_result;

  return v_result;
end;
$$;
grant execute on function public.create_public_order(text, date, text, text, jsonb, bigint, numeric, text, text, text) to anon, authenticated;

-- ---------- 10. Realtime (WebSockets na tabela orders) ----------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;
alter table public.orders replica identity full;

-- ---------- 11. White Label: user_roles e brand_settings ----------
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

create table if not exists public.brand_settings (
  id          text primary key default 'default',
  identidade  jsonb not null default '{}'::jsonb,
  tema        jsonb not null default '{}'::jsonb,
  categorias  jsonb not null default '[]'::jsonb,
  servicos    jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

create or replace function public.protect_brand_services_column()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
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

alter table public.brand_settings enable row level security;
alter table public.user_roles enable row level security;

do $$ begin create policy "brand_settings_select_auth" on public.brand_settings for select to authenticated using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "brand_settings_insert_admin" on public.brand_settings for insert to authenticated with check (public.current_user_role() in ('super_admin', 'brand_admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy "brand_settings_update_admin" on public.brand_settings for update to authenticated using (public.current_user_role() in ('super_admin', 'brand_admin')) with check (public.current_user_role() in ('super_admin', 'brand_admin')); exception when duplicate_object then null; end $$;

do $$ begin create policy "user_roles_select_self_or_admin" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.current_user_role() in ('super_admin', 'brand_admin')); exception when duplicate_object then null; end $$;
do $$ begin create policy "user_roles_manage_super_admin" on public.user_roles for all to authenticated using (public.current_user_role() = 'super_admin') with check (public.current_user_role() = 'super_admin'); exception when duplicate_object then null; end $$;
do $$ begin create policy "user_roles_brand_admin_operador_insert" on public.user_roles for insert to authenticated with check (public.current_user_role() = 'brand_admin' and role = 'operador'); exception when duplicate_object then null; end $$;
do $$ begin create policy "user_roles_brand_admin_operador_update" on public.user_roles for update to authenticated using (public.current_user_role() = 'brand_admin' and role = 'operador') with check (public.current_user_role() = 'brand_admin' and role = 'operador'); exception when duplicate_object then null; end $$;
do $$ begin create policy "user_roles_brand_admin_operador_delete" on public.user_roles for delete to authenticated using (public.current_user_role() = 'brand_admin' and role = 'operador'); exception when duplicate_object then null; end $$;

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

-- ---------- 12. Fase 1 Backend: Bases, Parametros Financeiros e Logs de Acesso ----------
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
