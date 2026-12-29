# DoomBot — Build, Program & Battle 3D Robots Online

DoomBot is a full-stack 3D robotics engineering and combat platform. Users assemble custom robots in an interactive 3D workshop, program autonomous behavior using visual Blockly logic, and compete in Story Mode (Levels 1–11) or real-time 1v1 multiplayer battles.

---

## Visit - https://doombot.in

--
## Features

- **3D Robot Workshop (`/app/workshop`)**: Drag-and-drop or quick-attach chassis, drivetrains, weapons, sensors, and utility modules with live stat calculation, appearance presets, undo/redo, auto-save, and the **Apex Parts Pack** (10 animated premium modules).
- **Autonomous AI & Blockly Logic**: Visual Blockly compiler/interpreter with natural-language-to-blocks synthesis and AI Coach analysis (Gemini / OpenAI with deterministic fallback).
- **Story Mode & 3D Battle Arena (`/app/arena`)**: 11-level Story Mode campaign plus real-time 1v1 PvP multiplayer (WebSocket / Durable Objects or Socket.IO) with autonomous and manual 3D pilot controls, camera presets, replays, and ELO rankings.
- **Builds & Community (`/explore`, `/app/explore`)**: Browse, inspect in 3D, like, share, remix, and delete robot blueprints.
- **Engineer Profiles (`/app/profile`, `/u/:username`)**: Custom pilot avatars or glyph emblems, bio, featured showcase robot, garage filters, battle history, rank progression, achievements, and public shareable dossiers.
- **Leaderboards (`/app/leaderboard`)**: Stepped 3D podium and ranked standings across **Global XP** and **Battle Arena (ELO & Wins)**.
- **Interactive First-Time Onboarding Tour**: Event-driven spotlight tour guiding new users through the Workshop (every unlocked part category), saving, and launching Story Mode Level 1.
- **Workspace Settings (`/app/settings`)**: Dark & Light themes, high-contrast mode, Web Audio synthesizer SFX, 3D graphics quality, motion preference, toast position, and JSON export.
- **Admin Command Center (`/app/admin`)**: Strictly restricted to authorized admin emails (`isAdminEmail()`). Includes 14-day analytics, Story Mode funnel, popular loadouts, user moderation (XP/ELO edits, Apex grant, suspend/unsuspend, story reset, CSV export), 3D robot moderation, Razorpay order management, global announcement banner & live feature flags, system health ping, and audit log.
- **Payments**: Razorpay checkout and webhook verification for the Apex Parts Pack and platform support.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Zustand, React Router v7, Lucide Icons |
| **3D Engine** | Three.js |
| **Visual Coding** | Blockly |
| **Edge API & Hosting** | Cloudflare Pages + Pages Functions (`frontend/functions/`) |
| **Multiplayer Worker** | Cloudflare Workers + Durable Objects (`workers/multiplayer/`) |
| **Node Backend (optional / local dev)** | Express, Socket.IO, Mongoose, TypeScript (`backend/`) |
| **Database** | MongoDB (local JSON store fallback when `MONGODB_URI` is unset in backend dev) |
| **Auth & Payments** | JWT + bcryptjs, Google OAuth, Razorpay |
| **Testing** | Vitest |

---

## Monorepo Structure

```text
DoomBot/
├── shared/                  # Shared types, schemas, catalogs, rank/XP & admin helpers
├── frontend/                # React + Vite SPA
│   ├── src/
│   │   ├── components/      # Shared UI, 3D viewport, avatar, onboarding tour, modals
│   │   ├── game/            # Three.js arena engine, stadium, VFX, 3D robot builder
│   │   ├── layouts/         # AppShell (floating pill chrome, dock, theme, admin switch)
│   │   ├── pages/           # Dashboard, Workshop, Arena, Story Mode, Builds, Profile, Leaderboard, Admin, Settings
│   │   ├── robot-engine/    # Blockly definitions, compiler, interpreter, NL-to-blocks
│   │   ├── services/        # API client, multiplayer client, offline demo fallback
│   │   └── store/           # Zustand stores (auth, robot, ui, onboarding)
│   ├── functions/           # Cloudflare Pages Functions API (/api/*)
│   └── wrangler.toml        # Cloudflare Pages config
├── backend/                 # Express + Socket.IO API server
│   ├── src/controllers/     # Auth, robots, battles, challenges, story, billing, admin
│   ├── src/models/          # Mongoose models
│   ├── src/services/        # Data store, AI assistant, gamification, Razorpay
│   └── src/sockets/         # Real-time multiplayer sockets
└── workers/
    └── multiplayer/         # Cloudflare Durable Objects real-time PvP Worker
```

