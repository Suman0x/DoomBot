FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/

RUN npm ci --workspace=@doombot/shared --workspace=@doombot/backend --include-workspace-root=false || npm install

COPY shared ./shared
COPY backend ./backend

RUN npm run build --workspace=shared && npm run build --workspace=backend

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/shared/package.json ./shared/
COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/backend/package.json ./backend/
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/node_modules ./node_modules

EXPOSE 4000
CMD ["node", "backend/dist/index.js"]
