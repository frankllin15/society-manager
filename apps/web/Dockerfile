# Etapa 1: gera os arquivos estáticos do front com o Vite.
FROM oven/bun:1.3-alpine AS build
WORKDIR /repo
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile
COPY apps apps
COPY packages packages
RUN cd apps/web && bunx vite build

# Etapa 2: nginx serve o front e repassa /api para o container da API.
FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
