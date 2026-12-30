import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  AttachmentPoint,
  CHASSIS_ATTACHMENT_POINTS,
  COMPONENT_MAP,
  ComponentDefinition,
  PlacedComponent,
  RobotAppearance,
} from '@doombot/shared';
import { createProceduralTextureSet, ProceduralTextureSet } from '../game/robot3dMaterials';
import {
  buildCoolingFanAssembly,
  buildSuspensionAssembly,
  createBeveledHullGeometry,
} from '../game/robot3dBuilder';
import { useUiStore } from '../store/uiStore';

interface Robot3DViewportProps {
  chassisType: string;
  components: PlacedComponent[];
  appearance: RobotAppearance;
  selectedInstanceId?: string | null;
  draggingComp?: ComponentDefinition | null;
  interactive?: boolean;
  autoRotate?: boolean;
  lockCamera?: boolean;
  cameraView?: 'iso' | 'top' | 'front' | 'side' | 'hero';
  lightIntensity?: number; // 0.3 to 2.2
  showGrid?: boolean;
  showEdges?: boolean;
  showCones?: boolean;
  explodedView?: boolean;
  poweredOn?: boolean;
  globalScale?: number;
  enableShadows?: boolean;
  lightweight?: boolean;
  preserveDrawingBuffer?: boolean;
  onSelectComponent?: (instanceId: string | null) => void;
  onSelectSlot?: (slot: AttachmentPoint) => void;
  onDropOnCanvas?: (slot: AttachmentPoint) => void;
  forceTheme?: 'light' | 'dark';
  className?: string;
}

const SCALE = 0.032; // maps workshop coords (-100..100) to Three.js world (~ -3.2..3.2)

function disposeObject(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).geometry) {
      (child as THREE.Mesh).geometry.dispose();
    }
    const mat = (child as THREE.Mesh).material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  });
}

function addHexBolts(
  parent: THREE.Object3D,
  positions: [number, number, number][],
  mat: THREE.Material,
  radius = 0.045,
  height = 0.04
) {
  const geo = new THREE.CylinderGeometry(radius, radius, height, 6);
  for (const [x, y, z] of positions) {
    const bolt = new THREE.Mesh(geo, mat);
    bolt.position.set(x, y, z);
    parent.add(bolt);
  }
}

