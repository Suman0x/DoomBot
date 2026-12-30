import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  AbilitySpec,
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  ARENA_HEIGHT,
  ARENA_SUDDEN_DEATH_SEC,
  ARENA_TIME_LIMIT_SEC,
  ARENA_WIDTH,
  ArenaEnvironmentId,
  ArenaLayoutPreset,
  BattleAbilityType,
  BattleMode,
  BattleReplayFrame,
  BattleTelemetry,
  BattleWeaponType,
  clampAngleDelta,
  CRATE_SPAWN_BOUNDS,
  CTF_CAPTURE_X_MAX,
  CTF_CAPTURE_X_MIN,
  CTF_LEFT_BASE_X,
  CTF_RIGHT_BASE_X,
  EnvBreakableBarrierSnapshot,
  EnvPressurePlateSnapshot,
  getArenaLayoutGeometry,
  getEnvBreakableBarriers,
  getEnvCargoPods,
  getEnvIcePools,
  getEnvMagnetPylons,
  getEnvPressurePlates,
  integrateBotKinematics,
  KING_ZONE_RADIUS,
  LAST_STANDING_SD_SHRINK_PER_SEC,
  MpMatchEvent,
  MpRoomSnapshot,
  normalizeArenaEnvironment,
  PlacedComponent,
  relativeBearingDeg,
  resolveBotToBotCollision,
  resolveRobotAbility,
  resolveRobotLoadout,
  resolveRobotPassives,
  resolveRobotWeapon,
  RobotDesign,
  RobotPassives,
  SafeRobotInterpreter,
  segmentBlockedByPillar,
  SPAWN_P1,
  SPAWN_P2,
  stepPressurePlates,
  SUMO_INITIAL_RADIUS,
  SUMO_MIN_RADIUS,
  SUMO_SHRINK_PER_SEC,
  WeaponSpec,
} from '@doombot/shared';
import { createProceduralTextureSet } from './robot3dMaterials';
import { buildCombat3DRobot, buildOmegaOverlord3DRig, Combat3DRig, getBossVisualSpec } from './robot3dBuilder';
import {
  ARENA_SCALE,
  arenaAngleToThreeY,
  ArenaCameraMode,
  ArenaTheme,
  disposeObject,
  lerpAngleDeg,
  toArenaX,
  toArenaY,
  toWorldX,
  toWorldZ,
} from './arenaConfig';
import {
  ArenaVfxManager,
  createProjectileMesh,
  createSensorDebugGroup,
  createWorldHpBar,
  WorldHpBarHandle,
} from './arenaVfx';
import { ArenaStadiumHandle, buildArenaStadium } from './arenaStadium';
import { soundEngine } from '../utils/sound';
import { GraphicsQuality, useUiStore } from '../store/uiStore';

function getSpawnsForMode(mode: BattleMode): {
  p1: { x: number; y: number; angle: number };
  p2: { x: number; y: number; angle: number };
} {
  if (mode === 'sumo') {
    return {
      p1: { x: ARENA_CENTER_X - 150, y: ARENA_CENTER_Y, angle: 0 },
      p2: { x: ARENA_CENTER_X + 150, y: ARENA_CENTER_Y, angle: 180 },
    };
  }
  return {
    p1: { ...SPAWN_P1 },
    p2: { ...SPAWN_P2 },
  };
}

function getQualityPreset(q: GraphicsQuality) {
  switch (q) {
    case 'performance':
      return { maxDpr: 1, shadows: false, bloom: false };
    case 'balanced':
      return { maxDpr: 1.2, shadows: true, bloom: false };
    case 'high':
      return { maxDpr: 2, shadows: true, bloom: true };
    case 'auto':
    default:
      return { maxDpr: 1.35, shadows: true, bloom: true };
  }
}

export type { ArenaCameraMode, ArenaTheme };

export interface BattleHudState {
  running: boolean;
  elapsedSec: number;
  timeLimitSec: number;
  playerHp: number;
  opponentHp: number;
  playerEnergy: number;
  opponentEnergy: number;
  playerScore: number;
  opponentScore: number;
  playerAbilityLabel: string;
  playerAbilityType: BattleAbilityType;
  playerAbilityCooldownSec: number;
  playerAbilityMaxCooldownSec: number;
  playerAbilityActive: boolean;
  playerWeaponLabel: string;
  playerWeaponType: BattleWeaponType;
  playerStrikeCooldownSec: number;
  playerStrikeMaxCooldownSec: number;
  playerSecondaryWeaponLabel?: string;
  playerSecondaryWeaponType?: BattleWeaponType;
  playerSecondaryStrikeCooldownSec?: number;
  playerSecondaryMaxCooldownSec?: number;
  playerBoosting: boolean;
  playerBrownout: boolean;
  playerStatus?: string[];
  opponentStatus?: string[];
  playerCombo?: number;
  liveBanner?: string | null;
  suddenDeath: boolean;
  enemyDistancePx?: number;
  enemyAngleDeg?: number;
  losBlocked?: boolean;
  bossPhase?: 1 | 2 | 3;
  bossShieldActive?: boolean;
  bossPylonsRemaining?: number;
  bossPylonsTotal?: number;
  bossStaggerSec?: number;
  bossIntroSec?: number;
}

export interface BattleResultPayload {
  winner: 'player' | 'opponent' | 'draw';
  playerScore: number;
  opponentScore: number;
  playerHealthRemaining: number;
  durationSec: number;
  logs: string[];
  telemetry: BattleTelemetry;
  replayFrames: BattleReplayFrame[];
}

export interface AiOpponentProfile {
  id?: string;
  name: string;
  role?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard' | 'Boss';
  aiStyle?: 'skirmisher' | 'brawler' | 'bruiser' | 'hunter' | 'disruptor' | 'boss';
  loadoutSummary?: string;
  counterTip?: string;
  speed: number;
  durability: number;
  stability: number;
  weight?: number;
  batteryCapacity?: number;
  sensorRange?: number;
  color: number;
  design?: RobotDesign;
  maxHp?: number;
  damageMult?: number;
  cooldownMult?: number;
  aimErrorDeg?: number;
  abilityChance?: number;
}

export interface VirtualPilotInput {
  throttle: number;
  turn: number;
  strafe: number;
  boost: boolean;
}

export interface ThreeBattleArenaHandle {
  startBattle: () => void;
  resetBattle: () => void;
  triggerPlayerStrike: () => void;
  triggerSecondaryStrike: () => void;
  triggerPlayerAbility: () => void;
  cycleCameraMode: () => ArenaCameraMode;
  setVirtualInput: (input: Partial<VirtualPilotInput>) => void;
  pushMpEvent: (ev: MpMatchEvent) => void;
  pushMpSnapshot: (room: MpRoomSnapshot | null) => void;
}

interface ThreeBattleArenaProps {
  mode: BattleMode;
  arenaTheme?: ArenaTheme;
  arenaLayout?: ArenaLayoutPreset;
  playerRobot: RobotDesign;
  opponent?: AiOpponentProfile;
  controlMode: 'autonomous' | 'manual';
  autoAimAssist?: boolean;
  debugSensors?: boolean;
  cameraMode?: ArenaCameraMode;
  timeLimitSec?: number;
  gauntletBuff?: 'overclock' | 'armor' | 'surge' | null;
  spectateTarget?: 'auto' | 'p1' | 'p2';
  isMultiplayer?: boolean;
  mpRoomState?: MpRoomSnapshot | null;
  myUserId?: string;
  onCameraModeChange?: (m: ArenaCameraMode) => void;
  onHud?: (hud: BattleHudState) => void;
  onLog?: (msg: string) => void;
  onFinish?: (res: BattleResultPayload) => void;
  onMpAimAttack?: (aimAngleDeg: number) => void;
  onMpAimMove?: (aimAngleDeg: number) => void;
  onMpAimAbility?: () => void;
}

interface SimBot {
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVel: number;
  hp: number;
  energy: number;
  maxEnergy: number;
  score: number;
  speedStat: number;
  accelStat: number;
  durabilityStat: number;
  stabilityStat: number;
  weightStat: number;
  sensorRange: number;
  hasFrontArmor: boolean;
  hasFlag: boolean;
  ability: AbilitySpec;
  weapon: WeaponSpec;
  secondaryWeapon: WeaponSpec | null;
  abilityCooldownSec: number;
  abilityActiveSec: number;
  strikeCooldownSec: number;
  secondaryStrikeCooldownSec: number;
  contactSawCooldownSec: number;
  pistonAnimSec: number;
  sawCooldownSec: number;
  flipperCooldownSec: number;
  wallSlamCooldownSec: number;
  burnSec: number;
  empSlowSec: number;
  frostSlowSec: number;
  lastDamagedSec: number;
  passives: RobotPassives;
  energyRegenMult: number;
  solarEnergyPerSec: number;
  strafeMult: number;
  boostSpeedMult: number;
  wallSlamMult: number;
  knockbackLockSec: number;
  parryWindowSec: number;
  overchargeSec: number;
  hitFlashSec: number;
  hitTiltX: number;
  hitTiltZ: number;
  comboCount: number;
  comboTimerSec: number;
  phaseTwoTriggered: boolean;
  telegraphSec: number;
  debrisStage: number;
  airY: number;
  airVy: number;
  flipSpinSec: number;
  flippedSec: number;
  meteorSlamPending: boolean;
  overloadChargeSec: number;
  cycloneSec: number;
  brownout: boolean;
  boosting: boolean;
  lastThrottle: number;
  lastTurn: number;
  rig: Combat3DRig;
}

interface LaserBolt3D {
  owner: 'p1' | 'p2';
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  knockbackMult?: number;
  armorPiercePct?: number;
  shieldBreakMult?: number;
  isHoming?: boolean;
  splashRadius?: number;
  ignoresPillars?: boolean;
  arcHeight?: number;
  maxLife?: number;
  pullTarget?: boolean;
  burnOnHitSec?: number;
  frostOnHitSec?: number;
  colorHex?: number;
  label?: string;
  life: number;
  trailTimer?: number;
  targetRingMesh?: THREE.Mesh;
  mesh: THREE.Mesh;
}

const FIXED_DT = 1 / 60;

