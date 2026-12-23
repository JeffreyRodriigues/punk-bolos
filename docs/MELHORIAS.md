# Punk Bolos — Melhorias Implementadas

Registro das correções, evoluções e melhorias aplicadas ao sistema ao longo do desenvolvimento.

---

## Correções de bugs

### 1. Modal não abria ao clicar no botão "＋"
- **Problema:** em qualquer navegador, o modal de novo pedido não abria.
- **Causa raiz:** `saborInput.list = 'lista-sabores'` tentava atribuir valor à propriedade read-only `.list` de `HTMLInputElement`, lançando `TypeError`. Só aparecia no navegador real; testes com DOM simulado em Node não detectavam.
- **Correção:** usar `saborInput.setAttribute('list', 'lista-sabores')`. A partir daí os testes passaram a incluir **navegador headless** (Chrome).

### 2. Títulos dos cards do dashboard sumiam
- **Problema:** ao renderizar, o texto era escrito no card inteiro, apagando lendas.
- **Correção:** `setStat` grava apenas no `.stat-value`, preservando ícone e `.stat-label`.

### 3. Duplicar pedido mantinha o status original
- **Problema:** pedidos duplicados herdavam o status do original (ex.: "Concluído").
- **Correção:** `duplicateOrder` **sempre reinicia o status para "Pendente"**.

### 4. Variável CSS usada mas nunca definida
- **Problema:** `--color-on-primary` era referenciada em `styles.css` mas não existia em `themes.css`.
- **Correção:** definida nos dois temas (claro e escuro).

### 5. Produto em edição resolvido pelo produto errado
- **Problema:** ao editar um pedido, itens com mesmo preço eram casados com o produto errado do catálogo.
- **Correção:** resolução prioriza o **`produtoId`** (novo formato) e usa o **título** para desempatar no casador por tipo+tamanho+valor (`product.matchProduct`).

### 6. Estoque parando no seletor ao editar
- **Problema:** ao editar um pedido, o selo de produto do item podia sumir da listagem (por ter 0 de disponível).
- **Correção:** ao editar, o produto do item atual é **sempre** incluído no seletor (`requiredId`), descontando a própria reserva (`excludeOrderId`).

---

## Evoluções de funcionalidade

### 7. Múltiplos produtos por pedido
- **Antes:** um único tipo de produto por pedido e lista de sabores.
- **Agora:** cada **item** é um produto completo `{ tipoProduto, tamanho, sabor, quantidade, valorUnitario }`; um pedido pode misturar ex.: `2× Punkitos (Chocolate) · 1× Bolo Inteiro G (Cenoura) · 3× Fatia (Red Velvet)`.

### 8. Migração automática de pedidos/produtos antigos
- `storage.migrateOrder` converte pedidos em formatos legados (sem `itens` ou itens sem `tipoProduto`); `migrateProduct` converte o formato antigo (`nome/preco`) para o atual (`titulo/valor`).

### 9. Catálogo de produtos (novo)
- Tela **Produtos**: cadastro, edição, exclusão e busca; cada produto tem tipo, tamanho (Bolo Inteiro), título (sabor), valor e detalhes.
- O **valor do pedido vem do catálogo** — nada de digitar preço na hora de escolher sabor.
- Bloqueio de **duplicados** (mesmo tipo + título, tamanho para bolo).

### 10. Filtro por período de datas (compartilhado)
- Barra de período: presets **Hoje / 7 dias / Este mês / Tudo** + faixa **De/Até**.
- Filtra **simultaneamente** dashboard e lista de pedidos; estado persistido.

### 11. Dashboard completo (Punk Bolos 2.0)
- Novo módulo puro `dashboardService.js` (indicadores + agregações + rankings).
- Cards: receita, pedidos, quantidade vendida, ticket médio, lucro bruto e distribuição por status.
- Faturamento por dia e rankings de sabores/produtos com gráficos (Chart.js).

### 12. Autenticação (Supabase Auth)
- Login/logout com e-mail/senha, recuperação de senha via e-mail (PKCE).
- Sessão válida exigida; token expirado redireciona ao login automaticamente.
- Apenas os **3 administradores** (cadastrados no painel do Supabase) acessam o sistema.

### 13. Nuvem / sincronização (Supabase)
- `storage.js` vira camada unificada: cache em memória + LocalStorage + Supabase.
- Escritas **diferenciais** (insere/atualiza/exclui só o que mudou); backup local sempre; **reconciliação** offline→online no `init()`; migração inicial automática dos dados antigos do LocalStorage para a nuvem.

### 14. Controle de estoque (produção)
- Novo módulo `estoque.js` + tela **Produção** (`estoqueView.js`).
- Modelo **derivado**: `disponível = produzido − reservado − vendido` — sem contador que dessincroniza.
- **Produção obrigatória para vender**: sem produção suficiente, o pedido é bloqueado (criar ou editar) com mensagem clara; cancelado libera o estoque.
- Seletor de itens mostra **somente produtos disponíveis**; histórico de produção com exclusão; badges de saldo.
- Migração SQL `supabase/migration_estoque.sql` (colunas + tabela `productions` + RLS).

### 15. Planilha (CSV) de pedidos
- **Exportar** CSV compatível com Excel (separador `;`, BOM UTF-8), uma linha por item.
- **Importar** com detecção automática do cabeçalho, normalização de rótulos/enums (ex.: "Bolo"→"Bolo Inteiro", "Uber pelo cliente" → "Uber Cliente", "gratis" → "Cortesia"), **criação automática de produtos** no catálogo e **dry-run** de pré-visualização.
- Importados recebem `consomeEstoque = false` (não afetam o estoque).

### 16. Forma de pagamento Cortesia
- Novo método **Cortesia** zera o `valorTotal` do pedido (pedido grátis) em `order.orderTotalValue` e no modal (`recalcTotal`). Reconhece alias "grátis/gratuito" na importação.

### 17. Menu de navegação reorganizado
- Aba "Início" renomeada para **Dashboard** e a ordem ajustada para: **Dashboard, Produtos, Produção, Pedidos**.

### 18. Bases reutilizáveis (massas/recheios)
- Novo conceito **Base**: componente composto por insumos com quantidades (ex.: "Massa de bolo", "Recheio de brigadeiro"), com **custo total** e **custo por unidade de rendimento** calculados a partir dos insumos.
- Novo módulo puro `base.js` (regras: `createBase`, `custoBase`, `custoPorUnidadeBase`, `custoBaseItem`) e nova aba **Bases** (`inventoryView.js` + `index.html`), com modal de cadastro (nome, rendimento + unidade, componentes insumo/quantidade, preview de custo ao vivo).
- `storage.normalizeBase` garante o formato ao carregar; sincroniza com o Supabase via coluna JSONB.

### 19. Precificação usa bases + custo por linha
- O seletor de itens da Precificação agora lista **insumos e bases**; cada item da receita suporta `insumoId` **ou** `baseId`.
- Cada linha exibe o **custo proporcional ao vivo** e um **cabeçalho igual à tela de Bases**: *Ingrediente · Quantidade utilizada · Custo e gramas da embalagem · Quanto custou*.
- A detecção de "desatualizada" passa a considerar também mudanças de preço em insumos que compõem uma **base** usada na receita.
- `baseId` é preservado no `storage` (e no Supabase, pois `itens` viaja como JSONB).

---

## Segurança

- **Chave do Supabase fora do código versionado**: valores reais são injetados pelo `server.js` em `js/config.js` a partir de `.env` (local) ou env vars (Render); a `anon key` do Supabase é pública por design, com proteção via **RLS** do banco.
- **RLS** em `orders`, `products` e `productions`: somente usuários autenticados leem/escrevem.

---

## Performance

### 18. Otimização de inicial (mobile)
- **Logo otimizado:** `logo.png` 493 KB → **29 KB** (180×160) + `logo.webp` 3.5 KB usado via `<picture>` com `fetchpriority="high"` e dimensões explícitas; original preservado em `docs/logo-original-1179x1047.png`.
- **Fonte Quicksand assíncrona:** `@import` removido; `<link>` com `preconnect`, `media="print" onload` e `display=optional` — sem render-blocking.
- **CSS inline no HTML** via `tools/build-css.js` (marcadores `CSS_INLINE:START/END`) — elimina o bloqueio de renderização do CSS externo.
- **Cache inteligente no servidor:** HTML sem cache; arquivos `?v=NN` imutáveis por 1 ano em produção (bump de versão forçando atualização); módulos ES6 revalidam via **ETag** (304).
- **Compressão gzip/brotli** em produção.
- Resultado (Lighthouse mobile local): **94**, LCP ~2.5s, FCP ~2.4s, TBT ~29ms, **CLS 0.000**.

---

## Qualidade e manutenção

### 19. Testes automatizados (TDD)
- Suite com **node:test** (124/124 verdes): `order`, `product`, `estoque`, `dashboard`, `dateRange`, `describe`, `money`, `importExport`, helpers de storage mock.
- Regras de negócio em **funções puras** (sem DOM) para testes determinísticos; testes de integração com **navegador headless** (Chrome) para flagship de erros DOM read-only.

### 20. Servidor padrão da planilha
- `server.js`: servidor estático **Node puro** (sem dependências) com MIME, cache, ETag, compressão, proteção contra path traversal e injeção de env no `js/config.js`. Substitui o `npx serve`.

### 21. CRM de Clientes, Busca de CEP e Cartão Fidelidade
- Nova aba **Clientes** (`customerView.js`, `customerService.js`): visualização em tabela de clientes com histórico de compras, ticket médio e badges (VIP, Recorrente, Inativo, Aniversariante).
- **Busca de CEP Automática (ViaCEP)** no modal de cadastro com preenchimento instantâneo de logradouro, bairro, cidade e estado.
- **Cartão Fidelidade Digital**: a cada 10 pedidos o cliente conquista selos e recompensas automáticas.
- Ações rápidas de **resgate de clientes inativos** e parabéns com mensagens personalizadas no WhatsApp.

### 22. Cardápio Digital Público para Clientes (`cardapio.html`)
- Interface pública independente voltada para os clientes finais da confeitaria.
- **Pronta Entrega vs. Encomenda**: controle em tempo real de fatias e punkitos (com bloqueio por estoque) e bolos inteiros por encomenda.
- **Sacola Flutuante**: adição de itens, cálculo de taxa de entrega/retirada e envio estruturado para o Supabase e WhatsApp formatado.
- **Área do Cliente**: login por WhatsApp, histórico de pedidos e botão "Repetir Pedido".

