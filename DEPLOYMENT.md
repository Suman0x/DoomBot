# DoomBot Deployment Guide

## Architecture
- **Frontend (`@doombot/frontend`)**: Static React + Vite + Three.js SPA (`frontend/dist`) hosted on **Cloudflare Pages**.
- **Backend (`@doombot/backend`)**: Stateful Node.js + Express + Socket.IO API (`backend/dist/index.js`) connected to MongoDB Atlas and Gemini AI.

## 1. Deploy Frontend to Cloudflare (Workers Static Assets or Pages)
### Option A: Cloudflare Workers Builds (Default in Workers & Pages → Import Git repo)
Uses the root `wrangler.toml` (`[assets]` pointing to `./frontend/dist` with SPA routing):
- **Root directory**: `/`
- **Build command**: `npm run build:pages`
- **Deploy command**: `npx wrangler deploy`
- **Environment variables (Build)**:
  - `VITE_API_URL` = `https://your-backend-domain.com` (no trailing slash)
  - `VITE_SOCKET_URL` = `https://your-backend-domain.com`

### Option B: Cloudflare Pages (Legacy Pages tab)
- **Framework preset**: `Vite`
- **Build command**: `npm run build:pages`
- **Build output directory**: `frontend/dist`
- **Root directory**: `/`
- SPA routes (`/app/arena`, `/app/workshop`, `/explore`, etc.) are automatically handled by `frontend/public/_redirects`.

## 2. Deploy Backend (`backend/Dockerfile`)
Deploy the Node/Socket.IO backend to Render, Railway, Fly.io, or Cloudflare Containers using `backend/Dockerfile` with these environment variables:
- `PORT=4000`
- `NODE_ENV=production`
- `MONGODB_URI` (your MongoDB Atlas connection string)
- `JWT_SECRET` (strong random secret)
- `CLIENT_URL` = `https://doombot.pages.dev` (comma-separated if supporting multiple origins)
- `GEMINI_API_KEY` (optional, enables Gemini AI assistant & studio block generation)
