# Etapa 1: instala dependências e gera um bundle único da API e do script de migrations.
FROM oven/bun:1.3-alpine AS build
WORKDIR /repo
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile
COPY apps/api apps/api
COPY packages packages
RUN bun build apps/api/src/index.ts --target bun --outfile dist/index.js \
 && bun build packages/db/src/scripts/migrate.ts --target bun --outfile dist/migrate.js

# Etapa 2: imagem final só com o bundle e as migrations, sem node_modules nem código-fonte.
FROM oven/bun:1.3-alpine
WORKDIR /app
COPY --from=build /repo/dist ./
COPY packages/db/migrations ./migrations
ENV MIGRATIONS_DIR=/app/migrations STORAGE_DIR=/app/storage NODE_ENV=production
# Pasta dos comprovantes (montada como volume), gravável pelo usuário sem privilégios.
RUN mkdir -p /app/storage && chown bun:bun /app/storage
USER bun
EXPOSE 3000
CMD ["sh", "-c", "bun migrate.js && bun index.js"]