### 23. Códigos Únicos PIN e PBA no Inventário
- Insumos identificados pelo padrão **`PIN0001`**, **`PIN0002`**...
- Bases identificadas pelo padrão **`PBA0001`**, **`PBA0002`**...
- Migração automática de itens legados (`ensureCodigos()`) sem duplicidades ou perda de histórico.

### 24. Controle de Estoque Físico de Insumos e Bases
- Adicionados campos **`Estoque Atual`** e **`Estoque Mínimo`** (ponto de reposição).
- Ao registrar uma nova compra de insumo, a quantidade comprada incrementa automaticamente o estoque atual.
- Semáforo visual de status: 🟢 **Normal**, 🟡 **Baixo** (atingiu ou ficou abaixo do mínimo) e 🔴 **Zerado**.

### 25. Filtros Rápidos por Categoria no Inventário
- Barra com pílulas interativas e contadores em tempo real: `[ Todos ]`, `[ 🥣 Ingredientes ]`, `[ 🍰 Bases ]` e `[ ⚠️ Estoque Baixo ]`.

### 26. Importador Inteligente do Excel na Precificação
- Modal dedicado (`excelModal.js`, `excelImporter.js`) para colar 4 colunas copiadas diretamente de planilhas do Excel.
- Reconhecimento automático de insumos existentes, novos insumos e variações de preços com prévia e confirmação.
- Grid de receitas e componentes calibrado com alinhamento pixel-perfect para pesagem em gramas, ml ou unidades.

### 27. Expansão da Suíte de Testes Automatizados
- Expansão de 124 para **227 testes unitários automatizados** com `node:test`, cobrindo 100% das novas regras de cardápio, checkout, clientes, fidelidade, insumos, bases e importador do Excel.

### 28. Reconhecimento de Bases (`PBA`) no Importador do Excel
- O importador do Excel (`excelImporter.js` e `excelModal.js`) agora reconhece automaticamente receitas **Bases cadastradas** (`PBA0001` ou nome da Base como "Base Brigadeiro Tradicional"), além de Insumos (`PIN`).
- Distinção visual no modal de conferência com badge roxo `🍰 Base Cadastrada` e `🍰 Base Similar`, exibindo o custo calculado dinamicamente em tempo real proporcional ao rendimento.
- Ao confirmar a importação, o item é inserido diretamente na precificação como `{ tipo: 'base', refId: baseId }`, sem gerar insumo duplicado no inventário.

### 29. Correção do Cálculo de Lucro Bruto e CMV no Dashboard
- O cálculo de Lucro Bruto do Dashboard (`dashboardService.js`) foi corrigido para utilizar o **Custo Real Unitário de Produção (CMV Real)** `(custoIngredientes ÷ rendimento + embalagem + custoAdicional)` em vez do preço sugerido de venda com multiplicador de lucro 3×.
- O faturamento/receita continua sendo apurado estritamente pelo **preço original que o confeiteiro cadastrou manualmente na Lista de Produtos** e vendeu nos pedidos, eliminando distorções de lucro negativo.

### 30. Wizard de Personalização de Bolos no Cardápio (7 Etapas) & Novo Tipo Bolo Naked
- Implementado assistente interativo passo a passo unificado sob o card **Monte seu Bolo** no Cardápio Digital (`cardapio.html` e `js/cardapio.js`):
  - **Etapa 1:** Seleção do tamanho (P, M, G, etc.) com exibição clara de peso e rendimento em fatias.
  - **Etapa 2:** Escolha do estilo (*Naked Cake* rústico ou *Bolo Decorado* em chantininho com adicionais e confeitos dinâmicos cadastrados na aba Produtos como `tipoProduto === 'Adicional'`).
  - **Etapa 3:** Escolha do sabor artesanal com filtro dinâmico baseado no estilo selecionado na Etapa 2 (quando *Naked Cake* for escolhido, lista apenas produtos cadastrados como `tipoProduto === 'Bolo Naked'`, com exemplo padrão *Pink Lemonade*; quando *Bolo Decorado* for escolhido, lista os produtos de `Bolo Inteiro`).
  - **Etapas 4 e 5:** Agendamento de data e horário/período de retirada/entrega sob encomenda.
  - **Etapa 6:** Termos essenciais com aceite obrigatório (transporte exclusivo no piso do carro com ar-condicionado, 100% pagamento integral PIX adiantado, alinhamento de decorações especiais no WhatsApp).
  - **Etapa 7:** Campo de observações (dedicatória/escrita na tábua, restrições) e resumo completo com valor total atualizado ao vivo.
- Mensagem de WhatsApp estruturada detalhando todas as escolhas, estilo, adicionais, agendamento e observações do bolo personalizado.
### 31. Auto-Criação de Produtos a Partir de Pedidos, Reconhecimento Flexível de Decorações e Layout Detalhado de Pedidos
- **Auto-criação no Catálogo (`ensureProduct`):** Quando um pedido inclui um bolo personalizado (sabor/tamanho) ou adicionais/decorações (ex.: *Papel Arroz*, *Granulado*) que ainda não existem no catálogo/inventário, o sistema cadastra o produto automaticamente no inventário com seu tipo, tamanho e valor unitário, permitindo que seja preenchido e selecionado nos detalhes e na edição de pedidos sem deixar campos vazios.
- **Reconhecimento Flexível de Adicionais e Decorações:** Suporte a tipos compatíveis (`Decoração` $\leftrightarrow$ `Adicional` e `Bolo Inteiro` $\leftrightarrow$ `Bolo Naked`) e higienização inteligente de prefixos (`Decoração`, `Adicional`, `Confeito`) e sufixos de tamanho, garantindo que confeitos como *Granulado Belga*, *Confeito Granulado Belga Callebaut* e *Papel Arroz* sejam sempre reconhecidos e vinculados corretamente.
- **Layout de Pedidos, Impressão Otimizada e Badge de Alerta:**
  - Alternador de visualização entre Grade e Lista Detalhada (100% texto, sem emojis) com paginação de 10 pedidos por página e controles mobile.
  - Botão de impressão individual em destaque no cabeçalho do pedido e botão de impressão em lote de todos os pedidos filtrados.
  - Regras de impressão avançadas (`@page { margin: 6mm 8mm; }` e `page-break-inside: avoid`) para evitar quebra de comandas em folhas A4 e suporte natural a bobinas térmicas de 80mm/58mm.
  - Indicador numérico (badge de alerta) em tempo real na aba **Pedidos** sinalizando a quantidade de encomendas com status `Pendente` aguardando confirmação.

### 32. Padronização Visual da Tela de Produtos e Modal Elegante de Exclusão
- **Botões e Cards de Produtos Padronizados (`productList.js` & `styles.css`):**
  - Substituição dos emojis soltos (`✏️` e `🗑️`) por botões de ação em texto limpos e elegantes (`Editar` e `Excluir` com variante `action-danger`), no mesmo padrão do painel de Pedidos.
  - Reorganização visual dos cards com cabeçalho (tipo do produto + status do estoque), corpo tipográfico estruturado e rodapé com preço em destaque e botões de ação alinhados.
- **Modal de Cadastro e Edição Modernizado (`index.html` & `productForm.js`):**
  - Campos em grid harmonioso com labels claras, foco visual nos inputs e seletor de tamanho dinâmico (com opções descritivas de rendimento e medidas em cm).
- **Modal Personalizado de Confirmação de Exclusão (`productDeleteModal`):**
  - Substituição do `window.confirm` nativo do navegador por um diálogo modal integrado ao tema da aplicação (Dark/Light mode), exibindo o nome do produto a ser excluído, texto de alerta, botão de cancelamento e botão destrutivo (`Sim, Excluir`).

### 33. Padronização Visual da Tela de Inventário e Modal Customizado de Exclusão
- **Ações e Badges na Tabela de Insumos e Bases (`inventoryView.js` & `styles.css`):**
  - Substituição dos botões de emoji soltos (`✏️` e `🗑️`) por botões de ação em texto puro (`Editar` e `Excluir` em vermelho suave `action-danger`), com layout compacto e alinhamento à direita na coluna de ações.
  - Badges de estoque higienizados para texto puro (*Zerado*, *Baixo*, *Normal*), eliminando emojis visuais.
- **Modal Personalizado de Confirmação de Exclusão (`inventoryDeleteModal`):**
  - Fim do `window.confirm` para Insumos e Bases: exibição de diálogo modal temático com código (`PINXXXX`/`PBAXXXX`), nome do item e botões *Cancelar* e *Sim, Excluir*.
- **Padronização dos Modais de Cadastro/Edição de Insumos e Bases:**
  - Botões de rodapé unificados (*Salvar Insumo* e *Salvar Base*).

### 34. Padronização Visual da Tela de Produção, Modal de Registro e KPIs em Tempo Real
- **Modal de Registro de Produção (`#producaoModal`):**
  - Transformação do antigo formulário inline no topo da página em um modal dedicado (`#producaoModal`), seguindo o padrão de design do sistema.
  - Abertura através do botão `＋ Registrar Produção` no cabeçalho ou ao clicar em `＋ Produzir` diretamente na linha do produto no saldo (pré-selecionando o item e focando no campo de quantidade).
- **Cards de Métricas e KPIs de Produção:**
  - Painel de 4 indicadores em tempo real no topo da view: *Produzido no Período*, *Reservado* (em pedidos abertos), *Disponível* (pronto para entrega) e *Itens Zerados* (sem saldo).
- **Barra de Busca e Filtros Rápidos:**
  - Campo de busca em tempo real por nome do produto ou categoria (`#estoqueSearch`).
  - Pílulas de filtro por categoria (*Todos*, *Fatias*, *Punkitos*, *Bolos*) com contadores dinâmicos integrados.
- **Modal Personalizado de Exclusão no Histórico de Produção (`#producaoDeleteModal`):**
  - Substituição do `window.confirm` nativo por modal temático de confirmação com quantidade, produto e data formatada.
### 35. Matriz de Rentabilidade na Tela de Precificação
- **Tabela Geral de Rentabilidade (`#precOverviewPanel` / `pricingView.js`):**
  - Tabela comparativa consolidada exibindo todos os produtos do catálogo com: *Custo Unitário Real (CMV)*, *Preço de Venda*, *Lucro Bruto (R$)*, *Margem Real (%)* e *Status da Ficha*.
  - Pílulas de filtro dinâmico (*Todos*, *Precificados*, *Sem Ficha*, *Desatualizados*) com contadores ao vivo e campo de busca instantânea.
  - Ao clicar em qualquer produto da matriz ou no botão *Editar Ficha / Precificar*, o sistema carrega a receita e foca na edição.

