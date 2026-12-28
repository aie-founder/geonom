# Multi-stage production Dockerfile for WorldNews / VeritasEngine (Cloud Run, port 3000)
FROM node:22-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
COPY prisma ./prisma
COPY server.ts ./

RUN npm run build

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules

# Copy compiled frontend & TypeScript runtime modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/src ./src
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/server.ts ./server.ts

RUN chown -R node:node /app
USER node

EXPOSE 3000
CMD ["./node_modules/.bin/tsx", "server.ts"]
