import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  AbilitySpec,
  BattleAbilityType,
  BattleMode,
  BattleReplayFrame,
  BattleTelemetry,
  BattleWeaponType,
  MpRoomSnapshot,
  resolveRobotAbility,
  resolveRobotLoadout,
  resolveRobotWeapon,
  RobotDesign,
  SafeRobotInterpreter,
  WeaponSpec,
} from '@doombot/shared';
import { createJumbotronTexture, createProceduralTextureSet } from './robot3dMaterials';
import { buildCombat3DRobot, Combat3DRig, getBossVisualSpec } from './robot3dBuilder';
import { soundEngine } from '../utils/sound';

export type ArenaCameraMode = 'pit' | 'chase' | 'top';
export type ArenaTheme = 'battlebox' | 'cyber' | 'scrapyard';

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
  suddenDeath: boolean;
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
  speed: number;
  durability: number;
  stability: number;
  weight?: number;
  batteryCapacity?: number;
  sensorRange?: number;
  color: number;
  design?: RobotDesign;
}

export interface ThreeBattleArenaHandle {
  startBattle: () => void;
  resetBattle: () => void;
  triggerPlayerStrike: () => void;
  triggerSecondaryStrike: () => void;
  triggerPlayerAbility: () => void;
  cycleCameraMode: () => ArenaCameraMode;
  pushMpEvent: (ev: {
    type: string;
    x: number;
    y: number;
    angle?: number;
    abilityType?: string;
    label?: string;
  }) => void;
}

interface ThreeBattleArenaProps {
  mode: BattleMode;
  arenaTheme?: ArenaTheme;
  playerRobot: RobotDesign;
  opponent?: AiOpponentProfile;
  controlMode: 'autonomous' | 'manual';
  autoAimAssist?: boolean;
  debugSensors?: boolean;
  cameraMode?: ArenaCameraMode;
  isMultiplayer?: boolean;
  mpRoomState?: MpRoomSnapshot | null;
  myUserId?: string;
  onCameraModeChange?: (m: ArenaCameraMode) => void;
  onHud?: (hud: BattleHudState) => void;
  onLog?: (msg: string) => void;
  onFinish?: (res: BattleResultPayload) => void;
  onMpAimAttack?: (aimAngleDeg: number) => void;
  onMpAimAbility?: () => void;
}

const ARENA_SCALE = 0.025; // maps 900x520 into 22.5 x 13.0 world units
const HALF_W = 450;
const HALF_H = 260;

function toWorldX(ax: number): number {
  return (ax - HALF_W) * ARENA_SCALE;
}
function toWorldZ(ay: number): number {
  return (ay - HALF_H) * ARENA_SCALE;
}
function toArenaX(wx: number): number {
  return wx / ARENA_SCALE + HALF_W;
}
function toArenaY(wz: number): number {
  return wz / ARENA_SCALE + HALF_H;
}
function arenaAngleToThreeY(angleDeg: number): number {
  return -(angleDeg * Math.PI) / 180 - Math.PI / 2;
}
function lerpAngleDeg(fromDeg: number, toDeg: number, t: number): number {
  let diff = (toDeg - fromDeg) % 360;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return fromDeg + diff * t;
}
function relBearing(fromX: number, fromY: number, facingDeg: number, toX: number, toY: number): number {
  const targetDeg = (Math.atan2(toY - fromY, toX - fromX) * 180) / Math.PI;
  let diff = (targetDeg - facingDeg) % 360;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}
function segmentBlockedByPillar(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  pillars: { x: number; y: number; r: number }[],
  pad = 2
): { blocked: boolean; hitX: number; hitY: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return { blocked: false, hitX: x2, hitY: y2 };
  let bestT = 1;
  let blocked = false;
  for (const pil of pillars) {
    const t = Math.max(0, Math.min(1, ((pil.x - x1) * dx + (pil.y - y1) * dy) / lenSq));
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    if (Math.hypot(pil.x - cx, pil.y - cy) <= pil.r + pad && t < bestT) {
      bestT = t;
      blocked = true;
    }
  }
  return { blocked, hitX: x1 + dx * bestT, hitY: y1 + dy * bestT };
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
  knockbackLockSec: number;
  parryWindowSec: number;
  overchargeSec: number;
  hitFlashSec: number;
  hitTiltX: number;
  hitTiltZ: number;
  debrisStage: number;
  brownout: boolean;
  boosting: boolean;
  lastThrottle: number;
  lastTurn: number;
  rig: Combat3DRig;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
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
  colorHex?: number;
  label?: string;
  life: number;
  mesh: THREE.Mesh;
}

function disposeObject(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
      else m.material.dispose();
    }
  });
}

function createTextSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillText(text, 130, 34);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(2.4, 0.6, 1);
  return sp;
}

