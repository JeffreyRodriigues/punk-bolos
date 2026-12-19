-- ============================================================
-- FASE 2B — Migracao Aditiva: Fotos de Produtos no Catalogo
-- ------------------------------------------------------------
-- Execute no SQL Editor do Supabase (dev/prod e novas brands).
-- Migracao 100% ADITIVA e IDEMPOTENTE:
--   1. Adiciona coluna imagem_url em public.products
--   2. Atualiza view public.vw_cardapio_produtos expondo imagem_url
-- ============================================================

alter table public.products
  add column if not exists imagem_url text not null default '';

drop view if exists public.vw_cardapio_produtos;
create view public.vw_cardapio_produtos as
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
