/* ============================================================
   HELPGUIDE.JS — Conteúdo estruturado e regras da Central de Ajuda
   ------------------------------------------------------------
   Módulo puro (sem DOM): define o manual padronizado de cada
   menu do sistema, filtra tópicos conforme os serviços ativos
   da brand e o perfil RBAC do usuário, realiza busca textual e
   gera HTML paginado pronto para exportação em PDF.
   ============================================================ */

import * as brandConfig from './brandConfig.js';

/** Normaliza texto removendo acentos e caixa para busca. */
function normText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Escapa HTML seguro para geração do documento de impressão/PDF. */
function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Seções oficiais do Guia do Sistema (padrão editorial único):
 * - summary: para que serve (1 frase direta)
 * - steps: passo a passo das principais ações
 * - tips: atalhos e boas práticas
 * - rules: regras automáticas e proteções do sistema
 * - flow: conexão com os outros menus
 */
export const GUIDE_SECTIONS = [
  {
    id: 'inicio',
    title: 'Primeiros Passos & Visão Geral',
    badge: 'Guia Geral',
    viewKey: null,
    serviceKey: null,
    summary: 'Entenda a lógica integrada do sistema e a ordem recomendada para configurar e operar sua marca no dia a dia.',
    steps: [
      'Configure a identidade da marca, tema visual, categorias e equipe na aba Configurações.',
      'Cadastre os insumos (matérias-primas) e bases (sub-receitas) no Inventário.',
      'Cadastre os itens vendidos em Produtos e monte a ficha técnica de custo em Precificação.',
      'Registre sua produção diária em Produção (para itens com controle de estoque) e acompanhe os pedidos em Pedidos.',
      'Acompanhe faturamento, metas e ponto de equilíbrio no Dashboard e no Financeiro.',
    ],
    tips: [
      'Use o botão Atualizar no cabeçalho caso queira forçar uma sincronização imediata com a nuvem.',
      'Alterne entre modo Claro e Escuro no topo direito conforme a iluminação da sua cozinha ou balcão.',
      'No celular, as telas operacionais essenciais (Dashboard, Pedidos, Produção e Produtos) ficam priorizadas para uso ágil.',
    ],
    rules: [
      'Todos os dados ficam sincronizados na nuvem (Supabase) e mantêm backup local no navegador.',
      'Os menus exibidos variam conforme o seu perfil de acesso (Super Admin, Admin da Brand ou Operador) e os serviços liberados para a marca.',
    ],
    flow: 'Configurações → Inventário & Compras → Produtos & Precificação → Produção → Pedidos & Cardápio → Dashboard & Financeiro',
    keywords: ['inicio', 'comecar', 'onboarding', 'fluxo', 'visao geral', 'ajuda', 'manual'],
  },
  {
    id: 'dashboard',
    title: 'Dashboard',
    badge: 'Gestão',
    viewKey: 'dashboard',
    serviceKey: 'dashboard',
    summary: 'Painel analítico com resumo de faturamento, pedidos, ticket médio, visão operacional do dia e rankings por categoria.',
    steps: [
      'Selecione o período desejado na barra superior (Hoje, Ontem, 7 dias, 30 dias, Este mês, Personalizado ou Todos).',
      'Use as abas de categoria no topo para filtrar os indicadores por tipo de produto ou ver o resultado Geral.',
      'Consulte a Visão do Dia no topo para acompanhar pendências da cozinha e disponibilidade de pronta entrega.',
      'Analise os gráficos de faturamento diário, formas de pagamento, canais de entrega e os rankings de itens mais vendidos.',
    ],
    tips: [
      'Clique nos cards da Visão do Dia para saltar direto para a aba Pedidos ou Produção.',
      'O lucro bruto do painel utiliza o CMV real cadastrado nas fichas técnicas de Precificação.',
    ],
    rules: [
      'Pedidos com status Cancelado não entram na receita, quantidade vendida nem ticket médio.',
      'Pedidos marcados como Cortesia zeram o valor financeiro, preservando a contagem operacional.',
    ],
    flow: 'Consolida automaticamente dados de Pedidos, Produtos, Produção e Precificação.',
    keywords: ['dashboard', 'vendas', 'receita', 'ticket medio', 'ranking', 'graficos', 'lucro', 'resumo'],
  },
  {
    id: 'orders',
    title: 'Pedidos & Esteira da Cozinha',
    badge: 'Operação',
    viewKey: 'orders',
    serviceKey: 'orders',
    summary: 'Central de registro, acompanhamento, impressão e conclusão de pedidos do balcão, encomendas e cardápio digital.',
    steps: [
      'Clique no botão flutuante "+" para abrir Novo Pedido; informe cliente, contato, data, itens, forma de pagamento e entrega.',
      'Se precisar conceder abatimento, informe o valor em reais no campo Desconto (R$) — o total líquido recalcula na hora.',
      'Acompanhe o andamento clicando nas pílulas de status (Pendente, Em Produção, Embalado, Concluído, Cancelado).',
      'Use as ações do card para Editar, Duplicar, Imprimir Comanda, enviar resumo pelo WhatsApp ou Concluir.',
    ],
    tips: [
      'Use o botão "Venda Rápida Balcão" dentro do modal de Novo Pedido para preencher Cliente Balcão, Retirada e Concluído em 1 clique.',
      'Ative o Modo Cozinha para focar apenas nos pedidos ativos em fila e use o botão de Som para receber alerta sonoro de novos pedidos em tempo real.',
      'Você pode alternar entre visualização em Grade ou Lista e importar/exportar planilhas CSV.',
    ],
    rules: [
      'O desconto nunca gera valor total negativo (o mínimo é R$ 0,00) e pedidos de Cortesia ficam sempre em R$ 0,00.',
      'Itens de pronta entrega exigem saldo disponível em Produção; ao concluir o pedido, a reserva vira venda definitivamente.',
    ],
    flow: 'Recebe pedidos do Cardápio Digital e balcão → movimenta estoque em Produção → alimenta Dashboard e histórico em Clientes.',
    keywords: ['pedidos', 'venda', 'desconto', 'cozinha', 'comanda', 'imprimir', 'whatsapp', 'balcao', 'csv', 'realtime'],
  },
  {
    id: 'estoque',
    title: 'Produção & Controle de Estoque',
    badge: 'Operação',
    viewKey: 'estoque',
    serviceKey: 'estoque',
    summary: 'Apontamento de lotes produzidos e acompanhamento em tempo real do saldo derivado (Produzido, Reservado, Vendido e Disponível).',
    steps: [
      'Para apontar vários itens de uma vez, clique no botão de Lote ("Registrar Fornada (Lote)" na confeitaria ou "Reposição em Lote" na hamburgueria), filtre por categoria ou busca, ajuste as quantidades (+5, +10, +12) e salve.',
      'Para reposições rápidas na tabela, clique direto nos atalhos "+1", "+5" ou "+10" na linha do produto.',
      'Filtre o saldo pelas pílulas de categoria ou pela barra de busca para conferir rapidamente o que está zerado ou baixo.',
      'Consulte o Histórico de Produções na parte inferior caso precise revisar ou excluir um apontamento incorreto.',
    ],
    tips: [
      'Use o modo Lote no início do turno para lançar toda a produção do dia em poucos segundos.',
      'Categorias configuradas como Sob Encomenda / Feito na Hora não travam vendas por falta de saldo prévio.',
    ],
    rules: [
      'O estoque é 100% derivado: Disponível = Produzido - Reservado (pedidos em aberto) - Vendido (pedidos concluídos).',
      'Cancelar um pedido em aberto libera imediatamente as unidades reservadas de volta para o saldo disponível.',
    ],
    flow: 'Alimenta o saldo disponível em Produtos, libera pronta entrega no Cardápio Digital e valida vendas em Pedidos.',
    keywords: ['producao', 'estoque', 'fornada', 'lote', 'disponivel', 'reservado', 'saldo', 'zerado'],
  },
  {
    id: 'clientes',
    title: 'CRM de Clientes & Fidelidade',
    badge: 'Relacionamento',
    viewKey: 'clientes',
    serviceKey: 'clientes',
    summary: 'Base completa de clientes com histórico de compras, LTV, classificação VIP, aniversariantes, inativos e programa de fidelidade.',
    steps: [
      'Clique em Novo Cliente para cadastrar nome, WhatsApp, data de nascimento, endereço (com busca automática por CEP) e preferências.',
      'Use os filtros rápidos (Todos, VIP, Recorrentes, Inativos, Aniversariantes) para campanhas de relacionamento.',
      'Abra os detalhes do cliente para ver todos os pedidos anteriores, total gasto (LTV), ticket médio e selos de fidelidade.',
      'Clique nos atalhos de WhatsApp para enviar mensagens prontas de aniversário ou resgate de clientes inativos.',
    ],
    tips: [
      'Clientes criados em novos pedidos ou pelo Cardápio Digital são sincronizados automaticamente com o CRM.',
      'Anote restrições ou preferências em Observações: o sistema inclui esses detalhes automaticamente na sugestão de mensagem.',
    ],
    rules: [
      'Clientes VIP são identificados automaticamente por valor acumulado ou recorrência de pedidos.',
      'O cartão fidelidade acumula selos a cada pedido concluído (10 selos liberam 1 recompensa).',
    ],
    flow: 'Sincroniza automaticamente com Pedidos e Cardápio Digital, fornecendo sugestões de clientes no cadastro de vendas.',
    keywords: ['clientes', 'crm', 'fidelidade', 'vip', 'aniversario', 'inativos', 'whatsapp', 'cep', 'ltv'],
  },
  {
    id: 'produtos',
    title: 'Catálogo de Produtos',
    badge: 'Catálogo',
    viewKey: 'produtos',
    serviceKey: 'produtos',
    summary: 'Cadastro central dos itens vendidos pela marca, com preços de venda, estoque atual, custo unitário e margem real.',
    steps: [
      'Clique em "+ Novo Produto", informe o título, selecione a categoria configurada para a marca, o preço de venda e a descrição.',
      'Se a categoria usar tamanhos ou variações, selecione o tamanho correspondente.',
      'Alterne entre Grade e Tabela conforme preferir visualizar os micro-KPIs e a faixa financeira (Venda, Custo e Margem).',
      'Use o botão "Precificar" em qualquer produto para ir direto à montagem da sua ficha técnica.',
    ],
    tips: [
      'Acompanhe os indicadores no topo para identificar rapidamente produtos sem ficha técnica ou sem estoque.',
      'Você pode cadastrar um produto novo sem perder o pedido em andamento usando o atalho dentro do modal de Novo Pedido.',
    ],
    rules: [
      'O sistema bloqueia produtos duplicados com o mesmo tipo, título e tamanho.',
      'A margem exibida nos cards é calculada em tempo real cruzando o preço de venda com a ficha técnica de Precificação.',
    ],
    flow: 'Abastece seletores em Pedidos, tabela de Produção, fichas em Precificação e vitrine no Cardápio Digital.',
    keywords: ['produtos', 'catalogo', 'preco', 'margem', 'categoria', 'cardapio', 'tamanho'],
  },
  {
    id: 'compras',
    title: 'Gestão de Compras & Leitor de Notas',
    badge: 'Suprimentos',
    viewKey: 'compras',
    serviceKey: 'compras',
    summary: 'Registro de compras de insumos em lote com reabastecimento automático do inventário e leitura inteligente de cupons/XML.',
    steps: [
      'Clique em Nova Compra, informe data, fornecedor, forma de pagamento e adicione os insumos comprados com quantidade e valor pago.',
      'Para agilizar, clique em "Ler Nota com IA" e envie a foto do cupom fiscal (Gemini Vision) ou importe o arquivo .XML da NF-e.',
      'Revise os itens identificados automaticamente na pré-visualização, ajuste se necessário e salve a compra.',
      'Use os filtros por texto, fornecedor ou pagamento e clique em Ver Detalhes para consultar o espelho de qualquer nota.',
    ],
    tips: [
      'Para usar a leitura por foto com IA, configure sua chave gratuita do Google AI Studio dentro do próprio modal de leitura.',
      'Ao importar XML de NF-e, o parser local lê os itens instantaneamente sem depender de chave de IA.',
    ],
    rules: [
      'Salvar uma compra incrementa automaticamente o estoque físico e atualiza o custo de referência dos insumos no Inventário.',
      'Excluir uma compra estorna automaticamente o estoque adicionado e remove o lançamento do histórico do insumo.',
    ],
    flow: 'Compras → atualiza estoque e custos no Inventário → recalcula automaticamente Bases e Precificação.',
    keywords: ['compras', 'nota fiscal', 'xml', 'gemini', 'ia', 'fornecedor', 'cupom', 'reabastecimento'],
  },
  {
    id: 'inventario',
    title: 'Inventário (Insumos & Bases)',
    badge: 'Suprimentos',
    viewKey: 'inventario',
    serviceKey: 'inventario',
    summary: 'Controle de matérias-primas (PIN) e sub-receitas reutilizáveis (PBA), com estoque mínimo, alertas de reposição e lista de compras.',
    steps: [
      'Cadastre cada matéria-prima em Insumos definindo nome, unidade (g, ml ou unidade), estoque atual e estoque mínimo de alerta.',
      'Em Bases, monte sub-receitas reutilizáveis (ex.: molho da casa, massa padrão, blend de carne) combinando insumos com rendimento.',
      'Acompanhe o status visual (Normal, Baixo ou Zerado) para saber o que precisa ser reposto.',
      'Clique em Lista de Compras Automática para gerar o checklist de reposição dos itens abaixo do mínimo.',
    ],
    tips: [
      'Use Bases sempre que vários produtos compartilhem o mesmo preparo: ao mudar o preço de 1 insumo, todas as fichas técnicas atualizam sozinhas.',
      'Use o atalho "Registrar Compras" para lançar a reposição direto na tela de Compras.',
    ],
    rules: [
      'Cada insumo recebe um código sequencial único (PIN0001+) e cada base recebe um código (PBA0001+).',
      'Bases entram nas fichas técnicas a custo puro (0% de margem interna) para evitar distorção no cálculo final.',
    ],
    flow: 'Alimentado por Compras → usado na composição de receitas em Precificação.',
    keywords: ['inventario', 'insumos', 'bases', 'pin', 'pba', 'estoque minimo', 'lista de compras', 'materia prima'],
  },
  {
    id: 'precificacao',
    title: 'Precificação & Fichas Técnicas',
    badge: 'Financeiro',
    viewKey: 'precificacao',
    serviceKey: 'precificacao',
    summary: 'Formação profissional de preços (metodologia SENAC / Sebrae) com CMV exato, mão de obra, custos fixos e Markup Divisor.',
    steps: [
      'Selecione o produto desejado no topo da tela e adicione suas Bases (sub-receitas) e Ingredientes diretos com as quantidades usadas.',
      'Preencha rendimento da receita, tempo de preparo (em minutos), custo de embalagem e eventuais custos adicionais.',
      'Escolha a categoria de margem ou informe o lucro líquido desejado (ou um Preço Alvo para simular a margem real).',
      'Revise o DRE unitário ao vivo e clique em Salvar Ficha Técnica ou Aplicar Preço Sugerido ao Catálogo.',
    ],
    tips: [
      'Use o botão "Custos no Financeiro" para ajustar despesas fixas, pró-labore e taxas que entram no rateio do minuto trabalhado.',
      'Use o Importador / Colar do Excel para migrar receitas prontas de planilhas em segundos.',
      'Consulte a Matriz Geral de Rentabilidade para comparar margens de todo o catálogo de uma só vez.',
    ],
    rules: [
      'O preço sugerido considera ingredientes (com quebra técnica), embalagem, mão de obra proporcional ao tempo, custos fixos e deduções de venda.',
      'Qualquer alteração de custo em Compras, Inventário ou Financeiro reflete automaticamente nas fichas técnicas.',
    ],
    flow: 'Usa insumos/bases do Inventário e taxas do Financeiro → atualiza preço e margem exibidos em Produtos e Dashboard.',
    keywords: ['precificacao', 'ficha tecnica', 'receita', 'cmv', 'markup', 'margem', 'excel', 'preco sugerido'],
  },
  {
    id: 'financeiro',
    title: 'Financeiro, Metas & DRE',
    badge: 'Financeiro',
    viewKey: 'financeiro',
    serviceKey: 'financeiro',
    summary: 'Fonte única dos custos fixos, mão de obra, taxas de venda, margem padrão, metas de faturamento, ponto de equilíbrio e DRE.',
    steps: [
      'Clique em "Editar Custos" no topo para liberar os campos (a tela abre protegida em modo leitura para evitar edições acidentais).',
      'Preencha Mão de Obra & Equipe (pró-labore, ajudantes, regime CLT/fixo, dias e horas) e Custos Fixos Operacionais (aluguel, energia, gás, etc.).',
      'Informe Deduções sobre a Venda (imposto, maquininha, comissões, quebra técnica) e a Margem Líquida Padrão da precificação.',
      'Defina seu Faturamento Alvo Mensal e clique em "Salvar Parâmetros" para gravar e recalcular metas, Break-Even e DRE.',
    ],
    tips: [
      'Acompanhe o termômetro de Ponto de Equilíbrio Operacional para saber exatamente quanto já foi coberto no mês atual.',
      'O painel de saúde financeira avisa imediatamente se a meta definida gera lucro líquido ou déficit projetado.',
    ],
    rules: [
      'Enquanto não clicar em Salvar, você pode clicar em Cancelar para restaurar os valores anteriores sem perder nada.',
      'Salvar os parâmetros financeiros sincroniza e recalcula automaticamente todas as fichas da tela de Precificação.',
    ],
    flow: 'Fornece taxas de hora/minuto, custos fixos e deduções para Precificação e cruza vendas reais de Pedidos no Break-Even.',
    keywords: ['financeiro', 'dre', 'ponto de equilibrio', 'break even', 'custos fixos', 'pro labore', 'metas', 'taxas'],
  },
  {
    id: 'configuracoes',
    title: 'Configurações Gerais (White Label & Permissões)',
    badge: 'Administração',
    viewKey: 'configuracoes',
    serviceKey: null,
    summary: 'Personalização completa da marca, presets de design, categorias dinâmicas, permissões de serviços e perfis de usuários.',
    steps: [
      'Marca & Identidade: defina nome da loja, slogan, logo (envio de imagem ou URL), WhatsApp, Instagram, endereço e rodapé da comanda.',
      'Aparência & Design: escolha um preset visual pronto (Moderno Pop, Minimalista Clean, Gourmet Editorial, Clássico Artesanal ou Braseiro Artesanal) e faça ajustes finos de cor, fonte e bordas com preview ao vivo.',
      'Categorias & Operação: crie, edite, reordene e configure se cada categoria controla estoque, é feita na hora/sob encomenda ou usa tamanhos.',
      'Serviços & Permissões (somente Super Admin): ative ou desative módulos e add-ons da brand individualmente ou via presets de plano.',
      'Usuários & Acessos: vincule usuários já criados no Supabase Auth pelo e-mail nos perfis Super Admin, Admin da Brand ou Operador.',
    ],
    tips: [
      'Ao testar presets de design, use "Descartar Preview" se quiser voltar instantaneamente ao visual salvo anteriormente.',
      'Perfis e serviços são protegidos diretamente no banco de dados (PostgreSQL RLS + trigger).',
    ],
    rules: [
      'Apenas Super Admin pode alterar a aba Serviços & Permissões ou gerenciar outros administradores.',
      'Admin da Brand pode personalizar Marca, Design, Categorias e gerenciar Operadores, sem conseguir auto-liberar serviços bloqueados.',
      'O sistema protege contra exclusão/rebaixamento do último Super Admin ativo e desconecta automaticamente usuários marcados como Inativos.',
    ],
    flow: 'Controla visual, identidade, categorias e módulos visíveis em todo o Painel Admin, Login e Cardápio Digital.',
    keywords: ['configuracoes', 'white label', 'marca', 'logo', 'tema', 'design', 'preset', 'permissoes', 'usuarios', 'rbac', 'categorias'],
  },
  {
    id: 'cardapio',
    title: 'Cardápio Digital Público',
    badge: 'Vendas Online',
    viewKey: null,
    serviceKey: 'cardapio',
    summary: 'Vitrine online independente para seus clientes navegarem pelos produtos, montarem a sacola e enviarem o pedido pelo WhatsApp.',
    steps: [
      'Compartilhe o link do botão "Cardápio" (no topo direito do painel) na bio do Instagram e no WhatsApp da marca.',
      'O cliente filtra por categoria ou busca, adiciona itens na sacola e escolhe Retirada ou Entrega com endereço estruturado.',
      'Na área do cliente, ele pode entrar apenas com o WhatsApp para acompanhar pedidos anteriores, repetir compras e ver selos de fidelidade.',
      'Ao finalizar, o pedido entra automaticamente na aba Pedidos como "Pendente" (com alerta em tempo real) e abre o WhatsApp com o resumo pronto.',
    ],
    tips: [
      'Mantenha descrições atraentes e preços revisados na aba Produtos — o cardápio reflete tudo em tempo real.',
      'O telefone de recebimento e o texto de boas-vindas são configurados em Configurações → Marca & Identidade.',
    ],
    rules: [
      'Itens de pronta entrega respeitam o saldo disponível de Produção; categorias marcadas como Feito na Hora ficam sempre disponíveis.',
      'Se o serviço Cardápio Digital for desativado pelo Super Admin, o link some do painel e a página exibe aviso de indisponibilidade.',
    ],
    flow: 'Lê catálogo de Produtos, saldo de Produção e visual de Configurações → envia novos pedidos direto para Pedidos e Clientes.',
    keywords: ['cardapio', 'online', 'vitrine', 'sacola', 'whatsapp', 'clientes', 'delivery', 'retirada'],
  },
];