export const ThreeBattleArena = forwardRef<ThreeBattleArenaHandle, ThreeBattleArenaProps>(
  (
    {
      mode,
      arenaTheme = 'battlebox',
      arenaLayout = 'standard',
      playerRobot,
      opponent,
      controlMode,
      autoAimAssist = false,
      debugSensors = false,
      cameraMode = 'chase',
      timeLimitSec: propsTimeLimitSec,
      gauntletBuff = null,
      spectateTarget = 'auto',
      isMultiplayer = false,
      mpRoomState = null,
      myUserId,
      onCameraModeChange,
      onHud,
      onLog,
      onFinish,
      onMpAimAttack,
      onMpAimMove,
      onMpAimAbility,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [webglError, setWebglError] = useState<string | null>(null);
    const graphicsQuality = useUiStore((s) => s.graphicsQuality);
    const gfxQualityRef = useRef<GraphicsQuality>(graphicsQuality);
    gfxQualityRef.current = graphicsQuality;
    const playerProgramRef = useRef(playerRobot.program?.compiled);
    playerProgramRef.current = playerRobot.program?.compiled;
    const oppProgramRef = useRef(opponent?.design?.program?.compiled);
    oppProgramRef.current = opponent?.design?.program?.compiled;
    const controlModeRef = useRef(controlMode);
    controlModeRef.current = controlMode;
    const autoAimRef = useRef(autoAimAssist);
    autoAimRef.current = autoAimAssist;
    const debugSensorsRef = useRef(debugSensors);
    debugSensorsRef.current = debugSensors;
    const gauntletBuffRef = useRef(gauntletBuff);
    gauntletBuffRef.current = gauntletBuff;
    const cameraModeRef = useRef<ArenaCameraMode>(cameraMode);
    cameraModeRef.current = cameraMode;
    const spectateTargetRef = useRef<'auto' | 'p1' | 'p2'>(spectateTarget);
    spectateTargetRef.current = spectateTarget;
    const effectiveEnv: ArenaEnvironmentId = normalizeArenaEnvironment(
      isMultiplayer ? mpRoomState?.environment || arenaTheme : arenaTheme
    );
    const themeRef = useRef<ArenaTheme>(effectiveEnv);
    themeRef.current = effectiveEnv;
    const mpRoomRef = useRef(mpRoomState);
    if (
      !mpRoomState ||
      !mpRoomRef.current ||
      mpRoomState.roomId !== mpRoomRef.current.roomId ||
      mpRoomState.status !== mpRoomRef.current.status ||
      (mpRoomState.elapsedSec ?? 0) >= (mpRoomRef.current.elapsedSec ?? 0)
    ) {
      mpRoomRef.current = mpRoomState;
    }
    const effectiveLayout: ArenaLayoutPreset = isMultiplayer ? mpRoomState?.layout || 'standard' : arenaLayout;

    const stadiumRef = useRef<ArenaStadiumHandle | null>(null);
    const jumbotronNamesRef = useRef({
      modeLabel: mode.replace(/_/g, ' '),
      p1Name: playerRobot.name || 'DOOMBOT',
      p2Name: opponent?.name || 'RIVAL BOT',
    });
    jumbotronNamesRef.current = {
      modeLabel: mode.replace(/_/g, ' '),
      p1Name: playerRobot.name || 'DOOMBOT',
      p2Name: opponent?.name || 'RIVAL BOT',
    };

    const virtualInputRef = useRef<VirtualPilotInput>({ throttle: 0, turn: 0, strafe: 0, boost: false });
    const callbacksRef = useRef({ onHud, onLog, onFinish, onCameraModeChange, onMpAimAttack, onMpAimMove, onMpAimAbility });
    callbacksRef.current = { onHud, onLog, onFinish, onCameraModeChange, onMpAimAttack, onMpAimMove, onMpAimAbility };

    const actionsRef = useRef<Omit<ThreeBattleArenaHandle, 'pushMpSnapshot'>>({
      startBattle: () => {},
      resetBattle: () => {},
      triggerPlayerStrike: () => {},
      triggerSecondaryStrike: () => {},
      triggerPlayerAbility: () => {},
      cycleCameraMode: () => 'pit',
      setVirtualInput: (inp) => {
        virtualInputRef.current = { ...virtualInputRef.current, ...inp };
      },
      pushMpEvent: () => {},
    });

    useImperativeHandle(ref, () => ({
      startBattle: () => actionsRef.current.startBattle(),
      resetBattle: () => actionsRef.current.resetBattle(),
      triggerPlayerStrike: () => actionsRef.current.triggerPlayerStrike(),
      triggerSecondaryStrike: () => actionsRef.current.triggerSecondaryStrike(),
      triggerPlayerAbility: () => actionsRef.current.triggerPlayerAbility(),
      cycleCameraMode: () => actionsRef.current.cycleCameraMode(),
      setVirtualInput: (inp) => actionsRef.current.setVirtualInput(inp),
      pushMpEvent: (ev) => actionsRef.current.pushMpEvent(ev),
      pushMpSnapshot: (room) => {
        mpRoomRef.current = room;
      },
    }));

    // Update theme in-place without rebuilding WebGL context
    useEffect(() => {
      stadiumRef.current?.applyTheme(effectiveEnv, jumbotronNamesRef.current);
    }, [effectiveEnv]);

    const playerDesignKey = JSON.stringify([
      playerRobot.id,
      playerRobot.name,
      playerRobot.chassisType,
      (playerRobot.components || []).map((c) => `${c.componentId}:${c.slotId}:${c.x}:${c.y}:${c.rotation}:${c.colorOverride || ''}`),
      playerRobot.appearance,
      playerRobot.stats,
    ]);
    const oppDesignKey = opponent?.design
      ? JSON.stringify([
          opponent.design.id,
          opponent.design.name,
          opponent.design.chassisType,
          (opponent.design.components || []).map((c) => `${c.componentId}:${c.slotId}:${c.x}:${c.y}:${c.rotation}:${c.colorOverride || ''}`),
          opponent.design.appearance,
          opponent.design.stats,
        ])
      : opponent?.name || '';

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const width = container.clientWidth || 900;
      const height = container.clientHeight || 520;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 180);
      camera.position.set(0, 12.6, 15.2);
      camera.lookAt(0, 0.3, 0);

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      } catch {
        setWebglError('WebGL is unavailable on this device or browser.');
        return;
      }
      setWebglError(null);
      let appliedQuality = gfxQualityRef.current;
      let qPreset = getQualityPreset(appliedQuality);
      const dpr = Math.min(window.devicePixelRatio || 1, qPreset.maxDpr);
      renderer.setSize(width, height);
      renderer.setPixelRatio(dpr);
      renderer.shadowMap.enabled = qPreset.shadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      let contextLost = false;
      const onContextLost = (e: Event) => {
        e.preventDefault();
        contextLost = true;
      };
      const onContextRestored = () => {
        contextLost = false;
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      const composer = new EffectComposer(renderer);
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
        0.36,
        0.52,
        0.78
      );
      bloomPass.enabled = qPreset.bloom;
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());

      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.75;
      roomEnv.dispose();
      pmrem.dispose();

      const textures = createProceduralTextureSet();
      const stadium = buildArenaStadium(scene, textures, themeRef.current, jumbotronNamesRef.current);
      stadiumRef.current = stadium;
      const vfx = new ArenaVfxManager(scene);

      const pitW = ARENA_WIDTH * ARENA_SCALE;
      const pitD = ARENA_HEIGHT * ARENA_SCALE;
      const hazardMat = new THREE.MeshStandardMaterial({ map: textures.hazardMap, roughness: 0.5, metalness: 0.3 });
      const wallMat = new THREE.MeshStandardMaterial({
        color: 0x1e2430,
        bumpMap: textures.brushedBump,
        bumpScale: 0.01,
        roughness: 0.38,
        metalness: 0.78,
      });

      // Build Mode & Layout Geometry from single source of truth (@doombot/shared)
      const layoutGeom = getArenaLayoutGeometry(mode, effectiveLayout);
      const pillars = layoutGeom.pillars;
      const pads = layoutGeom.pads;

      let sumoDisc: THREE.Mesh | null = null;
      let sumoRingMesh: THREE.Mesh | null = null;
      let flagMesh: THREE.Mesh | null = null;
      let suddenDeathWall: THREE.Mesh | null = null;
      const sawBlades: { x: number; y: number; r: number; mesh: THREE.Group }[] = [];
      const flipperPlates: { x: number; y: number; r: number; mesh: THREE.Group; timer: number }[] = [];
      const pulverizers: {
        x: number;
        y: number;
        r: number;
        sideZ: -1 | 1;
        arm: THREE.Group;
        ringMat: THREE.MeshBasicMaterial;
        timer: number;
        armingSec: number;
        cooldownSec: number;
      }[] = [];

      pillars.forEach((pil) => {
        const pMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(pil.r * ARENA_SCALE, pil.r * ARENA_SCALE * 1.08, 1.05, 22),
          wallMat
        );
        pMesh.position.set(toWorldX(pil.x), 0.525, toWorldZ(pil.y));
        pMesh.castShadow = true;
        pMesh.receiveShadow = true;
        const cap = new THREE.Mesh(
          new THREE.TorusGeometry(pil.r * ARENA_SCALE * 0.96, 0.055, 8, 24),
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.8 })
        );
        cap.rotation.x = Math.PI / 2;
        cap.position.y = 0.51;
        pMesh.add(cap);
        stadium.addContactShadow(toWorldX(pil.x), toWorldZ(pil.y), pil.r * ARENA_SCALE * 3.1);
        scene.add(pMesh);
      });

      pads.forEach((pad) => {
        const col = pad.kind === 'boost' ? 0x38bdf8 : 0xa855f7;
        const padRing = new THREE.Mesh(
          new THREE.RingGeometry(pad.r * ARENA_SCALE * 0.55, pad.r * ARENA_SCALE, 26),
          new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
        );
        padRing.rotation.x = -Math.PI / 2;
        padRing.position.set(toWorldX(pad.x), 0.02, toWorldZ(pad.y));
        scene.add(padRing);
      });

      layoutGeom.saws.forEach((s) => {
        const bay = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 0.025, 1.5),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.7 })
        );
        bay.position.set(toWorldX(s.x), 0.01, toWorldZ(s.y));
        scene.add(bay);

        const slot = new THREE.Mesh(
          new THREE.RingGeometry(0.42, 0.68, 20),
          new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
        );
        slot.rotation.x = -Math.PI / 2;
        slot.position.set(toWorldX(s.x), 0.024, toWorldZ(s.y));
        scene.add(slot);

        const sawGroup = new THREE.Group();
        sawGroup.position.set(toWorldX(s.x), 0.08, toWorldZ(s.y));
        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(0.55, 0.55, 0.06, 16),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 })
        );
        sawGroup.add(disc);
        for (let t = 0; t < 6; t++) {
          const ang = (t * Math.PI * 2) / 6;
          const tooth = new THREE.Mesh(
            new THREE.ConeGeometry(0.11, 0.24, 4),
            new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b })
          );
          tooth.position.set(Math.cos(ang) * 0.58, 0, Math.sin(ang) * 0.58);
          tooth.rotation.z = -Math.PI / 2;
          tooth.rotation.y = -ang;
          sawGroup.add(tooth);
        }
        scene.add(sawGroup);
        sawBlades.push({ x: s.x, y: s.y, r: s.r, mesh: sawGroup });
      });

      layoutGeom.flippers.forEach((fl) => {
        const flGroup = new THREE.Group();
        flGroup.position.set(toWorldX(fl.x), 0.04, toWorldZ(fl.y));
        const plate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.95), hazardMat);
        plate.castShadow = true;
        flGroup.add(plate);
        scene.add(flGroup);
        flipperPlates.push({ x: fl.x, y: fl.y, r: fl.r, mesh: flGroup, timer: 0 });
      });

      layoutGeom.pulverizers.forEach((pv) => {
        const base = new THREE.Group();
        base.position.set(toWorldX(pv.x), 0, toWorldZ(pv.y));
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        const padRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.88, 26), ringMat);
        padRing.rotation.x = -Math.PI / 2;
        padRing.position.y = 0.04;
        base.add(padRing);

        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.3, 1.65, 0.3),
          new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.3 })
        );
        post.position.set(0, 0.82, pv.sideZ * 1.05);
        post.castShadow = true;
        base.add(post);

        const armPivot = new THREE.Group();
        armPivot.position.set(0, 1.45, pv.sideZ * 1.05);
        const boom = new THREE.Mesh(
          new THREE.BoxGeometry(0.17, 0.17, 1.15),
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.65, roughness: 0.3 })
        );
        boom.position.set(0, 0, -pv.sideZ * 0.56);
        const mallet = new THREE.Mesh(
          new THREE.CylinderGeometry(0.38, 0.42, 0.48, 12),
          new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.88, roughness: 0.22 })
        );
        mallet.position.set(0, -0.24, -pv.sideZ * 1.05);
        mallet.castShadow = true;
        armPivot.add(boom, mallet);
        armPivot.rotation.x = pv.sideZ * 0.65;
        base.add(armPivot);

        scene.add(base);
        pulverizers.push({
          x: pv.x,
          y: pv.y,
          r: pv.r,
          sideZ: pv.sideZ,
          arm: armPivot,
          ringMat,
          timer: 0,
          armingSec: 0,
          cooldownSec: 0,
        });
      });

      // ===================================================================
      // ENVIRONMENT-SPECIFIC IN-ARENA OBSTACLES, HAZARDS & VISUAL GROUPS
      // ===================================================================
      const cryoArenaGroup = new THREE.Group();
      const orbitalArenaGroup = new THREE.Group();
      const ruinArenaGroup = new THREE.Group();
      scene.add(cryoArenaGroup, orbitalArenaGroup, ruinArenaGroup);

      // 1. Cryo Vault: Glassy Low-Friction Ice Pools + Shatterable Crystal Monoliths
      const cryoIcePoolMat = new THREE.MeshPhysicalMaterial({
        color: 0xbfe7ff,
        roughness: 0.05,
        metalness: 0.08,
        clearcoat: 0.96,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.72,
      });
      const cryoPoolSpecs = getEnvIcePools('cryo_vault', mode);
      const cryoPoolRimMats: THREE.MeshBasicMaterial[] = [];
      cryoPoolSpecs.forEach((pool) => {
        const rw = pool.r * ARENA_SCALE;
        const poolDisc = new THREE.Mesh(new THREE.CylinderGeometry(rw, rw * 1.03, 0.03, 40), cryoIcePoolMat);
        poolDisc.position.set(toWorldX(pool.x), 0.015, toWorldZ(pool.y));
        poolDisc.receiveShadow = true;
        const rimMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
        const rim = new THREE.Mesh(new THREE.RingGeometry(rw * 0.95, rw * 1.04, 40), rimMat);
        rim.rotation.x = -Math.PI / 2;
        rim.position.set(toWorldX(pool.x), 0.032, toWorldZ(pool.y));
        cryoPoolRimMats.push(rimMat);
        cryoArenaGroup.add(poolDisc, rim);
      });

      const barrierMeshes = new Map<string, { group: THREE.Group; core: THREE.Mesh; ringMat: THREE.MeshBasicMaterial; kind: string }>();
      const buildBreakableVisuals = (envId: 'cryo_vault' | 'overgrown_ruin', targetGroup: THREE.Group) => {
        const specs = getEnvBreakableBarriers(envId, mode, effectiveLayout);
        specs.forEach((b) => {
          const rw = b.r * ARENA_SCALE;
          const g = new THREE.Group();
          g.position.set(toWorldX(b.x), 0, toWorldZ(b.y));
          const ringMat = new THREE.MeshBasicMaterial({
            color: b.kind === 'cryo_crystal' ? 0x38bdf8 : 0xfbbf24,
            transparent: true,
            opacity: 0.45,
            side: THREE.DoubleSide,
          });
          const ring = new THREE.Mesh(new THREE.RingGeometry(rw * 0.9, rw * 1.05, 18), ringMat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.025;
          g.add(ring);

          let core: THREE.Mesh;
          if (b.kind === 'cryo_crystal') {
            const cMat = new THREE.MeshPhysicalMaterial({
              color: 0x7dd3fc,
              emissive: 0x0369a1,
              emissiveIntensity: 0.45,
              roughness: 0.12,
              metalness: 0.15,
              clearcoat: 0.9,
              transparent: true,
              opacity: 0.88,
            });
            core = new THREE.Mesh(new THREE.OctahedronGeometry(rw * 0.98, 0), cMat);
            core.scale.set(1, 1.65, 1);
            core.position.y = 0.72;
            core.castShadow = true;
            for (let s = 0; s < 3; s++) {
              const ang = (s * Math.PI * 2) / 3;
              const shard = new THREE.Mesh(new THREE.ConeGeometry(rw * 0.36, 1.05, 5), cMat);
              shard.position.set(Math.cos(ang) * rw * 0.48, 0.48, Math.sin(ang) * rw * 0.48);
              shard.rotation.set(Math.sin(ang) * 0.28, ang, -Math.cos(ang) * 0.28);
              shard.castShadow = true;
              g.add(shard);
            }
          } else {
            const sMat = new THREE.MeshStandardMaterial({
              map: textures.ruinFloorMap,
              bumpMap: textures.ruinFloorBump,
              bumpScale: 0.03,
              roughness: 0.9,
              metalness: 0.05,
            });
            core = new THREE.Mesh(new THREE.BoxGeometry(rw * 1.65, 1.05, rw * 1.55), sMat);
            core.position.y = 0.52;
            core.rotation.y = 0.35;
            core.castShadow = true;
            core.receiveShadow = true;
            const mossCap = new THREE.Mesh(
              new THREE.BoxGeometry(rw * 1.3, 0.22, rw * 1.2),
              new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.92 })
            );
            mossCap.position.set(0.05, 1.08, -0.05);
            mossCap.rotation.y = 0.2;
            g.add(mossCap);
          }
          g.add(core);
          stadium.addContactShadow(toWorldX(b.x), toWorldZ(b.y), rw * 2.8, g);
          targetGroup.add(g);
          barrierMeshes.set(b.id, { group: g, core, ringMat, kind: b.kind });
        });
      };
      buildBreakableVisuals('cryo_vault', cryoArenaGroup);
      buildBreakableVisuals('overgrown_ruin', ruinArenaGroup);

      // 2. Orbital Deck: Orbiting Armored Cargo Containers + Magnetic Tether Pylons
      if (mode !== 'sumo') {
        const railPts: THREE.Vector3[] = [];
        for (let k = 0; k <= 64; k++) {
          const th = (k / 64) * Math.PI * 2;
          railPts.push(new THREE.Vector3(toWorldX(ARENA_CENTER_X + Math.cos(th) * 265), 0.022, toWorldZ(ARENA_CENTER_Y + Math.sin(th) * 185)));
        }
        const railLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(railPts),
          new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32 })
        );
        orbitalArenaGroup.add(railLine);
      }

      const cargoPodMeshes: THREE.Group[] = [];
      for (let i = 0; i < (mode === 'sumo' ? 0 : 2); i++) {
        const pod = new THREE.Group();
        const hull = new THREE.Mesh(
          new THREE.BoxGeometry(1.42, 0.88, 1.06),
          new THREE.MeshStandardMaterial({ color: 0x334155, bumpMap: textures.brushedBump, roughness: 0.35, metalness: 0.82 })
        );
        hull.position.y = 0.56;
        hull.castShadow = true;
        hull.receiveShadow = true;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.2, 1.1), hazardMat);
        stripe.position.y = 0.42;
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfbbf24, toneMapped: false }));
        beacon.position.set(0, 1.05, 0);
        const hoverGlow = new THREE.Mesh(
          new THREE.RingGeometry(0.45, 0.72, 20),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
        );
        hoverGlow.rotation.x = -Math.PI / 2;
        hoverGlow.position.y = 0.03;
        pod.add(hull, stripe, beacon, hoverGlow);
        orbitalArenaGroup.add(pod);
        cargoPodMeshes.push(pod);
      }

      const magnetPylonVisuals: { stator: THREE.Mesh; fieldRing: THREE.Mesh }[] = [];
      getEnvMagnetPylons('orbital_deck', mode, effectiveLayout).forEach((mag) => {
        const pg = new THREE.Group();
        pg.position.set(toWorldX(mag.x), 0, toWorldZ(mag.y));
        const cr = mag.coreRadius * ARENA_SCALE;
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(cr * 1.05, cr * 1.25, 1.35, 14),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.85 })
        );
        base.position.y = 0.675;
        base.castShadow = true;
        const core = new THREE.Mesh(
          new THREE.SphereGeometry(cr * 0.65, 14, 14),
          new THREE.MeshBasicMaterial({ color: mag.polarity > 0 ? 0x38bdf8 : 0xf59e0b, toneMapped: false })
        );
        core.position.y = 1.48;
        const stator = new THREE.Mesh(
          new THREE.TorusGeometry(cr * 1.15, 0.07, 8, 22),
          new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.9, roughness: 0.2 })
        );
        stator.position.y = 1.18;
        stator.rotation.x = Math.PI / 3;
        const pr = mag.pullRadius * ARENA_SCALE;
        const fieldRing = new THREE.Mesh(
          new THREE.RingGeometry(pr * 0.88, pr * 0.96, 40),
          new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.24, side: THREE.DoubleSide })
        );
        fieldRing.rotation.x = -Math.PI / 2;
        fieldRing.position.y = 0.025;
        pg.add(base, core, stator, fieldRing);
        orbitalArenaGroup.add(pg);
        magnetPylonVisuals.push({ stator, fieldRing });
      });

      // 3. Jungle Ruin: Carved Sandstone Pressure-Plate Kinetic Shock Traps
      const plateMeshes = new Map<string, { slab: THREE.Mesh; ringMat: THREE.MeshBasicMaterial; basePlateY: number }>();
      getEnvPressurePlates('overgrown_ruin', mode).forEach((pl) => {
        const rw = pl.r * ARENA_SCALE;
        const pg = new THREE.Group();
        pg.position.set(toWorldX(pl.x), 0, toWorldZ(pl.y));
        const socket = new THREE.Mesh(
          new THREE.CylinderGeometry(rw * 1.12, rw * 1.2, 0.06, 8),
          new THREE.MeshStandardMaterial({ color: 0x4b4133, roughness: 0.92 })
        );
        socket.position.y = 0.02;
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(rw * 1.48, 0.09, rw * 1.48),
          new THREE.MeshStandardMaterial({ map: textures.ruinFloorMap, roughness: 0.85, metalness: 0.08 })
        );
        slab.position.y = 0.065;
        slab.receiveShadow = true;
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
        const runeRing = new THREE.Mesh(new THREE.RingGeometry(rw * 0.78, rw * 0.95, 24), ringMat);
        runeRing.rotation.x = -Math.PI / 2;
        runeRing.position.y = 0.115;
        pg.add(socket, slab, runeRing);
        ruinArenaGroup.add(pg);
        plateMeshes.set(pl.id, { slab, ringMat, basePlateY: 0.065 });
      });

      let localEnvBarriers: EnvBreakableBarrierSnapshot[] = [];
      let localEnvPlates: EnvPressurePlateSnapshot[] = [];
      const syncEnvGroupVisibility = (envId: ArenaEnvironmentId) => {
        cryoArenaGroup.visible = envId === 'cryo_vault';
        orbitalArenaGroup.visible = envId === 'orbital_deck';
        ruinArenaGroup.visible = envId === 'overgrown_ruin';
      };
      syncEnvGroupVisibility(themeRef.current);

      if (mode === 'sumo') {
        const rWorld = SUMO_INITIAL_RADIUS * ARENA_SCALE;
        sumoDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(rWorld, rWorld * 1.03, 0.14, 56),
          new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.45, metalness: 0.65 })
        );
        sumoDisc.position.y = 0.05;
        sumoDisc.receiveShadow = true;
        scene.add(sumoDisc);

        sumoRingMesh = new THREE.Mesh(
          new THREE.TorusGeometry(rWorld, 0.09, 8, 72),
          new THREE.MeshStandardMaterial({ color: 0xf87171, emissive: 0xef4444, emissiveIntensity: 1.4 })
        );
        sumoRingMesh.rotation.x = Math.PI / 2;
        sumoRingMesh.position.y = 0.12;
        scene.add(sumoRingMesh);
      } else if (mode === 'king_of_arena') {
        const kr = KING_ZONE_RADIUS * ARENA_SCALE;
        const zoneRing = new THREE.Mesh(
          new THREE.RingGeometry(kr - 0.24, kr, 56),
          new THREE.MeshBasicMaterial({ color: 0xa3e635, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false })
        );
        zoneRing.rotation.x = -Math.PI / 2;
        zoneRing.position.y = 0.036;
        scene.add(zoneRing);
      } else if (mode === 'capture_flag') {
        const bBase = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.06, 4.4),
          new THREE.MeshBasicMaterial({ color: 0xa3e635, transparent: true, opacity: 0.28 })
        );
        bBase.position.set(toWorldX(CTF_LEFT_BASE_X), 0.03, 0);
        const rBase = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.06, 4.4),
          new THREE.MeshBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.28 })
        );
        rBase.position.set(toWorldX(CTF_RIGHT_BASE_X), 0.03, 0);
        scene.add(bBase, rBase);

        flagMesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.42, 0),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.3, metalness: 0.6 })
        );
        flagMesh.position.set(0, 0.7, 0);
        scene.add(flagMesh);
      }

      suddenDeathWall = new THREE.Mesh(
        new THREE.BoxGeometry(pitW - 0.5, 0.55, pitD - 0.5),
        new THREE.MeshBasicMaterial({ color: 0xef4444, wireframe: true, transparent: true, opacity: 0 })
      );
      suddenDeathWall.position.y = 0.28;
      scene.add(suddenDeathWall);

      const reticleMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const reticle = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.43, 32), reticleMat);
      reticle.rotation.x = -Math.PI / 2;
      reticle.position.y = 0.055;
      reticle.visible = false;
      scene.add(reticle);

      // Cooldown progress arc ring nested inside the reticle
      const reticleInnerMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const reticleInnerDot = new THREE.Mesh(new THREE.CircleGeometry(0.08, 16), reticleInnerMat);
      reticleInnerDot.rotation.x = -Math.PI / 2;
      reticleInnerDot.position.y = 0.058;
      reticleInnerDot.visible = false;
      scene.add(reticleInnerDot);

      // Dynamic 3D laser sightline from player bot toward aimed target / pillar block
      const aimLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.36, 0),
        new THREE.Vector3(0, 0.36, 1),
      ]);
      const aimLineMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.55,
      });
      const aimLine = new THREE.Line(aimLineGeo, aimLineMat);
      aimLine.visible = false;
      aimLine.frustumCulled = false;
      scene.add(aimLine);

      const sensorDebug = createSensorDebugGroup();
      scene.add(sensorDebug.group);

      const crateMat = new THREE.MeshStandardMaterial({
        color: 0x064e3b,
        emissive: 0x22c55e,
        emissiveIntensity: 0.85,
        roughness: 0.3,
      });
      const crateGroup = new THREE.Group();
      crateGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.72), crateMat));
      crateGroup.position.y = 0.45;
      crateGroup.visible = false;
      scene.add(crateGroup);

      // Build Player & Opponent 3D Rigs
      const p1Loadout = resolveRobotLoadout(playerRobot.chassisType, playerRobot.components);
      const p1Weapon = p1Loadout.primary;
      const p1Ability = resolveRobotAbility(playerRobot.chassisType, playerRobot.components);
      const p1Rig = buildCombat3DRobot({
        chassisType: playerRobot.chassisType,
        components: playerRobot.components,
        appearance: playerRobot.appearance,
        weaponType: p1Weapon.type,
        textures,
        fallbackPrimary: '#242A35',
        fallbackLed: '#648CFF',
      });
      scene.add(p1Rig.root);

      const oppDesign = opponent?.design;
      const oppSpec = oppDesign
        ? { chassisType: oppDesign.chassisType, components: oppDesign.components, appearance: oppDesign.appearance }
        : getBossVisualSpec(opponent?.name || 'Scout');
      const p2Loadout = resolveRobotLoadout(oppSpec.chassisType, oppSpec.components);
      const p2Weapon = p2Loadout.primary;
      const p2Ability = resolveRobotAbility(oppSpec.chassisType, oppSpec.components);
      const p2Rig = !oppDesign && (opponent?.aiStyle === 'boss' || opponent?.name.includes('Omega'))
        ? buildOmegaOverlord3DRig(textures)
        : buildCombat3DRobot({
            chassisType: oppSpec.chassisType,
            components: oppSpec.components,
            appearance: oppSpec.appearance,
            weaponType: p2Weapon.type,
            textures,
            fallbackPrimary: '#27272A',
            fallbackLed: '#F87171',
          });
      scene.add(p2Rig.root);

      // Floating world-space HP bars
      const p1HpBar = createWorldHpBar(0x6ce99e);
      const p2HpBar = createWorldHpBar(0xf87171);
      if (!oppDesign && (opponent?.aiStyle === 'boss' || opponent?.name.includes('Omega'))) {
        p2HpBar.group.visible = false;
      }
      scene.add(p1HpBar.group, p2HpBar.group);
      const mpHpBars = new Map<string, WorldHpBarHandle>();

      const laserBolts: LaserBolt3D[] = [];
      const createHexShieldTexture = (): THREE.CanvasTexture => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, size, size);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.92)';
        ctx.lineWidth = 2.2;
        const r = 18;
        const dx = r * 1.5;
        const dy = r * Math.sqrt(3);
        for (let row = -1; row < size / dy + 2; row++) {
          for (let col = -1; col < size / dx + 2; col++) {
            const cx = col * dx;
            const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
              const a = (Math.PI / 3) * i;
              const px = cx + r * Math.cos(a);
              const py = cy + r * Math.sin(a);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
            ctx.fill();
            ctx.stroke();
          }
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(3, 2);
        return tex;
      };
      const hexShieldTex = createHexShieldTexture();
      const defenseWraps: {
        bot: SimBot;
        life: number;
        maxLife: number;
        group: THREE.Group;
        shell: THREE.Mesh;
        ring: THREE.Mesh;
      }[] = [];
      const spawnLiveDefenseWrap = (bot: SimBot, duration = 0.85) => {
        const group = new THREE.Group();
        const shell = new THREE.Mesh(
          new THREE.SphereGeometry(1.18, 28, 20),
          new THREE.MeshBasicMaterial({
            map: hexShieldTex,
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.2, 0.026, 8, 48),
          new THREE.MeshBasicMaterial({
            color: 0xe0f2fe,
            transparent: true,
            opacity: 0.82,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        ring.rotation.x = Math.PI / 2;
        group.add(shell, ring);
        group.position.set(toWorldX(bot.x), bot.airY + 0.52, toWorldZ(bot.y));
        scene.add(group);
        defenseWraps.push({ bot, life: duration, maxLife: duration, group, shell, ring });
      };
      const firePools: {
        x: number;
        y: number;
        r: number;
        life: number;
        maxLife: number;
        owner: 'p1' | 'p2';
        mesh: THREE.Mesh;
        ring: THREE.Mesh;
        emberTimer: number;
      }[] = [];
      const vortexFields: {
        x: number;
        y: number;
        r: number;
        life: number;
        maxLife: number;
        owner: 'p1' | 'p2';
        group: THREE.Group;
        outerRing: THREE.Mesh;
        core: THREE.Mesh;
      }[] = [];
      const spawnFirePool = (x: number, y: number, r: number, life: number, owner: 'p1' | 'p2') => {
        const wr = r * ARENA_SCALE;
        const mesh = new THREE.Mesh(
          new THREE.CircleGeometry(wr, 22),
          new THREE.MeshBasicMaterial({
            color: 0xf97316,
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(toWorldX(x), 0.045, toWorldZ(y));
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(wr * 0.78, wr, 24),
          new THREE.MeshBasicMaterial({
            color: 0xfef08a,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(toWorldX(x), 0.055, toWorldZ(y));
        scene.add(mesh, ring);
        firePools.push({ x, y, r, life, maxLife: life, owner, mesh, ring, emberTimer: 0 });
      };
      const spawnVortexField = (x: number, y: number, r: number, life: number, owner: 'p1' | 'p2') => {
        const wr = r * ARENA_SCALE;
        const group = new THREE.Group();
        group.position.set(toWorldX(x), 0.1, toWorldZ(y));
        const outerRing = new THREE.Mesh(
          new THREE.RingGeometry(wr * 0.55, wr * 0.92, 32),
          new THREE.MeshBasicMaterial({
            color: 0x8b5cf6,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        outerRing.rotation.x = -Math.PI / 2;
        const core = new THREE.Mesh(
          new THREE.TorusGeometry(0.65, 0.14, 10, 28),
          new THREE.MeshBasicMaterial({
            color: 0xc4b5fd,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        core.rotation.x = Math.PI / 2;
        group.add(outerRing, core);
        scene.add(group);
        vortexFields.push({ x, y, r, life, maxLife: life, owner, group, outerRing, core });
      };
      const clearAbilityHazards = () => {
        while (firePools.length) {
          const fp = firePools.pop()!;
          scene.remove(fp.mesh, fp.ring);
          fp.mesh.geometry.dispose();
          (fp.mesh.material as THREE.Material).dispose();
          fp.ring.geometry.dispose();
          (fp.ring.material as THREE.Material).dispose();
        }
        while (vortexFields.length) {
          const vf = vortexFields.pop()!;
          scene.remove(vf.group);
          disposeObject(vf.group);
        }
        while (oilSlicks.length) {
          const ol = oilSlicks.pop()!;
          scene.remove(ol.mesh, ol.ring);
          ol.mesh.geometry.dispose();
          (ol.mesh.material as THREE.Material).dispose();
          ol.ring.geometry.dispose();
          (ol.ring.material as THREE.Material).dispose();
        }
        while (defenseWraps.length) {
          const dw = defenseWraps.pop()!;
          scene.remove(dw.group);
          disposeObject(dw.group);
        }
      };
      const oilSlicks: {
        x: number;
        y: number;
        r: number;
        life: number;
        maxLife: number;
        owner: 'p1' | 'p2';
        mesh: THREE.Mesh;
        ring: THREE.Mesh;
      }[] = [];
      const spawnOilSlick = (x: number, y: number, r: number, life: number, owner: 'p1' | 'p2') => {
        const wr = r * ARENA_SCALE;
        const mesh = new THREE.Mesh(
          new THREE.CircleGeometry(wr, 22),
          new THREE.MeshBasicMaterial({
            color: 0x090b10,
            transparent: true,
            opacity: 0.78,
            depthWrite: false,
          })
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(toWorldX(x), 0.038, toWorldZ(y));
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(wr * 0.84, wr, 24),
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.35,
            depthWrite: false,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(toWorldX(x), 0.042, toWorldZ(y));
        scene.add(mesh, ring);
        oilSlicks.push({ x, y, r, life, maxLife: life, owner, mesh, ring });
      };
      let hitStopSec = 0;
      let koSlowMoTimer = 0;
      let koFocusBot: SimBot | null = null;
      let crateKind: 'repair' | 'overcharge' = 'repair';
      let skidTimer = 0;

      const makeSimBot = (
        name: string,
        x: number,
        y: number,
        angle: number,
        speed: number,
        accel: number,
        dur: number,
        stab: number,
        weight: number,
        batt: number,
        sensorRange: number,
        comps: { componentId: string }[],
        chassisType: string,
        ability: AbilitySpec,
        weapon: WeaponSpec,
        secondaryWeapon: WeaponSpec | null,
        rig: Combat3DRig
      ): SimBot => {
        const passives = resolveRobotPassives(comps as PlacedComponent[], chassisType);
        return {
        name,
        x,
        y,
        vx: 0,
        vy: 0,
        angle,
        angularVel: 0,
        hp: 100,
        energy: 100,
        maxEnergy: Math.max(100, batt),
        score: 0,
        speedStat: speed,
        accelStat: accel,
        durabilityStat: dur,
        stabilityStat: stab,
        weightStat: weight,
        sensorRange,
        hasFrontArmor: comps.some((c) =>
          ['add_armor_plate', 'add_plasma_shield', 'add_hydraulic_ram', 'add_reactive_thorns', 'sensor_touch'].includes(c.componentId)
        ),
        hasFlag: false,
        ability,
        weapon,
        secondaryWeapon,
        abilityCooldownSec: 0,
        abilityActiveSec: 0,
        strikeCooldownSec: 0,
        secondaryStrikeCooldownSec: 0,
        contactSawCooldownSec: 0,
        pistonAnimSec: 0,
        sawCooldownSec: 0,
        flipperCooldownSec: 0,
        wallSlamCooldownSec: 0,
        burnSec: 0,
        empSlowSec: 0,
        frostSlowSec: 0,
        lastDamagedSec: 10,
        passives,
        energyRegenMult: passives.energyRegenMult,
        solarEnergyPerSec: passives.solarEnergyPerSec,
        strafeMult: passives.strafeMult,
        boostSpeedMult: passives.boostSpeedMult,
        wallSlamMult: passives.wallSlamMult,
        knockbackLockSec: 0,
        parryWindowSec: 0,
        overchargeSec: 0,
        hitFlashSec: 0,
        hitTiltX: 0,
        hitTiltZ: 0,
        comboCount: 0,
        comboTimerSec: 0,
        phaseTwoTriggered: false,
        telegraphSec: 0,
        debrisStage: 0,
        airY: 0,
        airVy: 0,
        flipSpinSec: 0,
        flippedSec: 0,
        meteorSlamPending: false,
        overloadChargeSec: 0,
        cycloneSec: 0,
        brownout: false,
        boosting: false,
        lastThrottle: 0,
        lastTurn: 0,
        rig,
      };
      };

      const modeSpawns = getSpawnsForMode(mode);
      const applyRange = (w: WeaponSpec, comps: { componentId: string }[], cType: string): WeaponSpec => {
        const mult = resolveRobotPassives(comps as PlacedComponent[], cType).weaponRangeMult;
        return mult !== 1.0 ? { ...w, rangePx: Math.round(w.rangePx * mult) } : w;
      };
      const p1 = makeSimBot(
        playerRobot.name,
        modeSpawns.p1.x,
        modeSpawns.p1.y,
        modeSpawns.p1.angle,
        playerRobot.stats.speed,
        playerRobot.stats.acceleration || playerRobot.stats.speed,
        playerRobot.stats.durability,
        playerRobot.stats.stability,
        playerRobot.stats.weight || 15,
        playerRobot.stats.batteryCapacity || 180,
        playerRobot.stats.sensorRange || 140,
        playerRobot.components || [],
        playerRobot.chassisType,
        p1Ability,
        applyRange(p1Weapon, playerRobot.components || [], playerRobot.chassisType),
        p1Loadout.secondary ? applyRange(p1Loadout.secondary, playerRobot.components || [], playerRobot.chassisType) : null,
        p1Rig
      );

      const p2 = makeSimBot(
        opponent?.name || 'Rival AI',
        modeSpawns.p2.x,
        modeSpawns.p2.y,
        modeSpawns.p2.angle,
        oppDesign?.stats.speed ?? opponent?.speed ?? 58,
        oppDesign?.stats.acceleration ?? opponent?.speed ?? 58,
        oppDesign?.stats.durability ?? opponent?.durability ?? 45,
        oppDesign?.stats.stability ?? opponent?.stability ?? 45,
        oppDesign?.stats.weight ?? opponent?.weight ?? 15,
        oppDesign?.stats.batteryCapacity ?? opponent?.batteryCapacity ?? 200,
        oppDesign?.stats.sensorRange ?? opponent?.sensorRange ?? 180,
        oppSpec.components || [],
        oppSpec.chassisType,
        p2Ability,
        applyRange(p2Weapon, oppSpec.components || [], oppSpec.chassisType),
        p2Loadout.secondary ? applyRange(p2Loadout.secondary, oppSpec.components || [], oppSpec.chassisType) : null,
        p2Rig
      );

      let p1Interp: SafeRobotInterpreter;
      let p2Interp: SafeRobotInterpreter | undefined;
      let running = false;
      let concluding = false;
      let finished = false;
      let elapsedSec = 0;
      const timeLimitSec =
        typeof propsTimeLimitSec === 'number' && propsTimeLimitSec > 0 ? propsTimeLimitSec : ARENA_TIME_LIMIT_SEC;
      const p2MaxHp = Math.max(40, Math.min(300, Math.round(opponent?.maxHp ?? 100)));
      const aiDamageMult = Math.max(0.25, Math.min(2.0, opponent?.damageMult ?? 1.0));
      const aiCooldownMult = Math.max(0.5, Math.min(3.0, opponent?.cooldownMult ?? 1.0));
      const aiAimErrorDeg = Math.max(0, Math.min(35, opponent?.aimErrorDeg ?? 0));
      const aiAbilityChance = Math.max(0, Math.min(1, opponent?.abilityChance ?? 1.0));
      p2.hp = p2MaxHp;
      let currentSumoRadius = SUMO_INITIAL_RADIUS;
      let suddenDeath = false;
      let collisionCooldown = 0;
      let flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
      let repairCratePos: { x: number; y: number } | null = null;
      let nextCrateTimer = 10;
      let hudTimer = 0;
      let smokeTimer = 0;
      let replayTimer = 0;
      let jumbotronTimer = 0;
      let replayFrames: BattleReplayFrame[] = [];
      let battleLogs: string[] = [];
      let aiStrafeDir = 1;
      let aiStrafeTimer = 0;
      let liveBannerText: string | null = null;
      let liveBannerTimer = 0;
      const aiStyle = opponent?.aiStyle || (opponent?.name.includes('Omega') ? 'boss' : 'skirmisher');
      const isBossFight = aiStyle === 'boss';

      // --- Level 11 Final Boss Encounter State & 3D Entities ---
      let bossPhase: 1 | 2 | 3 = 1;
      let bossPhase2Triggered = false;
      let bossPhase3Triggered = false;
      let bossShieldActive = false;
      let bossStaggerSec = 0;
      let bossIntroSec = 0;
      let bossCorePulseTimer = 13;
      let bossCoreTelegraphSec = 0;
      let bossOverchargeTimer = 11;
      let bossLaserTelegraphSec = 0;
      let bossVictoryBurstTimer = 0;

      interface BossPylon {
        x: number;
        y: number;
        hp: number;
        maxHp: number;
        active: boolean;
        group: THREE.Group;
        crystal: THREE.Mesh;
      }

      const bossShieldDome = isBossFight
        ? new THREE.Mesh(
            new THREE.IcosahedronGeometry(3.2, 2),
            new THREE.MeshBasicMaterial({
              color: 0xa855f7,
              transparent: true,
              opacity: 0.2,
              wireframe: false,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          )
        : null;
      if (bossShieldDome) {
        bossShieldDome.position.y = 1.65;
        bossShieldDome.visible = false;
        p2.rig.root.add(bossShieldDome);
      }

      const bossLaserLine = isBossFight
        ? new THREE.Mesh(
            new THREE.BoxGeometry(18, 0.06, 0.08),
            new THREE.MeshBasicMaterial({
              color: 0xef4444,
              transparent: true,
              opacity: 0.85,
              depthWrite: false,
            })
          )
        : null;
      if (bossLaserLine) {
        bossLaserLine.visible = false;
        scene.add(bossLaserLine);
      }

      const bossCoreRing = isBossFight
        ? new THREE.Mesh(
            new THREE.RingGeometry(0.8, 1.15, 48),
            new THREE.MeshBasicMaterial({
              color: 0xc084fc,
              transparent: true,
              opacity: 0,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          )
        : null;
      if (bossCoreRing) {
        bossCoreRing.rotation.x = -Math.PI / 2;
        bossCoreRing.position.y = 0.08;
        bossCoreRing.visible = false;
        scene.add(bossCoreRing);
      }

      const bossPylons: BossPylon[] = [];
      if (isBossFight) {
        const pylonCoords: Array<[number, number]> = [
          [ARENA_CENTER_X - 240, ARENA_CENTER_Y - 125],
          [ARENA_CENTER_X + 240, ARENA_CENTER_Y - 125],
          [ARENA_CENTER_X, ARENA_CENTER_Y + 150],
        ];
        pylonCoords.forEach(([px, py]) => {
          const g = new THREE.Group();
          const base = new THREE.Mesh(
            new THREE.CylinderGeometry(0.68, 0.82, 0.35, 8),
            new THREE.MeshStandardMaterial({ color: 0x1e1b2e, metalness: 0.75, roughness: 0.3 })
          );
          base.position.y = 0.17;
          const crystal = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.55, 0),
            new THREE.MeshStandardMaterial({
              color: 0xc084fc,
              emissive: 0xa855f7,
              emissiveIntensity: 1.5,
              metalness: 0.3,
              roughness: 0.15,
            })
          );
          crystal.position.y = 1.25;
          g.add(base, crystal);
          g.position.set(toWorldX(px), 0, toWorldZ(py));
          g.visible = false;
          scene.add(g);
          bossPylons.push({ x: px, y: py, hp: 32, maxHp: 32, active: false, group: g, crystal });
        });
      }

      let bossCellPos: { x: number; y: number } | null = null;
      const bossCellMesh = isBossFight
        ? new THREE.Mesh(
            new THREE.OctahedronGeometry(0.42, 0),
            new THREE.MeshStandardMaterial({
              color: 0x34d399,
              emissive: 0x10b981,
              emissiveIntensity: 1.4,
              metalness: 0.25,
              roughness: 0.2,
            })
          )
        : null;
      if (bossCellMesh) {
        bossCellMesh.visible = false;
        scene.add(bossCellMesh);
      }

      const resetBossState = () => {
        bossPhase = 1;
        bossPhase2Triggered = false;
        bossPhase3Triggered = false;
        bossShieldActive = false;
        bossStaggerSec = 0;
        bossIntroSec = 0;
        bossCorePulseTimer = 13;
        bossCoreTelegraphSec = 0;
        bossOverchargeTimer = 11;
        bossLaserTelegraphSec = 0;
        bossVictoryBurstTimer = 0;
        bossCellPos = null;
        if (bossShieldDome) bossShieldDome.visible = false;
        if (bossLaserLine) bossLaserLine.visible = false;
        if (bossCoreRing) bossCoreRing.visible = false;
        if (bossCellMesh) bossCellMesh.visible = false;
        bossPylons.forEach((py) => {
          py.active = false;
          py.hp = py.maxHp;
          py.group.visible = false;
        });
      };

      const pushBanner = (msg: string, dur = 1.8) => {
        liveBannerText = msg;
        liveBannerTimer = dur;
      };
      const applyGauntletBuffToP1 = () => {
        const buff = gauntletBuffRef.current;
        if (!buff) return;
        if (buff === 'overclock') p1.passives = { ...p1.passives, cooldownMult: Math.max(0.55, p1.passives.cooldownMult * 0.85) };
        else if (buff === 'armor') p1.durabilityStat = Math.min(100, p1.durabilityStat + 12);
        else if (buff === 'surge') {
          p1.overchargeSec = 4.0;
          p1.energyRegenMult = p1.passives.energyRegenMult + 0.25;
        }
      };
      applyGauntletBuffToP1();

      const buildStatusTags = (b: SimBot): string[] => {
        const tags: string[] = [];
        if (isBossFight && b === p2) {
          tags.push(`PHASE ${bossPhase}`);
          if (bossShieldActive) tags.push('PYLON SHIELD');
          if (bossStaggerSec > 0) tags.push('STAGGERED');
        } else if (b.phaseTwoTriggered) {
          tags.push('PHASE 2');
        }
        if (b.overchargeSec > 0) tags.push('OVERCHARGE');
        if (b.comboCount >= 3) tags.push(`MOMENTUM x${b.comboCount}`);
        if (b.abilityActiveSec > 0 && b.ability.type === 'kinetic_brace') tags.push('SHIELD');
        if (b.flippedSec > 0) tags.push('FLIPPED');
        if (b.airY > 0.25) tags.push('AIRBORNE');
        if (b.overloadChargeSec > 0) tags.push('OVERLOAD');
        if (b.cycloneSec > 0) tags.push('CYCLONE');
        if (b.frostSlowSec > 0) tags.push('FROST');
        if (b.burnSec > 0) tags.push('BURN');
        if (b.empSlowSec > 0) tags.push('EMP');
        return tags;
      };

      const telemetry: BattleTelemetry = {
        damageDealt: 0,
        damageTaken: 0,
        collisions: 0,
        abilitiesUsed: 0,
        peakSpeed: 0,
        zoneControlSec: 0,
        energyEfficiency: 100,
      };

      const logMsg = (msg: string) => {
        battleLogs.push(msg);
        if (battleLogs.length > 30) battleLogs.shift();
        callbacksRef.current.onLog?.(msg);
      };

      const emitHud = () => {
        const dEnemy = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const bearingEnemy = relativeBearingDeg(p1.x, p1.y, p1.angle, p2.x, p2.y);
        const losBlocked = segmentBlockedByPillar(p1.x, p1.y, p2.x, p2.y, pillars, 2).blocked;
        callbacksRef.current.onHud?.({
          running,
          elapsedSec,
          timeLimitSec,
          playerHp: Math.round(p1.hp),
          opponentHp: Math.round((p2.hp / p2MaxHp) * 100),
          playerEnergy: Math.round(p1.energy),
          opponentEnergy: Math.round(p2.energy),
          playerScore: Math.round(p1.score),
          opponentScore: Math.round(p2.score),
          playerAbilityLabel: p1.ability.label,
          playerAbilityType: p1.ability.type,
          playerAbilityCooldownSec: Number(p1.abilityCooldownSec.toFixed(1)),
          playerAbilityMaxCooldownSec: p1.ability.cooldownSec,
          playerAbilityActive: p1.abilityActiveSec > 0,
          playerWeaponLabel: p1.weapon.label,
          playerWeaponType: p1.weapon.type,
          playerStrikeCooldownSec: Number(p1.strikeCooldownSec.toFixed(1)),
          playerStrikeMaxCooldownSec: p1.weapon.cooldownSec,
          playerSecondaryWeaponLabel: p1.secondaryWeapon?.label,
          playerSecondaryWeaponType: p1.secondaryWeapon?.type,
          playerSecondaryStrikeCooldownSec: p1.secondaryWeapon ? Number(p1.secondaryStrikeCooldownSec.toFixed(1)) : 0,
          playerSecondaryMaxCooldownSec: p1.secondaryWeapon?.cooldownSec ?? 0,
          playerBoosting: p1.boosting,
          playerBrownout: p1.brownout,
          playerStatus: buildStatusTags(p1),
          opponentStatus: buildStatusTags(p2),
          playerCombo: p1.comboCount,
          liveBanner: liveBannerTimer > 0 ? liveBannerText : null,
          suddenDeath,
          enemyDistancePx: Math.round(dEnemy),
          enemyAngleDeg: Math.round(bearingEnemy),
          losBlocked,
          ...(isBossFight
            ? {
                bossPhase,
                bossShieldActive,
                bossPylonsRemaining: bossPylons.filter((py) => py.active).length,
                bossPylonsTotal: bossPylons.length,
                bossStaggerSec: Number(bossStaggerSec.toFixed(1)),
                bossIntroSec: Number(bossIntroSec.toFixed(2)),
              }
            : {}),
        });
      };

      const fallbackProgram = {
        version: 1,
        onStart: [{ id: 'f', type: 'FOREVER' as const, body: [{ id: 'm', type: 'MOVE_FORWARD' as const, speed: 80 }] }],
        onObstacle: [],
        onLowBattery: [],
        variables: [],
        blockCount: 2,
      };

      const resetLocalBattle = () => {
        running = false;
        concluding = false;
        finished = false;
        elapsedSec = 0;
        currentSumoRadius = SUMO_INITIAL_RADIUS;
        suddenDeath = false;
        if (isBossFight) resetBossState();
        flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
        repairCratePos = null;
        crateGroup.visible = false;
        nextCrateTimer = 10;
        replayFrames = [];
        replayTimer = 0;
        battleLogs = [];
        for (const lb of laserBolts) {
          scene.remove(lb.mesh);
          disposeObject(lb.mesh);
          if (lb.targetRingMesh) {
            scene.remove(lb.targetRingMesh);
            disposeObject(lb.targetRingMesh);
          }
        }
        laserBolts.length = 0;
        liveBannerText = null;
        liveBannerTimer = 0;
        applyGauntletBuffToP1();
        vfx.clearTransient();
        hitStopSec = 0;
        koSlowMoTimer = 0;
        koFocusBot = null;
        crateKind = 'repair';
        crateMat.color.setHex(0x064e3b);
        crateMat.emissive.setHex(0x22c55e);
        for (const pv of pulverizers) {
          pv.timer = 0;
          pv.armingSec = 0;
          pv.cooldownSec = 0;
          pv.ringMat.color.setHex(0xf59e0b);
          pv.ringMat.opacity = 0.72;
        }

        Object.assign(telemetry, {
          damageDealt: 0,
          damageTaken: 0,
          collisions: 0,
          abilitiesUsed: 0,
          peakSpeed: 0,
          zoneControlSec: 0,
          energyEfficiency: 100,
        });

        if (sumoDisc) sumoDisc.scale.set(1, 1, 1);
        if (sumoRingMesh) sumoRingMesh.scale.set(1, 1, 1);
        if (suddenDeathWall) (suddenDeathWall.material as THREE.MeshBasicMaterial).opacity = 0;
        if (flagMesh) flagMesh.position.set(0, 0.7, 0);
        clearAbilityHazards();

        localEnvBarriers = getEnvBreakableBarriers(themeRef.current, mode, effectiveLayout).map((b) => ({
          id: b.id,
          x: b.x,
          y: b.y,
          r: b.r,
          hp: b.maxHp,
          maxHp: b.maxHp,
          kind: b.kind,
        }));
        localEnvPlates = getEnvPressurePlates(themeRef.current, mode).map((p) => ({
          id: p.id,
          x: p.x,
          y: p.y,
          r: p.r,
          armingSec: 0,
          cooldownSec: 0,
        }));
        for (const [id, bm] of barrierMeshes.entries()) {
          bm.group.visible = bm.kind === (themeRef.current === 'cryo_vault' ? 'cryo_crystal' : 'sandstone_ruin');
          bm.core.scale.setScalar(1);
        }

        const resetSpawns = getSpawnsForMode(mode);
        [
          { b: p1, ...resetSpawns.p1 },
          { b: p2, ...resetSpawns.p2 },
        ].forEach(({ b, x, y, angle }) => {
          b.x = x;
          b.y = y;
          b.vx = 0;
          b.vy = 0;
          b.angle = angle;
          b.angularVel = 0;
          b.hp = b === p2 ? p2MaxHp : 100;
          b.energy = 100;
          b.score = 0;
          b.hasFlag = false;
          b.abilityCooldownSec = 0;
          b.abilityActiveSec = 0;
          b.strikeCooldownSec = 0;
          b.secondaryStrikeCooldownSec = 0;
          b.contactSawCooldownSec = 0;
          b.pistonAnimSec = 0;
          b.sawCooldownSec = 0;
          b.flipperCooldownSec = 0;
          b.wallSlamCooldownSec = 0;
          b.burnSec = 0;
          b.empSlowSec = 0;
          b.frostSlowSec = 0;
          b.lastDamagedSec = 10;
          b.knockbackLockSec = 0;
          b.parryWindowSec = 0;
          b.overchargeSec = 0;
          b.hitFlashSec = 0;
          b.hitTiltX = 0;
          b.hitTiltZ = 0;
          b.comboCount = 0;
          b.comboTimerSec = 0;
          b.phaseTwoTriggered = false;
          b.telegraphSec = 0;
          b.debrisStage = 0;
          b.airY = 0;
          b.airVy = 0;
          b.flipSpinSec = 0;
          b.flippedSec = 0;
          b.meteorSlamPending = false;
          b.overloadChargeSec = 0;
          b.cycloneSec = 0;
          b.brownout = false;
          b.boosting = false;
          b.rig.root.visible = true;
          b.rig.hullMat.color.copy(b.rig.baseHullColor);
          b.rig.hullMat.emissive.setHex(0x000000);
          b.rig.hullMat.emissiveIntensity = 0;
          for (const part of b.rig.debrisParts) {
            part.visible = true;
            if (part.userData.origPos) part.position.copy(part.userData.origPos);
            if (part.userData.origRot) part.rotation.copy(part.userData.origRot);
          }
          b.rig.root.position.set(toWorldX(x), 0, toWorldZ(y));
          b.rig.root.rotation.y = arenaAngleToThreeY(angle);
          b.rig.bodyTilt.rotation.set(0, 0, 0);
          b.rig.bodyTilt.position.set(0, 0, 0);
          b.rig.shieldBubble.scale.setScalar(1.0);
          b.rig.shieldBubble.rotation.set(0, 0, 0);
          b.rig.auraRing.scale.setScalar(1.0);
        });

        p1Interp = new SafeRobotInterpreter(playerProgramRef.current || fallbackProgram);
        p2Interp = oppProgramRef.current ? new SafeRobotInterpreter(oppProgramRef.current) : undefined;
        stadium.updateJumbotron({
          ...jumbotronNamesRef.current,
          p1Hp: 100,
          p2Hp: 100,
          p1Score: 0,
          p2Score: 0,
          remainingSec: timeLimitSec,
          suddenDeath: false,
        });
        emitHud();
      };

      const checkDebrisDrop = (bot: SimBot) => {
        if (bot.hp <= 70 && bot.debrisStage < 1) {
          bot.debrisStage = 1;
          const part = bot.rig.debrisParts[0];
          if (part && part.visible) vfx.detachArmorPart(part);
        }
        if (bot.hp <= 40 && bot.debrisStage < 2) {
          bot.debrisStage = 2;
          for (let k = 1; k < Math.min(3, bot.rig.debrisParts.length); k++) {
            const part = bot.rig.debrisParts[k];
            if (part && part.visible) vfx.detachArmorPart(part);
          }
        }
      };

      const applyWeaponDamage = (
        rawDamage: number,
        target: SimBot,
        actor: SimBot,
        isPlayer: boolean,
        armorPiercePct = 0,
        shieldBreakMult = 1,
        isEnergyDamage = false
      ) => {
        if (target.ability.type === 'kinetic_brace' && target.parryWindowSec > 0) {
          const pushDx = actor.x - target.x;
          const pushDy = actor.y - target.y;
          const pDist = Math.max(1, Math.hypot(pushDx, pushDy));
          actor.vx = (pushDx / pDist) * 330;
          actor.vy = (pushDy / pDist) * 330;
          actor.knockbackLockSec = Math.max(actor.knockbackLockSec, 0.3);
          actor.angularVel += 180;
          target.energy = Math.min(100, target.energy + 25);
          target.score += 45;
          target.hitFlashSec = 0.14;
          hitStopSec = Math.max(hitStopSec, 0.048);
          soundEngine.playParry();
          vfx.spawnShockwave(toWorldX(target.x), toWorldZ(target.y), 0x38bdf8, 4.5);
          vfx.spawnSparks(toWorldX((actor.x + target.x) * 0.5), 0.42, toWorldZ((actor.y + target.y) * 0.5), 0x38bdf8, 18);
          vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), 'PARRIED!', '#38BDF8');
          pushBanner(`${target.name.toUpperCase()} PARRIED!`, 1.5);
          target.comboCount = Math.max(3, target.comboCount + 1);
          target.comboTimerSec = 4.0;
          logMsg(`${target.name} PARRIED ${actor.name}!`);
          return 0;
        }

        const hitDist = Math.hypot(target.x - actor.x, target.y - actor.y);
        const hitBearing = Math.abs(relativeBearingDeg(target.x, target.y, target.angle, actor.x, actor.y));
        let dirMult = hitBearing > 115 ? 1.35 : hitBearing >= 60 ? 1.15 : 1.0;
        if (dirMult > 1.0 && actor.passives.critBonusMult > 1.0) dirMult *= actor.passives.critBonusMult;
        if (hitDist <= 180 && actor.passives.closeRangeDamageMult > 1.0) dirMult *= actor.passives.closeRangeDamageMult;

        const effectivePierce = Math.min(0.9, armorPiercePct + actor.passives.armorPierceBonus);
        const armorFactor = 1 - target.durabilityStat * 0.004 * (1 - effectivePierce);
        let dmg = rawDamage * dirMult * armorFactor * (isPlayer ? 1.0 : aiDamageMult);
        if (isEnergyDamage && target.passives.energyDamageTakenMult < 1.0) dmg *= target.passives.energyDamageTakenMult;
        if (target.ability.type === 'kinetic_brace' && target.abilityActiveSec > 0) {
          dmg *= Math.min(0.9, 0.5 * shieldBreakMult);
        }
        if (isBossFight && target === p2) {
          if (bossShieldActive) {
            dmg *= 0.3;
            vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y) - 0.85, 'SHIELDED!', '#C084FC');
          } else if (bossStaggerSec > 0) {
            dmg *= 1.5;
            vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y) - 0.85, 'STAGGER +50%!', '#FACC15');
          }
        }
        dmg = Math.max(4, dmg);
        target.hp = Math.max(0, target.hp - dmg);
        target.lastDamagedSec = 0;
        target.hitFlashSec = 0.11;
        // Combo & Momentum tracking
        actor.comboCount += 1;
        actor.comboTimerSec = 3.5;
        if (isPlayer && actor.comboCount === 3) {
          pushBanner('MOMENTUM ACTIVE! (+20% ENERGY)', 1.8);
          vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y) - 0.5, 'MOMENTUM!', '#6CE99E');
        } else if (isPlayer && actor.comboCount >= 5 && actor.comboCount % 2 === 1) {
          pushBanner(`UNSTOPPABLE x${actor.comboCount}!`, 1.5);
        }
        // Passive Vortex Energy Siphon: restore energy on every landed weapon hit
        if (actor.passives.siphonEnergyPerHit > 0) {
          actor.energy = Math.min(100, actor.energy + actor.passives.siphonEnergyPerHit);
        }
        const hRad = Math.atan2(target.y - actor.y, target.x - actor.x);
        const relAng = hRad - (target.angle * Math.PI) / 180;
        target.hitTiltX = Math.cos(relAng) * 0.22;
        target.hitTiltZ = Math.sin(relAng) * 0.22;

        if (dirMult >= 1.3) {
          soundEngine.playCrit();
          vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y) - 0.35, `REAR CRIT x1.35!`, '#FACC15');
        } else if (dirMult >= 1.15) {
          vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y) - 0.35, `FLANK x1.15`, '#38BDF8');
        }

        checkDebrisDrop(target);
        if (dmg >= 14) hitStopSec = Math.max(hitStopSec, 0.042);

        actor.score += Math.round(dmg * 3);
        if (isPlayer) telemetry.damageDealt += Math.round(dmg);
        else telemetry.damageTaken += Math.round(dmg);
        return dmg;
      };

      const executeWeaponAttack = (
        actor: SimBot,
        target: SimBot,
        wSpec: WeaponSpec,
        isPlayer: boolean,
        isSecondary: boolean
      ) => {
        const cd = isSecondary ? actor.secondaryStrikeCooldownSec : actor.strikeCooldownSec;
        if (cd > 0) return false;
        const effectiveCost = actor.overchargeSec > 0 ? 0 : wSpec.energyCost;
        if (actor.energy < effectiveCost) {
          if (isPlayer) vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y), 'LOW ENERGY', '#F87171');
          return false;
        }
        const coolFactor = (actor.overchargeSec > 0 ? 0.65 : 1.0) * actor.passives.cooldownMult * (isPlayer ? 1.0 : aiCooldownMult);
        if (isSecondary) actor.secondaryStrikeCooldownSec = wSpec.cooldownSec * coolFactor;
        else actor.strikeCooldownSec = wSpec.cooldownSec * coolFactor;
        actor.pistonAnimSec = 0.24;
        actor.energy = Math.max(0, actor.energy - effectiveCost);
        const rad = (actor.angle * Math.PI) / 180;

        // Allow every player weapon attack to damage nearby/aimed Boss Energy Pylons in Phase 2
        if (isPlayer && isBossFight && bossShieldActive) {
          bossPylons.forEach((py) => {
            if (!py.active) return;
            const dPy = Math.hypot(py.x - actor.x, py.y - actor.y);
            const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, py.x, py.y));
            if (dPy <= Math.max(220, wSpec.rangePx) && bearing <= 45) {
              py.hp -= Math.max(14, wSpec.baseDamage * 0.9);
              vfx.spawnSparks(toWorldX(py.x), toWorldZ(py.y), 0x38bdf8, 5);
            }
          });
        }

        if (wSpec.recoilSpeed) {
          const massScale = 18 / Math.max(15, actor.weightStat);
          actor.vx -= Math.cos(rad) * wSpec.recoilSpeed * massScale;
          actor.vy -= Math.sin(rad) * wSpec.recoilSpeed * massScale;
        }

        if (wSpec.type === 'railgun_slug') {
          soundEngine.playLaser();
          const maxRay = wSpec.rangePx;
          const startX = actor.x + Math.cos(rad) * 28;
          const startY = actor.y + Math.sin(rad) * 28;
          const rayEndX = actor.x + Math.cos(rad) * maxRay;
          const rayEndY = actor.y + Math.sin(rad) * maxRay;
          const los = segmentBlockedByPillar(startX, startY, rayEndX, rayEndY, pillars, 2);
          const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
          const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
          const targetBlocked = segmentBlockedByPillar(startX, startY, target.x, target.y, pillars, 2);
          const hitEnemy = dist <= maxRay && bearing <= 11 && !targetBlocked.blocked;
          const endX = hitEnemy ? target.x : los.hitX;
          const endY = hitEnemy ? target.y : los.hitY;

          vfx.spawnBeam(toWorldX(startX), toWorldZ(startY), toWorldX(endX), toWorldZ(endY), 0xe879f9, 0.11, 0.28);
          vfx.spawnSparks(toWorldX(startX), 0.4, toWorldZ(startY), 0xe879f9, 10);
          vfx.shakeIntensity = Math.max(vfx.shakeIntensity, 0.2);

          if (hitEnemy) {
            const dmg = applyWeaponDamage(
              wSpec.baseDamage,
              target,
              actor,
              isPlayer,
              wSpec.armorPiercePct ?? 0.65,
              wSpec.shieldBreakMult ?? 1.5,
              true
            );
            target.vx += Math.cos(rad) * 260 * wSpec.knockbackMult * target.passives.knockbackResist;
            target.vy += Math.sin(rad) * 260 * wSpec.knockbackMult * target.passives.knockbackResist;
            target.knockbackLockSec = Math.max(target.knockbackLockSec, 0.18);
            soundEngine.playCollision();
            vfx.spawnSparks(toWorldX(target.x), 0.42, toWorldZ(target.y), 0xe879f9, 18);
            if (dmg > 0) {
              vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), `RAIL PIERCE -${Math.round(dmg)}`, '#E879F9');
              logMsg(`${actor.name} landed Railgun Pierce (-${Math.round(dmg)})`);
            }
          } else if (los.blocked) {
            vfx.spawnSparks(toWorldX(los.hitX), 0.42, toWorldZ(los.hitY), 0xe879f9, 10);
          }
          return true;
        }

        if (wSpec.type === 'plasma_laser' || wSpec.type === 'missile_salvo') {
          soundEngine.playLaser();
          const isMissile = wSpec.type === 'missile_salvo';
          const speed = isMissile ? 440 : 620;
          const colorHex = isMissile ? 0xfb7185 : 0x38bdf8;
          const label = isMissile ? 'MISSILE' : 'PLASMA';
          const perpX = -Math.sin(rad);
          const perpY = Math.cos(rad);
          const shots = isMissile
            ? [
                { aDeg: actor.angle - 12, latOffset: -7 },
                { aDeg: actor.angle + 12, latOffset: 7 },
              ]
            : [
                { aDeg: actor.angle, latOffset: -10 },
                { aDeg: actor.angle, latOffset: 10 },
              ];

          for (const shot of shots) {
            const bRad = (shot.aDeg * Math.PI) / 180;
            const bx = actor.x + Math.cos(rad) * 28 + perpX * shot.latOffset;
            const by = actor.y + Math.sin(rad) * 28 + perpY * shot.latOffset;
            const bolt = createProjectileMesh(isMissile ? 'missile' : 'plasma', shot.aDeg);
            bolt.position.set(toWorldX(bx), 0.4, toWorldZ(by));
            scene.add(bolt);
            laserBolts.push({
              owner: isPlayer ? 'p1' : 'p2',
              x: bx,
              y: by,
              vx: Math.cos(bRad) * speed,
              vy: Math.sin(bRad) * speed,
              damage: isMissile ? wSpec.baseDamage : Math.round(wSpec.baseDamage * 0.56),
              knockbackMult: isMissile ? wSpec.knockbackMult : 0.35,
              armorPiercePct: wSpec.armorPiercePct ?? 0,
              shieldBreakMult: wSpec.shieldBreakMult ?? 1,
              isHoming: isMissile,
              splashRadius: isMissile ? 56 : undefined,
              colorHex,
              label,
              life: isMissile ? 1.95 : 1.35,
              mesh: bolt,
            });
          }
          return true;
        }

        if (wSpec.type === 'arc_emitter') {
          soundEngine.playEmp();
          const startX = actor.x + Math.cos(rad) * 28;
          const startY = actor.y + Math.sin(rad) * 28;
          const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
          const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
          const los = segmentBlockedByPillar(startX, startY, target.x, target.y, pillars, 2);
          const hitArc = dist <= wSpec.rangePx && bearing <= 64 && !los.blocked;
          const endX = hitArc ? target.x : actor.x + Math.cos(rad) * wSpec.rangePx;
          const endY = hitArc ? target.y : actor.y + Math.sin(rad) * wSpec.rangePx;
          vfx.spawnBeam(toWorldX(startX), toWorldZ(startY), toWorldX(endX), toWorldZ(endY), 0x22d3ee, 0.12, 0.26);
          vfx.spawnSparks(toWorldX(actor.x + Math.cos(rad) * 34), 0.38, toWorldZ(actor.y + Math.sin(rad) * 34), 0x22d3ee, 16);
          if (hitArc) {
            const dmg = applyWeaponDamage(wSpec.baseDamage, target, actor, isPlayer, 0.25, wSpec.shieldBreakMult ?? 1.25, true);
            target.empSlowSec = Math.max(target.empSlowSec, 1.5);
            target.energy = Math.max(0, target.energy - 14);
            target.vx *= 0.35;
            target.vy *= 0.35;
            vfx.spawnSparks(toWorldX(target.x), 0.42, toWorldZ(target.y), 0x22d3ee, 14);
            if (dmg > 0) vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), `ARC EMP -${Math.round(dmg)}`, '#22D3EE');
          }
          return true;
        }

        if (wSpec.type === 'seismic_hammer') {
          soundEngine.playCollision();
          vfx.shakeIntensity = 0.35;
          vfx.spawnShockwave(toWorldX(actor.x + Math.cos(rad) * 30), toWorldZ(actor.y + Math.sin(rad) * 30), 0xf59e0b, 7.6);
          vfx.spawnSparks(toWorldX(actor.x + Math.cos(rad) * 34), 0.32, toWorldZ(actor.y + Math.sin(rad) * 34), 0xf59e0b, 18);
          const dx = target.x - actor.x;
          const dy = target.y - actor.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= wSpec.rangePx) {
            const frontBonus = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y)) <= 55 ? 1.18 : 1;
            const dmg = applyWeaponDamage(
              (wSpec.baseDamage + actor.weightStat * 0.22) * frontBonus,
              target,
              actor,
              isPlayer,
              0.15,
              1
            );
            const nx = dx / Math.max(1, dist);
            const ny = dy / Math.max(1, dist);
            const massScale = 22 / Math.max(14, target.weightStat);
            target.vx = nx * 360 * wSpec.knockbackMult * massScale;
            target.vy = ny * 360 * wSpec.knockbackMult * massScale;
            target.knockbackLockSec = 0.32;
            target.angularVel += (Math.random() > 0.5 ? 1 : -1) * 260;
            if (dmg > 0) vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), `SMASH -${Math.round(dmg)}`, '#F59E0B');
          }
          return true;
        }

        if (wSpec.type === 'flame_sweep') {
          soundEngine.playFlame();
          vfx.spawnFlameCone(actor.x, actor.y, actor.angle);
          vfx.spawnSparks(toWorldX(actor.x + Math.cos(rad) * 32), 0.35, toWorldZ(actor.y + Math.sin(rad) * 32), 0xf97316, 16);
          const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
          const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
          const los = segmentBlockedByPillar(actor.x, actor.y, target.x, target.y, pillars, 2);
          if (dist <= wSpec.rangePx && bearing <= 55 && !los.blocked) {
            const dmg = applyWeaponDamage(wSpec.baseDamage, target, actor, isPlayer, 0.2, 0.9, true);
            target.burnSec = 3.5;
            target.energy = Math.max(0, target.energy - 8);
            if (dmg > 0) vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), `BURN -${Math.round(dmg)}`, '#F97316');
          }
          return true;
        }

        if (wSpec.type === 'cryo_beam') {
          soundEngine.playLaser();
          const startX = actor.x + Math.cos(rad) * 28;
          const startY = actor.y + Math.sin(rad) * 28;
          const rayEndX = actor.x + Math.cos(rad) * wSpec.rangePx;
          const rayEndY = actor.y + Math.sin(rad) * wSpec.rangePx;
          const los = segmentBlockedByPillar(startX, startY, rayEndX, rayEndY, pillars, 2);
          const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
          const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
          const targetBlocked = segmentBlockedByPillar(startX, startY, target.x, target.y, pillars, 2);
          const hitCryo = dist <= wSpec.rangePx && bearing <= 26 && !targetBlocked.blocked;
          const endX = hitCryo ? target.x : los.hitX;
          const endY = hitCryo ? target.y : los.hitY;
          vfx.spawnBeam(toWorldX(startX), toWorldZ(startY), toWorldX(endX), toWorldZ(endY), 0x7dd3fc, 0.14, 0.34);
          vfx.spawnSparks(toWorldX(startX), 0.38, toWorldZ(startY), 0x7dd3fc, 12);
          if (hitCryo) {
            const dmg = applyWeaponDamage(wSpec.baseDamage, target, actor, isPlayer, 0.25, wSpec.shieldBreakMult ?? 1.4, true);
            target.frostSlowSec = Math.max(target.frostSlowSec, 2.6);
            target.burnSec = 0;
            target.boosting = false;
            vfx.spawnSparks(toWorldX(target.x), 0.42, toWorldZ(target.y), 0xbae6fd, 16);
            if (dmg > 0) vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), `FROZEN -${Math.round(dmg)}`, '#7DD3FC');
          }
          return true;
        }

        if (wSpec.type === 'scatter_flak') {
          soundEngine.playCollision();
          vfx.shakeIntensity = Math.max(vfx.shakeIntensity, 0.18);
          vfx.spawnSparks(toWorldX(actor.x + Math.cos(rad) * 32), 0.38, toWorldZ(actor.y + Math.sin(rad) * 32), 0xfdba74, 14);
          [-20, -10, 0, 10, 20].forEach((spreadDeg) => {
            const aDeg = actor.angle + spreadDeg;
            const bRad = (aDeg * Math.PI) / 180;
            const bx = actor.x + Math.cos(rad) * 28;
            const by = actor.y + Math.sin(rad) * 28;
            const pellet = createProjectileMesh('flak', aDeg);
            pellet.position.set(toWorldX(bx), 0.38, toWorldZ(by));
            scene.add(pellet);
            laserBolts.push({
              owner: isPlayer ? 'p1' : 'p2',
              x: bx,
              y: by,
              vx: Math.cos(bRad) * 690,
              vy: Math.sin(bRad) * 690,
              damage: wSpec.baseDamage,
              knockbackMult: wSpec.knockbackMult,
              colorHex: 0xfdba74,
              label: 'FLAK',
              life: 0.5,
              mesh: pellet,
            });
          });
          return true;
        }

        if (wSpec.type === 'grapple_harpoon') {
          soundEngine.playLaser();
          const bRad = rad;
          const bx = actor.x + Math.cos(bRad) * 30;
          const by = actor.y + Math.sin(bRad) * 30;
          const hook = createProjectileMesh('harpoon', actor.angle);
          hook.position.set(toWorldX(bx), 0.4, toWorldZ(by));
          scene.add(hook);
          laserBolts.push({
            owner: isPlayer ? 'p1' : 'p2',
            x: bx,
            y: by,
            vx: Math.cos(bRad) * 760,
            vy: Math.sin(bRad) * 760,
            damage: wSpec.baseDamage,
            knockbackMult: 0,
            armorPiercePct: wSpec.armorPiercePct ?? 0.35,
            pullTarget: true,
            colorHex: 0x34d399,
            label: 'YANK',
            life: 0.72,
            mesh: hook,
          });
          return true;
        }

        if (wSpec.type === 'cluster_mortar') {
          soundEngine.playCollision();
          vfx.shakeIntensity = Math.max(vfx.shakeIntensity, 0.22);
          const dist = Math.min(wSpec.rangePx, Math.max(160, Math.hypot(target.x - actor.x, target.y - actor.y)));
          const flightSec = Math.max(0.45, Math.min(1.05, dist / 460));
          const vx = Math.cos(rad) * (dist / flightSec);
          const vy = Math.sin(rad) * (dist / flightSec);
          const bx = actor.x + Math.cos(rad) * 26;
          const by = actor.y + Math.sin(rad) * 26;
          const landX = bx + vx * flightSec;
          const landY = by + vy * flightSec;
          const targetRingMesh = new THREE.Mesh(
            new THREE.RingGeometry(0.65, 0.85, 28),
            new THREE.MeshBasicMaterial({ color: 0xfb923c, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false })
          );
          targetRingMesh.rotation.x = -Math.PI / 2;
          targetRingMesh.position.set(toWorldX(landX), 0.06, toWorldZ(landY));
          scene.add(targetRingMesh);
          const shell = createProjectileMesh('mortar', actor.angle);
          shell.position.set(toWorldX(bx), 0.65, toWorldZ(by));
          scene.add(shell);
          laserBolts.push({
            owner: isPlayer ? 'p1' : 'p2',
            x: bx,
            y: by,
            vx,
            vy,
            damage: wSpec.baseDamage,
            knockbackMult: wSpec.knockbackMult,
            ignoresPillars: true,
            arcHeight: 3.4,
            maxLife: flightSec,
            splashRadius: 92,
            burnOnHitSec: 2.2,
            colorHex: 0xfb923c,
            label: 'MORTAR',
            life: flightSec,
            targetRingMesh,
            mesh: shell,
          });
          return true;
        }

        if (wSpec.type === 'vulcan_burst') {
          soundEngine.playLaser();
          vfx.spawnSparks(toWorldX(actor.x + Math.cos(rad) * 32), 0.38, toWorldZ(actor.y + Math.sin(rad) * 32), 0xfde047, 8);
          [
            { aDeg: actor.angle - 2.5, distAhead: 24 },
            { aDeg: actor.angle, distAhead: 46 },
            { aDeg: actor.angle + 2.5, distAhead: 68 },
          ].forEach((shot) => {
            const bRad = (shot.aDeg * Math.PI) / 180;
            const bx = actor.x + Math.cos(bRad) * shot.distAhead;
            const by = actor.y + Math.sin(bRad) * shot.distAhead;
            const slug = createProjectileMesh('vulcan', shot.aDeg);
            slug.position.set(toWorldX(bx), 0.38, toWorldZ(by));
            scene.add(slug);
            laserBolts.push({
              owner: isPlayer ? 'p1' : 'p2',
              x: bx,
              y: by,
              vx: Math.cos(bRad) * 860,
              vy: Math.sin(bRad) * 860,
              damage: wSpec.baseDamage,
              knockbackMult: wSpec.knockbackMult,
              colorHex: 0xfde047,
              label: 'VULCAN',
              life: 0.78,
              mesh: slug,
            });
          });
          return true;
        }

        if (wSpec.type === 'sonic_repulsor') {
          soundEngine.playEmp();
          vfx.shakeIntensity = Math.max(vfx.shakeIntensity, 0.28);
          vfx.spawnShockwave(toWorldX(actor.x + Math.cos(rad) * 36), toWorldZ(actor.y + Math.sin(rad) * 36), 0xa78bfa, 7.2);
          vfx.spawnSparks(toWorldX(actor.x + Math.cos(rad) * 36), 0.36, toWorldZ(actor.y + Math.sin(rad) * 36), 0xa78bfa, 18);
          // Vaporize enemy projectiles inside the sonic blast cone
          let deflected = 0;
          for (let j = laserBolts.length - 1; j >= 0; j--) {
            const lb = laserBolts[j];
            if (lb.owner === (isPlayer ? 'p1' : 'p2')) continue;
            const pDist = Math.hypot(lb.x - actor.x, lb.y - actor.y);
            const pBear = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, lb.x, lb.y));
            if (pDist <= wSpec.rangePx && pBear <= 62) {
              vfx.spawnSparks(toWorldX(lb.x), 0.4, toWorldZ(lb.y), 0xa78bfa, 6);
              scene.remove(lb.mesh);
              disposeObject(lb.mesh);
              laserBolts.splice(j, 1);
              deflected++;
            }
          }
          if (deflected > 0) {
            vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y) - 0.3, `DEFLECTED x${deflected}!`, '#A78BFA');
          }
          const dx = target.x - actor.x;
          const dy = target.y - actor.y;
          const dist = Math.hypot(dx, dy);
          const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
          if (dist <= wSpec.rangePx && bearing <= 60) {
            const dmg = applyWeaponDamage(wSpec.baseDamage, target, actor, isPlayer, 0.1, 1.15);
            const nx = dx / Math.max(1, dist);
            const ny = dy / Math.max(1, dist);
            const massScale = Math.max(0.7, Math.min(1.5, actor.weightStat / Math.max(14, target.weightStat)));
            target.vx = nx * 365 * wSpec.knockbackMult * massScale * target.passives.knockbackResist;
            target.vy = ny * 365 * wSpec.knockbackMult * massScale * target.passives.knockbackResist;
            target.knockbackLockSec = 0.38;
            if (dmg > 0) vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), `BLAST -${Math.round(dmg)}`, '#A78BFA');
          }
          return true;
        }

        const lungeSpd = wSpec.type === 'piston_ram' ? 420 : 335;
        actor.vx = Math.cos(rad) * lungeSpd;
        actor.vy = Math.sin(rad) * lungeSpd;
        actor.knockbackLockSec = 0.16;
        soundEngine.playDash();
        vfx.spawnShockwave(
          toWorldX(actor.x + Math.cos(rad) * 28),
          toWorldZ(actor.y + Math.sin(rad) * 28),
          wSpec.type === 'piston_ram' ? 0x94a3b8 : 0xfbbf24,
          4.0
        );
        vfx.spawnSparks(toWorldX(actor.x + Math.cos(rad) * 32), 0.35, toWorldZ(actor.y + Math.sin(rad) * 32), 0xfbbf24, 10);

        const dx = target.x - actor.x;
        const dy = target.y - actor.y;
        const dist = Math.hypot(dx, dy);
        const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
        if (dist <= wSpec.rangePx && bearing <= 72) {
          const nx = dx / Math.max(1, dist);
          const ny = dy / Math.max(1, dist);
          const closingSpeed = Math.max(0, (actor.vx - target.vx) * nx + (actor.vy - target.vy) * ny);
          const ramBonus = wSpec.type === 'piston_ram' ? closingSpeed * 0.032 : 0;
          const dmg = applyWeaponDamage(
            wSpec.baseDamage + actor.weightStat * 0.2 + ramBonus,
            target,
            actor,
            isPlayer,
            wSpec.armorPiercePct ?? 0,
            1
          );
          const massScale = Math.max(0.6, Math.min(1.5, actor.weightStat / Math.max(14, target.weightStat)));
          target.vx = nx * 350 * wSpec.knockbackMult * massScale;
          target.vy = ny * 350 * wSpec.knockbackMult * massScale;
          target.knockbackLockSec = wSpec.type === 'piston_ram' ? 0.32 : 0.24;
          target.angularVel += bearing * 4.5;
          vfx.shakeIntensity = 0.26;
          soundEngine.playCollision();
          vfx.spawnSparks(toWorldX(target.x), 0.4, toWorldZ(target.y), 0xfbbf24, 16);
          if (dmg > 0) vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), `${wSpec.label.toUpperCase()} -${Math.round(dmg)}`, '#FBBF24');
        }
        return true;
      };

      const tryStrike = (actor: SimBot, target: SimBot, isPlayer: boolean) =>
        executeWeaponAttack(actor, target, actor.weapon, isPlayer, false);

      const trySecondaryStrike = (actor: SimBot, target: SimBot, isPlayer: boolean) =>
        actor.secondaryWeapon ? executeWeaponAttack(actor, target, actor.secondaryWeapon, isPlayer, true) : false;

      const tryAbility = (actor: SimBot, target: SimBot, isPlayer: boolean) => {
        const effCost = actor.ability.energyCost * actor.passives.abilityCostMult;
        if (actor.abilityCooldownSec > 0 || actor.energy < effCost) return false;
        actor.energy = Math.max(0, actor.energy - effCost);
        actor.abilityCooldownSec = actor.ability.cooldownSec * actor.passives.abilityCooldownMult;
        actor.abilityActiveSec = actor.ability.durationSec;
        if (isPlayer) telemetry.abilitiesUsed += 1;

        if (actor.ability.type === 'overdrive_dash') {
          soundEngine.playDash();
          const rad = (actor.angle * Math.PI) / 180;
          actor.vx = Math.cos(rad) * 460 * actor.passives.boostSpeedMult;
          actor.vy = Math.sin(rad) * 460 * actor.passives.boostSpeedMult;
          actor.knockbackLockSec = 0.22;
          actor.hitTiltX = -0.38;
          vfx.spawnDashTrail(toWorldX(actor.x), toWorldZ(actor.y), actor.angle);
          vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y), 'DASH!', '#38BDF8');
        } else if (actor.ability.type === 'emp_pulse') {
          soundEngine.playEmp();
          actor.hitTiltX = 0.22;
          vfx.spawnEmpDome(toWorldX(actor.x), toWorldZ(actor.y), actor.passives.empRadiusMult);
          if (Math.hypot(target.x - actor.x, target.y - actor.y) <= 210 * actor.passives.empRadiusMult) {
            target.empSlowSec = actor.ability.durationSec * actor.passives.empRadiusMult;
            target.energy = Math.max(0, target.energy - 18);
            target.hitFlashSec = 0.22;
            vfx.spawnSparks(toWorldX(target.x), 0.45, toWorldZ(target.y), 0xc084fc, 14);
            vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), 'EMP HIT!', '#C084FC');
          }
          vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y), 'EMP PULSE', '#C084FC');
        } else if (actor.ability.type === 'hydraulic_flipper') {
          soundEngine.playFlipper();
          const wx = toWorldX(actor.x);
          const wz = toWorldZ(actor.y);
          actor.pistonAnimSec = 0.26;
          actor.hitTiltX = -0.58;
          vfx.spawnFlipArc(wx, wz, 0xfbbf24);
          vfx.spawnPopup(wx, wz, 'FLIPPER!', '#FBBF24');
          const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
          if (dist <= 200) {
            const ang = Math.atan2(target.y - actor.y, target.x - actor.x);
            target.vx += Math.cos(ang) * 340;
            target.vy += Math.sin(ang) * 340;
            target.airVy = 11.8;
            target.flipSpinSec = 0.85;
            target.flippedSec = Math.max(0.55, 1.35 - target.stabilityStat * 0.006);
            target.knockbackLockSec = 0.65;
            target.hp = Math.max(0, target.hp - 12);
            checkDebrisDrop(target);
            if (isPlayer) telemetry.damageDealt += 12;
            else telemetry.damageTaken += 12;
            vfx.spawnFlipArc(toWorldX(target.x), toWorldZ(target.y), 0xf97316);
            vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), 'FLIPPED!', '#FBBF24');
          }
        } else if (actor.ability.type === 'napalm_surge') {
          soundEngine.playFlame();
          actor.hitTiltX = 0.35;
          const rad = (actor.angle * Math.PI) / 180;
          const offsets = [0, -0.35, 0.35];
          offsets.forEach((off, idx) => {
            const ang = rad + off;
            const dist = idx === 0 ? 185 : 145;
            const px = Math.max(60, Math.min(ARENA_WIDTH - 60, actor.x + Math.cos(ang) * dist));
            const py = Math.max(60, Math.min(ARENA_HEIGHT - 60, actor.y + Math.sin(ang) * dist));
            spawnFirePool(px, py, 78, 4.4, isPlayer ? 'p1' : 'p2');
            vfx.spawnFireBurst(toWorldX(px), toWorldZ(py), 1.9);
          });
          vfx.spawnFlameCone(actor.x, actor.y, actor.angle);
          vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y), 'NAPALM SURGE!', '#F97316');
          // Immediate Thermal Detonate combo if enemy is already burning!
          if (Math.hypot(target.x - actor.x, target.y - actor.y) <= 300) {
            if (target.burnSec > 0) {
              target.burnSec = 0;
              target.hp = Math.max(0, target.hp - 22);
              const ang = Math.atan2(target.y - actor.y, target.x - actor.x);
              target.vx += Math.cos(ang) * 320;
              target.vy += Math.sin(ang) * 320;
              checkDebrisDrop(target);
              if (isPlayer) telemetry.damageDealt += 22;
              else telemetry.damageTaken += 22;
              soundEngine.playExplosion();
              vfx.spawnCraterImpact(toWorldX(target.x), toWorldZ(target.y), 0xf97316, 2.4);
              vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), 'THERMAL DETONATE!', '#FEF08A');
            } else {
              target.burnSec = Math.max(target.burnSec, 4.0);
              target.hp = Math.max(0, target.hp - 8);
              if (isPlayer) telemetry.damageDealt += 8;
              else telemetry.damageTaken += 8;
            }
          }
        } else if (actor.ability.type === 'gravity_slam') {
          soundEngine.playDash();
          const rad = Math.atan2(target.y - actor.y, target.x - actor.x);
          actor.angle = (rad * 180) / Math.PI;
          actor.vx = Math.cos(rad) * 380;
          actor.vy = Math.sin(rad) * 380;
          actor.airVy = 13.5;
          actor.meteorSlamPending = true;
          vfx.spawnShockwave(toWorldX(actor.x), toWorldZ(actor.y), 0xf59e0b, 4.8);
          vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y), 'METEOR SLAM!', '#F59E0B');
        } else if (actor.ability.type === 'vortex_pull') {
          soundEngine.playEmp();
          const vx = (actor.x + target.x) * 0.5;
          const vy = (actor.y + target.y) * 0.5;
          spawnVortexField(vx, vy, 260, 3.2, isPlayer ? 'p1' : 'p2');
          vfx.spawnShockwave(toWorldX(vx), toWorldZ(vy), 0x8b5cf6, 9.2);
          vfx.spawnPopup(toWorldX(vx), toWorldZ(vy), 'SINGULARITY!', '#A78BFA');
        } else if (actor.ability.type === 'overload_burst') {
          soundEngine.playOvercharge();
          actor.overloadChargeSec = 0.6;
          vfx.spawnShockwave(toWorldX(actor.x), toWorldZ(actor.y), 0x38bdf8, 5.2);
          vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y), 'CHARGING CORE...', '#38BDF8');
        } else if (actor.ability.type === 'oil_slick') {
          soundEngine.playFlipper();
          const ox = target.x;
          const oy = target.y;
          spawnOilSlick(ox, oy, 115, 6.2, isPlayer ? 'p1' : 'p2');
          vfx.spawnShockwave(toWorldX(ox), toWorldZ(oy), 0x38bdf8, 5.0);
          vfx.spawnPopup(toWorldX(ox), toWorldZ(oy), 'OIL SLICK!', '#94A3B8');
          if (target.burnSec > 0) {
            spawnFirePool(ox, oy, 115, 4.5, isPlayer ? 'p1' : 'p2');
            vfx.spawnFireBurst(toWorldX(ox), toWorldZ(oy), 2.5);
            vfx.spawnPopup(toWorldX(ox), toWorldZ(oy), 'OIL IGNITED!', '#F97316');
          }
        } else if (actor.ability.type === 'frost_nova') {
          soundEngine.playEmp();
          actor.hitTiltX = 0.24;
          const wx = toWorldX(actor.x);
          const wz = toWorldZ(actor.y);
          vfx.spawnFrostNova(wx, wz);
          vfx.spawnPopup(wx, wz, 'ABSOLUTE ZERO!', '#7DD3FC');
          if (Math.hypot(target.x - actor.x, target.y - actor.y) <= 265) {
            target.frostSlowSec = 3.2;
            target.hp = Math.max(0, target.hp - 15);
            checkDebrisDrop(target);
            if (isPlayer) telemetry.damageDealt += 15;
            else telemetry.damageTaken += 15;
            vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), 'FROZEN!', '#BAE6FD');
          }
        } else if (actor.ability.type === 'chain_lightning') {
          soundEngine.playCrit();
          const wx = toWorldX(target.x);
          const wz = toWorldZ(target.y);
          vfx.spawnSkyBolt(wx, wz);
          target.energy = Math.max(0, target.energy - 30);
          target.empSlowSec = Math.max(target.empSlowSec, 1.4);
          target.hitFlashSec = 0.28;
          target.hitTiltX = (Math.random() - 0.5) * 0.45;
          target.hitTiltZ = (Math.random() - 0.5) * 0.45;
          target.hp = Math.max(0, target.hp - 16);
          checkDebrisDrop(target);
          if (isPlayer) telemetry.damageDealt += 16;
          else telemetry.damageTaken += 16;
          vfx.spawnPopup(wx, wz, 'SKY BOLT!', '#67E8F9');
        } else if (actor.ability.type === 'grapple_suplex') {
          soundEngine.playFlipper();
          const wx1 = toWorldX(actor.x);
          const wz1 = toWorldZ(actor.y);
          const wx2 = toWorldX(target.x);
          const wz2 = toWorldZ(target.y);
          vfx.spawnSuplexArc(wx1, wz1, wx2, wz2);
          if (Math.hypot(target.x - actor.x, target.y - actor.y) <= 380) {
            const rad = (actor.angle * Math.PI) / 180;
            const landX = Math.max(60, Math.min(ARENA_WIDTH - 60, actor.x - Math.cos(rad) * 125));
            const landY = Math.max(60, Math.min(ARENA_HEIGHT - 60, actor.y - Math.sin(rad) * 125));
            target.vx = (landX - target.x) * 3.4;
            target.vy = (landY - target.y) * 3.4;
            target.airVy = 12.6;
            target.flipSpinSec = 0.9;
            target.flippedSec = 1.1;
            target.knockbackLockSec = 0.7;
            target.hp = Math.max(0, target.hp - 19);
            checkDebrisDrop(target);
            if (isPlayer) telemetry.damageDealt += 19;
            else telemetry.damageTaken += 19;
            vfx.spawnPopup(wx2, wz2, 'SUPLEXED!', '#34D399');
          } else {
            vfx.spawnPopup(wx1, wz1, 'HOOK MISS', '#94A3B8');
          }
        } else if (actor.ability.type === 'saw_cyclone') {
          soundEngine.playDash();
          actor.cycloneSec = 1.6;
          vfx.spawnShockwave(toWorldX(actor.x), toWorldZ(actor.y), 0xfbbf24, 6.2);
          vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y), 'SAW CYCLONE!', '#FBBF24');
        } else if (actor.ability.type === 'plasma_barrage') {
          soundEngine.playLaser();
          actor.hitTiltX = 0.32;
          const x1 = toWorldX(actor.x);
          const z1 = toWorldZ(actor.y);
          const ang = Math.atan2(target.y - actor.y, target.x - actor.x);
          actor.angle = (ang * 180) / Math.PI;
          vfx.spawnPlasmaBarrageFan(x1, z1, ang);
          target.hp = Math.max(0, target.hp - 18);
          target.hitFlashSec = 0.24;
          checkDebrisDrop(target);
          if (isPlayer) telemetry.damageDealt += 18;
          else telemetry.damageTaken += 18;
          vfx.spawnSparks(toWorldX(target.x), 0.45, toWorldZ(target.y), 0x38bdf8, 18);
          vfx.spawnPopup(x1, z1, 'PLASMA BARRAGE!', '#38BDF8');
        } else if (actor.ability.type === 'orbital_beam') {
          soundEngine.playExplosion();
          const tx = toWorldX(target.x);
          const tz = toWorldZ(target.y);
          vfx.spawnOrbitalBeam(tx, tz);
          target.hp = Math.max(0, target.hp - 22);
          target.airVy = 7.2;
          target.flipSpinSec = 0.45;
          target.knockbackLockSec = 0.55;
          target.hitFlashSec = 0.32;
          checkDebrisDrop(target);
          if (isPlayer) telemetry.damageDealt += 22;
          else telemetry.damageTaken += 22;
          vfx.spawnPopup(tx, tz, 'ORBITAL LASER!', '#E879F9');
        } else if (actor.ability.type === 'solar_flare') {
          soundEngine.playOvercharge();
          actor.energy = Math.min(100, actor.energy + 35);
          actor.hp = Math.min(100, actor.hp + 12);
          const wx = toWorldX(actor.x);
          const wz = toWorldZ(actor.y);
          vfx.spawnSolarFlare(wx, wz);
          vfx.spawnPopup(wx, wz, 'SOLAR FLARE +12HP', '#FEF08A');
          if (Math.hypot(target.x - actor.x, target.y - actor.y) <= 255) {
            target.burnSec = Math.max(target.burnSec, 2.8);
            target.hp = Math.max(0, target.hp - 10);
            checkDebrisDrop(target);
            if (isPlayer) telemetry.damageDealt += 10;
            else telemetry.damageTaken += 10;
            vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), 'SCORCHED!', '#F59E0B');
          }
        } else if (actor.ability.type === 'aegis_fortress') {
          soundEngine.playBrace();
          actor.parryWindowSec = 1.6;
          actor.hp = Math.min(100, actor.hp + 10);
          const wx = toWorldX(actor.x);
          const wz = toWorldZ(actor.y);
          vfx.spawnAegisHalo(wx, wz);
          vfx.spawnPopup(wx, wz, 'AEGIS FORTRESS +10HP', '#FBBF24');
          if (Math.hypot(target.x - actor.x, target.y - actor.y) <= 220) {
            const ang = Math.atan2(target.y - actor.y, target.x - actor.x);
            target.vx += Math.cos(ang) * 380;
            target.vy += Math.sin(ang) * 380;
            target.knockbackLockSec = 0.45;
          }
        } else {
          actor.parryWindowSec = 0.28;
          soundEngine.playBrace();
          vfx.spawnShockwave(toWorldX(actor.x), toWorldZ(actor.y), 0xfbbf24, 4.4);
          vfx.spawnPopup(toWorldX(actor.x), toWorldZ(actor.y), 'PARRY / BRACE!', '#FBBF24');
        }
        logMsg(`${actor.name} activated ${actor.ability.label}!`);
        return true;
      };

      // Keyboard & 3D Floor Raycast Controls
      const pressedKeys = new Set<string>();
      const raycaster = new THREE.Raycaster();
      const pointerNDC = new THREE.Vector2();
      // Align raycast plane exactly to reticle ground plane (y = 0.055) to eliminate parallax
      const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.055);
      const hitPoint = new THREE.Vector3();
      let pointerActive = false;
      let pointerHeldPrimary = false;
      let pointerHeldSecondary = false;
      let lastAimAngleDeg: number | null = null;
      let primaryFireBufferSec = 0;
      let secondaryFireBufferSec = 0;
      let lastPointerClientX = 0;
      let lastPointerClientY = 0;
      let hasPrevMousePos = false;

      const updateAimFromPointer = (clientX: number, clientY: number): number | null => {
        lastPointerClientX = clientX;
        lastPointerClientY = clientY;
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNDC, camera);
        if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
          reticle.position.set(hitPoint.x, 0.055, hitPoint.z);
          reticleInnerDot.position.set(hitPoint.x, 0.058, hitPoint.z);
          const targetAx = toArenaX(hitPoint.x);
          const targetAy = toArenaY(hitPoint.z);
          const myX = isMultiplayer
            ? mpRoomRef.current?.players.find((pl) => pl.userId === myUserId)?.x ?? p1.x
            : p1.x;
          const myY = isMultiplayer
            ? mpRoomRef.current?.players.find((pl) => pl.userId === myUserId)?.y ?? p1.y
            : p1.y;
          const ang = (Math.atan2(targetAy - myY, targetAx - myX) * 180) / Math.PI;
          lastAimAngleDeg = ang;
          return ang;
        }
        return null;
      };

      let lastMpAimSentTs = 0;
      const onPointerMove = (e: PointerEvent) => {
        if (controlModeRef.current === 'manual') {
          pointerActive = true;
          const prevX = hasPrevMousePos ? lastPointerClientX : e.clientX;
          hasPrevMousePos = true;

          // In chase camera mode, horizontal mouse movement smoothly rotates BOTH
          // the robot and camera (3rd-person mouse-look) using relative delta — zero spin loop.
          if (cameraModeRef.current === 'chase' && !isMultiplayer && running && !finished && !concluding) {
            const dx = e.movementX !== 0 ? e.movementX : e.clientX - prevX;
            if (Math.abs(dx) > 0 && Math.abs(dx) < 250) {
              const sens = useUiStore.getState().mouseSensitivity;
              p1.angle = (p1.angle + dx * sens) % 360;
            }
          }

          reticle.visible = cameraModeRef.current !== 'chase';
          reticleInnerDot.visible = cameraModeRef.current !== 'chase';
          const aimAngle = updateAimFromPointer(e.clientX, e.clientY);
          if (isMultiplayer && cameraModeRef.current !== 'chase' && aimAngle !== null && mpRoomRef.current?.status === 'running') {
            const now = performance.now();
            if (now - lastMpAimSentTs >= 40) {
              lastMpAimSentTs = now;
              callbacksRef.current.onMpAimMove?.(aimAngle);
            }
          }
        } else {
          reticle.visible = false;
          reticleInnerDot.visible = false;
          aimLine.visible = false;
        }
      };

      const onPointerDown = (e: PointerEvent) => {
        if (isMultiplayer) {
          if (controlModeRef.current !== 'manual') return;
          if (e.button === 0 || e.button === 2) {
            pointerHeldPrimary = true;
            const mpMe = mpRoomRef.current?.players.find((pl) => pl.userId === myUserId);
            const fireAngle =
              cameraModeRef.current === 'chase'
                ? mpMe?.angle ?? p1.angle
                : updateAimFromPointer(e.clientX, e.clientY) ?? mpMe?.angle ?? p1.angle;
            callbacksRef.current.onMpAimAttack?.(fireAngle);
          }
          return;
        }
        if (!running || finished || concluding || controlModeRef.current !== 'manual') return;
        if (e.button === 1) {
          pointerHeldSecondary = true;
          secondaryFireBufferSec = 0.16;
          trySecondaryStrike(p1, p2, true);
        } else if (e.button === 0 || e.button === 2) {
          // Fire straight along the bot's current aim/laser sightline without snapping/rotating the bot
          pointerHeldPrimary = true;
          primaryFireBufferSec = 0.16;
          tryStrike(p1, p2, true);
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (e.button === 0 || e.button === 2) pointerHeldPrimary = false;
        if (e.button === 1) pointerHeldSecondary = false;
      };

      const onPointerLeave = () => {
        pointerHeldPrimary = false;
        pointerHeldSecondary = false;
        hasPrevMousePos = false;
      };

      const onContextMenu = (e: MouseEvent) => e.preventDefault();

      const onKeyDown = (e: KeyboardEvent) => {
        const tgt = e.target as HTMLElement | null;
        if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT')) return;
        if (e.code === 'KeyC') {
          const next = actionsRef.current.cycleCameraMode();
          callbacksRef.current.onCameraModeChange?.(next);
          return;
        }
        if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
          const preset: ArenaCameraMode = e.code === 'Digit1' ? 'pit' : e.code === 'Digit2' ? 'chase' : 'top';
          cameraModeRef.current = preset;
          callbacksRef.current.onCameraModeChange?.(preset);
          return;
        }
        if (!isMultiplayer && running && !finished && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          e.preventDefault();
        }
        if (!pressedKeys.has(e.code)) {
          pressedKeys.add(e.code);
          if (!isMultiplayer && running && !finished && !concluding) {
            if (e.code === 'KeyR') tryAbility(p1, p2, true);
            if (e.code === 'Space') {
              if (p1.parryWindowSec <= 0 && p1.energy >= 8) {
                p1.energy = Math.max(0, p1.energy - 8);
                p1.parryWindowSec = 0.85;
                soundEngine.playBrace();
                spawnLiveDefenseWrap(p1, 0.85);
                vfx.spawnPopup(toWorldX(p1.x), toWorldZ(p1.y), 'SHIELD', '#38BDF8');
              }
            }
            if (e.code === 'KeyF' || e.code === 'KeyJ' || e.code === 'KeyK') {
              primaryFireBufferSec = 0.16;
              tryStrike(p1, p2, true);
            }
            if (e.code === 'KeyG') {
              secondaryFireBufferSec = 0.16;
              trySecondaryStrike(p1, p2, true);
            }
          }
        }
      };
      const onKeyUp = (e: KeyboardEvent) => pressedKeys.delete(e.code);
      const clearPressedKeys = () => {
        pressedKeys.clear();
        pointerHeldPrimary = false;
        pointerHeldSecondary = false;
      };
      const onVisibilityChange = () => {
        if (document.hidden) clearPressedKeys();
      };

      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerleave', onPointerLeave);
      window.addEventListener('pointerup', onPointerUp);
      renderer.domElement.addEventListener('contextmenu', onContextMenu);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', clearPressedKeys);
      document.addEventListener('visibilitychange', onVisibilityChange);

      actionsRef.current = {
        startBattle: () => {
          if (finished || concluding) resetLocalBattle();
          running = true;
          if (isBossFight) {
            bossIntroSec = 2.4;
            pushBanner('FINAL BOSS // OMEGA OVERLORD', 2.4);
          }
          soundEngine.playCountdown(true);
          logMsg(`3D Combat engaged: ${p1.name} [${p1.weapon.label}] vs ${p2.name}!`);
        },
        resetBattle: () => resetLocalBattle(),
        triggerPlayerStrike: () => {
          if (running && !finished && !concluding) tryStrike(p1, p2, true);
        },
        triggerSecondaryStrike: () => {
          if (running && !finished && !concluding) trySecondaryStrike(p1, p2, true);
        },
        triggerPlayerAbility: () => {
          if (running && !finished && !concluding) tryAbility(p1, p2, true);
        },
        cycleCameraMode: () => {
          const order: ArenaCameraMode[] = ['pit', 'chase', 'top'];
          const next = order[(order.indexOf(cameraModeRef.current) + 1) % order.length];
          cameraModeRef.current = next;
          return next;
        },
        setVirtualInput: (inp) => {
          virtualInputRef.current = { ...virtualInputRef.current, ...inp };
        },
        pushMpEvent: (ev) => {
          const wx = toWorldX(ev.x);
          const wz = toWorldZ(ev.y);
          if (ev.type === 'collision') {
            soundEngine.playCollision();
            vfx.spawnSparks(wx, 0.35, wz, 0xfbbf24, 14);
            vfx.shakeIntensity = 0.22;
            if (ev.label) vfx.spawnPopup(wx, wz, ev.label, '#FBBF24');
          } else if (ev.type === 'railgun' && typeof ev.x2 === 'number' && typeof ev.y2 === 'number') {
            soundEngine.playLaser();
            vfx.spawnBeam(wx, wz, toWorldX(ev.x2), toWorldZ(ev.y2), ev.color || 0xe879f9, 0.11, 0.28);
            vfx.spawnSparks(wx, 0.4, wz, ev.color || 0xe879f9, 10);
          } else if (ev.type === 'arc' && typeof ev.x2 === 'number' && typeof ev.y2 === 'number') {
            soundEngine.playEmp();
            vfx.spawnBeam(wx, wz, toWorldX(ev.x2), toWorldZ(ev.y2), ev.color || 0x22d3ee, 0.12, 0.26);
            vfx.spawnSparks(wx, 0.38, wz, ev.color || 0x22d3ee, 14);
          } else if (ev.type === 'cryo' && typeof ev.x2 === 'number' && typeof ev.y2 === 'number') {
            soundEngine.playLaser();
            vfx.spawnBeam(wx, wz, toWorldX(ev.x2), toWorldZ(ev.y2), ev.color || 0x7dd3fc, 0.14, 0.34);
            vfx.spawnSparks(wx, 0.38, wz, ev.color || 0x7dd3fc, 12);
          } else if (ev.type === 'harpoon' && typeof ev.x2 === 'number' && typeof ev.y2 === 'number') {
            soundEngine.playLaser();
            vfx.spawnBeam(wx, wz, toWorldX(ev.x2), toWorldZ(ev.y2), ev.color || 0x34d399, 0.09, 0.32);
          } else if (ev.type === 'sonic') {
            soundEngine.playEmp();
            vfx.shakeIntensity = 0.28;
            vfx.spawnShockwave(wx, wz, ev.color || 0xa78bfa, 7.2);
            vfx.spawnSparks(wx, 0.36, wz, ev.color || 0xa78bfa, 16);
            if (ev.label) vfx.spawnPopup(wx, wz - 0.3, ev.label, '#A78BFA');
          } else if (ev.type === 'hammer') {
            soundEngine.playCollision();
            vfx.shakeIntensity = 0.35;
            vfx.spawnShockwave(wx, wz, 0xf59e0b, 7.6);
            vfx.spawnSparks(wx, 0.32, wz, 0xf59e0b, 16);
          } else if (ev.type === 'strike') {
            soundEngine.playDash();
            vfx.spawnShockwave(wx, wz, ev.color || 0xfbbf24, 4.0);
            vfx.spawnSparks(wx, 0.35, wz, ev.color || 0xfbbf24, 10);
          } else if (ev.type === 'laser') {
            soundEngine.playLaser();
          } else if (ev.type === 'flame') {
            soundEngine.playFlame();
            if (typeof ev.angle === 'number') vfx.spawnFlameCone(ev.x, ev.y, ev.angle);
            vfx.spawnSparks(wx, 0.35, wz, 0xf97316, 14);
          } else if (ev.type === 'flipper') {
            soundEngine.playFlipper();
            vfx.spawnPopup(wx, wz, ev.label || 'FLIPPER!', '#FBBF24');
          } else if (ev.type === 'pulverizer_arm') {
            const pv = pulverizers.find((p) => Math.hypot(p.x - ev.x, p.y - ev.y) < 20);
            if (pv) pv.armingSec = 0.45;
            vfx.spawnPopup(wx, wz, ev.label || 'CRUSHER!', '#EF4444');
          } else if (ev.type === 'pulverizer_slam') {
            const pv = pulverizers.find((p) => Math.hypot(p.x - ev.x, p.y - ev.y) < 20);
            if (pv) {
              pv.armingSec = 0;
              pv.timer = 0.28;
              pv.cooldownSec = 2.6;
              pv.ringMat.color.setHex(0xf59e0b);
              pv.ringMat.opacity = 0.72;
            }
            soundEngine.playPulverizer();
            vfx.shakeIntensity = 0.36;
            vfx.spawnShockwave(wx, wz, 0xf59e0b, 5.2);
            vfx.spawnFloorDecal(wx, wz, 0.75, 0x0f172a, 6.0, 0.55);
            vfx.spawnSparks(wx, 0.3, wz, 0xf59e0b, 18);
          } else if (ev.type === 'overcharge') {
            soundEngine.playOvercharge();
            vfx.spawnShockwave(wx, wz, 0x38bdf8, 4.5);
            vfx.spawnPopup(wx, wz, ev.label || 'OVERCHARGE!', '#38BDF8');
          } else if (ev.type === 'ability') {
            if (ev.abilityType === 'overdrive_dash') {
              soundEngine.playDash();
              vfx.spawnDashTrail(wx, wz, ev.angle ?? 0);
            } else if (ev.abilityType === 'emp_pulse') {
              soundEngine.playEmp();
              vfx.spawnEmpDome(wx, wz, 1);
            } else if (ev.abilityType === 'hydraulic_flipper') {
              soundEngine.playFlipper();
              vfx.spawnFlipArc(wx, wz, 0xfbbf24);
            } else if (ev.abilityType === 'napalm_surge') {
              soundEngine.playFlame();
              vfx.spawnFireBurst(wx, wz, 2.1);
            } else if (ev.abilityType === 'gravity_slam') {
              soundEngine.playPulverizer();
              vfx.spawnCraterImpact(wx, wz, 0xf59e0b, 2.6);
            } else if (ev.abilityType === 'vortex_pull') {
              soundEngine.playEmp();
              vfx.spawnShockwave(wx, wz, 0x8b5cf6, 9.2);
            } else if (ev.abilityType === 'overload_burst') {
              soundEngine.playExplosion();
              vfx.spawnOverloadBlast(wx, wz, 0x38bdf8);
            } else if (ev.abilityType === 'oil_slick') {
              soundEngine.playFlipper();
              vfx.spawnShockwave(wx, wz, 0x38bdf8, 5.0);
            } else if (ev.abilityType === 'frost_nova') {
              soundEngine.playEmp();
              vfx.spawnFrostNova(wx, wz);
            } else if (ev.abilityType === 'chain_lightning') {
              soundEngine.playCrit();
              vfx.spawnSkyBolt(wx, wz);
            } else if (ev.abilityType === 'grapple_suplex') {
              soundEngine.playFlipper();
              vfx.spawnFlipArc(wx, wz, 0x34d399);
            } else if (ev.abilityType === 'saw_cyclone') {
              soundEngine.playDash();
              vfx.spawnShockwave(wx, wz, 0xfbbf24, 6.2);
            } else if (ev.abilityType === 'plasma_barrage') {
              soundEngine.playLaser();
              vfx.spawnShockwave(wx, wz, 0x38bdf8, 5.4);
            } else if (ev.abilityType === 'orbital_beam') {
              soundEngine.playExplosion();
              vfx.spawnOrbitalBeam(wx, wz);
            } else if (ev.abilityType === 'solar_flare') {
              soundEngine.playOvercharge();
              vfx.spawnSolarFlare(wx, wz);
            } else if (ev.abilityType === 'aegis_fortress') {
              soundEngine.playBrace();
              vfx.spawnAegisHalo(wx, wz);
            } else soundEngine.playBrace();
            vfx.spawnPopup(wx, wz, ev.label || 'ABILITY', '#38BDF8');
          } else if (ev.type === 'capture' || ev.type === 'drop') {
            soundEngine.playCapture();
            vfx.spawnPopup(wx, wz, ev.label || 'FLAG', '#A3E635');
          } else if (ev.type === 'barrier_break') {
            soundEngine.playCollision();
            vfx.spawnSparks(wx, 0.45, wz, ev.label?.includes('ICE') ? 0x7dd3fc : 0xd6b88d, 24);
            vfx.spawnShockwave(wx, wz, ev.label?.includes('ICE') ? 0x38bdf8 : 0xfbbf24, 4.8);
            vfx.spawnPopup(wx, wz, ev.label || 'SHATTERED!', ev.label?.includes('ICE') ? '#7DD3FC' : '#FDE68A');
          } else if (ev.type === 'plate_arm') {
            vfx.spawnPopup(wx, wz, ev.label || 'TRAP ARMED!', '#F59E0B');
          } else if (ev.type === 'plate_trigger') {
            soundEngine.playExplosion();
            vfx.shakeIntensity = 0.28;
            vfx.spawnShockwave(wx, wz, 0xfbbf24, 6.2);
            vfx.spawnSparks(wx, 0.25, wz, 0x4ade80, 18);
          }
        },
      };

      const mpRigs = new Map<
        string,
        {
          rig: Combat3DRig;
          designKey: string;
          x: number;
          y: number;
          angle: number;
          hp: number;
          lastSnapElapsed: number;
          samples: { t: number; x: number; y: number; angle: number }[];
        }
      >();
      const mpProjMeshes: { mesh: THREE.Mesh; kind: string }[] = [];
      const mpProjMap = new Map<
        number,
        { mesh: THREE.Mesh; kind: string; ring?: THREE.Mesh; x: number; y: number; z: number; angle: number; tx: number; ty: number; tz: number; tangle: number; trailTimer: number }
      >();

      if (!isMultiplayer) {
        resetLocalBattle();
      } else {
        p1HpBar.group.visible = false;
        p2HpBar.group.visible = false;
      }

      const resizeObserver = new ResizeObserver(() => {
        if (!container) return;
        const w = container.clientWidth || 900;
        const h = container.clientHeight || 520;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        composer.setSize(w, h);
        bloomPass.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
      });
      resizeObserver.observe(container);

      const charredColor = new THREE.Color(0x1c1f26);
      const syncRigVisuals = (
        rig: Combat3DRig,
        bot: {
          hp: number;
          throttle: number;
          turn: number;
          boosting: boolean;
          abilityActive: boolean;
          abilityType: string;
          pistonAnim: number;
          empSlowed: boolean;
          brownout: boolean;
          overcharge?: boolean;
          hitFlashSec?: number;
          hitTiltX?: number;
          hitTiltZ?: number;
          airY?: number;
          flipSpinSec?: number;
          flippedSec?: number;
          meteorSlamPending?: boolean;
          overloadCharging?: boolean;
          cycloneActive?: boolean;
          burnActive?: boolean;
          frostSlowed?: boolean;
          parryActive?: boolean;
        },
        dt: number
      ) => {
        const nowMs = performance.now();
        rig.wheelMeshes.forEach((wm) => {
          wm.rotation.x -= bot.throttle * dt * 10;
        });
        rig.coolingFans.forEach((fan) => {
          fan.rotation.y += dt * (bot.boosting || bot.overcharge || bot.cycloneActive ? 30 : 12);
        });
        if (bot.overloadCharging) {
          const pulse = 0.65 + Math.sin(nowMs * 0.045) * 0.35;
          rig.hullMat.emissive.setHex(0x38bdf8);
          rig.hullMat.emissiveIntensity = pulse;
        } else if (bot.hitFlashSec && bot.hitFlashSec > 0) {
          rig.hullMat.emissive.setHex(0xffffff);
          rig.hullMat.emissiveIntensity = 0.78;
        } else if (bot.frostSlowed) {
          rig.hullMat.emissive.setHex(0x38bdf8);
          rig.hullMat.emissiveIntensity = 0.34 + Math.sin(nowMs * 0.01) * 0.1;
        } else if (bot.burnActive) {
          rig.hullMat.emissive.setHex(0xf97316);
          rig.hullMat.emissiveIntensity = 0.38 + Math.sin(nowMs * 0.025) * 0.16;
        } else if (bot.cycloneActive) {
          rig.hullMat.emissive.setHex(0xfbbf24);
          rig.hullMat.emissiveIntensity = 0.42;
        } else {
          rig.hullMat.emissive.setHex(0x000000);
          rig.hullMat.emissiveIntensity = 0;
        }
        // Subtle electric/impact jitter while struck
        if (bot.hitFlashSec && bot.hitFlashSec > 0.12) {
          rig.bodyTilt.position.x = (Math.random() - 0.5) * 0.09;
          rig.bodyTilt.position.z = (Math.random() - 0.5) * 0.09;
        } else {
          rig.bodyTilt.position.x = 0;
          rig.bodyTilt.position.z = 0;
        }
        const charFrac = bot.hp < 45 ? ((45 - Math.max(0, bot.hp)) / 45) * 0.48 : 0;
        rig.hullMat.color.copy(rig.baseHullColor).lerp(charredColor, charFrac);
        if (rig.lidarTurret) rig.lidarTurret.rotation.y += dt * 4.0;
        if (rig.spinnerWeapon) rig.spinnerWeapon.rotation.y += dt * (bot.pistonAnim > 0 ? 38 : 15);
        if (rig.pistonHead) {
          const baseZ = typeof rig.pistonHead.userData.baseZ === 'number' ? rig.pistonHead.userData.baseZ : -0.65;
          const swing = bot.pistonAnim > 0 ? Math.sin((bot.pistonAnim / 0.22) * Math.PI) : 0;
          if (rig.pistonHead.userData.swingHammer) {
            rig.pistonHead.position.z = baseZ;
            rig.pistonHead.rotation.x = -swing * 1.15;
          } else {
            rig.pistonHead.position.z = baseZ - swing * 0.42;
          }
        }

        if (bot.cycloneActive) {
          rig.bodyTilt.rotation.y += 28 * dt;
        } else {
          rig.bodyTilt.rotation.y = THREE.MathUtils.lerp(rig.bodyTilt.rotation.y, 0, 12 * dt);
        }

        if (bot.flipSpinSec && bot.flipSpinSec > 0) {
          rig.bodyTilt.rotation.x += 15.5 * dt;
          rig.bodyTilt.rotation.z = THREE.MathUtils.lerp(rig.bodyTilt.rotation.z, 0.35, 6 * dt);
        } else if (bot.flippedSec && bot.flippedSec > 0) {
          rig.bodyTilt.rotation.x = THREE.MathUtils.lerp(rig.bodyTilt.rotation.x, 0, 10 * dt);
          rig.bodyTilt.rotation.z = THREE.MathUtils.lerp(rig.bodyTilt.rotation.z, Math.PI, 12 * dt);
        } else if (bot.meteorSlamPending && (bot.airY ?? 0) > 0.2) {
          rig.bodyTilt.rotation.x = THREE.MathUtils.lerp(rig.bodyTilt.rotation.x, -0.55, 8 * dt);
          rig.bodyTilt.rotation.z = THREE.MathUtils.lerp(rig.bodyTilt.rotation.z, 0, 8 * dt);
        } else {
          const targetPitch = -bot.throttle * 0.065 + (bot.hitTiltX ?? 0);
          const targetRoll = -bot.turn * 0.08 + (bot.hitTiltZ ?? 0);
          rig.bodyTilt.rotation.x = THREE.MathUtils.lerp(rig.bodyTilt.rotation.x, targetPitch, 10 * dt);
          rig.bodyTilt.rotation.z = THREE.MathUtils.lerp(rig.bodyTilt.rotation.z, targetRoll, 10 * dt);
        }

        const fScale = bot.boosting ? 1.85 : Math.abs(bot.throttle) > 0.1 ? 0.95 : 0.25;
        rig.thrusterFlames.forEach((fl) => {
          fl.scale.set(fScale * 0.55, fScale + Math.random() * 0.25, fScale * 0.55);
          const m = fl.material as THREE.MeshBasicMaterial;
          m.color.setHex(bot.boosting ? 0xf97316 : 0x38bdf8);
        });

        const sMat = rig.shieldBubble.material as THREE.MeshBasicMaterial;
        if (bot.abilityActive && bot.abilityType === 'aegis_fortress') {
          sMat.color.setHex(0xfbbf24);
          sMat.opacity = 0.56 + Math.sin(nowMs * 0.016) * 0.14;
          rig.shieldBubble.scale.setScalar(1.22 + Math.sin(nowMs * 0.012) * 0.06);
          rig.shieldBubble.rotation.y += dt * 3.0;
        } else if (bot.parryActive) {
          sMat.opacity = 0;
          rig.shieldBubble.scale.setScalar(1.0);
        } else if (bot.abilityActive && bot.abilityType === 'kinetic_brace') {
          sMat.color.setHex(0x38bdf8);
          sMat.opacity = 0.46 + Math.sin(nowMs * 0.014) * 0.14;
          rig.shieldBubble.scale.setScalar(1.0 + Math.sin(nowMs * 0.01) * 0.04);
          rig.shieldBubble.rotation.y += dt * 2.4;
        } else if (bot.frostSlowed) {
          sMat.color.setHex(0xbae6fd);
          sMat.opacity = 0.28 + Math.sin(nowMs * 0.008) * 0.06;
          rig.shieldBubble.scale.setScalar(0.96);
          rig.shieldBubble.rotation.y += dt * 0.4;
        } else {
          sMat.opacity = 0;
          rig.shieldBubble.scale.setScalar(1.0);
          rig.shieldBubble.rotation.x = 0;
        }

        const aMat = rig.auraRing.material as THREE.MeshBasicMaterial;
        let auraScale = 1.0;
        if (bot.overloadCharging) {
          aMat.color.setHex(Math.sin(nowMs * 0.05) > 0 ? 0x38bdf8 : 0xffffff);
          aMat.opacity = 0.95;
          auraScale = 1.25 + Math.abs(Math.sin(nowMs * 0.035)) * 1.15;
        } else if (bot.cycloneActive) {
          aMat.color.setHex(0xfbbf24);
          aMat.opacity = 0.92;
          auraScale = 1.6 + Math.sin(nowMs * 0.04) * 0.22;
        } else if (bot.burnActive) {
          aMat.color.setHex(0xf97316);
          aMat.opacity = 0.72 + Math.sin(nowMs * 0.024) * 0.18;
          auraScale = 1.08 + Math.sin(nowMs * 0.018) * 0.08;
        } else if (bot.frostSlowed) {
          aMat.color.setHex(0x7dd3fc);
          aMat.opacity = 0.76;
          auraScale = 1.06;
        } else if (bot.parryActive) {
          aMat.color.setHex(0x38bdf8);
          aMat.opacity = 0.92;
          auraScale = 1.24 + Math.sin(nowMs * 0.028) * 0.1;
        } else if (bot.empSlowed) {
          aMat.color.setHex(0xc084fc);
          aMat.opacity = 0.78 + Math.sin(nowMs * 0.03) * 0.15;
        } else if (bot.brownout) {
          aMat.color.setHex(0xf59e0b);
          aMat.opacity = 0.65;
        } else if (bot.abilityActive) {
          const abilityColors: Record<string, number> = {
            overdrive_dash: 0x38bdf8,
            emp_pulse: 0xc084fc,
            kinetic_brace: 0xfbbf24,
            hydraulic_flipper: 0xfbbf24,
            napalm_surge: 0xf97316,
            gravity_slam: 0xf59e0b,
            vortex_pull: 0x8b5cf6,
            overload_burst: 0x38bdf8,
            oil_slick: 0x94a3b8,
            frost_nova: 0x7dd3fc,
            chain_lightning: 0x22d3ee,
            grapple_suplex: 0x34d399,
            saw_cyclone: 0xfbbf24,
            plasma_barrage: 0x38bdf8,
            orbital_beam: 0xe879f9,
            solar_flare: 0xfef08a,
            aegis_fortress: 0xfbbf24,
          };
          aMat.color.setHex(abilityColors[bot.abilityType] ?? 0x38bdf8);
          aMat.opacity = 0.88;
          auraScale = 1.18 + Math.sin(nowMs * 0.022) * 0.12;
        } else {
          aMat.opacity = 0;
        }
        rig.auraRing.scale.setScalar(auraScale);
      };

      const stepLocalFixed = (dt: number) => {
        if (hitStopSec > 0) {
          hitStopSec = Math.max(0, hitStopSec - dt);
          return;
        }

        // Boss cinematic intro pan freezes combat cleanly for 2.4s
        if (isBossFight && bossIntroSec > 0) {
          bossIntroSec = Math.max(0, bossIntroSec - dt);
          if (liveBannerTimer > 0) liveBannerTimer = Math.max(0, liveBannerTimer - dt);
          return;
        }

        elapsedSec += dt;
        if (collisionCooldown > 0) collisionCooldown -= dt;
        if (liveBannerTimer > 0) liveBannerTimer = Math.max(0, liveBannerTimer - dt);

        // --- Level 11 Omega Overlord: True 3-Phase Boss Mechanics ---
        if (isBossFight) {
          // Phase 2 at 65% HP: Pylon Shield Online!
          if (!bossPhase2Triggered && p2.hp > 0 && p2.hp <= p2MaxHp * 0.65) {
            bossPhase2Triggered = true;
            bossPhase = 2;
            p2.phaseTwoTriggered = true;
            bossShieldActive = true;
            if (bossShieldDome) bossShieldDome.visible = true;
            bossPylons.forEach((py) => {
              py.active = true;
              py.hp = py.maxHp;
              py.group.visible = true;
            });
            soundEngine.playEmp();
            vfx.shakeIntensity = 0.44;
            vfx.spawnShockwave(toWorldX(p2.x), toWorldZ(p2.y), 0xa855f7, 10.5);
            vfx.spawnPopup(toWorldX(p2.x), toWorldZ(p2.y) - 0.7, 'PHASE II: PYLON SHIELD!', '#C084FC');
            pushBanner('PHASE II: DESTROY 3 ENERGY PYLONS!', 3.2);
            logMsg('OMEGA PHASE II: Energy dome raised! Destroy the 3 glowing pylons!');
          }

          // Phase 3 at 30% HP: Core Overdrive!
          if (!bossPhase3Triggered && p2.hp > 0 && p2.hp <= p2MaxHp * 0.30) {
            bossPhase3Triggered = true;
            bossPhase = 3;
            p2.phaseTwoTriggered = true;
            bossShieldActive = false;
            if (bossShieldDome) bossShieldDome.visible = false;
            bossPylons.forEach((py) => {
              py.active = false;
              py.group.visible = false;
            });
            p2.overchargeSec = Math.max(p2.overchargeSec, 6.0);
            p2.energy = 100;
            p2.strikeCooldownSec = 0;
            p2.passives = { ...p2.passives, cooldownMult: Math.max(0.5, p2.passives.cooldownMult * 0.78) };
            bossCorePulseTimer = Math.min(bossCorePulseTimer, 4.5);
            soundEngine.playEmp();
            vfx.shakeIntensity = 0.56;
            vfx.spawnShockwave(toWorldX(p2.x), toWorldZ(p2.y), 0xf43f5e, 12.0);
            vfx.spawnPopup(toWorldX(p2.x), toWorldZ(p2.y) - 0.7, 'PHASE III: OVERDRIVE!', '#F43F5E');
            pushBanner('PHASE III: CORE OVERDRIVE!', 3.0);
            logMsg('OMEGA PHASE III: Core Overdrive unleashed!');
          }

          // Stagger countdown
          if (bossStaggerSec > 0) {
            bossStaggerSec = Math.max(0, bossStaggerSec - dt);
            if (Math.random() < 0.28) {
              vfx.spawnSparks(toWorldX(p2.x), toWorldZ(p2.y), 0xfacc15, 2);
            }
          }

          // Animate shield dome & pylon crystals + player ram/bump destruction
          if (p2.rig.root.userData.omegaParts) {
            const { chestCore, reactorRings } = p2.rig.root.userData.omegaParts as {
              chestCore: THREE.Mesh;
              reactorRings: THREE.Mesh[];
            };
            const pulse = 1 + Math.sin(elapsedSec * (bossPhase === 3 ? 9 : 4.2)) * 0.14;
            chestCore.scale.set(0.8 * pulse, 1.12 * pulse, 0.45 * pulse);
            reactorRings.forEach((r, idx) => {
              r.rotation.z += dt * (bossPhase === 3 ? 5.2 : 2.1) * (idx === 0 ? 1 : -1);
            });
          }
          if (bossShieldDome && bossShieldDome.visible) {
            bossShieldDome.rotation.y += dt * 0.9;
            bossShieldDome.scale.setScalar(1 + Math.sin(elapsedSec * 4.5) * 0.04);
          }

          if (bossShieldActive) {
            let aliveCount = 0;
            bossPylons.forEach((py) => {
              if (!py.active) return;
              py.crystal.rotation.y += dt * 2.4;
              py.crystal.position.y = 1.25 + Math.sin(elapsedSec * 3.8 + py.x) * 0.14;
              // Check player ram/bump against pylon
              const dPlayer = Math.hypot(p1.x - py.x, p1.y - py.y);
              if (dPlayer < 48) {
                const ramDmg = 28 * dt + (p1.boosting ? 24 : 12) * dt;
                py.hp -= ramDmg;
                if (Math.random() < 0.18) {
                  vfx.spawnSparks(toWorldX(py.x), toWorldZ(py.y), 0xc084fc, 3);
                }
              }
              if (py.hp <= 0) {
                py.active = false;
                py.group.visible = false;
                soundEngine.playExplosion();
                vfx.shakeIntensity = 0.34;
                vfx.spawnShockwave(toWorldX(py.x), toWorldZ(py.y), 0xc084fc, 5.5);
                vfx.spawnPopup(toWorldX(py.x), toWorldZ(py.y) - 0.5, 'PYLON DOWN!', '#38BDF8');
                const rem = bossPylons.filter((item) => item.active).length;
                pushBanner(`PYLON DESTROYED! (${bossPylons.length - rem}/${bossPylons.length})`, 2.0);
                logMsg(`Energy pylon destroyed! ${rem} remaining.`);
              } else {
                aliveCount++;
              }
            });
            if (aliveCount === 0) {
              bossShieldActive = false;
              if (bossShieldDome) bossShieldDome.visible = false;
              bossStaggerSec = 3.0;
              soundEngine.playEmp();
              vfx.shakeIntensity = 0.48;
              vfx.spawnShockwave(toWorldX(p2.x), toWorldZ(p2.y), 0xfacc15, 9.5);
              vfx.spawnPopup(toWorldX(p2.x), toWorldZ(p2.y) - 0.8, 'SHIELD SHATTERED!', '#FACC15');
              pushBanner('SHIELD SHATTERED! STAGGERED +50% DMG!', 2.6);
              logMsg('All pylons destroyed! Omega Overlord is STAGGERED!');
            }
          }

          // Railgun lock-on laser telegraph before Omega fires
          if (bossLaserLine) {
            if (bossStaggerSec <= 0 && p2.hp > 0 && p2.strikeCooldownSec > 0 && p2.strikeCooldownSec < 1.05) {
              bossLaserTelegraphSec = p2.strikeCooldownSec;
              const rad = (p2.angle * Math.PI) / 180;
              bossLaserLine.visible = true;
              bossLaserLine.position.set(
                toWorldX(p2.x) + Math.cos(rad) * 9,
                0.52,
                toWorldZ(p2.y) + Math.sin(rad) * 9
              );
              bossLaserLine.rotation.y = -rad;
              const mat = bossLaserLine.material as THREE.MeshBasicMaterial;
              if (bossLaserTelegraphSec < 0.3) {
                mat.color.setHex(0xfacc15);
                mat.opacity = 0.95;
              } else {
                mat.color.setHex(0xef4444);
                mat.opacity = 0.45 + Math.sin(elapsedSec * 28) * 0.2;
              }
            } else {
              bossLaserLine.visible = false;
            }
          }

          // Interactive Core Pulse Shockwave from center of The Obsidian Core
          bossCorePulseTimer -= dt;
          if (bossCoreTelegraphSec > 0) {
            bossCoreTelegraphSec = Math.max(0, bossCoreTelegraphSec - dt);
            if (bossCoreRing) {
              bossCoreRing.visible = true;
              const pct = bossCoreTelegraphSec / 2.0;
              const sc = 1.2 + pct * 6.5;
              bossCoreRing.scale.set(sc, sc, 1);
              const rMat = bossCoreRing.material as THREE.MeshBasicMaterial;
              rMat.color.setHex(bossPhase === 3 ? 0xf43f5e : 0xc084fc);
              rMat.opacity = 0.4 + (1 - pct) * 0.5;
            }
            if (bossCoreTelegraphSec <= 0) {
              if (bossCoreRing) bossCoreRing.visible = false;
              soundEngine.playEmp();
              vfx.shakeIntensity = 0.38;
              vfx.spawnShockwave(0, 0, bossPhase === 3 ? 0xf43f5e : 0xc084fc, 13.5);
              // Hit player if not dashing/boosting/shielded
              const dCenter = Math.hypot(p1.x - ARENA_CENTER_X, p1.y - ARENA_CENTER_Y);
              if (dCenter < 310 && !p1.boosting && p1.abilityActiveSec <= 0) {
                p1.hp = Math.max(0, p1.hp - (bossPhase === 3 ? 12 : 9));
                const angOut = Math.atan2(p1.y - ARENA_CENTER_Y, p1.x - ARENA_CENTER_X);
                p1.vx += Math.cos(angOut) * 260;
                p1.vy += Math.sin(angOut) * 260;
                vfx.spawnPopup(toWorldX(p1.x), toWorldZ(p1.y) - 0.5, 'CORE PULSE!', '#F43F5E');
              } else if (dCenter < 310) {
                vfx.spawnPopup(toWorldX(p1.x), toWorldZ(p1.y) - 0.5, 'DODGED!', '#34D399');
              }
            }
          } else if (bossCorePulseTimer <= 0 && p2.hp > 0) {
            bossCoreTelegraphSec = 2.0;
            bossCorePulseTimer = bossPhase === 3 ? 10 : 15;
            pushBanner('WARNING: CORE PULSE CHARGING!', 2.0);
          }

          // Overcharge Repair Cell pickup on outer ring
          if (!bossCellPos) {
            bossOverchargeTimer -= dt;
            if (bossOverchargeTimer <= 0 && p1.hp < 95) {
              const ang = Math.random() * Math.PI * 2;
              bossCellPos = {
                x: ARENA_CENTER_X + Math.cos(ang) * 290,
                y: ARENA_CENTER_Y + Math.sin(ang) * 165,
              };
              if (bossCellMesh) {
                bossCellMesh.position.set(toWorldX(bossCellPos.x), 0.72, toWorldZ(bossCellPos.y));
                bossCellMesh.visible = true;
              }
              logMsg('Overcharge Repair Cell spawned on the outer ring!');
            }
          } else {
            if (bossCellMesh) {
              bossCellMesh.rotation.y += dt * 2.8;
              bossCellMesh.position.y = 0.72 + Math.sin(elapsedSec * 4) * 0.14;
            }
            if (Math.hypot(p1.x - bossCellPos.x, p1.y - bossCellPos.y) < 44) {
              p1.hp = Math.min(100, p1.hp + 18);
              p1.overchargeSec = Math.max(p1.overchargeSec, 2.5);
              bossCellPos = null;
              bossOverchargeTimer = 14;
              if (bossCellMesh) bossCellMesh.visible = false;
              soundEngine.playParry();
              vfx.spawnPopup(toWorldX(p1.x), toWorldZ(p1.y) - 0.5, '+18 HP OVERCHARGE!', '#34D399');
              pushBanner('OVERCHARGE CELL COLLECTED (+18 HP)', 1.8);
            }
          }
        }

        for (let i = 0; i < 2; i++) {
          const bot = i === 0 ? p1 : p2;
          if (bot.abilityCooldownSec > 0) bot.abilityCooldownSec = Math.max(0, bot.abilityCooldownSec - dt);
          if (bot.abilityActiveSec > 0) bot.abilityActiveSec = Math.max(0, bot.abilityActiveSec - dt);
          if (bot.strikeCooldownSec > 0) bot.strikeCooldownSec = Math.max(0, bot.strikeCooldownSec - dt);
          if (bot.secondaryStrikeCooldownSec > 0) bot.secondaryStrikeCooldownSec = Math.max(0, bot.secondaryStrikeCooldownSec - dt);
          if (bot.contactSawCooldownSec > 0) bot.contactSawCooldownSec = Math.max(0, bot.contactSawCooldownSec - dt);
          if (bot.pistonAnimSec > 0) bot.pistonAnimSec = Math.max(0, bot.pistonAnimSec - dt);
          if (bot.sawCooldownSec > 0) bot.sawCooldownSec = Math.max(0, bot.sawCooldownSec - dt);
          if (bot.flipperCooldownSec > 0) bot.flipperCooldownSec = Math.max(0, bot.flipperCooldownSec - dt);
          if (bot.wallSlamCooldownSec > 0) bot.wallSlamCooldownSec = Math.max(0, bot.wallSlamCooldownSec - dt);
          if (bot.empSlowSec > 0) bot.empSlowSec = Math.max(0, bot.empSlowSec - dt);
          if (bot.frostSlowSec > 0) bot.frostSlowSec = Math.max(0, bot.frostSlowSec - dt);
          if (bot.telegraphSec > 0) bot.telegraphSec = Math.max(0, bot.telegraphSec - dt);
          if (bot.comboTimerSec > 0) {
            bot.comboTimerSec = Math.max(0, bot.comboTimerSec - dt);
            if (bot.comboTimerSec <= 0) bot.comboCount = 0;
          }
          bot.energyRegenMult = bot.passives.energyRegenMult + (bot.comboCount >= 3 ? 0.2 : 0) + (i === 0 && gauntletBuffRef.current === 'surge' ? 0.25 : 0);
          bot.lastDamagedSec += dt;
          if (bot.passives.hpRegenPerSec > 0 && bot.hp > 0 && bot.hp < 100 && bot.lastDamagedSec >= 2.0) {
            bot.hp = Math.min(100, bot.hp + bot.passives.hpRegenPerSec * dt);
          }
          if (bot.knockbackLockSec > 0) bot.knockbackLockSec = Math.max(0, bot.knockbackLockSec - dt);
          if (bot.parryWindowSec > 0) bot.parryWindowSec = Math.max(0, bot.parryWindowSec - dt);
          if (bot.overchargeSec > 0) bot.overchargeSec = Math.max(0, bot.overchargeSec - dt);
          if (bot.hitFlashSec > 0) bot.hitFlashSec = Math.max(0, bot.hitFlashSec - dt);
          bot.hitTiltX *= Math.exp(-14 * dt);
          bot.hitTiltZ *= Math.exp(-14 * dt);
          if (bot.burnSec > 0) {
            bot.burnSec = Math.max(0, bot.burnSec - dt * bot.passives.burnDecayMult);
            const burnDmg = 3.2 * dt;
            bot.hp = Math.max(0, bot.hp - burnDmg);
            if (i === 1) telemetry.damageDealt += burnDmg * 0.5;
          }
          // Vertical air / flip / Meteor Slam physics
          if (bot.flipSpinSec > 0) bot.flipSpinSec = Math.max(0, bot.flipSpinSec - dt);
          if (bot.flippedSec > 0 && bot.airY <= 0.01) {
            bot.flippedSec = Math.max(0, bot.flippedSec - dt);
            bot.vx *= 0.88;
            bot.vy *= 0.88;
          }
          if (bot.airY > 0 || bot.airVy > 0) {
            bot.airVy -= 28 * dt;
            bot.airY += bot.airVy * dt;
            if (bot.airY <= 0) {
              bot.airY = 0;
              bot.airVy = 0;
              const wx = toWorldX(bot.x);
              const wz = toWorldZ(bot.y);
              if (bot.meteorSlamPending) {
                bot.meteorSlamPending = false;
                const foe = i === 0 ? p2 : p1;
                soundEngine.playPulverizer();
                vfx.spawnCraterImpact(wx, wz, 0xf59e0b, 2.8);
                vfx.spawnPopup(wx, wz, 'CRATER SLAM!', '#F59E0B');
                const d = Math.hypot(foe.x - bot.x, foe.y - bot.y);
                if (d <= 245) {
                  const ang = Math.atan2(foe.y - bot.y, foe.x - bot.x);
                  foe.vx += Math.cos(ang) * 360;
                  foe.vy += Math.sin(ang) * 360;
                  foe.airVy = 8.4;
                  foe.flipSpinSec = 0.5;
                  foe.knockbackLockSec = 0.55;
                  foe.hp = Math.max(0, foe.hp - 18);
                  checkDebrisDrop(foe);
                  if (i === 0) telemetry.damageDealt += 18;
                  else telemetry.damageTaken += 18;
                }
              } else {
                bot.hp = Math.max(0, bot.hp - 5);
                soundEngine.playCollision();
                vfx.spawnShockwave(wx, wz, 0xfbbf24, 5.2);
                vfx.shakeIntensity = Math.max(vfx.shakeIntensity, 0.35);
              }
            }
          }
          if (bot.cycloneSec > 0) {
            bot.cycloneSec = Math.max(0, bot.cycloneSec - dt);
            const foe = i === 0 ? p2 : p1;
            const myOwner = i === 0 ? 'p1' : 'p2';
            // Deflect incoming projectiles around the spinning razor tornado!
            for (let bi = laserBolts.length - 1; bi >= 0; bi--) {
              const bl = laserBolts[bi];
              if (bl.owner !== myOwner && Math.hypot(bl.x - bot.x, bl.y - bot.y) <= 105) {
                bl.owner = myOwner;
                bl.vx = -bl.vx * 1.15;
                bl.vy = -bl.vy * 1.15;
                vfx.spawnSparks(toWorldX(bl.x), 0.45, toWorldZ(bl.y), 0xfbbf24, 6);
              }
            }
            if (Math.random() < 0.35) {
              vfx.spawnSparks(toWorldX(bot.x), 0.35, toWorldZ(bot.y), 0xfbbf24, 3);
              vfx.spawnCycloneBlades(toWorldX(bot.x), toWorldZ(bot.y));
            }
            if (Math.hypot(foe.x - bot.x, foe.y - bot.y) <= 165) {
              const shred = 15 * dt;
              foe.hp = Math.max(0, foe.hp - shred);
              const ang = Math.atan2(foe.y - bot.y, foe.x - bot.x);
              foe.vx += Math.cos(ang) * 95 * dt;
              foe.vy += Math.sin(ang) * 95 * dt;
              if (i === 0) telemetry.damageDealt += shred;
              else telemetry.damageTaken += shred;
            }
          }
          // Core Overload charge & detonation
          if (bot.overloadChargeSec > 0) {
            bot.overloadChargeSec = Math.max(0, bot.overloadChargeSec - dt);
            if (Math.random() < 0.45) {
              vfx.spawnSparks(toWorldX(bot.x), 0.55, toWorldZ(bot.y), 0x38bdf8, 4);
            }
            if (bot.overloadChargeSec <= 0) {
              const foe = i === 0 ? p2 : p1;
              const lowHpBonus = bot.hp < 35 ? 1.55 : 1.0;
              const wx = toWorldX(bot.x);
              const wz = toWorldZ(bot.y);
              soundEngine.playExplosion();
              vfx.spawnOverloadBlast(wx, wz, lowHpBonus > 1 ? 0xf97316 : 0x38bdf8);
              vfx.spawnPopup(wx, wz, lowHpBonus > 1 ? 'OVERDRIVE DETONATE!' : 'CORE OVERLOAD!', '#38BDF8');
              // Vaporize enemy projectiles within blast radius
              for (let bi = laserBolts.length - 1; bi >= 0; bi--) {
                const bl = laserBolts[bi];
                if (bl.owner !== (i === 0 ? 'p1' : 'p2') && Math.hypot(bl.x - bot.x, bl.y - bot.y) <= 280) {
                  scene.remove(bl.mesh);
                  laserBolts.splice(bi, 1);
                }
              }
              const d = Math.hypot(foe.x - bot.x, foe.y - bot.y);
              if (d <= 280) {
                const ang = Math.atan2(foe.y - bot.y, foe.x - bot.x);
                const dmg = Math.round(20 * lowHpBonus);
                foe.vx += Math.cos(ang) * 440;
                foe.vy += Math.sin(ang) * 440;
                foe.airVy = 6.5;
                foe.flipSpinSec = 0.4;
                foe.knockbackLockSec = 0.55;
                foe.hp = Math.max(0, foe.hp - dmg);
                checkDebrisDrop(foe);
                if (i === 0) telemetry.damageDealt += dmg;
                else telemetry.damageTaken += dmg;
              }
            }
          }
        }

        // Tick persistent Napalm fire pools
        for (let fi = firePools.length - 1; fi >= 0; fi--) {
          const fp = firePools[fi];
          fp.life -= dt;
          fp.emberTimer -= dt;
          const frac = Math.max(0, fp.life / fp.maxLife);
          (fp.mesh.material as THREE.MeshBasicMaterial).opacity = 0.42 * frac;
          (fp.ring.material as THREE.MeshBasicMaterial).opacity = 0.78 * frac * (0.8 + 0.2 * Math.sin(elapsedSec * 14));
          if (fp.emberTimer <= 0) {
            fp.emberTimer = 0.22;
            vfx.spawnSparks(toWorldX(fp.x) + (Math.random() - 0.5) * 1.4, 0.12, toWorldZ(fp.y) + (Math.random() - 0.5) * 1.4, 0xf97316, 2);
          }
          const victim = fp.owner === 'p1' ? p2 : p1;
          if (Math.hypot(victim.x - fp.x, victim.y - fp.y) <= fp.r + 22) {
            victim.burnSec = Math.max(victim.burnSec, 1.8);
            const dot = 9.5 * dt;
            victim.hp = Math.max(0, victim.hp - dot);
            victim.energy = Math.max(0, victim.energy - 5 * dt);
            if (fp.owner === 'p1') telemetry.damageDealt += dot;
            else telemetry.damageTaken += dot;
          }
          if (fp.life <= 0) {
            scene.remove(fp.mesh, fp.ring);
            fp.mesh.geometry.dispose();
            (fp.mesh.material as THREE.Material).dispose();
            fp.ring.geometry.dispose();
            (fp.ring.material as THREE.Material).dispose();
            firePools.splice(fi, 1);
          }
        }

        // Tick persistent Singularity Vortex fields
        for (let vi = vortexFields.length - 1; vi >= 0; vi--) {
          const vf = vortexFields[vi];
          vf.life -= dt;
          const frac = Math.max(0, vf.life / vf.maxLife);
          vf.outerRing.rotation.z += dt * 5.2;
          vf.core.rotation.z -= dt * 8.5;
          vf.core.scale.setScalar(0.85 + 0.2 * Math.sin(elapsedSec * 10));
          (vf.outerRing.material as THREE.MeshBasicMaterial).opacity = 0.55 * frac;
          (vf.core.material as THREE.MeshBasicMaterial).opacity = 0.85 * frac;
          const victim = vf.owner === 'p1' ? p2 : p1;
          const dx = vf.x - victim.x;
          const dy = vf.y - victim.y;
          const dist = Math.hypot(dx, dy);
          if (dist < vf.r && dist > 6) {
            const nx = dx / dist;
            const ny = dy / dist;
            const pull = (1 - dist / vf.r) * 340 * dt;
            victim.vx += (nx * pull - ny * pull * 0.45);
            victim.vy += (ny * pull + nx * pull * 0.45);
            victim.energy = Math.max(0, victim.energy - 6.5 * dt);
            if (dist < 62) {
              const dmg = 8 * dt;
              victim.hp = Math.max(0, victim.hp - dmg);
              if (vf.owner === 'p1') telemetry.damageDealt += dmg;
              else telemetry.damageTaken += dmg;
            }
          }
          if (vf.life <= 0) {
            vfx.spawnShockwave(toWorldX(vf.x), toWorldZ(vf.y), 0xa78bfa, 6.2);
            scene.remove(vf.group);
            disposeObject(vf.group);
            vortexFields.splice(vi, 1);
          }
        }

        // Tick persistent Oil Slicks (low-grip spin-out + chain-ignite on fire!)
        for (let oi = oilSlicks.length - 1; oi >= 0; oi--) {
          const ol = oilSlicks[oi];
          ol.life -= dt;
          const frac = Math.max(0, ol.life / ol.maxLife);
          (ol.mesh.material as THREE.MeshBasicMaterial).opacity = 0.78 * frac;
          (ol.ring.material as THREE.MeshBasicMaterial).opacity = 0.35 * frac;
          const victim = ol.owner === 'p1' ? p2 : p1;
          const inOil = Math.hypot(victim.x - ol.x, victim.y - ol.y) <= ol.r + 22;
          if (inOil) {
            victim.angularVel += (Math.sin(elapsedSec * 9) > 0 ? 1 : -1) * 280 * dt;
            victim.vx *= 1.015;
            victim.vy *= 1.015;
          }
          // Chain-ignite if victim is burning OR any fire pool overlaps!
          const touchedFire =
            (inOil && victim.burnSec > 0) ||
            firePools.some((fp) => Math.hypot(fp.x - ol.x, fp.y - ol.y) <= fp.r + ol.r * 0.75);
          if (touchedFire) {
            spawnFirePool(ol.x, ol.y, ol.r, 4.5, ol.owner);
            vfx.spawnFireBurst(toWorldX(ol.x), toWorldZ(ol.y), 2.5);
            vfx.spawnPopup(toWorldX(ol.x), toWorldZ(ol.y), 'OIL IGNITED!', '#F97316');
            soundEngine.playExplosion();
            scene.remove(ol.mesh, ol.ring);
            ol.mesh.geometry.dispose();
            (ol.mesh.material as THREE.Material).dispose();
            ol.ring.geometry.dispose();
            (ol.ring.material as THREE.Material).dispose();
            oilSlicks.splice(oi, 1);
            continue;
          }
          if (ol.life <= 0) {
            scene.remove(ol.mesh, ol.ring);
            ol.mesh.geometry.dispose();
            (ol.mesh.material as THREE.Material).dispose();
            ol.ring.geometry.dispose();
            (ol.ring.material as THREE.Material).dispose();
            oilSlicks.splice(oi, 1);
          }
        }

        // Tick sleek hexagonal kinetic Defense Shield
        for (let di = defenseWraps.length - 1; di >= 0; di--) {
          const dw = defenseWraps[di];
          dw.life -= dt;
          const progress = 1 - Math.max(0, dw.life / dw.maxLife);
          const fade = progress < 0.12 ? progress / 0.12 : dw.life < 0.22 ? dw.life / 0.22 : 1;
          const scale = progress < 0.14 ? 0.76 + (progress / 0.14) * 0.26 : 1.02;
          dw.group.position.set(toWorldX(dw.bot.x), dw.bot.airY + 0.52, toWorldZ(dw.bot.y));
          dw.group.scale.setScalar(scale);
          dw.shell.rotation.y += dt * 0.65;
          hexShieldTex.offset.y -= dt * 0.35;
          dw.ring.position.y = Math.sin(progress * Math.PI) * 0.42 - 0.12;
          (dw.shell.material as THREE.MeshBasicMaterial).opacity = 0.72 * fade;
          (dw.ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
          if (dw.life <= 0) {
            scene.remove(dw.group);
            disposeObject(dw.group);
            defenseWraps.splice(di, 1);
          }
        }

        const distToEnemy = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const p1EnemyAngle = relativeBearingDeg(p1.x, p1.y, p1.angle, p2.x, p2.y);
        const p2EnemyAngle = relativeBearingDeg(p2.x, p2.y, p2.angle, p1.x, p1.y);

        // Player Input (Keyboard + Virtual Touch Input)
        let p1Throttle = 0;
        let p1Strafe = 0;
        let p1Turn = 0;
        let p1Cap = 100;
        p1.boosting = false;

        if (controlModeRef.current === 'manual') {
          const v = virtualInputRef.current;
          if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) p1Throttle = 1;
          else if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) p1Throttle = -0.75;
          else if (v.throttle !== 0) p1Throttle = v.throttle;

          if (pressedKeys.has('KeyQ')) p1Strafe = -0.75;
          else if (pressedKeys.has('KeyE')) p1Strafe = 0.75;
          else if (v.strafe !== 0) p1Strafe = v.strafe;

          if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) p1Turn = -1;
          else if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) p1Turn = 1;
          else if (v.turn !== 0) p1Turn = v.turn;

          const boost = pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight') || v.boost;
          if (p1Turn !== 0) {
            p1.angle += p1Turn * (boost || p1.overchargeSec > 0 ? 260 : 220) * p1.passives.turnRateMult * dt;
          } else if (pointerActive && cameraModeRef.current !== 'chase') {
            // Continuous cursor tracking ONLY in fixed-angle cameras ('top' / 'pit').
            // In 'chase' mode the camera rotates with p1.angle, so tracking screen cursor
            // every frame creates an infinite spin loop.
            const liveAim = updateAimFromPointer(lastPointerClientX, lastPointerClientY);
            if (liveAim !== null) {
              let targetDeg = liveAim;
              // Optional subtle magnetism when autoAimAssist is active
              if (autoAimRef.current && distToEnemy <= p1.weapon.rangePx * p1.passives.weaponRangeMult) {
                const enemyDeg = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
                let diffToEnemy = (enemyDeg - liveAim) % 360;
                if (diffToEnemy > 180) diffToEnemy -= 360;
                if (diffToEnemy < -180) diffToEnemy += 360;
                if (Math.abs(diffToEnemy) <= 10) targetDeg = enemyDeg;
              }
              const aimDiff = relativeBearingDeg(p1.x, p1.y, p1.angle, p1.x + Math.cos((targetDeg * Math.PI) / 180) * 100, p1.y + Math.sin((targetDeg * Math.PI) / 180) * 100);
              if (Math.abs(aimDiff) > 1.5) {
                p1.angle = clampAngleDelta(p1.angle, targetDeg, (boost ? 420 : 340) * p1.passives.turnRateMult * dt);
              }
            }
          }

          // Hold-to-fire & input buffer so clicks near end of cooldown always fire immediately
          if (primaryFireBufferSec > 0) primaryFireBufferSec = Math.max(0, primaryFireBufferSec - dt);
          if (secondaryFireBufferSec > 0) secondaryFireBufferSec = Math.max(0, secondaryFireBufferSec - dt);
          if (pointerHeldPrimary || primaryFireBufferSec > 0) {
            if (p1.strikeCooldownSec <= 0 && p1.energy >= p1.weapon.energyCost) {
              tryStrike(p1, p2, true);
              primaryFireBufferSec = 0;
            }
          }
          if (pointerHeldSecondary || secondaryFireBufferSec > 0) {
            if (p1.secondaryWeapon && p1.secondaryStrikeCooldownSec <= 0 && p1.energy >= p1.secondaryWeapon.energyCost) {
              trySecondaryStrike(p1, p2, true);
              secondaryFireBufferSec = 0;
            }
          }

          // Update live laser sightline & reticle color/cooldown feedback
          {
            const aimRad = (p1.angle * Math.PI) / 180;
            const maxRange = Math.max(110, p1.weapon.rangePx * p1.passives.weaponRangeMult);
            const endAx = p1.x + Math.cos(aimRad) * maxRange;
            const endAy = p1.y + Math.sin(aimRad) * maxRange;
            const losHit = segmentBlockedByPillar(p1.x, p1.y, endAx, endAy, pillars, 2);
            const enemyLos = segmentBlockedByPillar(p1.x, p1.y, p2.x, p2.y, pillars, 2);
            const aimBearing = Math.abs(relativeBearingDeg(p1.x, p1.y, p1.angle, p2.x, p2.y));
            const lockedOnEnemy = distToEnemy <= maxRange && aimBearing <= 14 && !enemyLos.blocked;

            const sightEndX = lockedOnEnemy ? p2.x : losHit.hitX;
            const sightEndY = lockedOnEnemy ? p2.y : losHit.hitY;

            const posAttr = aimLineGeo.attributes.position as THREE.BufferAttribute;
            posAttr.setXYZ(0, toWorldX(p1.x), 0.36, toWorldZ(p1.y));
            posAttr.setXYZ(1, toWorldX(sightEndX), 0.36, toWorldZ(sightEndY));
            posAttr.needsUpdate = true;
            aimLine.visible = true;

            const cdFrac = Math.min(1, p1.strikeCooldownSec / Math.max(0.1, p1.weapon.cooldownSec));
            const ready = cdFrac <= 0.02;

            if (lockedOnEnemy) {
              aimLineMat.color.setHex(0xf43f5e);
              aimLineMat.opacity = 0.85;
              reticleMat.color.setHex(0xf43f5e);
            } else if (losHit.blocked) {
              aimLineMat.color.setHex(0xf59e0b);
              aimLineMat.opacity = 0.65;
              reticleMat.color.setHex(0xf59e0b);
            } else {
              aimLineMat.color.setHex(0x38bdf8);
              aimLineMat.opacity = 0.45;
              reticleMat.color.setHex(ready ? 0xfbbf24 : 0x94a3b8);
            }

            if (pointerActive && lastAimAngleDeg !== null && cameraModeRef.current !== 'chase') {
              const scale = ready ? (lockedOnEnemy ? 1.18 : 1.0) : 0.72 + (1 - cdFrac) * 0.28;
              reticle.scale.setScalar(scale);
              reticle.visible = true;
              reticleInnerDot.visible = true;
              reticleInnerMat.color.setHex(lockedOnEnemy ? 0xf43f5e : ready ? 0x22c55e : 0x64748b);
              reticleInnerDot.scale.setScalar(ready ? 1.0 : Math.max(0.25, 1 - cdFrac));
            } else {
              reticle.visible = false;
              reticleInnerDot.visible = false;
            }
          }

          if (
            (p1.overchargeSec > 0 || (boost && !p1.brownout && p1.energy > 4)) &&
            (Math.abs(p1Throttle) > 0 || Math.abs(p1Strafe) > 0)
          ) {
            p1.boosting = true;
            if (p1.overchargeSec <= 0) p1.energy = Math.max(0, p1.energy - 8 * p1.passives.boostDrainMult * dt);
          }
        } else {
          const out = p1Interp.step(dt, {
            distancePx: distToEnemy,
            obstacleDetected: distToEnemy < p1.sensorRange,
            touchActivated: distToEnemy < 58,
            batteryPct: p1.energy,
            enemyDistancePx: distToEnemy,
            enemyAngleDeg: p1EnemyAngle,
            selfHpPct: p1.hp,
            arenaCenterDistPx: Math.hypot(p1.x - ARENA_CENTER_X, p1.y - ARENA_CENTER_Y),
            abilityReady: p1.abilityCooldownSec <= 0 && p1.energy >= p1.ability.energyCost,
          });
          p1Throttle = out.throttle;
          p1Strafe = out.strafe || 0;
          p1Cap = out.speedCapPct;
          if (out.turnDeltaDeg !== 0) p1.angle += out.turnDeltaDeg;
          if (out.activateAbility) tryAbility(p1, p2, true);
          if (out.performStrike) tryStrike(p1, p2, true);
          if (autoAimRef.current && out.turnDeltaDeg === 0) {
            const diff = relativeBearingDeg(p1.x, p1.y, p1.angle, p2.x, p2.y);
            p1.angle += Math.sign(diff) * Math.min(Math.abs(diff), 95 * dt);
          }
        }

        // Opponent AI
        let p2Throttle = 0.88;
        let p2Strafe = 0;
        let p2Cap = 100;
        if (p2Interp) {
          const out2 = p2Interp.step(dt, {
            distancePx: distToEnemy,
            obstacleDetected: distToEnemy < p2.sensorRange,
            touchActivated: distToEnemy < 58,
            batteryPct: p2.energy,
            enemyDistancePx: distToEnemy,
            enemyAngleDeg: p2EnemyAngle,
            selfHpPct: p2.hp,
            arenaCenterDistPx: Math.hypot(p2.x - ARENA_CENTER_X, p2.y - ARENA_CENTER_Y),
            abilityReady: p2.abilityCooldownSec <= 0 && p2.energy >= p2.ability.energyCost,
          });
          p2Throttle = out2.throttle;
          p2Strafe = out2.strafe || 0;
          p2Cap = out2.speedCapPct;
          if (out2.turnDeltaDeg !== 0) p2.angle += out2.turnDeltaDeg;
          if (out2.activateAbility) tryAbility(p2, p1, false);
          if (out2.performStrike) tryStrike(p2, p1, false);
          if (out2.turnDeltaDeg === 0) {
            const diff = relativeBearingDeg(p2.x, p2.y, p2.angle, p1.x, p1.y);
            p2.angle += Math.sign(diff) * Math.min(Math.abs(diff), 110 * dt);
          }
        } else {
          aiStrafeTimer -= dt;
          if (aiStrafeTimer <= 0) {
            aiStrafeTimer = 1.35 + Math.random() * 1.1;
            aiStrafeDir *= -1;
          }

          const activeW =
            p2.secondaryWeapon && p2.strikeCooldownSec > 0.2 && p2.secondaryStrikeCooldownSec <= 0
              ? p2.secondaryWeapon
              : p2.weapon;
          const optMin = activeW.optimalRangeMinPx ?? 48;
          const optMax = activeW.optimalRangeMaxPx ?? Math.max(90, activeW.rangePx * 0.85);
          const isRangedW =
            activeW.type === 'railgun_slug' ||
            activeW.type === 'plasma_laser' ||
            activeW.type === 'missile_salvo' ||
            activeW.type === 'cryo_beam' ||
            activeW.type === 'grapple_harpoon' ||
            activeW.type === 'cluster_mortar' ||
            activeW.type === 'vulcan_burst';

          const projSpd =
            activeW.type === 'plasma_laser'
              ? 620
              : activeW.type === 'missile_salvo'
                ? 440
                : activeW.type === 'railgun_slug'
                  ? 980
                  : activeW.type === 'vulcan_burst'
                    ? 860
                    : activeW.type === 'grapple_harpoon'
                      ? 760
                      : activeW.type === 'scatter_flak'
                        ? 690
                        : 0;
          const leadT = projSpd > 0 ? Math.min(0.45, distToEnemy / projSpd) : 0;
          const aimX = p1.x + p1.vx * leadT;
          const aimY = p1.y + p1.vy * leadT;

          let navX = p1.x;
          let navY = p1.y;
          let forceFullThrottle = false;
          const enemyLineBlocked = segmentBlockedByPillar(p2.x, p2.y, p1.x, p1.y, pillars, 6).blocked;

          if (mode === 'sumo' && Math.hypot(p2.x - ARENA_CENTER_X, p2.y - ARENA_CENTER_Y) > currentSumoRadius - 56) {
            navX = ARENA_CENTER_X;
            navY = ARENA_CENTER_Y;
            forceFullThrottle = true;
          } else if (
            repairCratePos &&
            (p2.hp < 68 || p2.energy < 35) &&
            Math.hypot(p2.x - repairCratePos.x, p2.y - repairCratePos.y) < distToEnemy + 60
          ) {
            navX = repairCratePos.x;
            navY = repairCratePos.y;
            forceFullThrottle = true;
          } else if (mode === 'capture_flag') {
            navX = p2.hasFlag ? CTF_RIGHT_BASE_X : flagPos.x;
            navY = p2.hasFlag ? ARENA_CENTER_Y : flagPos.y;
            forceFullThrottle = p2.hasFlag;
          } else if (mode === 'king_of_arena' && Math.hypot(p2.x - ARENA_CENTER_X, p2.y - ARENA_CENTER_Y) > KING_ZONE_RADIUS - 15) {
            navX = ARENA_CENTER_X + Math.cos(elapsedSec * 1.1) * 55;
            navY = ARENA_CENTER_Y + Math.sin(elapsedSec * 1.1) * 55;
          } else if (isRangedW) {
            if (enemyLineBlocked) {
              const sideAng = Math.atan2(p1.y - p2.y, p1.x - p2.x) + aiStrafeDir * 0.95;
              navX = p2.x + Math.cos(sideAng) * 180;
              navY = p2.y + Math.sin(sideAng) * 180;
              p2Strafe = aiStrafeDir * 0.85;
            } else if (distToEnemy < optMin - 18) {
              p2Throttle = -0.65;
              p2Strafe = aiStrafeDir * 0.7;
            } else if (distToEnemy <= optMax) {
              p2Throttle = 0.25;
              p2Strafe = aiStrafeDir * 0.82;
            } else {
              p2Throttle = 0.95;
              p2Strafe = aiStrafeDir * 0.35;
            }
          } else if (
            activeW.type === 'flame_sweep' ||
            activeW.type === 'arc_emitter' ||
            activeW.type === 'scatter_flak' ||
            activeW.type === 'sonic_repulsor'
          ) {
            if (enemyLineBlocked) {
              p2Strafe = aiStrafeDir * 0.9;
              p2Throttle = 0.85;
            } else if (distToEnemy < optMin) {
              p2Throttle = -0.35;
              p2Strafe = aiStrafeDir * 0.85;
            } else if (distToEnemy <= optMax) {
              p2Throttle = 0.52;
              p2Strafe = aiStrafeDir * 0.72;
            } else {
              p2Throttle = 0.96;
            }
          } else {
            p2Throttle = 1.0;
            p2Strafe = distToEnemy < 130 ? aiStrafeDir * 0.45 : 0;
          }

          if (forceFullThrottle) p2Throttle = 1.0;

          // --- Unique Boss Fighting Styles (makes every Story Mode level play distinctly) ---
          const oppName = opponent?.name || '';
          const hpFrac = p2.hp / Math.max(1, p2MaxHp);
          const wave = Math.sin(elapsedSec * 2.1);

          if (oppName.includes('Volt-01')) {
            // Level 1 (Recon Kiter): wide predictable loops with short breathing pauses
            p2Strafe = aiStrafeDir * 0.68;
            if (distToEnemy < 165) p2Throttle = -0.35;
            else if (distToEnemy > 260) p2Throttle = 0.78;
            else p2Throttle = wave > 0.3 ? 0.35 : -0.15;
          } else if (oppName.includes('Razorback')) {
            // Level 2 (Flank Sprinter): rapid alternating side-flips & aggressive lunges
            const rapidDir = Math.sin(elapsedSec * 3.4) >= 0 ? 1 : -1;
            p2Strafe = rapidDir * 0.95;
            p2Throttle = p1.strikeCooldownSec > 0.25 ? 1.0 : distToEnemy > 130 ? 0.92 : -0.45;
          } else if (oppName.includes('Bastion')) {
            // Level 3 (Sumo Bull): zero backing off, relentless ramming pressure
            p2Throttle = 1.0;
            p2Strafe = distToEnemy < 120 ? 0 : aiStrafeDir * 0.18;
          } else if (oppName.includes('Cinder')) {
            // Level 4 (Berserk Pyro): slow stalk then sudden charge surge; faster below 50% HP
            const surging = Math.sin(elapsedSec * 1.45) > 0.15 || hpFrac < 0.5;
            p2Throttle = surging ? 1.0 : 0.42;
            p2Strafe = aiStrafeDir * (surging ? 0.35 : 0.85);
            if (hpFrac < 0.5 && p2.strikeCooldownSec > 0.1) p2.strikeCooldownSec -= dt * 0.28;
          } else if (oppName.includes('Glacier')) {
            // Level 5 (Cryo Sniper / Kiter): maintains long range and retreats fast when rushed
            if (distToEnemy < 230) {
              p2Throttle = -0.92;
              p2Strafe = aiStrafeDir * 0.9;
            } else if (distToEnemy > 340) {
              p2Throttle = 0.6;
              p2Strafe = aiStrafeDir * 0.7;
            } else {
              p2Throttle = 0.15;
              p2Strafe = aiStrafeDir * 0.95;
            }
          } else if (oppName.includes('Arc Weaver')) {
            // Level 6 (Orbit Disruptor): weaves tightly around the center capture ring
            const orbitDir = Math.sin(elapsedSec * 1.7) >= 0 ? 1 : -1;
            const ringAng = elapsedSec * 1.25 * orbitDir;
            navX = ARENA_WIDTH / 2 + Math.cos(ringAng) * 140;
            navY = ARENA_HEIGHT / 2 + Math.sin(ringAng) * 140;
            p2Throttle = 0.92;
            p2Strafe = orbitDir * 0.9;
          } else if (oppName.includes('Gravity Warden')) {
            // Level 7 (Siege Mid-Boss): oscillating telegraph pause then massive slam charge
            const cycle = elapsedSec % 4.0;
            if (cycle < 1.1) {
              p2Throttle = 0.22;
              p2Strafe = aiStrafeDir * 0.65;
            } else {
              p2Throttle = 1.0;
              p2Strafe = aiStrafeDir * 0.12;
            }
          } else if (oppName.includes('Viper Stalker')) {
            // Level 8 (Flank Assassin): loops behind the player's rear blind spot, strikes, then peels out
            const p1Rad = (p1.angle * Math.PI) / 180;
            const behindX = p1.x - Math.cos(p1Rad) * 110;
            const behindY = p1.y - Math.sin(p1Rad) * 110;
            const peeling = p2.strikeCooldownSec > 0.35 && distToEnemy < 165;
            if (peeling) {
              p2Throttle = -0.88;
              p2Strafe = aiStrafeDir * 0.98;
            } else {
              navX = Math.max(84, Math.min(ARENA_WIDTH - 84, behindX));
              navY = Math.max(84, Math.min(ARENA_HEIGHT - 84, behindY));
              p2Throttle = 1.0;
              p2Strafe = aiStrafeDir * 0.85;
            }
          } else if (oppName.includes('Solaris Aegis')) {
            // Level 9 (Fortress Defender): guards between player and center relic zone
            navX = (p1.x + ARENA_WIDTH / 2) * 0.5;
            navY = (p1.y + ARENA_HEIGHT / 2) * 0.5;
            p2Throttle = 0.82;
            p2Strafe = aiStrafeDir * 0.55;
          } else if (oppName.includes('Crimson Sentinel')) {
            // Level 10 (Enraging Berserker): relentless escalation below 60% HP
            const enraged = hpFrac < 0.6;
            p2Throttle = enraged ? 1.0 : 0.78;
            p2Strafe = aiStrafeDir * (enraged ? 0.65 : 0.88);
            if (enraged && p2.strikeCooldownSec > 0.08) p2.strikeCooldownSec -= dt * 0.35;
          }

          let steerX = navX - p2.x;
          let steerY = navY - p2.y;
          const goalDist = Math.hypot(steerX, steerY) || 1;
          steerX /= goalDist;
          steerY /= goalDist;

          for (const pil of pillars) {
            const pdx = p2.x - pil.x;
            const pdy = p2.y - pil.y;
            const pdist = Math.hypot(pdx, pdy);
            const avoidR = pil.r + 65;
            if (pdist < avoidR && pdist > 0.1) {
              const w = (avoidR - pdist) / avoidR;
              steerX += (pdx / pdist) * w * 2.1;
              steerY += (pdy / pdist) * w * 2.1;
            }
          }
          if (p2.x < 78) steerX += (78 - p2.x) / 48;
          if (p2.x > ARENA_WIDTH - 78) steerX -= (p2.x - (ARENA_WIDTH - 78)) / 48;
          if (p2.y < 78) steerY += (78 - p2.y) / 48;
          if (p2.y > ARENA_HEIGHT - 78) steerY -= (p2.y - (ARENA_HEIGHT - 78)) / 48;

          const faceTargetX = isRangedW || distToEnemy < optMax + 45 ? aimX : p2.x + steerX * 120;
          const faceTargetY = isRangedW || distToEnemy < optMax + 45 ? aimY : p2.y + steerY * 120;
          const turnDiff = relativeBearingDeg(p2.x, p2.y, p2.angle, faceTargetX, faceTargetY);
          const styleTurnMult = aiStyle === 'skirmisher' ? 0.72 : aiStyle === 'boss' ? 1.25 : aiStyle === 'hunter' ? 1.15 : 1.0;
          const turnRate = (175 + Math.min(45, p2.stabilityStat * 0.4)) * styleTurnMult;
          p2.angle += Math.sign(turnDiff) * Math.min(Math.abs(turnDiff), turnRate * dt);

          const enemyFrosted = p1.frostSlowSec > 0;

          if (p2.abilityCooldownSec <= 0 && p2.energy >= p2.ability.energyCost && Math.random() < aiAbilityChance) {
            if (p2.ability.type === 'kinetic_brace' && distToEnemy < 140 && (p1.strikeCooldownSec <= 0.15 || distToEnemy < 75)) {
              tryAbility(p2, p1, false);
            } else if (p2.ability.type === 'emp_pulse' && distToEnemy <= 195) {
              tryAbility(p2, p1, false);
            } else if (p2.ability.type === 'overdrive_dash' && distToEnemy > 150 && distToEnemy < 380 && Math.abs(p2EnemyAngle) < 25) {
              tryAbility(p2, p1, false);
            }
          }

          const fireEnemyLoSBlocked = segmentBlockedByPillar(p2.x, p2.y, p1.x, p1.y, pillars, 2).blocked;
          const aimErrDeg =
            Math.abs(relativeBearingDeg(p2.x, p2.y, p2.angle, aimX, aimY)) + (aiAimErrorDeg > 0 ? Math.random() * aiAimErrorDeg * 0.35 : 0);
          const maxPrimaryCone =
            p2.weapon.type === 'railgun_slug' || p2.weapon.type === 'grapple_harpoon'
              ? 10
              : p2.weapon.type === 'plasma_laser' ||
                  p2.weapon.type === 'missile_salvo' ||
                  p2.weapon.type === 'vulcan_burst' ||
                  p2.weapon.type === 'cluster_mortar'
                ? 16
                : p2.weapon.type === 'seismic_hammer'
                  ? 180
                  : p2.weapon.type === 'cryo_beam'
                    ? 24
                    : 46;
          const primaryNeedsLoS =
            p2.weapon.type === 'railgun_slug' ||
            p2.weapon.type === 'plasma_laser' ||
            p2.weapon.type === 'arc_emitter' ||
            p2.weapon.type === 'flame_sweep' ||
            p2.weapon.type === 'cryo_beam' ||
            p2.weapon.type === 'vulcan_burst' ||
            p2.weapon.type === 'grapple_harpoon' ||
            p2.weapon.type === 'scatter_flak';
          if (
            p2.strikeCooldownSec <= 0 &&
            distToEnemy <= p2.weapon.rangePx &&
            aimErrDeg <= maxPrimaryCone &&
            (!primaryNeedsLoS || !fireEnemyLoSBlocked)
          ) {
            const needsTelegraph = p2.weapon.type === 'railgun_slug' || p2.weapon.type === 'grapple_harpoon';
            if (needsTelegraph && p2.telegraphSec <= 0) {
              p2.telegraphSec = 0.3;
              const tRad = (p2.angle * Math.PI) / 180;
              vfx.spawnBeam(
                toWorldX(p2.x + Math.cos(tRad) * 28),
                toWorldZ(p2.y + Math.sin(tRad) * 28),
                toWorldX(p2.x + Math.cos(tRad) * Math.min(p2.weapon.rangePx, 650)),
                toWorldZ(p2.y + Math.sin(tRad) * Math.min(p2.weapon.rangePx, 650)),
                0xef4444,
                0.04,
                0.28
              );
            } else if (!needsTelegraph || p2.telegraphSec <= 0.06) {
              p2.telegraphSec = 0;
              tryStrike(p2, p1, false);
            }
          }

          if (p2.secondaryWeapon && p2.secondaryStrikeCooldownSec <= 0) {
            const secW = p2.secondaryWeapon;
            const secCone =
              secW.type === 'seismic_hammer'
                ? 180
                : secW.type === 'railgun_slug' || secW.type === 'grapple_harpoon'
                  ? 11
                  : 38;
            const secNeedsLoS = secW.type !== 'missile_salvo' && secW.type !== 'seismic_hammer' && secW.type !== 'cluster_mortar';
            const hunterWait = aiStyle === 'hunter' && secW.type === 'grapple_harpoon' && !enemyFrosted && p2.strikeCooldownSec < 0.8;
            if (!hunterWait && distToEnemy <= secW.rangePx && aimErrDeg <= secCone && (!secNeedsLoS || !fireEnemyLoSBlocked)) {
              trySecondaryStrike(p2, p1, false);
            }
          }
        }

        // Integrate Kinematics + Wall Slam + Pillars + Pads + Environment Obstacles
        const activeEnv = themeRef.current;
        if (activeEnv === 'cryo_vault' || activeEnv === 'overgrown_ruin') {
          const expectedKind = activeEnv === 'cryo_vault' ? 'cryo_crystal' : 'sandstone_ruin';
          if (localEnvBarriers.length === 0 || localEnvBarriers[0].kind !== expectedKind) {
            localEnvBarriers = getEnvBreakableBarriers(activeEnv, mode, effectiveLayout).map((b) => ({
              id: b.id,
              x: b.x,
              y: b.y,
              r: b.r,
              hp: b.maxHp,
              maxHp: b.maxHp,
              kind: b.kind,
            }));
          }
        }
        if (activeEnv === 'overgrown_ruin' && localEnvPlates.length === 0) {
          localEnvPlates = getEnvPressurePlates('overgrown_ruin', mode).map((p) => ({
            id: p.id,
            x: p.x,
            y: p.y,
            r: p.r,
            armingSec: 0,
            cooldownSec: 0,
          }));
        }

        [
          { b: p1, thr: p1Throttle, str: p1Strafe, turn: p1Turn, cap: p1Cap, isP1: true },
          { b: p2, thr: p2Throttle, str: p2Strafe, turn: 0, cap: p2Cap, isP1: false },
        ].forEach(({ b, thr, str, turn, cap, isP1 }) => {
          b.lastThrottle = thr;
          b.lastTurn = turn;
          const { wallSlamDmg, inCryoPool, brokenBarriers } = integrateBotKinematics(
            b,
            { throttle: thr, strafe: str, speedCapPct: cap },
            dt,
            pillars,
            pads,
            {
              environment: activeEnv,
              mode,
              layout: effectiveLayout,
              elapsedSec,
              barriers: localEnvBarriers,
            }
          );
          if (inCryoPool && b.burnSec > 0) {
            b.burnSec = Math.max(0, b.burnSec - dt * 2.5);
          }
          for (const br of brokenBarriers) {
            soundEngine.playCollision();
            vfx.spawnSparks(toWorldX(br.x), 0.45, toWorldZ(br.y), br.kind === 'cryo_crystal' ? 0x7dd3fc : 0xd6b88d, 24);
            vfx.spawnShockwave(toWorldX(br.x), toWorldZ(br.y), br.kind === 'cryo_crystal' ? 0x38bdf8 : 0xfbbf24, 4.8);
            vfx.spawnPopup(toWorldX(br.x), toWorldZ(br.y), br.kind === 'cryo_crystal' ? 'ICE SHATTERED!' : 'RUIN COLLAPSED!', '#7DD3FC');
            logMsg(`${br.kind === 'cryo_crystal' ? 'Cryo monolith shattered' : 'Sandstone cover collapsed'}!`);
          }
          if (isP1) {
            const spd = Math.hypot(b.vx, b.vy);
            if (spd > telemetry.peakSpeed) telemetry.peakSpeed = Math.round(spd);
          }
          if (wallSlamDmg > 0) {
            if (isP1) telemetry.damageTaken += wallSlamDmg;
            else {
              telemetry.damageDealt += wallSlamDmg;
              p1.score += wallSlamDmg * 4;
            }
            soundEngine.playCollision();
            vfx.spawnSparks(toWorldX(b.x), 0.35, toWorldZ(b.y), 0xf59e0b, 12);
            vfx.spawnPopup(toWorldX(b.x), toWorldZ(b.y), `WALL SLAM -${wallSlamDmg}`, '#F59E0B');
            logMsg(`${b.name} suffered a Wall Slam (-${wallSlamDmg})`);
          }

          for (const fl of flipperPlates) {
            if (Math.hypot(b.x - fl.x, b.y - fl.y) <= fl.r + 16 && b.flipperCooldownSec <= 0) {
              b.flipperCooldownSec = 1.6;
              const ang = Math.atan2(ARENA_CENTER_Y - fl.y, ARENA_CENTER_X - fl.x);
              b.vx = Math.cos(ang) * 400;
              b.vy = Math.sin(ang) * 400;
              b.knockbackLockSec = 0.26;
              fl.timer = 0.22;
              soundEngine.playFlipper();
              vfx.spawnPopup(toWorldX(b.x), toWorldZ(b.y), 'FLIPPER!', '#FBBF24');
            }
          }

          for (const sw of sawBlades) {
            const sdx = b.x - sw.x;
            const sdy = b.y - sw.y;
            const sdist = Math.hypot(sdx, sdy);
            if (sdist <= sw.r + 18 && b.sawCooldownSec <= 0) {
              b.sawCooldownSec = 0.6;
              b.hp = Math.max(0, b.hp - 9);
              if (isP1) telemetry.damageTaken += 9;
              else {
                telemetry.damageDealt += 9;
                p1.score += 40;
              }
              const nx = sdx / Math.max(1, sdist);
              const ny = sdy / Math.max(1, sdist);
              b.vx = nx * 240;
              b.vy = ny * 240;
              b.knockbackLockSec = 0.16;
              soundEngine.playCollision();
              vfx.spawnSparks(toWorldX(sw.x), 0.25, toWorldZ(sw.y), 0xef4444, 14);
              vfx.spawnPopup(toWorldX(b.x), toWorldZ(b.y), 'KILLSAW -9', '#EF4444');
            }
          }
        });

        for (const fl of flipperPlates) {
          if (fl.timer > 0) {
            fl.timer = Math.max(0, fl.timer - dt);
            fl.mesh.rotation.x = fl.y < ARENA_CENTER_Y ? -0.45 : 0.45;
          } else {
            fl.mesh.rotation.x = THREE.MathUtils.lerp(fl.mesh.rotation.x, 0, 12 * dt);
          }
        }

        // Corner Hydraulic Pulverizers with 0.45s warning telegraph
        for (const pv of pulverizers) {
          if (pv.cooldownSec > 0) pv.cooldownSec = Math.max(0, pv.cooldownSec - dt);
          if (pv.timer > 0) {
            pv.timer = Math.max(0, pv.timer - dt);
            pv.arm.rotation.x = THREE.MathUtils.lerp(pv.arm.rotation.x, 0, 18 * dt);
          } else if (pv.armingSec > 0) {
            pv.armingSec = Math.max(0, pv.armingSec - dt);
            const cockAng = pv.sideZ * 1.05;
            pv.arm.rotation.x = THREE.MathUtils.lerp(pv.arm.rotation.x, cockAng, 14 * dt);
            pv.ringMat.color.setHex(0xef4444);
            pv.ringMat.opacity = 0.55 + 0.45 * Math.sin(performance.now() * 0.035);
            if (pv.armingSec <= 0) {
              pv.cooldownSec = 2.6;
              pv.timer = 0.28;
              pv.ringMat.color.setHex(0xf59e0b);
              pv.ringMat.opacity = 0.72;
              soundEngine.playPulverizer();
              vfx.shakeIntensity = 0.36;
              vfx.spawnShockwave(toWorldX(pv.x), toWorldZ(pv.y), 0xf59e0b, 5.2);
              vfx.spawnFloorDecal(toWorldX(pv.x), toWorldZ(pv.y), 0.75, 0x0f172a, 6.0, 0.55);
              vfx.spawnSparks(toWorldX(pv.x), 0.3, toWorldZ(pv.y), 0xf59e0b, 18);

              for (let bi = 0; bi < 2; bi++) {
                const tgt = bi === 0 ? p1 : p2;
                if (Math.hypot(tgt.x - pv.x, tgt.y - pv.y) <= pv.r + 18) {
                  const pDmg = 16 * (1 - tgt.durabilityStat * 0.003);
                  tgt.hp = Math.max(0, tgt.hp - pDmg);
                  tgt.knockbackLockSec = 0.28;
                  const kAng = Math.atan2(ARENA_CENTER_Y - pv.y, ARENA_CENTER_X - pv.x);
                  tgt.vx = Math.cos(kAng) * 260;
                  tgt.vy = Math.sin(kAng) * 260;
                  tgt.hitFlashSec = 0.14;
                  checkDebrisDrop(tgt);
                  hitStopSec = Math.max(hitStopSec, 0.045);
                  if (bi === 0) telemetry.damageTaken += Math.round(pDmg);
                  else {
                    telemetry.damageDealt += Math.round(pDmg);
                    p1.score += 65;
                  }
                  vfx.spawnPopup(toWorldX(tgt.x), toWorldZ(tgt.y), `PULVERIZED -${Math.round(pDmg)}`, '#F59E0B');
                  logMsg(`${tgt.name} crushed by Pulverizer (-${Math.round(pDmg)})`);
                }
              }
            }
          } else {
            const restAng = pv.y < ARENA_CENTER_Y ? -0.65 : 0.65;
            pv.arm.rotation.x = THREE.MathUtils.lerp(pv.arm.rotation.x, restAng, 6 * dt);
            pv.ringMat.color.setHex(0xf59e0b);
            pv.ringMat.opacity = 0.72;
            if (pv.cooldownSec <= 0) {
              const triggered = [p1, p2].some((tgt) => Math.hypot(tgt.x - pv.x, tgt.y - pv.y) <= pv.r + 16);
              if (triggered) {
                pv.armingSec = 0.45;
              vfx.spawnPopup(toWorldX(pv.x), toWorldZ(pv.y), 'CRUSHER!', '#EF4444');
              }
            }
          }
        }

        // Overgrown Ruin: Pressure-Plate Kinetic Shock Traps
        if (activeEnv === 'overgrown_ruin' && localEnvPlates.length > 0) {
          const plateRes = stepPressurePlates(localEnvPlates, [p1, p2], dt);
          for (const ap of plateRes.armedPlates) {
            vfx.spawnPopup(toWorldX(ap.x), toWorldZ(ap.y), 'TRAP ARMED!', '#F59E0B');
          }
          for (const tp of plateRes.triggeredPlates) {
            soundEngine.playExplosion();
            vfx.shakeIntensity = 0.28;
            vfx.spawnShockwave(toWorldX(tp.plate.x), toWorldZ(tp.plate.y), 0xfbbf24, 6.2);
            vfx.spawnSparks(toWorldX(tp.plate.x), 0.25, toWorldZ(tp.plate.y), 0x4ade80, 18);
            for (const h of tp.hits) {
              const tgt = h.botIndex === 0 ? p1 : p2;
              tgt.hitFlashSec = 0.14;
              checkDebrisDrop(tgt);
              if (h.botIndex === 0) telemetry.damageTaken += h.dmg;
              else {
                telemetry.damageDealt += h.dmg;
                p1.score += 55;
              }
              vfx.spawnPopup(toWorldX(tgt.x), toWorldZ(tgt.y), `SHOCK TRAP -${h.dmg}`, '#4ADE80');
              logMsg(`${tgt.name} triggered ancient shock trap (-${h.dmg})`);
            }
          }
        }

        // Tire Drift / Ice Spray Decals
        skidTimer += dt;
        if (skidTimer >= 0.055) {
          skidTimer = 0;
          for (const b of [p1, p2]) {
            const radB = (b.angle * Math.PI) / 180;
            const latSpd = Math.abs(-Math.sin(radB) * b.vx + Math.cos(radB) * b.vy);
            if (latSpd > 88 || b.knockbackLockSec > 0) {
              const onIce =
                activeEnv === 'cryo_vault' &&
                cryoPoolSpecs.some((pool) => Math.hypot(b.x - pool.x, b.y - pool.y) <= pool.r);
              vfx.spawnFloorDecal(toWorldX(b.x), toWorldZ(b.y), 0.22, onIce ? 0xbae6fd : 0x090d14, 2.2, onIce ? 0.5 : 0.42);
            }
          }
        }

        // Passive Kinetic Spinner Buzzsaw Contact Shred
        [
          { sawBot: p1, prey: p2, isP1: true },
          { sawBot: p2, prey: p1, isP1: false },
        ].forEach(({ sawBot, prey, isP1 }) => {
          const hasSpinner =
            sawBot.weapon.type === 'kinetic_spinner' || sawBot.secondaryWeapon?.type === 'kinetic_spinner';
          if (!hasSpinner || sawBot.contactSawCooldownSec > 0) return;
          const sDist = Math.hypot(prey.x - sawBot.x, prey.y - sawBot.y);
          const sBear = Math.abs(relativeBearingDeg(sawBot.x, sawBot.y, sawBot.angle, prey.x, prey.y));
          if (sDist <= 62 && sBear <= 58) {
            sawBot.contactSawCooldownSec = 0.24;
            const sawDmg = applyWeaponDamage(4.2, prey, sawBot, isP1, 0.1, 1);
            vfx.spawnSparks(toWorldX((sawBot.x + prey.x) / 2), 0.35, toWorldZ((sawBot.y + prey.y) / 2), 0xfbbf24, 9);
            if (sawDmg > 0) vfx.spawnPopup(toWorldX(prey.x), toWorldZ(prey.y), `SHRED -${Math.round(sawDmg)}`, '#FBBF24');
          }
        });

        // Bot-to-Bot Collision (via shared resolveBotToBotCollision)
        const col = resolveBotToBotCollision(p1, p2, collisionCooldown <= 0);
        if (col.damaged) {
          collisionCooldown = 0.34;
          telemetry.collisions += 1;
          soundEngine.playCollision();
          p1.hitFlashSec = 0.09;
          p2.hitFlashSec = 0.09;
          checkDebrisDrop(p1);
          checkDebrisDrop(p2);
          if (col.relSpd > 195) hitStopSec = Math.max(hitStopSec, 0.045);
          telemetry.damageTaken += Math.round(col.dmgToP1);
          telemetry.damageDealt += Math.round(col.dmgToP2);
          p1.score += Math.round(col.dmgToP2 * 2.5);
          p2.score += Math.round(col.dmgToP1 * 2.5);

          if (col.p1Parried) {
            soundEngine.playParry();
            vfx.spawnPopup(toWorldX(p1.x), toWorldZ(p1.y), 'PARRY SLAM!', '#38BDF8');
          }
          if (col.p2Parried) {
            soundEngine.playParry();
            vfx.spawnPopup(toWorldX(p2.x), toWorldZ(p2.y), 'PARRY SLAM!', '#38BDF8');
          }
          // Head-on Clash feedback when both bots collide at high speed
          if (col.relSpd > 240 && !col.p1Parried && !col.p2Parried) {
            soundEngine.playParry();
            vfx.spawnShockwave(toWorldX((p1.x + p2.x) * 0.5), toWorldZ((p1.y + p2.y) * 0.5), 0xfde047, 5.2);
            pushBanner('HEAVY CLASH!', 1.2);
          }
          // Passive Spiked Capacitor Plating (Thorns damage reflect on collision)
          if (p1.passives.thornsDamage > 0 && p2.hp > 0) {
            p2.hp = Math.max(0, p2.hp - p1.passives.thornsDamage);
            p2.lastDamagedSec = 0;
            telemetry.damageDealt += p1.passives.thornsDamage;
            vfx.spawnPopup(toWorldX(p2.x), toWorldZ(p2.y) - 0.3, `THORNS -${p1.passives.thornsDamage}`, '#F43F5E');
          }
          if (p2.passives.thornsDamage > 0 && p1.hp > 0) {
            p1.hp = Math.max(0, p1.hp - p2.passives.thornsDamage);
            p1.lastDamagedSec = 0;
            telemetry.damageTaken += p2.passives.thornsDamage;
            vfx.spawnPopup(toWorldX(p1.x), toWorldZ(p1.y) - 0.3, `THORNS -${p2.passives.thornsDamage}`, '#F43F5E');
          }
          if (p1.passives.ramDamageMult > 1.0 && col.dmgToP2 > 0 && p2.hp > 0) {
            const extra = col.dmgToP2 * (p1.passives.ramDamageMult - 1.0);
            p2.hp = Math.max(0, p2.hp - extra);
            telemetry.damageDealt += Math.round(extra);
          }
          if (p2.passives.ramDamageMult > 1.0 && col.dmgToP1 > 0 && p1.hp > 0) {
            const extra = col.dmgToP1 * (p2.passives.ramDamageMult - 1.0);
            p1.hp = Math.max(0, p1.hp - extra);
            telemetry.damageTaken += Math.round(extra);
          }

          // Capture the Flag drop on heavy collision (matching MP)
          if (mode === 'capture_flag' && col.relSpd > 150) {
            if (p1.hasFlag && col.dmgToP1 > 9) {
              p1.hasFlag = false;
              flagPos = { x: p1.x, y: p1.y };
              vfx.spawnPopup(toWorldX(p1.x), toWorldZ(p1.y), 'FLAG DROPPED!', '#F87171');
              logMsg(`${p1.name} dropped the Energy Core!`);
            } else if (p2.hasFlag && col.dmgToP2 > 9) {
              p2.hasFlag = false;
              flagPos = { x: p2.x, y: p2.y };
              vfx.spawnPopup(toWorldX(p2.x), toWorldZ(p2.y), 'FLAG DROPPED!', '#A3E635');
              logMsg(`${p2.name} dropped the Energy Core!`);
            }
          }

          const mx = toWorldX((p1.x + p2.x) / 2);
          const mz = toWorldZ((p1.y + p2.y) / 2);
          vfx.spawnSparks(mx, 0.38, mz, 0xfbbf24, 16);
          vfx.spawnPopup(toWorldX(p2.x), toWorldZ(p2.y), `-${Math.round(col.dmgToP2)}`, '#A3E635');
          vfx.spawnPopup(toWorldX(p1.x), toWorldZ(p1.y), `-${Math.round(col.dmgToP1)}`, '#F87171');
          vfx.shakeIntensity = Math.min(0.32, 0.12 + col.relSpd * 0.0005);
        }

        // Laser / Homing Missile Projectiles Step
        for (let i = laserBolts.length - 1; i >= 0; i--) {
          const lb = laserBolts[i];
          const target = lb.owner === 'p1' ? p2 : p1;
          const attacker = lb.owner === 'p1' ? p1 : p2;

          if (lb.isHoming) {
            const spd = Math.hypot(lb.vx, lb.vy) || 440;
            const desiredAng = Math.atan2(target.y - lb.y, target.x - lb.x);
            const curAng = Math.atan2(lb.vy, lb.vx);
            let dAng = desiredAng - curAng;
            while (dAng > Math.PI) dAng -= Math.PI * 2;
            while (dAng < -Math.PI) dAng += Math.PI * 2;
            const nextAng = curAng + Math.sign(dAng) * Math.min(Math.abs(dAng), 2.8 * dt);
            lb.vx = Math.cos(nextAng) * spd;
            lb.vy = Math.sin(nextAng) * spd;
            lb.mesh.rotation.z = -nextAng + Math.PI / 2;
          }

          lb.life -= dt;
          lb.x += lb.vx * dt;
          lb.y += lb.vy * dt;
          const arcY =
            lb.arcHeight && lb.maxLife
              ? 0.36 + Math.sin(Math.PI * Math.max(0, Math.min(1, 1 - lb.life / lb.maxLife))) * lb.arcHeight
              : 0.36;
          lb.mesh.position.set(toWorldX(lb.x), arcY, toWorldZ(lb.y));
          if (lb.targetRingMesh && lb.maxLife) {
            const progress = Math.max(0, Math.min(1, 1 - lb.life / lb.maxLife));
            const pulse = 0.9 + Math.sin(progress * Math.PI * 10) * 0.12;
            const scale = (1.6 - progress * 0.65) * pulse;
            lb.targetRingMesh.scale.setScalar(scale);
          }
          lb.trailTimer = (lb.trailTimer ?? 0) + dt;
          if (lb.trailTimer >= 0.045 && (lb.isHoming || lb.label === 'MORTAR' || lb.label === 'VULCAN' || lb.label === 'YANK')) {
            lb.trailTimer = 0;
            vfx.spawnSparks(toWorldX(lb.x), arcY, toWorldZ(lb.y), lb.colorHex || 0xfb7185, 2);
          }

          let rm = lb.life <= 0 || lb.x < 18 || lb.x > ARENA_WIDTH - 18 || lb.y < 18 || lb.y > ARENA_HEIGHT - 18;
          let hitPillar = false;
          if (!rm && !lb.ignoresPillars) {
            for (const pil of pillars) {
              if (Math.hypot(lb.x - pil.x, lb.y - pil.y) <= pil.r + 4) {
                vfx.spawnSparks(toWorldX(lb.x), 0.36, toWorldZ(lb.y), lb.colorHex || 0x38bdf8, 8);
                hitPillar = true;
                rm = true;
                break;
              }
            }
          }
          if (!rm && localEnvBarriers.length > 0) {
            for (const bar of localEnvBarriers) {
              if (bar.hp <= 0) continue;
              if (Math.hypot(lb.x - bar.x, lb.y - bar.y) <= bar.r + 4) {
                bar.hp = Math.max(0, bar.hp - Math.round(lb.damage * 1.1));
                vfx.spawnSparks(toWorldX(lb.x), 0.36, toWorldZ(lb.y), bar.kind === 'cryo_crystal' ? 0x7dd3fc : 0xd6b88d, 10);
                if (bar.hp <= 0) {
                  vfx.spawnShockwave(toWorldX(bar.x), toWorldZ(bar.y), bar.kind === 'cryo_crystal' ? 0x38bdf8 : 0xfbbf24, 4.8);
                  vfx.spawnPopup(toWorldX(bar.x), toWorldZ(bar.y), bar.kind === 'cryo_crystal' ? 'ICE SHATTERED!' : 'RUIN COLLAPSED!', '#7DD3FC');
                }
                hitPillar = true;
                rm = true;
                break;
              }
            }
          }
          if (!rm && activeEnv === 'orbital_deck') {
            const pods = getEnvCargoPods('orbital_deck', mode, elapsedSec);
            const mags = getEnvMagnetPylons('orbital_deck', mode, effectiveLayout);
            for (const pod of pods) {
              if (Math.hypot(lb.x - pod.x, lb.y - pod.y) <= pod.r + 4) {
                vfx.spawnSparks(toWorldX(lb.x), 0.36, toWorldZ(lb.y), 0xfbbf24, 9);
                hitPillar = true;
                rm = true;
                break;
              }
            }
            if (!rm) {
              for (const mag of mags) {
                if (Math.hypot(lb.x - mag.x, lb.y - mag.y) <= mag.coreRadius + 4) {
                  vfx.spawnSparks(toWorldX(lb.x), 0.36, toWorldZ(lb.y), 0x38bdf8, 9);
                  hitPillar = true;
                  rm = true;
                  break;
                }
              }
            }
          }
          const directHit = !rm && Math.hypot(lb.x - target.x, lb.y - target.y) <= 28;
          if (directHit || (lb.splashRadius && (rm || hitPillar))) {
            const distToTarget = Math.hypot(lb.x - target.x, lb.y - target.y);
            if (directHit) {
              const dmg = applyWeaponDamage(
                lb.damage,
                target,
                attacker,
                lb.owner === 'p1',
                lb.armorPiercePct ?? 0,
                lb.shieldBreakMult ?? 1
              );
              if (lb.pullTarget) {
                const pdx = attacker.x - target.x;
                const pdy = attacker.y - target.y;
                const pdist = Math.max(1, Math.hypot(pdx, pdy));
                target.vx = (pdx / pdist) * 440;
                target.vy = (pdy / pdist) * 440;
                target.knockbackLockSec = Math.max(target.knockbackLockSec, 0.36);
                vfx.spawnBeam(toWorldX(attacker.x), toWorldZ(attacker.y), toWorldX(target.x), toWorldZ(target.y), 0x34d399, 0.09, 0.32);
              } else if (lb.knockbackMult && lb.knockbackMult >= 0.5) {
                const spdMag = Math.max(1, Math.hypot(lb.vx, lb.vy));
                target.vx += (lb.vx / spdMag) * 230 * lb.knockbackMult;
                target.vy += (lb.vy / spdMag) * 230 * lb.knockbackMult;
              }
              if (lb.burnOnHitSec) target.burnSec = Math.max(target.burnSec, lb.burnOnHitSec);
              if (lb.frostOnHitSec) target.frostSlowSec = Math.max(target.frostSlowSec, lb.frostOnHitSec);
              soundEngine.playCollision();
              const hitColor = lb.colorHex || 0x38bdf8;
              const hexCss = `#${hitColor.toString(16).padStart(6, '0')}`;
              vfx.spawnSparks(toWorldX(lb.x), 0.36, toWorldZ(lb.y), hitColor, 14);
              if (dmg > 0) vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), `${lb.label || 'LASER'} -${Math.round(dmg)}`, hexCss);
              if (lb.splashRadius) {
                vfx.spawnShockwave(toWorldX(lb.x), toWorldZ(lb.y), 0xfb7185, 3.2);
                vfx.spawnFloorDecal(toWorldX(lb.x), toWorldZ(lb.y), 0.75, 0x090d14, 7.5, 0.65);
              }
              rm = true;
            } else if (lb.splashRadius && distToTarget <= lb.splashRadius) {
              const falloff = Math.max(0.35, 1 - (distToTarget / lb.splashRadius) * 0.55);
              const dmg = applyWeaponDamage(lb.damage * falloff, target, attacker, lb.owner === 'p1', 0, 1);
              if (lb.burnOnHitSec) target.burnSec = Math.max(target.burnSec, lb.burnOnHitSec);
              vfx.spawnShockwave(toWorldX(lb.x), toWorldZ(lb.y), lb.colorHex || 0xfb7185, 3.0);
              vfx.spawnFloorDecal(toWorldX(lb.x), toWorldZ(lb.y), 0.75, 0x090d14, 7.5, 0.65);
              if (dmg > 0) vfx.spawnPopup(toWorldX(target.x), toWorldZ(target.y), `SPLASH -${Math.round(dmg)}`, lb.label === 'MORTAR' ? '#FB923C' : '#FB7185');
            }
          }
          if (rm) {
            scene.remove(lb.mesh);
            disposeObject(lb.mesh);
            if (lb.targetRingMesh) {
              scene.remove(lb.targetRingMesh);
              disposeObject(lb.targetRingMesh);
            }
            laserBolts.splice(i, 1);
          }
        }

        // Supply & Overcharge Core Crates
        if (!repairCratePos) {
          nextCrateTimer -= dt;
          if (nextCrateTimer <= 0) {
            nextCrateTimer = 11.5;
            crateKind = crateKind === 'repair' ? 'overcharge' : 'repair';
            crateMat.color.setHex(crateKind === 'overcharge' ? 0x0c4a6e : 0x064e3b);
            crateMat.emissive.setHex(crateKind === 'overcharge' ? 0x38bdf8 : 0x22c55e);
            repairCratePos = {
              x: CRATE_SPAWN_BOUNDS.minX + Math.random() * CRATE_SPAWN_BOUNDS.width,
              y: CRATE_SPAWN_BOUNDS.minY + Math.random() * CRATE_SPAWN_BOUNDS.height,
            };
            crateGroup.position.set(toWorldX(repairCratePos.x), 0.45, toWorldZ(repairCratePos.y));
            crateGroup.visible = true;
          }
        } else {
          for (const b of [p1, p2]) {
            if (Math.hypot(b.x - repairCratePos.x, b.y - repairCratePos.y) < 34) {
              if (crateKind === 'overcharge') {
                b.overchargeSec = 4.5;
                b.strikeCooldownSec = 0;
                b.secondaryStrikeCooldownSec = 0;
                b.energy = Math.min(100, b.energy + 35);
                soundEngine.playOvercharge();
                vfx.spawnShockwave(toWorldX(repairCratePos.x), toWorldZ(repairCratePos.y), 0x38bdf8, 4.5);
                vfx.spawnPopup(toWorldX(repairCratePos.x), toWorldZ(repairCratePos.y), 'OVERCHARGE 4.5s!', '#38BDF8');
                logMsg(`${b.name} grabbed Overcharge Core!`);
              } else {
                b.hp = Math.min(100, b.hp + 18);
                b.energy = Math.min(100, b.energy + 30);
                soundEngine.playCapture();
                vfx.spawnPopup(toWorldX(repairCratePos.x), toWorldZ(repairCratePos.y), '+18 HP / +30 ENR', '#4ADE80');
                logMsg(`${b.name} grabbed Nano-Repair Crate!`);
              }
              repairCratePos = null;
              crateGroup.visible = false;
              break;
            }
          }
        }

        // Sudden Death & Mode Rules
        const remaining = timeLimitSec - elapsedSec;
        if (remaining <= ARENA_SUDDEN_DEATH_SEC && !suddenDeath) {
          suddenDeath = true;
          logMsg('SUDDEN DEATH ACTIVE!');
        }
        if (mode === 'king_of_arena') {
          if (Math.hypot(p1.x - ARENA_CENTER_X, p1.y - ARENA_CENTER_Y) < KING_ZONE_RADIUS) {
            p1.score += 26 * dt;
            telemetry.zoneControlSec += dt;
          }
          if (Math.hypot(p2.x - ARENA_CENTER_X, p2.y - ARENA_CENTER_Y) < KING_ZONE_RADIUS) p2.score += 26 * dt;
        } else if (mode === 'capture_flag' && flagMesh) {
          if (!p1.hasFlag && !p2.hasFlag) {
            if (Math.hypot(p1.x - flagPos.x, p1.y - flagPos.y) < 36) {
              p1.hasFlag = true;
              soundEngine.playCapture();
              logMsg(`${p1.name} grabbed the Energy Core!`);
            } else if (Math.hypot(p2.x - flagPos.x, p2.y - flagPos.y) < 36) {
              p2.hasFlag = true;
              logMsg(`${p2.name} grabbed the Energy Core!`);
            }
          }
          if (p1.hasFlag) {
            flagPos = { x: p1.x, y: p1.y };
            flagMesh.position.set(toWorldX(p1.x), 1.05, toWorldZ(p1.y));
            if (p1.x < CTF_CAPTURE_X_MIN) {
              p1.score += 250;
              p1.hasFlag = false;
              flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
              flagMesh.position.set(0, 0.7, 0);
              soundEngine.playSuccess();
              vfx.spawnPopup(toWorldX(CTF_CAPTURE_X_MIN), 0, '+250 CAPTURE!', '#A3E635');
              logMsg(`${p1.name} scored a Flag Capture (+250)!`);
            }
          } else if (p2.hasFlag) {
            flagPos = { x: p2.x, y: p2.y };
            flagMesh.position.set(toWorldX(p2.x), 1.05, toWorldZ(p2.y));
            if (p2.x > CTF_CAPTURE_X_MAX) {
              p2.score += 250;
              p2.hasFlag = false;
              flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
              flagMesh.position.set(0, 0.7, 0);
              vfx.spawnPopup(toWorldX(CTF_CAPTURE_X_MAX), 0, '+250 ENEMY!', '#F87171');
              logMsg(`${p2.name} scored a Flag Capture (+250)!`);
            }
          }
        } else if (mode === 'sumo') {
          if (suddenDeath) {
            currentSumoRadius = Math.max(
              SUMO_MIN_RADIUS,
              SUMO_INITIAL_RADIUS - (ARENA_SUDDEN_DEATH_SEC - remaining) * SUMO_SHRINK_PER_SEC
            );
            const s = currentSumoRadius / SUMO_INITIAL_RADIUS;
            if (sumoDisc) sumoDisc.scale.set(s, 1, s);
            if (sumoRingMesh) sumoRingMesh.scale.set(s, s, 1);
          }
          if (Math.hypot(p1.x - ARENA_CENTER_X, p1.y - ARENA_CENTER_Y) > currentSumoRadius + 4) {
            p1.hp = 0;
            p2.score += 300;
            logMsg(`${p1.name} rang out of the Sumo Dohyo!`);
          }
          if (Math.hypot(p2.x - ARENA_CENTER_X, p2.y - ARENA_CENTER_Y) > currentSumoRadius + 4) {
            p2.hp = 0;
            p1.score += 300;
            logMsg(`${p2.name} rang out of the Sumo Dohyo (+300)!`);
          }
        } else if (mode === 'last_standing' && suddenDeath && suddenDeathWall) {
          const shrink = (ARENA_SUDDEN_DEATH_SEC - remaining) * LAST_STANDING_SD_SHRINK_PER_SEC;
          const sX = Math.max(0.4, (ARENA_WIDTH - 16 - shrink * 2) / ARENA_WIDTH);
          const sZ = Math.max(0.4, (ARENA_HEIGHT - 16 - shrink * 1.1) / ARENA_HEIGHT);
          suddenDeathWall.scale.set(sX, 1, sZ);
          (suddenDeathWall.material as THREE.MeshBasicMaterial).opacity = 0.55;
          const minX = 16 + shrink;
          const maxX = ARENA_WIDTH - 16 - shrink;
          const minY = 16 + shrink * 0.55;
          const maxY = ARENA_HEIGHT - 16 - shrink * 0.55;
          for (const b of [p1, p2]) {
            if (b.x < minX || b.x > maxX || b.y < minY || b.y > maxY) b.hp = Math.max(0, b.hp - 16 * dt);
          }
        }

        // Replay Frame Recording (full match)
        replayTimer += dt;
        if (replayTimer >= 0.1) {
          replayTimer = 0;
          replayFrames.push({
            t: Number(elapsedSec.toFixed(2)),
            p1x: Math.round(p1.x),
            p1y: Math.round(p1.y),
            p1a: Math.round(p1.angle),
            p1hp: Math.round(p1.hp),
            p2x: Math.round(p2.x),
            p2y: Math.round(p2.y),
            p2a: Math.round(p2.angle),
            p2hp: Math.round(p2.hp),
            sumoRadius: mode === 'sumo' ? Math.round(currentSumoRadius) : undefined,
            flagX: mode === 'capture_flag' ? Math.round(flagPos.x) : undefined,
            flagY: mode === 'capture_flag' ? Math.round(flagPos.y) : undefined,
          });
        }

        if (p1.hp <= 0 || p2.hp <= 0 || elapsedSec >= timeLimitSec) {
          emitHud(); // Push immediate 0% HP frame for K.O. callout
          running = false;
          concluding = true;
          koFocusBot = p1.hp <= 0 ? p1 : p2.hp <= 0 ? p2 : null;
          if (koFocusBot) {
            vfx.spawnExplosion(toWorldX(koFocusBot.x), toWorldZ(koFocusBot.y));
            soundEngine.playExplosion();
            vfx.spawnFloorDecal(toWorldX(koFocusBot.x), toWorldZ(koFocusBot.y), 1.45, 0x05070c, 8.0, 0.75);
            for (const part of koFocusBot.rig.debrisParts) {
              if (part.visible) vfx.detachArmorPart(part);
            }
            koFocusBot.rig.root.visible = false;
            koSlowMoTimer = isBossFight && koFocusBot === p2 ? 1.65 : 0.85;
            if (isBossFight && bossLaserLine) bossLaserLine.visible = false;
            if (isBossFight && bossShieldDome) bossShieldDome.visible = false;
            if (isBossFight && bossCoreRing) bossCoreRing.visible = false;
            stadium.updateJumbotron({
              ...jumbotronNamesRef.current,
              p1Hp: p1.hp,
              p2Hp: p2.hp,
              p1Score: Math.round(p1.score),
              p2Score: Math.round(p2.score),
              remainingSec: Math.max(0, timeLimitSec - elapsedSec),
              suddenDeath,
              bannerText: 'K.O.!  MATCH DECIDED',
            });
          } else {
            koSlowMoTimer = 0.15;
          }
        }
      };

      const clock = new THREE.Clock();
      let animId = 0;
      let ambientSparkTimer = 0;
      let physicsAccumulator = 0;
      const camTarget = new THREE.Vector3();
      const desiredCamPos = new THREE.Vector3();

      const animate = () => {
        animId = requestAnimationFrame(animate);
        if (contextLost || document.hidden) return;
        const dt = Math.min(0.05, clock.getDelta());

        if (gfxQualityRef.current !== appliedQuality) {
          appliedQuality = gfxQualityRef.current;
          qPreset = getQualityPreset(appliedQuality);
          const nextDpr = Math.min(window.devicePixelRatio || 1, qPreset.maxDpr);
          renderer.setPixelRatio(nextDpr);
          composer.setPixelRatio(nextDpr);
          renderer.shadowMap.enabled = qPreset.shadows;
          renderer.shadowMap.needsUpdate = true;
          bloomPass.enabled = qPreset.bloom;
        }

        stadium.ceilingGroup.visible = cameraModeRef.current !== 'top';
        if (bloomPass.enabled) {
          bloomPass.strength = 0.34 + vfx.hitFlashBoost * 0.24;
        }
        stadium.stepAmbient(dt, vfx.hitFlashBoost);

        const activeEnvRender = normalizeArenaEnvironment(
          isMultiplayer ? mpRoomRef.current?.environment || themeRef.current : themeRef.current
        );
        syncEnvGroupVisibility(activeEnvRender);

        // Animate Environment-Specific Obstacles & Traps (Solo + MP parity)
        const envTime = isMultiplayer ? mpRoomRef.current?.elapsedSec || 0 : elapsedSec;
        if (activeEnvRender === 'orbital_deck') {
          const pods = getEnvCargoPods('orbital_deck', isMultiplayer ? mpRoomRef.current?.mode || mode : mode, envTime);
          cargoPodMeshes.forEach((mesh, i) => {
            const pSpec = pods[i];
            if (pSpec) {
              mesh.visible = true;
              mesh.position.set(toWorldX(pSpec.x), Math.sin(envTime * 3 + i) * 0.04, toWorldZ(pSpec.y));
              mesh.rotation.y = arenaAngleToThreeY(pSpec.angle);
            } else {
              mesh.visible = false;
            }
          });
          magnetPylonVisuals.forEach((mv, i) => {
            mv.stator.rotation.y += dt * (i % 2 === 0 ? 3.2 : -3.2);
            const pulse = 0.2 + 0.16 * (0.5 + 0.5 * Math.sin(performance.now() * 0.005 + i));
            (mv.fieldRing.material as THREE.MeshBasicMaterial).opacity = pulse;
          });
        } else if (activeEnvRender === 'cryo_vault' || activeEnvRender === 'overgrown_ruin') {
          const curBarriers = isMultiplayer ? mpRoomRef.current?.envBarriers || [] : localEnvBarriers;
          const expectedKind = activeEnvRender === 'cryo_vault' ? 'cryo_crystal' : 'sandstone_ruin';
          for (const [id, bm] of barrierMeshes.entries()) {
            if (bm.kind !== expectedKind) {
              bm.group.visible = false;
              continue;
            }
            const state = curBarriers.find((b) => b.id === id);
            if (!state) {
              bm.group.visible = true;
              bm.core.scale.set(1, bm.kind === 'cryo_crystal' ? 1.65 : 1, 1);
            } else if (state.hp <= 0) {
              bm.group.visible = false;
            } else {
              bm.group.visible = true;
              const frac = Math.max(0.45, state.hp / Math.max(1, state.maxHp));
              bm.core.scale.set(frac, (bm.kind === 'cryo_crystal' ? 1.65 : 1) * (0.65 + 0.35 * frac), frac);
              bm.ringMat.opacity = 0.3 + 0.35 * frac;
            }
          }
          if (activeEnvRender === 'overgrown_ruin') {
            const curPlates = isMultiplayer ? mpRoomRef.current?.envPlates || [] : localEnvPlates;
            for (const [id, pm] of plateMeshes.entries()) {
              const pst = curPlates.find((pl) => pl.id === id);
              if (pst && pst.armingSec > 0) {
                pm.slab.position.y = pm.basePlateY - 0.055;
                pm.ringMat.color.setHex(0xf59e0b);
                pm.ringMat.opacity = 0.6 + 0.4 * Math.sin(performance.now() * 0.035);
              } else if (pst && pst.cooldownSec > 0) {
                pm.slab.position.y = pm.basePlateY - 0.03;
                pm.ringMat.color.setHex(0x64748b);
                pm.ringMat.opacity = 0.25;
              } else {
                pm.slab.position.y = THREE.MathUtils.lerp(pm.slab.position.y, pm.basePlateY, 10 * dt);
                pm.ringMat.color.setHex(0x4ade80);
                pm.ringMat.opacity = 0.58;
              }
            }
          }
        }

        if (sawBlades.length > 0) {
          ambientSparkTimer += dt;
          if (ambientSparkTimer >= 0.45) {
            ambientSparkTimer = 0;
            const sw = sawBlades[Math.floor(Math.random() * sawBlades.length)];
            vfx.spawnSparks(toWorldX(sw.x), 0.14, toWorldZ(sw.y), 0xfbbf24, 2);
          }
        }
        for (const sw of sawBlades) sw.mesh.rotation.y += dt * 9.5;
        if (flagMesh && mode === 'capture_flag') flagMesh.rotation.y += dt * 2.5;
        if (crateGroup.visible) crateGroup.rotation.y += dt * 2.0;

        vfx.step(dt);

        if (isMultiplayer) {
          const mp = mpRoomRef.current;
          if (mp) {
            if (mode === 'sumo' && mp.sumoRadius && sumoDisc && sumoRingMesh) {
              const s = mp.sumoRadius / SUMO_INITIAL_RADIUS;
              sumoDisc.scale.set(s, 1, s);
              sumoRingMesh.scale.set(s, s, 1);
            }
            if (mode === 'capture_flag' && mp.flagPos && flagMesh) {
              flagMesh.position.set(toWorldX(mp.flagPos.x), 0.7, toWorldZ(mp.flagPos.y));
            }
            if (mp.repairCrate) {
              crateGroup.visible = true;
              const isOvercharge = mp.repairCrate.kind === 'overcharge';
              crateMat.color.setHex(isOvercharge ? 0x0c4a6e : 0x064e3b);
              crateMat.emissive.setHex(isOvercharge ? 0x38bdf8 : 0x22c55e);
              crateGroup.position.set(toWorldX(mp.repairCrate.x), 0.45, toWorldZ(mp.repairCrate.y));
            } else {
              crateGroup.visible = false;
            }
            if (suddenDeathWall) {
              (suddenDeathWall.material as THREE.MeshBasicMaterial).opacity = mp.suddenDeath ? 0.5 : 0;
            }

            const mpProj = mp.projectiles || [];
            const usesIds = mpProj.length > 0 && mpProj.every((p) => typeof p.id === 'number');
            if (usesIds) {
              for (const legacy of mpProjMeshes) legacy.mesh.visible = false;
              const seenIds = new Set<number>();
              for (const pr of mpProj) {
                const id = pr.id!;
                const kind = pr.kind || 'plasma';
                const tz = typeof pr.z === 'number' ? pr.z : 0.36;
                seenIds.add(id);
                let pEntry = mpProjMap.get(id);
                if (!pEntry || pEntry.kind !== kind) {
                  if (pEntry) {
                    scene.remove(pEntry.mesh);
                    disposeObject(pEntry.mesh);
                    if (pEntry.ring) {
                      scene.remove(pEntry.ring);
                      disposeObject(pEntry.ring);
                    }
                  }
                  const m = createProjectileMesh(kind, pr.angle);
                  m.position.set(toWorldX(pr.x), tz, toWorldZ(pr.y));
                  scene.add(m);
                  let ring: THREE.Mesh | undefined;
                  if (kind === 'mortar' && typeof pr.landX === 'number' && typeof pr.landY === 'number') {
                    ring = new THREE.Mesh(
                      new THREE.RingGeometry(0.65, 0.85, 28),
                      new THREE.MeshBasicMaterial({ color: 0xfb923c, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false })
                    );
                    ring.rotation.x = -Math.PI / 2;
                    ring.position.set(toWorldX(pr.landX), 0.06, toWorldZ(pr.landY));
                    scene.add(ring);
                  }
                  pEntry = { mesh: m, kind, ring, x: pr.x, y: pr.y, z: tz, angle: pr.angle, tx: pr.x, ty: pr.y, tz, tangle: pr.angle, trailTimer: 0 };
                  mpProjMap.set(id, pEntry);
                } else {
                  pEntry.tx = pr.x;
                  pEntry.ty = pr.y;
                  pEntry.tz = tz;
                  pEntry.tangle = pr.angle;
                }
                const lerpAmt = 1 - Math.exp(-22 * dt);
                pEntry.x += (pEntry.tx - pEntry.x) * lerpAmt;
                pEntry.y += (pEntry.ty - pEntry.y) * lerpAmt;
                pEntry.z += (pEntry.tz - pEntry.z) * lerpAmt;
                pEntry.angle = lerpAngleDeg(pEntry.angle, pEntry.tangle, lerpAmt);
                pEntry.mesh.position.set(toWorldX(pEntry.x), pEntry.z, toWorldZ(pEntry.y));
                if (kind === 'missile' || kind === 'harpoon') {
                  const radA = (pEntry.angle * Math.PI) / 180;
                  pEntry.mesh.rotation.x = -Math.PI / 2;
                  pEntry.mesh.rotation.z = -radA + Math.PI / 2;
                } else {
                  pEntry.mesh.rotation.y = arenaAngleToThreeY(pEntry.angle);
                }
                if (pEntry.ring) {
                  const pulse = 0.95 + Math.sin(performance.now() * 0.015) * 0.12;
                  pEntry.ring.scale.setScalar(pulse);
                }
                pEntry.trailTimer += dt;
                if (pEntry.trailTimer >= 0.05 && (kind === 'missile' || kind === 'mortar' || kind === 'vulcan' || kind === 'harpoon')) {
                  pEntry.trailTimer = 0;
                  const tCol = kind === 'mortar' ? 0xfb923c : kind === 'vulcan' ? 0xfde047 : kind === 'harpoon' ? 0x34d399 : 0xfb7185;
                  vfx.spawnSparks(toWorldX(pEntry.x), pEntry.z, toWorldZ(pEntry.y), tCol, 2);
                }
              }
              for (const [id, pEntry] of mpProjMap.entries()) {
                if (!seenIds.has(id)) {
                  scene.remove(pEntry.mesh);
                  disposeObject(pEntry.mesh);
                  if (pEntry.ring) {
                    scene.remove(pEntry.ring);
                    disposeObject(pEntry.ring);
                  }
                  mpProjMap.delete(id);
                }
              }
            } else {
              for (const [, pEntry] of mpProjMap.entries()) {
                scene.remove(pEntry.mesh);
                disposeObject(pEntry.mesh);
                if (pEntry.ring) {
                  scene.remove(pEntry.ring);
                  disposeObject(pEntry.ring);
                }
              }
              mpProjMap.clear();
              mpProj.forEach((pr, idx) => {
                const kind = pr.kind || 'plasma';
                if (!mpProjMeshes[idx]) {
                  const m = createProjectileMesh(kind, pr.angle);
                  scene.add(m);
                  mpProjMeshes.push({ mesh: m, kind });
                } else if (mpProjMeshes[idx].kind !== kind) {
                  scene.remove(mpProjMeshes[idx].mesh);
                  disposeObject(mpProjMeshes[idx].mesh);
                  const m = createProjectileMesh(kind, pr.angle);
                  scene.add(m);
                  mpProjMeshes[idx] = { mesh: m, kind };
                }
                const entry = mpProjMeshes[idx];
                entry.mesh.visible = true;
                entry.mesh.position.set(toWorldX(pr.x), typeof pr.z === 'number' ? pr.z : 0.36, toWorldZ(pr.y));
                if (kind === 'missile' || kind === 'harpoon') {
                  const radA = (pr.angle * Math.PI) / 180;
                  entry.mesh.rotation.x = -Math.PI / 2;
                  entry.mesh.rotation.z = -radA + Math.PI / 2;
                } else {
                  entry.mesh.rotation.y = arenaAngleToThreeY(pr.angle);
                }
              });
              for (let idx = mpProj.length; idx < mpProjMeshes.length; idx++) {
                mpProjMeshes[idx].mesh.visible = false;
              }
            }

            // Animate pulverizers in MP from received pulverizer_arm / pulverizer_slam events
            for (const pv of pulverizers) {
              if (pv.cooldownSec > 0) pv.cooldownSec = Math.max(0, pv.cooldownSec - dt);
              if (pv.timer > 0) {
                pv.timer = Math.max(0, pv.timer - dt);
                pv.arm.rotation.x = THREE.MathUtils.lerp(pv.arm.rotation.x, 0, 18 * dt);
              } else if (pv.armingSec > 0) {
                pv.armingSec = Math.max(0, pv.armingSec - dt);
                pv.arm.rotation.x = THREE.MathUtils.lerp(pv.arm.rotation.x, pv.sideZ * 1.05, 14 * dt);
                pv.ringMat.color.setHex(0xef4444);
                pv.ringMat.opacity = 0.55 + 0.45 * Math.sin(performance.now() * 0.035);
              } else {
                const restAng = pv.y < ARENA_CENTER_Y ? -0.65 : 0.65;
                pv.arm.rotation.x = THREE.MathUtils.lerp(pv.arm.rotation.x, restAng, 6 * dt);
                pv.ringMat.color.setHex(0xf59e0b);
                pv.ringMat.opacity = 0.72;
              }
            }

            const nowMs = performance.now();
            const activeUserIds = new Set(mp.players.map((pl) => pl.userId));
            for (const [uid, stale] of Array.from(mpRigs.entries())) {
              if (!activeUserIds.has(uid)) {
                scene.remove(stale.rig.root);
                disposeObject(stale.rig.root);
                mpRigs.delete(uid);
                const staleBar = mpHpBars.get(uid);
                if (staleBar) {
                  scene.remove(staleBar.group);
                  staleBar.dispose();
                  mpHpBars.delete(uid);
                }
              }
            }
            mp.players.forEach((pl, idx) => {
              const mpDesignKey = JSON.stringify([
                pl.chassisType,
                (pl.components || []).map((c: any) => `${c.componentId}:${c.slotId}:${c.x}:${c.y}:${c.rotation}`),
                pl.appearance,
              ]);
              let entry = mpRigs.get(pl.userId);
              if (entry && entry.designKey !== mpDesignKey) {
                scene.remove(entry.rig.root);
                disposeObject(entry.rig.root);
                mpRigs.delete(pl.userId);
                const oldBar = mpHpBars.get(pl.userId);
                if (oldBar) {
                  scene.remove(oldBar.group);
                  oldBar.dispose();
                  mpHpBars.delete(pl.userId);
                }
                entry = undefined;
              }
              if (!entry) {
                const wType = resolveRobotWeapon(pl.chassisType, pl.components).type;
                const rig = buildCombat3DRobot({
                  chassisType: pl.chassisType,
                  components: pl.components,
                  appearance: pl.appearance,
                  weaponType: wType,
                  textures,
                  fallbackPrimary: idx === 0 ? '#242A35' : '#27272A',
                  fallbackLed: idx === 0 ? '#6CE99E' : '#ED6A60',
                });
                rig.root.position.set(toWorldX(pl.x), 0, toWorldZ(pl.y));
                rig.root.rotation.y = arenaAngleToThreeY(pl.angle);
                scene.add(rig.root);
                entry = {
                  rig,
                  designKey: mpDesignKey,
                  x: pl.x,
                  y: pl.y,
                  angle: pl.angle,
                  hp: pl.hp,
                  lastSnapElapsed: mp.elapsedSec,
                  samples: [{ t: nowMs, x: pl.x, y: pl.y, angle: pl.angle }],
                };
                mpRigs.set(pl.userId, entry);

                const bar = createWorldHpBar(idx === 0 ? 0x6ce99e : 0xf87171);
                scene.add(bar.group);
                mpHpBars.set(pl.userId, bar);
              }
              if (mp.elapsedSec !== entry.lastSnapElapsed) {
                entry.lastSnapElapsed = mp.elapsedSec;
                entry.samples.push({ t: nowMs, x: pl.x, y: pl.y, angle: pl.angle });
                if (entry.samples.length > 8) entry.samples.shift();
              }

              // Local player renders at minimal delay for snappy controls; rival uses 52ms clamped buffer at 30 Hz
              const isLocalPlayer = pl.userId === myUserId;
              const renderTs = nowMs - (isLocalPlayer ? 0 : 52);
              let targetX = pl.x;
              let targetY = pl.y;
              let targetAngle = pl.angle;
              const s = entry.samples;
              if (!isLocalPlayer && s.length >= 2) {
                let bIdx = s.length - 1;
                while (bIdx > 0 && s[bIdx - 1].t > renderTs) bIdx -= 1;
                if (bIdx > 0) {
                  const a = s[bIdx - 1];
                  const b = s[bIdx];
                  const span = Math.max(1, b.t - a.t);
                  const alpha = THREE.MathUtils.clamp((renderTs - a.t) / span, 0, 1.05);
                  targetX = a.x + (b.x - a.x) * alpha;
                  targetY = a.y + (b.y - a.y) * alpha;
                  targetAngle = lerpAngleDeg(a.angle, b.angle, Math.min(1, alpha));
                }
              }

              // Frame-rate-independent exponential smoothing eliminates uneven dt vibration
              const smoothRate = 1 - Math.exp(-(isLocalPlayer ? 24 : 18) * dt);
              entry.x = THREE.MathUtils.lerp(entry.x, targetX, smoothRate);
              entry.y = THREE.MathUtils.lerp(entry.y, targetY, smoothRate);
              entry.angle = lerpAngleDeg(entry.angle, targetAngle, smoothRate);
              entry.rig.root.position.set(toWorldX(entry.x), 0, toWorldZ(entry.y));
              entry.rig.root.rotation.y = arenaAngleToThreeY(entry.angle);

              if (pl.hp <= 0 && entry.rig.root.visible) {
                vfx.spawnExplosion(toWorldX(pl.x), toWorldZ(pl.y));
                soundEngine.playExplosion();
                entry.rig.root.visible = false;
              } else if (pl.hp > 0 && !entry.rig.root.visible) {
                entry.rig.root.visible = true;
              }
              const bar = mpHpBars.get(pl.userId);
              if (bar) {
                bar.group.visible = entry.rig.root.visible;
                bar.update(
                  toWorldX(entry.x),
                  toWorldZ(entry.y),
                  pl.hp,
                  pl.frostSlowed
                    ? 'FROST'
                    : pl.empSlowed
                      ? 'EMP'
                      : pl.abilityActive && pl.abilityType === 'kinetic_brace'
                        ? 'SHIELD'
                        : undefined
                );
                bar.group.quaternion.copy(camera.quaternion);
              }
              syncRigVisuals(
                entry.rig,
                {
                  hp: pl.hp,
                  throttle: pl.throttle ?? 0,
                  turn: 0,
                  boosting: Boolean(pl.boosting),
                  abilityActive: Boolean(pl.abilityActive),
                  abilityType: pl.abilityType || '',
                  pistonAnim: (pl.strikeCooldownSec ?? 0) > 1.0 ? 0.2 : 0,
                  empSlowed: Boolean(pl.empSlowed),
                  brownout: Boolean(pl.brownout),
                },
                dt
              );
            });
            p1Rig.root.visible = false;
            p2Rig.root.visible = false;

            jumbotronTimer += dt;
            if (jumbotronTimer >= 0.3 && mp.players.length >= 2) {
              jumbotronTimer = 0;
              stadium.updateJumbotron({
                modeLabel: mp.mode.replace(/_/g, ' '),
                p1Name: mp.players[0].robotName || mp.players[0].username,
                p2Name: mp.players[1].robotName || mp.players[1].username,
                p1Hp: mp.players[0].hp,
                p2Hp: mp.players[1].hp,
                p1Score: Math.round(mp.players[0].score),
                p2Score: Math.round(mp.players[1].score),
                remainingSec: Math.max(0, (mp.timeLimitSec || ARENA_TIME_LIMIT_SEC) - (mp.elapsedSec || 0)),
                suddenDeath: Boolean(mp.suddenDeath),
              });
            }

            const specChoice = spectateTargetRef.current;
            const focusPl =
              specChoice === 'p1'
                ? mp.players[0]
                : specChoice === 'p2'
                  ? mp.players[1] || mp.players[0]
                  : mp.players.find((pl) => pl.userId === myUserId) || mp.players[0];
            if (focusPl && cameraModeRef.current === 'chase') {
              // Follow the interpolated rig coordinates instead of raw server snapshot (prevents camera jitter)
              const focusEntry = mpRigs.get(focusPl.userId);
              const fx = focusEntry ? focusEntry.x : focusPl.x;
              const fy = focusEntry ? focusEntry.y : focusPl.y;
              const fAngle = focusEntry ? focusEntry.angle : focusPl.angle;
              const rad = (fAngle * Math.PI) / 180;
              desiredCamPos.set(
                THREE.MathUtils.clamp(toWorldX(fx) - Math.cos(rad) * 4.9, -15.2, 15.2),
                3.9,
                THREE.MathUtils.clamp(toWorldZ(fy) - Math.sin(rad) * 4.9, -8.4, 8.4)
              );
              camTarget.set(toWorldX(fx) + Math.cos(rad) * 2.6, 0.35, toWorldZ(fy) + Math.sin(rad) * 2.6);
            } else if (cameraModeRef.current === 'top') {
              desiredCamPos.set(0, 25.8, 0.2);
              camTarget.set(0, 0, 0);
            } else {
              desiredCamPos.set(0, 12.2, 14.8);
              camTarget.set(0, 0.25, 0);
            }
          }
        } else if (concluding && koSlowMoTimer > 0) {
          koSlowMoTimer = Math.max(0, koSlowMoTimer - dt);
          if (isBossFight && koFocusBot === p2) {
            bossVictoryBurstTimer -= dt;
            if (bossVictoryBurstTimer <= 0) {
              bossVictoryBurstTimer = 0.24;
              const ox = toWorldX(p2.x) + (Math.random() - 0.5) * 2.2;
              const oz = toWorldZ(p2.y) + (Math.random() - 0.5) * 2.2;
              vfx.spawnShockwave(ox, oz, Math.random() < 0.5 ? 0xc084fc : 0xfacc15, 4.2);
              vfx.spawnSparks(ox, oz, 0xfacc15, 8);
              vfx.shakeIntensity = Math.max(vfx.shakeIntensity, 0.28);
            }
          }
          const slowDt = dt * 0.22;
          [p1, p2].forEach((b) => {
            if (!b.rig.root.visible) return;
            b.x = Math.max(26, Math.min(ARENA_WIDTH - 26, b.x + b.vx * slowDt));
            b.y = Math.max(26, Math.min(ARENA_HEIGHT - 26, b.y + b.vy * slowDt));
            b.angle += b.angularVel * slowDt;
            b.rig.root.position.set(toWorldX(b.x), 0, toWorldZ(b.y));
            b.rig.root.rotation.y = arenaAngleToThreeY(b.angle);
          });
          if (koSlowMoTimer <= 0) {
            concluding = false;
            finished = true;
            telemetry.energyEfficiency = Math.round(Math.min(100, Math.max(10, p1.energy + (p1.hp > 0 ? 15 : 0))));
            emitHud();
            let winner: 'player' | 'opponent' | 'draw' = 'draw';
            if (p1.hp <= 0 && p2.hp > 0) winner = 'opponent';
            else if (p2.hp <= 0 && p1.hp > 0) winner = 'player';
            else {
              const t1 = p1.score + p1.hp * 2;
              const t2 = p2.score + p2.hp * 2;
              if (t1 > t2) winner = 'player';
              else if (t2 > t1) winner = 'opponent';
            }
            callbacksRef.current.onFinish?.({
              winner,
              playerScore: Math.round(p1.score),
              opponentScore: Math.round(p2.score),
              playerHealthRemaining: Math.round(p1.hp),
              durationSec: Math.round(elapsedSec),
              logs: [...battleLogs],
              telemetry: { ...telemetry, zoneControlSec: Math.round(telemetry.zoneControlSec * 10) / 10 },
              replayFrames: [...replayFrames],
            });
          }
        } else if (running && !finished && !concluding) {
          // Fixed-timestep physics accumulator
          physicsAccumulator = Math.min(physicsAccumulator + dt, FIXED_DT * 4);
          while (physicsAccumulator >= FIXED_DT && running && !concluding && !finished) {
            stepLocalFixed(FIXED_DT);
            physicsAccumulator -= FIXED_DT;
          }

          [p1, p2].forEach((b) => {
            b.rig.root.position.set(toWorldX(b.x), b.airY, toWorldZ(b.y));
            b.rig.root.rotation.y = arenaAngleToThreeY(b.angle);
            syncRigVisuals(
              b.rig,
              {
                hp: b.hp,
                throttle: b.lastThrottle,
                turn: b.lastTurn,
                boosting: b.boosting,
                abilityActive: b.abilityActiveSec > 0,
                abilityType: b.ability.type,
                pistonAnim: b.pistonAnimSec,
                empSlowed: b.empSlowSec > 0,
                brownout: b.brownout,
                overcharge: b.overchargeSec > 0,
                hitFlashSec: b.hitFlashSec,
                hitTiltX: b.hitTiltX,
                hitTiltZ: b.hitTiltZ,
                airY: b.airY,
                flipSpinSec: b.flipSpinSec,
                flippedSec: b.flippedSec,
                meteorSlamPending: b.meteorSlamPending,
                overloadCharging: b.overloadChargeSec > 0,
                cycloneActive: b.cycloneSec > 0,
                burnActive: b.burnSec > 0,
                frostSlowed: b.frostSlowSec > 0,
                parryActive: b.parryWindowSec > 0,
              },
              dt
            );
          });

          p1HpBar.group.visible = p1.rig.root.visible;
          p2HpBar.group.visible = p2.rig.root.visible;
          p1HpBar.update(
            toWorldX(p1.x),
            toWorldZ(p1.y),
            p1.hp,
            p1.frostSlowSec > 0
              ? 'FROST'
              : p1.burnSec > 0
                ? 'BURN'
                : p1.empSlowSec > 0
                  ? 'EMP'
                  : p1.abilityActiveSec > 0 && p1.ability.type === 'kinetic_brace'
                    ? 'SHIELD'
                    : undefined
          );
          p2HpBar.update(
            toWorldX(p2.x),
            toWorldZ(p2.y),
            p2.hp,
            p2.frostSlowSec > 0
              ? 'FROST'
              : p2.burnSec > 0
                ? 'BURN'
                : p2.empSlowSec > 0
                  ? 'EMP'
                  : p2.abilityActiveSec > 0 && p2.ability.type === 'kinetic_brace'
                    ? 'SHIELD'
                    : undefined
          );
          p1HpBar.group.quaternion.copy(camera.quaternion);
          p2HpBar.group.quaternion.copy(camera.quaternion);

          const losRes = segmentBlockedByPillar(p1.x, p1.y, p2.x, p2.y, pillars, 2);
          sensorDebug.update({
            visible: debugSensorsRef.current,
            px: toWorldX(p1.x),
            pz: toWorldZ(p1.y),
            angleDeg: p1.angle,
            sensorRangePx: p1.sensorRange,
            weaponRangePx: p1.weapon.rangePx,
            ex: toWorldX(p2.x),
            ez: toWorldZ(p2.y),
            losBlocked: losRes.blocked,
          });

          smokeTimer += dt;
          if (smokeTimer >= 0.16) {
            smokeTimer = 0;
            for (const b of [p1, p2]) {
              if ((b.hp < 35 && b.hp > 0) || b.burnSec > 0) vfx.spawnSmoke(toWorldX(b.x), toWorldZ(b.y));
            }
          }

          jumbotronTimer += dt;
          if (jumbotronTimer >= 0.25) {
            jumbotronTimer = 0;
            stadium.updateJumbotron({
              ...jumbotronNamesRef.current,
              p1Hp: p1.hp,
              p2Hp: p2.hp,
              p1Score: Math.round(p1.score),
              p2Score: Math.round(p2.score),
              remainingSec: Math.max(0, timeLimitSec - elapsedSec),
              suddenDeath,
            });
          }

          hudTimer += dt;
          if (hudTimer >= 0.08) {
            hudTimer = 0;
            emitHud();
          }
        } else {
          physicsAccumulator = 0;
          [p1, p2].forEach((b) => {
            syncRigVisuals(
              b.rig,
              {
                hp: b.hp,
                throttle: 0,
                turn: 0,
                boosting: false,
                abilityActive: false,
                abilityType: b.ability.type,
                pistonAnim: 0,
                empSlowed: false,
                brownout: false,
              },
              dt
            );
          });
          p1HpBar.group.visible = false;
          p2HpBar.group.visible = false;
          sensorDebug.update({
            visible: debugSensorsRef.current,
            px: toWorldX(p1.x),
            pz: toWorldZ(p1.y),
            angleDeg: p1.angle,
            sensorRangePx: p1.sensorRange,
            weaponRangePx: p1.weapon.rangePx,
            ex: toWorldX(p2.x),
            ez: toWorldZ(p2.y),
            losBlocked: false,
          });
        }

        // Camera Tracking + Speed FOV Kick + Slow-Mo KO Zoom + Impact Shake (local AI)
        if (!isMultiplayer) {
          const targetFov =
            koFocusBot && koSlowMoTimer > 0
              ? 40
              : cameraModeRef.current === 'chase' && (p1.boosting || p1.overchargeSec > 0)
                ? 58
                : 50;
          if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-7.5 * dt));
            camera.updateProjectionMatrix();
          }
          if (koFocusBot && koSlowMoTimer > 0) {
            desiredCamPos.set(toWorldX(koFocusBot.x) + 3.2, 3.6, toWorldZ(koFocusBot.y) + 4.0);
            camTarget.set(toWorldX(koFocusBot.x), 0.35, toWorldZ(koFocusBot.y));
          } else if (isBossFight && bossIntroSec > 0) {
            const prog = 1 - bossIntroSec / 2.4;
            const bx = toWorldX(p2.x);
            const bz = toWorldZ(p2.y);
            desiredCamPos.set(
              THREE.MathUtils.lerp(bx + 5.5, bx + 2.8, prog),
              THREE.MathUtils.lerp(5.2, 2.8, prog),
              THREE.MathUtils.lerp(bz + 7.5, bz + 5.2, prog)
            );
            camTarget.set(bx, 0.9, bz);
          } else if (cameraModeRef.current === 'chase') {
            const rad = (p1.angle * Math.PI) / 180;
            desiredCamPos.set(
              THREE.MathUtils.clamp(toWorldX(p1.x) - Math.cos(rad) * 4.9, -15.2, 15.2),
              3.9,
              THREE.MathUtils.clamp(toWorldZ(p1.y) - Math.sin(rad) * 4.9, -8.4, 8.4)
            );
            camTarget.set(toWorldX(p1.x) + Math.cos(rad) * 2.6, 0.35, toWorldZ(p1.y) + Math.sin(rad) * 2.6);
          } else if (cameraModeRef.current === 'top') {
            desiredCamPos.set(0, 25.8, 0.2);
            camTarget.set(0, 0, 0);
          } else {
            const midX = toWorldX((p1.x + p2.x) * 0.5) * 0.35;
            const midZ = toWorldZ((p1.y + p2.y) * 0.5) * 0.35;
            const dWorld = Math.hypot(toWorldX(p2.x - p1.x), toWorldZ(p2.y - p1.y));
            const zoomShift = THREE.MathUtils.clamp(dWorld * 0.22, 0, 2.4);
            desiredCamPos.set(midX, 9.8 + zoomShift, 11.8 + zoomShift + midZ);
            camTarget.set(midX, 0.28, midZ);
          }
        }

        // Frame-rate independent smoothing + render-only shake offset (prevents cumulative camera jitter/drift)
        camera.position.lerp(desiredCamPos, 1 - Math.exp(-7.5 * dt));
        let shakeOx = 0;
        let shakeOy = 0;
        if (vfx.shakeIntensity > 0.005) {
          shakeOx = (Math.random() - 0.5) * vfx.shakeIntensity;
          shakeOy = (Math.random() - 0.5) * vfx.shakeIntensity;
          camera.position.x += shakeOx;
          camera.position.y += shakeOy;
          vfx.shakeIntensity *= Math.exp(-9.5 * dt);
        } else {
          vfx.shakeIntensity = 0;
        }
        camera.lookAt(camTarget);

        if (bloomPass.enabled) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }

        if (shakeOx !== 0 || shakeOy !== 0) {
          camera.position.x -= shakeOx;
          camera.position.y -= shakeOy;
        }
      };

      animate();

      return () => {
        cancelAnimationFrame(animId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
        window.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('contextmenu', onContextMenu);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', clearPressedKeys);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        stadiumRef.current = null;
        clearAbilityHazards();
        hexShieldTex.dispose();
        stadium.dispose();
        vfx.dispose();
        p1HpBar.dispose();
        p2HpBar.dispose();
        mpRigs.forEach((entry) => {
          scene.remove(entry.rig.root);
          disposeObject(entry.rig.root);
        });
        mpRigs.clear();
        mpHpBars.forEach((b) => b.dispose());
        mpHpBars.clear();
        mpProjMap.forEach((pEntry) => {
          scene.remove(pEntry.mesh);
          disposeObject(pEntry.mesh);
          if (pEntry.ring) {
            scene.remove(pEntry.ring);
            disposeObject(pEntry.ring);
          }
        });
        mpProjMap.clear();
        envRT.dispose();
        textures.dispose();
        disposeObject(scene);
        bloomPass.dispose();
        composer.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, [mode, effectiveLayout, playerDesignKey, oppDesignKey, isMultiplayer]);

    return (
      <div
        ref={mountRef}
        className="w-full h-full relative cursor-crosshair select-none"
        aria-label="3D Robot Combat Arena"
      >
        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-[var(--text-secondary)]">
            {webglError}
          </div>
        )}
      </div>
    );
  }
);
