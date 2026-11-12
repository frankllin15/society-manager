FROM oven/bun:1.3-alpine
WORKDIR /repo
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile
COPY . .
EXPOSE 3000
CMD ["bun", "apps/api/src/index.ts"]