/**
 * Retorna apenas as seções do manual visíveis para o perfil e os serviços ativos da brand.
 * @param {Object} settings - Configurações da brand.
 * @param {string} [role='super_admin'] - Perfil do usuário logado.
 * @returns {Array<Object>}
 */
export function getVisibleSections(settings, role = 'super_admin') {
  const norm = brandConfig.normalizeBrandSettings(settings);
  if (role === 'inativo') return [];

  return GUIDE_SECTIONS.filter((sec) => {
    if (!sec.viewKey && !sec.serviceKey) {
      return true;
    }
    if (sec.viewKey) {
      return brandConfig.canAccessView(role, norm, sec.viewKey);
    }
    if (sec.serviceKey) {
      return brandConfig.isServiceEnabled(norm, sec.serviceKey);
    }
    return true;
  });
}

/**
 * Filtra uma lista de seções do manual por termo de busca (sem acentos, case-insensitive).
 * @param {Array<Object>} sections - Seções disponíveis.
 * @param {string} query - Termo digitado.
 * @returns {Array<Object>}
 */
export function filterSections(sections, query) {
  const list = Array.isArray(sections) ? sections : [];
  const q = normText(query);
  if (!q) return list;

  return list.filter((sec) => {
    const haystack = normText([
      sec.title,
      sec.badge,
      sec.summary,
      sec.flow,
      ...(sec.steps || []),
      ...(sec.tips || []),
      ...(sec.rules || []),
      ...(sec.keywords || []),
    ].join(' '));
    return haystack.includes(q);
  });
}

