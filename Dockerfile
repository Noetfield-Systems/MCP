FROM node:22-bookworm-slim AS foundry-app-build
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY apps ./apps
COPY vite.mcp.config.mjs ./vite.mcp.config.mjs
RUN npm run build:mcp-app && test -s dist/index.html

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && \
    install -d /usr/share/postgresql-common/pgdg && \
    curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc && \
    echo 'deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main' > /etc/apt/sources.list.d/pgdg.list && \
    apt-get update && apt-get install -y --no-install-recommends postgresql-client-18 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
COPY scripts/neon-cutover.mjs ./scripts/neon-cutover.mjs
COPY scripts/live-head-agent.mjs scripts/head-agent-receipt.mjs ./scripts/
COPY data ./data
RUN node -e "const fs=require('node:fs'); const p=JSON.parse(fs.readFileSync('/app/data/researched-prospects.json','utf8')); if(!Array.isArray(p.prospects)) process.exit(1)"
COPY public ./public
COPY scripts/prepare-knowledge-vendor.mjs ./scripts/prepare-knowledge-vendor.mjs
RUN npm run prepare:knowledge
COPY server.json ./server.json
COPY --from=foundry-app-build /app/dist ./dist
ENV NODE_ENV=production
EXPOSE 3000
USER node
CMD ["npm","start"]