export const Robot3DViewport: React.FC<Robot3DViewportProps> = ({
  chassisType,
  components,
  appearance,
  selectedInstanceId,
  draggingComp,
  interactive = false,
  autoRotate = false,
  lockCamera = false,
  cameraView = 'iso',
  lightIntensity = 1.4,
  showGrid = true,
  showEdges = true,
  showCones = true,
  explodedView = false,
  poweredOn = true,
  globalScale = 1,
  enableShadows = true,
  lightweight = false,
  preserveDrawingBuffer = false,
  onSelectComponent,
  onSelectSlot,
  onDropOnCanvas,
  forceTheme,
  className = '',
}) => {
  const globalTheme = useUiStore((s) => s.theme);
  const effectiveTheme = forceTheme ?? globalTheme;
  const isLightMode = effectiveTheme === 'light';

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const workbenchFloorRef = useRef<THREE.Mesh | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const lightGridRef = useRef<THREE.GridHelper | null>(null);
  const shadowFloorRef = useRef<THREE.Mesh | null>(null);
  const robotGroupRef = useRef<THREE.Group | null>(null);
  const slotsGroupRef = useRef<THREE.Group | null>(null);
  const texturesRef = useRef<ProceduralTextureSet | null>(null);

  // Animated sub-assemblies
  const pulseRingRef = useRef<THREE.Mesh | null>(null);
  const lidarTurretRef = useRef<THREE.Object3D | null>(null);
  const scanBeamRef = useRef<THREE.Mesh | null>(null);
  const wheelSpinRefs = useRef<THREE.Object3D[]>([]);
  const fanSpinRefs = useRef<THREE.Object3D[]>([]);
  const apexFloatRefs = useRef<Array<{ obj: THREE.Object3D; baseY: number; amp: number; speed: number; phase: number }>>([]);
  const apexGyroRefs = useRef<Array<{ obj: THREE.Object3D; rx: number; ry: number; rz: number }>>([]);
  const apexPulseMats = useRef<Array<{ mat: THREE.MeshStandardMaterial; base: number; amp: number; speed: number; phase: number }>>([]);
  const apexJetRefs = useRef<Array<{ obj: THREE.Object3D; baseScaleY: number; phase: number }>>([]);
  const heroBaseDiskMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const heroInnerRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const heroAccentMatsRef = useRef<Array<{ color: THREE.Color }>>([]);
  const poweredOnRef = useRef(poweredOn);
  poweredOnRef.current = poweredOn;

  const clickableMeshesRef = useRef<THREE.Object3D[]>([]);
  const slotMeshesRef = useRef<THREE.Mesh[]>([]);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);

  const callbacksRef = useRef({ onSelectComponent, onSelectSlot, onDropOnCanvas });
  callbacksRef.current = { onSelectComponent, onSelectSlot, onDropOnCanvas };

  const draggingCompRef = useRef(draggingComp);
  draggingCompRef.current = draggingComp;

  // 1. Initialize Three.js WebGL scene with studio HDR reflections & ESD workbench
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(isLightMode ? 0xf8fafc : 0x08080a, isLightMode ? 0.008 : 0.026);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(4.9, 3.7, 5.2);
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable on this device or browser.');
      return;
    }
    setWebglError(null);
    rendererRef.current = renderer;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, lightweight ? 1.15 : enableShadows ? 1.5 : 1.25));
    renderer.shadowMap.enabled = enableShadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isLightMode ? 1.32 : 1.08;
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

    // Real studio IBL reflections (RoomEnvironment) — skipped for lightweight preview cards to avoid slow HDR convolution
    let envRT: THREE.WebGLRenderTarget | null = null;
    if (!lightweight) {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      roomEnv.dispose();
      pmremGenerator.dispose();
    }

    const textures = createProceduralTextureSet();
    texturesRef.current = textures;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.4;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.target.set(0, 0.55, 0);
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.1;
    controlsRef.current = controls;

    // 3-Point Robotics Lab Studio Lighting (boosted in lightweight mode to compensate for skipped HDR PMREM)
    const hemiLight = new THREE.HemisphereLight(
      0xffffff,
      isLightMode ? 0xe2e8f0 : lightweight ? 0x64748b : 0x08080a,
      isLightMode ? 1.55 : lightweight ? 1.95 : 0.45
    );
    scene.add(hemiLight);
    hemiLightRef.current = hemiLight;

    const keyLight = new THREE.DirectionalLight(
      0xfff7ed,
      isLightMode ? lightIntensity * 1.35 : lightweight ? lightIntensity * 1.85 : lightIntensity
    );
    keyLight.position.set(5.5, 9.5, 5.5);
    keyLight.castShadow = enableShadows;
    if (enableShadows) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 26;
      const d = 5.5;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight(
      isLightMode ? 0xe0f2fe : lightweight ? 0xdbeafe : 0x60a5fa,
      isLightMode ? 1.35 : lightweight ? 1.65 : 1.05
    );
    rimLight.position.set(-6.5, 4.5, -5.5);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    const fillLight = new THREE.DirectionalLight(
      isLightMode ? 0xffffff : lightweight ? 0xf1f5f9 : 0x648cff,
      isLightMode ? 0.95 : lightweight ? 1.45 : 0.42
    );
    fillLight.position.set(0, 3.2, 6.5);
    scene.add(fillLight);
    fillLightRef.current = fillLight;

    // Anti-static ESD Workbench Mat & calibration disc
    const matMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({
        map: isLightMode ? textures.workbenchMatLightMap : textures.workbenchMatMap,
        roughness: isLightMode ? 0.88 : 0.78,
        metalness: isLightMode ? 0.05 : 0.15,
      })
    );
    matMesh.rotation.x = -Math.PI / 2;
    matMesh.position.y = -0.002;
    matMesh.receiveShadow = true;
    matMesh.visible = showGrid;
    scene.add(matMesh);
    workbenchFloorRef.current = matMesh;

    // Subtle outer grid lines when mat is toggled off or overlaid (Dark + Light pairs)
    const grid = new THREE.GridHelper(24, 30, 0x222228, 0x131317);
    grid.position.y = 0.002;
    grid.visible = showGrid && !isLightMode;
    scene.add(grid);
    gridRef.current = grid;

    const lightGrid = new THREE.GridHelper(24, 30, 0x94a3b8, 0xcbd5e1);
    lightGrid.position.y = 0.002;
    lightGrid.visible = showGrid && isLightMode;
    scene.add(lightGrid);
    lightGridRef.current = lightGrid;

    // Shadow catcher even if grid hidden
    const shadowFloor = new THREE.Mesh(
      new THREE.CircleGeometry(8, 48),
      new THREE.ShadowMaterial({ opacity: isLightMode ? 0.22 : 0.42 })
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = 0.001;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);
    shadowFloorRef.current = shadowFloor;

    // Center axis hairlines & Forward indicator arrow (-Z is forward) — hidden in hero showroom view
    const isHeroView = cameraView === 'hero';
    const xAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-8, 0.01, 0),
      new THREE.Vector3(8, 0.01, 0),
    ]);
    const xAxisLine = new THREE.Line(xAxisGeo, new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.28 }));
    xAxisLine.visible = !isHeroView;
    scene.add(xAxisLine);

    const zAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.01, -8),
      new THREE.Vector3(0, 0.01, 8),
    ]);
    const zAxisLine = new THREE.Line(zAxisGeo, new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.28 }));
    zAxisLine.visible = !isHeroView;
    scene.add(zAxisLine);

    const dirArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, 0.025, -2.7),
      0.85,
      0x648cff,
      0.24,
      0.16
    );
    dirArrow.visible = !isHeroView;
    scene.add(dirArrow);

    // Hero Showroom Turntable Pedestal + Spinning LED Ring + Scan Ring + Floating Dust Motes
    const heroPedestalGroup = new THREE.Group();
    const heroSpinRing = new THREE.Group();
    let heroScanRing: THREE.Mesh | null = null;
    let heroDustPoints: THREE.Points | null = null;
    const heroLedColorHex = appearance.ledColor || '#38BDF8';
    const heroAccentColor = new THREE.Color(heroLedColorHex);

    if (isHeroView) {
      const accentMats: Array<{ color: THREE.Color }> = [];
      // Brushed metallic pedestal disk (adapts cleanly to Dark / Light mode)
      const baseDiskMat = new THREE.MeshStandardMaterial({
        color: isLightMode ? 0xe2e8f0 : 0x111318,
        metalness: isLightMode ? 0.35 : 0.75,
        roughness: isLightMode ? 0.45 : 0.35,
      });
      heroBaseDiskMatRef.current = baseDiskMat;
      const baseDisk = new THREE.Mesh(
        new THREE.CylinderGeometry(3.05, 3.3, 0.14, 64),
        baseDiskMat
      );
      baseDisk.position.y = -0.08;
      baseDisk.receiveShadow = true;
      heroPedestalGroup.add(baseDisk);

      // Subtle inner trim ring
      const innerRingMat = new THREE.MeshBasicMaterial({
        color: isLightMode ? 0x0f172a : 0xffffff,
        transparent: true,
        opacity: isLightMode ? 0.18 : 0.12,
        side: THREE.DoubleSide,
      });
      heroInnerRingMatRef.current = innerRingMat;
      const innerRing = new THREE.Mesh(
        new THREE.RingGeometry(2.35, 2.4, 64),
        innerRingMat
      );
      innerRing.rotation.x = -Math.PI / 2;
      innerRing.position.y = 0.002;
      heroPedestalGroup.add(innerRing);

      // Glowing segmented outer ring that slowly spins
      const outerGlowMat = new THREE.MeshBasicMaterial({
        color: heroAccentColor.clone(),
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      accentMats.push(outerGlowMat);
      const outerGlowRing = new THREE.Mesh(
        new THREE.RingGeometry(2.88, 2.98, 64),
        outerGlowMat
      );
      outerGlowRing.rotation.x = -Math.PI / 2;
      outerGlowRing.position.y = 0.006;
      heroSpinRing.add(outerGlowRing);

      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const tickMat = new THREE.MeshBasicMaterial({
          color: heroAccentColor.clone(),
          transparent: true,
          opacity: i % 2 === 0 ? 0.8 : 0.35,
          side: THREE.DoubleSide,
        });
        accentMats.push(tickMat);
        const tick = new THREE.Mesh(
          new THREE.PlaneGeometry(0.18, 0.04),
          tickMat
        );
        tick.rotation.x = -Math.PI / 2;
        tick.rotation.z = -ang;
        tick.position.set(Math.cos(ang) * 2.66, 0.007, Math.sin(ang) * 2.66);
        heroSpinRing.add(tick);
      }
      heroPedestalGroup.add(heroSpinRing);

      // Rising vertical holographic scan ring
      const scanRingMat = new THREE.MeshBasicMaterial({
        color: heroAccentColor.clone(),
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      accentMats.push(scanRingMat);
      heroScanRing = new THREE.Mesh(
        new THREE.RingGeometry(2.15, 2.24, 48),
        scanRingMat
      );
      heroScanRing.rotation.x = -Math.PI / 2;
      heroScanRing.position.y = 0.05;
      heroPedestalGroup.add(heroScanRing);

      // Floating atmospheric dust motes inside the spotlight beam
      const dustCount = 48;
      const dustPositions = new Float32Array(dustCount * 3);
      for (let i = 0; i < dustCount; i++) {
        const r = 0.4 + Math.random() * 2.8;
        const a = Math.random() * Math.PI * 2;
        dustPositions[i * 3] = Math.cos(a) * r;
        dustPositions[i * 3 + 1] = 0.2 + Math.random() * 2.8;
        dustPositions[i * 3 + 2] = Math.sin(a) * r;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
      const dustMat = new THREE.PointsMaterial({
        color: heroAccentColor.clone(),
        size: 0.045,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      accentMats.push(dustMat);
      heroDustPoints = new THREE.Points(dustGeo, dustMat);
      heroPedestalGroup.add(heroDustPoints);
      heroAccentMatsRef.current = accentMats;

      scene.add(heroPedestalGroup);
    }

    const robotGroup = new THREE.Group();
    scene.add(robotGroup);
    robotGroupRef.current = robotGroup;

    const slotsGroup = new THREE.Group();
    scene.add(slotsGroup);
    slotsGroupRef.current = slotsGroup;

    // Raycasting click handler
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const slotHits = raycaster.intersectObjects(slotMeshesRef.current, false);
      if (slotHits.length > 0) {
        const slot = slotHits[0].object.userData.slot as AttachmentPoint | undefined;
        if (slot) {
          callbacksRef.current.onSelectSlot?.(slot);
          return;
        }
      }

      const compHits = raycaster.intersectObjects(clickableMeshesRef.current, true);
      if (compHits.length > 0) {
        let obj: THREE.Object3D | null = compHits[0].object;
        while (obj && !obj.userData.instanceId) obj = obj.parent;
        if (obj?.userData.instanceId) {
          callbacksRef.current.onSelectComponent?.(obj.userData.instanceId);
          return;
        }
      }
      callbacksRef.current.onSelectComponent?.(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 600;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let isVisible = true;
    let renderedFirstFrame = false;
    const visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
      },
      { rootMargin: '140px' }
    );
    visibilityObserver.observe(container);

    let animId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (contextLost) return;
      if (!isVisible && renderedFirstFrame) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const active = poweredOnRef.current;

      if (active) {
        if (lidarTurretRef.current) {
          lidarTurretRef.current.rotation.y += dt * 3.2;
        }
        if (scanBeamRef.current) {
          scanBeamRef.current.rotation.y += dt * 3.2;
        }
        for (const wObj of wheelSpinRefs.current) {
          wObj.rotation.x -= dt * 1.6;
        }
        for (const fanObj of fanSpinRefs.current) {
          fanObj.rotation.y += dt * 8.5;
        }
        // Apex Parts multi-axis gyro spin, levitation, glowing plasma pulse, and jet flicker
        for (const fl of apexFloatRefs.current) {
          fl.obj.position.y = fl.baseY + Math.sin(t * fl.speed + fl.phase) * fl.amp;
        }
        for (const g of apexGyroRefs.current) {
          g.obj.rotation.x += dt * g.rx;
          g.obj.rotation.y += dt * g.ry;
          g.obj.rotation.z += dt * g.rz;
        }
        for (const pm of apexPulseMats.current) {
          pm.mat.emissiveIntensity = pm.base + Math.sin(t * pm.speed + pm.phase) * pm.amp;
        }
        for (const jet of apexJetRefs.current) {
          const flick = 0.88 + Math.sin(t * 28 + jet.phase) * 0.22 + Math.cos(t * 17 + jet.phase) * 0.08;
          jet.obj.scale.y = jet.baseScaleY * flick;
        }
        if (pulseRingRef.current) {
          const s = 1 + ((t * 0.65) % 1) * 1.45;
          pulseRingRef.current.scale.set(s, s, 1);
          const mat = pulseRingRef.current.material as THREE.MeshBasicMaterial;
          mat.opacity = Math.max(0, 0.42 * (1 - ((t * 0.65) % 1)));
        }
        // Hero Showroom turntable ring spin, rising scan beam & floating dust motes
        if (isHeroView) {
          heroSpinRing.rotation.y += dt * 0.35;
          if (heroScanRing) {
            const cycle = (t * 0.26) % 1;
            heroScanRing.position.y = 0.04 + cycle * 2.15;
            const sMat = heroScanRing.material as THREE.MeshBasicMaterial;
            sMat.opacity = Math.sin(cycle * Math.PI) * 0.28;
            const rs = 0.85 + Math.sin(cycle * Math.PI) * 0.18;
            heroScanRing.scale.set(rs, rs, 1);
          }
          if (heroDustPoints) {
            const pos = heroDustPoints.geometry.attributes.position as THREE.BufferAttribute;
            for (let i = 0; i < pos.count; i++) {
              let py = pos.getY(i) + dt * (0.14 + (i % 5) * 0.03);
              if (py > 3.1) py = 0.15;
              pos.setY(i, py);
            }
            pos.needsUpdate = true;
            heroDustPoints.rotation.y += dt * 0.06;
          }
        }
      }

      if (targetCamPosRef.current) {
        const alpha = 1 - Math.exp(-9 * dt);
        camera.position.lerp(targetCamPosRef.current, alpha);
        if (camera.position.distanceTo(targetCamPosRef.current) < 0.04) {
          camera.position.copy(targetCamPosRef.current);
          targetCamPosRef.current = null;
        }
      }
      controls.update();
      renderer.render(scene, camera);
      renderedFirstFrame = true;
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      visibilityObserver.disconnect();
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      envRT?.dispose();
      textures.dispose();
      heroBaseDiskMatRef.current = null;
      heroInnerRingMatRef.current = null;
      heroAccentMatsRef.current = [];
      disposeObject(scene);
      renderer.dispose();
      rendererRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = lockCamera ? false : autoRotate;
      controlsRef.current.enabled = !lockCamera;
      controlsRef.current.enableDamping = !lockCamera;
    }
  }, [autoRotate, lockCamera]);

  useEffect(() => {
    if (keyLightRef.current) {
      keyLightRef.current.intensity = isLightMode
        ? lightIntensity * 1.35
        : lightweight
          ? lightIntensity * 1.85
          : lightIntensity;
    }
  }, [lightIntensity, isLightMode, lightweight]);

  useEffect(() => {
    if (gridRef.current) gridRef.current.visible = showGrid && !isLightMode;
    if (lightGridRef.current) lightGridRef.current.visible = showGrid && isLightMode;
    if (workbenchFloorRef.current) workbenchFloorRef.current.visible = showGrid;
  }, [showGrid, isLightMode]);

  // Keep Hero Showroom pedestal & accent ring live-synced with robot LED color and theme
  useEffect(() => {
    if (heroBaseDiskMatRef.current) {
      heroBaseDiskMatRef.current.color.setHex(isLightMode ? 0xe2e8f0 : 0x111318);
      heroBaseDiskMatRef.current.metalness = isLightMode ? 0.35 : 0.75;
      heroBaseDiskMatRef.current.roughness = isLightMode ? 0.45 : 0.35;
      heroBaseDiskMatRef.current.needsUpdate = true;
    }
    if (heroInnerRingMatRef.current) {
      heroInnerRingMatRef.current.color.setHex(isLightMode ? 0x0f172a : 0xffffff);
      heroInnerRingMatRef.current.opacity = isLightMode ? 0.18 : 0.12;
      heroInnerRingMatRef.current.needsUpdate = true;
    }
    if (heroAccentMatsRef.current.length > 0) {
      const nextHex = isLightMode
        ? (() => {
            const raw = (appearance.ledColor || '').trim().toLowerCase();
            if (!raw || raw === '#f4f4f5' || raw === '#ffffff' || raw === '#fbbf24' || raw === '#4ade80' || raw === '#6ce99e' || raw === '#60a5fa') {
              return '#1D4ED8';
            }
            return appearance.ledColor || '#1D4ED8';
          })()
        : appearance.ledColor || '#38BDF8';
      for (const m of heroAccentMatsRef.current) {
        m.color.set(nextHex);
      }
    }
  }, [appearance.ledColor, isLightMode]);

  useEffect(() => {
    const scene = sceneRef.current;
    const textures = texturesRef.current;
    if (scene) {
      scene.fog = new THREE.FogExp2(isLightMode ? 0xf8fafc : 0x08080a, isLightMode ? 0.008 : 0.026);
    }
    if (rendererRef.current) {
      rendererRef.current.toneMappingExposure = isLightMode ? 1.32 : lightweight ? 1.38 : 1.08;
    }
    if (workbenchFloorRef.current && textures) {
      const mat = workbenchFloorRef.current.material as THREE.MeshStandardMaterial;
      mat.map = isLightMode ? textures.workbenchMatLightMap : textures.workbenchMatMap;
      mat.roughness = isLightMode ? 0.88 : 0.78;
      mat.metalness = isLightMode ? 0.05 : 0.15;
      mat.needsUpdate = true;
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = isLightMode ? 1.55 : lightweight ? 1.95 : 0.45;
      hemiLightRef.current.groundColor.setHex(
        isLightMode ? 0xe2e8f0 : lightweight ? 0x64748b : 0x08080a
      );
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.setHex(
        isLightMode ? 0xe0f2fe : lightweight ? 0xdbeafe : 0x60a5fa
      );
      rimLightRef.current.intensity = isLightMode ? 1.35 : lightweight ? 1.65 : 1.05;
    }
    if (fillLightRef.current) {
      fillLightRef.current.color.setHex(
        isLightMode ? 0xffffff : lightweight ? 0xf1f5f9 : 0x648cff
      );
      fillLightRef.current.intensity = isLightMode ? 0.95 : lightweight ? 1.45 : 0.42;
      fillLightRef.current.position.set(
        0,
        isLightMode || lightweight ? 3.2 : 2.5,
        isLightMode || lightweight ? 6.5 : -7
      );
    }
    if (shadowFloorRef.current) {
      (shadowFloorRef.current.material as THREE.ShadowMaterial).opacity = isLightMode ? 0.22 : 0.42;
    }
  }, [isLightMode]);

  useEffect(() => {
    if (robotGroupRef.current) robotGroupRef.current.scale.setScalar(globalScale);
    if (slotsGroupRef.current) slotsGroupRef.current.scale.setScalar(globalScale);
  }, [globalScale]);

  useEffect(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (cameraView === 'top') targetCamPosRef.current = new THREE.Vector3(0, 7.6, 0.01);
    else if (cameraView === 'front') targetCamPosRef.current = new THREE.Vector3(0, 1.8, -6.2);
    else if (cameraView === 'side') targetCamPosRef.current = new THREE.Vector3(6.2, 2.0, 0);
    else if (cameraView === 'hero') {
      // Heroic lower-angle front-3/4 view grounded cleanly inside the GridScan room floor
      const heroPos = new THREE.Vector3(4.65, 2.35, -7.2);
      cam.position.copy(heroPos);
      targetCamPosRef.current = null;
      ctrl.target.set(0, 0.72, 0);
      ctrl.update();
      return;
    } else targetCamPosRef.current = new THREE.Vector3(4.9, 3.7, 5.2);
    ctrl.target.set(0, 0.55, 0);
    ctrl.update();
  }, [cameraView]);

  // 2. Rebuild realistic mechanical 3D Robot Assembly
  useEffect(() => {
    const group = robotGroupRef.current;
    const slotsGroup = slotsGroupRef.current;
    const textures = texturesRef.current;
    if (!group || !slotsGroup || !textures) return;

    while (group.children.length) {
      const c = group.children[0];
      group.remove(c);
      disposeObject(c);
    }
    while (slotsGroup.children.length) {
      const c = slotsGroup.children[0];
      slotsGroup.remove(c);
      disposeObject(c);
    }
    clickableMeshesRef.current = [];
    slotMeshesRef.current = [];
    wheelSpinRefs.current = [];
    fanSpinRefs.current = [];
    apexFloatRefs.current = [];
    apexGyroRefs.current = [];
    apexPulseMats.current = [];
    apexJetRefs.current = [];
    lidarTurretRef.current = null;
    scanBeamRef.current = null;
    pulseRingRef.current = null;

    const primary = new THREE.Color(appearance?.primaryColor || '#D4D4D8');
    const secondary = new THREE.Color(appearance?.secondaryColor || '#27272A');
    const led = new THREE.Color(appearance?.ledColor || '#F4F4F5');
    const skin = appearance?.skin || 'matte_carbon';

    const primaryMat = new THREE.MeshPhysicalMaterial({
      color: skin === 'hazard_stripe' || skin === 'cyber_grid' ? 0xffffff : primary,
      map: skin === 'hazard_stripe' ? textures.hazardMap : skin === 'cyber_grid' ? textures.cyberMap : null,
      normalMap: textures.panelNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      bumpMap: skin === 'brushed_titanium' ? textures.brushedBump : textures.carbonBump,
      bumpScale: skin === 'brushed_titanium' ? 0.012 : 0.018,
      roughnessMap: textures.armorRoughness,
      roughness: skin === 'brushed_titanium' ? 0.3 : skin === 'stealth_alloy' ? 0.62 : 0.42,
      metalness: isLightMode
        ? skin === 'brushed_titanium'
          ? 0.55
          : 0.32
        : skin === 'brushed_titanium'
          ? 0.85
          : 0.56,
      clearcoat: skin === 'matte_carbon' ? 0.3 : 0.14,
      clearcoatRoughness: 0.35,
      envMapIntensity: isLightMode ? 1.55 : 1.25,
    });

    const secondaryMat = new THREE.MeshStandardMaterial({
      color: secondary,
      normalMap: textures.panelNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      bumpMap: textures.brushedBump,
      bumpScale: 0.008,
      roughnessMap: textures.armorRoughness,
      roughness: isLightMode ? 0.46 : 0.38,
      metalness: isLightMode ? 0.36 : 0.7,
      envMapIntensity: isLightMode ? 1.45 : 1.15,
    });

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      bumpMap: textures.brushedBump,
      bumpScale: 0.006,
      roughness: 0.24,
      metalness: 0.92,
      envMapIntensity: 1.25,
    });

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.3,
      metalness: 0.85,
    });

    const copperMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.35,
      metalness: 0.88,
    });

    const pcbMat = new THREE.MeshStandardMaterial({
      color: 0x064e3b,
      roughness: 0.45,
      metalness: 0.25,
    });

    const darkRubberMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      normalMap: textures.tireNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      bumpMap: textures.tireBump,
      bumpScale: 0.03,
      roughness: 0.84,
      metalness: 0.1,
    });

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.08,
      metalness: 0.1,
      transmission: 0.55,
      transparent: true,
      opacity: 0.78,
      clearcoat: 1.0,
    });

    const ledMat = new THREE.MeshStandardMaterial({
      color: led,
      emissive: led,
      emissiveIntensity: poweredOn ? 1.85 : 0.2,
      roughness: 0.18,
    });

    const redWireMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
    const blackWireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.65 });

    const edgeMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.22 });
    const addCadEdges = (mesh: THREE.Mesh) => {
      if (!showEdges) return;
      const edges = new THREE.EdgesGeometry(mesh.geometry, 24);
      mesh.add(new THREE.LineSegments(edges, edgeMat));
    };

    // Chassis dimensions
    const chassisDef = COMPONENT_MAP[chassisType] || COMPONENT_MAP['body_basic'];
    const cw = chassisDef.width * SCALE;
    const cl = chassisDef.height * SCALE;
    const ch = chassisType === 'body_heavy' ? 0.78 : chassisType === 'body_racing' ? 0.44 : 0.58;
    const chassisY = 0.62;

    const bodyGroup = new THREE.Group();

    // Lower belly skid plate & beveled hull
    const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.92, 0.08, cl * 0.94), steelMat);
    skidPlate.position.y = -ch / 2 - 0.03;
    skidPlate.castShadow = true;
    bodyGroup.add(skidPlate);

    const mainHull = new THREE.Mesh(createBeveledHullGeometry(cw, ch, cl, chassisType), primaryMat);
    mainHull.castShadow = true;
    mainHull.receiveShadow = true;
    addCadEdges(mainHull);
    bodyGroup.add(mainHull);

    if (chassisType === 'body_apex_sovereign') {
      // Royal obsidian-gold winged dreadnought chassis
      const apexGold = new THREE.MeshStandardMaterial({
        color: 0xe8bc4a,
        emissive: 0x5a3d08,
        emissiveIntensity: 0.25,
        metalness: 0.88,
        roughness: 0.2,
      });
      const apexViolet = new THREE.MeshStandardMaterial({
        color: 0xd8b4fe,
        emissive: 0xa855f7,
        emissiveIntensity: 1.9,
      });
      [-1, 1].forEach((side) => {
        const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.42, ch * 0.92, cl * 0.68), secondaryMat);
        pauldron.position.set(side * (cw * 0.52), 0.14, -0.05);
        pauldron.rotation.z = side * -0.18;
        pauldron.castShadow = true;
        const pGold = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, cl * 0.72), apexGold);
        pGold.position.set(side * (cw * 0.52), ch * 0.48 + 0.14, -0.05);
        pGold.rotation.z = side * -0.18;
        const wingBlade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.05, 4), apexGold);
        wingBlade.position.set(side * (cw * 0.64), 0.58, 0.25);
        wingBlade.rotation.z = side * -0.62;
        wingBlade.castShadow = true;
        const sideStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, cl * 0.64), apexViolet);
        sideStrip.position.set(side * (cw * 0.72), 0.14, -0.05);
        bodyGroup.add(pauldron, pGold, wingBlade, sideStrip);
      });
      // Front glowing violet diamond core reactor + gold chevron frame
      const coreFrame = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), apexGold);
      coreFrame.position.set(0, 0.04, -cl * 0.52);
      coreFrame.scale.set(0.95, 0.95, 0.4);
      const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), apexViolet);
      coreGem.position.set(0, 0.04, -cl * 0.58);
      coreGem.scale.set(0.85, 0.85, 0.45);
      apexPulseMats.current.push({ mat: apexViolet, base: 1.9, amp: 0.75, speed: 4.5, phase: 0 });
      apexGyroRefs.current.push({ obj: coreGem, rx: 0, ry: 2.2, rz: 0.6 });
      // Rear golden crown spine fins
      [-0.4, 0, 0.4].forEach((fx, i) => {
        const fin = new THREE.Mesh(new THREE.ConeGeometry(0.12, i === 1 ? 0.78 : 0.56, 4), apexGold);
        fin.position.set(fx, ch * 0.5 + 0.3, cl * 0.42);
        fin.rotation.x = 0.35;
        bodyGroup.add(fin);
      });
      bodyGroup.add(coreFrame, coreGem);
    } else if (chassisType === 'body_void_phantom') {
      // Razor-sharp prismatic stealth hull with glowing violet halo wings
      const voidGold = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.88, roughness: 0.22 });
      const voidPlasma = new THREE.MeshStandardMaterial({
        color: 0xe879f9,
        emissive: 0xa855f7,
        emissiveIntensity: 2.0,
      });
      [-1, 1].forEach((side) => {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, cl * 0.58), secondaryMat);
        wing.position.set(side * (cw * 0.62), 0.12, 0.18);
        wing.rotation.y = side * -0.45;
        wing.rotation.z = side * 0.16;
        wing.castShadow = true;
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.04, 0.08), voidPlasma);
        edge.position.set(side * (cw * 0.62), 0.14, -0.08);
        edge.rotation.y = side * -0.45;
        edge.rotation.z = side * 0.16;
        const canard = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.62, 4), voidGold);
        canard.position.set(side * (cw * 0.44), 0.06, -cl * 0.42);
        canard.rotation.x = -Math.PI / 2;
        canard.rotation.z = side * -0.35;
        bodyGroup.add(wing, edge, canard);
      });
      const haloRing = new THREE.Mesh(new THREE.TorusGeometry(cw * 0.48, 0.035, 8, 32), voidPlasma);
      haloRing.rotation.x = Math.PI / 2;
      haloRing.position.set(0, ch * 0.5 + 0.18, 0.15);
      apexPulseMats.current.push({ mat: voidPlasma, base: 2.0, amp: 0.8, speed: 5.2, phase: 1.2 });
      apexFloatRefs.current.push({ obj: haloRing, baseY: ch * 0.5 + 0.18, amp: 0.08, speed: 3.1, phase: 0 });
      apexGyroRefs.current.push({ obj: haloRing, rx: 0, ry: 0, rz: 2.6 });
      bodyGroup.add(haloRing);
    } else if (chassisType === 'body_heavy' || chassisType === 'body_juggernaut') {
      [-1, 1].forEach((side) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, ch * 0.72, cl * 0.72), secondaryMat);
        rail.position.set(side * (cw * 0.5), 0, 0);
        rail.castShadow = true;
        addCadEdges(rail);
        bodyGroup.add(rail);
      });
    } else if (chassisType === 'body_spider') {
      for (let a = 0; a < 6; a++) {
        const ang = (a * Math.PI) / 3 + Math.PI / 6;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, cw * 0.44), secondaryMat);
        arm.position.set(Math.cos(ang) * cw * 0.45, -0.05, Math.sin(ang) * cw * 0.45);
        arm.rotation.y = -ang + Math.PI / 2;
        bodyGroup.add(arm);
      }
    } else if (chassisType === 'body_racing' || chassisType === 'body_lightweight' || chassisType === 'body_stealth') {
      const splitter = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.96, 0.05, 0.22), steelMat);
      splitter.position.set(0, -ch / 2 + 0.02, -cl * 0.5);
      bodyGroup.add(splitter);
    } else {
      [-1, 1].forEach((side) => {
        const tSlot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, cl * 0.92), steelMat);
        tSlot.position.set(side * (cw * 0.5), -0.05, 0);
        bodyGroup.add(tSlot);
      });
    }

    // Top Electronics Deck + Standoffs + Heatsink + Internal PCB
    const deckY = ch / 2 + (explodedView ? 0.42 : 0.08);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.74, 0.09, cl * 0.7), secondaryMat);
    deck.position.y = deckY;
    deck.castShadow = true;
    addCadEdges(deck);
    bodyGroup.add(deck);

    // 4 Brass Standoffs under deck
    const standoffGeo = new THREE.CylinderGeometry(0.04, 0.04, explodedView ? 0.42 : 0.1, 8);
    [
      [-cw * 0.3, -cl * 0.28],
      [cw * 0.3, -cl * 0.28],
      [-cw * 0.3, cl * 0.28],
      [cw * 0.3, cl * 0.28],
    ].forEach(([sx, sz]) => {
      const st = new THREE.Mesh(standoffGeo, brassMat);
      st.position.set(sx, ch / 2 + (explodedView ? 0.21 : 0.03), sz);
      bodyGroup.add(st);
    });

    // Exposed Microcontroller PCB & Aluminum Heatsink on top deck
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.44, 0.04, cl * 0.36), pcbMat);
    pcb.position.set(0, deckY + 0.06, 0.1);
    bodyGroup.add(pcb);

    // Heatsink fins + spinning turbine cooling fan
    const hsGroup = new THREE.Group();
    hsGroup.position.set(0, deckY + 0.1, 0.28);
    for (let f = -2; f <= 2; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.09, 0.022), steelMat);
      fin.position.z = f * 0.075;
      hsGroup.add(fin);
    }
    bodyGroup.add(hsGroup);

    const fan = buildCoolingFanAssembly(steelMat, darkRubberMat, copperMat, 0.24);
    fan.group.position.set(0, deckY + 0.08, -cl * 0.16);
    bodyGroup.add(fan.group);
    fanSpinRefs.current.push(fan.rotor);

    // Corner Hex Bolts on Deck
    addHexBolts(
      bodyGroup,
      [
        [-cw * 0.32, deckY + 0.055, -cl * 0.3],
        [cw * 0.32, deckY + 0.055, -cl * 0.3],
        [-cw * 0.32, deckY + 0.055, cl * 0.3],
        [cw * 0.32, deckY + 0.055, cl * 0.3],
      ],
      steelMat,
      0.038,
      0.03
    );

    // Power Cable Harnesses running from rear to core
    [-0.14, 0.14].forEach((wx, idx) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(wx, ch * 0.25, cl * 0.36),
        new THREE.Vector3(wx * 1.4, deckY + 0.12, cl * 0.18),
        new THREE.Vector3(wx * 0.6, deckY + 0.07, 0.05),
      ]);
      const cable = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 12, 0.025, 8, false),
        idx === 0 ? redWireMat : blackWireMat
      );
      bodyGroup.add(cable);
    });

    // Core Telemetry Status Ring
    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 10, 24), ledMat);
    coreRing.rotation.x = Math.PI / 2;
    coreRing.position.set(0, deckY + 0.06, -cl * 0.16);
    bodyGroup.add(coreRing);

    // Optical Module (Eyes) in recessed front bezel (-Z)
    const eyeStyle = appearance?.eyeStyle || 'visor';
    const eyeZ = -cl / 2 - 0.02;
    const eyeY = ch * 0.16;
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.66, 0.24, 0.08), darkRubberMat);
    bezel.position.set(0, eyeY, eyeZ + 0.01);
    bodyGroup.add(bezel);

    if (eyeStyle === 'visor') {
      const visor = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.56, 0.13, 0.06), ledMat);
      visor.position.set(0, eyeY, eyeZ - 0.02);
      bodyGroup.add(visor);
    } else if (eyeStyle === 'dual_optics' || eyeStyle === 'tactical') {
      [-0.36, 0.36].forEach((ox) => {
        const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.12, 16), steelMat);
        housing.rotation.x = Math.PI / 2;
        housing.position.set(ox, eyeY, eyeZ);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 16), ledMat);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(ox, eyeY, eyeZ - 0.01);
        bodyGroup.add(housing, lens);
      });
    } else if (eyeStyle === 'cyclops') {
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.1, 20), steelMat);
      housing.rotation.x = Math.PI / 2;
      housing.position.set(0, eyeY, eyeZ);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 16), ledMat);
      lens.position.set(0, eyeY, eyeZ - 0.03);
      bodyGroup.add(housing, lens);
    } else if (eyeStyle === 'matrix') {
      [-0.38, -0.13, 0.13, 0.38].forEach((ox) => {
        const dot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.06), ledMat);
        dot.position.set(ox, eyeY, eyeZ - 0.02);
        bodyGroup.add(dot);
      });
    }

    // Accessories (Mechanical detail)
    if (appearance?.accessory === 'antenna') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.08, 12), steelMat);
      base.position.set(cw * 0.3, deckY + 0.08, cl * 0.26);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.035, 0.92, 10), steelMat);
      rod.position.set(cw * 0.3, deckY + 0.54, cl * 0.26);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), ledMat);
      tip.position.set(cw * 0.3, deckY + 1.0, cl * 0.26);
      bodyGroup.add(base, rod, tip);
    } else if (appearance?.accessory === 'spoiler') {
      [-cw * 0.32, cw * 0.32].forEach((sx) => {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.14), steelMat);
        strut.position.set(sx, deckY + 0.18, cl * 0.38);
        bodyGroup.add(strut);
      });
      const wing = new THREE.Mesh(new THREE.BoxGeometry(cw * 1.08, 0.06, 0.36), secondaryMat);
      wing.position.set(0, deckY + 0.36, cl * 0.42);
      wing.rotation.x = 0.12;
      bodyGroup.add(wing);
    } else if (appearance?.accessory === 'roll_cage') {
      [-0.35, 0.35].forEach((rz) => {
        const bar = new THREE.Mesh(new THREE.TorusGeometry(cw * 0.42, 0.045, 10, 24, Math.PI), steelMat);
        bar.position.set(0, deckY, rz);
        bodyGroup.add(bar);
      });
    } else if (appearance?.accessory === 'beacon') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.12, 16), steelMat);
      base.position.set(0, deckY + 0.1, cl * 0.28);
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.16, 16), ledMat);
      dome.position.set(0, deckY + 0.22, cl * 0.28);
      bodyGroup.add(base, dome);
    }

    // Visual effects
    if (appearance?.visualEffect === 'scan_pulse') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.24, 48),
        new THREE.MeshBasicMaterial({ color: led, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      group.add(ring);
      pulseRingRef.current = ring;
    } else if (appearance?.visualEffect === 'thruster_trail') {
      [-0.36, 0.36].forEach((tx) => {
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.2, 16), steelMat);
        nozzle.rotation.x = Math.PI / 2;
        nozzle.position.set(tx, 0, cl / 2 + 0.1);
        const plume = new THREE.Mesh(
          new THREE.ConeGeometry(0.13, 0.55, 14),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: poweredOn ? 0.55 : 0.05 })
        );
        plume.rotation.x = Math.PI / 2;
        plume.position.set(tx, 0, cl / 2 + 0.45);
        bodyGroup.add(nozzle, plume);
      });
    }

    // Translucent 3D sensor cone + horizontal laser sweep when distance sensors are mounted
    const hasDistanceSensor =
      showCones &&
      components.some((c) =>
        ['sensor_ultrasonic', 'sensor_infrared', 'sensor_camera', 'sensor_radar_dish', 'sensor_thermal', 'sensor_laser_range', 'sensor_quantum_lidar', 'sensor_ballistic_cpu'].includes(
          c.componentId
        )
      );
    if (hasDistanceSensor) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.15, 2.9, 28, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: poweredOn ? 0.09 : 0.02,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      cone.rotation.x = -Math.PI / 2;
      cone.position.set(0, 0.05, -cl / 2 - 1.46);
      bodyGroup.add(cone);
    }

    bodyGroup.position.y = chassisY;
    group.add(bodyGroup);

    // Render Detailed Mechanical Components + Axles / Mounting Brackets
    const guideMat = new THREE.LineDashedMaterial({ color: 0x60a5fa, dashSize: 0.08, gapSize: 0.06, transparent: true, opacity: 0.65 });

    for (const placed of components) {
      const def = COMPONENT_MAP[placed.componentId];
      if (!def || def.category === 'body') continue;

      const compGroup = new THREE.Group();
      compGroup.userData.instanceId = placed.instanceId;
      const compColor = new THREE.Color(placed.colorOverride || def.defaultColor);
      const compMat = new THREE.MeshStandardMaterial({
        color: compColor,
        bumpMap: textures.brushedBump,
        bumpScale: 0.008,
        roughness: 0.36,
        metalness: 0.62,
      });

      const baseX = placed.x * SCALE;
      const baseZ = placed.y * SCALE;
      let baseY = chassisY;
      let explodeOffset = new THREE.Vector3(0, 0, 0);

      if (def.category === 'movement') {
        baseY = 0.46;
        const sideSign = baseX >= 0 ? 1 : -1;
        if (explodedView) explodeOffset.set(sideSign * 0.72, 0.12, 0);

        // Wishbone suspension arms & coilover strut connecting wheel to chassis
        if (def.id !== 'move_hover_thruster') {
          const innerLocalX = -sideSign * Math.max(0.24, Math.abs(baseX) - cw * 0.42);
          buildSuspensionAssembly(compGroup, 0, 0, innerLocalX, sideSign, steelMat, brassMat, darkRubberMat, 0);
        }

        if (def.id === 'move_hover_thruster') {
          // Ducted Fan Hover Pod
          const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.34, 24, 1, true), compMat);
          shroud.castShadow = true;
          const ringCap = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.055, 10, 24), steelMat);
          ringCap.rotation.x = Math.PI / 2;
          ringCap.position.y = 0.16;
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 14), darkRubberMat);
          const fanGroup = new THREE.Group();
          for (let b = 0; b < 5; b++) {
            const blade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.12), steelMat);
            blade.rotation.y = (b * Math.PI * 2) / 5;
            blade.rotation.x = 0.35;
            blade.position.set(Math.cos((b * Math.PI * 2) / 5) * 0.2, 0, Math.sin((b * Math.PI * 2) / 5) * 0.2);
            fanGroup.add(blade);
          }
          fanSpinRefs.current.push(fanGroup);
          const downGlow = new THREE.Mesh(
            new THREE.CylinderGeometry(0.38, 0.48, 0.28, 20),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: poweredOn ? 0.32 : 0.04 })
          );
          downGlow.position.y = -0.26;
          compGroup.add(shroud, ringCap, hub, fanGroup, downGlow);
        } else if (def.id === 'move_hydraulic_leg') {
          // Articulated Servo Leg with Hydraulic Piston
          const hip = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 16), compMat);
          hip.rotation.z = Math.PI / 2;
          hip.position.y = 0.22;
          const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.22), steelMat);
          thigh.position.set(sideSign * 0.12, 0.1, -0.14);
          thigh.rotation.x = 0.45;
          const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.46, 10), brassMat);
          piston.position.set(sideSign * 0.12, 0.02, 0.14);
          piston.rotation.x = -0.35;
          const shin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.18), compMat);
          shin.position.set(sideSign * 0.16, -0.18, 0);
          const foot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.56), darkRubberMat);
          foot.position.set(sideSign * 0.16, -0.4, 0);
          compGroup.add(hip, thigh, piston, shin, foot);
        } else if (def.id === 'move_maglev_skid') {
          const skidBody = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.48, 2.05), darkRubberMat);
          skidBody.castShadow = true;
          const magPlate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 1.8), compMat);
          magPlate.position.y = 0.08;
          compGroup.add(skidBody, magPlate);
          [-0.6, 0, 0.6].forEach((cz) => {
            const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.64, 14), copperMat);
            coil.rotation.z = Math.PI / 2;
            coil.position.set(0, -0.08, cz);
            compGroup.add(coil);
          });
        } else if (def.shape === 'track') {
          // Segmented Armored Tank Tread Assembly
          const trackBelt = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.64, 2.24), darkRubberMat);
          trackBelt.castShadow = true;
          addCadEdges(trackBelt);
          const armorSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 1.92), compMat);
          armorSkirt.position.y = 0.08;
          armorSkirt.castShadow = true;
          compGroup.add(trackBelt, armorSkirt);

          [-0.78, 0, 0.78].forEach((rz) => {
            const roadWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.64, 16), steelMat);
            roadWheel.rotation.z = Math.PI / 2;
            roadWheel.position.set(0, -0.08, rz);
            compGroup.add(roadWheel);
          });
        } else {
          // Wheel + Tire + Alloy Rim + Mecanum / Omni Rollers
          const spinGroup = new THREE.Group();
          const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.44, 24), darkRubberMat);
          tire.rotation.z = Math.PI / 2;
          tire.castShadow = true;
          const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.46, 12), compMat);
          rim.rotation.z = Math.PI / 2;
          const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 6), steelMat);
          hubCap.rotation.z = Math.PI / 2;
          spinGroup.add(tire, rim, hubCap);

          if (def.id === 'move_mecanum' || def.id === 'move_omni_drive') {
            const rollerCount = def.id === 'move_mecanum' ? 8 : 10;
            for (let r = 0; r < rollerCount; r++) {
              const ang = (r * Math.PI * 2) / rollerCount;
              const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.28, 8), steelMat);
              roller.position.set(0, Math.cos(ang) * 0.45, Math.sin(ang) * 0.45);
              roller.rotation.x = ang;
              if (def.id === 'move_mecanum') roller.rotation.z = Math.PI / 4;
              spinGroup.add(roller);
            }
          } else {
            for (let s = 0; s < 5; s++) {
              const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.055, 0.52), steelMat);
              spoke.rotation.x = (s * Math.PI) / 5;
              spinGroup.add(spoke);
            }
            for (let l = 0; l < 10; l++) {
              const la = (l * Math.PI * 2) / 10;
              const lug = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.045, 0.095), darkRubberMat);
              lug.position.set(0, Math.cos(la) * 0.46, Math.sin(la) * 0.46);
              lug.rotation.x = la;
              spinGroup.add(lug);
            }
          }

          wheelSpinRefs.current.push(spinGroup);
          compGroup.add(spinGroup);

          if (def.id === 'move_turbo_motor') {
            const motorCan = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.36, 18), copperMat);
            motorCan.rotation.z = Math.PI / 2;
            motorCan.position.x = -sideSign * 0.34;
            compGroup.add(motorCan);
          }
        }
      } else if (def.id === 'sensor_ultrasonic') {
        baseY = placed.slotId === 'slot_top' ? deckY + chassisY + 0.28 : chassisY + 0.08;
        if (explodedView) explodeOffset.set(0, 0.35, baseZ < 0 ? -0.45 : 0.45);
        const pcbBoard = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.38, 0.1), pcbMat);
        pcbBoard.castShadow = true;
        compGroup.add(pcbBoard);
        [-0.25, 0.25].forEach((ox) => {
          const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.22, 18), steelMat);
          barrel.rotation.x = Math.PI / 2;
          barrel.position.set(ox, 0, -0.12);
          const meshCore = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.23, 14), darkRubberMat);
          meshCore.rotation.x = Math.PI / 2;
          meshCore.position.set(ox, 0, -0.12);
          compGroup.add(barrel, meshCore);
        });
      } else if (def.id === 'sensor_camera') {
        baseY = chassisY + deckY + 0.18;
        if (explodedView) explodeOffset.set(0, 0.75, 0);
        const heatsinkBase = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.22, 20), steelMat);
        heatsinkBase.castShadow = true;
        const glassDome = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.26, 20), glassMat);
        glassDome.position.y = 0.22;

        const turret = new THREE.Group();
        const coreBlock = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.26), darkRubberMat);
        coreBlock.position.y = 0.22;
        const laserLens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 12), ledMat);
        laserLens.rotation.x = Math.PI / 2;
        laserLens.position.set(0, 0.22, -0.16);
        turret.add(coreBlock, laserLens);
        lidarTurretRef.current = turret;

        if (showCones && poweredOn) {
          const scanBeam = new THREE.Mesh(
            new THREE.RingGeometry(0.4, 2.2, 24, 1, -0.35, 0.7),
            new THREE.MeshBasicMaterial({
              color: 0x38bdf8,
              transparent: true,
              opacity: 0.16,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          scanBeam.rotation.x = -Math.PI / 2;
          scanBeam.position.y = 0.22;
          scanBeamRef.current = scanBeam;
          compGroup.add(scanBeam);
        }

        compGroup.add(heatsinkBase, glassDome, turret);
      } else if (def.id === 'sensor_radar_dish') {
        baseY = chassisY + deckY + 0.2;
        if (explodedView) explodeOffset.set(0, 0.72, 0);
        const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.24, 16), steelMat);
        const dishGroup = new THREE.Group();
        dishGroup.position.y = 0.2;
        const dish = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.38), compMat);
        dish.rotation.x = -Math.PI * 0.35;
        const feedHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.32, 8), brassMat);
        feedHorn.rotation.x = -Math.PI * 0.35;
        feedHorn.position.set(0, 0.12, -0.18);
        dishGroup.add(dish, feedHorn);
        lidarTurretRef.current = dishGroup;
        compGroup.add(pedestal, dishGroup);
      } else if (def.id === 'sensor_thermal' || def.id === 'sensor_laser_range') {
        baseY = placed.slotId === 'slot_top' ? deckY + chassisY + 0.26 : chassisY + 0.12;
        if (explodedView) explodeOffset.set(0, 0.38, baseZ < 0 ? -0.45 : 0.45);
        const housing = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.38, 0.42), compMat);
        housing.castShadow = true;
        addCadEdges(housing);
        compGroup.add(housing);
        [-0.24, 0.24].forEach((ox, idx) => {
          const lensRing = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.14, 16), steelMat);
          lensRing.rotation.x = Math.PI / 2;
          lensRing.position.set(ox, 0, -0.22);
          const optic = new THREE.Mesh(
            new THREE.CylinderGeometry(0.09, 0.09, 0.15, 16),
            def.id === 'sensor_laser_range' && idx === 0 ? ledMat : darkRubberMat
          );
          optic.rotation.x = Math.PI / 2;
          optic.position.set(ox, 0, -0.22);
          compGroup.add(lensRing, optic);
        });
      } else if (def.id === 'weapon_saw_blade') {
        baseY = chassisY - 0.04;
        if (explodedView) explodeOffset.set(0, 0.14, -0.65);
        const mountArm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.55), steelMat);
        mountArm.position.z = 0.2;
        const discGroup = new THREE.Group();
        discGroup.position.set(0, 0.02, -0.22);
        const bladeDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.07, 24), steelMat);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 14), compMat);
        discGroup.add(bladeDisc, hub);
        for (let t = 0; t < 8; t++) {
          const a = (t * Math.PI * 2) / 8;
          const tooth = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 0.08, 0.18),
            new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.7, roughness: 0.25 })
          );
          tooth.position.set(Math.cos(a) * 0.84, 0, Math.sin(a) * 0.84);
          tooth.rotation.y = a;
          discGroup.add(tooth);
        }
        fanSpinRefs.current.push(discGroup);
        compGroup.add(mountArm, discGroup);
      } else if (def.id === 'weapon_piston_ram' || def.id === 'add_hydraulic_ram') {
        baseY = chassisY - 0.06;
        if (explodedView) explodeOffset.set(0, 0.12, -0.65);
        const ramPlate = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.46, 0.26), steelMat);
        ramPlate.castShadow = true;
        addCadEdges(ramPlate);
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 6), compMat);
        spike.rotation.x = -Math.PI / 2;
        spike.position.z = -0.36;
        [-0.48, 0.48].forEach((px) => {
          const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 12), brassMat);
          cyl.rotation.x = Math.PI / 2;
          cyl.position.set(px, 0, 0.25);
          compGroup.add(cyl);
        });
        compGroup.add(ramPlate, spike);
      } else if (def.id === 'add_armor_plate' || def.id === 'sensor_touch' || def.id === 'add_plasma_shield') {
        baseY = chassisY - 0.08;
        if (explodedView) explodeOffset.set(0, 0.1, baseZ < 0 ? -0.55 : 0.55);
        const plow = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.44, 0.22), compMat);
        plow.rotation.x = -0.22;
        plow.castShadow = true;
        addCadEdges(plow);
        compGroup.add(plow);
        [-0.55, 0, 0.55].forEach((gx) => {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.3), steelMat);
          rib.position.set(gx, -0.02, 0.08);
          compGroup.add(rib);
        });
        addHexBolts(
          compGroup,
          [
            [-0.7, 0.12, -0.12],
            [0.7, 0.12, -0.12],
          ],
          steelMat,
          0.04,
          0.03
        );
      } else if (def.id === 'add_solar_array') {
        baseY = chassisY + deckY + 0.22;
        if (explodedView) explodeOffset.set(0, 0.6, 0);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.08, def.height * SCALE), steelMat);
        const cellPanel = new THREE.Mesh(
          new THREE.BoxGeometry(def.width * SCALE * 0.92, 0.09, def.height * SCALE * 0.88),
          new THREE.MeshPhysicalMaterial({ color: 0x1e3a8a, roughness: 0.12, metalness: 0.4, clearcoat: 1 })
        );
        cellPanel.position.y = 0.01;
        compGroup.add(frame, cellPanel);
      } else if (def.id === 'add_cooling_fan') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.22 : chassisY + 0.18;
        if (explodedView) explodeOffset.set(0, 0.55, 0);
        const housing = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.22, def.height * SCALE), darkRubberMat);
        compGroup.add(housing);
        [-0.32, 0.32].forEach((fx) => {
          const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 8, 18), steelMat);
          shroud.rotation.x = Math.PI / 2;
          shroud.position.set(fx, 0.12, 0);
          const impeller = new THREE.Group();
          impeller.position.set(fx, 0.11, 0);
          for (let b = 0; b < 4; b++) {
            const bl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.07), compMat);
            bl.rotation.y = (b * Math.PI) / 4;
            impeller.add(bl);
          }
          fanSpinRefs.current.push(impeller);
          compGroup.add(shroud, impeller);
        });
      } else if (def.id === 'add_nitro_thruster') {
        baseY = chassisY + 0.08;
        if (explodedView) explodeOffset.set(0, 0.2, 0.65);
        const manifold = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.32, 0.42), steelMat);
        compGroup.add(manifold);
        [-0.28, 0.28].forEach((nx) => {
          const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.34, 16), brassMat);
          nozzle.rotation.x = Math.PI / 2;
          nozzle.position.set(nx, 0, 0.32);
          const flame = new THREE.Mesh(
            new THREE.ConeGeometry(0.13, 0.55, 12),
            new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: poweredOn ? 0.72 : 0.05 })
          );
          flame.rotation.x = Math.PI / 2;
          flame.position.set(nx, 0, 0.72);
          compGroup.add(nozzle, flame);
        });
      } else if (def.id === 'add_emp_coil') {
        baseY = chassisY + deckY + 0.22;
        if (explodedView) explodeOffset.set(0, 0.65, 0);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.14, 18), darkRubberMat);
        const winding = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.45, 18), copperMat);
        winding.position.y = 0.28;
        const toroid = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 12, 24), steelMat);
        toroid.rotation.x = Math.PI / 2;
        toroid.position.y = 0.52;
        const spark = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: poweredOn ? 0.85 : 0.15 })
        );
        spark.position.y = 0.52;
        compGroup.add(base, winding, toroid, spark);
      } else if (def.id === 'add_supercap_bank') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.24 : chassisY + 0.18;
        if (explodedView) explodeOffset.set(0, 0.55, 0.35);
        const board = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.08, def.height * SCALE), pcbMat);
        compGroup.add(board);
        [
          [-0.36, -0.2],
          [0.36, -0.2],
          [-0.36, 0.2],
          [0.36, 0.2],
        ].forEach(([cx, cz]) => {
          const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.42, 16), compMat);
          cell.position.set(cx, 0.24, cz);
          const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 16), steelMat);
          capTop.position.set(cx, 0.46, cz);
          compGroup.add(cell, capTop);
        });
      } else if (def.id === 'add_led_bar') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.18 : chassisY + 0.16;
        if (explodedView) explodeOffset.set(0, 0.45, 0);
        const bezelBar = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.18, def.height * SCALE), darkRubberMat);
        compGroup.add(bezelBar);
        [-0.36, -0.18, 0, 0.18, 0.36].forEach((lx) => {
          const diode = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.14), ledMat);
          diode.position.set(lx, 0.08, 0);
          compGroup.add(diode);
        });
      } else if (def.id === 'add_battery_lipo') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.22 : chassisY + 0.16;
        if (explodedView) explodeOffset.set(0, 0.55, 0.35);
        const pack = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.32, def.height * SCALE), compMat);
        pack.castShadow = true;
        addCadEdges(pack);
        const xt60 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.16), brassMat);
        xt60.position.set(0.32, 0.05, -def.height * SCALE * 0.55);
        compGroup.add(pack, xt60);
      } else if (def.id === 'weapon_plasma_cannon') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.26 : chassisY + 0.12;
        if (explodedView) explodeOffset.set(0, 0.35, -0.45);
        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.32, 0.62), darkRubberMat);
        addCadEdges(housing);
        compGroup.add(housing);
        [-0.24, 0.24].forEach((bx) => {
          const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.82, 14), steelMat);
          barrel.rotation.x = Math.PI / 2;
          barrel.position.set(bx, 0.04, -0.52);
          const coil = new THREE.Mesh(
            new THREE.TorusGeometry(0.11, 0.028, 8, 16),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
          );
          coil.position.set(bx, 0.04, -0.78);
          compGroup.add(barrel, coil);
        });
      } else if (def.id === 'weapon_flamethrower') {
        baseY = chassisY + 0.08;
        if (explodedView) explodeOffset.set(0, 0.24, -0.5);
        const fuelPod = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.65, 14), copperMat);
        fuelPod.rotation.z = Math.PI / 2;
        fuelPod.position.set(0, 0.05, 0.14);
        compGroup.add(fuelPod);
        [-0.24, 0.24].forEach((fx) => {
          const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.075, 0.48, 12), steelMat);
          nozzle.rotation.x = Math.PI / 2;
          nozzle.position.set(fx, 0.02, -0.34);
          const pilot = new THREE.Mesh(
            new THREE.ConeGeometry(0.11, 0.34, 10),
            new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: poweredOn ? 0.8 : 0.1 })
          );
          pilot.rotation.x = -Math.PI / 2;
          pilot.position.set(fx, 0.02, -0.68);
          compGroup.add(nozzle, pilot);
        });
      } else if (def.id === 'weapon_railgun') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.28 : chassisY + 0.16;
        if (explodedView) explodeOffset.set(0, 0.5, -0.35);
        const breech = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.72), darkRubberMat);
        addCadEdges(breech);
        compGroup.add(breech);
        [-0.14, 0.14].forEach((rx) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 1.48), steelMat);
          rail.position.set(rx, 0.06, -0.82);
          compGroup.add(rail);
        });
        [-0.45, -0.8, -1.15].forEach((cz) => {
          const arcBar = new THREE.Mesh(
            new THREE.BoxGeometry(0.28, 0.05, 0.09),
            new THREE.MeshBasicMaterial({ color: 0xe879f9 })
          );
          arcBar.position.set(0, 0.06, cz);
          compGroup.add(arcBar);
        });
      } else if (def.id === 'weapon_missile_pod') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.32 : chassisY + 0.2;
        if (explodedView) explodeOffset.set(0, 0.55, 0);
        const podBox = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.46, 0.72), steelMat);
        addCadEdges(podBox);
        compGroup.add(podBox);
        [-0.34, 0, 0.34].forEach((mx) => {
          [-0.1, 0.1].forEach((my) => {
            const warhead = new THREE.Mesh(
              new THREE.ConeGeometry(0.09, 0.2, 10),
              new THREE.MeshStandardMaterial({ color: 0xfb7185, metalness: 0.4, roughness: 0.35 })
            );
            warhead.rotation.x = -Math.PI / 2;
            warhead.position.set(mx, my, -0.4);
            compGroup.add(warhead);
          });
        });
      } else if (def.id === 'weapon_pneumatic_hammer') {
        baseY = chassisY + deckY + 0.24;
        if (explodedView) explodeOffset.set(0, 0.65, -0.2);
        const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.22, 16), steelMat);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 1.3), brassMat);
        arm.position.set(0, 0.2, -0.45);
        const malletHead = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.44), compMat);
        malletHead.position.set(0, 0.24, -1.08);
        malletHead.castShadow = true;
        addCadEdges(malletHead);
        compGroup.add(pivot, arm, malletHead);
      } else if (def.id === 'weapon_arc_taser') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.24 : chassisY + 0.14;
        if (explodedView) explodeOffset.set(0, 0.4, -0.4);
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.28, 16), copperMat);
        compGroup.add(core);
        [-0.24, 0.24].forEach((tx) => {
          const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.72, 10), steelMat);
          prong.rotation.x = Math.PI / 2;
          prong.position.set(tx, 0.06, -0.42);
          const tip = new THREE.Mesh(
            new THREE.SphereGeometry(0.085, 10, 10),
            new THREE.MeshBasicMaterial({ color: 0x22d3ee })
          );
          tip.position.set(tx, 0.06, -0.78);
          compGroup.add(prong, tip);
        });
      } else if (def.id === 'add_gyro_fin') {
        baseY = chassisY + deckY + 0.2;
        if (explodedView) explodeOffset.set(0, 0.55, 0.45);
        const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.18, 20), compMat);
        const flywheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 16), brassMat);
        flywheel.position.y = 0.12;
        fanSpinRefs.current.push(flywheel);
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.52), steelMat);
        fin.position.set(0, 0.26, 0.1);
        compGroup.add(housing, flywheel, fin);
      } else if (def.id === 'move_quantum_treads') {
        baseY = 0.34;
        if (explodedView) explodeOffset.set(baseX < 0 ? -0.85 : 0.85, 0, 0);
        const obsidianT = new THREE.MeshStandardMaterial({ color: 0x1b1529, metalness: 0.65, roughness: 0.3 });
        const violetMat = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, emissive: 0xa855f7, emissiveIntensity: 1.9 });
        apexPulseMats.current.push({ mat: violetMat, base: 1.8, amp: 0.7, speed: 4.8, phase: baseX < 0 ? 0 : Math.PI });
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.52, 2.28), obsidianT);
        pod.castShadow = true;
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 2.42), brassMat);
        skirt.position.y = 0.24;
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 1.95), violetMat);
        strip.position.y = 0.14;
        [-0.86, -0.43, 0, 0.43, 0.86].forEach((wz) => {
          const wh = new THREE.Group();
          wh.position.set(0, -0.06, wz);
          const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.52, 12), darkRubberMat);
          tire.rotation.z = Math.PI / 2;
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 6, 12), brassMat);
          rim.rotation.y = Math.PI / 2;
          rim.position.x = baseX < 0 ? -0.25 : 0.25;
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.56, 8), violetMat);
          hub.rotation.z = Math.PI / 2;
          wh.add(tire, rim, hub);
          wheelSpinRefs.current.push(wh);
          compGroup.add(wh);
        });
        // Gold traction cleats along top & bottom runs
        for (let z = -0.96; z <= 0.96; z += 0.32) {
          const bCleat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.12), brassMat);
          bCleat.position.set(0, -0.3, z);
          const tCleat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.12), obsidianT);
          tCleat.position.set(0, 0.34, z);
          compGroup.add(bCleat, tCleat);
        }
        compGroup.add(pod, skirt, strip);
      } else if (def.id === 'move_warp_thrusters') {
        baseY = 0.42;
        if (explodedView) explodeOffset.set(baseX < 0 ? -0.8 : 0.8, 0.18, 0);
        const nacelle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 1.38), steelMat);
        const cyanGlow = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 1.8 });
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 1.44), brassMat);
        trim.position.y = 0.16;
        const jet = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.7, 10), cyanGlow);
        jet.rotation.x = Math.PI / 2;
        jet.position.set(0, 0, 0.96);
        apexJetRefs.current.push({ obj: jet, baseScaleY: 1, phase: baseX < 0 ? 0 : 1.7 });
        apexPulseMats.current.push({ mat: cyanGlow, base: 1.8, amp: 0.8, speed: 8.5, phase: baseX < 0 ? 0 : 1.1 });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 8, 16), cyanGlow);
        ring.position.set(0, 0, 0.68);
        apexGyroRefs.current.push({ obj: ring, rx: 0, ry: 0, rz: 6.2 });
        compGroup.add(nacelle, trim, jet, ring);
      } else if (def.id === 'sensor_quantum_eye') {
        baseY = chassisY + deckY + 0.34;
        if (explodedView) explodeOffset.set(0, 0.85, 0);
        const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.26, 12), brassMat);
        const orbGroup = new THREE.Group();
        orbGroup.position.y = 0.3;
        const violetMat = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, emissive: 0xa855f7, emissiveIntensity: 1.9 });
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 1), violetMat);
        const irisRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 8, 24), brassMat);
        irisRing.rotation.x = Math.PI / 3;
        orbGroup.add(core, irisRing);
        apexFloatRefs.current.push({ obj: orbGroup, baseY: 0.34, amp: 0.09, speed: 3.4, phase: 0.4 });
        apexGyroRefs.current.push({ obj: irisRing, rx: 2.4, ry: 3.6, rz: 1.2 });
        apexPulseMats.current.push({ mat: violetMat, base: 1.9, amp: 0.85, speed: 5.0, phase: 0.8 });
        compGroup.add(pedestal, orbGroup);
      } else if (def.id === 'sensor_chronos_lidar') {
        baseY = chassisY + deckY + 0.28;
        if (explodedView) explodeOffset.set(0, 0.78, 0);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.16, 16), darkRubberMat);
        const rotor = new THREE.Group();
        rotor.position.y = 0.22;
        const amberMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.6 });
        const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 8, 24), amberMat);
        ring1.rotation.x = Math.PI / 2;
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.26, 8), brassMat);
        rotor.add(ring1, core);
        lidarTurretRef.current = rotor;
        compGroup.add(base, rotor);
      } else if (def.id === 'weapon_singularity_cannon') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.42 : chassisY + 0.26;
        if (explodedView) explodeOffset.set(0, 0.52, -0.45);
        const obsMat = new THREE.MeshStandardMaterial({ color: 0x1b1529, metalness: 0.72, roughness: 0.28 });
        const violetMat = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, emissive: 0x9333ea, emissiveIntensity: 2.2 });
        const coreBlack = new THREE.MeshStandardMaterial({ color: 0x05030a, metalness: 0.2, roughness: 0.1 });
        const breech = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.42, 0.88), obsMat);
        breech.castShadow = true;
        const topGold = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.92), brassMat);
        topGold.position.y = 0.22;
        [-0.36, 0.36].forEach((px) => {
          const prong = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 1.52), obsMat);
          prong.position.set(px, 0.02, -0.92);
          prong.castShadow = true;
          const prongGold = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 1.54), brassMat);
          prongGold.position.set(px, 0.15, -0.92);
          const innerRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 1.38), violetMat);
          innerRail.position.set(px * 0.68, 0.02, -0.88);
          compGroup.add(prong, prongGold, innerRail);
        });
        const singCore = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 16), coreBlack);
        singCore.position.set(0, 0.02, -1.16);
        const eventHorizon = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 10, 24), violetMat);
        eventHorizon.position.set(0, 0.02, -1.16);
        const goldGyro = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.03, 8, 24), brassMat);
        goldGyro.position.set(0, 0.02, -1.16);
        goldGyro.rotation.x = Math.PI / 2.5;
        apexGyroRefs.current.push(
          { obj: eventHorizon, rx: 3.8, ry: 5.2, rz: 2.4 },
          { obj: goldGyro, rx: -2.2, ry: 3.4, rz: -4.1 }
        );
        apexPulseMats.current.push({ mat: violetMat, base: 2.1, amp: 0.9, speed: 6.2, phase: 0 });
        compGroup.add(breech, topGold, singCore, eventHorizon, goldGyro);
      } else if (def.id === 'weapon_nova_lance') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.32 : chassisY + 0.22;
        if (explodedView) explodeOffset.set(0, 0.45, -0.48);
        const goldGlow = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.8 });
        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.28, 0.7), steelMat);
        const spear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.65, 6), brassMat);
        spear.rotation.x = -Math.PI / 2;
        spear.position.set(0, 0, -1.12);
        const halo1 = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 16), goldGlow);
        halo1.position.set(0, 0, -0.62);
        const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 8, 16), goldGlow);
        halo2.position.set(0, 0, -1.04);
        apexGyroRefs.current.push(
          { obj: halo1, rx: 0, ry: 0, rz: 5.4 },
          { obj: halo2, rx: 0, ry: 0, rz: -7.2 }
        );
        apexPulseMats.current.push({ mat: goldGlow, base: 1.8, amp: 0.9, speed: 7.4, phase: 0.5 });
        compGroup.add(housing, spear, halo1, halo2);
      } else if (def.id === 'add_aegis_core') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.3 : chassisY + 0.22;
        if (explodedView) explodeOffset.set(0, 0.65, 0.25);
        const cyanGlow = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 1.7 });
        const hexFrame = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 6, 6), brassMat);
        hexFrame.rotation.x = Math.PI / 2;
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), cyanGlow);
        crystal.position.y = 0.14;
        apexGyroRefs.current.push(
          { obj: hexFrame, rx: 0, ry: 0, rz: 2.2 },
          { obj: crystal, rx: 0.8, ry: 3.1, rz: 0 }
        );
        apexFloatRefs.current.push({ obj: crystal, baseY: 0.18, amp: 0.08, speed: 3.2, phase: 0 });
        apexPulseMats.current.push({ mat: cyanGlow, base: 1.7, amp: 0.8, speed: 4.4, phase: 0 });
        compGroup.add(hexFrame, crystal);
      } else if (def.id === 'add_infinity_reactor') {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.34 : chassisY + 0.24;
        if (explodedView) explodeOffset.set(0, 0.72, 0.35);
        const amberGlow = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.9 });
        const violetGlow = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, emissive: 0xa855f7, emissiveIntensity: 1.8 });
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.14, 12), darkRubberMat);
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), amberGlow);
        core.position.y = 0.32;
        const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 8, 24), brassMat);
        r1.position.y = 0.32;
        r1.rotation.x = Math.PI / 3;
        const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 8, 24), violetGlow);
        r2.position.y = 0.32;
        r2.rotation.y = Math.PI / 3;
        apexGyroRefs.current.push(
          { obj: r1, rx: 2.8, ry: 3.4, rz: 1.1 },
          { obj: r2, rx: -3.2, ry: 2.1, rz: 4.2 }
        );
        apexPulseMats.current.push(
          { mat: amberGlow, base: 1.9, amp: 0.85, speed: 6.0, phase: 0 },
          { mat: violetGlow, base: 1.8, amp: 0.8, speed: 5.1, phase: Math.PI }
        );
        apexFloatRefs.current.push({ obj: core, baseY: 0.32, amp: 0.05, speed: 4.0, phase: 0 });
        compGroup.add(base, core, r1, r2);
      } else if (def.shape === 'dome') {
        baseY = chassisY + deckY + 0.2;
        if (explodedView) explodeOffset.set(0, 0.55, 0);
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.12, 16), steelMat);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), glassMat);
        dome.position.y = 0.1;
        const emitter = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), ledMat);
        emitter.position.y = 0.08;
        compGroup.add(collar, dome, emitter);
      } else {
        baseY = placed.slotId === 'slot_top' ? chassisY + deckY + 0.22 : chassisY + 0.16;
        if (explodedView) explodeOffset.set(0, 0.48, 0);
        const box = new THREE.Mesh(new THREE.BoxGeometry(def.width * SCALE, 0.3, def.height * SCALE), compMat);
        box.castShadow = true;
        addCadEdges(box);
        compGroup.add(box);
      }

      // Selection ring
      if (selectedInstanceId === placed.instanceId) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.55, 0.66, 28),
          new THREE.MeshBasicMaterial({ color: 0x60a5fa, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = -baseY + 0.05;
        compGroup.add(ring);
      }

      const slotTopItems = components.filter((c) => c.slotId === 'slot_top');
      let stackOffsetX = 0;
      let stackOffsetY = 0;
      let stackOffsetZ = 0;
      if (placed.slotId === 'slot_top' && slotTopItems.length > 1) {
        const idxInTop = slotTopItems.findIndex((c) => c.instanceId === placed.instanceId);
        if (def.id === 'sensor_radar_dish' || def.category === 'sensor') {
          // Mount radar/sensor cleanly behind & slightly elevated so missile pods fire forward unobstructed
          stackOffsetZ = 0.56;
          stackOffsetX = 0.34;
          stackOffsetY = 0.14;
        } else if (def.id === 'weapon_missile_pod' || def.category === 'weapon') {
          // Mount missile pod cleanly forward along the top deck
          stackOffsetZ = -0.34;
          stackOffsetX = -0.1;
        } else if (idxInTop >= 0) {
          stackOffsetZ = (idxInTop - (slotTopItems.length - 1) / 2) * 0.55;
        }
      }

      const finalX = baseX + stackOffsetX + explodeOffset.x;
      const finalY = baseY + stackOffsetY + explodeOffset.y;
      const finalZ = baseZ + stackOffsetZ + explodeOffset.z;

      if (explodedView && explodeOffset.lengthSq() > 0.001) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(baseX * 0.65, chassisY, baseZ * 0.65),
          new THREE.Vector3(finalX, finalY, finalZ),
        ]);
        const line = new THREE.Line(lineGeo, guideMat);
        line.computeLineDistances();
        group.add(line);
      }

      compGroup.position.set(finalX, finalY, finalZ);
      compGroup.rotation.y = (-placed.rotation * Math.PI) / 180;
      group.add(compGroup);
      clickableMeshesRef.current.push(compGroup);
    }

    // Interactive 3D attachment slot spheres
    if (interactive) {
      const points = CHASSIS_ATTACHMENT_POINTS[chassisType] || CHASSIS_ATTACHMENT_POINTS['body_basic'];
      for (const slot of points) {
        if (slot.slotType === 'core') continue;
        const isCompatible = draggingComp ? slot.acceptedCategories.includes(draggingComp.category) : false;
        const hasMounted = components.some((c) => c.slotId === slot.id);

        const sphereColor = isCompatible
          ? isLightMode
            ? 0x16a34a
            : 0xf4f4f5
          : hasMounted
            ? 0x2563eb
            : isLightMode
              ? 0x475569
              : 0x52525b;
        const radius = isCompatible ? 0.22 : 0.13;
        const mat = new THREE.MeshBasicMaterial({
          color: sphereColor,
          transparent: true,
          opacity: isCompatible ? 0.92 : hasMounted ? 0.35 : 0.45,
        });
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 14), mat);
        const sy =
          slot.slotType === 'top'
            ? chassisY + deckY + 0.36
            : slot.slotType.startsWith('wheel')
              ? 0.46
              : chassisY + 0.16;
        sphere.position.set(slot.x * SCALE, sy, slot.y * SCALE);
        sphere.userData.slot = slot;
        slotsGroup.add(sphere);
        slotMeshesRef.current.push(sphere);
      }
    }
  }, [
    chassisType,
    components,
    appearance,
    selectedInstanceId,
    draggingComp,
    interactive,
    showEdges,
    showCones,
    explodedView,
    poweredOn,
    isLightMode,
  ]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const comp = draggingCompRef.current;
    if (!comp || !mountRef.current || !cameraRef.current) return;

    const rect = mountRef.current.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, cameraRef.current);

    const hits = raycaster.intersectObjects(slotMeshesRef.current, false);
    if (hits.length > 0) {
      const slot = hits[0].object.userData.slot as AttachmentPoint | undefined;
      if (slot) {
        callbacksRef.current.onDropOnCanvas?.(slot);
        return;
      }
    }

    const points = CHASSIS_ATTACHMENT_POINTS[chassisType] || CHASSIS_ATTACHMENT_POINTS['body_basic'];
    const compatible = points.filter((s) => comp.acceptedSlots.includes(s.slotType));
    if (compatible.length > 0) {
      callbacksRef.current.onDropOnCanvas?.(compatible[0]);
    }
  };

  return (
    <div
      ref={mountRef}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className={`w-full h-full relative ${lockCamera ? 'pointer-events-none select-none' : 'cursor-grab active:cursor-grabbing'} ${className}`}
      aria-label="Interactive 3D Robot Viewport"
    >
      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs text-[var(--text-secondary)]">
          {webglError}
        </div>
      )}
    </div>
  );
};
