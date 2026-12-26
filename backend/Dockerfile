FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/orbis
COPY package*.json ./
FROM base AS build
RUN npm ci
COPY prisma/schema.prisma prisma/schema.prisma
COPY prisma.config.ts tsconfig.json ./
COPY src ./src
RUN npm run generate && ./node_modules/.bin/tsc --sourceMap false
FROM base AS runtime
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build --chown=node:node /opt/orbis/dist/src ./dist/src
ENV NODE_ENV=production HOST=127.0.0.1 PORT=8000
USER node
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","dist/src/server.js"]
