# ---- Stage 1: Install production dependencies ----
FROM node:20-alpine AS deps

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

# ---- Stage 2: Build the project ----
FROM node:20-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- Stage 3: Minimal runtime image ----
FROM node:20-alpine AS runtime

LABEL org.opencontainers.image.title="AI Code Review Bot"
LABEL org.opencontainers.image.description="Webhook-driven AI code review bot with pluggable rule engine and multi-LLM support"
LABEL org.opencontainers.image.source="https://github.com/joonhe/ai-code-review-bot"
LABEL org.opencontainers.image.vendor="Joonhe"
LABEL org.opencontainers.image.licenses="MIT"

WORKDIR /app

RUN addgroup -S bot && adduser -S bot -G bot

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package*.json ./

USER bot

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/health').then(r => r.ok ? process.exit(0) : process.exit(1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js"]