export const ThreeBattleArena = forwardRef<ThreeBattleArenaHandle, ThreeBattleArenaProps>(
  (
    {
      mode,
      arenaTheme = 'battlebox',
      playerRobot,
      opponent,
      controlMode,
      autoAimAssist = false,
      debugSensors = false,
      cameraMode = 'pit',
      isMultiplayer = false,
      mpRoomState = null,
      myUserId,
      onCameraModeChange,
      onHud,
      onLog,
      onFinish,
      onMpAimAttack,
      onMpAimAbility,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const controlModeRef = useRef(controlMode);
    controlModeRef.current = controlMode;
    const autoAimRef = useRef(autoAimAssist);
    autoAimRef.current = autoAimAssist;
    const debugSensorsRef = useRef(debugSensors);
    debugSensorsRef.current = debugSensors;
    const cameraModeRef = useRef<ArenaCameraMode>(cameraMode);
    cameraModeRef.current = cameraMode;
    const mpRoomRef = useRef(mpRoomState);
    mpRoomRef.current = mpRoomState;

    const callbacksRef = useRef({ onHud, onLog, onFinish, onCameraModeChange, onMpAimAttack, onMpAimAbility });
    callbacksRef.current = { onHud, onLog, onFinish, onCameraModeChange, onMpAimAttack, onMpAimAbility };

    // Imperative hooks wired inside useEffect
    const actionsRef = useRef<ThreeBattleArenaHandle>({
      startBattle: () => {},
      resetBattle: () => {},
      triggerPlayerStrike: () => {},
      triggerSecondaryStrike: () => {},
      triggerPlayerAbility: () => {},
      cycleCameraMode: () => 'pit',
      pushMpEvent: () => {},
    });

    useImperativeHandle(ref, () => ({
      startBattle: () => actionsRef.current.startBattle(),
      resetBattle: () => actionsRef.current.resetBattle(),
      triggerPlayerStrike: () => actionsRef.current.triggerPlayerStrike(),
      triggerSecondaryStrike: () => actionsRef.current.triggerSecondaryStrike(),
      triggerPlayerAbility: () => actionsRef.current.triggerPlayerAbility(),
      cycleCameraMode: () => actionsRef.current.cycleCameraMode(),
      pushMpEvent: (ev) => actionsRef.current.pushMpEvent(ev),
    }));

    const playerDesignKey = JSON.stringify([
      playerRobot.id,
      playerRobot.name,
      playerRobot.chassisType,
      (playerRobot.components || []).map((c) => `${c.componentId}:${c.slotId}:${c.x}:${c.y}:${c.rotation}`),
      playerRobot.appearance,
      playerRobot.stats,
      playerRobot.program?.updatedAt,
    ]);
    const oppDesignKey = opponent?.design
      ? JSON.stringify([
          opponent.design.id,
          opponent.design.name,
          opponent.design.chassisType,
          (opponent.design.components || []).map((c) => `${c.componentId}:${c.slotId}:${c.x}:${c.y}:${c.rotation}`),
          opponent.design.appearance,
          opponent.design.stats,
        ])
      : opponent?.name || '';

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const palettes: Record<
        ArenaTheme,
        {
          bg: number;
          fogDensity: number;
          hemiSky: number;
          hemiGround: number;
          keyColor: number;
          leftSpot: number;
          rightSpot: number;
          floorTint: number;
          outerFloor: number;
          wallColor: number;
          trussColor: number;
          trimHex: number;
          trimCss: string;
          ringHex: number;
          beamHex: number;
        }
      > = {
        battlebox: {
          bg: 0x08080a,
          fogDensity: 0.011,
          hemiSky: 0x8fafff,
          hemiGround: 0x101013,
          keyColor: 0xfff7ed,
          leftSpot: 0x648cff,
          rightSpot: 0xed6a60,
          floorTint: 0xffffff,
          outerFloor: 0x0c0c0f,
          wallColor: 0x15151a,
          trussColor: 0x1e1e24,
          trimHex: 0x648cff,
          trimCss: '#648cff',
          ringHex: 0x6ce99e,
          beamHex: 0xffffff,
        },
        cyber: {
          bg: 0x04040f,
          fogDensity: 0.012,
          hemiSky: 0x67e8f9,
          hemiGround: 0x090518,
          keyColor: 0xe0f2fe,
          leftSpot: 0x22d3ee,
          rightSpot: 0xe879f9,
          floorTint: 0xcfe8ff,
          outerFloor: 0x070818,
          wallColor: 0x131936,
          trussColor: 0x1b2142,
          trimHex: 0x22d3ee,
          trimCss: '#22d3ee',
          ringHex: 0xe879f9,
          beamHex: 0x67e8f9,
        },
        scrapyard: {
          bg: 0x0c0806,
          fogDensity: 0.013,
          hemiSky: 0xfde68a,
          hemiGround: 0x140d08,
          keyColor: 0xffedd5,
          leftSpot: 0xf59e0b,
          rightSpot: 0xef4444,
          floorTint: 0xebd8c5,
          outerFloor: 0x120d0a,
          wallColor: 0x29201b,
          trussColor: 0x332721,
          trimHex: 0xf97316,
          trimCss: '#f97316',
          ringHex: 0xfbbf24,
          beamHex: 0xfef3c7,
        },
      };
      const pal = palettes[arenaTheme];

      const width = container.clientWidth || 900;
      const height = container.clientHeight || 520;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(pal.bg);
      scene.fog = new THREE.FogExp2(pal.bg, pal.fogDensity);

      const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 160);
      camera.position.set(0, 9.2, 10.8);
      camera.lookAt(0, 0.3, 0);

      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      const dpr = Math.min(window.devicePixelRatio, 1.5);
      renderer.setSize(width, height);
      renderer.setPixelRatio(dpr);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const composer = new EffectComposer(renderer);
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.36, 0.52, 0.78);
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

      // High-Contrast Arena Lighting
      scene.add(new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, 0.36));
      const keyLight = new THREE.DirectionalLight(pal.keyColor, 1.85);
      keyLight.position.set(5.5, 16, 6.5);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -14;
      keyLight.shadow.camera.right = 14;
      keyLight.shadow.camera.top = 10;
      keyLight.shadow.camera.bottom = -10;
      keyLight.shadow.bias = -0.0004;
      scene.add(keyLight);

      const blueSpot = new THREE.SpotLight(pal.leftSpot, 24, 30, Math.PI / 4, 0.45);
      blueSpot.position.set(-9.5, 10.5, 0);
      scene.add(blueSpot);

      const redSpot = new THREE.SpotLight(pal.rightSpot, 24, 30, Math.PI / 4, 0.45);
      redSpot.position.set(9.5, 10.5, 0);
      scene.add(redSpot);

      // Outer Stadium Apron Deck (no bare wireframe viewport grid)
      const pitW = 900 * ARENA_SCALE;
      const pitD = 520 * ARENA_SCALE;
      const outerDeck = new THREE.Mesh(
        new THREE.PlaneGeometry(58, 50),
        new THREE.MeshStandardMaterial({
          color: pal.outerFloor,
          map: textures.carbonBump,
          bumpMap: textures.carbonBump,
          bumpScale: 0.015,
          roughness: 0.82,
          metalness: 0.35,
        })
      );
      outerDeck.rotation.x = -Math.PI / 2;
      outerDeck.position.y = -0.35;
      outerDeck.receiveShadow = true;
      scene.add(outerDeck);

      // Raised Steel Pit Apron Rim Surrounding the Combat Floor
      const apronMesh = new THREE.Mesh(
        new THREE.BoxGeometry(pitW + 3.8, 0.24, pitD + 3.4),
        new THREE.MeshStandardMaterial({
          color: pal.wallColor,
          bumpMap: textures.brushedBump,
          bumpScale: 0.012,
          roughness: 0.62,
          metalness: 0.68,
        })
      );
      apronMesh.position.y = -0.23;
      apronMesh.receiveShadow = true;
      scene.add(apronMesh);

      // 3D Heavy Bolted Steel Fighting Ground Floor (22.5 x 13.0) with Physical Specular/Roughness Map
      const floorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(pitW, 0.3, pitD),
        new THREE.MeshPhysicalMaterial({
          color: pal.floorTint,
          map: arenaTheme === 'cyber' ? textures.cyberMap : textures.arenaFloorMap,
          bumpMap: textures.arenaFloorBump,
          bumpScale: 0.025,
          roughnessMap: textures.arenaFloorRoughness,
          roughness: arenaTheme === 'scrapyard' ? 0.85 : 0.72,
          metalness: arenaTheme === 'scrapyard' ? 0.56 : 0.72,
          clearcoat: arenaTheme === 'scrapyard' ? 0.12 : 0.28,
          clearcoatRoughness: 0.38,
          envMapIntensity: 1.15,
        })
      );
      floorMesh.position.y = -0.15;
      floorMesh.receiveShadow = true;
      scene.add(floorMesh);

      // Arena Center Combat Ring, Tactical Crosshair Lines & Team Spawn Dock Plates
      const ringMat = new THREE.MeshBasicMaterial({ color: pal.ringHex, transparent: true, opacity: 0.42, side: THREE.DoubleSide });
      const centerOuterRing = new THREE.Mesh(new THREE.RingGeometry(2.35, 2.46, 48), ringMat);
      centerOuterRing.rotation.x = -Math.PI / 2;
      centerOuterRing.position.y = 0.012;
      const centerInnerRing = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 0.93, 36),
        new THREE.MeshBasicMaterial({ color: pal.trimHex, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
      );
      centerInnerRing.rotation.x = -Math.PI / 2;
      centerInnerRing.position.y = 0.012;
      const midDivider = new THREE.Mesh(
        new THREE.PlaneGeometry(0.06, pitD - 0.8),
        new THREE.MeshBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
      );
      midDivider.rotation.x = -Math.PI / 2;
      midDivider.position.y = 0.01;
      const horizDivider = new THREE.Mesh(
        new THREE.PlaneGeometry(pitW - 1.2, 0.05),
        new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
      );
      horizDivider.rotation.x = -Math.PI / 2;
      horizDivider.position.y = 0.01;
      scene.add(centerOuterRing, centerInnerRing, midDivider, horizDivider);

      [
        { x: toWorldX(120), col: 0xa3e635 },
        { x: toWorldX(780), col: 0xf87171 },
      ].forEach(({ x, col }) => {
        const dockRing = new THREE.Mesh(
          new THREE.RingGeometry(0.92, 1.04, 4),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.56, side: THREE.DoubleSide })
        );
        dockRing.rotation.x = -Math.PI / 2;
        dockRing.rotation.z = Math.PI / 4;
        dockRing.position.set(x, 0.014, 0);
        scene.add(dockRing);
      });

      // Team LED Perimeter Strips on Left (Lime) & Right (Red) Inner Walls
      const leftLedStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.1, pitD - 1.2),
        new THREE.MeshBasicMaterial({ color: 0xa3e635, toneMapped: false })
      );
      leftLedStrip.position.set(-pitW / 2 + 0.05, 0.42, 0);
      const rightLedStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.1, pitD - 1.2),
        new THREE.MeshBasicMaterial({ color: 0xf87171, toneMapped: false })
      );
      rightLedStrip.position.set(pitW / 2 - 0.05, 0.42, 0);
      scene.add(leftLedStrip, rightLedStrip);

      // Armored Perimeter Walls + Lexan Safety Glass + Stanchion Ribs + Corner Stanchions
      const wallMat = new THREE.MeshStandardMaterial({
        color: pal.wallColor,
        bumpMap: textures.brushedBump,
        bumpScale: 0.01,
        roughness: 0.38,
        metalness: 0.78,
      });
      const railTrimMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.28, metalness: 0.85 });
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.14,
        roughness: 0.06,
        metalness: 0.15,
      });
      const hazardMat = new THREE.MeshStandardMaterial({
        map: textures.hazardMap,
        roughness: 0.5,
        metalness: 0.3,
      });

      const wallSpecs: [number, number, number, number][] = [
        [0, -pitD / 2 - 0.2, pitW + 0.8, 0.4],
        [0, pitD / 2 + 0.2, pitW + 0.8, 0.4],
        [-pitW / 2 - 0.2, 0, 0.4, pitD],
        [pitW / 2 + 0.2, 0, 0.4, pitD],
      ];
      // Complete Lexan Cage Frame: Top Perimeter Steel Beam tying vertical ribs together
      wallSpecs.forEach(([wx, wz, bw, bd], idx) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.55, bd), wallMat);
        wall.position.set(wx, 0.275, wz);
        wall.castShadow = true;
        wall.receiveShadow = true;
        scene.add(wall);

        const capRail = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.06, 0.08, bd + 0.06), railTrimMat);
        capRail.position.set(wx, 0.57, wz);
        scene.add(capRail);

        const glass = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.85, bd * 0.4), glassMat);
        glass.position.set(wx, 0.99, wz);
        scene.add(glass);

        const topFrame = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.04, 0.09, bd * 0.65), railTrimMat);
        topFrame.position.set(wx, 1.44, wz);
        scene.add(topFrame);

        if (idx < 2) {
          const trimLed = new THREE.Mesh(
            new THREE.BoxGeometry(pitW - 2.4, 0.06, 0.06),
            new THREE.MeshBasicMaterial({ color: pal.trimHex, toneMapped: false })
          );
          trimLed.position.set(0, 0.42, idx === 0 ? wz + 0.21 : wz - 0.21);
          scene.add(trimLed);

          [-7.2, -3.6, 0, 3.6, 7.2].forEach((rx) => {
            const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.92, 0.24), railTrimMat);
            rib.position.set(rx, 0.98, wz);
            scene.add(rib);
          });
        } else {
          [-3.2, 0, 3.2].forEach((rz) => {
            const rib = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.92, 0.14), railTrimMat);
            rib.position.set(wx, 0.98, rz);
            scene.add(rib);
          });
        }
      });

      // Contact Shadow Shared Material & Helper
      const contactShadowMat = new THREE.MeshBasicMaterial({
        map: textures.contactShadowMap,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const addContactShadow = (wx: number, wz: number, size: number) => {
        const cs = new THREE.Mesh(new THREE.PlaneGeometry(size, size), contactShadowMat);
        cs.rotation.x = -Math.PI / 2;
        cs.position.set(wx, 0.008, wz);
        scene.add(cs);
      };

      // Low Chamfered Corner Gusset Bumpers + Recessed Safety Strobes + Floor Power Conduits (No awkward foreground sticks)
      const beaconMeshes: THREE.Mesh[] = [];
      const conduitMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.75 });
      [
        [-pitW / 2 + 0.18, -pitD / 2 + 0.18],
        [pitW / 2 - 0.18, -pitD / 2 + 0.18],
        [-pitW / 2 + 0.18, pitD / 2 - 0.18],
        [pitW / 2 - 0.18, pitD / 2 - 0.18],
      ].forEach(([cx, cz]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 1.52, 8), hazardMat);
        post.rotation.y = Math.PI / 8;
        post.position.set(cx, 0.76, cz);
        post.castShadow = true;
        post.receiveShadow = true;

        const postCap = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.1, 8), railTrimMat);
        postCap.rotation.y = Math.PI / 8;
        postCap.position.set(cx, 1.54, cz);

        // Flush recessed amber beacon ring built cleanly into bumper cap
        const strobe = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.08, 0.32),
          new THREE.MeshBasicMaterial({ color: pal.trimHex, transparent: true, opacity: 0.9, toneMapped: false })
        );
        strobe.position.set(cx, 1.6, cz);
        beaconMeshes.push(strobe);

        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.4, 8), conduitMat);
        pipe.position.set(cx * 1.14, -0.18, cz * 1.14);
        pipe.rotation.z = Math.PI / 2;
        pipe.rotation.y = Math.atan2(cz, cx);

        addContactShadow(cx * 0.95, cz * 0.95, 2.2);
        scene.add(post, postCap, strobe, pipe);
      });

      // Overhead 4-Pod Multi-Cell LED Stadium Light Rig + Soft Custom GLSL Volumetric Beams + Real Floor Pools
      const rigSpotlights: { spot: THREE.SpotLight; baseIntensity: number }[] = [];
      const beamConeHeight = 10.6;
      const beamConeGeo = new THREE.ConeGeometry(3.4, beamConeHeight, 28, 1, true);
      beamConeGeo.translate(0, -beamConeHeight * 0.5, 0);
      beamConeGeo.rotateX(-Math.PI / 2);

      const makeVolumetricMat = (hexColor: number, baseOpacity: number) =>
        new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(hexColor) },
            uOpacity: { value: baseOpacity },
          },
          vertexShader: `
            varying vec3 vNormalView;
            varying vec3 vViewPos;
            varying vec2 vUv;
            void main() {
              vUv = uv;
              vNormalView = normalize(normalMatrix * normal);
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vViewPos = -mv.xyz;
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            uniform float uOpacity;
            varying vec3 vNormalView;
            varying vec3 vViewPos;
            varying vec2 vUv;
            void main() {
              float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 2.4);
              // vUv.y is 1.0 near fixture tip, 0.0 at bottom mouth -> fade softly before floor & right at emitter
              float bottomFade = smoothstep(0.02, 0.52, vUv.y);
              float topFade = smoothstep(1.0, 0.88, vUv.y);
              float alpha = uOpacity * fresnel * bottomFade * topFade;
              gl_FragColor = vec4(uColor, alpha);
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });

      const overheadPods: { pos: [number, number, number]; target: [number, number, number]; color: number }[] = [
        { pos: [-9.2, 8.6, -9.1], target: [-3.2, 0, -1.2], color: pal.leftSpot },
        { pos: [9.2, 8.6, -9.1], target: [3.2, 0, -1.2], color: pal.rightSpot },
        { pos: [-12.6, 8.8, 7.6], target: [-3.2, 0, 1.6], color: pal.beamHex },
        { pos: [12.6, 8.8, 7.6], target: [3.2, 0, 1.6], color: pal.beamHex },
      ];

      overheadPods.forEach(({ pos, target, color }) => {
        const podGroup = new THREE.Group();
        podGroup.position.set(pos[0], pos[1], pos[2]);
        podGroup.lookAt(target[0], target[1], target[2]);

        // Yoke bracket + angled heatsink floodlight housing
        const housing = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.62, 0.36), wallMat);
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.54, 0.08), railTrimMat);
        bezel.position.z = 0.16;
        podGroup.add(housing, bezel);

        // 3x2 recessed stadium LED cells
        const cellMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 3; c++) {
            const cell = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.18), cellMat);
            cell.position.set(-0.38 + c * 0.38, -0.12 + r * 0.24, 0.21);
            podGroup.add(cell);
          }
        }
        scene.add(podGroup);

        // Real circular SpotLight pool onto the steel deck
        const spot = new THREE.SpotLight(color, 34, 32, Math.PI / 6.2, 0.72, 1.35);
        spot.position.set(pos[0], pos[1], pos[2]);
        spot.target.position.set(target[0], target[1], target[2]);
        scene.add(spot, spot.target);
        rigSpotlights.push({ spot, baseIntensity: 34 });

        // Soft-edge volumetric shader beam
        const beam = new THREE.Mesh(beamConeGeo, makeVolumetricMat(color, 0.16));
        beam.position.set(pos[0], pos[1], pos[2]);
        beam.lookAt(target[0], target[1], target[2]);
        scene.add(beam);
      });

      // === 3D STADIUM & INDUSTRIAL HANGAR BACKGROUND ENVIRONMENT ===
      const envGroup = new THREE.Group();
      const steelGirderMat = new THREE.MeshStandardMaterial({ color: pal.trussColor, roughness: 0.48, metalness: 0.78 });
      const bleacherMat = new THREE.MeshStandardMaterial({ color: 0x0f1623, roughness: 0.75, metalness: 0.42 });
      const hangarWallMat = new THREE.MeshStandardMaterial({
        map: textures.stadiumWallMap,
        color: pal.wallColor,
        roughness: 0.75,
        metalness: 0.45,
      });

      // Pit-side Outer Safety Catwalk Railings with Upright Stanchions
      const railGeoLong = new THREE.BoxGeometry(pitW + 3.4, 0.06, 0.06);
      const railGeoShort = new THREE.BoxGeometry(0.06, 0.06, pitD + 2.8);
      [-pitD / 2 - 1.45, pitD / 2 + 1.45].forEach((rz) => {
        const rail = new THREE.Mesh(railGeoLong, railTrimMat);
        rail.position.set(0, 0.28, rz);
        envGroup.add(rail);
        for (let rx = -11; rx <= 11; rx += 2.75) {
          const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.08), railTrimMat);
          st.position.set(rx, 0.04, rz);
          envGroup.add(st);
        }
      });
      [-pitW / 2 - 1.65, pitW / 2 + 1.65].forEach((rx) => {
        const rail = new THREE.Mesh(railGeoShort, railTrimMat);
        rail.position.set(rx, 0.28, 0);
        envGroup.add(rail);
        for (let rz = -6; rz <= 6; rz += 3) {
          const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.08), railTrimMat);
          st.position.set(rx, 0.04, rz);
          envGroup.add(st);
        }
      });

      // Open-Lattice Steel Truss Column & Span Builder
      const buildLatticeTrussColumn = (px: number, pz: number, h: number) => {
        const g = new THREE.Group();
        g.position.set(px, -0.35, pz);
        const w = 0.85;
        const chordGeo = new THREE.BoxGeometry(0.11, h, 0.11);
        [
          [-w / 2, -w / 2],
          [w / 2, -w / 2],
          [-w / 2, w / 2],
          [w / 2, w / 2],
        ].forEach(([ox, oz]) => {
          const ch = new THREE.Mesh(chordGeo, steelGirderMat);
          ch.position.set(ox, h / 2, oz);
          g.add(ch);
        });
        const rungCount = Math.floor(h / 1.5);
        for (let r = 1; r <= rungCount; r++) {
          const ry = r * 1.5;
          const rungX = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, 0.07), steelGirderMat);
          rungX.position.set(0, ry, -w / 2);
          const rungX2 = rungX.clone();
          rungX2.position.z = w / 2;
          const rungZ = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, w), steelGirderMat);
          rungZ.position.set(-w / 2, ry, 0);
          const rungZ2 = rungZ.clone();
          rungZ2.position.x = w / 2;
          g.add(rungX, rungX2, rungZ, rungZ2);
        }
        const lightTube = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, h * 0.65, 0.08),
          new THREE.MeshBasicMaterial({ color: pal.leftSpot, toneMapped: false, transparent: true, opacity: 0.72 })
        );
        lightTube.position.set(px > 0 ? -0.45 : 0.45, h * 0.42, pz > 0 ? -0.45 : 0.45);
        g.add(lightTube);
        envGroup.add(g);
      };

      const colPositions: [number, number][] = [
        [-14.2, -9.4],
        [14.2, -9.4],
        [-14.2, 9.4],
        [14.2, 9.4],
        [-21.0, -16.0],
        [21.0, -16.0],
        [-21.0, 16.0],
        [21.0, 16.0],
      ];
      colPositions.forEach(([px, pz]) => buildLatticeTrussColumn(px, pz, 12.8));

      // Overhead North Truss Bridge & Dynamic CanvasTexture Jumbotron
      const topChord = new THREE.Mesh(new THREE.BoxGeometry(29.2, 0.22, 0.9), steelGirderMat);
      topChord.position.set(0, 9.15, -9.4);
      const botChord = new THREE.Mesh(new THREE.BoxGeometry(29.2, 0.22, 0.9), steelGirderMat);
      botChord.position.set(0, 8.35, -9.4);
      envGroup.add(topChord, botChord);
      for (let tx = -13.5; tx <= 13.5; tx += 1.8) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.75), steelGirderMat);
        strut.position.set(tx, 8.75, -9.4);
        envGroup.add(strut);
      }

      const jumbotronTex = createJumbotronTexture({
        modeLabel: mode.replace(/_/g, ' '),
        p1Name: playerRobot.name || 'DOOMBOT',
        p2Name: opponent?.name || 'RIVAL BOT',
        accentCss: pal.trimCss,
      });
      const jumbotronHousing = new THREE.Mesh(new THREE.BoxGeometry(11.4, 3.25, 0.65), wallMat);
      jumbotronHousing.position.set(0, 6.75, -9.4);
      const jumbotronScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(10.8, 2.8),
        new THREE.MeshBasicMaterial({ map: jumbotronTex })
      );
      jumbotronScreen.position.set(0, 6.75, -9.05);
      const jumbotronFrame = new THREE.Mesh(
        new THREE.BoxGeometry(11.6, 0.12, 0.72),
        new THREE.MeshBasicMaterial({ color: pal.trimHex, toneMapped: false })
      );
      jumbotronFrame.position.set(0, 8.42, -9.4);
      envGroup.add(jumbotronHousing, jumbotronScreen, jumbotronFrame);

      // Stepped Stadium Spectator Tiers + Animated Camera Flash Bulbs (Crowd Twinkle)
      const crowdFlashes: { mesh: THREE.Mesh; timer: number }[] = [];
      const flashGeo = new THREE.SphereGeometry(0.08, 6, 6);
      const buildBleacherBank = (
        length: number,
        tiers: number,
        originX: number,
        originZ: number,
        rotY: number,
        accentHex: number
      ) => {
        const bank = new THREE.Group();
        bank.position.set(originX, -0.35, originZ);
        bank.rotation.y = rotY;
        const accentMat = new THREE.MeshBasicMaterial({ color: accentHex, toneMapped: false, transparent: true, opacity: 0.75 });
        const seatRowMat = new THREE.MeshStandardMaterial({ color: 0x162030, roughness: 0.7, metalness: 0.3 });
        for (let t = 0; t < tiers; t++) {
          const stepH = 0.8 + t * 0.78;
          const stepZ = t * 1.45;
          const bench = new THREE.Mesh(new THREE.BoxGeometry(length, stepH, 1.38), bleacherMat);
          bench.position.set(0, stepH * 0.5, -stepZ);
          bench.receiveShadow = true;
          bank.add(bench);

          const strip = new THREE.Mesh(new THREE.BoxGeometry(length - 0.5, 0.05, 0.06), accentMat);
          strip.position.set(0, stepH - 0.05, -stepZ + 0.7);
          bank.add(strip);

          // Continuous seat backrest rail + subtle light-stick flashes (instead of blocky cubes)
          const rail = new THREE.Mesh(new THREE.BoxGeometry(length - 0.8, 0.24, 0.14), seatRowMat);
          rail.position.set(0, stepH + 0.16, -stepZ - 0.45);
          bank.add(rail);

          for (let f = 0; f < 3; f++) {
            const fx = -length * 0.4 + Math.random() * length * 0.8;
            const flash = new THREE.Mesh(
              flashGeo,
              new THREE.MeshBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 0, toneMapped: false })
            );
            flash.position.set(fx, stepH + 0.42, -stepZ);
            bank.add(flash);
            crowdFlashes.push({ mesh: flash, timer: Math.random() * 4 });
          }
        }
        envGroup.add(bank);
      };

      buildBleacherBank(26.5, 4, 0, -10.4, 0, pal.ringHex);
      buildBleacherBank(15.5, 3, -15.6, 0, Math.PI / 2, pal.leftSpot);
      buildBleacherBank(15.5, 3, 15.6, 0, -Math.PI / 2, pal.rightSpot);
      buildBleacherBank(25, 3, 0, 17.8, Math.PI, pal.trimHex);

      // Textured Ribbed Hangar Perimeter Bulkhead Walls
      const northWall = new THREE.Mesh(new THREE.BoxGeometry(58, 15, 0.8), hangarWallMat);
      northWall.position.set(0, 7.0, -23.5);
      const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 15, 50), hangarWallMat);
      westWall.position.set(-28.0, 7.0, 0);
      const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 15, 50), hangarWallMat);
      eastWall.position.set(28.0, 7.0, 0);
      const southWall = new THREE.Mesh(new THREE.BoxGeometry(58, 15, 0.8), hangarWallMat);
      southWall.position.set(0, 7.0, 23.5);
      envGroup.add(northWall, westWall, eastWall, southWall);

      // Enclosed Stadium Roof Rafters & Canopy (auto-hides in 'top' overhead camera so aerial view stays clear)
      const ceilingGroup = new THREE.Group();
      const roofPanelMat = new THREE.MeshStandardMaterial({ color: 0x070a12, roughness: 0.9, metalness: 0.3 });
      const ceilingSlab = new THREE.Mesh(new THREE.PlaneGeometry(58, 50), roofPanelMat);
      ceilingSlab.rotation.x = Math.PI / 2;
      ceilingSlab.position.y = 14.5;
      ceilingGroup.add(ceilingSlab);
      [-14, -7, 0, 7, 14].forEach((rx) => {
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.65, 48), steelGirderMat);
        rafter.position.set(rx, 13.8, 0);
        ceilingGroup.add(rafter);
      });
      // South & Side Perimeter Lighting Truss Rig connecting the 4 Overhead Light Pods
      const southRig = new THREE.Mesh(new THREE.BoxGeometry(27, 0.45, 0.45), steelGirderMat);
      southRig.position.set(0, 9.1, 7.6);
      const westRig = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 17.5), steelGirderMat);
      westRig.position.set(-12.6, 8.95, -0.8);
      const eastRig = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 17.5), steelGirderMat);
      eastRig.position.set(12.6, 8.95, -0.8);
      ceilingGroup.add(southRig, westRig, eastRig);
      scene.add(ceilingGroup);

      scene.add(envGroup);

      // Mode-Specific 3D Arena Props
      let sumoDisc: THREE.Mesh | null = null;
      let sumoRingMesh: THREE.Mesh | null = null;
      let flagMesh: THREE.Mesh | null = null;
      let suddenDeathWall: THREE.Mesh | null = null;
      const pillars: { x: number; y: number; r: number }[] = [];
      const pads: { x: number; y: number; r: number; kind: 'boost' | 'emp' }[] = [];
      const sawBlades: { x: number; y: number; r: number; mesh: THREE.Group }[] = [];
      const flipperPlates: { x: number; y: number; r: number; mesh: THREE.Group; timer: number }[] = [];

      const add3DPillar = (ax: number, ay: number, r: number) => {
        pillars.push({ x: ax, y: ay, r });
        const pMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(r * ARENA_SCALE, r * ARENA_SCALE * 1.08, 0.95, 20),
          wallMat
        );
        pMesh.position.set(toWorldX(ax), 0.475, toWorldZ(ay));
        pMesh.castShadow = true;
        pMesh.receiveShadow = true;
        const cap = new THREE.Mesh(
          new THREE.TorusGeometry(r * ARENA_SCALE * 0.96, 0.05, 8, 24),
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.8 })
        );
        cap.rotation.x = Math.PI / 2;
        cap.position.y = 0.46;
        pMesh.add(cap);
        addContactShadow(toWorldX(ax), toWorldZ(ay), r * ARENA_SCALE * 3.1);
        scene.add(pMesh);
      };

      const add3DPad = (ax: number, ay: number, r: number, kind: 'boost' | 'emp') => {
        pads.push({ x: ax, y: ay, r, kind });
        const col = kind === 'boost' ? 0x38bdf8 : 0xa855f7;
        const padRing = new THREE.Mesh(
          new THREE.RingGeometry(r * ARENA_SCALE * 0.55, r * ARENA_SCALE, 24),
          new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
        );
        padRing.rotation.x = -Math.PI / 2;
        padRing.position.set(toWorldX(ax), 0.02, toWorldZ(ay));
        scene.add(padRing);
      };

      if (mode !== 'sumo') {
        [
          { x: 165, y: 92 },
          { x: 735, y: 92 },
          { x: 165, y: 428 },
          { x: 735, y: 428 },
        ].forEach((s) => {
          const bay = new THREE.Mesh(
            new THREE.BoxGeometry(1.42, 0.025, 1.42),
            new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.7 })
          );
          bay.position.set(toWorldX(s.x), 0.01, toWorldZ(s.y));
          scene.add(bay);

          const slot = new THREE.Mesh(
            new THREE.RingGeometry(0.4, 0.65, 20),
            new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
          );
          slot.rotation.x = -Math.PI / 2;
          slot.position.set(toWorldX(s.x), 0.024, toWorldZ(s.y));
          scene.add(slot);

          const sawGroup = new THREE.Group();
          sawGroup.position.set(toWorldX(s.x), 0.08, toWorldZ(s.y));
          const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(0.52, 0.52, 0.06, 16),
            new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 })
          );
          sawGroup.add(disc);
          for (let t = 0; t < 6; t++) {
            const ang = (t * Math.PI * 2) / 6;
            const tooth = new THREE.Mesh(
              new THREE.ConeGeometry(0.1, 0.22, 4),
              new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b })
            );
            tooth.position.set(Math.cos(ang) * 0.55, 0, Math.sin(ang) * 0.55);
            tooth.rotation.z = -Math.PI / 2;
            tooth.rotation.y = -ang;
            sawGroup.add(tooth);
          }
          scene.add(sawGroup);
          sawBlades.push({ x: s.x, y: s.y, r: 22, mesh: sawGroup });
        });

        [
          { x: 450, y: 58 },
          { x: 450, y: 462 },
        ].forEach((fl) => {
          const flGroup = new THREE.Group();
          flGroup.position.set(toWorldX(fl.x), 0.04, toWorldZ(fl.y));
          const plate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.85), hazardMat);
          plate.castShadow = true;
          flGroup.add(plate);
          scene.add(flGroup);
          flipperPlates.push({ x: fl.x, y: fl.y, r: 22, mesh: flGroup, timer: 0 });
        });
      }

      // Hydraulic Pulverizer Overhead Crushers (non-Sumo modes)
      const pulverizers: {
        x: number;
        y: number;
        r: number;
        arm: THREE.Group;
        timer: number;
        cooldownSec: number;
      }[] = [];
      if (mode !== 'sumo') {
        [
          { x: 250, y: 68, sideZ: -1 },
          { x: 650, y: 452, sideZ: 1 },
        ].forEach((pv) => {
          const base = new THREE.Group();
          base.position.set(toWorldX(pv.x), 0, toWorldZ(pv.y));
          // Warning hazard pad on floor
          const padRing = new THREE.Mesh(
            new THREE.RingGeometry(0.62, 0.78, 24),
            new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
          );
          padRing.rotation.x = -Math.PI / 2;
          padRing.position.y = 0.035;
          base.add(padRing);

          // Rear hydraulic stanchion post + pivoted mallet arm
          const post = new THREE.Mesh(
            new THREE.BoxGeometry(0.28, 1.55, 0.28),
            new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.3 })
          );
          post.position.set(0, 0.78, pv.sideZ * 0.95);
          post.castShadow = true;
          base.add(post);

          const armPivot = new THREE.Group();
          armPivot.position.set(0, 1.35, pv.sideZ * 0.95);
          const boom = new THREE.Mesh(
            new THREE.BoxGeometry(0.16, 0.16, 1.05),
            new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.65, roughness: 0.3 })
          );
          boom.position.set(0, 0, -pv.sideZ * 0.52);
          const mallet = new THREE.Mesh(
            new THREE.CylinderGeometry(0.34, 0.38, 0.44, 12),
            new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.88, roughness: 0.22 })
          );
          mallet.position.set(0, -0.22, -pv.sideZ * 0.95);
          mallet.castShadow = true;
          armPivot.add(boom, mallet);
          armPivot.rotation.x = pv.sideZ * 0.65; // Cocked upward ready to crush
          base.add(armPivot);

          scene.add(base);
          pulverizers.push({ x: pv.x, y: pv.y, r: 30, arm: armPivot, timer: 0, cooldownSec: 0 });
        });
      }

      if (mode === 'sumo') {
        const rWorld = 215 * ARENA_SCALE;
        sumoDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(rWorld, rWorld * 1.03, 0.14, 48),
          new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.45, metalness: 0.65 })
        );
        sumoDisc.position.y = 0.05;
        sumoDisc.receiveShadow = true;
        scene.add(sumoDisc);

        sumoRingMesh = new THREE.Mesh(
          new THREE.TorusGeometry(rWorld, 0.08, 8, 64),
          new THREE.MeshStandardMaterial({ color: 0xf87171, emissive: 0xef4444, emissiveIntensity: 1.4 })
        );
        sumoRingMesh.rotation.x = Math.PI / 2;
        sumoRingMesh.position.y = 0.12;
        scene.add(sumoRingMesh);
        add3DPad(450, 260, 28, 'boost');
      } else if (mode === 'king_of_arena') {
        const zoneRing = new THREE.Mesh(
          new THREE.RingGeometry(2.15, 2.38, 48),
          new THREE.MeshBasicMaterial({ color: 0xa3e635, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
        );
        zoneRing.rotation.x = -Math.PI / 2;
        zoneRing.position.y = 0.025;
        scene.add(zoneRing);
        add3DPillar(250, 155, 24);
        add3DPillar(650, 365, 24);
        add3DPad(450, 118, 24, 'emp');
        add3DPad(450, 402, 24, 'emp');
      } else if (mode === 'capture_flag') {
        const bBase = new THREE.Mesh(
          new THREE.BoxGeometry(1.8, 0.06, 3.2),
          new THREE.MeshBasicMaterial({ color: 0xa3e635, transparent: true, opacity: 0.28 })
        );
        bBase.position.set(toWorldX(80), 0.03, 0);
        const rBase = new THREE.Mesh(
          new THREE.BoxGeometry(1.8, 0.06, 3.2),
          new THREE.MeshBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.28 })
        );
        rBase.position.set(toWorldX(820), 0.03, 0);
        scene.add(bBase, rBase);

        flagMesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.38, 0),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.3, metalness: 0.6 })
        );
        flagMesh.position.set(0, 0.65, 0);
        scene.add(flagMesh);

        add3DPillar(315, 155, 22);
        add3DPillar(585, 365, 22);
        add3DPad(450, 125, 24, 'boost');
        add3DPad(450, 395, 24, 'boost');
      } else {
        add3DPillar(300, 155, 24);
        add3DPillar(600, 365, 24);
        add3DPad(450, 125, 24, 'boost');
        add3DPad(450, 395, 24, 'boost');
        add3DPad(450, 260, 24, 'emp');
      }

      suddenDeathWall = new THREE.Mesh(
        new THREE.BoxGeometry(pitW - 0.5, 0.5, pitD - 0.5),
        new THREE.MeshBasicMaterial({ color: 0xef4444, wireframe: true, transparent: true, opacity: 0 })
      );
      suddenDeathWall.position.y = 0.26;
      scene.add(suddenDeathWall);

      // Floor Mouse Aim Reticle
      const reticle = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.42, 24),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
      );
      reticle.rotation.x = -Math.PI / 2;
      reticle.position.y = 0.04;
      reticle.visible = false;
      scene.add(reticle);

      // Sensor Debug Ring & Line (3D)
      const sensorRing3D = new THREE.Mesh(
        new THREE.RingGeometry(0.96, 1.0, 48),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
      );
      sensorRing3D.rotation.x = -Math.PI / 2;
      sensorRing3D.position.y = 0.035;
      sensorRing3D.visible = false;
      scene.add(sensorRing3D);

      // Supply Crate 3D Mesh
      const crateMat = new THREE.MeshStandardMaterial({
        color: 0x064e3b,
        emissive: 0x22c55e,
        emissiveIntensity: 0.8,
        roughness: 0.3,
      });
      const crateGroup = new THREE.Group();
      crateGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.65), crateMat));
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
      const p2Rig = buildCombat3DRobot({
        chassisType: oppSpec.chassisType,
        components: oppSpec.components,
        appearance: oppSpec.appearance,
        weaponType: p2Weapon.type,
        textures,
        fallbackPrimary: '#27272A',
        fallbackLed: '#F87171',
      });
      scene.add(p2Rig.root);

      // 3D VFX & Physical Debris Pools
      const sparks: SparkParticle[] = [];
      const debrisChunks: { mesh: THREE.Object3D; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; life: number }[] = [];
      const floorDecals: { mesh: THREE.Mesh; life: number; maxLife: number }[] = [];
      const laserBolts: LaserBolt3D[] = [];
      const sprites: { sp: THREE.Sprite; life: number }[] = [];
      const shockwaves: { mesh: THREE.Mesh; life: number; maxLife: number; grow: number }[] = [];
      const weaponBeams: { mesh: THREE.Mesh; life: number; maxLife: number }[] = [];
      let shakeIntensity = 0;
      let hitFlashBoost = 0;
      let hitStopSec = 0;
      let koSlowMoTimer = 0;
      let koFocusBot: SimBot | null = null;
      let crateKind: 'repair' | 'overcharge' = 'repair';
      let skidTimer = 0;

      // Shared pooled VFX geometries & cached spark materials (prevents GPU churn/leaks mid-fight)
      const sharedSparkGeo = new THREE.SphereGeometry(0.055, 6, 6);
      const sharedSmokeGeo = new THREE.SphereGeometry(0.18, 8, 8);
      const sharedDecalGeo = new THREE.CircleGeometry(1, 16);
      const sharedShockRingGeo = new THREE.RingGeometry(0.25, 0.45, 28);
      const sharedBeamGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
      const sharedFlameConeGeo = new THREE.ConeGeometry(0.75, 2.8, 12);
      const sparkMatCache = new Map<number, THREE.MeshBasicMaterial>();
      const getSparkMat = (color: number) => {
        let m = sparkMatCache.get(color);
        if (!m) {
          m = new THREE.MeshBasicMaterial({ color });
          sparkMatCache.set(color, m);
        }
        return m;
      };
      const sharedSmokeMat = new THREE.MeshBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.48 });

      const spawnFloorDecal = (wx: number, wz: number, radius: number, color: number, life = 5.5, opacity = 0.55) => {
        const mesh = new THREE.Mesh(
          sharedDecalGeo,
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
        );
        mesh.scale.setScalar(radius);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(wx, 0.022, wz);
        scene.add(mesh);
        floorDecals.push({ mesh, life, maxLife: life });
        if (floorDecals.length > 48) {
          const old = floorDecals.shift();
          if (old) {
            scene.remove(old.mesh);
            (old.mesh.material as THREE.Material).dispose();
          }
        }
      };

      const detachBotArmorPart = (bot: SimBot, part: THREE.Object3D) => {
        const worldPos = new THREE.Vector3();
        part.getWorldPosition(worldPos);
        const clone = part.clone();
        clone.position.copy(worldPos);
        part.visible = false;
        scene.add(clone);
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.8 + Math.random() * 4.2;
        debrisChunks.push({
          mesh: clone,
          vx: Math.cos(ang) * spd,
          vy: 3.4 + Math.random() * 3.0,
          vz: Math.sin(ang) * spd,
          rx: (Math.random() - 0.5) * 14,
          ry: (Math.random() - 0.5) * 14,
          rz: (Math.random() - 0.5) * 14,
          life: 6.0,
        });
        spawn3DSparks(worldPos.x, worldPos.y, worldPos.z, 0xfbbf24, 12);
      };

      const checkDebrisDrop = (bot: SimBot) => {
        if (bot.hp <= 70 && bot.debrisStage < 1) {
          bot.debrisStage = 1;
          const part = bot.rig.debrisParts[0];
          if (part && part.visible) detachBotArmorPart(bot, part);
        }
        if (bot.hp <= 40 && bot.debrisStage < 2) {
          bot.debrisStage = 2;
          for (let k = 1; k < Math.min(3, bot.rig.debrisParts.length); k++) {
            const part = bot.rig.debrisParts[k];
            if (part && part.visible) detachBotArmorPart(bot, part);
          }
        }
      };

      const spawn3DSparks = (wx: number, wy: number, wz: number, color: number, count = 14) => {
        if (count >= 10) hitFlashBoost = Math.min(1, hitFlashBoost + 0.42);
        const mat = getSparkMat(color);
        for (let i = 0; i < count; i++) {
          const m = new THREE.Mesh(sharedSparkGeo, mat);
          m.position.set(wx, wy, wz);
          scene.add(m);
          const ang = Math.random() * Math.PI * 2;
          const spd = 2.5 + Math.random() * 5.5;
          sparks.push({
            mesh: m,
            vx: Math.cos(ang) * spd,
            vy: 2.0 + Math.random() * 4.5,
            vz: Math.sin(ang) * spd,
            life: 0.45 + Math.random() * 0.25,
            maxLife: 0.65,
            gravity: 16,
          });
        }
      };

      const spawn3DSmoke = (wx: number, wz: number) => {
        const m = new THREE.Mesh(sharedSmokeGeo, sharedSmokeMat);
        m.position.set(wx + (Math.random() - 0.5) * 0.3, 0.45, wz + (Math.random() - 0.5) * 0.3);
        scene.add(m);
        sparks.push({
          mesh: m,
          vx: (Math.random() - 0.5) * 0.5,
          vy: 1.4,
          vz: (Math.random() - 0.5) * 0.5,
          life: 0.55,
          maxLife: 0.55,
          gravity: -0.5,
        });
      };

      const spawn3DShockwave = (wx: number, wz: number, color: number, grow = 6.5) => {
        const mesh = new THREE.Mesh(
          sharedShockRingGeo,
          new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(wx, 0.08, wz);
        scene.add(mesh);
        shockwaves.push({ mesh, life: 0.36, maxLife: 0.36, grow });
      };

      const spawn3DBeam = (x1: number, z1: number, x2: number, z2: number, color: number, radius = 0.09, life = 0.22) => {
        const len = Math.max(0.2, Math.hypot(x2 - x1, z2 - z1));
        const mesh = new THREE.Mesh(
          sharedBeamGeo,
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 })
        );
        mesh.scale.set(radius, len, radius);
        mesh.position.set((x1 + x2) * 0.5, 0.42, (z1 + z2) * 0.5);
        mesh.rotation.x = Math.PI / 2;
        mesh.rotation.z = Math.atan2(x2 - x1, z2 - z1);
        scene.add(mesh);
        weaponBeams.push({ mesh, life, maxLife: life });
      };

      const spawn3DFlameCone = (ax: number, ay: number, angleDeg: number) => {
        const rad = (angleDeg * Math.PI) / 180;
        const distWorld = 1.9;
        const cone = new THREE.Mesh(
          sharedFlameConeGeo,
          new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.72 })
        );
        cone.rotation.x = -Math.PI / 2;
        cone.rotation.z = -rad + Math.PI / 2;
        cone.position.set(
          toWorldX(ax) + Math.cos(rad) * distWorld,
          0.38,
          toWorldZ(ay) + Math.sin(rad) * distWorld
        );
        scene.add(cone);
        weaponBeams.push({ mesh: cone, life: 0.24, maxLife: 0.24 });
      };

      const spawn3DPopup = (wx: number, wz: number, text: string, color: string) => {
        const sp = createTextSprite(text, color);
        sp.position.set(wx, 1.35, wz);
        scene.add(sp);
        sprites.push({ sp, life: 0.75 });
      };

      const spawn3DExplosion = (wx: number, wz: number) => {
        spawn3DSparks(wx, 0.4, wz, 0xf97316, 26);
        spawn3DSparks(wx, 0.4, wz, 0xfbbf24, 18);
        spawn3DShockwave(wx, wz, 0xfbbf24, 11);
        soundEngine.playExplosion();
        shakeIntensity = 0.45;
        hitFlashBoost = 1;
      };

      // Local AI Simulation State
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
        ability: AbilitySpec,
        weapon: WeaponSpec,
        secondaryWeapon: WeaponSpec | null,
        rig: Combat3DRig
      ): SimBot => ({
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
        hasFrontArmor: comps.some((c) => ['add_armor_plate', 'add_plasma_shield', 'add_hydraulic_ram', 'sensor_touch'].includes(c.componentId)),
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
        knockbackLockSec: 0,
        parryWindowSec: 0,
        overchargeSec: 0,
        hitFlashSec: 0,
        hitTiltX: 0,
        hitTiltZ: 0,
        debrisStage: 0,
        brownout: false,
        boosting: false,
        lastThrottle: 0,
        lastTurn: 0,
        rig,
      });

      const p1 = makeSimBot(
        playerRobot.name,
        180,
        260,
        0,
        playerRobot.stats.speed,
        playerRobot.stats.acceleration || playerRobot.stats.speed,
        playerRobot.stats.durability,
        playerRobot.stats.stability,
        playerRobot.stats.weight || 15,
        playerRobot.stats.batteryCapacity || 180,
        playerRobot.stats.sensorRange || 140,
        playerRobot.components || [],
        p1Ability,
        p1Weapon,
        p1Loadout.secondary,
        p1Rig
      );

      const p2 = makeSimBot(
        opponent?.name || 'Rival AI',
        720,
        260,
        180,
        oppDesign?.stats.speed ?? opponent?.speed ?? 58,
        oppDesign?.stats.acceleration ?? opponent?.speed ?? 58,
        oppDesign?.stats.durability ?? opponent?.durability ?? 45,
        oppDesign?.stats.stability ?? opponent?.stability ?? 45,
        oppDesign?.stats.weight ?? opponent?.weight ?? 15,
        oppDesign?.stats.batteryCapacity ?? opponent?.batteryCapacity ?? 200,
        oppDesign?.stats.sensorRange ?? opponent?.sensorRange ?? 180,
        oppSpec.components || [],
        p2Ability,
        p2Weapon,
        p2Loadout.secondary,
        p2Rig
      );

      let p1Interp: SafeRobotInterpreter;
      let p2Interp: SafeRobotInterpreter | undefined;
      let running = false;
      let concluding = false;
      let finished = false;
      let elapsedSec = 0;
      const timeLimitSec = 45;
      let currentSumoRadius = 215;
      let suddenDeath = false;
      let collisionCooldown = 0;
      let flagPos = { x: 450, y: 260 };
      let repairCratePos: { x: number; y: number } | null = null;
      let nextCrateTimer = 10;
      let hudTimer = 0;
      let smokeTimer = 0;
      let replayTimer = 0;
      let replayFrames: BattleReplayFrame[] = [];
      let battleLogs: string[] = [];
      let aiStrafeDir = 1;
      let aiStrafeTimer = 0;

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
        callbacksRef.current.onHud?.({
          running,
          elapsedSec,
          timeLimitSec,
          playerHp: Math.round(p1.hp),
          opponentHp: Math.round(p2.hp),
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
          suddenDeath,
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
        currentSumoRadius = 215;
        suddenDeath = false;
        flagPos = { x: 450, y: 260 };
        repairCratePos = null;
        crateGroup.visible = false;
        nextCrateTimer = 10;
        replayFrames = [];
        replayTimer = 0;
        battleLogs = [];
        for (const lb of laserBolts) scene.remove(lb.mesh);
        laserBolts.length = 0;
        for (const wb of weaponBeams) {
          scene.remove(wb.mesh);
          (wb.mesh.material as THREE.Material).dispose();
        }
        weaponBeams.length = 0;
        for (const dc of debrisChunks) scene.remove(dc.mesh);
        debrisChunks.length = 0;
        for (const fd of floorDecals) {
          scene.remove(fd.mesh);
          (fd.mesh.material as THREE.Material).dispose();
        }
        floorDecals.length = 0;
        hitStopSec = 0;
        koSlowMoTimer = 0;
        koFocusBot = null;
        crateKind = 'repair';
        crateMat.color.setHex(0x064e3b);
        crateMat.emissive.setHex(0x22c55e);
        for (const pv of pulverizers) {
          pv.timer = 0;
          pv.cooldownSec = 0;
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
        if (flagMesh) flagMesh.position.set(0, 0.65, 0);

        [
          { b: p1, x: 180, y: 260, a: 0 },
          { b: p2, x: 720, y: 260, a: 180 },
        ].forEach(({ b, x, y, a }) => {
          b.x = x;
          b.y = y;
          b.vx = 0;
          b.vy = 0;
          b.angle = a;
          b.angularVel = 0;
          b.hp = 100;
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
          b.knockbackLockSec = 0;
          b.parryWindowSec = 0;
          b.overchargeSec = 0;
          b.hitFlashSec = 0;
          b.hitTiltX = 0;
          b.hitTiltZ = 0;
          b.debrisStage = 0;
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
          b.rig.root.rotation.y = arenaAngleToThreeY(a);
        });

        p1Interp = new SafeRobotInterpreter(playerRobot.program?.compiled || fallbackProgram);
        p2Interp = oppDesign?.program?.compiled ? new SafeRobotInterpreter(oppDesign.program.compiled) : undefined;
        emitHud();
      };

      const applyWeaponDamage = (
        rawDamage: number,
        target: SimBot,
        actor: SimBot,
        isPlayer: boolean,
        armorPiercePct = 0,
        shieldBreakMult = 1
      ) => {
        // Perfect Parry window when Kinetic Brace was timed right before impact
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
          spawn3DShockwave(toWorldX(target.x), toWorldZ(target.y), 0x38bdf8, 4.5);
          spawn3DSparks(toWorldX((actor.x + target.x) * 0.5), 0.42, toWorldZ((actor.y + target.y) * 0.5), 0x38bdf8, 18);
          spawn3DPopup(toWorldX(target.x), toWorldZ(target.y), 'PARRIED!', '#38BDF8');
          logMsg(`${target.name} PARRIED ${actor.name}'s attack!`);
          return 0;
        }

        // Directional Flank & Rear Critical Hit Multipliers
        const hitBearing = Math.abs(relBearing(target.x, target.y, target.angle, actor.x, actor.y));
        const dirMult = hitBearing > 115 ? 1.35 : hitBearing >= 60 ? 1.15 : 1.0;

        const armorFactor = 1 - target.durabilityStat * 0.004 * (1 - armorPiercePct);
        let dmg = rawDamage * dirMult * armorFactor;
        if (target.ability.type === 'kinetic_brace' && target.abilityActiveSec > 0) {
          dmg *= Math.min(0.9, 0.5 * shieldBreakMult);
        }
        dmg = Math.max(4, dmg);
        target.hp = Math.max(0, target.hp - dmg);
        target.hitFlashSec = 0.11;
        const hRad = Math.atan2(target.y - actor.y, target.x - actor.x);
        const relAng = hRad - (target.angle * Math.PI) / 180;
        target.hitTiltX = Math.cos(relAng) * 0.22;
        target.hitTiltZ = Math.sin(relAng) * 0.22;

        if (dirMult >= 1.3) {
          soundEngine.playCrit();
          spawn3DPopup(toWorldX(target.x), toWorldZ(target.y) - 0.35, `REAR CRIT x1.35!`, '#FACC15');
        } else if (dirMult >= 1.15) {
          spawn3DPopup(toWorldX(target.x), toWorldZ(target.y) - 0.35, `FLANK x1.15`, '#38BDF8');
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
          if (isPlayer) spawn3DPopup(toWorldX(actor.x), toWorldZ(actor.y), 'LOW ENERGY', '#F87171');
          return false;
        }
        const coolFactor = actor.overchargeSec > 0 ? 0.65 : 1.0;
        if (isSecondary) actor.secondaryStrikeCooldownSec = wSpec.cooldownSec * coolFactor;
        else actor.strikeCooldownSec = wSpec.cooldownSec * coolFactor;
        actor.pistonAnimSec = 0.24;
        actor.energy = Math.max(0, actor.energy - effectiveCost);
        const rad = (actor.angle * Math.PI) / 180;

        // Newton recoil impulse on high-energy / ballistic weapons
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
          const bearing = Math.abs(relBearing(actor.x, actor.y, actor.angle, target.x, target.y));
          const targetBlocked = segmentBlockedByPillar(startX, startY, target.x, target.y, pillars, 2);
          const hitEnemy = dist <= maxRay && bearing <= 11 && !targetBlocked.blocked;
          const endX = hitEnemy ? target.x : los.hitX;
          const endY = hitEnemy ? target.y : los.hitY;

          spawn3DBeam(toWorldX(startX), toWorldZ(startY), toWorldX(endX), toWorldZ(endY), 0xe879f9, 0.11, 0.28);
          spawn3DSparks(toWorldX(startX), 0.4, toWorldZ(startY), 0xe879f9, 10);
          shakeIntensity = Math.max(shakeIntensity, 0.2);

          if (hitEnemy) {
            const dmg = applyWeaponDamage(
              wSpec.baseDamage,
              target,
              actor,
              isPlayer,
              wSpec.armorPiercePct ?? 0.65,
              wSpec.shieldBreakMult ?? 1.5
            );
            target.vx += Math.cos(rad) * 260 * wSpec.knockbackMult;
            target.vy += Math.sin(rad) * 260 * wSpec.knockbackMult;
            target.knockbackLockSec = Math.max(target.knockbackLockSec, 0.18);
            soundEngine.playCollision();
            spawn3DSparks(toWorldX(target.x), 0.42, toWorldZ(target.y), 0xe879f9, 18);
            spawn3DPopup(toWorldX(target.x), toWorldZ(target.y), `RAIL PIERCE -${Math.round(dmg)}`, '#E879F9');
          } else if (los.blocked) {
            spawn3DSparks(toWorldX(los.hitX), 0.42, toWorldZ(los.hitY), 0xe879f9, 10);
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
            const bolt = new THREE.Mesh(
              isMissile ? new THREE.ConeGeometry(0.14, 0.52, 8) : new THREE.BoxGeometry(0.14, 0.14, 0.65),
              new THREE.MeshBasicMaterial({ color: colorHex })
            );
            if (isMissile) {
              bolt.rotation.x = -Math.PI / 2;
              bolt.rotation.z = -bRad + Math.PI / 2;
            } else {
              bolt.rotation.y = arenaAngleToThreeY(shot.aDeg);
            }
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
              life: isMissile ? 1.55 : 1.05,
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
          const bearing = Math.abs(relBearing(actor.x, actor.y, actor.angle, target.x, target.y));
          const los = segmentBlockedByPillar(startX, startY, target.x, target.y, pillars, 2);
          const hitArc = dist <= wSpec.rangePx && bearing <= 64 && !los.blocked;
          const endX = hitArc ? target.x : actor.x + Math.cos(rad) * wSpec.rangePx;
          const endY = hitArc ? target.y : actor.y + Math.sin(rad) * wSpec.rangePx;
          spawn3DBeam(toWorldX(startX), toWorldZ(startY), toWorldX(endX), toWorldZ(endY), 0x22d3ee, 0.12, 0.26);
          spawn3DSparks(toWorldX(actor.x + Math.cos(rad) * 34), 0.38, toWorldZ(actor.y + Math.sin(rad) * 34), 0x22d3ee, 16);
          if (hitArc) {
            const dmg = applyWeaponDamage(wSpec.baseDamage, target, actor, isPlayer, 0.25, wSpec.shieldBreakMult ?? 1.25);
            target.empSlowSec = Math.max(target.empSlowSec, 1.5);
            target.energy = Math.max(0, target.energy - 14);
            target.vx *= 0.35;
            target.vy *= 0.35;
            spawn3DSparks(toWorldX(target.x), 0.42, toWorldZ(target.y), 0x22d3ee, 14);
            spawn3DPopup(toWorldX(target.x), toWorldZ(target.y), `ARC EMP -${Math.round(dmg)}`, '#22D3EE');
          }
          return true;
        }

        if (wSpec.type === 'seismic_hammer') {
          soundEngine.playCollision();
          shakeIntensity = 0.35;
          spawn3DShockwave(toWorldX(actor.x + Math.cos(rad) * 30), toWorldZ(actor.y + Math.sin(rad) * 30), 0xf59e0b, 7.6);
          spawn3DSparks(toWorldX(actor.x + Math.cos(rad) * 34), 0.32, toWorldZ(actor.y + Math.sin(rad) * 34), 0xf59e0b, 18);
          const dx = target.x - actor.x;
          const dy = target.y - actor.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= wSpec.rangePx) {
            const frontBonus = Math.abs(relBearing(actor.x, actor.y, actor.angle, target.x, target.y)) <= 55 ? 1.18 : 1;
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
            spawn3DPopup(toWorldX(target.x), toWorldZ(target.y), `SMASH -${Math.round(dmg)}`, '#F59E0B');
          }
          return true;
        }

        if (wSpec.type === 'flame_sweep') {
          soundEngine.playFlame();
          spawn3DFlameCone(actor.x, actor.y, actor.angle);
          spawn3DSparks(toWorldX(actor.x + Math.cos(rad) * 32), 0.35, toWorldZ(actor.y + Math.sin(rad) * 32), 0xf97316, 16);
          const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
          const bearing = Math.abs(relBearing(actor.x, actor.y, actor.angle, target.x, target.y));
          const los = segmentBlockedByPillar(actor.x, actor.y, target.x, target.y, pillars, 2);
          if (dist <= wSpec.rangePx && bearing <= 55 && !los.blocked) {
            const dmg = applyWeaponDamage(wSpec.baseDamage, target, actor, isPlayer, 0.2, 0.9);
            target.burnSec = 3.5;
            target.energy = Math.max(0, target.energy - 8);
            spawn3DPopup(toWorldX(target.x), toWorldZ(target.y), `BURN -${Math.round(dmg)}`, '#F97316');
          }
          return true;
        }

        // Kinetic Melee: Piston Ram (closing velocity bonus + knockback) & Kinetic Spinner (nose lunge + shred)
        const lungeSpd = wSpec.type === 'piston_ram' ? 420 : 335;
        actor.vx = Math.cos(rad) * lungeSpd;
        actor.vy = Math.sin(rad) * lungeSpd;
        actor.knockbackLockSec = 0.16;
        soundEngine.playDash();
        spawn3DShockwave(toWorldX(actor.x + Math.cos(rad) * 28), toWorldZ(actor.y + Math.sin(rad) * 28), wSpec.type === 'piston_ram' ? 0x94a3b8 : 0xfbbf24, 4.0);
        spawn3DSparks(toWorldX(actor.x + Math.cos(rad) * 32), 0.35, toWorldZ(actor.y + Math.sin(rad) * 32), 0xfbbf24, 10);

        const dx = target.x - actor.x;
        const dy = target.y - actor.y;
        const dist = Math.hypot(dx, dy);
        const bearing = Math.abs(relBearing(actor.x, actor.y, actor.angle, target.x, target.y));
        if (dist <= wSpec.rangePx && bearing <= 72) {
          const nx = dx / Math.max(1, dist);
          const ny = dy / Math.max(1, dist);
          const closingSpeed = Math.max(0, (actor.vx - target.vx) * nx + (actor.vy - target.vy) * ny);
          const ramBonus = wSpec.type === 'piston_ram' ? closingSpeed * 0.032 : 0;
          const dmg = applyWeaponDamage(wSpec.baseDamage + actor.weightStat * 0.2 + ramBonus, target, actor, isPlayer, wSpec.armorPiercePct ?? 0, 1);

          const massScale = Math.max(0.6, Math.min(1.5, actor.weightStat / Math.max(14, target.weightStat)));
          target.vx = nx * 350 * wSpec.knockbackMult * massScale;
          target.vy = ny * 350 * wSpec.knockbackMult * massScale;
          target.knockbackLockSec = wSpec.type === 'piston_ram' ? 0.32 : 0.24;
          target.angularVel += bearing * 4.5;
          shakeIntensity = 0.26;
          soundEngine.playCollision();
          spawn3DSparks(toWorldX(target.x), 0.4, toWorldZ(target.y), 0xfbbf24, 16);
          spawn3DPopup(toWorldX(target.x), toWorldZ(target.y), `${wSpec.label.toUpperCase()} -${Math.round(dmg)}`, '#FBBF24');
        }
        return true;
      };

      const tryStrike = (actor: SimBot, target: SimBot, isPlayer: boolean) =>
        executeWeaponAttack(actor, target, actor.weapon, isPlayer, false);

      const trySecondaryStrike = (actor: SimBot, target: SimBot, isPlayer: boolean) =>
        actor.secondaryWeapon ? executeWeaponAttack(actor, target, actor.secondaryWeapon, isPlayer, true) : false;

      const tryAbility = (actor: SimBot, target: SimBot, isPlayer: boolean) => {
        if (actor.abilityCooldownSec > 0 || actor.energy < actor.ability.energyCost) return false;
        actor.energy = Math.max(0, actor.energy - actor.ability.energyCost);
        actor.abilityCooldownSec = actor.ability.cooldownSec;
        actor.abilityActiveSec = actor.ability.durationSec;
        if (isPlayer) telemetry.abilitiesUsed += 1;

        if (actor.ability.type === 'overdrive_dash') {
          soundEngine.playDash();
          const rad = (actor.angle * Math.PI) / 180;
          actor.vx = Math.cos(rad) * 460;
          actor.vy = Math.sin(rad) * 460;
          actor.knockbackLockSec = 0.22;
          spawn3DSparks(toWorldX(actor.x), 0.3, toWorldZ(actor.y), 0x38bdf8, 12);
          spawn3DPopup(toWorldX(actor.x), toWorldZ(actor.y), 'DASH!', '#38BDF8');
        } else if (actor.ability.type === 'emp_pulse') {
          soundEngine.playEmp();
          spawn3DShockwave(toWorldX(actor.x), toWorldZ(actor.y), 0xc084fc, 8.5);
          if (Math.hypot(target.x - actor.x, target.y - actor.y) <= 180) {
            target.empSlowSec = actor.ability.durationSec;
            target.energy = Math.max(0, target.energy - 18);
            spawn3DPopup(toWorldX(target.x), toWorldZ(target.y), 'EMP HIT!', '#C084FC');
          }
          spawn3DPopup(toWorldX(actor.x), toWorldZ(actor.y), 'EMP PULSE', '#C084FC');
        } else {
          actor.parryWindowSec = 0.28;
          soundEngine.playBrace();
          spawn3DPopup(toWorldX(actor.x), toWorldZ(actor.y), 'PARRY / BRACE!', '#FBBF24');
        }
        logMsg(`${actor.name} activated ${actor.ability.label}!`);
        return true;
      };

      // Keyboard & 3D Floor Raycast Controls
      const pressedKeys = new Set<string>();
      const raycaster = new THREE.Raycaster();
      const pointerNDC = new THREE.Vector2();
      const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3);
      const hitPoint = new THREE.Vector3();

      const updateAimFromPointer = (clientX: number, clientY: number): number | null => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNDC, camera);
        if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
          reticle.position.set(hitPoint.x, 0.04, hitPoint.z);
          const targetAx = toArenaX(hitPoint.x);
          const targetAy = toArenaY(hitPoint.z);
          const myX = isMultiplayer
            ? mpRoomRef.current?.players.find((pl) => pl.userId === myUserId)?.x ?? p1.x
            : p1.x;
          const myY = isMultiplayer
            ? mpRoomRef.current?.players.find((pl) => pl.userId === myUserId)?.y ?? p1.y
            : p1.y;
          return (Math.atan2(targetAy - myY, targetAx - myX) * 180) / Math.PI;
        }
        return null;
      };

      const onPointerMove = (e: PointerEvent) => {
        if (controlModeRef.current === 'manual' || isMultiplayer) {
          reticle.visible = true;
          updateAimFromPointer(e.clientX, e.clientY);
        } else {
          reticle.visible = false;
        }
      };

      const onPointerDown = (e: PointerEvent) => {
        const aimAngle = updateAimFromPointer(e.clientX, e.clientY);
        if (isMultiplayer) {
          if (e.button === 2) callbacksRef.current.onMpAimAbility?.();
          else if (aimAngle !== null) callbacksRef.current.onMpAimAttack?.(aimAngle);
          return;
        }
        if (!running || finished || concluding || controlModeRef.current !== 'manual') return;
        if (e.button === 2) {
          tryAbility(p1, p2, true);
        } else if (e.button === 1) {
          if (aimAngle !== null) p1.angle = aimAngle;
          trySecondaryStrike(p1, p2, true);
        } else {
          if (aimAngle !== null) p1.angle = aimAngle;
          tryStrike(p1, p2, true);
        }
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
            if (e.code === 'Space') tryAbility(p1, p2, true);
            if (e.code === 'KeyF' || e.code === 'KeyJ' || e.code === 'KeyK') tryStrike(p1, p2, true);
            if (e.code === 'KeyG') trySecondaryStrike(p1, p2, true);
          }
        }
      };
      const onKeyUp = (e: KeyboardEvent) => pressedKeys.delete(e.code);

      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('contextmenu', onContextMenu);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);

      // Expose imperative methods
      actionsRef.current = {
        startBattle: () => {
          if (finished || concluding) resetLocalBattle();
          running = true;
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
        pushMpEvent: (ev) => {
          const wx = toWorldX(ev.x);
          const wz = toWorldZ(ev.y);
          if (ev.type === 'collision') {
            soundEngine.playCollision();
            spawn3DSparks(wx, 0.35, wz, 0xfbbf24, 14);
            shakeIntensity = 0.22;
            if (ev.label) spawn3DPopup(wx, wz, ev.label, '#FBBF24');
          } else if (ev.type === 'laser') {
            soundEngine.playLaser();
          } else if (ev.type === 'flame') {
            soundEngine.playFlame();
            spawn3DSparks(wx, 0.35, wz, 0xf97316, 14);
          } else if (ev.type === 'flipper') {
            soundEngine.playFlipper();
            spawn3DPopup(wx, wz, ev.label || 'FLIPPER!', '#FBBF24');
          } else if (ev.type === 'ability') {
            if (ev.abilityType === 'overdrive_dash') soundEngine.playDash();
            else if (ev.abilityType === 'emp_pulse') {
              soundEngine.playEmp();
              spawn3DShockwave(wx, wz, 0xc084fc, 8.0);
            } else soundEngine.playBrace();
            spawn3DPopup(wx, wz, ev.label || 'ABILITY', '#38BDF8');
          } else if (ev.type === 'capture' || ev.type === 'drop') {
            soundEngine.playCapture();
            spawn3DPopup(wx, wz, ev.label || 'FLAG', '#A3E635');
          }
        },
      };

      // Multiplayer Dynamic Rigs Cache
      const mpRigs = new Map<string, { rig: Combat3DRig; x: number; y: number; angle: number; hp: number }>();
      const mpProjMeshes: THREE.Mesh[] = [];

      if (!isMultiplayer) {
        resetLocalBattle();
      }

      const resizeObserver = new ResizeObserver(() => {
        if (!container) return;
        const w = container.clientWidth || 900;
        const h = container.clientHeight || 520;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        composer.setSize(w, h);
        bloomPass.resolution.set(w, h);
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
        },
        dt: number
      ) => {
        rig.wheelMeshes.forEach((wm) => {
          wm.rotation.x -= bot.throttle * dt * 10;
        });
        rig.coolingFans.forEach((fan) => {
          fan.rotation.y += dt * (bot.boosting || bot.overcharge ? 26 : 12);
        });
        // Hit-flash emissive + progressive hull charring below 45% HP
        if (bot.hitFlashSec && bot.hitFlashSec > 0) {
          rig.hullMat.emissive.setHex(0xffffff);
          rig.hullMat.emissiveIntensity = 0.72;
        } else {
          rig.hullMat.emissive.setHex(0x000000);
          rig.hullMat.emissiveIntensity = 0;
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

        // Dynamic chassis pitch & roll suspension feel + directional hit tilt
        const targetPitch = -bot.throttle * 0.065 + (bot.hitTiltX ?? 0);
        const targetRoll = -bot.turn * 0.08 + (bot.hitTiltZ ?? 0);
        rig.bodyTilt.rotation.x = THREE.MathUtils.lerp(rig.bodyTilt.rotation.x, targetPitch, 10 * dt);
        rig.bodyTilt.rotation.z = THREE.MathUtils.lerp(rig.bodyTilt.rotation.z, targetRoll, 10 * dt);

        // Thrusters
        const fScale = bot.boosting ? 1.85 : Math.abs(bot.throttle) > 0.1 ? 0.95 : 0.25;
        rig.thrusterFlames.forEach((fl) => {
          fl.scale.set(fScale * 0.55, fScale + Math.random() * 0.25, fScale * 0.55);
          const m = fl.material as THREE.MeshBasicMaterial;
          m.color.setHex(bot.boosting ? 0xf97316 : 0x38bdf8);
        });

        // Kinetic Brace 3D Shield
        const sMat = rig.shieldBubble.material as THREE.MeshBasicMaterial;
        if (bot.abilityActive && bot.abilityType === 'kinetic_brace') {
          sMat.opacity = 0.42 + Math.sin(performance.now() * 0.012) * 0.12;
          rig.shieldBubble.rotation.y += dt * 2.2;
        } else {
          sMat.opacity = 0;
        }

        const aMat = rig.auraRing.material as THREE.MeshBasicMaterial;
        if (bot.empSlowed) {
          aMat.color.setHex(0xc084fc);
          aMat.opacity = 0.75;
        } else if (bot.brownout) {
          aMat.color.setHex(0xf59e0b);
          aMat.opacity = 0.65;
        } else if (bot.abilityActive) {
          aMat.color.setHex(0x38bdf8);
          aMat.opacity = 0.85;
        } else {
          aMat.opacity = 0;
        }
      };

      const clock = new THREE.Clock();
      let animId = 0;
      let ambientSparkTimer = 0;
      const camTarget = new THREE.Vector3();
      const desiredCamPos = new THREE.Vector3();

      const animate = () => {
        animId = requestAnimationFrame(animate);
        const dt = Math.min(0.05, clock.getDelta());

        // Hide overhead ceiling slab only in top-down aerial cam
        ceilingGroup.visible = cameraModeRef.current !== 'top';

        // Reactive stadium lighting pulse on combat hits & explosions
        if (hitFlashBoost > 0.005) {
          hitFlashBoost = Math.max(0, hitFlashBoost - dt * 2.8);
        }
        bloomPass.strength = 0.34 + hitFlashBoost * 0.24;
        for (const rs of rigSpotlights) {
          rs.spot.intensity = rs.baseIntensity + hitFlashBoost * 24;
        }

        // Spin 3D Killsaws + subtle corner hazard beacon pulse + crowd camera flashes
        const beaconPulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(performance.now() * 0.005));
        for (const bc of beaconMeshes) {
          (bc.material as THREE.MeshBasicMaterial).opacity = beaconPulse;
        }
        for (const cf of crowdFlashes) {
          cf.timer -= dt;
          const m = cf.mesh.material as THREE.MeshBasicMaterial;
          if (cf.timer <= 0) {
            m.opacity = 0.95;
            cf.timer = 1.8 + Math.random() * 4.5;
          } else if (m.opacity > 0) {
            m.opacity = Math.max(0, m.opacity - dt * 3.8);
          }
        }
        if (sawBlades.length > 0) {
          ambientSparkTimer += dt;
          if (ambientSparkTimer >= 0.45) {
            ambientSparkTimer = 0;
            const sw = sawBlades[Math.floor(Math.random() * sawBlades.length)];
            spawn3DSparks(toWorldX(sw.x), 0.14, toWorldZ(sw.y), 0xfbbf24, 2);
          }
        }
        for (const sw of sawBlades) {
          sw.mesh.rotation.y += dt * 9.5;
        }
        if (flagMesh && mode === 'capture_flag') {
          flagMesh.rotation.y += dt * 2.5;
        }
        if (crateGroup.visible) {
          crateGroup.rotation.y += dt * 2.0;
        }

        // Step VFX pools
        for (let i = debrisChunks.length - 1; i >= 0; i--) {
          const dc = debrisChunks[i];
          dc.life -= dt;
          dc.vy -= 18 * dt;
          dc.mesh.position.x += dc.vx * dt;
          dc.mesh.position.y += dc.vy * dt;
          dc.mesh.position.z += dc.vz * dt;
          dc.mesh.rotation.x += dc.rx * dt;
          dc.mesh.rotation.y += dc.ry * dt;
          dc.mesh.rotation.z += dc.rz * dt;
          if (dc.mesh.position.y < 0.08) {
            dc.mesh.position.y = 0.08;
            dc.vy = Math.abs(dc.vy) * 0.42;
            dc.vx *= 0.72;
            dc.vz *= 0.72;
            dc.rx *= 0.65;
            dc.ry *= 0.65;
            dc.rz *= 0.65;
          }
          if (dc.life <= 0) {
            scene.remove(dc.mesh);
            debrisChunks.splice(i, 1);
          }
        }
        for (let i = floorDecals.length - 1; i >= 0; i--) {
          const fd = floorDecals[i];
          fd.life -= dt;
          (fd.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (fd.life / fd.maxLife) * 0.55);
          if (fd.life <= 0) {
            scene.remove(fd.mesh);
            (fd.mesh.material as THREE.Material).dispose();
            floorDecals.splice(i, 1);
          }
        }
        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          sp.life -= dt;
          sp.vy -= sp.gravity * dt;
          sp.mesh.position.x += sp.vx * dt;
          sp.mesh.position.y += sp.vy * dt;
          sp.mesh.position.z += sp.vz * dt;
          if (sp.mesh.position.y < 0.05 && sp.gravity > 0) {
            sp.mesh.position.y = 0.05;
            sp.vy = Math.abs(sp.vy) * 0.45;
          }
          if (sp.life <= 0) {
            scene.remove(sp.mesh);
            sparks.splice(i, 1);
          }
        }
        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.life -= dt;
          const p = 1 - sw.life / sw.maxLife;
          sw.mesh.scale.setScalar(1 + p * sw.grow);
          (sw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - p));
          if (sw.life <= 0) {
            scene.remove(sw.mesh);
            (sw.mesh.material as THREE.Material).dispose();
            shockwaves.splice(i, 1);
          }
        }
        for (let i = weaponBeams.length - 1; i >= 0; i--) {
          const wb = weaponBeams[i];
          wb.life -= dt;
          const alpha = Math.max(0, wb.life / wb.maxLife);
          (wb.mesh.material as THREE.MeshBasicMaterial).opacity = alpha;
          if (wb.life <= 0) {
            scene.remove(wb.mesh);
            (wb.mesh.material as THREE.Material).dispose();
            weaponBeams.splice(i, 1);
          }
        }
        for (let i = sprites.length - 1; i >= 0; i--) {
          const st = sprites[i];
          st.life -= dt;
          st.sp.position.y += dt * 1.1;
          (st.sp.material as THREE.SpriteMaterial).opacity = Math.max(0, st.life / 0.75);
          if (st.life <= 0) {
            scene.remove(st.sp);
            const mat = st.sp.material as THREE.SpriteMaterial;
            mat.map?.dispose();
            disposeObject(st.sp);
            sprites.splice(i, 1);
          }
        }

        // MULTIPLAYER 3D SYNC MODE
        if (isMultiplayer) {
          const mp = mpRoomRef.current;
          if (mp) {
            if (mode === 'sumo' && mp.sumoRadius && sumoDisc && sumoRingMesh) {
              const s = mp.sumoRadius / 215;
              sumoDisc.scale.set(s, 1, s);
              sumoRingMesh.scale.set(s, s, 1);
            }
            if (mode === 'capture_flag' && mp.flagPos && flagMesh) {
              flagMesh.position.set(toWorldX(mp.flagPos.x), 0.65, toWorldZ(mp.flagPos.y));
            }
            if (mp.repairCrate) {
              crateGroup.visible = true;
              crateGroup.position.set(toWorldX(mp.repairCrate.x), 0.45, toWorldZ(mp.repairCrate.y));
            } else {
              crateGroup.visible = false;
            }
            if (suddenDeathWall) {
              (suddenDeathWall.material as THREE.MeshBasicMaterial).opacity = mp.suddenDeath ? 0.5 : 0;
            }

            const mpProj = mp.projectiles || [];
            while (mpProjMeshes.length < mpProj.length) {
              const b = new THREE.Mesh(
                new THREE.BoxGeometry(0.14, 0.12, 0.55),
                new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
              );
              scene.add(b);
              mpProjMeshes.push(b);
            }
            mpProjMeshes.forEach((m, idx) => {
              if (idx < mpProj.length) {
                m.visible = true;
                m.position.set(toWorldX(mpProj[idx].x), 0.36, toWorldZ(mpProj[idx].y));
                m.rotation.y = arenaAngleToThreeY(mpProj[idx].angle);
              } else {
                m.visible = false;
              }
            });

            mp.players.forEach((pl, idx) => {
              let entry = mpRigs.get(pl.userId);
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
                entry = { rig, x: pl.x, y: pl.y, angle: pl.angle, hp: pl.hp };
                mpRigs.set(pl.userId, entry);
              }
              entry.x = THREE.MathUtils.lerp(entry.x, pl.x, Math.min(1, dt * 16));
              entry.y = THREE.MathUtils.lerp(entry.y, pl.y, Math.min(1, dt * 16));
              entry.angle = lerpAngleDeg(entry.angle, pl.angle, Math.min(1, dt * 16));
              entry.rig.root.position.set(toWorldX(entry.x), 0, toWorldZ(entry.y));
              entry.rig.root.rotation.y = arenaAngleToThreeY(entry.angle);

              if (pl.hp <= 0 && entry.rig.root.visible) {
                spawn3DExplosion(toWorldX(pl.x), toWorldZ(pl.y));
                entry.rig.root.visible = false;
              } else if (pl.hp > 0 && !entry.rig.root.visible) {
                entry.rig.root.visible = true;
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

            const focusPl = mp.players.find((pl) => pl.userId === myUserId) || mp.players[0];
            if (focusPl && cameraModeRef.current === 'chase') {
              const rad = (focusPl.angle * Math.PI) / 180;
              desiredCamPos.set(
                toWorldX(focusPl.x) - Math.cos(rad) * 4.8,
                3.4,
                toWorldZ(focusPl.y) - Math.sin(rad) * 4.8
              );
              camTarget.set(toWorldX(focusPl.x) + Math.cos(rad) * 2.4, 0.3, toWorldZ(focusPl.y) + Math.sin(rad) * 2.4);
            } else if (cameraModeRef.current === 'top') {
              desiredCamPos.set(0, 17.5, 0.2);
              camTarget.set(0, 0, 0);
            } else {
              desiredCamPos.set(0, 8.8, 10.6);
              camTarget.set(0, 0.25, 0);
            }
          }
        } else if (concluding && koSlowMoTimer > 0) {
          // Dramatic Slow-Motion KO Finisher before displaying results modal
          koSlowMoTimer = Math.max(0, koSlowMoTimer - dt);
          const slowDt = dt * 0.22;
          [p1, p2].forEach((b) => {
            if (!b.rig.root.visible) return;
            b.x = Math.max(26, Math.min(874, b.x + b.vx * slowDt));
            b.y = Math.max(26, Math.min(494, b.y + b.vy * slowDt));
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
          if (hitStopSec > 0) {
            hitStopSec = Math.max(0, hitStopSec - dt);
          } else {
          // LOCAL AI SIMULATION TICK
          elapsedSec += dt;
          if (collisionCooldown > 0) collisionCooldown -= dt;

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
            if (bot.knockbackLockSec > 0) bot.knockbackLockSec = Math.max(0, bot.knockbackLockSec - dt);
            if (bot.parryWindowSec > 0) bot.parryWindowSec = Math.max(0, bot.parryWindowSec - dt);
            if (bot.overchargeSec > 0) bot.overchargeSec = Math.max(0, bot.overchargeSec - dt);
            if (bot.hitFlashSec > 0) bot.hitFlashSec = Math.max(0, bot.hitFlashSec - dt);
            bot.hitTiltX *= Math.exp(-14 * dt);
            bot.hitTiltZ *= Math.exp(-14 * dt);
            if (bot.burnSec > 0) {
              bot.burnSec = Math.max(0, bot.burnSec - dt);
              const burnDmg = 3.2 * dt;
              bot.hp = Math.max(0, bot.hp - burnDmg);
              if (i === 1) telemetry.damageDealt += burnDmg * 0.5;
            }
          }

          const distToEnemy = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          const p1EnemyAngle = relBearing(p1.x, p1.y, p1.angle, p2.x, p2.y);
          const p2EnemyAngle = relBearing(p2.x, p2.y, p2.angle, p1.x, p1.y);

          // Player Input
          let p1Throttle = 0;
          let p1Strafe = 0;
          let p1Turn = 0;
          let p1Cap = 100;
          p1.boosting = false;

          if (controlModeRef.current === 'manual') {
            if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) p1Throttle = 1;
            else if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) p1Throttle = -0.75;
            if (pressedKeys.has('KeyQ')) p1Strafe = -0.75;
            else if (pressedKeys.has('KeyE')) p1Strafe = 0.75;
            if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) p1Turn = -1;
            else if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) p1Turn = 1;

            const boost = pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight');
            p1.angle += p1Turn * (boost || p1.overchargeSec > 0 ? 240 : 200) * dt;
            if (
              (p1.overchargeSec > 0 || (boost && !p1.brownout && p1.energy > 4)) &&
              (Math.abs(p1Throttle) > 0 || Math.abs(p1Strafe) > 0)
            ) {
              p1.boosting = true;
              if (p1.overchargeSec <= 0) p1.energy = Math.max(0, p1.energy - 8 * dt);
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
              arenaCenterDistPx: Math.hypot(p1.x - 450, p1.y - 260),
              abilityReady: p1.abilityCooldownSec <= 0 && p1.energy >= p1.ability.energyCost,
            });
            p1Throttle = out.throttle;
            p1Strafe = out.strafe || 0;
            p1Cap = out.speedCapPct;
            if (out.turnDeltaDeg !== 0) p1.angle += out.turnDeltaDeg;
            if (out.activateAbility) tryAbility(p1, p2, true);
            if (out.performStrike) tryStrike(p1, p2, true);
            if (autoAimRef.current && out.turnDeltaDeg === 0) {
              const targetDeg = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
              const diff = relBearing(p1.x, p1.y, p1.angle, p2.x, p2.y);
              p1.angle += Math.sign(diff) * Math.min(Math.abs(diff), 95 * dt);
              void targetDeg;
            }
          }

          // Opponent AI (Tactical weapon-aware state machine when no custom program is loaded)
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
              arenaCenterDistPx: Math.hypot(p2.x - 450, p2.y - 260),
              abilityReady: p2.abilityCooldownSec <= 0 && p2.energy >= p2.ability.energyCost,
            });
            p2Throttle = out2.throttle;
            p2Strafe = out2.strafe || 0;
            p2Cap = out2.speedCapPct;
            if (out2.turnDeltaDeg !== 0) p2.angle += out2.turnDeltaDeg;
            if (out2.activateAbility) tryAbility(p2, p1, false);
            if (out2.performStrike) tryStrike(p2, p1, false);
            if (out2.turnDeltaDeg === 0) {
              const diff = relBearing(p2.x, p2.y, p2.angle, p1.x, p1.y);
              p2.angle += Math.sign(diff) * Math.min(Math.abs(diff), 110 * dt);
            }
          } else {
            aiStrafeTimer -= dt;
            if (aiStrafeTimer <= 0) {
              aiStrafeTimer = 1.35 + Math.random() * 1.1;
              aiStrafeDir *= -1;
            }

            // Pick active preferred weapon based on cooldown & range
            const activeW =
              p2.secondaryWeapon && p2.strikeCooldownSec > 0.2 && p2.secondaryStrikeCooldownSec <= 0
                ? p2.secondaryWeapon
                : p2.weapon;
            const optMin = activeW.optimalRangeMinPx ?? 38;
            const optMax = activeW.optimalRangeMaxPx ?? Math.max(70, activeW.rangePx * 0.85);
            const isRangedW =
              activeW.type === 'railgun_slug' || activeW.type === 'plasma_laser' || activeW.type === 'missile_salvo';

            // Velocity-lead aim point for ballistic/projectile weapons
            const projSpd =
              activeW.type === 'plasma_laser' ? 620 : activeW.type === 'missile_salvo' ? 440 : activeW.type === 'railgun_slug' ? 980 : 0;
            const leadT = projSpd > 0 ? Math.min(0.42, distToEnemy / projSpd) : 0;
            const aimX = p1.x + p1.vx * leadT;
            const aimY = p1.y + p1.vy * leadT;

            // Navigation goal (modes, repair crate, or tactical range/flank)
            let navX = p1.x;
            let navY = p1.y;
            let forceFullThrottle = false;
            const enemyLineBlocked = segmentBlockedByPillar(p2.x, p2.y, p1.x, p1.y, pillars, 6).blocked;

            if (mode === 'sumo' && Math.hypot(p2.x - 450, p2.y - 260) > currentSumoRadius - 48) {
              navX = 450;
              navY = 260;
              forceFullThrottle = true;
            } else if (
              repairCratePos &&
              (p2.hp < 68 || p2.energy < 35) &&
              Math.hypot(p2.x - repairCratePos.x, p2.y - repairCratePos.y) < distToEnemy + 45
            ) {
              navX = repairCratePos.x;
              navY = repairCratePos.y;
              forceFullThrottle = true;
            } else if (mode === 'capture_flag') {
              navX = p2.hasFlag ? 820 : flagPos.x;
              navY = p2.hasFlag ? 260 : flagPos.y;
              forceFullThrottle = p2.hasFlag;
            } else if (mode === 'king_of_arena' && Math.hypot(p2.x - 450, p2.y - 260) > 85) {
              navX = 450 + Math.cos(elapsedSec * 1.1) * 42;
              navY = 260 + Math.sin(elapsedSec * 1.1) * 42;
            } else if (isRangedW) {
              // Standoff & LoS positioning
              if (enemyLineBlocked) {
                const sideAng = Math.atan2(p1.y - p2.y, p1.x - p2.x) + aiStrafeDir * 0.95;
                navX = p2.x + Math.cos(sideAng) * 140;
                navY = p2.y + Math.sin(sideAng) * 140;
                p2Strafe = aiStrafeDir * 0.85;
              } else if (distToEnemy < optMin - 18) {
                const awayAng = Math.atan2(p2.y - p1.y, p2.x - p1.x);
                navX = p1.x;
                navY = p1.y;
                p2Throttle = -0.65;
                p2Strafe = aiStrafeDir * 0.7;
                void awayAng;
              } else if (distToEnemy <= optMax) {
                p2Throttle = 0.25;
                p2Strafe = aiStrafeDir * 0.82;
              } else {
                p2Throttle = 0.95;
                p2Strafe = aiStrafeDir * 0.35;
              }
            } else if (activeW.type === 'flame_sweep' || activeW.type === 'arc_emitter') {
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
              // Melee aggressor: rush & circle-flank if blocked or spinning
              p2Throttle = 1.0;
              p2Strafe = distToEnemy < 110 ? aiStrafeDir * 0.45 : 0;
            }

            if (forceFullThrottle) {
              p2Throttle = 1.0;
            }

            // Avoid pillars & arena walls via smooth repulsive steering
            let steerX = navX - p2.x;
            let steerY = navY - p2.y;
            const goalDist = Math.hypot(steerX, steerY) || 1;
            steerX /= goalDist;
            steerY /= goalDist;

            for (const pil of pillars) {
              const pdx = p2.x - pil.x;
              const pdy = p2.y - pil.y;
              const pdist = Math.hypot(pdx, pdy);
              const avoidR = pil.r + 58;
              if (pdist < avoidR && pdist > 0.1) {
                const w = (avoidR - pdist) / avoidR;
                steerX += (pdx / pdist) * w * 2.1;
                steerY += (pdy / pdist) * w * 2.1;
              }
            }
            if (p2.x < 68) steerX += (68 - p2.x) / 42;
            if (p2.x > 832) steerX -= (p2.x - 832) / 42;
            if (p2.y < 68) steerY += (68 - p2.y) / 42;
            if (p2.y > 452) steerY -= (p2.y - 452) / 42;

            // Aim nose at enemy while navigating with throttle/strafe (ranged bots strafe-aim, melee bots steer toward nav goal)
            const faceTargetX = isRangedW || distToEnemy < optMax + 35 ? aimX : p2.x + steerX * 100;
            const faceTargetY = isRangedW || distToEnemy < optMax + 35 ? aimY : p2.y + steerY * 100;
            const turnDiff = relBearing(p2.x, p2.y, p2.angle, faceTargetX, faceTargetY);
            const turnRate = 175 + Math.min(45, p2.stabilityStat * 0.4);
            p2.angle += Math.sign(turnDiff) * Math.min(Math.abs(turnDiff), turnRate * dt);

            // Smart Ability Usage
            if (p2.abilityCooldownSec <= 0 && p2.energy >= p2.ability.energyCost) {
              if (p2.ability.type === 'kinetic_brace' && distToEnemy < 130 && (p1.strikeCooldownSec <= 0.15 || distToEnemy < 70)) {
                tryAbility(p2, p1, false);
              } else if (p2.ability.type === 'emp_pulse' && distToEnemy <= 165) {
                tryAbility(p2, p1, false);
              } else if (p2.ability.type === 'overdrive_dash' && distToEnemy > 130 && distToEnemy < 310 && Math.abs(p2EnemyAngle) < 25) {
                tryAbility(p2, p1, false);
              }
            }

            // Weapon Attack Triggers (Primary + Secondary)
            const fireEnemyLoSBlocked = segmentBlockedByPillar(p2.x, p2.y, p1.x, p1.y, pillars, 2).blocked;
            const aimErrDeg = Math.abs(relBearing(p2.x, p2.y, p2.angle, aimX, aimY));
            const maxPrimaryCone =
              p2.weapon.type === 'railgun_slug'
                ? 10
                : p2.weapon.type === 'plasma_laser' || p2.weapon.type === 'missile_salvo'
                ? 16
                : p2.weapon.type === 'seismic_hammer'
                ? 180
                : 46;
            const primaryNeedsLoS =
              p2.weapon.type === 'railgun_slug' ||
              p2.weapon.type === 'plasma_laser' ||
              p2.weapon.type === 'arc_emitter' ||
              p2.weapon.type === 'flame_sweep';
            if (
              p2.strikeCooldownSec <= 0 &&
              distToEnemy <= p2.weapon.rangePx &&
              aimErrDeg <= maxPrimaryCone &&
              (!primaryNeedsLoS || !fireEnemyLoSBlocked)
            ) {
              tryStrike(p2, p1, false);
            }

            if (p2.secondaryWeapon && p2.secondaryStrikeCooldownSec <= 0) {
              const secW = p2.secondaryWeapon;
              const secCone = secW.type === 'seismic_hammer' ? 180 : secW.type === 'railgun_slug' ? 11 : 38;
              const secNeedsLoS = secW.type !== 'missile_salvo' && secW.type !== 'seismic_hammer';
              if (distToEnemy <= secW.rangePx && aimErrDeg <= secCone && (!secNeedsLoS || !fireEnemyLoSBlocked)) {
                trySecondaryStrike(p2, p1, false);
              }
            }
          }

          // Advance Rigid-Body Motion, Lateral Traction, Wall Bounce & Pillar Reflection
          [
            { b: p1, thr: p1Throttle, str: p1Strafe, turn: p1Turn, cap: p1Cap, isP1: true },
            { b: p2, thr: p2Throttle, str: p2Strafe, turn: 0, cap: p2Cap, isP1: false },
          ].forEach(({ b, thr, str, turn, cap, isP1 }) => {
            b.lastThrottle = thr;
            b.lastTurn = turn;
            if (b.energy <= 0.5) b.brownout = true;
            else if (b.energy > 18) b.brownout = false;

            const drainScale = 160 / Math.max(100, b.maxEnergy);
            if (Math.abs(thr) > 0.05 || Math.abs(str) > 0.05) {
              b.energy = Math.max(0, b.energy - (Math.abs(thr) + Math.abs(str) * 0.6) * 2.0 * drainScale * dt);
            } else {
              b.energy = Math.min(100, b.energy + 4.0 * dt);
            }

            let mult = cap / 100;
            if (b.brownout) mult *= 0.45;
            if (b.empSlowSec > 0) mult *= 0.48;
            if (b.boosting) mult *= 1.42;
            if (b.ability.type === 'overdrive_dash' && b.abilityActiveSec > 0) mult *= 1.55;

            // Rotational spin integration & angular damping
            if (Math.abs(b.angularVel) > 0.5) {
              b.angle += b.angularVel * dt;
              b.angularVel *= Math.exp(-8.5 * dt);
            } else {
              b.angularVel = 0;
            }

            const rad = (b.angle * Math.PI) / 180;
            const fwdX = Math.cos(rad);
            const fwdY = Math.sin(rad);
            const perpX = -fwdY;
            const perpY = fwdX;
            const maxSpd = (128 + b.speedStat * 2.05) * mult;
            if (b.knockbackLockSec <= 0) {
              const desiredFwd = thr * maxSpd;
              const desiredLat = str * maxSpd;
              const curFwd = b.vx * fwdX + b.vy * fwdY;
              const curLat = b.vx * perpX + b.vy * perpY;
              const fwdGrip = Math.min(1, (5.8 + b.accelStat * 0.09) * dt);
              // Higher stability gives stronger lateral tire grip against drift
              const latGrip = Math.min(1, (4.2 + b.stabilityStat * 0.11) * dt);
              const nextFwd = curFwd + (desiredFwd - curFwd) * fwdGrip;
              const nextLat = curLat + (desiredLat - curLat) * latGrip;
              b.vx = fwdX * nextFwd + perpX * nextLat;
              b.vy = fwdY * nextFwd + perpY * nextLat;
            } else {
              b.vx *= Math.pow(0.92, dt * 60);
              b.vy *= Math.pow(0.92, dt * 60);
            }

            if (isP1) {
              const spd = Math.hypot(b.vx, b.vy);
              if (spd > telemetry.peakSpeed) telemetry.peakSpeed = Math.round(spd);
            }

            let nextX = b.x + b.vx * dt;
            let nextY = b.y + b.vy * dt;
            let wallImpactSpeed = 0;

            if (nextX < 26) {
              nextX = 26;
              if (b.vx < 0) {
                wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(b.vx));
                b.vx = -b.vx * 0.48;
              }
            } else if (nextX > 874) {
              nextX = 874;
              if (b.vx > 0) {
                wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(b.vx));
                b.vx = -b.vx * 0.48;
              }
            }
            if (nextY < 26) {
              nextY = 26;
              if (b.vy < 0) {
                wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(b.vy));
                b.vy = -b.vy * 0.48;
              }
            } else if (nextY > 494) {
              nextY = 494;
              if (b.vy > 0) {
                wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(b.vy));
                b.vy = -b.vy * 0.48;
              }
            }
            b.x = nextX;
            b.y = nextY;

            // Velocity-proportional Wall Slam
            if ((b.knockbackLockSec > 0 || wallImpactSpeed > 185) && b.wallSlamCooldownSec <= 0) {
              if (b.x <= 34 || b.x >= 866 || b.y <= 34 || b.y >= 486) {
                b.wallSlamCooldownSec = 0.7;
                const slamDmg = Math.max(5, Math.min(14, Math.round(5 + wallImpactSpeed * 0.025)));
                b.hp = Math.max(0, b.hp - slamDmg);
                if (isP1) telemetry.damageTaken += slamDmg;
                else {
                  telemetry.damageDealt += slamDmg;
                  p1.score += slamDmg * 4;
                }
                soundEngine.playCollision();
                spawn3DSparks(toWorldX(b.x), 0.35, toWorldZ(b.y), 0xf59e0b, 12);
                spawn3DPopup(toWorldX(b.x), toWorldZ(b.y), `WALL SLAM -${slamDmg}`, '#F59E0B');
              }
            }

            // Elastic Pillar Reflection
            for (const pil of pillars) {
              const pdx = b.x - pil.x;
              const pdy = b.y - pil.y;
              const pdist = Math.hypot(pdx, pdy);
              const minR = pil.r + 22;
              if (pdist < minR && pdist > 0.01) {
                const nx = pdx / pdist;
                const ny = pdy / pdist;
                b.x = pil.x + nx * minR;
                b.y = pil.y + ny * minR;
                const vn = b.vx * nx + b.vy * ny;
                if (vn < 0) {
                  const restitution = 1.45;
                  b.vx -= restitution * vn * nx;
                  b.vy -= restitution * vn * ny;
                  b.angularVel += (b.vx * -ny + b.vy * nx) * 0.16;
                } else {
                  b.vx += nx * 45;
                  b.vy += ny * 45;
                }
              }
            }

            // Boost / EMP Pads
            for (const pad of pads) {
              if (Math.hypot(b.x - pad.x, b.y - pad.y) <= pad.r + 14) {
                if (pad.kind === 'boost') {
                  b.energy = Math.min(100, b.energy + 10 * dt);
                  b.vx += Math.cos(rad) * 32;
                  b.vy += Math.sin(rad) * 32;
                } else {
                  b.energy = Math.max(0, b.energy - 14 * dt);
                  b.empSlowSec = Math.max(b.empSlowSec, 0.25);
                }
              }
            }

            // Flippers
            for (const fl of flipperPlates) {
              if (Math.hypot(b.x - fl.x, b.y - fl.y) <= fl.r + 16 && b.flipperCooldownSec <= 0) {
                b.flipperCooldownSec = 1.6;
                const ang = Math.atan2(260 - fl.y, 450 - fl.x);
                b.vx = Math.cos(ang) * 400;
                b.vy = Math.sin(ang) * 400;
                b.knockbackLockSec = 0.26;
                fl.timer = 0.22;
                soundEngine.playFlipper();
                spawn3DPopup(toWorldX(b.x), toWorldZ(b.y), 'FLIPPER!', '#FBBF24');
              }
            }

            // Killsaws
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
                spawn3DSparks(toWorldX(sw.x), 0.25, toWorldZ(sw.y), 0xef4444, 14);
                spawn3DPopup(toWorldX(b.x), toWorldZ(b.y), 'KILLSAW -9', '#EF4444');
              }
            }
          });

            // Animate flipper wedge snap
            for (const fl of flipperPlates) {
              if (fl.timer > 0) {
                fl.timer = Math.max(0, fl.timer - dt);
                fl.mesh.rotation.x = fl.y < 260 ? -0.45 : 0.45;
              } else {
                fl.mesh.rotation.x = THREE.MathUtils.lerp(fl.mesh.rotation.x, 0, 12 * dt);
              }
            }

            // Corner Hydraulic Pulverizer Smashers
            for (const pv of pulverizers) {
              if (pv.cooldownSec > 0) pv.cooldownSec = Math.max(0, pv.cooldownSec - dt);
              if (pv.timer > 0) {
                pv.timer = Math.max(0, pv.timer - dt);
                pv.arm.rotation.x = THREE.MathUtils.lerp(pv.arm.rotation.x, 0, 18 * dt);
              } else {
                const restAng = pv.y < 260 ? -0.65 : 0.65;
                pv.arm.rotation.x = THREE.MathUtils.lerp(pv.arm.rotation.x, restAng, 6 * dt);
              }
              if (pv.cooldownSec <= 0) {
                for (let bi = 0; bi < 2; bi++) {
                  const tgt = bi === 0 ? p1 : p2;
                  const pdx = tgt.x - pv.x;
                  const pdy = tgt.y - pv.y;
                  if (Math.hypot(pdx, pdy) <= pv.r + 16) {
                    pv.cooldownSec = 2.6;
                    pv.timer = 0.28;
                    const pDmg = 16 * (1 - tgt.durabilityStat * 0.003);
                    tgt.hp = Math.max(0, tgt.hp - pDmg);
                    tgt.knockbackLockSec = 0.28;
                    const kAng = Math.atan2(260 - pv.y, 450 - pv.x);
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
                    soundEngine.playPulverizer();
                    shakeIntensity = 0.36;
                    spawn3DShockwave(toWorldX(pv.x), toWorldZ(pv.y), 0xf59e0b, 5.2);
                    spawnFloorDecal(toWorldX(pv.x), toWorldZ(pv.y), 0.72, 0x0f172a, 6.0, 0.55);
                    spawn3DSparks(toWorldX(pv.x), 0.3, toWorldZ(pv.y), 0xf59e0b, 18);
                    spawn3DPopup(toWorldX(tgt.x), toWorldZ(tgt.y), `PULVERIZED -${Math.round(pDmg)}`, '#F59E0B');
                    break;
                  }
                }
              }
            }

            // Tire Drift / Heavy Skid Streaks on floor
            skidTimer += dt;
            if (skidTimer >= 0.055) {
              skidTimer = 0;
              for (const b of [p1, p2]) {
                const radB = (b.angle * Math.PI) / 180;
                const latSpd = Math.abs(-Math.sin(radB) * b.vx + Math.cos(radB) * b.vy);
                if (latSpd > 88 || b.knockbackLockSec > 0) {
                  spawnFloorDecal(toWorldX(b.x), toWorldZ(b.y), 0.22, 0x090d14, 2.2, 0.42);
                }
              }
            }

          // Passive Continuous Kinetic Spinner Buzzsaw Nose Shred
          [
            { sawBot: p1, prey: p2, isP1: true },
            { sawBot: p2, prey: p1, isP1: false },
          ].forEach(({ sawBot, prey, isP1 }) => {
            const hasSpinner =
              sawBot.weapon.type === 'kinetic_spinner' || sawBot.secondaryWeapon?.type === 'kinetic_spinner';
            if (!hasSpinner || sawBot.contactSawCooldownSec > 0) return;
            const sDist = Math.hypot(prey.x - sawBot.x, prey.y - sawBot.y);
            const sBear = Math.abs(relBearing(sawBot.x, sawBot.y, sawBot.angle, prey.x, prey.y));
            if (sDist <= 62 && sBear <= 58) {
              sawBot.contactSawCooldownSec = 0.24;
              const sawDmg = applyWeaponDamage(4.2, prey, sawBot, isP1, 0.1, 1);
              spawn3DSparks(toWorldX((sawBot.x + prey.x) / 2), 0.35, toWorldZ((sawBot.y + prey.y) / 2), 0xfbbf24, 9);
              spawn3DPopup(toWorldX(prey.x), toWorldZ(prey.y), `SHRED -${Math.round(sawDmg)}`, '#FBBF24');
            }
          });

          // Bot-to-Bot Collision (Mass-Weighted Elastic Impulse + Rotational Torque)
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 54 && dist > 0.01) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = 54 - dist;
            const m1 = Math.max(12, p1.weightStat + (p1.ability.type === 'kinetic_brace' && p1.abilityActiveSec > 0 ? 18 : 0));
            const m2 = Math.max(12, p2.weightStat + (p2.ability.type === 'kinetic_brace' && p2.abilityActiveSec > 0 ? 18 : 0));
            const invM1 = 1 / m1;
            const invM2 = 1 / m2;
            const invSum = invM1 + invM2;
            p1.x -= nx * (overlap * (invM1 / invSum) + 2);
            p1.y -= ny * (overlap * (invM1 / invSum) + 2);
            p2.x += nx * (overlap * (invM2 / invSum) + 2);
            p2.y += ny * (overlap * (invM2 / invSum) + 2);

            const rvx = p2.vx - p1.vx;
            const rvy = p2.vy - p1.vy;
            const vn = rvx * nx + rvy * ny;
            const relSpd = Math.hypot(rvx, rvy);

            if (vn < 0) {
              const restitution = 0.58;
              const j = (-(1 + restitution) * vn) / invSum;
              p1.vx -= j * invM1 * nx;
              p1.vy -= j * invM1 * ny;
              p2.vx += j * invM2 * nx;
              p2.vy += j * invM2 * ny;
              const vt = rvx * -ny + rvy * nx;
              p1.angularVel += Math.max(-180, Math.min(180, vt * 0.42));
              p2.angularVel -= Math.max(-180, Math.min(180, vt * 0.42));
            }

            if (collisionCooldown <= 0 && relSpd > 38) {
              collisionCooldown = 0.34;
              telemetry.collisions += 1;
              soundEngine.playCollision();
              const speedMult = Math.min(2.0, Math.max(0.7, relSpd / 160));
              const p1Dot = Math.cos((p1.angle * Math.PI) / 180) * nx + Math.sin((p1.angle * Math.PI) / 180) * ny;
              const p2Dot = Math.cos((p2.angle * Math.PI) / 180) * -nx + Math.sin((p2.angle * Math.PI) / 180) * -ny;

              let dmgToP2 = (9 + Math.max(0, p1Dot) * 5 + (m1 - m2) * 0.14) * speedMult * (1 - p2.durabilityStat * 0.0045);
              let dmgToP1 = (9 + Math.max(0, p2Dot) * 5 + (m2 - m1) * 0.14) * speedMult * (1 - p1.durabilityStat * 0.0045);
              if (p1.hasFrontArmor && p1Dot > 0.35) dmgToP1 *= 0.72;
              if (p2.hasFrontArmor && p2Dot > 0.35) dmgToP2 *= 0.72;
              if (p1.ability.type === 'kinetic_brace' && p1.abilityActiveSec > 0) {
                dmgToP1 *= p1.parryWindowSec > 0 ? 0 : 0.45;
                dmgToP2 *= p1.parryWindowSec > 0 ? 1.55 : 1.25;
                if (p1.parryWindowSec > 0) {
                  soundEngine.playParry();
                  spawn3DPopup(toWorldX(p1.x), toWorldZ(p1.y), 'PARRY SLAM!', '#38BDF8');
                }
              }
              if (p2.ability.type === 'kinetic_brace' && p2.abilityActiveSec > 0) {
                dmgToP2 *= p2.parryWindowSec > 0 ? 0 : 0.45;
                dmgToP1 *= p2.parryWindowSec > 0 ? 1.55 : 1.25;
                if (p2.parryWindowSec > 0) {
                  soundEngine.playParry();
                  spawn3DPopup(toWorldX(p2.x), toWorldZ(p2.y), 'PARRY SLAM!', '#38BDF8');
                }
              }
              dmgToP1 = p1.parryWindowSec > 0 ? 0 : Math.max(2, dmgToP1);
              dmgToP2 = p2.parryWindowSec > 0 ? 0 : Math.max(2, dmgToP2);
              p1.hp = Math.max(0, p1.hp - dmgToP1);
              p2.hp = Math.max(0, p2.hp - dmgToP2);
              p1.hitFlashSec = 0.09;
              p2.hitFlashSec = 0.09;
              checkDebrisDrop(p1);
              checkDebrisDrop(p2);
              if (relSpd > 195) hitStopSec = Math.max(hitStopSec, 0.045);
              telemetry.damageTaken += Math.round(dmgToP1);
              telemetry.damageDealt += Math.round(dmgToP2);
              p1.score += Math.round(dmgToP2 * 2.5);
              p2.score += Math.round(dmgToP1 * 2.5);

              p1.knockbackLockSec = 0.2;
              p2.knockbackLockSec = 0.2;

              const mx = toWorldX((p1.x + p2.x) / 2);
              const mz = toWorldZ((p1.y + p2.y) / 2);
              spawn3DSparks(mx, 0.38, mz, 0xfbbf24, 16);
              spawn3DPopup(toWorldX(p2.x), toWorldZ(p2.y), `-${Math.round(dmgToP2)}`, '#A3E635');
              spawn3DPopup(toWorldX(p1.x), toWorldZ(p1.y), `-${Math.round(dmgToP1)}`, '#F87171');
              shakeIntensity = Math.min(0.32, 0.12 + relSpd * 0.0005);
            }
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
              const maxTurn = 2.8 * dt;
              const nextAng = curAng + Math.sign(dAng) * Math.min(Math.abs(dAng), maxTurn);
              lb.vx = Math.cos(nextAng) * spd;
              lb.vy = Math.sin(nextAng) * spd;
              lb.mesh.rotation.z = -nextAng + Math.PI / 2;
            }

            lb.life -= dt;
            lb.x += lb.vx * dt;
            lb.y += lb.vy * dt;
            lb.mesh.position.set(toWorldX(lb.x), 0.36, toWorldZ(lb.y));

            let rm = lb.life <= 0 || lb.x < 18 || lb.x > 882 || lb.y < 18 || lb.y > 502;
            let hitPillar = false;
            if (!rm) {
              for (const pil of pillars) {
                if (Math.hypot(lb.x - pil.x, lb.y - pil.y) <= pil.r + 4) {
                  spawn3DSparks(toWorldX(lb.x), 0.36, toWorldZ(lb.y), lb.colorHex || 0x38bdf8, 8);
                  hitPillar = true;
                  rm = true;
                  break;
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
                if (lb.knockbackMult && lb.knockbackMult >= 0.5) {
                  const spdMag = Math.max(1, Math.hypot(lb.vx, lb.vy));
                  target.vx += (lb.vx / spdMag) * 230 * lb.knockbackMult;
                  target.vy += (lb.vy / spdMag) * 230 * lb.knockbackMult;
                }
                soundEngine.playCollision();
                const hitColor = lb.colorHex || 0x38bdf8;
                const hexCss = `#${hitColor.toString(16).padStart(6, '0')}`;
                spawn3DSparks(toWorldX(lb.x), 0.36, toWorldZ(lb.y), hitColor, 14);
                spawn3DPopup(toWorldX(target.x), toWorldZ(target.y), `${lb.label || 'LASER'} -${Math.round(dmg)}`, hexCss);
                if (lb.splashRadius) {
                  spawn3DShockwave(toWorldX(lb.x), toWorldZ(lb.y), 0xfb7185, 3.2);
                  spawnFloorDecal(toWorldX(lb.x), toWorldZ(lb.y), 0.75, 0x090d14, 7.5, 0.65);
                }
                rm = true;
              } else if (lb.splashRadius && distToTarget <= lb.splashRadius) {
                const falloff = Math.max(0.35, 1 - (distToTarget / lb.splashRadius) * 0.55);
                const dmg = applyWeaponDamage(lb.damage * falloff, target, attacker, lb.owner === 'p1', 0, 1);
                spawn3DShockwave(toWorldX(lb.x), toWorldZ(lb.y), 0xfb7185, 3.0);
                spawnFloorDecal(toWorldX(lb.x), toWorldZ(lb.y), 0.75, 0x090d14, 7.5, 0.65);
                spawn3DPopup(toWorldX(target.x), toWorldZ(target.y), `SPLASH -${Math.round(dmg)}`, '#FB7185');
              }
            }
            if (rm) {
              scene.remove(lb.mesh);
              disposeObject(lb.mesh);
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
              repairCratePos = { x: 240 + Math.random() * 420, y: 110 + Math.random() * 300 };
              crateGroup.position.set(toWorldX(repairCratePos.x), 0.45, toWorldZ(repairCratePos.y));
              crateGroup.visible = true;
            }
          } else {
            for (const b of [p1, p2]) {
              if (Math.hypot(b.x - repairCratePos.x, b.y - repairCratePos.y) < 32) {
                if (crateKind === 'overcharge') {
                  b.overchargeSec = 4.5;
                  b.strikeCooldownSec = 0;
                  b.secondaryStrikeCooldownSec = 0;
                  b.energy = Math.min(100, b.energy + 35);
                  soundEngine.playOvercharge();
                  spawn3DShockwave(toWorldX(repairCratePos.x), toWorldZ(repairCratePos.y), 0x38bdf8, 4.5);
                  spawn3DPopup(toWorldX(repairCratePos.x), toWorldZ(repairCratePos.y), 'OVERCHARGE 4.5s!', '#38BDF8');
                } else {
                  b.hp = Math.min(100, b.hp + 18);
                  b.energy = Math.min(100, b.energy + 30);
                  soundEngine.playCapture();
                  spawn3DPopup(toWorldX(repairCratePos.x), toWorldZ(repairCratePos.y), '+18 HP / +30 ENR', '#4ADE80');
                }
                repairCratePos = null;
                crateGroup.visible = false;
                break;
              }
            }
          }

          // Sudden Death & Mode Rules
          const remaining = timeLimitSec - elapsedSec;
          if (remaining <= 12 && !suddenDeath) {
            suddenDeath = true;
            logMsg('SUDDEN DEATH ACTIVE!');
          }
          if (mode === 'king_of_arena') {
            if (Math.hypot(p1.x - 450, p1.y - 260) < 95) {
              p1.score += 26 * dt;
              telemetry.zoneControlSec += dt;
            }
            if (Math.hypot(p2.x - 450, p2.y - 260) < 95) p2.score += 26 * dt;
          } else if (mode === 'capture_flag' && flagMesh) {
            if (!p1.hasFlag && !p2.hasFlag) {
              if (Math.hypot(p1.x - flagPos.x, p1.y - flagPos.y) < 34) {
                p1.hasFlag = true;
                soundEngine.playCapture();
              } else if (Math.hypot(p2.x - flagPos.x, p2.y - flagPos.y) < 34) {
                p2.hasFlag = true;
              }
            }
            if (p1.hasFlag) {
              flagPos = { x: p1.x, y: p1.y };
              flagMesh.position.set(toWorldX(p1.x), 1.05, toWorldZ(p1.y));
              if (p1.x < 118) {
                p1.score += 250;
                p1.hasFlag = false;
                flagPos = { x: 450, y: 260 };
                flagMesh.position.set(0, 0.65, 0);
                soundEngine.playSuccess();
                spawn3DPopup(toWorldX(118), 0, '+250 CAPTURE!', '#A3E635');
              }
            } else if (p2.hasFlag) {
              flagPos = { x: p2.x, y: p2.y };
              flagMesh.position.set(toWorldX(p2.x), 1.05, toWorldZ(p2.y));
              if (p2.x > 782) {
                p2.score += 250;
                p2.hasFlag = false;
                flagPos = { x: 450, y: 260 };
                flagMesh.position.set(0, 0.65, 0);
                spawn3DPopup(toWorldX(782), 0, '+250 ENEMY!', '#F87171');
              }
            }
          } else if (mode === 'sumo') {
            if (suddenDeath) {
              currentSumoRadius = Math.max(140, 215 - (12 - remaining) * 6.2);
              const s = currentSumoRadius / 215;
              if (sumoDisc) sumoDisc.scale.set(s, 1, s);
              if (sumoRingMesh) sumoRingMesh.scale.set(s, s, 1);
            }
            if (Math.hypot(p1.x - 450, p1.y - 260) > currentSumoRadius + 4) p1.hp = 0;
            if (Math.hypot(p2.x - 450, p2.y - 260) > currentSumoRadius + 4) {
              p2.hp = 0;
              p1.score += 300;
            }
          } else if (mode === 'last_standing' && suddenDeath && suddenDeathWall) {
            const shrink = (12 - remaining) * 10;
            const sX = Math.max(0.4, (884 - shrink * 2) / 900);
            const sZ = Math.max(0.4, (504 - shrink * 1.1) / 520);
            suddenDeathWall.scale.set(sX, 1, sZ);
            (suddenDeathWall.material as THREE.MeshBasicMaterial).opacity = 0.55;
            const minX = 16 + shrink;
            const maxX = 884 - shrink;
            const minY = 16 + shrink * 0.55;
            const maxY = 504 - shrink * 0.55;
            for (const b of [p1, p2]) {
              if (b.x < minX || b.x > maxX || b.y < minY || b.y > maxY) b.hp = Math.max(0, b.hp - 16 * dt);
            }
          }

          // Update 3D Robot Transforms
          [p1, p2].forEach((b) => {
            b.rig.root.position.set(toWorldX(b.x), 0, toWorldZ(b.y));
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
              },
              dt
            );
          });

          // Sensor Debug Ring
          if (debugSensorsRef.current) {
            sensorRing3D.visible = true;
            sensorRing3D.position.set(toWorldX(p1.x), 0.04, toWorldZ(p1.y));
            sensorRing3D.scale.setScalar(p1.sensorRange * ARENA_SCALE);
          } else {
            sensorRing3D.visible = false;
          }

          // Low HP Smoke
          smokeTimer += dt;
          if (smokeTimer >= 0.16) {
            smokeTimer = 0;
            for (const b of [p1, p2]) {
              if ((b.hp < 35 && b.hp > 0) || b.burnSec > 0) spawn3DSmoke(toWorldX(b.x), toWorldZ(b.y));
            }
          }

          // Replay Frame Recording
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
            });
          }

          hudTimer += dt;
          if (hudTimer >= 0.08) {
            hudTimer = 0;
            emitHud();
          }

          if (p1.hp <= 0 || p2.hp <= 0 || elapsedSec >= timeLimitSec) {
            running = false;
            concluding = true;
            koFocusBot = p1.hp <= 0 ? p1 : p2.hp <= 0 ? p2 : null;
            if (koFocusBot) {
              spawn3DExplosion(toWorldX(koFocusBot.x), toWorldZ(koFocusBot.y));
              spawnFloorDecal(toWorldX(koFocusBot.x), toWorldZ(koFocusBot.y), 1.35, 0x05070c, 8.0, 0.75);
              for (const part of koFocusBot.rig.debrisParts) {
                if (part.visible) detachBotArmorPart(koFocusBot, part);
              }
              koFocusBot.rig.root.visible = false;
              koSlowMoTimer = 0.85;
            } else {
              koSlowMoTimer = 0.15;
            }
          }
          }
        } else {
          // Idle pre-match / post-match weapon spin & thruster glow so equipped weapons stay visibly animated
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
        }

        // Camera Tracking + Speed FOV Kick + Slow-Mo KO Zoom + Impact Shake (local AI)
        if (!isMultiplayer) {
          const targetFov = koFocusBot && koSlowMoTimer > 0 ? 40 : cameraModeRef.current === 'chase' && (p1.boosting || p1.overchargeSec > 0) ? 58 : 50;
          if (Math.abs(camera.fov - targetFov) > 0.1) {
            camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 7.5 * dt);
            camera.updateProjectionMatrix();
          }
          if (koFocusBot && koSlowMoTimer > 0) {
            desiredCamPos.set(toWorldX(koFocusBot.x) + 2.8, 3.2, toWorldZ(koFocusBot.y) + 3.6);
            camTarget.set(toWorldX(koFocusBot.x), 0.35, toWorldZ(koFocusBot.y));
          } else if (cameraModeRef.current === 'chase') {
            const rad = (p1.angle * Math.PI) / 180;
            desiredCamPos.set(
              toWorldX(p1.x) - Math.cos(rad) * 4.8,
              3.4,
              toWorldZ(p1.y) - Math.sin(rad) * 4.8
            );
            camTarget.set(toWorldX(p1.x) + Math.cos(rad) * 2.4, 0.3, toWorldZ(p1.y) + Math.sin(rad) * 2.4);
          } else if (cameraModeRef.current === 'top') {
            desiredCamPos.set(0, 17.5, 0.2);
            camTarget.set(0, 0, 0);
          } else {
            const midX = toWorldX((p1.x + p2.x) * 0.5) * 0.35;
            const midZ = toWorldZ((p1.y + p2.y) * 0.5) * 0.35;
            const dWorld = Math.hypot(toWorldX(p2.x - p1.x), toWorldZ(p2.y - p1.y));
            const zoomShift = THREE.MathUtils.clamp(dWorld * 0.2, 0, 1.6);
            desiredCamPos.set(midX, 6.9 + zoomShift, 8.2 + zoomShift + midZ);
            camTarget.set(midX, 0.28, midZ);
          }
        }

        camera.position.lerp(desiredCamPos, Math.min(1, dt * 6.5));
        if (shakeIntensity > 0.005) {
          camera.position.x += (Math.random() - 0.5) * shakeIntensity;
          camera.position.y += (Math.random() - 0.5) * shakeIntensity;
          shakeIntensity *= 0.85;
        }
        camera.lookAt(camTarget);

        composer.render();
      };

      animate();

      return () => {
        cancelAnimationFrame(animId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('contextmenu', onContextMenu);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        jumbotronTex.dispose();
        envRT.dispose();
        textures.dispose();
        sharedSparkGeo.dispose();
        sharedSmokeGeo.dispose();
        sharedDecalGeo.dispose();
        sharedShockRingGeo.dispose();
        sharedBeamGeo.dispose();
        sharedFlameConeGeo.dispose();
        sharedSmokeMat.dispose();
        sparkMatCache.forEach((m) => m.dispose());
        sparkMatCache.clear();
        disposeObject(scene);
        bloomPass.dispose();
        composer.dispose();
        renderer.dispose();
      };
    }, [mode, arenaTheme, playerDesignKey, oppDesignKey, isMultiplayer]);

    return (
      <div
        ref={mountRef}
        className="w-full h-full relative cursor-crosshair select-none"
        aria-label="3D Robot Combat Arena"
      />
    );
  }
);
