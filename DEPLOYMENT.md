# DoomBot Deployment Guide

## Architecture
- **Frontend (`@doombot/frontend`)**: Static React + Vite + Three.js SPA (`frontend/dist`) hosted on **Cloudflare Pages**.
- **Backend (`@doombot/backend`)**: Stateful Node.js + Express + Socket.IO API (`backend/dist/index.js`) connected to MongoDB Atlas and Gemini AI.


## 1. Deploy Frontend to Cloudflare Pages
In the Cloudflare Dashboard -> **Workers & Pages -> Create -> Pages -> Connect to Git**:
- **Framework preset**: `Vite`
- **Build command**: `npm run build:pages`
- **Build output directory**: `frontend/dist`
- **Root directory**: `/`
- **Environment variables**:
  - `VITE_API_URL` = leave unset to use same-origin Cloudflare Pages Functions (`/api/*` -> MongoDB), or set `https://your-backend-domain.com`
  - `VITE_MP_WS_URL` = `wss://doombot-multiplayer.<your-subdomain>.workers.dev` (for Cloudflare Durable Objects multiplayer)
  - `VITE_SOCKET_URL` = `https://your-backend-domain.com` (alternative: Node Socket.IO backend)

SPA routes (`/app/arena`, `/app/workshop`, `/explore`, etc.) are automatically handled by `frontend/public/_redirects`, while `/api/*` routes to `frontend/functions/api/[[path]].ts` via `frontend/public/_routes.json`.

Or deploy directly via Wrangler CLI:
```bash
npm run build:pages
cd frontend
npx wrangler pages deploy dist --project-name doombot --branch main
```

## 2. Deploy Cloudflare Durable Objects Multiplayer (`workers/multiplayer`)
Deploy the authoritative WebSocket + Durable Objects multiplayer server (requires Cloudflare Workers Paid plan for Durable Objects):
```bash
cd workers/multiplayer
npx wrangler secret put MONGODB_URI
npx wrangler secret put JWT_SECRET
npx wrangler deploy
```
Then set `VITE_MP_WS_URL=wss://doombot-multiplayer.<your-subdomain>.workers.dev` in Cloudflare Pages and redeploy `frontend/dist` to `--branch main`.

## 3. Alternative Backend (`backend/Dockerfile`)
Deploy the Node/Socket.IO backend to Render, Railway, Fly.io, or Cloudflare Containers using `backend/Dockerfile` with these environment variables:
- `PORT=4000`
- `NODE_ENV=production`
- `MONGODB_URI` (your MongoDB Atlas connection string)
- `JWT_SECRET` (strong random secret)
- `CLIENT_URL` = `https://doombot.pages.dev` (comma-separated if supporting multiple origins)
- `GEMINI_API_KEY` (optional, enables Gemini AI assistant & studio block generation)