### 36. Resumo Consolidado de Cozinha (Produção do Dia)
- **Impressão Direta para Bancada de Preparo (`orderList.js`):**
  - Botão **`Resumo da Cozinha`** na barra de ferramentas da tela de Pedidos.
  - Consolida automaticamente as quantidades totais de todos os itens a preparar a partir dos pedidos filtrados (agrupados por tipo, tamanho e sabor), além de compilar dedicatórias e restrições alimentares.
  - Saída compatível com impressoras térmicas (80mm/58mm) e folhas A4.

### 37. Padronização Visual, Paginação e Modal de Exclusão no CRM de Clientes
- **Modal Personalizado de Exclusão (`#customerDeleteModal`):**
  - Fim do diálogo nativo do navegador para exclusão de clientes.
- **Ações e Navegação Paginada (`customerView.js`):**
  - Botões de ação em texto limpo (*Histórico*, *Editar*, *Excluir* com variante `action-danger`), eliminando emojis soltos.
  - Paginação rápida (10 clientes por página) com contador e navegação.

### 38. Sinalização de "Esgotado" no Cardápio Digital Público
- **Feedback Visual Instantâneo (`cardapio.js` & `cardapio.css`):**
  - Produtos de pronta entrega (Fatias, Punkitos) sem estoque de produção passam a exibir badge *Esgotado por hoje*, botão desabilitado e opacidade diferenciada.

### 39. Indicador de Versão e Modal de Novidades do Sistema (v2.4.0)
- **Botão de Versão no Rodapé do Menu (`#btnSystemInfo` & `systemInfo.js`):**
  - Badge fixo na barra lateral esquerda (`v2.4.0` / *Novidades*) com indicador pulsante de novidades não visualizadas (`#versionDot` + `localStorage`).
- **Modal Interativo de Novidades (`#modalSystemInfo`):**
  - Painel com resumo visual das melhorias divididas por categorias: *Produção & Cozinha*, *Precificação*, *CRM de Clientes* e *Cardápio Digital*.
  - Acessível a qualquer momento por administradores e funcionários da equipe.

### 40. Precificação Profissional & Parâmetros de Custos (SENAC / Sebrae)
- **Nova Ficha Técnica com DRE Unitário & Markup Divisor (`pricing.js` & `pricingView.js`):**
  - Cálculo oficial por Markup Divisor eliminando perdas ocultas por multiplicador fixo.
  - Apontamento de tempo de preparo/decoração em minutos e margem de lucro líquido real desejada.
  - Demonstrativo de Preço (DRE) com detalhamento de insumos, mão de obra, custos fixos rateados, embalagens, preço mínimo viável (ponto de equilíbrio), preço sugerido e lucro líquido em R$ por unidade.
  - Interface 100% texto puro, sem emojis, com botões e badges elegantes integrados ao tema.

### 41. Novo Tipo "Docinho" e Filtragem de Itens Não Precificáveis
- **Novo Tipo de Produto "Docinho" (`PRODUCT_TYPES`):**
  - Adicionado suporte nativo ao tipo `Docinho` em todo o ecossistema (catálogo de produtos, pedidos, controle de estoque e precificação).
  - Produto de exemplo **Brigadeiro** criado como padrão (`tipoProduto: 'Docinho'`, `valor: R$ 4,00`, `detalhes: 'Brigadeiro tradicional artesanal 100% cacau'`).
- **Filtragem Inteligente na Tela de Precificação (`pricingView.js`):**
  - Itens dos tipos `Adicional` e `Decoração` passam a ser ocultados da tela de Precificação (seletor de produtos, filtro de tipos e Matriz de Rentabilidade), uma vez que são itens acessórios/complementares que não passam por ficha técnica.

### 42. Padronização de Nomenclaturas Financeiras & Margem de Contribuição
- **Margem de Contribuição no DRE (`pricing.js` & `pricingView.js`):**
  - Adicionada linha explícita no Demonstrativo de Preço exibindo a **Margem de Contribuição** em R$ e % por unidade.
- **Nomenclaturas Padronizadas e Claras (`index.html` & `pricingView.js`):**
  - Ficha Técnica: Atualizado para *Margem Líquida Desejada (%)*.
  - Demonstrativo: Atualizado para *Margem Líquida Real: R$ X,XX /un (XX.X%)*.
  - Matriz de Rentabilidade: Colunas renomeadas para *Lucro Líquido (R$)* e *Margem Líquida (%)*.
  - Parâmetros de Custo: Atualizado para *Margem Líquida Padrão (%)*.

### 43. Indicadores de Ponto de Equilíbrio Operacional (Break-Even) & Ajustes nos Parâmetros de Custo
- **Ponto de Equilíbrio por Produto na Precificação (`pricing.js` & `pricingView.js`):**
  - Cálculo automático da meta de vendas em unidades por mês e por dia útil necessárias para cobrir o total de custos fixos e pró-labore da empresa através da Margem de Contribuição unitária.
  - Box informativo no DRE da Precificação destacando a meta mensal (`un/mês`), meta diária (`un/dia`) e o faturamento mínimo mensal correspondente.
- **Card de Progresso do Ponto de Equilíbrio no Dashboard (`dashboard.js`, `dashboardService.js` & `index.html`):**
  - Painel de acompanhamento em tempo real no topo da tela inicial de Vendas.
  - Mede a Margem de Contribuição acumulada pelos pedidos ativos no período contra a meta mensal dos Gastos Fixos Operacionais (Custos Fixos + Pró-Labore/Equipe).
  - Barra de progresso visual com badge percentual e status dinâmico (*Faltam R$ X,XX para o ponto de equilíbrio* / *Contas do mês 100% pagas!*).
- **Regime de Contratação nos Parâmetros de Custo (`costSettings.js` & `pricingView.js`):**
  - Ao alternar para o regime *Prestador / Fixo (Sem encargos)*, o campo *Encargos Sociais CLT (%)* é automaticamente zerado e configurado como somente leitura, recalculando as taxas horárias e persistindo `0%` sem reverter para o padrão. Ao retornar para *CLT*, o campo é reabilitado para edição.

### 44. DRE com Metodologia Sebrae Pura e Termômetro de Margem de Contribuição
- **Estrutura Explícita da Margem de Contribuição (`pricingView.js` & `pricing.js`):**
  - Demonstração clara e direta da dedução de Custos Variáveis (Insumos + Embalagem) e Despesas Variáveis (Taxas da Maquininha + Impostos) sobre o Preço de Venda.
  - Exibição da Margem de Contribuição monetária (R$/un) e percentual (MC%).
  - Termômetro oficial do Sebrae indicando a qualidade da margem: *Excelente (> 50%)*, *Saudável (30% a 50%)* ou *Alerta (< 30%)*.
  - Ponto de Equilíbrio do Produto (PEF) com meta em unidades (mês e dia) e meta em faturamento mínimo mensal para quitar os gastos fixos operacionais.

### 45. Fechamento Financeiro & Validação de Período no Ponto de Equilíbrio
- **Detecção Inteligente do Período no Ponto de Equilíbrio (`dashboardService.js` & `dashboard.js`):**
  - Implementada a função pura `analyzePeriod(range, now)` que identifica se o período selecionado no filtro de datas é um mês completo do passado (*Mês Encerrado*), o mês corrente (*Mês Atual - Em Aberto*) ou uma faixa customizada.
  - O título do card no Dashboard agora reflete a contextualização do período: `Ponto de Equilíbrio — [Mês]/[Ano] (Mês Encerrado)` ou `Ponto de Equilíbrio — Mês Atual (Em Aberto)`.
- **Status de Atingimento e Lucro Excedente (`dashboardService.js`, `dashboard.js` & `index.html`):**
  - **Mês Encerrado:** exibe o veredito final de fechamento financeiro:
    - Se a meta foi batida: badge verde `Meta Atingida (XX.X%)` acompanhado da mensagem com o valor do lucro excedente (`Mês fechado com sucesso! Contas 100% pagas + R$ X,XX de lucro excedente`).
    - Se a meta não foi batida: badge âmbar `Não Atingido (XX.X%)` acompanhado do déficit restante (`O mês encerrou abaixo da meta. Faltaram R$ X,XX para o ponto de equilíbrio`).
  - **Mês Atual (Em Aberto):** mantém o acompanhamento progressivo em tempo real (`XX.X% Atingido`), com barra de progresso e valores restantes até o ponto de equilíbrio ou excedente acumulado.
- **Rótulo Esclarecedor no Dashboard (`index.html`):**
  - Rótulo atualizado para `Margem Gerada (Total):`, deixando evidente que o cálculo engloba a margem de contribuição de todos os produtos vendidos no período em toda a confeitaria.

### 46. Planilha Simulador de Precificação & DRE Sebrae Atualizada
- **Atualização Completa da Planilha (`docs/Punk_Bolos_Precificacao_Simulador.xlsx`):**
  - **Aba "Parâmetros de Custo":** inclusão de coluna com explicações práticas e detalhadas para cada parâmetro (Custos Fixos da Estrutura, Mão de Obra e Pró-Labore, Jornada de Trabalho, Taxas Horárias por Minuto e Deduções sobre Vendas).
  - **Aba "Ficha Técnica & DRE Sebrae":** atualizada com o produto real de referência (*Bolo Fatia - 11 fatias*), incorporando o DRE com Markup Divisor, dedução explícita de Custos e Despesas Variáveis, Margem de Contribuição monetária e percentual, Classificação Sebrae (*Excelente*), Ponto de Equilíbrio (unidades e faturamento) e Lucro Líquido Real no Caixa.
### 47. Release v2.5.0 — Paridade no Dashboard, Preço Alvo e Alerta Preventivo de Insumos
- **Paridade de Categorias no Dashboard (`dashboard.js`, `dashboardService.js`, `css/styles.css`):**
  - Adicionado suporte completo à categoria `Docinho` nas abas de filtro rápido (`dash-type-tabs`) e no grid de resumo por tipo (`summaryByType`).
  - Card de resumo expandido para 4 categorias (Fatias, Punkitos, Bolos e Docinhos) com destaque ciano/teal (`.type-summary-card.type-docinho`) e grid responsivo (4 colunas desktop, 2 colunas tablet, 1 coluna mobile).
  - Agrupamento de `Bolo Naked` sob a visão unificada de `Bolo Inteiro` ("Bolos") nos filtros e resumos.
