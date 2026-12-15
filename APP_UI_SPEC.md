# APP_UI_SPEC.md — DoomBot Application UI & Design System Specification (Excluding Landing Page)

> Complete UI architecture, layout, component, token, and interaction specification for **DoomBot** across all application screens **except** `LandingPage.tsx`.
> Use this document as the blueprint when designing new themes, skin systems, component libraries, or layout overhauls while preserving all functional routes, stores, 3D viewports, and game mechanics.

---

## 1. Scope & Route Map

All application screens outside `/` (`LandingPage.tsx`) live inside [App.tsx](file:///c:/Users/suman/OneDrive/Desktop/DoomBot/frontend/src/App.tsx):

| Route | Component | Auth Required | Purpose |
|---|---|---|---|
| `/login` | `LoginPage` (`AuthPages.tsx`) | Public | Email/password & Google OAuth sign-in |
| `/register` | `RegisterPage` (`AuthPages.tsx`) | Public | New account creation + Google OAuth |
| `/explore` | `ExplorePage` | Public | Standalone community blueprint browser |
| `/u/:username` | `PublicProfilePage` | Public | Shareable engineer dossier & published bots |
| `/app/overview` | `DashboardPage` | Protected (`AppShell`) | Bento overview, robot switcher, charts, AI Coach |
| `/app/workshop` | `WorkshopPage` | Protected (`AppShell`) | 3D/2D modular robot builder & appearance studio |
| `/app/studio` | `ProgrammingStudioPage` | Protected (`AppShell`) | Blockly logic IDE, NL-to-blocks & live test arena |
| `/app/arena` | `BattleArenaPage` | Protected (`AppShell`) | 3D combat engine (AI bosses + 1v1 multiplayer rooms) |
| `/app/explore` | `ExplorePage` | Protected (`AppShell`) | Community blueprints (in-shell view) |
| `/app/leaderboard` | `LeaderboardPage` | Protected (`AppShell`) | Top-3 podium + Global XP / Battle ELO tables |
| `/app/profile` | `ProfilePage` | Protected (`AppShell`) | Engineer profile, customization, ranks, match history |
| `/app/settings` | `SettingsPage` | Protected (`AppShell`) | Theme, Web Audio effects, master volume |

---

## 2. Core Visual Token Architecture ([index.css](file:///c:/Users/suman/OneDrive/Desktop/DoomBot/frontend/src/index.css))

The in-app UI supports runtime switching between `dark` (`html.dark`) and `light` (`html.light`) driven by `useUiStore` (`localStorage` key `doombot_theme`). Reskinning the entire app globally starts by replacing these CSS custom properties in `:root` and `html.light`:

### 2.1 Surface, Text & Border Tokens
| Token | Dark Default | Light Default | Role |
|---|---|---|---|
| `--bg-main` | `#090B0F` | `#EEF2F7` | Root canvas backdrop |
| `--bg-secondary` | `#11151E` | `#E2E8F0` | Table headers, secondary sidebars |
| `--bg-panel` | `#161B26` | `#FFFFFF` | Primary cards, modals, shell panels |
| `--bg-elevated` | `#1F2635` | `#F8FAFC` | Inputs, nested cards, secondary buttons |
| `--bg-pill` | `#161B26` | `#FFFFFF` | Nav pills, utility containers |
| `--text-primary` | `#F8FAFC` | `#0F172A` | Primary headings & body copy |
| `--text-secondary` | `#CBD5E1` | *(slate muted)* | Labels, metadata, placeholders |
| `--border-subtle` | `#2A3346` | *(light border)* | Default 1px container borders |
| `--border-strong` | `#414F6B` | *(strong border)* | Active borders, modals, inputs focus |

### 2.2 Interactive & Semantic Accents
| Token | Dark Default | Light Default | Role |
|---|---|---|---|
| `--cta-bg` / `--cta-fg` | `#A3E635` / `#090B0F` | `#0F172A` / `#FFFFFF` | Primary action buttons (`Button variant="primary"`) |
| `--pill-active-bg` / `--pill-active-fg` | `#2A3447` / `#FFFFFF` | `#0F172A` / `#FFFFFF` | Sliding active tab / nav pill indicator |
| `--squircle-bg` / `--squircle-fg` | `#222B3B` / `#F8FAFC` | `#0F172A` / `#FFFFFF` | Brand emblem & metric chips |
| `--accent-primary` | `#A3E635` | `#0F172A` | Primary brand highlight |
| `--accent-secondary` | `#60A5FA` | `#1D4ED8` | Focus rings, secondary highlights |
| `--accent-cyan` | `#38BDF8` | `#0E7490` | Telemetry, sensor & energy cues |
| `--accent-amber` | `#FBBF24` | `#92400E` | Warnings, dirty save indicators |
| `--accent-combat` | `#F87171` | `#991B1B` | Combat HP/damage indicators |
| `--tone-lime` / `--tone-blue` / `--tone-cyan` / `--tone-amber` / `--tone-green` / `--tone-red` | High-contrast semantic text | High-contrast semantic text | Badges, toasts, status copy |

### 2.3 Bento Feature Card Tones & Shape Tokens
- **Dashboard Robot Card Tones:** `--card-lavender-bg`/`border`, `--card-sky-bg`/`border`, `--card-mint-bg`/`border` + `--pastel-fg` / `--pastel-muted`.
- **Radius Scale:** `--radius-card: 16px`, `--radius-control: 10px`, `--radius-pill: 9999px`.
- **Utility Surfaces:** `.app-canvas`, `.surface-elevated`, `.glass-pill` (solid pill chrome), `.engineering-grid` (subtle technical background pattern), `.skeleton-shimmer`.
- **Typography:**
  - Display headings: `font-display` (`Space Grotesk`)
  - Body/UI: `Inter`
  - Telemetry / counters / code / room codes: `font-mono-tech` (`JetBrains Mono`)

---

## 3. Shared UI Primitives & Core Visual Widgets

### 3.1 Primitives ([Primitives.tsx](file:///c:/Users/suman/OneDrive/Desktop/DoomBot/frontend/src/components/ui/Primitives.tsx))
When building a new UI style, preserve these component APIs so all screens continue working seamlessly:
- **`Button`**: Variants `primary | secondary | ghost | danger | outline`; sizes `sm | md | lg`; `loading` spinner state; pill-rounded (`rounded-full`) by default.
- **`Panel`**: Standard rounded card (`rounded-2xl border`), `elevated` switches between `--bg-panel` and `--bg-elevated`.
- **`Input` / `Textarea` / `Select`**: Form controls (`CONTROL_BASE` with `rounded-[10px]`, height `36px`, focus ring `--accent-secondary`).
- **`AnimatedTabs`**: Sliding pill group powered by Framer Motion `layoutId` (`tabs: { id, label, icon? }[]`).
- **`Badge`**: Pill tags with semantic `tone`: `neutral | lime | blue | success | warning | danger`.
- **`StatBar`**: Label + mono readout + horizontal progress bar (`value`, `max`, `unit`, `accent`).
- **`ModalShell`**: Backdrop + animated spring dialog (`maxWidth` customizable).
- **`ToastContainer`**: Fixed top-right stack (up to 3 visible toasts from `useUiStore`).
- **`Kbd`**, **`EmptyState`**, **`Skeleton`**.

### 3.2 Domain Visual Widgets (`frontend/src/components/` & `frontend/src/game/`)
These self-contained modules supply live 3D/2D graphics and can remain untouched while restyling their surrounding frames:
- **`Robot3DViewport`**: Interactive Three.js 3D robot preview/editor (supports `chassisType`, `components`, `appearance`, `cameraView`, `showGrid`, `showCones`, `explodedView`, `poweredOn`, `autoRotate`, slot click & drag-drop).
- **`RobotPreviewSvg`**: Crisp top-down vector robot thumbnail used in lists, explore cards, and profiles.
- **`ComponentThumbnailSvg`**: Vector icon/thumbnail for each part in `COMPONENT_CATALOG`.
- **`RobotRadarChart`**: Multi-axis SVG radar chart comparing Speed, Durability, Stability, Sensor Range, and Energy.
- **`EngineerAvatar`**: User avatar pill supporting custom `avatarColor`, initials, or `avatarIcon` (`AVATAR_ICON_OPTIONS`).
- **`CommandPalette`**: Global `Ctrl+K` / `Cmd+K` quick navigation & robot search modal.
- **`AiAssistantPanel`**: Slide-over or modal AI Robotics Coach drawer.
- **`StudioPreviewCanvas` & `TelemetrySparkline`**: Live 2D physics test sandbox + real-time speed/telemetry line plot in Programming Studio.
- **`ThreeBattleArena`**: Full 3D combat physics canvas + HUD state bridge (`BattleHudState`, camera modes, manual/AI controls).

---

## 4. Authenticated App Chrome ([AppShell.tsx](file:///c:/Users/suman/OneDrive/Desktop/DoomBot/frontend/src/layouts/AppShell.tsx))

Full-viewport container (`h-screen flex flex-col overflow-hidden`):

1. **Top Floating Header (`h-16`)**:
   - **Left:** Mobile drawer hamburger (`< md`) + Square Emblem (`Cpu` icon inside `--squircle-bg`) + `DOOMBOT` wordmark linking to `/app/overview`.
   - **Center (`lg+`):** Centered pill bar housing `MAIN_NAV` (6 items: `Dashboard`, `Workshop`, `Studio`, `Battle Arena`, `Explore`, `Rankings`) with a Framer Motion sliding active pill (`layoutId="topbar-active-nav"`).
   - **Right Utility Pill:**
     - Active Robot status chip (`saving` blue pulse / `dirty` amber dot / `synced` green dot + name + `performanceScore` — clicking toggles between Workshop and Arena).
     - `CommandPalette` trigger (`Search` icon, `Ctrl+K`).
     - Sound Mute/Unmute toggle (`Volume2` / `VolumeX`).
     - Notifications Bell with unread red badge + dropdown popover.
     - User Avatar pill linking to `/app/profile`.
2. **Left Floating Vertical Icon Dock (`hidden md:flex`)**:
   - Vertical pill containing `DOCK_NAV` (all 6 `MAIN_NAV` items + `Settings` + `Profile`) with `layoutId="dock-active-nav"`.
   - Vertical Sun / Moon theme switcher capsule (`layoutId="theme-pill-active"`) at the bottom-left.
3. **Mobile Slide Drawer:** Full navigation drawer for `< md` screens with theme/sound controls and sign-out button.
4. **Main Content Area:** Scrollable/flex container rendering `<Outlet />`.

---

## 5. Screen-by-Screen UI Specifications

### 5.1 Sign In & Register (`AuthPages.tsx`: `/login`, `/register`)
- **Layout:** Two-column split layout (`lg:grid-cols-12`) with compact top header (`Back to Home`).
- **Left Visual Showcase:** Branded visual hero preview + live rotating 3D `Robot3DViewport` build (`SHOWCASE_COMPONENTS`).
- **Right Auth Workspace:**
  - Heading + segmented `Log in` / `Sign up` switcher (`layoutId`).
  - `Continue with Google` OAuth button (dynamically reads `VITE_GOOGLE_CLIENT_ID` or `GET /api/auth/providers`).
  - Divider + Form:
    - Login: Email + Password (show/hide toggle) + Submit + `Fill Demo Pilot` helper button.
    - Register: Callsign/Username + Email + Password (show/hide toggle + 4-bar strength meter) + Submit.
  - Inline error alert banner + bottom link toggling between `/login` and `/register`.

### 5.2 Dashboard (`DashboardPage.tsx`: `/app/overview`)
- **Header:** Page title `Dashboard` + 3 right-aligned CTAs (`AI Coach`, `New Robot`, `Battle Arena`).
- **12-Column Bento Grid (`max-w-[1320px]`):**
  - **Left Column (`lg:col-span-5`) — "Select a robot":**
    - Header + arrow button to `/app/workshop`.
    - Pill search input filtering `myRobots` by name or chassis.
    - Up to 4 stacked robot cards styled alternately with `feature-card-lavender`, `feature-card-sky`, `feature-card-mint`.
    - Each card displays: Robot name, primary weapon + ability + module count, `<RobotPreviewSvg />`, `performanceScore` badge, and quick `Code` (`/app/studio`) + `Fight` (`/app/arena`) buttons.
  - **Right Column (`lg:col-span-7`):**
    - **Top Card — "Performance Chart":** Interactive dual-series SVG area/line chart with `weekly` vs `season` range toggle.
    - **Bottom 2-Column Row:**
      - *Readiness Checklist:* 4 step progress cards (`Chassis & Drivetrain`, `Proximity Sensors`, `Quick-AI Logic`, `3D Battle Arena Mastery`) with completion % and click navigation.
      - *Top Engineers Mini-Board:* Top 4 pilots from `/leaderboards` with rank, avatar, XP/level, plus quick links to Rankings & Explore.
- **Overlay:** `AiAssistantPanel` modal/drawer when `AI Coach` is clicked.

### 5.3 3D Robot Workshop (`WorkshopPage.tsx`: `/app/workshop`)
- **Layout:** Full-height 3-column workbench on desktop; 3-tab mobile switcher (`canvas` | `parts` | `stats`).
- **Top Toolbar:** Robot selector dropdown (`robots` list), editable robot name, Publish toggle, Save status (`saving` / `dirty`), Undo / Redo buttons, `Program` (`/app/studio`) & `Battle` (`/app/arena`) shortcuts, `New Robot` button.
- **Left Panel (`parts` | `layers`):**
  - `parts` tab: Category filter tabs (`All`, `Weapons`, `Body`, `Drive`, `Sensor`, `Extra`), part search input, collapsible catalog accordion (`COMPONENT_CATALOG`) showing `<ComponentThumbnailSvg />`, stats summary, unlock level lock badge, and click/drag-to-slot placement.
  - `layers` tab: Hierarchical list of mounted `PlacedComponent` instances with quick select/delete/flip/rotate controls.
- **Center Stage:**
  - Live `<Robot3DViewport />` with 2D `<RobotPreviewSvg />` fallback toggle (`viewMode`: `3d` | `2d`).
  - Floating viewport controls: Camera presets (`iso`, `top`, `front`, `side`), **Symmetry Mode**, **Grid**, **Sensor Cones**, **Exploded View**, **Power**, and **Turntable Auto-Rotate**.
- **Right Panel (`build` | `style`):**
  - `build` tab: Selected component inspector (x/y/rotation/scale/power tweaks, delete) + live `<RobotRadarChart />` + `<StatBar />` breakdown (Speed, Acceleration, Durability, Stability, Battery, Sensor Range, Weight, Performance Score).
  - `style` tab: Appearance preset selector (`APPEARANCE_PRESETS`), primary/secondary/LED color swatches, Eye Style (`visor`, `dual_optics`, `cyclops`, `tactical`, `matrix`), Armor Skin (`matte_carbon`, `brushed_titanium`, `stealth_alloy`, `hazard_stripe`, `cyber_grid`), Accessory (`none`, `antenna`, `spoiler`, `roll_cage`, `beacon`), and visual effect style.

### 5.4 Programming Studio (`ProgrammingStudioPage.tsx`: `/app/studio`)
- **Layout:** Top studio bar + 2-pane horizontal split (resizable right inspector, `rightPaneWidth`), with mobile toggle (`blocks` | `inspector`).
- **Left Pane — Blockly Logic IDE:**
  - Top toolbar: Active robot selector, Preset loader (`STUDIO_PRESETS`), collapsible **Natural-Language-to-Blocks** prompt bar (`nlBarOpen`), Compile status pill, `Save`, `AI Coach`, and `Test in Arena` CTA.
  - Main area: Full Blockly workspace (`DOOMBOT_TOOLBOX`, `DOOMBOT_BLOCKLY_THEME`) auto-compiling on change via `compileBlocklyWorkspace`.
  - Bottom/header runner controls: Play, Pause, Step, Stop, Reset, simulated sensor distance slider & touch toggle, and scrolling execution console log.
- **Right Pane — Tabbed Inspector (`preview` | `code` | `loadout`):**
  - `preview`: Interactive `<StudioPreviewCanvas />` (2D top-down live arena test with optional target dummy) + Play/Reset/Dummy toggles + `<TelemetrySparkline />` velocity graph.
  - `code`: Syntax-clean generated JavaScript/pseudocode view (`generateReadableCode`) + Copy button.
  - `loadout`: Robot thumbnail, equipped primary weapon (`resolveRobotWeapon`), and active ability (`resolveRobotAbility`) specs.

### 5.5 Battle Arena & Multiplayer (`BattleArenaPage.tsx`: `/app/arena`)
- **Mode Switcher (`AnimatedTabs`):** `AI Combat` (`ai`) vs `1v1 Multiplayer` (`multiplayer`).
- **Pre-Match Configuration Bar / Sidebar:**
  - Select your Robot (`activeRobot` selector).
  - Select **Battle Mode** (`last_standing`, `sumo`, `king_of_arena`, `capture_flag`) and **Format** (`single`, `bo3`, `gauntlet`).
  - Control Mode: `Manual` (keyboard WASD + Space/E/Q) vs `Autonomous` (runs compiled Studio program) + optional Aim Assist & Debug Sensor overlay toggles.
  - In `ai` mode: Pick opponent source (`Boss AI` presets vs `Community Blueprints`).
  - In `multiplayer` mode: Room lobby controls (`Create Room` generating shareable code, `Join Room` by code, WebSocket connection status via `createMultiplayerClient`, Opponent ready/robot status, `Start Fight` / `Leave Room`).
- **Center 3D Combat Viewport (`<ThreeBattleArena />`):**
  - Full-bleed/expandable (`Maximize2`/`Minimize2`) 3D arena with selectable camera (`ArenaCameraMode`) & arena theme (`ArenaTheme`).
  - Live **Battle HUD**: Player vs Opponent Hull HP %, Shield/Energy meters, Weapon & Ability cooldown indicators, Match timer, Series score (for Bo3/Gauntlet), and on-screen action/keyboard `<Kbd />` legend.
- **Post-Match Modal (`ModalShell`):**
  - Outcome banner (Victory / Defeat / Draw), XP earned, ELO delta (multiplayer), Final Score, Telemetry summary cards, embedded `<SlowMoReplayViewer />` SVG clip scrubber, and `Rematch` / `Return to Workshop` buttons.

### 5.6 Explore Blueprints (`ExplorePage.tsx`: `/app/explore` and `/explore`)
- **Top Bar:** Heading + Search input + Chassis filter dropdown + Sort dropdown (`Most Liked`, `Highest Score`, `Newest`) + `Filter` button.
- **Grid (`grid sm:grid-cols-2 lg:grid-cols-3`):**
  - Blueprint card: `<RobotPreviewSvg />`, Robot name, clickable `@ownerUsername` (`openProfile`), description, stat pills (Speed, Durability, Performance Score), `Like` toggle button, `Inspect 3D` button, and `Clone` button (clones into user's Workshop).
- **Modals (`ModalShell`):**
  - *Blueprint 3D Inspector Modal:* Live `<Robot3DViewport />`, `<RobotRadarChart />`, mounted component list, weapon/ability badges, and `Clone to Workshop`.
  - *Public Engineer Mini-Profile Modal:* Quick dossier preview for clicked creators.

### 5.7 Leaderboards (`LeaderboardPage.tsx`: `/app/leaderboard`)
- **Header:** Title + `AnimatedTabs` (`Global XP` vs `Battle Arena`).
- **Top-3 Champion Podium:** 3 elevated cards (`#2 Runner-Up`, `#1 Champion`, `#3 Podium`) showing avatar, `@username`, rank tier, and XP or ELO + win count.
- **Ranked Table (`Panel`):** Columns for `#Position`, Engineer avatar + `@username` + `LV.X`, Rank `<Badge>`, and Total XP or `ELO • Wins`.

### 5.8 Profile, Public Dossier & Settings (`UtilityPages.tsx`, `PublicProfilePage.tsx`)
- **`ProfilePage` (`/app/profile`):**
  - Hero summary card: `<EngineerAvatar size="lg" />`, `@username`, Rank & ELO badges, copy shareable `/u/:username` link button, and XP level progress bar.
  - `AnimatedTabs` (`overview` | `edit` | `ranks`):
    - `overview`: 5 stat KPI cards, Featured Robot showcase card, Recent Battles list, Completed Challenges list, Achievements grid (`ACHIEVEMENTS`).
    - `edit`: Username, Bio, Avatar Color swatches (`PRESET_ACCENT_COLORS`), Avatar Icon picker (`AVATAR_ICON_OPTIONS`), Featured Robot selector + Save button, plus separate Change Password card (`currentPassword`, `newPassword`).
    - `ranks`: Full `RANK_THRESHOLDS` progression ladder showing unlocked vs locked tiers and part unlocks.
- **`PublicProfilePage` (`/u/:username`):** Read-only public version with `Back to Explore` / `Open Studio` links, stat KPIs, Featured Blueprint, Published Robots grid, Recent Battles, and Achievements.
- **`SettingsPage` (`/app/settings`):** Focused `max-w-3xl` settings card with Interface Theme toggle (`Dark` / `Light`), Web Audio Feedback toggle, and Master Audio Volume slider (`0–100%`).

---

## 6. How to Design & Apply a Completely New UI Style

When creating a new visual style (e.g., *Retro Arcade*, *Military HUD*, *Neumorphic Light*, *Minimalist Industrial*, or *Cyberpunk*) without breaking functionality:

1. **Theme Skinning Only (Fastest):** Edit `:root` and `html.light` variables in [index.css](file:///c:/Users/suman/OneDrive/Desktop/DoomBot/frontend/src/index.css) plus `.glass-pill`, `.surface-elevated`, `.app-canvas`, and the 3 pastel/solid card classes (`feature-card-*`).
2. **Component & Chrome Overhaul:** Restyle [Primitives.tsx](file:///c:/Users/suman/OneDrive/Desktop/DoomBot/frontend/src/components/ui/Primitives.tsx) (e.g., switch pill buttons to chamfered polygons or sharp square telemetry buttons) and [AppShell.tsx](file:///c:/Users/suman/OneDrive/Desktop/DoomBot/frontend/src/layouts/AppShell.tsx) (e.g., replace the floating top pill + left icon dock with a classic top bar + collapsible sidebar or bottom command deck) while keeping all `NavLink` routes and `CommandPalette` / `useUiStore` bindings.
3. **Screen Layout Redesigns:** Rearrange grid columns inside `DashboardPage`, `WorkshopPage`, `ProgrammingStudioPage`, `BattleArenaPage`, `ExplorePage`, `LeaderboardPage`, and `UtilityPages` freely while mounting the existing stateful canvas/3D/Blockly components (`Robot3DViewport`, `Blockly`, `StudioPreviewCanvas`, `ThreeBattleArena`) inside your new containers.
