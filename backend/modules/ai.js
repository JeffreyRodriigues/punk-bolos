/* ============================================================
   BACKEND/MODULES/AI.JS — Proxy Seguro de Leitura de Nota (Gemini)
   ------------------------------------------------------------
   Protege GEMINI_API_KEY no servidor (Render / .env) para que
   clientes utilizem o Leitor de Nota com IA sem precisar criar
   nem expor chave no navegador. Mantém fallback opcional para
   chave informada pelo usuário quando GEMINI_API_KEY não estiver
   definida no servidor.
   ============================================================ */

const CANDIDATE_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
];

function buildVisionPrompt() {
  return `Você é um especialista em leitura de cupons fiscais e notas fiscais brasileiras (NFC-e / NF-e / SAT).
Analise a imagem fornecida e extraia os dados estruturados em JSON PURO (sem markdown, sem explicações).
Formato obrigatório:
{
  "fornecedor": "Nome do estabelecimento ou mercado",
  "data": "YYYY-MM-DD",
  "formaPagamento": "PIX | Dinheiro | Cartão Crédito | Cartão Débito | Boleto | Outro",
  "valorTotal": 0.00,
  "itens": [
    {
      "descricao": "Nome legível do produto/insumo",
      "quantidade": 1,
      "unidade": "g | ml | unidade | kg | L",
      "valorTotal": 0.00
    }
  ]
}
Regras:
- Converta valores monetários para números decimais com ponto (ex: 15.90).
- Se o item for vendido por peso na balança (ex: 0.540 kg), informe quantidade 540 e unidade "g" (ou 0.540 e "kg").
- Ignore linhas de troco, tributos aproximados e rodapé fiscal.`;
}

async function callGeminiVision({ imageBase64, apiKey, fetchImpl = fetch }) {
  let cleanBase64 = String(imageBase64 || '');
  let mimeType = 'image/jpeg';
  if (cleanBase64.includes(';base64,')) {
    const parts = cleanBase64.split(';base64,');
    cleanBase64 = parts[1];
    const mimeMatch = parts[0].match(/data:(.*?)$/);
    if (mimeMatch) mimeType = mimeMatch[1];
  }

  const payload = {
    contents: [
      {
        parts: [
          { text: buildVisionPrompt() },
          { inline_data: { mime_type: mimeType, data: cleanBase64 } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      response_mime_type: 'application/json',
    },
  };

  let lastError = null;
  for (const model of CANDIDATE_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);

    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          detail = (errJson.error && errJson.error.message) || detail;
        } catch {
          // ignora
        }

        const isModelMismatch =
          res.status === 404 ||
          /not found|not supported|modality/i.test(detail);
        if (isModelMismatch) {
          lastError = new Error(`Modelo ${model} indisponível: ${detail}`);
          continue;
        }
        if (res.status === 400 && /api_key/i.test(detail)) {
          const err = new Error('Chave de API do Gemini inválida.');
          err.statusCode = 400;
          throw err;
        }
        if (res.status === 429) {
          const err = new Error('Limite de requisições da IA atingido. Aguarde alguns instantes e tente novamente.');
          err.statusCode = 429;
          throw err;
        }
        const err = new Error(`Falha na IA (${model}): ${detail}`);
        err.statusCode = 502;
        throw err;
      }

      const result = await res.json();
      const text =
        result &&
        result.candidates &&
        result.candidates[0] &&
        result.candidates[0].content &&
        result.candidates[0].content.parts &&
        result.candidates[0].content.parts[0] &&
        result.candidates[0].content.parts[0].text;
      if (!text) {
        const err = new Error('A IA não retornou resposta para a imagem enviada.');
        err.statusCode = 502;
        throw err;
      }

      const cleaned = String(text).replace(/```json/gi, '').replace(/```/g, '').trim();
      return {
        model,
        data: JSON.parse(cleaned),
      };
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        lastError = new Error(`Tempo limite esgotado no modelo ${model}.`);
        continue;
      }
      throw err;
    }
  }

  const err = lastError || new Error('Nenhum modelo Gemini disponível para leitura da nota.');
  err.statusCode = err.statusCode || 502;
  throw err;
}

function registerAiRoutes(app, { requireAuth, getEnv, geminiCaller = callGeminiVision }) {
  app.get('/api/v1/ai/status', { preHandler: [requireAuth] }, async () => {
    const env = getEnv();
    return {
      serverKeyConfigured: Boolean(env.geminiApiKey),
    };
  });

  app.post(
    '/api/v1/ai/parse-receipt',
    {
      preHandler: [requireAuth],
      schema: {
        body: {
          type: 'object',
          required: ['imageBase64'],
          properties: {
            imageBase64: { type: 'string', minLength: 20 },
            apiKey: { type: 'string' },
          },
        },
      },
    },
    async (request, reply) => {
      const env = getEnv();
      const effectiveKey = env.geminiApiKey || String(request.body.apiKey || '').trim();
      if (!effectiveKey) {
        return reply.code(400).send({
          error: 'gemini_key_missing',
          message: 'Chave do Gemini não configurada no servidor. Informe uma chave ou defina GEMINI_API_KEY no Render.',
        });
      }

      try {
        const result = await geminiCaller({
          imageBase64: request.body.imageBase64,
          apiKey: effectiveKey,
        });
        return {
          model: result.model,
          usedServerKey: Boolean(env.geminiApiKey),
          data: result.data,
        };
      } catch (err) {
        return reply.code(err.statusCode || 502).send({
          error: 'ai_parse_failed',
          message: err.message || 'Falha ao ler nota fiscal com IA.',
        });
      }
    }
  );
}

module.exports = {
  CANDIDATE_MODELS,
  callGeminiVision,
  registerAiRoutes,
};