- **Preço Alvo na Precificação (`pricing.js`, `pricingView.js`, `index.html`):**
  - Implementada a função pura `calcularMargemPorPrecoAlvo(custoUnitarioTotal, precoAlvo, deducoesVendaPct)` aplicando a fórmula reversa do Markup Divisor oficial.
  - Campo inteligente `Preço Alvo / Fixar Preço (R$)` adicionado à Ficha Técnica: ao digitar o preço final de venda desejado no cardápio, a Margem Líquida Desejada (%) é recalculada e preenchida instantaneamente.
  - Recalcula DRE Sebrae, Margem de Contribuição e Ponto de Equilíbrio em tempo real, com alerta se o preço pretendido for inferior ao custo mínimo de produção.
- **Alerta Preventivo de Insumos com Custo Zero (`pricingView.js`):**
  - Na Ficha Técnica, ingredientes sem registro de compra no Inventário são destacados visualmente com `Sem compra (R$ 0)`.
  - A coluna "Quanto custou" exibe `R$ 0,00 (!)` em tom de aviso quando o ingrediente possui quantidade informada mas custo nulo.
  - Banner de aviso do painel (`#precAviso`) alerta preventivamente sobre ingredientes com custo zero antes de salvar a ficha.
- **Consolidação da Versão Estável v2.5.0 (`systemInfo.js`, `index.html`, `cardapio.html`):**
  - Versão atualizada para `v2.5.0` no cabeçalho de navegação, badge e modal de novidades.
  - Incremento e sincronização dos cache-busters para forçar atualização sem resíduos de cache (`app.js?v=52` e `cardapio.js?v=25`).

### 48. Dashboard 360° — Visão do Dia, Canais de Entrega, Meios de Pagamento e Ranking de Docinhos
- **Painel Operacional "Visão do Dia" (`dashboardService.js`, `dashboard.js`, `index.html`, `css/styles.css`):**
  - Widget no topo do Dashboard com visão imediata para a cozinha: Encomendas de Hoje (pendentes vs. prontas), Pronta Entrega disponível no estoque e Alertas de Insumos zerados ou abaixo do estoque mínimo.
  - Ações rápidas clicáveis que direcionam o usuário diretamente para as abas correspondentes (Pedidos, Estoque e Inventário).
- **Logística & Canais de Entrega (`dashboardService.js`, `dashboard.js`, `index.html`):**
  - Gráfico Donut de Canais de Entrega adicionado ao lado do Ranking de Sabores, equilibrando perfeitamente a grade em 2 colunas.
  - Agrupamento inteligente via `summaryByDeliveryMethod` e `normalizeDeliveryMethod`: Retirada, Entrega Própria e Uber Flash/Cliente.
  - Tooltips detalhados exibindo quantidade de pedidos, percentual de participação e receita total faturada por modalidade.
- **Visão Financeira & Meios de Pagamento (`dashboardService.js`, `dashboard.js`, `index.html`):**
  - Gráfico Donut de Meios de Pagamento (PIX, Crédito, Débito e Dinheiro) com cores semânticas e tooltip de faturamento.
  - Subtítulo no card de Lucro Bruto com Margem Média (%) e CMV Médio (%) (Custo da Mercadoria Vendida).
- **Ranking de Sabores de Docinhos (`dashboard.js`, `index.html`, `css/styles.css`):**
  - 4ª coluna de ranking adicionada no grid inferior, completando a paridade de sabores de Docinhos junto a Fatias, Punkitos e Bolos.

### 49. Catálogo de Produtos — Filtros Rápidos por Categoria, Busca Instantânea e Paginação
- **Pílulas de Categoria & Contadores em Tempo Real (`productList.js`, `index.html`, `css/styles.css`):**
  - Substituição do antigo select por pílulas visuais categorizadas com ícones e badges de contagem (`Todos`, `Fatias`, `Punkitos`, `Bolos`, `Naked`, `Docinhos`, `Decoração`, `Adicionais`).
  - Atualização dinâmica de contadores e ocultação inteligente de categorias sem produtos cadastrados.
- **Busca Instantânea por Sabor ou Título (`product.js`, `productList.js`, `index.html`):**
  - Campo de busca em tempo real com filtro por sabor, tamanho e detalhes do produto, combinável com as categorias.
- **Paginação de 12 Itens por Página (`product.js`, `productList.js`, `index.html`, `css/styles.css`):**
  - Navegação paginada com botões Anterior/Próxima e indicador de páginas e total de produtos.
  - Reset automático para página 1 ao alterar categoria ou buscar, e scroll suave ao navegar entre páginas.
- **Funções Puras e Testes (`product.js`, `test/product.test.js`):**
### 50. Correção na Persistência da Ficha Técnica — Preço Alvo e Margem Líquida
- **Persistência de Preço Alvo e Margem Líquida (`storage.js`, `pricing.js`, `pricingView.js`):**
  - Correção na serialização (`toPrecificacaoRow`, `fromPrecificacaoRow`, `normalizePrecificacao`) para persistir `precoAlvo`, `tempoPreparoMinutos` e `lucroLiquidoDesejado` tanto no LocalStorage quanto no Supabase (via metadados embutidos em `itens` JSONB e mapeamento direto em `margem` e `multiplicador`).
  - Preenchimento automático do campo `precPrecoAlvo` na recarga de produto (`loadProduto`), mantendo o preço alvo fixado pelo usuário sem ser sobrescrito pelo recálculo padrão.
  - Sincronização inteligente no formulário: alterar `precPrecoAlvo` recalcula a margem líquida preservando o preço alvo; alterar diretamente a margem líquida limpa o preço alvo fixado para recalcular o novo preço sugerido.
  - Adicionados testes unitários em `test/pricing.test.js` cobrindo normalização e preservação de `precoAlvo`.

### 51. Tela de Pedidos — Cards Compactos Inteligentes, Detalhes Expansíveis e Pílulas de Status
- **Cards Compactos com Resumo Inteligente (`orderList.js`, `css/styles.css`):**
  - Cabeçalho limpo com número, data, badges semânticos de status/pagamento/cortesia e valor total (`order-header-total`) em destaque à direita.
  - Resumo de alto impacto em 3 linhas:
    - Linha 1: Cliente com link direto para WhatsApp e badge de Retirada/Entrega.
    - Linha 2: Resumo formatado de itens via `formatItemsSummary(itens)` (ex.: *"3 itens: 1× Bolo Cenoura (P), 2× Punkitos Tradicional (+1 outro)"*) com tooltip completo e tag visual `📝 Obs` se o pedido tiver observações.
    - Linha 3: Barra compacta com ação primária de produção ("Concluir" rápido para pedidos não finalizados), botão individual de "Imprimir comanda" e botão "Ver detalhes ▾ / Ocultar detalhes ▴".
- **Painel de Detalhes Expansíveis (`orderList.js`, `css/styles.css`, `css/responsive.css`):**
  - Painel animado (`order-card-details`) exibido ao clicar em expandir, contendo lista discriminada item a item com quantidades e subtotais, caixa de endereço completo com modalidade de entrega, observações completas e rodapé com ações de gestão (Editar, Duplicar, Cancelar e Excluir).
  - Botão global "Expandir Todos / Recolher Todos" (`btnOrderToggleAll`) na barra de ferramentas de pedidos, com persistência do estado e atualização automática da contagem/rótulo.
- **Pílulas Interativas de Filtro por Status (`orderList.js`, `index.html`, `css/styles.css`):**
  - Barra de pílulas visuais (`order-status-filters`) com contadores em tempo real para cada status: `Todos`, `Pendentes`, `Em Produção`, `Embalados`, `Concluídos` e `Cancelados`.
  - Contadores integrados ao filtro temporal de período (`dateFilter`), recalculados dinamicamente na renderização e mantendo paridade com o select legado oculto.
- **Otimização Responsiva para Mobile (`css/responsive.css`):**
  - Em telas de celulares (≤ 480px), as ações compactas se adaptam com botões em largura total e alvos de toque ergonomicamente confortáveis (min-height: 36px).
- **Compilação CSS & Cache-Buster:**
  - CSS inline sincronizado via `node tools/build-css.js` e cache-buster atualizado para `app.js?v=56`.

### 52. Módulo de Compras (Entrada de Nota / Feira em Lote) integrado ao Inventário e Precificação
- **Módulo Puro de Negócio (purchases.js, test/purchases.test.js):**
  - Geração de código sequencial automático (CMP0001, CMP0002...).
  - Cálculo dinâmico do custo unitário por insumo com base no valor pago e quantidade/embalagem adquirida.
  - Aplicação atômica no estoque físico (insumo.estoqueAtual) e registro no histórico de compras do insumo (insumo.compras), atualizando o custo unitário vigente para precificação de receitas.
  - Reversão segura em caso de exclusão de compra, restaurando o saldo do estoque e removendo os registros do histórico.
  - Testes unitários puros cobrindo 100% dos cenários de cálculo, validação, persistência e reversão.
- **Camada de Persistência (storage.js):**
  - Chave punkbolos.compras com suporte a LocalStorage e sincronização com a nuvem (Supabase).
  - Funções getAllPurchases(), savePurchases() e deletePurchase().
- **Interface e Experiência do Usuário (purchasesView.js, index.html, css/styles.css):**
  - Nova aba Compras na navegação desktop (nav-tab--mobile-hidden), mantendo a política de telas móveis.
  - Cards de métricas financeiras de compras: Total Gasto no Mês, Compras Registradas e Itens Adquiridos.
  - Tabela completa com código, data, fornecedor, pagamento, resumo de itens, valor total e ações.
  - Busca textual instantânea (código, fornecedor, ingrediente), filtro por forma de pagamento e paginação (10 itens/pág).
  - Modal dinâmico #compraModal para entrada de nota com múltiplos insumos, preview em tempo real de custo unitário e total calculado.
  - Modal de espelho da compra #compraDetalhesModal e modal de exclusão com confirmação #compraDeleteModal.
  - Notificação de mudança em tempo real (purchasesView.setChangeListener) para sincronização imediata das views de Inventário e Precificação.
- **Compilação CSS & Cache-Buster:**
  - CSS compilado para <style> inline via node tools/build-css.js e cache-buster atualizado para app.js?v=57.

