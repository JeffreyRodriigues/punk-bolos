-- ============================================================
-- FASE 2C — Migracao Aditiva: Colunas Reais em Orders e Precificacoes
-- ------------------------------------------------------------
-- Execute no SQL Editor do Supabase (dev/prod e novas brands).
-- Migracao 100% ADITIVA e IDEMPOTENTE:
--   1. Coluna real desconto em public.orders (+ backfill de _meta)
--   2. Colunas reais tempo_preparo_minutos, lucro_liquido_desejado
--      e preco_alvo em public.precificacoes (+ backfill de _meta)
-- ============================================================

-- 1. Coluna real desconto em public.orders
alter table public.orders
  add column if not exists desconto numeric not null default 0;

-- Backfill seguro: migra _meta.desconto existente dentro de orders.itens para a coluna real
update public.orders o
set desconto = coalesce((
  select (elem->>'desconto')::numeric
  from jsonb_array_elements(o.itens) as elem
  where coalesce((elem->>'_meta')::boolean, false) = true
    and elem ? 'desconto'
  limit 1
), 0)
where o.desconto = 0
  and exists (
    select 1
    from jsonb_array_elements(o.itens) as elem
    where coalesce((elem->>'_meta')::boolean, false) = true
      and elem ? 'desconto'
  );

-- 2. Colunas reais em public.precificacoes
alter table public.precificacoes
  add column if not exists tempo_preparo_minutos numeric;

alter table public.precificacoes
  add column if not exists lucro_liquido_desejado numeric;

alter table public.precificacoes
  add column if not exists preco_alvo numeric;

-- Backfill seguro de _meta em precificacoes.itens
update public.precificacoes p
set
  tempo_preparo_minutos = coalesce(
    p.tempo_preparo_minutos,
    (
      select (elem->>'tempoPreparoMinutos')::numeric
      from jsonb_array_elements(p.itens) as elem
      where coalesce((elem->>'_meta')::boolean, false) = true
      limit 1
    ),
    p.multiplicador
  ),
  lucro_liquido_desejado = coalesce(
    p.lucro_liquido_desejado,
    (
      select (elem->>'lucroLiquidoDesejado')::numeric
      from jsonb_array_elements(p.itens) as elem
      where coalesce((elem->>'_meta')::boolean, false) = true
      limit 1
    ),
    p.margem
  ),
  preco_alvo = coalesce(
    p.preco_alvo,
    (
      select nullif(elem->>'precoAlvo', '')::numeric
      from jsonb_array_elements(p.itens) as elem
      where coalesce((elem->>'_meta')::boolean, false) = true
      limit 1
    )
  )
where p.tempo_preparo_minutos is null
   or p.lucro_liquido_desejado is null;
