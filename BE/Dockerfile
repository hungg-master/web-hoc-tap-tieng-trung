FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@11.25.0
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .

RUN DATABASE_URL=postgresql://localhost/build pnpm db:generate && pnpm build && mkdir -p local/uploads && chown -R node:node local
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000 LOCAL_DEMO=false
USER node
EXPOSE 4000
CMD ["node","dist/main.js"]
