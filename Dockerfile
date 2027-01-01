# One image serves the React app and the API from the same origin.

FROM node:26-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
# Shows the "try the demo" buttons. Pair it with SEED_DEMO=true at runtime.
ARG VITE_DEMO=true
ENV VITE_DEMO=$VITE_DEMO
# The public address, such as https://example.com, for link previews and search engines.
ARG VITE_SITE_URL=
ENV VITE_SITE_URL=$VITE_SITE_URL
RUN npm run build

FROM node:26-slim AS server
WORKDIR /server
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/ ./
RUN npx prisma generate && npm run build

FROM node:26-slim
ENV NODE_ENV=production WEB_DIST=/app/web
WORKDIR /app
# Prisma's migration engine needs OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/prisma.config.ts ./
COPY server/prisma ./prisma
COPY --from=server /server/dist ./dist
COPY --from=web /web/dist ./web
USER node
EXPOSE 4000
# "exec" hands signals straight to Node, so it can shut down cleanly.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/server.js"]