/**
 * Monta o documento HTML paginado para impressão / exportação em PDF com identidade da brand.
 * @param {Object} settings - Configurações da brand.
 * @param {string} [role='super_admin'] - Perfil do usuário.
 * @param {Date} [now=new Date()] - Data de emissão.
 * @returns {string} HTML pronto para injetar em #printContainer.
 */
export function buildPrintableManualHtml(settings, role = 'super_admin', now = new Date()) {
  const norm = brandConfig.normalizeBrandSettings(settings);
  const sections = getVisibleSections(norm, role);
  const brandName = norm.identidade.nome || 'Sistema de Gestão';
  const slogan = norm.identidade.slogan || '';
  const roleLabel = brandConfig.ROLE_LABELS[role] || role;
  const dateStr = now.toLocaleDateString('pt-BR');
  const primaryColor = (norm.tema && norm.tema.coresClaro && norm.tema.coresClaro.primary) || '#e91e63';

  const tocItems = sections
    .map((s, idx) => `<li><strong>${idx + 1}. ${esc(s.title)}</strong> — ${esc(s.summary)}</li>`)
    .join('');

  const sectionBlocks = sections
    .map((s, idx) => `
      <section class="print-manual-section">
        <div class="print-manual-sec-header" style="border-left: 4px solid ${esc(primaryColor)};">
          <span class="print-manual-sec-num">${idx + 1}. ${esc(s.badge)}</span>
          <h2>${esc(s.title)}</h2>
          <p class="print-manual-sec-summary">${esc(s.summary)}</p>
        </div>

        <div class="print-manual-block">
          <h3>Passo a passo</h3>
          <ol>${(s.steps || []).map((st) => `<li>${esc(st)}</li>`).join('')}</ol>
        </div>

        <div class="print-manual-two-col">
          <div class="print-manual-block">
            <h3>Atalhos e boas práticas</h3>
            <ul>${(s.tips || []).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
          </div>
          <div class="print-manual-block">
            <h3>Regras automáticas</h3>
            <ul>${(s.rules || []).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
          </div>
        </div>

        <div class="print-manual-flow">
          <strong>Conexão com o sistema:</strong> ${esc(s.flow)}
        </div>
      </section>
    `)
    .join('');

  const logoImg = norm.identidade.logoUrl
    ? `<img src="${esc(norm.identidade.logoUrl)}" alt="Logo ${esc(brandName)}" class="print-manual-logo">`
    : '';

  return `
    <article class="print-manual-doc">
      <header class="print-manual-cover" style="border-bottom: 3px solid ${esc(primaryColor)};">
        ${logoImg}
        <div class="print-manual-cover-text">
          <span class="print-manual-kicker">MANUAL OPERACIONAL DO SISTEMA</span>
          <h1>${esc(brandName)}</h1>
          ${slogan ? `<p class="print-manual-slogan">${esc(slogan)}</p>` : ''}
          <p class="print-manual-meta">Perfil: <strong>${esc(roleLabel)}</strong> | Emitido em ${esc(dateStr)} | ${sections.length} seções habilitadas</p>
        </div>
      </header>

      <section class="print-manual-toc">
        <h2>Sumário</h2>
        <ul>${tocItems}</ul>
      </section>

      ${sectionBlocks}
    </article>
  `;
}
