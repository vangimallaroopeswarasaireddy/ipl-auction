# IPL Auction Independent Backend Server (Node.js + Express + WebSocket)
# Build from repository root so /shared is available alongside /server:
#   docker build -f server/Dockerfile -t ipl-auction-server .

FROM node:20-alpine

WORKDIR /app

# Copy workspace manifests cleanly
COPY package.json ./package.json
COPY shared ./shared
COPY server/package.json ./server/package.json
COPY server/package-lock.json ./server/package-lock.json

WORKDIR /app/server
RUN npm ci --omit=dev

# Copy backend source, SQL migrations, and operational scripts
COPY server/src ./src
COPY server/migrations ./migrations
COPY server/scripts ./scripts

RUN mkdir -p /app/server/backups && chown -R node:node /app
USER node

ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1

CMD ["sh", "-c", "node src/db/migrate.js && node src/db/seed.js && node src/index.js"]