### 53. Leitura Inteligente de Notas Fiscais e Cupons com IA (Gemini Vision) e XML
- **Módulo Puro de Extração e Matching (receiptParser.js, test/receiptParser.test.js):**
  - Integração direta com a API do Google Gemini (gemini-1.5-flash via Google AI Studio gratuito).
  - Parser local universal para arquivos .XML de NF-e e NFC-e.
  - Algoritmo de casamento inteligente (matchInsumo) com normalização de acentos, tratamento de abreviações comerciais comuns (AC REF, MANT PAUL, CR CHEESE, FERM PO, etc.) e pontuação de similaridade para vínculo automático com insumos do Inventário.
  - Testes unitários puros cobrindo 100% das rotinas de normalização, XML parsing e matching de insumos (257 testes passando).
- **Interface e Experiência do Usuário (purchasesView.js, index.html, css/styles.css):**
  - Botão "📷 Ler Nota com IA" na barra de ações da tela de Compras.
  - Modal #importNotaModal com alternância entre Foto do Cupom (upload ou câmera direta no celular) e Arquivo XML.
  - Campo de configuração e persistência da Chave de API do Gemini no navegador do usuário (storage.saveGeminiApiKey).
  - Pré-preenchimento instantâneo do modal #compraModal com todos os campos da nota, itens identificados e indicação visual para conferência antes de salvar.
- **Compilação CSS & Cache-Buster:**
  - CSS inline sincronizado via node tools/build-css.js e cache-buster atualizado para app.js?v=58.

