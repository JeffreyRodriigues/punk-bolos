# ============================================================
# DOCKERFILE — Backend Node.js (Fastify) + Frontend Estático
# Build:  docker build -t punk-bolos .
# Rodar:  docker run -p 3000:3000 punk-bolos
# ============================================================
FROM node:22-alpine

WORKDIR /app

# Instala apenas dependências de produção (layer cacheável)
COPY package*.json ./
RUN npm ci --omit=dev

# Copia o restante do projeto (sem node_modules/.git graças ao .dockerignore)
COPY . .

# Porta padrão; o host pode sobrescrever via variável de ambiente PORT
ENV PORT=3000
EXPOSE 3000

# Verificação de saúde via endpoint da API
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/v1/health" >/dev/null || exit 1

CMD ["node", "server.js"]
