import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export type CombatMoveTrigger = 'saw' | 'laser' | 'slam';

interface IsometricBattleDioramaProps {
  theme: 'light' | 'dark';
  moveTrigger?: { id: number; move: CombatMoveTrigger } | null;
  className?: string;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface FloatingHit {
  id: number;
  label: string;
  xPct: number;
  yPct: number;
  color: string;
}

function createArenaDeckTexture(isDark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 680;
  const ctx = canvas.getContext('2d')!;

  // DoomBot Tactical BattleBox Floor (Obsidian Graphite in dark, Precision Slate in light)
  const bg = ctx.createLinearGradient(0, 0, 1024, 680);
  if (isDark) {
    bg.addColorStop(0, '#131926');
    bg.addColorStop(0.5, '#1B2436');
    bg.addColorStop(1, '#111722');
  } else {
    bg.addColorStop(0, '#334155');
    bg.addColorStop(0.5, '#475569');
    bg.addColorStop(1, '#334155');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 680);

  // Crisp CAD grid lines
  ctx.strokeStyle = isDark ? 'rgba(163, 230, 53, 0.1)' : 'rgba(248, 250, 252, 0.14)';
  ctx.lineWidth = 1.5;
  for (let x = 64; x < 1024; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 680);
    ctx.stroke();
  }
  for (let y = 64; y < 680; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  // Left Spawn Zone (Electric Cyan - VOLT-7)
  const zoneGradL = ctx.createLinearGradient(36, 0, 250, 0);
  zoneGradL.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
  zoneGradL.addColorStop(1, 'rgba(56, 189, 248, 0.12)');
  ctx.fillStyle = zoneGradL;
  ctx.fillRect(36, 190, 200, 300);

  // Right Spawn Zone (Combat Coral - PYRO-X)
  const zoneGradR = ctx.createLinearGradient(788, 0, 988, 0);
  zoneGradR.addColorStop(0, 'rgba(248, 113, 113, 0.12)');
  zoneGradR.addColorStop(1, 'rgba(248, 113, 113, 0.34)');
  ctx.fillStyle = zoneGradR;
  ctx.fillRect(788, 190, 200, 300);

  // Outer perimeter & center lines
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, 952, 608);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(512, 36);
  ctx.lineTo(512, 644);
  ctx.stroke();

  // Center Combat Ring (Neon Lime)
  ctx.beginPath();
  ctx.arc(512, 340, 112, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.72)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(512, 340, 34, 0, Math.PI * 2);
  ctx.strokeStyle = '#A3E635';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Spawn Bay Borders
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 190, 200, 300);

  ctx.strokeStyle = '#F87171';
  ctx.lineWidth = 4;
  ctx.strokeRect(788, 190, 200, 300);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCombatBot(variant: 'striker' | 'titan') {
  const root = new THREE.Group();
  const isStriker = variant === 'striker';

  const bodyColor = isStriker ? 0x0284c7 : 0xdc2626;
  const trimColor = 0x0f172a;
  const glowColor = isStriker ? 0xa3e635 : 0x38bdf8;

  const hullMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.32,
    metalness: 0.48,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.45,
    metalness: 0.6,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: glowColor,
    emissive: glowColor,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.85,
  });

  const body = new THREE.Mesh(
    isStriker ? new THREE.BoxGeometry(1.12, 0.46, 1.35) : new THREE.BoxGeometry(1.24, 0.54, 1.38),
    hullMat
  );
  body.position.y = 0.42;
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.82), trimMat);
  deck.position.set(0, 0.74, -0.05);
  deck.castShadow = true;
  root.add(deck);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.1), glowMat);
  visor.position.set(0, 0.73, 0.38);
  root.add(visor);

  if (isStriker) {
    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.2, 18);
    const wheelOffsets: [number, number, number][] = [
      [-0.64, 0.28, 0.4],
      [0.64, 0.28, 0.4],
      [-0.64, 0.28, -0.4],
      [0.64, 0.28, -0.4],
    ];
    for (const [wx, wy, wz] of wheelOffsets) {
      const w = new THREE.Mesh(wheelGeo, trimMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, wy, wz);
      w.castShadow = true;
      root.add(w);
    }
  } else {
    const trackGeo = new THREE.BoxGeometry(0.24, 0.42, 1.15);
    for (const wx of [-0.68, 0.68]) {
      const track = new THREE.Mesh(trackGeo, trimMat);
      track.position.set(wx, 0.24, 0);
      track.castShadow = true;
      root.add(track);
    }
  }

  let weaponSpinTarget: THREE.Object3D | null = null;
  let thrusterFlare: THREE.Mesh | null = null;
  let shieldDome: THREE.Mesh | null = null;

  if (isStriker) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.55), trimMat);
    arm.position.set(0, 0.36, 0.82);
    arm.castShadow = true;
    root.add(arm);

    const sawGroup = new THREE.Group();
    sawGroup.position.set(0, 0.36, 1.12);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 20), steelMat);
    disc.castShadow = true;
    sawGroup.add(disc);
    for (let i = 0; i < 8; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.14), glowMat);
      const a = (i / 8) * Math.PI * 2;
      tooth.position.set(Math.cos(a) * 0.46, 0, Math.sin(a) * 0.46);
      tooth.rotation.y = -a;
      sawGroup.add(tooth);
    }
    root.add(sawGroup);
    weaponSpinTarget = sawGroup;

    thrusterFlare = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.68, 12),
      new THREE.MeshBasicMaterial({ color: 0xa3e635, transparent: true, opacity: 0.85 })
    );
    thrusterFlare.rotation.x = -Math.PI / 2;
    thrusterFlare.position.set(0, 0.44, -0.95);
    root.add(thrusterFlare);
  } else {
    for (const cx of [-0.4, 0.4]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.85, 14), steelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(cx, 0.64, 0.66);
      barrel.castShadow = true;
      root.add(barrel);

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 14), glowMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(cx, 0.64, 1.08);
      root.add(tip);
    }

    shieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(1.18, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        wireframe: true,
      })
    );
    shieldDome.position.y = 0.05;
    root.add(shieldDome);
  }

  return { root, weaponSpinTarget, thrusterFlare, shieldDome };
}

