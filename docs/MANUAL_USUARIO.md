# Manual do Usuário — Guia Operacional do Sistema

Este documento apresenta o funcionamento padronizado de todos os menus do sistema de gestão e vendas, servindo como referência única tanto para treinamento da equipe quanto para consulta operacional de qualquer marca configurada na plataforma (White Label).

> **Versão interativa e PDF personalizado:** dentro do sistema, clique no botão **Ajuda / Manual** no rodapé do menu lateral para abrir a Central de Ajuda interativa com busca instantânea, abrir diretamente no menu em que você está trabalhando e clicar em **Salvar PDF / Imprimir** para gerar uma apostila personalizada com o nome, a logo, as cores, os serviços ativos e as permissões do seu perfil.

---

## Sumário

1. [Primeiros Passos & Visão Geral](#1-primeiros-passos--visão-geral)
2. [Dashboard](#2-dashboard)
3. [Pedidos & Esteira da Cozinha](#3-pedidos--esteira-da-cozinha)
4. [Produção & Controle de Estoque](#4-produção--controle-de-estoque)
5. [CRM de Clientes & Fidelidade](#5-crm-de-clientes--fidelidade)
6. [Catálogo de Produtos](#6-catálogo-de-produtos)
7. [Gestão de Compras & Leitor de Notas](#7-gestão-de-compras--leitor-de-notas)
8. [Inventário (Insumos & Bases)](#8-inventário-insumos--bases)
9. [Precificação & Fichas Técnicas](#9-precificação--fichas-técnicas)
10. [Financeiro, Metas & DRE](#10-financeiro-metas--dre)
11. [Configurações Gerais (White Label & Permissões)](#11-configurações-gerais-white-label--permissões)
12. [Cardápio Digital Público](#12-cardápio-digital-público)
13. [Matriz de Perfis de Acesso (RBAC)](#13-matriz-de-perfis-de-acesso-rbac)

---

## 1. Primeiros Passos & Visão Geral

**Categoria:** Guia Geral

**Para que serve:** Entenda a lógica integrada do sistema e a ordem recomendada para configurar e operar sua marca no dia a dia.

### Passo a passo
1. Configure a identidade da marca, tema visual, categorias e equipe na aba **Configurações**.
2. Cadastre os insumos (matérias-primas) e bases (sub-receitas) no **Inventário**.
3. Cadastre os itens vendidos em **Produtos** e monte a ficha técnica de custo em **Precificação**.
4. Registre sua produção diária em **Produção** (para itens com controle de estoque) e acompanhe os pedidos em **Pedidos**.
5. Acompanhe faturamento, metas e ponto de equilíbrio no **Dashboard** e no **Financeiro**.

### Atalhos e boas práticas
- Use o botão **Atualizar** no cabeçalho caso queira forçar uma sincronização imediata com a nuvem.
- Alterne entre modo **Claro** e **Escuro** no topo direito conforme a iluminação da sua cozinha ou balcão.
- No celular, as telas operacionais essenciais (Dashboard, Pedidos, Produção e Produtos) ficam priorizadas para uso ágil.

### Regras automáticas
- Todos os dados ficam sincronizados na nuvem (Supabase) e mantêm backup local no navegador.
- Os menus exibidos variam conforme o seu perfil de acesso (Super Admin, Admin da Brand ou Operador) e os serviços liberados para a marca.

**Conexão com o sistema:** Configurações -> Inventário & Compras -> Produtos & Precificação -> Produção -> Pedidos & Cardápio -> Dashboard & Financeiro.

---

## 2. Dashboard

**Categoria:** Gestão

**Para que serve:** Painel analítico com resumo de faturamento, pedidos, ticket médio, visão operacional do dia e rankings por categoria.

### Passo a passo
1. Selecione o período desejado na barra superior (Hoje, Ontem, 7 dias, 30 dias, Este mês, Personalizado ou Todos).
2. Use as abas de categoria no topo para filtrar os indicadores por tipo de produto ou ver o resultado **Geral**.
3. Consulte a **Visão do Dia** no topo para acompanhar pendências da cozinha e disponibilidade de pronta entrega.
4. Analise os gráficos de faturamento diário, formas de pagamento, canais de entrega e os rankings de itens mais vendidos.

### Atalhos e boas práticas
- Clique nos cards da **Visão do Dia** para saltar direto para a aba **Pedidos** ou **Produção**.
- O lucro bruto do painel utiliza o CMV real cadastrado nas fichas técnicas de **Precificação**.

### Regras automáticas
- Pedidos com status **Cancelado** não entram na receita, quantidade vendida nem ticket médio.
- Pedidos marcados como **Cortesia** zeram o valor financeiro, preservando a contagem operacional.

**Conexão com o sistema:** Consolida automaticamente dados de Pedidos, Produtos, Produção e Precificação.

---

## 3. Pedidos & Esteira da Cozinha

**Categoria:** Operação

**Para que serve:** Central de registro, acompanhamento, impressão e conclusão de pedidos do balcão, encomendas e cardápio digital.

### Passo a passo
1. Clique no botão flutuante **+** para abrir **Novo Pedido**; informe cliente, contato, data, itens, forma de pagamento e entrega.
2. Se precisar conceder abatimento, informe o valor em reais no campo **Desconto (R$)** — o total líquido recalcula na hora.
3. Acompanhe o andamento clicando nas pílulas de status (**Pendente**, **Em Produção**, **Embalado**, **Concluído**, **Cancelado**).
4. Use as ações do card para **Editar**, **Duplicar**, **Imprimir Comanda**, enviar resumo pelo **WhatsApp** ou **Concluir**.

### Atalhos e boas práticas
- Use o botão **Venda Rápida Balcão** dentro do modal de Novo Pedido para preencher Cliente Balcão, Retirada e Concluído em 1 clique.
- Ative o **Modo Cozinha** para focar apenas nos pedidos ativos em fila e use o botão de **Som** para receber alerta sonoro de novos pedidos em tempo real.
- Você pode alternar entre visualização em **Grade** ou **Lista** e importar/exportar planilhas CSV.

### Regras automáticas
- O desconto nunca gera valor total negativo (o mínimo é R$ 0,00) e pedidos de **Cortesia** ficam sempre em R$ 0,00.
- Itens de pronta entrega exigem saldo disponível em **Produção**; ao concluir o pedido, a reserva vira venda definitivamente.

**Conexão com o sistema:** Recebe pedidos do Cardápio Digital e balcão -> movimenta estoque em Produção -> alimenta Dashboard e histórico em Clientes.

---

## 4. Produção & Controle de Estoque

**Categoria:** Operação

**Para que serve:** Apontamento de lotes produzidos e acompanhamento em tempo real do saldo derivado (Produzido, Reservado, Vendido e Disponível).

### Passo a passo
1. Para apontar vários itens de uma vez, clique em **Registrar Fornada (Lote)**, filtre por categoria ou busca, ajuste as quantidades (+5, +10, +12) e salve.
2. Para reposições rápidas na tabela, clique direto nos atalhos **+1**, **+5** ou **+10** na linha do produto.
3. Filtre o saldo pelas pílulas de categoria ou pela barra de busca para conferir rapidamente o que está zerado ou baixo.
4. Consulte o **Histórico de Produções** na parte inferior caso precise revisar ou excluir um apontamento incorreto.

### Atalhos e boas práticas
- Use o modo **Lote** no início do turno para lançar toda a produção do dia em poucos segundos.
- Categorias configuradas como **Sob Encomenda / Feito na Hora** não travam vendas por falta de saldo prévio.

### Regras automáticas
- O estoque é 100% derivado: `Disponível = Produzido - Reservado (pedidos em aberto) - Vendido (pedidos concluídos)`.
- Cancelar um pedido em aberto libera imediatamente as unidades reservadas de volta para o saldo disponível.

**Conexão com o sistema:** Alimenta o saldo disponível em Produtos, libera pronta entrega no Cardápio Digital e valida vendas em Pedidos.

---

## 5. CRM de Clientes & Fidelidade

**Categoria:** Relacionamento

**Para que serve:** Base completa de clientes com histórico de compras, LTV, classificação VIP, aniversariantes, inativos e programa de fidelidade.

### Passo a passo
1. Clique em **Novo Cliente** para cadastrar nome, WhatsApp, data de nascimento, endereço (com busca automática por CEP) e preferências.
2. Use os filtros rápidos (**Todos**, **VIP**, **Recorrentes**, **Inativos**, **Aniversariantes**) para campanhas de relacionamento.
3. Abra os detalhes do cliente para ver todos os pedidos anteriores, total gasto (LTV), ticket médio e selos de fidelidade.
4. Clique nos atalhos de **WhatsApp** para enviar mensagens prontas de aniversário ou resgate de clientes inativos.

### Atalhos e boas práticas
- Clientes criados em novos pedidos ou pelo Cardápio Digital são sincronizados automaticamente com o CRM.
- Anote restrições ou preferências em **Observações**: o sistema inclui esses detalhes automaticamente na sugestão de mensagem.

### Regras automáticas
- Clientes **VIP** são identificados automaticamente por valor acumulado ou recorrência de pedidos.
- O cartão fidelidade acumula selos a cada pedido concluído (10 selos liberam 1 recompensa).

**Conexão com o sistema:** Sincroniza automaticamente com Pedidos e Cardápio Digital, fornecendo sugestões de clientes no cadastro de vendas.

---

## 6. Catálogo de Produtos

**Categoria:** Catálogo

**Para que serve:** Cadastro central dos itens vendidos pela marca, com preços de venda, estoque atual, custo unitário e margem real.

### Passo a passo
1. Clique em **+ Novo Produto**, informe o título, selecione a categoria configurada para a marca, o preço de venda e a descrição.
2. Se a categoria usar tamanhos ou variações, selecione o tamanho correspondente.
3. Alterne entre **Grade** e **Tabela** conforme preferir visualizar os micro-KPIs e a faixa financeira (Venda, Custo e Margem).
4. Use o botão **Precificar** em qualquer produto para ir direto à montagem da sua ficha técnica.

### Atalhos e boas práticas
- Acompanhe os indicadores no topo para identificar rapidamente produtos sem ficha técnica ou sem estoque.
- Você pode cadastrar um produto novo sem perder o pedido em andamento usando o atalho dentro do modal de **Novo Pedido**.

### Regras automáticas
- O sistema bloqueia produtos duplicados com o mesmo tipo, título e tamanho.
- A margem exibida nos cards é calculada em tempo real cruzando o preço de venda com a ficha técnica de **Precificação**.

**Conexão com o sistema:** Abastece seletores em Pedidos, tabela de Produção, fichas em Precificação e vitrine no Cardápio Digital.

---

## 7. Gestão de Compras & Leitor de Notas

**Categoria:** Suprimentos

**Para que serve:** Registro de compras de insumos em lote com reabastecimento automático do inventário e leitura inteligente de cupons/XML.

### Passo a passo
1. Clique em **Nova Compra**, informe data, fornecedor, forma de pagamento e adicione os insumos comprados com quantidade e valor pago.
2. Para agilizar, clique em **Ler Nota com IA** e envie a foto do cupom fiscal (Gemini Vision) ou importe o arquivo `.XML` da NF-e.
3. Revise os itens identificados automaticamente na pré-visualização, ajuste se necessário e salve a compra.
4. Use os filtros por texto, fornecedor ou pagamento e clique em **Ver Detalhes** para consultar o espelho de qualquer nota.

### Atalhos e boas práticas
- Para usar a leitura por foto com IA, configure sua chave gratuita do Google AI Studio dentro do próprio modal de leitura.
- Ao importar XML de NF-e, o parser local lê os itens instantaneamente sem depender de chave de IA.

### Regras automáticas
- Salvar uma compra incrementa automaticamente o estoque físico e atualiza o custo de referência dos insumos no **Inventário**.
- Excluir uma compra estorna automaticamente o estoque adicionado e remove o lançamento do histórico do insumo.

**Conexão com o sistema:** Compras -> atualiza estoque e custos no Inventário -> recalcula automaticamente Bases e Precificação.

---

## 8. Inventário (Insumos & Bases)

**Categoria:** Suprimentos

**Para que serve:** Controle de matérias-primas (`PIN`) e sub-receitas reutilizáveis (`PBA`), com estoque mínimo, alertas de reposição e lista de compras.

### Passo a passo
1. Cadastre cada matéria-prima em **Insumos** definindo nome, unidade (`g`, `ml` ou `unidade`), estoque atual e estoque mínimo de alerta.
2. Em **Bases**, monte sub-receitas reutilizáveis (ex.: molho da casa, massa padrão, blend de carne) combinando insumos com rendimento.
3. Acompanhe o status visual (**Normal**, **Baixo** ou **Zerado**) para saber o que precisa ser reposto.
4. Clique em **Lista de Compras Automática** para gerar o checklist de reposição dos itens abaixo do mínimo.

### Atalhos e boas práticas
- Use **Bases** sempre que vários produtos compartilhem o mesmo preparo: ao mudar o preço de 1 insumo, todas as fichas técnicas atualizam sozinhas.
- Use o atalho **Registrar Compras** para lançar a reposição direto na tela de **Compras**.

### Regras automáticas
- Cada insumo recebe um código sequencial único (`PIN0001+`) e cada base recebe um código (`PBA0001+`).
- Bases entram nas fichas técnicas a custo puro (0% de margem interna) para evitar distorção no cálculo final.

**Conexão com o sistema:** Alimentado por Compras -> usado na composição de receitas em Precificação.

---

## 9. Precificação & Fichas Técnicas

**Categoria:** Financeiro

**Para que serve:** Formação profissional de preços (metodologia SENAC / Sebrae) com CMV exato, mão de obra, custos fixos e Markup Divisor.

### Passo a passo
1. Selecione o produto desejado no topo da tela e adicione suas **Bases** (sub-receitas) e **Ingredientes diretos** com as quantidades usadas.
2. Preencha rendimento da receita, tempo de preparo (em minutos), custo de embalagem e eventuais custos adicionais.
3. Escolha a categoria de margem ou informe o lucro líquido desejado (ou um **Preço Alvo** para simular a margem real).
4. Revise o **DRE unitário** ao vivo e clique em **Salvar Ficha Técnica** ou **Aplicar Preço Sugerido ao Catálogo**.

### Atalhos e boas práticas
- Use o botão **Custos no Financeiro** para ajustar despesas fixas, pró-labore e taxas que entram no rateio do minuto trabalhado.
- Use o **Importador / Colar do Excel** para migrar receitas prontas de planilhas em segundos.
- Consulte a **Matriz Geral de Rentabilidade** para comparar margens de todo o catálogo de uma só vez.

### Regras automáticas
- O preço sugerido considera ingredientes (com quebra técnica), embalagem, mão de obra proporcional ao tempo, custos fixos e deduções de venda.
- Qualquer alteração de custo em Compras, Inventário ou Financeiro reflete automaticamente nas fichas técnicas.

**Conexão com o sistema:** Usa insumos/bases do Inventário e taxas do Financeiro -> atualiza preço e margem exibidos em Produtos e Dashboard.

---

## 10. Financeiro, Metas & DRE

**Categoria:** Financeiro

**Para que serve:** Fonte única dos custos fixos, mão de obra, taxas de venda, margem padrão, metas de faturamento, ponto de equilíbrio e DRE.

### Passo a passo
1. Clique em **Editar Custos** no topo para liberar os campos (a tela abre protegida em modo leitura para evitar edições acidentais).
2. Preencha **Mão de Obra & Equipe** (pró-labore, ajudantes, regime CLT/fixo, dias e horas) e **Custos Fixos Operacionais** (aluguel, energia, gás, etc.).
3. Informe **Deduções sobre a Venda** (imposto, maquininha, comissões, quebra técnica) e a **Margem Líquida Padrão** da precificação.
4. Defina seu **Faturamento Alvo Mensal** e clique em **Salvar Parâmetros** para gravar e recalcular metas, Break-Even e DRE.

### Atalhos e boas práticas
- Acompanhe o termômetro de **Ponto de Equilíbrio Operacional** para saber exatamente quanto já foi coberto no mês atual.
- O painel de saúde financeira avisa imediatamente se a meta definida gera lucro líquido ou déficit projetado.

### Regras automáticas
- Enquanto não clicar em **Salvar**, você pode clicar em **Cancelar** para restaurar os valores anteriores sem perder nada.
- Salvar os parâmetros financeiros sincroniza e recalcula automaticamente todas as fichas da tela de **Precificação**.

**Conexão com o sistema:** Fornece taxas de hora/minuto, custos fixos e deduções para Precificação e cruza vendas reais de Pedidos no Break-Even.

---

## 11. Configurações Gerais (White Label & Permissões)

**Categoria:** Administração

**Para que serve:** Personalização completa da marca, presets de design, categorias dinâmicas, permissões de serviços e perfis de usuários.

### Passo a passo
1. **Marca & Identidade:** defina nome da loja, slogan, logo (envio de imagem ou URL), WhatsApp, Instagram, endereço e rodapé da comanda.
2. **Aparência & Design:** escolha um preset visual pronto (*Moderno Pop*, *Minimalista Clean*, *Gourmet Editorial*, *Clássico Artesanal* ou *Braseiro Artesanal*) e faça ajustes finos de cor, fonte e bordas com preview ao vivo.
3. **Categorias & Operação:** crie, edite, reordene e configure se cada categoria controla estoque, é feita na hora/sob encomenda ou usa tamanhos.
4. **Serviços & Permissões (somente Super Admin):** ative ou desative módulos e add-ons da brand individualmente ou via presets de plano.
5. **Usuários & Acessos:** vincule usuários já criados no Supabase Auth pelo e-mail nos perfis **Super Admin**, **Admin da Brand** ou **Operador**.

### Atalhos e boas práticas
- Ao testar presets de design, use **Descartar Preview** se quiser voltar instantaneamente ao visual salvo anteriormente.
- Perfis e serviços são protegidos diretamente no banco de dados (PostgreSQL RLS + trigger).

### Regras automáticas
- Apenas **Super Admin** pode alterar a aba **Serviços & Permissões** ou gerenciar outros administradores.
- **Admin da Brand** pode personalizar Marca, Design, Categorias e gerenciar Operadores, sem conseguir auto-liberar serviços bloqueados.
- O sistema protege contra exclusão/rebaixamento do último Super Admin ativo e desconecta automaticamente usuários marcados como **Inativos**.

**Conexão com o sistema:** Controla visual, identidade, categorias e módulos visíveis em todo o Painel Admin, Login e Cardápio Digital.

---

## 12. Cardápio Digital Público

**Categoria:** Vendas Online

**Para que serve:** Vitrine online independente para seus clientes navegarem pelos produtos, montarem a sacola e enviarem o pedido pelo WhatsApp.

### Passo a passo
1. Compartilhe o link do botão **Cardápio** (no topo direito do painel) na bio do Instagram e no WhatsApp da marca.
2. O cliente filtra por categoria ou busca, adiciona itens na sacola e escolhe **Retirada** ou **Entrega** com endereço estruturado.
3. Na área do cliente, ele pode entrar apenas com o WhatsApp para acompanhar pedidos anteriores, repetir compras e ver selos de fidelidade.
4. Ao finalizar, o pedido entra automaticamente na aba **Pedidos** como **Pendente** (com alerta em tempo real) e abre o WhatsApp com o resumo pronto.

### Atalhos e boas práticas
- Mantenha descrições atraentes e preços revisados na aba **Produtos** — o cardápio reflete tudo em tempo real.
- O telefone de recebimento e o texto de boas-vindas são configurados em **Configurações -> Marca & Identidade**.

### Regras automáticas
- Itens de pronta entrega respeitam o saldo disponível de **Produção**; categorias marcadas como **Feito na Hora** ficam sempre disponíveis.
- Se o serviço **Cardápio Digital** for desativado pelo Super Admin, o link some do painel e a página exibe aviso de indisponibilidade.

**Conexão com o sistema:** Lê catálogo de Produtos, saldo de Produção e visual de Configurações -> envia novos pedidos direto para Pedidos e Clientes.

---

## 13. Matriz de Perfis de Acesso (RBAC)

| Perfil | Menus e recursos permitidos | Restrições de segurança |
| :--- | :--- | :--- |
| **Super Admin** | Acesso total a todos os módulos habilitados, gestão de Serviços & Permissões da brand e gestão de todos os usuários. | O último Super Admin ativo não pode ser removido ou rebaixado. |
| **Admin da Brand** | Acesso a todos os módulos habilitados para a marca, personalização de Marca, Design, Categorias e gestão de Operadores. | Não pode alterar Serviços & Permissões nem gerenciar Super Admins ou outros Admins da Brand. |
| **Operador** | Acesso operacional a **Pedidos**, **Produção** e **Produtos** (conforme habilitados para a marca). | Não visualiza Dashboard, CRM, Compras, Inventário, Precificação, Financeiro ou Configurações. |
| **Inativo** | Nenhum acesso ao painel administrativo. | Sessão bloqueada automaticamente no login e no banco de dados (RLS). |