---

## Getting Started

### Prerequisites

- **Node.js** 18+
- **npm** 9+ (workspaces enabled)
- **MongoDB** URI (optional for local backend dev — falls back to `backend/data/db.json`)

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy the example files and fill in your values (never commit `.env` files):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

#### Backend (`backend/.env`)

| Variable | Description |
| --- | --- |
| `PORT` | API server port (default `4000`) |
| `NODE_ENV` | `development` or `production` |
| `MONGODB_URI` | MongoDB connection string (defaults to DB name `doombot` if omitted in URI) |
| `JWT_SECRET` | Strong random secret for signing JWTs |
| `JWT_EXPIRES_IN` | Token expiration (e.g. `7d`) |
| `CLIENT_URL` | Allowed frontend origin (e.g. `http://localhost:5173`) |
| `GEMINI_API_KEY` | Optional — enables live Gemini AI Coach / block synthesis |
| `OPENAI_API_KEY` | Optional — fallback AI provider |
| `GOOGLE_CLIENT_ID` | Optional — enables Google Sign-In |
| `RAZORPAY_KEY_ID` | Optional — Razorpay API key ID |
| `RAZORPAY_KEY_SECRET` | Optional — Razorpay API secret |
| `RAZORPAY_WEBHOOK_SECRET` | Optional — Razorpay webhook HMAC secret |

#### Frontend (`frontend/.env`)

| Variable | Description |
| --- | --- |
| `VITE_API_URL` | Optional external backend origin |
| `VITE_SOCKET_URL` | Optional Socket.IO server origin |
| `VITE_MP_WS_URL` | Optional Cloudflare Durable Objects WebSocket URL |

### 3. Run Locally

Starts both the backend (`:4000`) and Vite dev server (`:5173`) concurrently:

```bash
npm run dev
```

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run backend and frontend dev servers together |
| `npm run build` | Build `shared`, `backend`, and `frontend` |
| `npm run build:pages` | Build `shared` and `frontend` for Cloudflare Pages |
| `npm run typecheck` | Typecheck `shared`, `backend`, `frontend`, `frontend/functions`, and `workers/multiplayer` |
| `npm test` | Run Vitest suites for both `backend` and `frontend` |

---

## Deployment

### Cloudflare Pages (Frontend + Functions API)

```bash
npm run build:pages
cd frontend
npx wrangler pages deploy dist --project-name=doombot --branch=main
```

Configure `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, and `RAZORPAY_*` as environment secrets in the Cloudflare Pages dashboard.

### Multiplayer Worker (Optional)

Deploy `workers/multiplayer` using its `wrangler.jsonc`, then set `VITE_MP_WS_URL` in your frontend build environment.

See [DEPLOYMENT.md](./DEPLOYMENT.md) for additional deployment details.

---

## Security Notes

- Admin routes (`/api/admin/*`) and the `/app/admin` UI are enforced by `isAdminEmail()` on both the client and server (`401` / `403` for non-admin accounts).
- Suspended accounts are blocked during password login, Google sign-in, and session verification (`GET /api/auth/me`).
- Static catalog data (`components`, `challenges`, `achievements`) seeds automatically when empty; demo/fake user profiles are disabled so leaderboards display only real players.
- Never commit `.env` files or API keys.

---

## License

Private / All rights reserved.