function buildCornerPylon(accentColor: number) {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4, metalness: 0.7 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.5,
    roughness: 0.25,
  });

  const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.35, 0.24), baseMat);
  post.position.y = 0.68;
  post.castShadow = true;
  group.add(post);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.2), baseMat);
  arm.position.set(0.22, 1.28, 0);
  arm.castShadow = true;
  group.add(arm);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 1.15), baseMat);
  plate.position.set(0.5, 1.38, 0);
  plate.castShadow = true;
  group.add(plate);

  const core = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.58, 0.84), glowMat);
  core.position.set(0.51, 1.38, 0);
  group.add(core);

  return group;
}

export const IsometricBattleDiorama: React.FC<IsometricBattleDioramaProps> = ({
  theme,
  moveTrigger,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<{ id: number; move: CombatMoveTrigger } | null>(null);
  const lastHandledTriggerRef = useRef(0);
  const [hits, setHits] = useState<FloatingHit[]>([]);
  const [hp, setHp] = useState({ striker: 94, titan: 88 });
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    if (moveTrigger) {
      triggerRef.current = moveTrigger;
    }
  }, [moveTrigger]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglFailed(true);
      return;
    }

    const isDark = theme === 'dark';
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    // Ensure CSS dimensions stay locked to container regardless of devicePixelRatio
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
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

    const scene = new THREE.Scene();

    const width = container.clientWidth || 760;
    const height = container.clientHeight || 420;
    const camera = new THREE.PerspectiveCamera(29, width / height, 0.1, 100);
    camera.position.set(10.6, 8.8, 11.4);
    camera.lookAt(0, 0.2, 0);
    renderer.setSize(width, height, false);

    // Studio Lighting
    const hemi = new THREE.HemisphereLight(isDark ? 0xe2e8f0 : 0xffffff, 0x1e293b, isDark ? 1.25 : 1.45);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
    keyLight.position.set(7, 13, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.bias = -0.001;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.0);
    rimLight.position.set(-8, 4, -6);
    scene.add(rimLight);

    const diorama = new THREE.Group();
    scene.add(diorama);

    // Top Armored BattleBox Deck
    const deckTexture = createArenaDeckTexture(isDark);
    const deckGeo = new THREE.BoxGeometry(9.2, 0.3, 6.2);
    const deckSideMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.65 });
    const deckTopMat = new THREE.MeshStandardMaterial({ map: deckTexture, roughness: 0.42, metalness: 0.2 });
    const deck = new THREE.Mesh(deckGeo, [
      deckSideMat,
      deckSideMat,
      deckTopMat,
      deckSideMat,
      deckSideMat,
      deckSideMat,
    ]);
    deck.receiveShadow = true;
    deck.castShadow = true;
    diorama.add(deck);

    // Sleek Beveled Armored Floating Base (matches DoomBot hardware aesthetic)
    const chassisBaseMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x090d16 : 0x1e293b,
      roughness: 0.55,
      metalness: 0.6,
    });
    const underChassis = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.58, 5.7), chassisBaseMat);
    underChassis.position.y = -0.42;
    underChassis.castShadow = true;
    diorama.add(underChassis);

    const trimGlow = new THREE.Mesh(
      new THREE.BoxGeometry(8.9, 0.08, 5.9),
      new THREE.MeshBasicMaterial({ color: 0xa3e635 })
    );
    trimGlow.position.y = -0.17;
    diorama.add(trimGlow);

    const lowerPlinth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, 4.4), chassisBaseMat);
    lowerPlinth.position.y = -0.82;
    diorama.add(lowerPlinth);

    // Left & Right Corner Energy Pylons
    const leftPylon = buildCornerPylon(0x38bdf8);
    leftPylon.position.set(-4.35, 0.15, 0);
    diorama.add(leftPylon);

    const rightPylon = buildCornerPylon(0xf87171);
    rightPylon.rotation.y = Math.PI;
    rightPylon.position.set(4.35, 0.15, 0);
    diorama.add(rightPylon);

    // Combat Robots
    const striker = buildCombatBot('striker');
    const titan = buildCombatBot('titan');
    striker.root.position.set(-2.1, 0.15, 0.5);
    titan.root.position.set(2.1, 0.15, -0.5);
    diorama.add(striker.root);
    diorama.add(titan.root);

    // Plasma Bolt
    const laserBolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 1.4, 10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    laserBolt.rotation.z = Math.PI / 2;
    laserBolt.visible = false;
    diorama.add(laserBolt);

    // Expanding Ground Shockwave Ring
    const shockwaveMat = new THREE.MeshBasicMaterial({
      color: 0xa3e635,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const shockwave = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.72, 32), shockwaveMat);
    shockwave.rotation.x = -Math.PI / 2;
    shockwave.position.y = 0.18;
    diorama.add(shockwave);

    // Spark particles pool
    const sparks: SparkParticle[] = [];
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const spawnSparks = (pos: THREE.Vector3, colorHex: number, count = 14) => {
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
        const mesh = new THREE.Mesh(sparkGeo, mat);
        mesh.position.copy(pos);
        diorama.add(mesh);
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.6 + Math.random() * 3.4;
        sparks.push({
          mesh,
          vx: Math.cos(angle) * speed,
          vy: 2.0 + Math.random() * 3.6,
          vz: Math.sin(angle) * speed,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.25,
        });
      }
    };

    let hitId = 1;
    const hitTimers = new Set<number>();
    const emitHitLabel = (worldPos: THREE.Vector3, label: string, color: string) => {
      const projected = worldPos.clone();
      diorama.localToWorld(projected);
      projected.project(camera);
      const xPct = Math.max(18, Math.min(82, ((projected.x + 1) / 2) * 100));
      const yPct = Math.max(16, Math.min(72, ((-projected.y + 1) / 2) * 100));
      const id = hitId++;
      setHits((prev) => [...prev.slice(-2), { id, label, xPct, yPct, color }]);
      const timerId = window.setTimeout(() => {
        hitTimers.delete(timerId);
        setHits((prev) => prev.filter((item) => item.id !== id));
      }, 900);
      hitTimers.add(timerId);
    };

    // Mouse Parallax Tilt
    let targetTiltX = 0;
    let targetTiltZ = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      targetTiltZ = -nx * 0.05;
      targetTiltX = ny * 0.04;
    };
    const onPointerLeave = () => {
      targetTiltX = 0;
      targetTiltZ = 0;
    };
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerleave', onPointerLeave);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(280, entry.contentRect.width);
      const h = Math.max(220, entry.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let cycleTime = 0;
    let shockRadius = 0;
    let shockActive = false;
    let lastEventStage = -1;
    let rafId = 0;
    let isVisible = true;
    let renderedFirstFrame = false;
    const visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
      },
      { rootMargin: '140px' }
    );
    visibilityObserver.observe(container);

    const triggerShockwave = (pos: THREE.Vector3, colorHex: number) => {
      shockwave.position.set(pos.x, 0.18, pos.z);
      shockwaveMat.color.setHex(colorHex);
      shockwaveMat.opacity = 0.9;
      shockRadius = 0.35;
      shockActive = true;
    };

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (contextLost) return;
      if (!isVisible && renderedFirstFrame) return;
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      cycleTime = (cycleTime + dt) % 7.5;

      if (triggerRef.current && triggerRef.current.id !== lastHandledTriggerRef.current) {
        lastHandledTriggerRef.current = triggerRef.current.id;
        if (triggerRef.current.move === 'saw') {
          cycleTime = 1.65;
          lastEventStage = -1;
        } else if (triggerRef.current.move === 'laser') {
          cycleTime = 3.85;
          lastEventStage = -1;
        } else if (triggerRef.current.move === 'slam') {
          cycleTime = 5.65;
          lastEventStage = -1;
        }
      }

      const tiltAlpha = 1 - Math.exp(-5 * dt);
      diorama.position.y = Math.sin(elapsed * 1.4) * 0.1;
      diorama.rotation.x += (targetTiltX - diorama.rotation.x) * tiltAlpha;
      diorama.rotation.z += (targetTiltZ - diorama.rotation.z) * tiltAlpha;

      if (striker.weaponSpinTarget) {
        striker.weaponSpinTarget.rotation.y += dt * 16;
      }

      let sx = -1.9 + Math.sin(cycleTime * 1.2) * 0.55;
      let sz = Math.cos(cycleTime * 1.1) * 0.95;
      let tx = 1.9 - Math.sin(cycleTime * 1.0) * 0.45;
      let tz = -Math.cos(cycleTime * 1.1) * 0.85;
      let sLean = 0;
      let tLean = 0;

      if (cycleTime >= 1.6 && cycleTime < 2.6) {
        const p = (cycleTime - 1.6) / 1.0;
        const dash = Math.sin(p * Math.PI);
        sx = -1.7 + dash * 2.25;
        sz = 0.25 * (1 - dash);
        tx = 1.6 + Math.max(0, p - 0.45) * 1.3;
        tz = -0.15;
        sLean = -dash * 0.15;
        if (striker.thrusterFlare) striker.thrusterFlare.scale.set(1.3, 1.8, 1.3);

        if (lastEventStage !== 1 && p > 0.45) {
          lastEventStage = 1;
          spawnSparks(new THREE.Vector3(0.85, 0.65, 0), 0xa3e635, 16);
          triggerShockwave(new THREE.Vector3(0.85, 0.18, 0), 0xa3e635);
          emitHitLabel(new THREE.Vector3(1.2, 1.35, 0), 'SAW -28', '#BEF264');
          setHp((prev) => ({ striker: prev.striker, titan: Math.max(24, prev.titan - 28) }));
        }
      } else if (cycleTime >= 3.8 && cycleTime < 5.0) {
        const p = (cycleTime - 3.8) / 1.2;
        sx = -2.25 - Math.max(0, p - 0.5) * 0.65;
        sz = 0.2;
        tx = 2.05;
        tz = 0.18;
        tLean = p < 0.3 ? 0.1 : -0.08;
        if (striker.thrusterFlare) striker.thrusterFlare.scale.set(0.9, 1.0, 0.9);

        if (p >= 0.2 && p <= 0.6) {
          const lp = (p - 0.2) / 0.4;
          laserBolt.visible = true;
          laserBolt.position.set(THREE.MathUtils.lerp(1.1, -1.9, lp), 0.64, 0.2);
        } else {
          laserBolt.visible = false;
        }

        if (titan.shieldDome) {
          (titan.shieldDome.material as THREE.MeshBasicMaterial).opacity = Math.sin(p * Math.PI) * 0.35;
        }

        if (lastEventStage !== 2 && p > 0.56) {
          lastEventStage = 2;
          spawnSparks(new THREE.Vector3(-1.85, 0.7, 0.2), 0x38bdf8, 16);
          triggerShockwave(new THREE.Vector3(-1.9, 0.18, 0.2), 0xf87171);
          emitHitLabel(new THREE.Vector3(-1.9, 1.35, 0.2), 'PLASMA -32', '#FCA5A5');
          setHp((prev) => ({ striker: Math.max(28, prev.striker - 32), titan: prev.titan }));
        }
      } else if (cycleTime >= 5.6 && cycleTime < 6.8) {
        const p = (cycleTime - 5.6) / 1.2;
        const rush = Math.sin(p * Math.PI);
        sx = -1.8 + rush * 1.45;
        tx = 1.8 - rush * 1.45;
        sz = 0;
        tz = 0;
        laserBolt.visible = false;
        if (lastEventStage !== 3 && p > 0.48) {
          lastEventStage = 3;
          spawnSparks(new THREE.Vector3(0, 0.75, 0), 0xa3e635, 22);
          triggerShockwave(new THREE.Vector3(0, 0.18, 0), 0x38bdf8);
          emitHitLabel(new THREE.Vector3(0, 1.45, 0), 'EMP CLASH', '#7DD3FC');
          setHp({ striker: 96, titan: 92 });
        }
      } else {
        laserBolt.visible = false;
        if (striker.thrusterFlare) striker.thrusterFlare.scale.set(0.8, 0.85, 0.8);
        if (titan.shieldDome) (titan.shieldDome.material as THREE.MeshBasicMaterial).opacity = 0;
        if (cycleTime < 1.0) lastEventStage = -1;
      }

      const moveAlpha = 1 - Math.exp(-15 * dt);
      striker.root.position.x += (sx - striker.root.position.x) * moveAlpha;
      striker.root.position.z += (sz - striker.root.position.z) * moveAlpha;
      striker.root.lookAt(titan.root.position.x, 0.15, titan.root.position.z);
      striker.root.rotateX(sLean);

      titan.root.position.x += (tx - titan.root.position.x) * moveAlpha;
      titan.root.position.z += (tz - titan.root.position.z) * moveAlpha;
      titan.root.lookAt(striker.root.position.x, 0.15, striker.root.position.z);
      titan.root.rotateX(tLean);

      if (shockActive) {
        shockRadius += dt * 7.2;
        shockwave.scale.set(shockRadius, shockRadius, 1);
        shockwaveMat.opacity = Math.max(0, shockwaveMat.opacity - dt * 1.9);
        if (shockwaveMat.opacity <= 0.01) {
          shockActive = false;
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        sp.vy -= 9.5 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        const alpha = Math.max(0, 1 - sp.life / sp.maxLife);
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = alpha;
        sp.mesh.scale.setScalar(0.5 + alpha * 0.7);
        if (sp.life >= sp.maxLife) {
          diorama.remove(sp.mesh);
          (sp.mesh.material as THREE.Material).dispose();
          sparks.splice(i, 1);
        }
      }

      renderer.render(scene, camera);
      renderedFirstFrame = true;
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      visibilityObserver.disconnect();
      hitTimers.forEach((tid) => window.clearTimeout(tid));
      hitTimers.clear();
      setHits([]);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      deckTexture.dispose();
      sparkGeo.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [theme]);

  return (
    <div className={`relative select-none flex flex-col ${className}`}>
      {/* Centered 3D Canvas Viewport */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        {/* Floating Combat Damage Popups */}
        <div className="absolute inset-0 z-20 pointer-events-none">
          {hits.map((hit) => (
            <div
              key={hit.id}
              style={{ left: `${hit.xPct}%`, top: `${hit.yPct}%`, color: hit.color }}
              className="absolute -translate-x-1/2 -translate-y-full font-mono-tech text-[11px] font-bold tracking-wider px-2 py-0.5 rounded-md bg-[#090B0F] border border-[#2A3346] shadow-lg"
            >
              {hit.label}
            </div>
          ))}
        </div>

        {webglFailed ? (
          <div className="h-full w-full flex items-center justify-center text-xs font-mono-tech text-[var(--text-secondary)]">
            3D Combat Arena Ready
          </div>
        ) : (
          <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        )}
      </div>

      {/* Anchored VS Health Strip cleanly below the arena */}
      <div className="flex items-center justify-center pt-1 pb-2">
        <div className="inline-flex items-center gap-3 sm:gap-5 px-4 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-mono-tech shadow-sm">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
            <span className="font-semibold text-[var(--text-primary)]">VOLT-7</span>
            <div className="w-16 sm:w-24 h-1.5 rounded-full bg-[var(--bg-main)] overflow-hidden">
              <div
                className="h-full bg-[#38BDF8] transition-all duration-300"
                style={{ width: `${hp.striker}%` }}
              />
            </div>
          </div>

          <span className="text-[10px] font-bold text-[var(--tone-lime)]">VS</span>

          <div className="flex items-center gap-2">
            <div className="w-16 sm:w-24 h-1.5 rounded-full bg-[var(--bg-main)] overflow-hidden">
              <div
                className="h-full bg-[#F87171] transition-all duration-300 ml-auto"
                style={{ width: `${hp.titan}%` }}
              />
            </div>
            <span className="font-semibold text-[var(--text-primary)]">PYRO-X</span>
            <span className="h-2 w-2 rounded-full bg-[#F87171]" />
          </div>
        </div>
      </div>
    </div>
  );
};
