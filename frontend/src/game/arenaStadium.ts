import * as THREE from 'three';
import { ARENA_HEIGHT, ARENA_WIDTH, SPAWN_P1, SPAWN_P2 } from '@doombot/shared';
import { ARENA_SCALE, ARENA_THEME_PALETTES, ArenaTheme, toWorldX } from './arenaConfig';
import { createJumbotronTexture, JumbotronRenderOpts, ProceduralTextureSet } from './robot3dMaterials';

export interface ArenaStadiumHandle {
  ceilingGroup: THREE.Group;
  applyTheme: (theme: ArenaTheme, jumbotronOpts: Omit<JumbotronRenderOpts, 'accentCss'>) => void;
  updateJumbotron: (opts: Omit<JumbotronRenderOpts, 'accentCss'>) => void;
  stepAmbient: (dt: number, hitFlashBoost: number) => void;
  addContactShadow: (wx: number, wz: number, size: number, target?: THREE.Object3D) => void;
  dispose: () => void;
}

function makeVolumetricMat(hexColor: number, baseOpacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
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
        float fresnel = pow(max(abs(dot(normalize(vNormalView), normalize(vViewPos))), 0.0001), 2.4);
        float bottomFade = smoothstep(0.02, 0.52, vUv.y);
        float topFade = smoothstep(1.0, 0.88, vUv.y);
        float alpha = clamp(uOpacity * fresnel * bottomFade * topFade, 0.0, 1.0);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function makeForcefieldShader(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float scan = 0.5 + 0.5 * sin(vUv.y * 42.0 - uTime * 3.5);
        float grid = smoothstep(0.86, 0.96, sin(vUv.x * 55.0 + vUv.y * 14.0));
        float edge = pow(max(1.0 - abs(vUv.y - 0.5) * 2.0, 0.0001), 0.45);
        float alpha = clamp((0.14 + 0.14 * scan + 0.22 * grid) * edge, 0.0, 1.0);
        gl_FragColor = vec4(clamp(uColor * (1.1 + 0.35 * grid), 0.0, 4.0), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function makeAtmosphereLimbShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = pow(clamp(1.0 - dot(vNormal, vView), 0.0001, 1.0), 3.1);
        gl_FragColor = vec4(vec3(0.32, 0.68, 1.0) * 1.25, clamp(rim * 0.82, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
}

export function buildArenaStadium(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  initialTheme: ArenaTheme,
  initialJumbotron: Omit<JumbotronRenderOpts, 'accentCss'>
): ArenaStadiumHandle {
  let currentTheme = initialTheme;
  let pal = ARENA_THEME_PALETTES[initialTheme];
  let simTime = 0;

  const pitW = ARENA_WIDTH * ARENA_SCALE; // 33.75
  const pitD = ARENA_HEIGHT * ARENA_SCALE; // 19.5

  scene.background = new THREE.Color(pal.bg);
  const fog = new THREE.FogExp2(pal.bg, pal.fogDensity);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, 0.42);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(pal.keyColor, 1.9);
  keyLight.position.set(7.5, 22, 8.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -20;
  keyLight.shadow.camera.right = 20;
  keyLight.shadow.camera.top = 14;
  keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.035;
  scene.add(keyLight);

  const leftSpotLight = new THREE.SpotLight(pal.leftSpot, 26, 44, Math.PI / 4, 0.48);
  leftSpotLight.position.set(-14.0, 13.5, 0);
  const rightSpotLight = new THREE.SpotLight(pal.rightSpot, 26, 44, Math.PI / 4, 0.48);
  rightSpotLight.position.set(14.0, 13.5, 0);
  scene.add(leftSpotLight, rightSpotLight);

  // Shared Floor Mesh (swaps PBR albedo, bump, roughness per environment; MeshStandard avoids costly grazing clearcoat pass)
  const floorMat = new THREE.MeshStandardMaterial({
    color: pal.floorTint,
    map: textures.arenaFloorMap,
    bumpMap: textures.arenaFloorBump,
    bumpScale: 0.024,
    roughnessMap: textures.arenaFloorRoughness,
    roughness: 0.72,
    metalness: 0.72,
    envMapIntensity: 1.15,
  });
  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(pitW, 0.3, pitD), floorMat);
  floorMesh.position.y = -0.15;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  // Arena Floor Center Rings & Team Spawn Docks (staggered Y + depthWrite:false + polygonOffset to eliminate Z-fighting)
  const ringMat = new THREE.MeshBasicMaterial({
    color: pal.ringHex,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const centerOuterRing = new THREE.Mesh(new THREE.RingGeometry(3.45, 3.6, 56), ringMat);
  centerOuterRing.rotation.x = -Math.PI / 2;
  centerOuterRing.position.y = 0.018;

  const trimRingMat = new THREE.MeshBasicMaterial({
    color: pal.trimHex,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const centerInnerRing = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.35, 36), trimRingMat);
  centerInnerRing.rotation.x = -Math.PI / 2;
  centerInnerRing.position.y = 0.022;

  const midDivider = new THREE.Mesh(
    new THREE.PlaneGeometry(0.07, pitD - 1.0),
    new THREE.MeshBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  midDivider.rotation.x = -Math.PI / 2;
  midDivider.position.y = 0.014;
  const horizDivider = new THREE.Mesh(
    new THREE.PlaneGeometry(pitW - 1.4, 0.06),
    new THREE.MeshBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  horizDivider.rotation.x = -Math.PI / 2;
  horizDivider.position.y = 0.01;
  scene.add(centerOuterRing, centerInnerRing, midDivider, horizDivider);

  [
    { x: toWorldX(SPAWN_P1.x), col: 0xa3e635 },
    { x: toWorldX(SPAWN_P2.x), col: 0xf87171 },
  ].forEach(({ x, col }) => {
    const dockRing = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.2, 4),
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.56,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      })
    );
    dockRing.rotation.x = -Math.PI / 2;
    dockRing.rotation.z = Math.PI / 4;
    dockRing.position.set(x, 0.026, 0);
    scene.add(dockRing);
  });

  const leftLedStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.1, pitD - 1.4),
    new THREE.MeshBasicMaterial({ color: 0xa3e635, toneMapped: false })
  );
  leftLedStrip.position.set(-pitW / 2 + 0.05, 0.42, 0);
  const rightLedStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.1, pitD - 1.4),
    new THREE.MeshBasicMaterial({ color: 0xf87171, toneMapped: false })
  );
  rightLedStrip.position.set(pitW / 2 - 0.05, 0.42, 0);
  scene.add(leftLedStrip, rightLedStrip);

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const addContactShadow = (wx: number, wz: number, size: number, target: THREE.Object3D = scene) => {
    const cs = new THREE.Mesh(new THREE.PlaneGeometry(size, size), contactShadowMat);
    cs.rotation.x = -Math.PI / 2;
    cs.position.set(wx, 0.008, wz);
    target.add(cs);
  };

  // Shared Live Telemetry Canvas Texture (mounted cleanly inside each environment's own structure)
  const jumbotron = createJumbotronTexture({ ...initialJumbotron, accentCss: pal.trimCss });
  const jumbotronMat = new THREE.MeshBasicMaterial({ map: jumbotron.texture });

  // Dedicated Roof/Canopy group (hidden automatically by cameraMode === 'top')
  const ceilingGroup = new THREE.Group();
  scene.add(ceilingGroup);

  const wallSpecs: [number, number, number, number][] = [
    [0, -pitD / 2 - 0.2, pitW + 0.8, 0.4],
    [0, pitD / 2 + 0.2, pitW + 0.8, 0.4],
    [-pitW / 2 - 0.2, 0, 0.4, pitD],
    [pitW / 2 + 0.2, 0, 0.4, pitD],
  ];
  const corners: [number, number][] = [
    [-pitW / 2 + 0.18, -pitD / 2 + 0.18],
    [pitW / 2 - 0.18, -pitD / 2 + 0.18],
    [-pitW / 2 + 0.18, pitD / 2 - 0.18],
    [pitW / 2 - 0.18, pitD / 2 - 0.18],
  ];

  // =====================================================================
  // 1. BATTLEBOX STADIUM ARCHITECTURE
  // =====================================================================
  const battleboxGroup = new THREE.Group();
  const battleboxCeiling = new THREE.Group();
  ceilingGroup.add(battleboxCeiling);
  scene.add(battleboxGroup);

  const bbOuterDeck = new THREE.Mesh(
    new THREE.PlaneGeometry(84, 72),
    new THREE.MeshStandardMaterial({
      color: 0x0c0c0f,
      map: textures.carbonBump,
      bumpMap: textures.carbonBump,
      bumpScale: 0.015,
      roughness: 0.82,
      metalness: 0.35,
    })
  );
  bbOuterDeck.rotation.x = -Math.PI / 2;
  bbOuterDeck.position.y = -0.35;
  bbOuterDeck.receiveShadow = true;
  battleboxGroup.add(bbOuterDeck);

  const bbWallMat = new THREE.MeshStandardMaterial({
    color: 0x15151a,
    bumpMap: textures.brushedBump,
    bumpScale: 0.01,
    roughness: 0.38,
    metalness: 0.78,
  });
  const bbRailMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.28, metalness: 0.85 });
  const bbGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.14, roughness: 0.06, metalness: 0.15 });
  const hazardMat = new THREE.MeshStandardMaterial({ map: textures.hazardMap, roughness: 0.5, metalness: 0.3 });
  const bbTrimMat = new THREE.MeshBasicMaterial({ color: 0x648cff, toneMapped: false });

  const bbApron = new THREE.Mesh(new THREE.BoxGeometry(pitW + 4.2, 0.24, pitD + 3.8), bbWallMat);
  bbApron.position.y = -0.23;
  bbApron.receiveShadow = true;
  battleboxGroup.add(bbApron);

  wallSpecs.forEach(([wx, wz, bw, bd], idx) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.58, bd), bbWallMat);
    wall.position.set(wx, 0.29, wz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    const capRail = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.06, 0.08, bd + 0.06), bbRailMat);
    capRail.position.set(wx, 0.59, wz);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.92, bd * 0.4), bbGlassMat);
    glass.position.set(wx, 1.05, wz);
    const topFrame = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.04, 0.09, bd * 0.65), bbRailMat);
    topFrame.position.set(wx, 1.54, wz);
    battleboxGroup.add(wall, capRail, glass, topFrame);
    if (idx < 2) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(pitW - 2.6, 0.06, 0.06), bbTrimMat);
      strip.position.set(0, 0.44, idx === 0 ? wz + 0.21 : wz - 0.21);
      battleboxGroup.add(strip);
      [-11.4, -5.7, 0, 5.7, 11.4].forEach((rx) => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.98, 0.24), bbRailMat);
        rib.position.set(rx, 1.04, wz);
        battleboxGroup.add(rib);
      });
    } else {
      [-5.2, 0, 5.2].forEach((rz) => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.98, 0.14), bbRailMat);
        rib.position.set(wx, 1.04, rz);
        battleboxGroup.add(rib);
      });
    }
  });

  const beaconMeshes: THREE.Mesh[] = [];
  corners.forEach(([cx, cz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.8, 1.62, 8), hazardMat);
    post.rotation.y = Math.PI / 8;
    post.position.set(cx, 0.81, cz);
    post.castShadow = true;
    const postCap = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.1, 8), bbRailMat);
    postCap.rotation.y = Math.PI / 8;
    postCap.position.set(cx, 1.64, cz);
    const strobe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.34), new THREE.MeshBasicMaterial({ color: 0x648cff, transparent: true, opacity: 0.9, toneMapped: false }));
    strobe.position.set(cx, 1.7, cz);
    beaconMeshes.push(strobe);
    addContactShadow(cx * 0.95, cz * 0.95, 2.4, battleboxGroup);
    battleboxGroup.add(post, postCap, strobe);
  });

  const bbRigSpots: { spot: THREE.SpotLight; baseIntensity: number }[] = [];
  const beamGeo = new THREE.ConeGeometry(4.6, 14.5, 28, 1, true);
  beamGeo.translate(0, -7.25, 0);
  beamGeo.rotateX(-Math.PI / 2);
  [
    { pos: [-13.5, 11.4, -12.6], target: [-4.8, 0, -1.8], col: 0x648cff },
    { pos: [13.5, 11.4, -12.6], target: [4.8, 0, -1.8], col: 0xed6a60 },
    { pos: [-17.5, 11.6, 11.2], target: [-4.8, 0, 2.2], col: 0xffffff },
    { pos: [17.5, 11.6, 11.2], target: [4.8, 0, 2.2], col: 0xffffff },
  ].forEach(({ pos, target, col }) => {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.68, 0.4), bbWallMat);
    pod.position.set(pos[0], pos[1], pos[2]);
    pod.lookAt(target[0], target[1], target[2]);
    const spot = new THREE.SpotLight(col, 36, 44, Math.PI / 5.8, 0.72, 1.28);
    spot.position.set(pos[0], pos[1], pos[2]);
    spot.target.position.set(target[0], target[1], target[2]);
    const beam = new THREE.Mesh(beamGeo, makeVolumetricMat(col, 0.13));
    beam.position.set(pos[0], pos[1], pos[2]);
    beam.lookAt(target[0], target[1], target[2]);
    battleboxGroup.add(pod, spot, spot.target, beam);
    bbRigSpots.push({ spot, baseIntensity: 36 });
  });

  const steelGirderMat = new THREE.MeshStandardMaterial({ color: 0x1e1e24, roughness: 0.48, metalness: 0.78 });
  const bleacherMat = new THREE.MeshStandardMaterial({ color: 0x0f1623, roughness: 0.75, metalness: 0.42 });
  const hangarWallMat = new THREE.MeshStandardMaterial({ map: textures.stadiumWallMap, color: 0x15151a, roughness: 0.75, metalness: 0.45 });
  const crowdFlashes: { mesh: THREE.Mesh; timer: number }[] = [];
  const flashGeo = new THREE.SphereGeometry(0.09, 6, 6);

  const buildBleacherBank = (length: number, tiers: number, ox: number, oz: number, rotY: number, col: number) => {
    const bank = new THREE.Group();
    bank.position.set(ox, -0.35, oz);
    bank.rotation.y = rotY;
    const accentMat = new THREE.MeshBasicMaterial({ color: col, toneMapped: false, transparent: true, opacity: 0.72 });
    for (let t = 0; t < tiers; t++) {
      const h = 0.9 + t * 0.88;
      const z = t * 1.65;
      const bench = new THREE.Mesh(new THREE.BoxGeometry(length, h, 1.55), bleacherMat);
      bench.position.set(0, h * 0.5, -z);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(length - 0.5, 0.055, 0.06), accentMat);
      strip.position.set(0, h - 0.05, -z + 0.78);
      bank.add(bench, strip);
      for (let f = 0; f < 4; f++) {
        const flash = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 0, toneMapped: false }));
        flash.position.set(-length * 0.4 + Math.random() * length * 0.8, h + 0.45, -z);
        bank.add(flash);
        crowdFlashes.push({ mesh: flash, timer: Math.random() * 4 });
      }
    }
    battleboxGroup.add(bank);
  };
  buildBleacherBank(38, 4, 0, -14.8, 0, 0x6ce99e);
  buildBleacherBank(22.5, 3, -22.2, 0, Math.PI / 2, 0x648cff);
  buildBleacherBank(22.5, 3, 22.2, 0, -Math.PI / 2, 0xed6a60);
  buildBleacherBank(36, 3, 0, 24.5, Math.PI, 0x648cff);

  [[-20.4, -13.6], [20.4, -13.6], [-20.4, 13.6], [20.4, 13.6], [-29.5, -22.5], [29.5, -22.5], [-29.5, 22.5], [29.5, 22.5]].forEach(([px, pz]) => {
    const colMesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 15.6, 0.95), steelGirderMat);
    colMesh.position.set(px, 7.45, pz);
    battleboxGroup.add(colMesh);
  });

  const bbJumbotronHousing = new THREE.Mesh(new THREE.BoxGeometry(14.8, 3.9, 0.7), bbWallMat);
  bbJumbotronHousing.position.set(0, 9.1, -13.6);
  const bbJumbotronScreen = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 3.4), jumbotronMat);
  bbJumbotronScreen.position.set(0, 9.1, -13.22);
  battleboxGroup.add(bbJumbotronHousing, bbJumbotronScreen);

  const northHW = new THREE.Mesh(new THREE.BoxGeometry(84, 19, 0.9), hangarWallMat);
  northHW.position.set(0, 9.0, -32.5);
  const southHW = new THREE.Mesh(new THREE.BoxGeometry(84, 19, 0.9), hangarWallMat);
  southHW.position.set(0, 9.0, 32.5);
  const westHW = new THREE.Mesh(new THREE.BoxGeometry(0.9, 19, 72), hangarWallMat);
  westHW.position.set(-39.5, 9.0, 0);
  const eastHW = new THREE.Mesh(new THREE.BoxGeometry(0.9, 19, 72), hangarWallMat);
  eastHW.position.set(39.5, 9.0, 0);
  battleboxGroup.add(northHW, southHW, westHW, eastHW);

  const bbRoof = new THREE.Mesh(new THREE.PlaneGeometry(84, 72), new THREE.MeshStandardMaterial({ color: 0x070a12, roughness: 0.9, metalness: 0.3 }));
  bbRoof.rotation.x = Math.PI / 2;
  bbRoof.position.y = 18.2;
  battleboxCeiling.add(bbRoof);
  [-21, -10.5, 0, 10.5, 21].forEach((rx) => {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.72, 68), steelGirderMat);
    r.position.set(rx, 17.4, 0);
    battleboxCeiling.add(r);
  });

  // =====================================================================
  // 2. CRYO RESEARCH VAULT ENVIRONMENT
  // =====================================================================
  const cryoGroup = new THREE.Group();
  const cryoCeiling = new THREE.Group();
  ceilingGroup.add(cryoCeiling);
  scene.add(cryoGroup);

  const cryoBulkMat = new THREE.MeshPhysicalMaterial({ color: 0x162b3d, roughness: 0.36, metalness: 0.78, clearcoat: 0.35, clearcoatRoughness: 0.25 });
  const cryoChromeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.22, metalness: 0.92 });
  const cryoFrostGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbfe7ff,
    transparent: true,
    opacity: 0.32,
    roughness: 0.16,
    metalness: 0.08,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
  });
  const cryoGlowMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.4, roughness: 0.25 });

  const cryoDeck = new THREE.Mesh(
    new THREE.PlaneGeometry(84, 72),
    new THREE.MeshStandardMaterial({ color: 0x081523, map: textures.cryoFloorMap, roughness: 0.55, metalness: 0.6 })
  );
  cryoDeck.rotation.x = -Math.PI / 2;
  cryoDeck.position.y = -0.38;
  cryoDeck.receiveShadow = true;
  cryoGroup.add(cryoDeck);

  // Recessed Cryo Bulkhead Perimeter & Clamps
  wallSpecs.forEach(([wx, wz, bw, bd], idx) => {
    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.75, bd * 1.15), cryoBulkMat);
    baseWall.position.set(wx, 0.37, wz);
    baseWall.castShadow = true;
    baseWall.receiveShadow = true;
    const frostWindow = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.95, bd * 0.45), cryoFrostGlassMat);
    frostWindow.position.set(wx, 1.18, wz);
    const topClamp = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.1, 0.16, bd * 0.9), cryoChromeMat);
    topClamp.position.set(wx, 1.72, wz);
    cryoGroup.add(baseWall, frostWindow, topClamp);

    // Coolant frost pipe running along the inner wall base
    const pipeLen = idx < 2 ? pitW - 1.2 : pitD - 1.2;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, pipeLen, 12), cryoChromeMat);
    pipe.position.set(idx < 2 ? 0 : wx + (idx === 2 ? 0.32 : -0.32), 0.26, idx < 2 ? wz + (idx === 0 ? 0.32 : -0.32) : 0);
    if (idx < 2) pipe.rotation.z = Math.PI / 2;
    else pipe.rotation.x = Math.PI / 2;
    cryoGroup.add(pipe);
  });

  // 6 Towering Glass Cryo Containment Silos + Rotating Cooling Turbines
  const cryoTurbines: THREE.Group[] = [];
  const cryoFluidRings: THREE.Mesh[] = [];
  [
    [-19.5, -8.0],
    [-19.5, 0],
    [-19.5, 8.0],
    [19.5, -8.0],
    [19.5, 0],
    [19.5, 8.0],
  ].forEach(([sx, sz], i) => {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.75, 1.1, 16), cryoBulkMat);
    ped.position.set(sx, 0.2, sz);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 7.6, 16), cryoGlowMat);
    core.position.set(sx, 4.5, sz);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 8.0, 20), cryoFrostGlassMat);
    tube.position.set(sx, 4.6, sz);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.42, 0.85, 16), cryoChromeMat);
    cap.position.set(sx, 8.85, sz);

    const pulseRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, toneMapped: false })
    );
    pulseRing.rotation.x = Math.PI / 2;
    pulseRing.position.set(sx, 2.0 + (i % 3) * 1.4, sz);
    cryoFluidRings.push(pulseRing);

    const turbine = new THREE.Group();
    turbine.position.set(sx, 9.45, sz);
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.34), cryoChromeMat);
      blade.rotation.y = (b * Math.PI) / 4;
      turbine.add(blade);
    }
    cryoTurbines.push(turbine);

    // Overhead insulated coolant pipe reaching roof manifold
    const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 6.2, 10), cryoBulkMat);
    duct.position.set(sx * 0.86, 10.6, sz);
    duct.rotation.z = sx < 0 ? -0.45 : 0.45;

    cryoGroup.add(ped, core, tube, cap, pulseRing, turbine, duct);
  });

  // Frozen Icicle Spires / Glaciation around outer apron corners
  [
    [-19.2, -12.4],
    [19.2, -12.4],
    [-19.2, 12.4],
    [19.2, 12.4],
  ].forEach(([ix, iz]) => {
    for (let s = 0; s < 5; s++) {
      const h = 1.6 + Math.random() * 2.8;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45 + Math.random() * 0.35, h, 5), cryoFrostGlassMat);
      spire.position.set(ix + (Math.random() - 0.5) * 1.8, h * 0.45 - 0.2, iz + (Math.random() - 0.5) * 1.8);
      spire.rotation.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI, (Math.random() - 0.5) * 0.35);
      cryoGroup.add(spire);
    }
  });

  // North Cryo Telemetry Manifold
  const cryoConsole = new THREE.Mesh(new THREE.BoxGeometry(15.2, 4.1, 0.9), cryoBulkMat);
  cryoConsole.position.set(0, 8.8, -14.5);
  const cryoScreen = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 3.4), jumbotronMat);
  cryoScreen.position.set(0, 8.8, -13.98);
  cryoGroup.add(cryoConsole, cryoScreen);

  // Cryo Outer Research Walls & Vault Canopy
  const cryoBackWallMat = new THREE.MeshStandardMaterial({ color: 0x0c1e2e, roughness: 0.45, metalness: 0.65 });
  const cNorth = new THREE.Mesh(new THREE.BoxGeometry(84, 19, 0.9), cryoBackWallMat);
  cNorth.position.set(0, 9, -31);
  const cWest = new THREE.Mesh(new THREE.BoxGeometry(0.9, 19, 70), cryoBackWallMat);
  cWest.position.set(-37, 9, 0);
  const cEast = new THREE.Mesh(new THREE.BoxGeometry(0.9, 19, 70), cryoBackWallMat);
  cEast.position.set(37, 9, 0);
  cryoGroup.add(cNorth, cWest, cEast);

  const cryoRoof = new THREE.Mesh(new THREE.PlaneGeometry(80, 68), new THREE.MeshStandardMaterial({ color: 0x091624, roughness: 0.55, metalness: 0.6 }));
  cryoRoof.rotation.x = Math.PI / 2;
  cryoRoof.position.y = 17.8;
  cryoCeiling.add(cryoRoof);
  [-12, 0, 12].forEach((cz) => {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 42, 12), cryoChromeMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.set(0, 16.4, cz);
    cryoCeiling.add(beam);
  });

  // Animated Falling Snow / Sub-Zero Vapor Particles
  const cryoSnowCount = 220;
  const cryoSnowPos = new Float32Array(cryoSnowCount * 3);
  for (let i = 0; i < cryoSnowCount; i++) {
    cryoSnowPos[i * 3] = (Math.random() - 0.5) * 42;
    cryoSnowPos[i * 3 + 1] = 0.2 + Math.random() * 14;
    cryoSnowPos[i * 3 + 2] = (Math.random() - 0.5) * 28;
  }
  const cryoSnowGeo = new THREE.BufferGeometry();
  cryoSnowGeo.setAttribute('position', new THREE.BufferAttribute(cryoSnowPos, 3));
  const cryoSnowPoints = new THREE.Points(
    cryoSnowGeo,
    new THREE.PointsMaterial({ map: textures.dustMoteMap, color: 0xe0f2fe, size: 0.26, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  cryoGroup.add(cryoSnowPoints);

  // =====================================================================
  // 3. ZERO-G ORBITAL FLIGHT DECK ENVIRONMENT
  // =====================================================================
  const orbitalGroup = new THREE.Group();
  scene.add(orbitalGroup);

  // Full 360-degree Space & Nebula Sky Dome (eliminates black voids & Points overdraw)
  const spaceSkyDome = new THREE.Mesh(
    new THREE.SphereGeometry(118, 24, 16),
    new THREE.MeshBasicMaterial({ map: textures.spaceSkyMap, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  orbitalGroup.add(spaceSkyDome);

  // Curving Planet + Atmospheric Limb Shader below Northern Horizon
  const planetMesh = new THREE.Mesh(
    new THREE.SphereGeometry(38, 28, 20),
    new THREE.MeshStandardMaterial({ map: textures.planetMap, roughness: 0.78, metalness: 0.12, fog: false })
  );
  planetMesh.position.set(4, -29, -46);
  const planetLimb = new THREE.Mesh(new THREE.SphereGeometry(39.1, 28, 20), makeAtmosphereLimbShader());
  planetLimb.position.copy(planetMesh.position);
  orbitalGroup.add(planetMesh, planetLimb);

  // Distant Full-Perimeter Orbital Station Halo Ring (visible from all 360° camera angles)
  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(48, 0.32, 8, 64),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.28, emissive: 0x0c4a6e, emissiveIntensity: 0.45, fog: false })
  );
  orbitRing.position.set(0, -3.5, 0);
  orbitRing.rotation.set(Math.PI * 0.48, 0.12, 0.08);
  orbitalGroup.add(orbitRing);

  // Heavy Floating Titanium Deck Apron & Docking Rim (with Perimeter Beacon Strips — cleanly separated from floorMesh to prevent Z-fighting)
  const orbDeckMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, bumpMap: textures.brushedBump, bumpScale: 0.015, roughness: 0.36, metalness: 0.78 });
  const orbApron = new THREE.Mesh(new THREE.BoxGeometry(pitW + 3.8, 0.82, pitD + 3.4), orbDeckMat);
  orbApron.position.y = -0.74;
  orbApron.receiveShadow = true;
  const orbRimGlow = new THREE.Mesh(
    new THREE.BoxGeometry(pitW + 4.15, 0.06, pitD + 3.75),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5, depthWrite: false })
  );
  orbRimGlow.position.y = -0.35;
  orbitalGroup.add(orbApron, orbRimGlow);

  // Single-Quad Translucent Plasma Containment Forcefields (zero 6-face Box overdraw!)
  const forcefieldMat = makeForcefieldShader(0x38bdf8);
  wallSpecs.forEach(([wx, wz, bw, bd], idx) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.2, 0.4, bd * 1.1), orbDeckMat);
    curb.position.set(wx, 0.2, wz);
    curb.castShadow = true;
    const len = idx < 2 ? bw : bd;
    const shield = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.96), forcefieldMat);
    shield.position.set(wx, 0.92, wz);
    if (idx >= 2) shield.rotation.y = Math.PI / 2;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.1, 0.07, bd * 0.42), orbDeckMat);
    rail.position.set(wx, 1.46, wz);
    orbitalGroup.add(curb, shield, rail);
  });

  corners.forEach(([cx, cz]) => {
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 1.9, 6), orbDeckMat);
    pylon.position.set(cx, 0.95, cz);
    const capGlow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), new THREE.MeshBasicMaterial({ color: 0x60a5fa, toneMapped: false }));
    capGlow.position.set(cx, 1.98, cz);
    orbitalGroup.add(pylon, capGlow);
  });

  // Left & Right Articulated Solar Array Wings
  const solarPanelMat = new THREE.MeshStandardMaterial({
    color: 0x102d58,
    roughness: 0.2,
    metalness: 0.85,
  });
  const solarWings: THREE.Group[] = [];
  [-1, 1].forEach((side) => {
    const wing = new THREE.Group();
    wing.position.set(side * (pitW * 0.5 + 2.4), -0.42, 0);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.22, 0.35), orbDeckMat);
    mast.position.x = side * 4.7;
    wing.add(mast);
    [-3.2, 3.2].forEach((wz) => {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.08, 4.4), solarPanelMat);
      panel.position.set(side * 5.2, 0.16, wz);
      panel.rotation.x = side * 0.12;
      wing.add(panel);
    });
    orbitalGroup.add(wing);
    solarWings.push(wing);
  });

  // Floating Holo Telemetry Board North of the Deck
  const orbHoloFrame = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.24, 0.35), orbDeckMat);
  orbHoloFrame.position.set(0, 6.2, -13.2);
  const orbHoloScreen = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 3.3), jumbotronMat);
  orbHoloScreen.position.set(0, 8.1, -13.2);
  orbitalGroup.add(orbHoloFrame, orbHoloScreen);

  // =====================================================================
  // 4. JUNGLE RUIN TEMPLE ENVIRONMENT
  // =====================================================================
  const ruinGroup = new THREE.Group();
  const ruinCeiling = new THREE.Group();
  ceilingGroup.add(ruinCeiling);
  scene.add(ruinGroup);

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xb99d74,
    map: textures.ruinFloorMap,
    bumpMap: textures.ruinFloorBump,
    bumpScale: 0.035,
    roughness: 0.88,
    metalness: 0.05,
  });
  const mossStoneMat = new THREE.MeshStandardMaterial({ color: 0x5c6844, bumpMap: textures.ruinFloorBump, bumpScale: 0.028, roughness: 0.92, metalness: 0.04 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f5e2e, roughness: 0.78, metalness: 0.05, side: THREE.DoubleSide });
  const darkLeafMat = new THREE.MeshStandardMaterial({ color: 0x1d4021, roughness: 0.82, metalness: 0.04, side: THREE.DoubleSide });
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x3b5c28, roughness: 0.85, metalness: 0.02 });

  const ruinGround = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 80),
    new THREE.MeshStandardMaterial({ color: 0x1c2817, map: textures.ruinFloorMap, roughness: 0.95, metalness: 0.02 })
  );
  ruinGround.rotation.x = -Math.PI / 2;
  ruinGround.position.y = -0.36;
  ruinGround.receiveShadow = true;
  ruinGroup.add(ruinGround);

  // Stepped Carved Sandstone Retaining Walls (breaks silhouette vs flat metal walls)
  wallSpecs.forEach(([wx, wz, bw, bd], idx) => {
    const stoneWall = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.5, 0.95, bd + 0.35), stoneMat);
    stoneWall.position.set(wx, 0.44, wz);
    stoneWall.castShadow = true;
    stoneWall.receiveShadow = true;
    const capStone = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.7, 0.2, bd + 0.5), mossStoneMat);
    capStone.position.set(wx, 0.98, wz);
    ruinGroup.add(stoneWall, capStone);

    // Carved battlement blocks along top
    const count = idx < 2 ? 7 : 4;
    for (let k = 0; k < count; k++) {
      const frac = -0.4 + (k / Math.max(1, count - 1)) * 0.8;
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(idx < 2 ? 2.1 : 0.65, 0.48, idx < 2 ? 0.65 : 1.9), k % 2 === 0 ? stoneMat : mossStoneMat);
      merlon.position.set(idx < 2 ? frac * pitW : wx, 1.32, idx < 2 ? wz : frac * pitD);
      merlon.castShadow = true;
      ruinGroup.add(merlon);
    }
  });

  // 4 Corner Carved Stone Torch Braziers + Dynamic Flickering Flames & Point Lights
  const torchFlames: { inner: THREE.Mesh; outer: THREE.Mesh; light: THREE.PointLight; phase: number }[] = [];
  [
    [-pitW / 2 - 0.5, -pitD / 2 - 0.5],
    [pitW / 2 + 0.5, -pitD / 2 - 0.5],
    [-pitW / 2 - 0.5, pitD / 2 + 0.5],
    [pitW / 2 + 0.5, pitD / 2 + 0.5],
  ].forEach(([tx, tz], i) => {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.9, 1.7), stoneMat);
    plinth.position.set(tx, 0.85, tz);
    plinth.castShadow = true;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.42, 0.45, 8), mossStoneMat);
    bowl.position.set(tx, 1.98, tz);
    const outerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 1.25, 7),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85, toneMapped: false })
    );
    outerFlame.position.set(tx, 2.7, tz);
    const innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.82, 6),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95, toneMapped: false })
    );
    innerFlame.position.set(tx, 2.55, tz);
    const flameLight = new THREE.PointLight(0xf59e0b, 14, 18, 1.6);
    flameLight.position.set(tx, 3.0, tz);
    ruinGroup.add(plinth, bowl, outerFlame, innerFlame, flameLight);
    torchFlames.push({ inner: innerFlame, outer: outerFlame, light: flameLight, phase: i * 1.7 });
  });

  // Towering Overgrown Temple Monoliths, Hanging Vines & Canopy Foliage Clusters
  [
    [-20.5, -13.5],
    [20.5, -13.5],
    [-20.5, 13.5],
    [20.5, 13.5],
    [-21.2, 0],
    [21.2, 0],
    [-11.0, -14.2],
    [11.0, -14.2],
  ].forEach(([px, pz], idx) => {
    const h = idx % 2 === 0 ? 11.5 : 8.8;
    const colBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.2, 2.1), mossStoneMat);
    colBase.position.set(px, 0.25, pz);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, h, 8), stoneMat);
    shaft.position.set(px, h * 0.5 + 0.5, pz);
    shaft.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 2.2), mossStoneMat);
    cap.position.set(px, h + 0.8, pz);
    // Spiraling vine wrap around column
    const vineRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.08, 6, 16), vineMat);
    vineRing.position.set(px, h * 0.45, pz);
    vineRing.rotation.set(Math.PI * 0.42, idx, 0.3);
    ruinGroup.add(colBase, shaft, cap, vineRing);

    // Jungle palm/fern foliage clusters at column base
    for (let f = 0; f < 4; f++) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.4, 5), f % 2 === 0 ? leafMat : darkLeafMat);
      const ang = (f * Math.PI) / 2 + idx * 0.6;
      frond.position.set(px + Math.cos(ang) * 1.4, 0.65, pz + Math.sin(ang) * 1.4);
      frond.rotation.set(Math.sin(ang) * 0.7, ang, -Math.cos(ang) * 0.7);
      ruinGroup.add(frond);
    }
  });

  // Outer Jungle Dense Canopy Mounds
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    const dist = 24 + (i % 3) * 4.5;
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6 + (i % 3) * 0.9, 1), i % 2 === 0 ? leafMat : darkLeafMat);
    bush.position.set(Math.cos(ang) * dist * 1.15, 1.1 + (i % 2) * 1.2, Math.sin(ang) * dist * 0.82);
    ruinGroup.add(bush);
  }

  // Carved Stone Runic Scoreboard Slab North of Temple Courtyard
  const ruinSlab = new THREE.Mesh(new THREE.BoxGeometry(15.2, 4.3, 1.1), stoneMat);
  ruinSlab.position.set(0, 7.6, -14.2);
  const ruinScreen = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 3.4), jumbotronMat);
  ruinScreen.position.set(0, 7.6, -13.6);
  ruinGroup.add(ruinSlab, ruinScreen);

  // Volumetric Sunlight Canopy Shafts + Vine-draped Overhead Stone Lintels
  [-8, 8].forEach((lx) => {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 30), stoneMat);
    lintel.position.set(lx, 14.5, 0);
    ruinCeiling.add(lintel);
  });
  const sunShaftGeo = new THREE.ConeGeometry(5.2, 18, 20, 1, true);
  sunShaftGeo.translate(0, -9, 0);
  sunShaftGeo.rotateX(-Math.PI / 2);
  [
    { pos: [-7.5, 14.5, -5.5], target: [-2.0, 0, 1.5] },
    { pos: [6.5, 14.5, -4.5], target: [2.5, 0, 2.0] },
  ].forEach(({ pos, target }) => {
    const shaft = new THREE.Mesh(sunShaftGeo, makeVolumetricMat(0xfde68a, 0.11));
    shaft.position.set(pos[0], pos[1], pos[2]);
    shaft.lookAt(target[0], target[1], target[2]);
    ruinGroup.add(shaft);
  });

  // Golden Pollen / Canopy Sun-Motes
  const pollenCount = 160;
  const pollenPos = new Float32Array(pollenCount * 3);
  for (let i = 0; i < pollenCount; i++) {
    pollenPos[i * 3] = (Math.random() - 0.5) * 40;
    pollenPos[i * 3 + 1] = 0.4 + Math.random() * 11;
    pollenPos[i * 3 + 2] = (Math.random() - 0.5) * 26;
  }
  const pollenGeo = new THREE.BufferGeometry();
  pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3));
  const pollenPoints = new THREE.Points(
    pollenGeo,
    new THREE.PointsMaterial({ map: textures.dustMoteMap, color: 0xfef08a, size: 0.24, transparent: true, opacity: 0.65, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  ruinGroup.add(pollenPoints);

  // =========================================================================
  // 5. OBSIDIAN CORE (Grand Final Boss Citadel — Omega Overlord)
  // =========================================================================
  const obsidianGroup = new THREE.Group();
  const obsidianCeiling = new THREE.Group();
  scene.add(obsidianGroup);
  ceilingGroup.add(obsidianCeiling);

  const obsMat = new THREE.MeshStandardMaterial({ color: 0x110c18, roughness: 0.42, metalness: 0.88 });
  const obsGoldMat = new THREE.MeshStandardMaterial({ color: 0xd4a448, roughness: 0.28, metalness: 0.94, emissive: 0x422a06, emissiveIntensity: 0.35 });
  const obsVioletGlowMat = new THREE.MeshBasicMaterial({ color: 0xc084fc, toneMapped: false });
  const obsGoldGlowMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, toneMapped: false });

  // Sunken obsidian base plate surrounding the arena
  const obsAbyssFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 120),
    new THREE.MeshStandardMaterial({ color: 0x06030a, roughness: 0.85, metalness: 0.35 })
  );
  obsAbyssFloor.rotation.x = -Math.PI / 2;
  obsAbyssFloor.position.y = -0.35;
  obsidianGroup.add(obsAbyssFloor);

  // Perimeter gold & violet circuit walls framing the pit
  const obsWallGeoNS = new THREE.BoxGeometry(pitW + 1.8, 1.35, 0.9);
  const obsWallGeoEW = new THREE.BoxGeometry(0.9, 1.35, pitD + 1.8);
  const obsWallN = new THREE.Mesh(obsWallGeoNS, obsMat);
  obsWallN.position.set(0, 0.65, -pitD / 2 - 0.45);
  const obsWallS = new THREE.Mesh(obsWallGeoNS, obsMat);
  obsWallS.position.set(0, 0.65, pitD / 2 + 0.45);
  const obsWallW = new THREE.Mesh(obsWallGeoEW, obsMat);
  obsWallW.position.set(-pitW / 2 - 0.45, 0.65, 0);
  const obsWallE = new THREE.Mesh(obsWallGeoEW, obsMat);
  obsWallE.position.set(pitW / 2 + 0.45, 0.65, 0);
  obsidianGroup.add(obsWallN, obsWallS, obsWallW, obsWallE);

  // Glowing gold top rails along arena perimeter
  const obsRailNS = new THREE.Mesh(new THREE.BoxGeometry(pitW + 1.9, 0.08, 0.14), obsGoldGlowMat);
  obsRailNS.position.set(0, 1.34, -pitD / 2 - 0.45);
  const obsRailS = obsRailNS.clone();
  obsRailS.position.set(0, 1.34, pitD / 2 + 0.45);
  const obsRailEW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, pitD + 1.9), obsVioletGlowMat);
  obsRailEW.position.set(-pitW / 2 - 0.45, 1.34, 0);
  const obsRailE = obsRailEW.clone();
  obsRailE.position.set(pitW / 2 + 0.45, 1.34, 0);
  obsidianGroup.add(obsRailNS, obsRailS, obsRailEW, obsRailE);

  // Curved monumental amphitheater rings behind the battle pit
  for (let tier = 0; tier < 3; tier++) {
    const r = 24 + tier * 5.2;
    const h = 1.4 + tier * 2.1;
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.55, 8, 48, Math.PI * 1.15),
      obsMat
    );
    arc.rotation.x = Math.PI / 2;
    arc.rotation.z = -Math.PI * 0.075;
    arc.position.set(0, h, -2);
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(r - 0.45, 0.09, 6, 48, Math.PI * 1.15),
      tier % 2 === 0 ? obsVioletGlowMat : obsGoldGlowMat
    );
    trim.rotation.x = Math.PI / 2;
    trim.rotation.z = -Math.PI * 0.075;
    trim.position.set(0, h + 0.35, -2);
    obsidianGroup.add(arc, trim);
  }

  // Massive vertical violet plasma beam rising behind the north citadel
  const obsCoreBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.6, 52, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xd8b4fe,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
  );
  obsCoreBeam.position.set(0, 22, -20.5);
  const obsCoreHalo = new THREE.Mesh(
    new THREE.CylinderGeometry(3.8, 5.2, 52, 24, 1, true),
    makeVolumetricMat(0xa855f7, 0.38)
  );
  obsCoreHalo.position.set(0, 22, -20.5);
  const obsCorePointLight = new THREE.PointLight(0xa855f7, 45, 65, 1.3);
  obsCorePointLight.position.set(0, 6.5, -16.5);
  obsidianGroup.add(obsCoreBeam, obsCoreHalo, obsCorePointLight);

  // Two counter-rotating concentric gold & violet gyroscopic halo rings
  const obsHaloOuter = new THREE.Mesh(new THREE.TorusGeometry(8.8, 0.24, 10, 64), obsGoldMat);
  obsHaloOuter.position.set(0, 10.5, -19.5);
  const obsHaloOuterTrim = new THREE.Mesh(new THREE.TorusGeometry(8.45, 0.08, 6, 64), obsVioletGlowMat);
  obsHaloOuter.add(obsHaloOuterTrim);
  const obsHaloInner = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.18, 10, 48), obsMat);
  obsHaloInner.position.set(0, 10.5, -19.5);
  const obsHaloInnerTrim = new THREE.Mesh(new THREE.TorusGeometry(5.9, 0.07, 6, 48), obsGoldGlowMat);
  obsHaloInner.add(obsHaloInnerTrim);
  obsidianGroup.add(obsHaloOuter, obsHaloInner);

  // 8 towering obsidian-and-gold monolithic obelisk pillars
  [
    [-19.5, -12.5],
    [19.5, -12.5],
    [-21.0, -2.0],
    [21.0, -2.0],
    [-19.5, 10.5],
    [19.5, 10.5],
    [-10.5, -15.2],
    [10.5, -15.2],
  ].forEach(([ox, oz], idx) => {
    const h = idx >= 6 ? 14.5 : idx % 2 === 0 ? 12.2 : 10.0;
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 2.6), obsMat);
    base.position.set(ox, 0.5, oz);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.25, h, 4), obsMat);
    pillar.rotation.y = Math.PI / 4;
    pillar.position.set(ox, h * 0.5 + 0.8, oz);
    const goldCap = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), obsGoldMat);
    goldCap.position.set(ox, h + 1.35, oz);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.72, 0.14), idx % 2 === 0 ? obsVioletGlowMat : obsGoldGlowMat);
    strip.position.set(ox, h * 0.48 + 0.9, oz + 0.85);
    obsidianGroup.add(base, pillar, goldCap, strip);
  });

  // Floating shattered obsidian monolith shards bobbing in the dark violet abyss
  const obsShards: { mesh: THREE.Mesh; baseY: number; phase: number; rotSpd: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const dist = 25 + (i % 3) * 4.5;
    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.9 + (i % 3) * 0.45, 0),
      i % 4 === 0 ? obsGoldMat : obsMat
    );
    const baseY = 3.2 + (i % 4) * 2.4;
    shard.position.set(Math.cos(ang) * dist * 1.05, baseY, Math.sin(ang) * dist * 0.78 - 2);
    obsidianGroup.add(shard);
    obsShards.push({ mesh: shard, baseY, phase: i * 0.9, rotSpd: 0.2 + (i % 3) * 0.15 });
  }

  // Grand Obsidian-framed North Scoreboard Slab
  const obsSlab = new THREE.Mesh(new THREE.BoxGeometry(15.2, 4.3, 1.0), obsMat);
  obsSlab.position.set(0, 7.6, -13.6);
  const obsSlabTrim = new THREE.Mesh(new THREE.BoxGeometry(15.5, 4.55, 0.16), obsGoldMat);
  obsSlabTrim.position.set(0, 7.6, -13.9);
  const obsScreen = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 3.4), jumbotronMat);
  obsScreen.position.set(0, 7.6, -13.05);
  obsidianGroup.add(obsSlab, obsSlabTrim, obsScreen);

  // Rising Violet / Gold Core Embers
  const obsEmberCount = 220;
  const obsEmberPos = new Float32Array(obsEmberCount * 3);
  for (let i = 0; i < obsEmberCount; i++) {
    obsEmberPos[i * 3] = (Math.random() - 0.5) * 48;
    obsEmberPos[i * 3 + 1] = 0.3 + Math.random() * 16;
    obsEmberPos[i * 3 + 2] = (Math.random() - 0.5) * 34 - 2;
  }
  const obsEmberGeo = new THREE.BufferGeometry();
  obsEmberGeo.setAttribute('position', new THREE.BufferAttribute(obsEmberPos, 3));
  const obsEmberPoints = new THREE.Points(
    obsEmberGeo,
    new THREE.PointsMaterial({
      map: textures.dustMoteMap,
      color: 0xd8b4fe,
      size: 0.28,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  obsidianGroup.add(obsEmberPoints);

  // Overhead Obsidian Rim Arches
  [-9, 9].forEach((lx) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 32), obsMat);
    beam.position.set(lx, 15.8, 0);
    obsidianCeiling.add(beam);
  });

  const applyTheme = (theme: ArenaTheme, jumbotronOpts: Omit<JumbotronRenderOpts, 'accentCss'>) => {
    currentTheme = theme;
    pal = ARENA_THEME_PALETTES[theme];
    (scene.background as THREE.Color).setHex(pal.bg);
    fog.color.setHex(pal.bg);
    fog.density = pal.fogDensity;

    hemiLight.color.setHex(pal.hemiSky);
    hemiLight.groundColor.setHex(pal.hemiGround);
    keyLight.color.setHex(pal.keyColor);
    keyLight.intensity = theme === 'orbital_deck' ? 2.25 : theme === 'overgrown_ruin' ? 1.95 : 1.85;
    leftSpotLight.color.setHex(pal.leftSpot);
    rightSpotLight.color.setHex(pal.rightSpot);

    battleboxGroup.visible = theme === 'battlebox';
    battleboxCeiling.visible = theme === 'battlebox';
    cryoGroup.visible = theme === 'cryo_vault';
    cryoCeiling.visible = theme === 'cryo_vault';
    orbitalGroup.visible = theme === 'orbital_deck';
    ruinGroup.visible = theme === 'overgrown_ruin';
    ruinCeiling.visible = theme === 'overgrown_ruin';
    obsidianGroup.visible = theme === 'obsidian_core';
    obsidianCeiling.visible = theme === 'obsidian_core';

    floorMat.color.setHex(pal.floorTint);
    if (theme === 'cryo_vault') {
      floorMat.map = textures.cryoFloorMap;
      floorMat.bumpMap = textures.cryoFloorBump;
      floorMat.roughnessMap = textures.cryoFloorRoughness;
      floorMat.roughness = 0.34;
      floorMat.metalness = 0.62;
    } else if (theme === 'orbital_deck') {
      floorMat.map = textures.orbitalFloorMap;
      floorMat.bumpMap = textures.orbitalFloorBump;
      floorMat.roughnessMap = textures.orbitalFloorRoughness;
      floorMat.roughness = 0.48;
      floorMat.metalness = 0.62;
    } else if (theme === 'overgrown_ruin') {
      floorMat.map = textures.ruinFloorMap;
      floorMat.bumpMap = textures.ruinFloorBump;
      floorMat.roughnessMap = textures.ruinFloorRoughness;
      floorMat.roughness = 0.9;
      floorMat.metalness = 0.08;
    } else if (theme === 'obsidian_core') {
      floorMat.map = textures.orbitalFloorMap;
      floorMat.bumpMap = textures.orbitalFloorBump;
      floorMat.roughnessMap = textures.orbitalFloorRoughness;
      floorMat.roughness = 0.28;
      floorMat.metalness = 0.92;
    } else {
      floorMat.map = textures.arenaFloorMap;
      floorMat.bumpMap = textures.arenaFloorBump;
      floorMat.roughnessMap = textures.arenaFloorRoughness;
      floorMat.roughness = 0.72;
      floorMat.metalness = 0.72;
    }
    floorMat.needsUpdate = true;

    ringMat.color.setHex(pal.ringHex);
    trimRingMat.color.setHex(pal.trimHex);
    bbTrimMat.color.setHex(pal.trimHex);
    jumbotron.update({ ...jumbotronOpts, accentCss: pal.trimCss });
  };

  applyTheme(initialTheme, initialJumbotron);

  return {
    ceilingGroup,
    applyTheme,
    updateJumbotron: (opts) => jumbotron.update({ ...opts, accentCss: ARENA_THEME_PALETTES[currentTheme].trimCss }),
    stepAmbient: (dt, hitFlashBoost) => {
      simTime += dt;

      if (currentTheme === 'battlebox') {
        for (const rs of bbRigSpots) rs.spot.intensity = rs.baseIntensity + hitFlashBoost * 28;
        const beaconPulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(simTime * 5.0));
        for (const bc of beaconMeshes) (bc.material as THREE.MeshBasicMaterial).opacity = beaconPulse;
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
      } else if (currentTheme === 'cryo_vault') {
        for (let i = 0; i < cryoTurbines.length; i++) {
          cryoTurbines[i].rotation.y += dt * (2.6 + (i % 2) * 0.8);
        }
        for (let i = 0; i < cryoFluidRings.length; i++) {
          cryoFluidRings[i].position.y = 2.0 + ((simTime * 1.4 + i * 1.3) % 5.8);
        }
        const arr = cryoSnowGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < cryoSnowCount; i++) {
          arr[i * 3] += Math.sin(simTime * 0.9 + i) * 0.35 * dt;
          arr[i * 3 + 1] -= (1.1 + (i % 3) * 0.35) * dt;
          if (arr[i * 3 + 1] < 0.1) arr[i * 3 + 1] = 14.2;
        }
        cryoSnowGeo.attributes.position.needsUpdate = true;
      } else if (currentTheme === 'orbital_deck') {
        forcefieldMat.uniforms.uTime.value = simTime;
        planetMesh.rotation.y += dt * 0.015;
        spaceSkyDome.rotation.y += dt * 0.0025;
        for (let i = 0; i < solarWings.length; i++) {
          solarWings[i].rotation.x = Math.sin(simTime * 0.35 + i) * 0.06;
        }
      } else if (currentTheme === 'overgrown_ruin') {
        for (const tf of torchFlames) {
          const fl = 0.86 + 0.24 * Math.sin(simTime * 13.0 + tf.phase) + 0.1 * Math.cos(simTime * 21.0 + tf.phase);
          tf.outer.scale.set(0.95 + 0.08 * Math.sin(simTime * 11 + tf.phase), fl, 0.95);
          tf.inner.scale.set(1, fl * 1.08, 1);
          tf.light.intensity = 12.5 + 4.5 * Math.sin(simTime * 14.5 + tf.phase) + hitFlashBoost * 10;
        }
        const arr = pollenGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < pollenCount; i++) {
          arr[i * 3] += Math.sin(simTime * 0.6 + i * 0.7) * 0.28 * dt;
          arr[i * 3 + 1] += Math.cos(simTime * 0.5 + i) * 0.18 * dt;
          if (arr[i * 3 + 1] > 12) arr[i * 3 + 1] = 0.4;
          if (arr[i * 3 + 1] < 0.3) arr[i * 3 + 1] = 11.5;
        }
        pollenGeo.attributes.position.needsUpdate = true;
      } else if (currentTheme === 'obsidian_core') {
        const pulse = 0.92 + 0.14 * Math.sin(simTime * 3.2) + hitFlashBoost * 0.4;
        obsCoreBeam.scale.set(pulse, 1, pulse);
        obsCoreHalo.scale.set(1 + hitFlashBoost * 0.22, 1, 1 + hitFlashBoost * 0.22);
        obsCorePointLight.intensity = 42 + 12 * Math.sin(simTime * 2.8) + hitFlashBoost * 40;
        obsHaloOuter.rotation.z += dt * 0.28;
        obsHaloOuter.rotation.x = Math.sin(simTime * 0.4) * 0.14;
        obsHaloInner.rotation.z -= dt * 0.52;
        obsHaloInner.rotation.y = Math.cos(simTime * 0.55) * 0.18;
        for (const sh of obsShards) {
          sh.mesh.position.y = sh.baseY + Math.sin(simTime * 1.1 + sh.phase) * 0.65;
          sh.mesh.rotation.y += dt * sh.rotSpd;
          sh.mesh.rotation.x += dt * sh.rotSpd * 0.5;
        }
        const eArr = obsEmberGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < obsEmberCount; i++) {
          eArr[i * 3 + 1] += (1.1 + (i % 4) * 0.28) * dt;
          eArr[i * 3] += Math.sin(simTime * 0.8 + i) * 0.22 * dt;
          if (eArr[i * 3 + 1] > 17) eArr[i * 3 + 1] = 0.3;
        }
        obsEmberGeo.attributes.position.needsUpdate = true;
      }
    },
    addContactShadow,
    dispose: () => {
      jumbotron.texture.dispose();
    },
  };
}