### 54. Release v2.6.0 — Modo Fornada em Lote, Atalhos na Tabela de Estoque e Central de Histórico de Novidades
- **Produção em Lote & Modo Fornada (estoque.js, estoqueView.js, index.html, css/styles.css):**
  - Implementada a função pura buildBatchProductions para geração e validação de registros de produção em lote com data, observações e identificadores únicos.
  - Modal "Registrar Fornada (Lote)" (#fornadaModal) com visualização em grade dos itens do catálogo, filtros rápidos de categoria (.fornada-cat-pill), busca instantânea, steppers ergonômicos e atalhos rápidos (+5, +10, +12) para apontar fornadas completas em 1 único clique.
  - Atalhos instantâneos na tabela de saldo de estoque: botões compactos +1, +5, +10 na linha de cada produto para registrar produção no dia sem abrir modal.
- **Sincronização em Tempo Real & Cozinha (realtime.js, index.html, test/realtime.test.js):**
  - Integração nativa com Supabase WebSockets (Phoenix Channels) escutando eventos de INSERT, UPDATE e DELETE na tabela de pedidos com autenticação RLS.
  - Alerta sonoro de comanda sintetizado localmente via Web Audio API com 2 tons harmônicos puros e controle de som ativado/desativado.
  - Destaque visual pulsante na esteira da cozinha para novos pedidos recebidos em tempo real.
- **Central de Novidades & Histórico de Versões (systemInfo.js, index.html, css/styles.css):**
  - Modal de Novidades (#modalSystemInfo) modernizado com abas de navegação no histórico de versões (v2.6.0, v2.5.0 e v2.4.0).
  - Preservação integral do histórico das versões anteriores para consulta contínua da equipe.
### 55. Campo de Desconto (R$) em Pedidos com Recálculo Dinâmico e Discriminação Visual
- **Regras de Negócio e Cálculo Líquido (`order.js`, `test/order.test.js`):**
  - Atualizada a função pura `orderTotalValue(items, pagamento, desconto)` para abater o desconto em reais do subtotal dos itens.
  - Regra de proteção: total mínimo delimitado em R$ 0,00 (impede totais negativos caso o desconto supere o subtotal) e total zerado quando a forma de pagamento for *Cortesia*.
  - `createOrder` e `duplicateOrder` preservam o atributo `desconto`, normalizado com precisão de 2 casas decimais.
  - `validateOrder` valida se o desconto é não-negativo.
  - 8 novos testes unitários automatizados cobrindo todos os fluxos de desconto (parcial, total, cortesia, duplicação e validação).
- **Interface e Experiência do Usuário (`index.html`, `orderForm.js`, `orderList.js`, `css/styles.css`, `css/responsive.css`):**
  - Campo "Desconto (R$)" com prefixo visual "R$" no modal de pedidos (`#orderModal`), disponível tanto para novos pedidos quanto para edição.
  - Recálculo instantâneo (`recalcTotal`) enquanto o usuário digita: exibe Subtotal dos itens, tag de desconto (`- R$ X,XX`) e Total do Pedido líquido.
  - Cards de pedidos em modo Grade exibem pílula destacada `.order-discount-pill` quando há desconto aplicado (`Desc. -R$ X,XX`).
  - Modo Lista exibe linha de apoio `.order-subtotal-hint` com Subtotal e Desconto.
  - Impressão de comanda/recibo (`printOrders`) discrimina Subtotal, Desconto e Total a pagar.
- **Integração CRM & WhatsApp (`customerService.js`, `test/customer.test.js`):**
  - Função `gerarMensagemPedido` atualizada para discriminar Subtotal e Desconto antes do Total na mensagem de confirmação para o cliente.
- **Persistência Segura (`storage.js`):**
  - Suporte a persistência retrocompatível no LocalStorage e no payload do Supabase através de metadados embutidos nos itens do pedido.
- **Compilação CSS & Cache-Buster:**
  - CSS inline compilado via `node tools/build-css.js` e cache-buster atualizado para `app.js?v=81`.

### 56. Arquitetura White Label, Tela de Configurações Geral e Permissões por Brand (RBAC + Feature Flags)
- **Banco de Dados & Provisionamento (`supabase/migration_brand_settings.sql`, `supabase/bootstrap_full.sql`):**
  - Criadas as tabelas `public.brand_settings` (identidade, tema, categorias, servicos) e `public.user_roles` (`super_admin`, `brand_admin`, `operador`), além da view pública `public.vw_brand_public`.
  - Proteção real no servidor via RLS e trigger `trg_protect_brand_services`, impedindo que perfis diferentes de `super_admin` alterem os serviços contratados da brand.
  - RPC `upsert_user_role_by_email` para atribuir e gerenciar perfis de usuários do Supabase Auth diretamente pela interface.
  - Script consolidado e idempotente `bootstrap_full.sql` para provisionar novas bases White Label em uma única execução.
- **Módulo Puro, Motor Dinâmico e Persistência (`brandConfig.js`, `themeEngine.js`, `supabase.js`, `storage.js`, `test/brandConfig.test.js`):**
  - Regras puras para defaults 100% compatíveis com a Punk Bolos, 4 presets visuais (*Moderno Pop*, *Minimalista Clean*, *Gourmet Editorial*, *Clássico Artesanal*), 7 fontes Google Fonts, derivação automática de tokens de cor, catálogo de 17 serviços/add-ons, 3 presets de plano e matriz RBAC.
  - Motor `themeEngine.js` aplicando paleta claro/escuro, tipografia, bordas, cards, logo, nome da marca e visibilidade de abas/add-ons em tempo real no painel admin, login e cardápio público.
  - 9 novos testes unitários cobrindo toda a lógica pura de White Label e permissões (total de 288 testes passando).
- **Tela de Configurações Geral e Categorias Dinâmicas (`settingsView.js`, `index.html`, `app.js`, `order.js`, `orderForm.js`, `product.js`, `productForm.js`, `productList.js`, `estoque.js`, `customerService.js`, `orderList.js`, `cardapio.js`, `login.js`):**
  - Nova view `#view-configuracoes` com 5 sub-abas (*Marca & Identidade*, *Aparência & Design*, *Categorias & Operação*, *Serviços & Permissões*, *Usuários & Acessos*).
  - Upload de logo otimizada em Base64 (Canvas até 360px) ou URL pública, preview ao vivo de design e controle de acesso nas rotas (`navigate`).
  - Categorias de produto desacopladas nos cadastros, pedidos, filtros e regras de estoque sob encomenda.
- **Compilação CSS & Cache-Buster:**
  - CSS inline compilado via `node tools/build-css.js` e cache-busters atualizados (`app.js?v=82`, `login.js?v=15`, `cardapio.js?v=28`).

### 57. Desacoplamento Multi-Nicho White Label & Seed Pomeo Burguer
- **Preset & Helpers Multi-Nicho (`brandConfig.js`, `test/brandConfig.test.js`):**
  - Adicionado 5º preset visual **Braseiro Artesanal** voltado a hamburguerias artesanais (carvão escuro + âmbar/brasa + creme quente, fonte `DM Sans`, bordas `8px` e cards flat).
  - Helpers `brandHasCakeWizard(settings)` e `getDashboardCategories(settings)` garantindo adaptação automática entre confeitaria e outros segmentos alimentícios.
- **Telas 100% Dinâmicas por Categoria da Brand (`dashboard.js`, `dashboardService.js`, `estoqueView.js`, `orderList.js`, `cardapio.js`, `menuService.js`, `storage.js`):**
  - Dashboard (abas, cards de resumo e rankings), Produção (pílulas e modal de lote), Pedidos (filtro de produto) e Cardápio Digital (filtros, textos, nome da marca no WhatsApp e status "Feito na hora") agora leem diretamente das categorias configuradas em `brand_settings`.
  - Wizard "Monte seu Bolo" e auto-seed de produtos de confeitaria exibidos/executados somente em brands com categorias de bolo ativas.
- **Seed Inicial (`supabase/seed_pomeo_burguer.sql`):**
  - Script SQL idempotente pré-configurando identidade, tema e categorias iniciais da **Pomeo Burguer**.
- **Cache-Busters & Testes:**
  - Cache-busters atualizados (`app.js?v=83`, `cardapio.js?v=29`) e suíte expandida para 289 testes passando.

### 58. Centralização de Parâmetros de Custo no Financeiro e Neutralização de Textos White Label
- **Fonte Única de Custos (`financialView.js`, `pricingView.js`, `app.js`, `index.html`):**
  - Campo *Margem Líquida Padrão na Precificação (%)* (`#finLucroPadraoPct`) incorporado à aba **Financeiro** com sincronização automática para Precificação e Produtos ao salvar.
  - Botão de custos na tela de **Precificação** convertido em atalho inteligente (*Custos no Financeiro*) que navega para a aba Financeiro quando ela está ativa, mantendo o modal de fallback apenas para brands sem o módulo Financeiro habilitado.
- **Neutralização de Textos White Label (`index.html`, `financialView.js`, `pricingView.js`, `customerView.js`, `themeEngine.js`, `login.html`):**
  - Removidos termos fixos de confeitaria (confeitaria, confeiteiro, forno, bolo, fatia, tábua, massas/recheios) nos formulários de Financeiro, Parâmetros de Custo, Precificação, Clientes, Pedidos e Produtos.
  - Corrigido o seletor `.login-brand-name` em `themeEngine.js` para exibir o nome da brand corretamente na tela de login.
  - Cache-busters atualizados (`app.js?v=84`, `login.js?v=16`) com 289/289 testes passando.

### 59. Blindagem de RBAC (Anti-Lockout, Usuários Inativos e Limpeza de Sessão)
- **Segurança no Banco (`supabase/migration_brand_settings.sql`, `supabase/bootstrap_full.sql`):**
  - Proteção anti-lockout em `upsert_user_role_by_email`: ao cadastrar o primeiro usuário quando `user_roles` está vazia, o usuário logado é registrado automaticamente como `super_admin`.
  - Bloqueio de rebaixamento/desativação do último `super_admin` ativo.
  - `current_user_role()` passa a retornar `'inativo'` para usuários com `ativo = false` (bloqueando o acesso).
- **Segurança no Frontend (`supabase.js`, `storage.js`, `brandConfig.js`, `settingsView.js`, `app.js`, `index.html`, `test/brandConfig.test.js`):**
  - Remoção de `punkbolos.user_role` no logout (`clearSession`), evitando flash de permissões ao trocar de conta no mesmo navegador.
  - Desconexão automática com aviso quando o perfil retornado for `'inativo'`.
  - Proteção contra auto-remoção na tabela de usuários (`Você` sem botão Remover na própria linha) e cache-buster atualizado (`app.js?v=85`).

### 60. Central de Ajuda Interativa, Exportação em PDF e Manual do Usuário
- **Módulo Puro e Controller (`js/modules/helpGuide.js`, `js/modules/helpView.js`, `test/helpGuide.test.js`):**
  - Criado o guia padronizado com 12 seções (*Primeiros Passos*, 10 menus do painel administrativo e *Cardápio Digital Público*), cada qual estruturada em *Para que serve*, *Passo a passo*, *Atalhos e boas práticas*, *Regras automáticas* e *Conexão com o sistema*.
  - Filtragem dinâmica por perfil RBAC (`super_admin`, `brand_admin`, `operador`, `inativo`) e serviços habilitados da brand, além de busca textual sem acento e case-insensitive.
  - Geração de HTML paginado (`buildPrintableManualHtml`) com identidade visual da brand (nome, logo, cor primária, perfil e data de emissão) para exportação em PDF via impressão nativa (`@media print` em `#printContainer`), sem dependências externas.
  - 6 novos testes unitários automatizados (total de **295/295** testes passando).
- **Interface e Documentação (`index.html`, `js/app.js`, `css/styles.css`, `css/responsive.css`, `docs/MANUAL_USUARIO.md`):**
  - Botão **Ajuda / Manual** no rodapé da barra lateral abrindo o modal `#modalHelpGuide` diretamente no tópico da aba ativa, com índice lateral, busca instantânea, navegação Anterior/Próximo e botão **Salvar PDF / Imprimir**.
  - Criado o documento versionado `docs/MANUAL_USUARIO.md` com todos os menus e matriz RBAC.
  - CSS inline compilado via `node tools/build-css.js` e cache-buster atualizado para `app.js?v=86`.

### 61. Eliminação do Flash da Marca Padrão (Injeção SSR + Cache Pre-Paint White Label)
- **Injeção SSR no Servidor (`lib/brandHtmlInjector.js`, `server.js`, `test/brandHtmlInjector.test.js`):**
  - `server.js` passa a consultar `vw_brand_public` do Supabase da instância com cache em memória (TTL 60s, stale-while-revalidate e pré-aquecimento no startup).
  - Ao servir `index.html`, `login.html`, `cardapio.html` e `reset-password.html`, o HTML já sai com título, metatags Open Graph/WhatsApp, nome da marca, paleta CSS (`#brandDynamicTheme`), fonte, categorias iniciais do cardápio e `window.__BRAND_BOOTSTRAP__`, eliminando o flash da Punk Bolos inclusive no primeiro acesso em navegador virgem.
  - Endpoint `POST /api/brand-cache/invalidate` acionado automaticamente em `storage.saveBrandSettings()` para atualizar o cache SSR imediatamente após salvar configurações.
  - 5 novos testes unitários automatizados (total de **300/300** testes passando).
- **Pre-Paint e Ajustes de Identidade (`index.html`, `login.html`, `cardapio.html`, `reset-password.html`, `js/modules/storage.js`, `js/utils/theme.js`, `js/utils/themeEngine.js`):**
  - Fallback síncrono `#brandPrepaintFallback` no `<head>` para cenários offline ou timeout.
  - `theme.js` passa a respeitar o `modoPadrao` configurado na brand quando o usuário ainda não alternou o tema manualmente.
  - Corrigido o seletor `.login-brand` em `themeEngine.js` (preservando o `<picture>` da logo no login) e ocultada a logo padrão da Punk Bolos em outras marcas sem `logoUrl` configurada.
  - Cache-busters atualizados (`app.js?v=87`, `login.js?v=17`, `cardapio.js?v=30`).

### 62. Backend Node.js + Fastify (Fase 1): Bases & Financeiro na Nuvem, Proxy IA e Auditoria de Acessos
- **API REST em Fastify (`backend/`, `server.js`, `package.json`, `Dockerfile`, `.env.example`, `test/backendApi.test.js`):**
  - Nova camada de backend em `backend/` (`app.js`, `config/env.js`, `services/supabaseClient.js`, `middlewares/auth.js` e módulos `health`, `me`, `bases`, `finance`, `accessLogs`, `ai`) servindo `/api/v1/*`, `/js/config.js` e arquivos estáticos com proteção contra exposição de `.env`, `backend/` e `package.json`.
  - Validação de Bearer JWT do Supabase Auth + RBAC no servidor com repasse do token ao PostgREST (mantendo RLS ativo no banco).
  - Proxy seguro `POST /api/v1/ai/parse-receipt` usando `GEMINI_API_KEY` do servidor (com fallback opcional para chave manual) e `GET /api/v1/ai/status`.
  - 7 testes de integração Fastify (`app.inject`) elevando a suíte para **307/307** testes passando.
  - Collection Postman/Insomnia pronta em `docs/api-phase1.postman_collection.json`.
- **Banco de Dados (`supabase/migration_phase1_backend.sql`, `supabase/bootstrap_full.sql`):**
  - Migração aditiva e idempotente criando `public.bases`, `public.financial_settings` e `public.access_logs` com índices e RLS.
- **Frontend Integrado (`apiClient.js`, `storage.js`, `costSettings.js`, `auth.js`, `login.js`, `purchasesView.js`, `settingsView.js`, `app.js`, `index.html`, `css/styles.css`, `css/responsive.css`):**
  - Sincronização na nuvem (com migração automática do `LocalStorage`) para **Bases (PBA)** e **Parâmetros Financeiros**.
  - Badge fixa no cabeçalho identificando o usuário logado (avatar de iniciais, nome, perfil e popover com horário da sessão atual + atalho para histórico).
  - Nova coluna **Último acesso** e card **Histórico de Acessos** (com filtros por usuário e evento) em **Configurações -> Usuários & Acessos**.
  - CSS inline compilado via `node tools/build-css.js` e cache-busters atualizados (`app.js?v=88`, `login.js?v=18`).

### 63. Vertentes de Negócio (Confeitaria / Hamburgueria) e Modificadores por Item (Entrega 2A)
- **Motor de Vertentes (`brandConfig.js`, `settingsView.js`, `seed_pomeo_burguer.sql`, `test/brandConfig.test.js`):**
  - Criado o catálogo `BUSINESS_SEGMENTS` (`confeitaria`, `hamburgueria`, `generico`) com capacidades comportamentais (`cakeWizard`, `itemModifiers`, `meatDoneness`, `itemAddons`, `itemRemovals`, `madeToOrderLabel`) e inferência automática retrocompatível.
  - Novo seletor **Vertente / Segmento do Negócio** em **Configurações -> Marca & Identidade**.
- **Modificadores por Item no Painel e Cardápio (`order.js`, `orderForm.js`, `orderList.js`, `describe.js`, `customerService.js`, `menuService.js`, `cardapio.js`, `cardapio.html`, `css/styles.css`, `css/cardapio.css`, `test/order.test.js`):**
  - Suporte a `pontoCarne`, `adicionais` pagos vinculados ao item (somando no `valorUnitario` efetivo e no total do pedido), `remocoes` rápidas e `observacaoItem`.
  - Painel dobrável **Personalizar** dentro de cada item no modal de pedidos (ativo apenas em marcas de hamburgueria/delivery, mantendo a Punk Bolos intacta).
  - Modal `#itemModifiersModal` no Cardápio Digital permitindo que o cliente personalize ponto da carne, adicionais, remoções e observações por item antes de adicionar à sacola, com resumo completo nos cards, na comanda impressa e na mensagem do WhatsApp.
  - CSS inline compilado via `node tools/build-css.js`, cache-busters atualizados (`app.js?v=90`, `cardapio.js?v=31`) e **309/309** testes passando.

### 64. Fotos Reais de Produtos e Controle de Cardápio Aberto/Pausado (Entrega 2B)
- **Banco de Dados (`supabase/migration_phase2_products_media.sql`, `supabase/bootstrap_full.sql`):**
  - Adicionada coluna `imagem_url` em `public.products` e atualizada a view pública `vw_cardapio_produtos` expondo `imagem_url` no Cardápio Digital.
  - Mapeamento retrocompatível em `storage.js` (envia `imagem_url` somente quando usada ou limpa, evitando falha em bases ainda sem a migração).
- **Upload e Vitrine de Fotos (`product.js`, `productForm.js`, `productList.js`, `cardapio.js`, `index.html`, `css/styles.css`, `css/cardapio.css`, `test/product.test.js`):**
  - Modal de cadastro/edição de produto ganhou upload de foto com compressão automática via Canvas (até 640px em WebP/JPEG), opção de URL pública, preview ao vivo e remoção.
  - Fotos exibidas nos cards da aba **Produtos**, nos cards do **Cardápio Digital** e no topo do modal de personalização de item.
- **Status Real Aberto / Pausado (`brandConfig.js`, `settingsView.js`, `app.js`, `cardapio.js`, `lib/brandHtmlInjector.js`, `test/brandHtmlInjector.test.js`):**
  - Botão rápido no cabeçalho (`#btnToggleStoreStatus`: *Aberto* / *Pausado*) para `super_admin` e `brand_admin`, além de configuração de status e mensagem de pausa em **Configurações -> Marca & Identidade**.
  - Cardápio Digital (incluindo SSR) exibe selo **Fechado / Pausado no momento**, banner com mensagem/horário e trava adição/envio de pedidos enquanto pausado.
  - CSS inline compilado via `node tools/build-css.js`, cache-busters atualizados (`app.js?v=91`, `cardapio.js?v=32`) e **310/310** testes passando.

### 65. Pedidos Server-Side, Anti-Fraude no Cardápio e Colunas Reais no Banco (Entrega 2C)
- **Schema Limpo (`supabase/migration_phase2_orders_schema.sql`, `supabase/bootstrap_full.sql`):**
  - Coluna real `desconto` em `public.orders` e colunas reais `tempo_preparo_minutos`, `lucro_liquido_desejado` e `preco_alvo` em `public.precificacoes`, com backfill automático de registros `_meta` antigos e fallback retrocompatível no backend.
- **Endpoints Server-Side (`backend/modules/orders.js`, `backend/app.js`, `docs/api-phase1.postman_collection.json`, `test/backendApi.test.js`):**
  - `GET/POST /api/v1/orders`, `PATCH/DELETE /api/v1/orders/:id` (exclusão restrita a `super_admin` e `brand_admin`) com recálculo de subtotal/modificadores/desconto e validação de estoque derivado no servidor (`409 insufficient_stock`).
  - `POST /api/v1/public/orders` bloqueando cardápio desativado (`403`), loja pausada (`423`), falta de estoque (`409`) e re-precificando itens e adicionais contra os valores autoritativos do catálogo (`vw_cardapio_produtos`).
  - Pasta **7. Pedidos (CRUD & Cardápio Público)** adicionada à collection Postman.
- **Integração Frontend (`apiClient.js`, `storage.js`, `cardapio.js`, `index.html`, `cardapio.html`):**
  - Escritas de pedidos no painel e checkout do Cardápio Digital roteados para o backend Fastify (com fallback seguro offline), cache-busters atualizados (`app.js?v=92`, `cardapio.js?v=33`) e **312/312** testes passando.

### 66. Otimização de Performance do Primeiro Carregamento (Lazy Loading, 2 Estágios e `/api/v1/bootstrap`)
- **SSR e Cache HTTP (`lib/brandHtmlInjector.js`, `backend/app.js`, `backend/services/supabaseClient.js`):**
  - Google Fonts dinâmicas no SSR convertidas para carregamento assíncrono (`preconnect` + `media="print" onload="this.media='all'"`), eliminando bloqueio de pintura na Pomeo.
  - Timeout SSR reduzido para `1200ms` e cache HTTP em produção configurado com `max-age=300, stale-while-revalidate=86400` para módulos ES6.
  - Deduplicação `inflight` + consultas paralelas em `verifyUserToken()`, eliminando chamadas redundantes de autenticação no startup.
- **Bootstrap Consolidado e Carga em 2 Estágios (`backend/modules/me.js`, `apiClient.js`, `storage.js`, `docs/api-phase1.postman_collection.json`):**
  - Novo endpoint `GET /api/v1/bootstrap` retornando `me + bases + financial_settings` em 1 única requisição.
  - `storage.init()` dividido em Estágio 1 (crítico imediato: pedidos, produtos, produções, brand, role, bootstrap) e Estágio 2 (background não-bloqueante: insumos, precificações, clientes e compras).
- **Lazy Loading no Frontend (`js/app.js`, `index.html`):**
  - 11 módulos secundários (`inventoryView`, `shoppingList`, `pricingView`, `excelModal`, `purchasesView`, `financialView`, `customerView`, `customerForm`, `settingsView`, `helpView` e `importExport`) convertidos para `import()` dinâmico sob demanda, cortando mais da metade dos arquivos JS baixados no carregamento inicial (`app.js?v=93`, **312/312** testes passando).

### 67. Pacote Rápido de Performance (Minificação CSS, Cache SSR Comprimido, Lazy Chart.js e Paginação de Pedidos)
- **Minificação Segura de CSS Inline (`tools/build-css.js`, `index.html`, `cardapio.html`, `login.html`):**
  - Minificador sem dependências preservando strings (`"..."`, `'...'`) e `calc()`, reduzindo o bloco CSS inline em **-22,6%** no `index.html` (`-34,3 KB`), **-22,0%** no `cardapio.html` (`-12,6 KB`) e **-33,6%** no `login.html` (`-1,6 KB`).
- **Compressão Rápida e Cache em Memória no Servidor (`backend/app.js`, `test/backendApi.test.js`):**
  - Brotli ajustado para qualidade `4` e Gzip em nível `6`, reduzindo uso de CPU por requisição no Render Free.
  - Cache LRU limitado (`80` entradas) para assets estáticos de texto e HTML SSR já comprimidos, com invalidação automática em `POST /api/brand-cache/invalidate` e por `mtime`.
- **Carregamento Sob Demanda do `Chart.js` (`js/modules/dashboard.js`, `index.html`):**
  - Removido o script global `chart.umd.min.js` (`200 KB`) do `index.html`; carregado dinamicamente apenas ao renderizar os gráficos do Dashboard (`app.js?v=94`).
- **Carga Rápida de Pedidos, Paginação Completa e `structuredClone` (`js/modules/supabase.js`, `js/modules/storage.js`):**
  - Estágio 1 busca pedidos dos últimos 90 dias + pedidos ativos/sem data (`listOrdersRecent`); Estágio 2 busca o histórico completo paginado via cabeçalho `Range` (`listOrdersPaginated`), evitando o corte silencioso de 1.000 linhas do PostgREST e mesclando no cache sem sobrescrever edições locais.
  - Snapshots em `storage.js` migrados de `JSON.parse(JSON.stringify(...))` para `structuredClone` nativo (**313/313** testes passando).

### 68. Tela de Produção Adaptada para Categorias Dinâmicas e Vertente Hamburgueria
- **Resgate de Categorias Dinâmicas (`js/modules/estoqueView.js`, `js/modules/estoque.js`, `test/estoque.test.js`):**
  - Corrigido `populateTipoSelect()` para ler `order.getProductTypes()` + tipos presentes no catálogo em vez da constante fixa `order.PRODUCT_TYPES`, passando a listar Burgers, Combos, Porções, Bebidas, Sobremesas e demais categorias customizadas.
  - `getSaldoVisivel()` passa a manter o catálogo visível mesmo com filtro de período ativo (preservando os totais do período nas colunas, KPIs e histórico).
  - Removido fallback fixo `'Fatia'` em `estoque.nomeProduto()`.
- **Experiência Nativa para Hamburgueria vs Confeitaria (`js/modules/estoqueView.js`, `js/modules/productList.js`, `css/styles.css`, `index.html`):**
  - Na vertente `hamburgueria`, rótulos e modais de lote são adaptados dinamicamente para **Reposição em Lote** / **+ Reposição Avulsa** / **+ Repor** (preservando **Fornada** intacta na confeitaria).
  - Itens marcados como *Feito na hora / Sob encomenda* exibem selo azul (`stock-made`) em vez de `Zerado`/`Sem estoque` e não inflam o KPI de Itens Zerados.
  - Removidas pílulas e opções fixas de confeitaria no HTML inicial da Produção, do modal de lote e do filtro de produto em Pedidos; CSS inline recompilado e cache-buster atualizado (`app.js?v=95`, **313/313** testes passando).

### 69. Auditoria e Higienização Completa White Label (Zero Resquícios de Marca/Confeitaria)
- **Mensagens, Impressões, CSV e IA Parametrizados por Marca (`customerService.js`, `customerView.js`, `orderList.js`, `shoppingList.js`, `importExport.js`, `receiptParser.js`):**
  - Mensagens de WhatsApp do CRM (Aniversário, Resgate de Inativos e Cartão Fidelidade) passaram a usar o nome real da marca e a vertente ativa (sem citar *Punk Bolos*, *bolo* ou *fatias* em hamburguerias).
  - Impressão do Resumo de Cozinha e Lista de Compras (WhatsApp + prancheta) exibem a identidade real da marca.
  - Exportação CSV gera arquivos com slug da marca (`<marca>-pedidos-YYYY-MM-DD.csv`) e importação reconhece categorias dinâmicas.
  - Prompt de leitura de notas por IA ampliado para estabelecimentos gastronômicos em geral.
- **Correção de Bug em `inferProductType()` e Remoção de Fallbacks `'Fatia'` (`product.js`, `cardapio.js`, `storage.js`, `describe.js`, `dashboardService.js`):**
  - `inferProductType()` agora preserva categorias dinâmicas (`Burger`, `Combo`, `Bebida`, etc., inclusive com tamanho) sem convertê-las para `'Fatia'` ou `'Bolo Inteiro'`.
- **Cardápio Digital e Painel Higienizados (`menuService.js`, `cardapio.js`, `cardapio.html`, `dashboard.js`, `pricing.js`, `brandConfig.js`, `settingsView.js`, `helpGuide.js`, `orderForm.js`, `index.html`):**
  - Na hamburgueria, o Cardápio Digital usa **Retirar no Balcão** (botão e WhatsApp), omite a tag `[Pronta Entrega]` nos itens e adapta o tooltip de perfil.
  - Títulos do Dashboard adaptados por vertente (`Ranking de Produtos` / `Ranking por categoria` na hamburgueria), removidas as 4 colunas iniciais fixas de confeitaria do HTML e neutralizados placeholders de Produtos, Pedidos, Inventário, Bases, Precificação, Clientes, Configurações e Ajuda (`app.js?v=96`, `cardapio.js?v=34`).
  - Adicionados 3 testes de regressão White Label em `test/product.test.js`, `test/customer.test.js` e `test/menu.test.js` (**316/316** testes passando).

### 70. Padronização Global de Modais e Refino do Layout de Itens em Novo Pedido
- **Arquitetura Única de Modais sem Scroll Duplo (`css/styles.css`, `css/responsive.css`, `index.html`):**
  - Centralização das 22 modais no desktop (`> 768px`) mantendo o formato bottom-sheet no mobile (`<= 768px`).
  - `.modal-card` passou a `overflow: hidden` com `.modal-card > form` em flex (`min-height: 0`), mantendo cabeçalho e rodapé fixos e restringindo eventual rolagem vertical apenas ao `.modal-body` (`overflow-x: hidden`), eliminando barras duplas/triplas (ex.: `#fornadaModal`, `#compraModal`, `#modalCostSettings`) e movimento horizontal.
  - `.form-grid` (`repeat(2, minmax(0, 1fr))`), `.form-field` (`min-width: 0`) e controles (`width: 100%; max-width: 100%`) corrigem estouro horizontal em todas as modais de formulário (especialmente `#producaoModal`).
  - Todas as 22 modais padronizadas em 3 larguras consistentes via classes CSS (`.modal-card-sm`: `460px`, `.modal-card`: `680px`, `.modal-card-wide`: `860px`), removendo `style="max-width:..."` inline disperso.
- **Refino dos Itens de Pedido (`css/styles.css`, `css/responsive.css`):**
  - Linha superior do item em CSS Grid (`minmax(0, 1fr) auto`) com seletores de Tipo e Produto estilizados (`height: 38px`, bordas, fundo adaptado ao tema, `text-overflow: ellipsis`) sem deslocar estoque ou botão de remover.
  - Stepper de quantidade (`- | 1 | +`) com divisórias nítidas e bloco de preço/subtotal alinhado à direita junto à opção de Cortesia; CSS inline recompilado (`node tools/build-css.js`, **316/316** testes passando).

### 71. Correção de `migrateProduct()` para Categorias Dinâmicas e Limpeza Final White Label
- **Cache Local / Offline Seguro (`js/modules/storage.js`, `test/product.test.js`):**
  - Removida a lista estática `VALID_TYPES` em `migrateProduct()` que convertia produtos de marcas não-confeitaria (`Burger`, `Combo`, `Bebida`, etc.) para `'Fatia'` e apagava `tamanho` ao carregar do `LocalStorage`.
  - Fallbacks de `toProductRow()` e `fromProductRow()` passaram a usar a primeira categoria ativa da marca.
- **Ajustes Finais de Identidade e SSR (`lib/brandHtmlInjector.js`, `index.html`, `cardapio.html`, `js/modules/settingsView.js`, `test/brandHtmlInjector.test.js`):**
  - Títulos `Cartão Fidelidade Punk` / `Punk Fidelidade` unificados para **Cartão Fidelidade**, Histórico do Cliente neutralizado (*Item Mais Pedido*), e removido scroll interno redundante na modal Lista de Compras.
  - Botão `#btnOptRetirada` já adaptado no SSR para **Retirar no Balcão** fora de confeitaria (`app.js?v=97`, **317/317** testes passando).

### 72. Otimização de UX Mobile para Operação em Cozinha e White Label
- **Cabeçalho e Navegação Mobile (`css/responsive.css`, `index.html`):**
  - Corrigido o botão **Cardápio** no cabeçalho (`<= 768px`) para exibir texto compacto em vez de ícone vazio, com truncamento em 1 linha (`ellipsis`) no nome da marca, iniciais no avatar a partir de `<= 768px`, popover alinhado sem cortar na borda e ocultação do botão de tema em `<= 480px`.
  - `.nav-footer` (Manual/PDF e Novidades) mantido apenas no desktop, liberando 100% da barra horizontal para as 4 abas operacionais (`Dashboard`, `Pedidos`, `Produção` e `Produtos`) sem rolagem lateral.
- **Telas Operacionais, Modais e iOS (`css/responsive.css`):**
  - Ocultados botões de planilha (`Modelo CSV`, `Exportar CSV`, `Importar CSV`) em Pedidos e o alternador `Grade / Tabela` em Produtos no mobile (`<= 768px`).
  - Removido `max-height: 48vh` residual de `#fornadaModal`, corrigido o rodapé do lote em `<= 480px` para manter o resumo acima dos botões, aplicada fonte `16px` nos campos do painel (evitando zoom automático no iOS Safari) e alvos de toque de `36px` nos modificadores de item; CSS inline recompilado (**317/317** testes passando).

### 73. Reorganização do Cabeçalho em 2 Blocos (Pílula de Cardápio + Menu da Conta)
- **Pílula Unificada do Cardápio (`index.html`, `css/styles.css`, `css/responsive.css`, `js/app.js`):**
  - Agrupados `[● Aberto / Pausado]` e `[Cardápio]` em uma única pílula dupla (`.header-store-group`) com altura padronizada e contraste consistente em todas as paletas White Label (claro e escuro).
- **Menu da Conta Consolidado (`index.html`, `css/styles.css`, `js/utils/theme.js`, `js/app.js`):**
  - Os controles secundários (**Alternar Tema** com badge `Claro`/`Escuro` sem emojis, **Atualizar dados**, **Histórico de acessos** e **Sair do sistema**) foram consolidados dentro do popover do avatar do usuário (`#headerUserPopover`), reduzindo o cabeçalho de 6 botões soltos para apenas 2 blocos limpos no desktop e no mobile (`app.js?v=98`, CSS inline recompilado, **317/317** testes passando).

### 74. Consolidação da Versão `v3.0.0` (Badge e Modal de Novidades)
- **Badge e Histórico de Versões (`js/modules/systemInfo.js`, `index.html`):**
  - `CURRENT_VERSION` atualizada de `2.6.0` para `3.0.0`, reativando o indicador de novidades na sidebar até a leitura.
  - Adicionada aba `v3.0.0 (Atual)` no modal de Novidades com 4 cards neutros (White Label & Gestão, Backend & Segurança, Cardápio & Operação e Performance & UX), mantendo `v2.6.0`, `v2.5.0` e `v2.4.0` no histórico (`app.js?v=99`, **317/317** testes passando).

### 75. Botão "Duplicar" no Catálogo de Produtos
- **Duplicação Rápida de Variações (`js/modules/product.js`, `js/modules/productForm.js`, `js/modules/productList.js`, `js/app.js`, `index.html`, `test/product.test.js`):**
  - Adicionado botão **Duplicar** nos modos **Grade (Cards)** e **Tabela** da aba **Produtos**.
  - `buildDuplicatedProductDraft()` + `productForm.openDuplicate()` pré-preenchem Categoria, Tamanho, Detalhes e Foto com sufixo **`(Cópia)`** no título (sem duplicar o sufixo), limpam `id` e **Valor / Preço (R$)** e colocam foco automático no campo **Título** selecionado (`app.js?v=100`, **318/318** testes passando).

### 76. Produção de Base (PBA) e Baixa Automática de Estoque pela Ficha Técnica
- **Motor de Fluxo de Inventário (`js/modules/inventoryFlow.js`, `test/inventoryFlow.test.js`):**
  - Criado módulo dedicado para transformar insumos crus em saldo de Base proporcionalmente ao rendimento (ex.: `800g` Acém + `400g` Peito → `+10 un` Blend 120g) e calcular baixas/estornos automáticos a partir da Ficha Técnica.
  - Regra de limite segura: o saldo trava em `0` (nunca fica negativo) e exibe toast âmbar discreto indicando insumos zerados.
  - Bases referenciadas em Fichas Técnicas consomem primeiro do saldo pronto da Base e explodem apenas eventual saldo faltante nos insumos crus componentes.
- **Modal "Produzir" no Inventário e Chave por Brand (`js/modules/inventoryView.js`, `js/modules/brandConfig.js`, `js/modules/settingsView.js`, `css/styles.css`, `index.html`):**
  - Adicionada ação **Produzir** em cada linha de Base (`PBA`) com modal `#produceBaseModal`, validação obrigatória de múltiplo inteiro do rendimento (`isMultipleOfYield`), stepper `-`/`+`, atalhos dinâmicos com valores reais (`1x`, `2x`, `3x`, `5x`, `10x`) e tabela de consumo proporcional em tempo real.
  - Adicionada chave por marca `identidade.baixaAutomaticaEstoque` (padrão `false`) em **Configurações > Categorias & Operação**, preservando o comportamento atual até ser ativada por marca.
- **Integração em Produção e Pedidos (`js/modules/estoqueView.js`, `js/modules/orderForm.js`, `js/modules/orderList.js`, `js/app.js`, `js/modules/storage.js`, `backend/app.js`):**
  - Itens de Pronta Entrega abatem insumos ao registrar Produção (rápida `+1`/`+5`/`+10`, avulsa ou em lote) e estornam ao excluir o registro; corrigido parâmetro `produtoId` em `quickProduce`.
  - Itens Feito na Hora / Sob Encomenda abatem insumos ao Concluir o pedido (com toast de confirmação `"Inventário atualizado pela Ficha Técnica."`) e estornam ao reabrir, cancelar ou excluir pedido concluído, invalidando automaticamente a aba **Inventário**.
  - Persistência de `estoqueAtual`, `estoqueMinimo` e `codigo` dos Insumos (`PIN`) no JSONB `compras` via `_meta`, carga imediata de `insumos` e `precificacoes` no Estágio 1 quando a baixa automática está ativa, e `Cache-Control: no-cache` + `ETag` para módulos `.js` sem `?v=` em `backend/app.js` (`app.js?v=103`, **325/325** testes passando).

### 77. Equivalência Unidade <-> Peso/Volume em Insumos, Bases e Ficha Técnica
- **Conversão Centralizada (`js/modules/inventory.js`, `js/modules/base.js`, `js/modules/pricing.js`, `js/modules/inventoryFlow.js`):**
  - Adicionado campo opcional `pesoPorUnidade` em **Insumos (`PIN`)** e **Bases (`PBA`)** (persistido em JSONB sem migração SQL via `js/modules/storage.js` e `backend/modules/bases.js`), permitindo relacionar unidades/discos/fatias ao peso ou volume real (ex.: `1 un = 180 g`).
  - Funções `toNativeQuantity` / `toNativeBaseQuantity` convertem automaticamente `un <-> g/ml` tanto no cálculo de **CMV / Precificação** quanto na **Baixa Automática e Estorno** do Inventário.
- **Exibição Dupla no Inventário e Seletor na Precificação (`js/modules/inventoryView.js`, `js/modules/pricingView.js`, `css/styles.css`, `index.html`, `test/inventoryFlow.test.js`):**
  - Tabela de **Inventário** mostra a equivalência abaixo do saldo (ex.: `2520 g` e `14 un (180 g/un)`).
  - Na **Ficha Técnica**, itens com `pesoPorUnidade` exibem seletor compacto `[ g | un ]` / `[ ml | un ]` com conversão ao vivo (`= 360 g`) e salvam `unidadeUso` na receita (`app.js?v=104`, CSS inline recompilado, **326/326** testes passando).

---

> **Nota:** o histórico antigo destes documentos fica preservado no git (versões anteriores da branch `main`).