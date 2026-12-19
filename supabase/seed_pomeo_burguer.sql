-- ============================================================
-- POMEO BURGUER — Seed Inicial de Configuracao White Label
-- ------------------------------------------------------------
-- Execute no SQL Editor do NOVO projeto Supabase da Pomeo Burguer
-- LOGO APOS executar supabase/bootstrap_full.sql.
--
-- Configura automaticamente:
--   - Identidade da marca (Pomeo Burguer)
--   - Preset de design "Braseiro Artesanal"
--   - Categorias de hamburgueria artesanal
--   - Permissoes de servicos (editaveis depois pelo Super Admin)
-- Script 100% idempotente.
-- ============================================================

insert into public.brand_settings (id, identidade, tema, categorias, servicos, updated_at)
values (
  'default',
  '{
    "nome": "Pomeo Burguer",
    "segmento": "hamburgueria",
    "slogan": "Hamburgueria Artesanal na Brasa",
    "logoUrl": "",
    "faviconUrl": "",
    "whatsapp": "",
    "instagram": "@pomeoburguer",
    "endereco": "",
    "horarioFuncionamento": "Ter a Dom, 18h às 23h",
    "rodapeComanda": "Pomeo Burguer - Feito na brasa com ingredientes selecionados!",
    "textoBoasVindasCardapio": "Burgers artesanais preparados na hora, combos, porções crocantes e bebidas geladas. Monte seu pedido e finalize pelo WhatsApp."
  }'::jsonb,
  '{
    "presetId": "braseiro_artesanal",
    "fonte": "dm-sans",
    "raioBorda": 8,
    "estiloCard": "flat",
    "modoPadrao": "dark",
    "coresClaro": {
      "primary": "#c2410c",
      "primaryHover": "#9a3412",
      "primarySoft": "#ffedd5",
      "onPrimary": "#ffffff",
      "bg": "#faf8f5",
      "surface": "#ffffff",
      "surfaceAlt": "#f2ede6",
      "text": "#1c1917",
      "textMuted": "#78716c",
      "border": "#e5dfd5"
    },
    "coresEscuro": {
      "primary": "#f59e0b",
      "primaryHover": "#fbbf24",
      "primarySoft": "#3b2609",
      "onPrimary": "#1c1917",
      "bg": "#141210",
      "surface": "#1f1c19",
      "surfaceAlt": "#292521",
      "text": "#f5f2ed",
      "textMuted": "#a8a29e",
      "border": "#3a342e"
    }
  }'::jsonb,
  '[
    {
      "id": "cat_burger",
      "nome": "Burger",
      "labelPlural": "Burgers",
      "cor": "#d97706",
      "controlaEstoquePadrao": false,
      "sobEncomenda": true,
      "usaTamanho": false,
      "tamanhos": [],
      "ativo": true
    },
    {
      "id": "cat_combo",
      "nome": "Combo",
      "labelPlural": "Combos",
      "cor": "#c2410c",
      "controlaEstoquePadrao": false,
      "sobEncomenda": true,
      "usaTamanho": false,
      "tamanhos": [],
      "ativo": true
    },
    {
      "id": "cat_porcao",
      "nome": "Porção",
      "labelPlural": "Porções",
      "cor": "#ca8a04",
      "controlaEstoquePadrao": false,
      "sobEncomenda": true,
      "usaTamanho": false,
      "tamanhos": [],
      "ativo": true
    },
    {
      "id": "cat_bebida",
      "nome": "Bebida",
      "labelPlural": "Bebidas",
      "cor": "#0284c7",
      "controlaEstoquePadrao": false,
      "sobEncomenda": true,
      "usaTamanho": false,
      "tamanhos": [],
      "ativo": true
    },
    {
      "id": "cat_sobremesa",
      "nome": "Sobremesa",
      "labelPlural": "Sobremesas",
      "cor": "#9333ea",
      "controlaEstoquePadrao": false,
      "sobEncomenda": true,
      "usaTamanho": false,
      "tamanhos": [],
      "ativo": true
    },
    {
      "id": "cat_adicional",
      "nome": "Adicional",
      "labelPlural": "Adicionais",
      "cor": "#64748b",
      "controlaEstoquePadrao": false,
      "sobEncomenda": true,
      "usaTamanho": false,
      "tamanhos": [],
      "ativo": true
    }
  ]'::jsonb,
  '{
    "dashboard": true,
    "orders": true,
    "estoque": true,
    "clientes": true,
    "produtos": true,
    "compras": true,
    "inventario": true,
    "precificacao": true,
    "financeiro": true,
    "cardapio": true,
    "fidelidade": true,
    "leitor_nota_ia": true,
    "realtime": true,
    "lista_compras_auto": true,
    "importador_excel": true,
    "impressao_comanda": true,
    "desconto_pedidos": true
  }'::jsonb,
  now()
)
on conflict (id) do update set
  identidade = excluded.identidade,
  tema = excluded.tema,
  categorias = excluded.categorias,
  servicos = excluded.servicos,
  updated_at = now();
