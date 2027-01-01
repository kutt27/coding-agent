FROM node:22-slim

RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY shared/package.json shared/package.json
COPY ts/package.json ts/package.json
COPY ui/package.json ui/package.json

RUN pnpm install --frozen-lockfile --filter @open-swe/shared --filter @open-swe/ts

COPY shared ./shared
COPY ts ./ts

RUN pnpm --filter @open-swe/shared build && pnpm --filter @open-swe/ts build

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "ts/dist/index.js"]
