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

export function buildArenaStadium(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  initialTheme: ArenaTheme,
  initialJumbotron: Omit<JumbotronRenderOpts, 'accentCss'>
): ArenaStadiumHandle {
  let currentTheme = initialTheme;
  let pal = ARENA_THEME_PALETTES[initialTheme];

  const pitW = ARENA_WIDTH * ARENA_SCALE; // 33.75
  const pitD = ARENA_HEIGHT * ARENA_SCALE; // 19.5

  scene.background = new THREE.Color(pal.bg);
  const fog = new THREE.FogExp2(pal.bg, pal.fogDensity);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, 0.38);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(pal.keyColor, 1.85);
  keyLight.position.set(7.5, 22, 8.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -20;
  keyLight.shadow.camera.right = 20;
  keyLight.shadow.camera.top = 14;
  keyLight.shadow.camera.bottom = -14;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);

  const blueSpot = new THREE.SpotLight(pal.leftSpot, 28, 42, Math.PI / 4, 0.45);
  blueSpot.position.set(-14.0, 13.5, 0);
  scene.add(blueSpot);

  const redSpot = new THREE.SpotLight(pal.rightSpot, 28, 42, Math.PI / 4, 0.45);
  redSpot.position.set(14.0, 13.5, 0);
  scene.add(redSpot);

  // Outer Stadium Apron Deck
  const outerDeckMat = new THREE.MeshStandardMaterial({
    color: pal.outerFloor,
    map: textures.carbonBump,
    bumpMap: textures.carbonBump,
    bumpScale: 0.015,
    roughness: 0.82,
    metalness: 0.35,
  });
  const outerDeck = new THREE.Mesh(new THREE.PlaneGeometry(84, 72), outerDeckMat);
  outerDeck.rotation.x = -Math.PI / 2;
  outerDeck.position.y = -0.35;
  outerDeck.receiveShadow = true;
  scene.add(outerDeck);

  // Shared wall & truss materials (updated in-place on theme switch)
  const wallMat = new THREE.MeshStandardMaterial({
    color: pal.wallColor,
    bumpMap: textures.brushedBump,
    bumpScale: 0.01,
    roughness: 0.38,
    metalness: 0.78,
  });
  const apronMat = new THREE.MeshStandardMaterial({
    color: pal.wallColor,
    bumpMap: textures.brushedBump,
    bumpScale: 0.012,
    roughness: 0.62,
    metalness: 0.68,
  });
  const apronMesh = new THREE.Mesh(new THREE.BoxGeometry(pitW + 4.2, 0.24, pitD + 3.8), apronMat);
  apronMesh.position.y = -0.23;
  apronMesh.receiveShadow = true;
  scene.add(apronMesh);

  // 3D Heavy Bolted Steel Fighting Ground Floor (33.75 x 19.5)
  const floorMat = new THREE.MeshPhysicalMaterial({
    color: pal.floorTint,
    map: initialTheme === 'cyber' ? textures.cyberMap : textures.arenaFloorMap,
    bumpMap: textures.arenaFloorBump,
    bumpScale: 0.025,
    roughnessMap: textures.arenaFloorRoughness,
    roughness: initialTheme === 'scrapyard' ? 0.85 : 0.72,
    metalness: initialTheme === 'scrapyard' ? 0.56 : 0.72,
    clearcoat: initialTheme === 'scrapyard' ? 0.12 : 0.28,
    clearcoatRoughness: 0.38,
    envMapIntensity: 1.15,
  });
  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(pitW, 0.3, pitD), floorMat);
  floorMesh.position.y = -0.15;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  // Arena Center Rings, Dividers & Team Spawn Docks
  const ringMat = new THREE.MeshBasicMaterial({ color: pal.ringHex, transparent: true, opacity: 0.42, side: THREE.DoubleSide });
  const centerOuterRing = new THREE.Mesh(new THREE.RingGeometry(3.45, 3.6, 56), ringMat);
  centerOuterRing.rotation.x = -Math.PI / 2;
  centerOuterRing.position.y = 0.012;

  const trimRingMat = new THREE.MeshBasicMaterial({ color: pal.trimHex, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const centerInnerRing = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.35, 36), trimRingMat);
  centerInnerRing.rotation.x = -Math.PI / 2;
  centerInnerRing.position.y = 0.012;

  const midDivider = new THREE.Mesh(
    new THREE.PlaneGeometry(0.07, pitD - 1.0),
    new THREE.MeshBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  midDivider.rotation.x = -Math.PI / 2;
  midDivider.position.y = 0.01;
  const horizDivider = new THREE.Mesh(
    new THREE.PlaneGeometry(pitW - 1.4, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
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
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.56, side: THREE.DoubleSide })
    );
    dockRing.rotation.x = -Math.PI / 2;
    dockRing.rotation.z = Math.PI / 4;
    dockRing.position.set(x, 0.014, 0);
    scene.add(dockRing);
  });

  // Team LED Perimeter Strips on Left & Right Inner Walls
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

  const trimLedMat = new THREE.MeshBasicMaterial({ color: pal.trimHex, toneMapped: false });

  const wallSpecs: [number, number, number, number][] = [
    [0, -pitD / 2 - 0.2, pitW + 0.8, 0.4],
    [0, pitD / 2 + 0.2, pitW + 0.8, 0.4],
    [-pitW / 2 - 0.2, 0, 0.4, pitD],
    [pitW / 2 + 0.2, 0, 0.4, pitD],
  ];
  wallSpecs.forEach(([wx, wz, bw, bd], idx) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.58, bd), wallMat);
    wall.position.set(wx, 0.29, wz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);

    const capRail = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.06, 0.08, bd + 0.06), railTrimMat);
    capRail.position.set(wx, 0.59, wz);
    scene.add(capRail);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.92, bd * 0.4), glassMat);
    glass.position.set(wx, 1.05, wz);
    scene.add(glass);

    const topFrame = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.04, 0.09, bd * 0.65), railTrimMat);
    topFrame.position.set(wx, 1.54, wz);
    scene.add(topFrame);

    if (idx < 2) {
      const trimLed = new THREE.Mesh(new THREE.BoxGeometry(pitW - 2.6, 0.06, 0.06), trimLedMat);
      trimLed.position.set(0, 0.44, idx === 0 ? wz + 0.21 : wz - 0.21);
      scene.add(trimLed);

      [-11.4, -5.7, 0, 5.7, 11.4].forEach((rx) => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.98, 0.24), railTrimMat);
        rib.position.set(rx, 1.04, wz);
        scene.add(rib);
      });
    } else {
      [-5.2, 0, 5.2].forEach((rz) => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.98, 0.14), railTrimMat);
        rib.position.set(wx, 1.04, rz);
        scene.add(rib);
      });
    }
  });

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

  // Corner Gusset Bumpers + Strobes + Conduits
  const beaconMeshes: THREE.Mesh[] = [];
  const conduitMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.75 });
  [
    [-pitW / 2 + 0.18, -pitD / 2 + 0.18],
    [pitW / 2 - 0.18, -pitD / 2 + 0.18],
    [-pitW / 2 + 0.18, pitD / 2 - 0.18],
    [pitW / 2 - 0.18, pitD / 2 - 0.18],
  ].forEach(([cx, cz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.8, 1.62, 8), hazardMat);
    post.rotation.y = Math.PI / 8;
    post.position.set(cx, 0.81, cz);
    post.castShadow = true;
    post.receiveShadow = true;

    const postCap = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.1, 8), railTrimMat);
    postCap.rotation.y = Math.PI / 8;
    postCap.position.set(cx, 1.64, cz);

    const strobe = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.08, 0.34),
      new THREE.MeshBasicMaterial({ color: pal.trimHex, transparent: true, opacity: 0.9, toneMapped: false })
    );
    strobe.position.set(cx, 1.7, cz);
    beaconMeshes.push(strobe);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.2, 8), conduitMat);
    pipe.position.set(cx * 1.11, -0.18, cz * 1.11);
    pipe.rotation.z = Math.PI / 2;
    pipe.rotation.y = Math.atan2(cz, cx);

    addContactShadow(cx * 0.95, cz * 0.95, 2.4);
    scene.add(post, postCap, strobe, pipe);
  });

  // Overhead 4-Pod Multi-Cell LED Stadium Light Rig + Volumetric Beams
  const rigSpotlights: { spot: THREE.SpotLight; baseIntensity: number; role: 'left' | 'right' | 'beam'; beamMat: THREE.ShaderMaterial }[] = [];
  const beamConeHeight = 14.5;
  const beamConeGeo = new THREE.ConeGeometry(4.6, beamConeHeight, 28, 1, true);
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

  const overheadPods: { pos: [number, number, number]; target: [number, number, number]; color: number; role: 'left' | 'right' | 'beam' }[] = [
    { pos: [-13.5, 11.4, -12.6], target: [-4.8, 0, -1.8], color: pal.leftSpot, role: 'left' },
    { pos: [13.5, 11.4, -12.6], target: [4.8, 0, -1.8], color: pal.rightSpot, role: 'right' },
    { pos: [-17.5, 11.6, 11.2], target: [-4.8, 0, 2.2], color: pal.beamHex, role: 'beam' },
    { pos: [17.5, 11.6, 11.2], target: [4.8, 0, 2.2], color: pal.beamHex, role: 'beam' },
  ];

  overheadPods.forEach(({ pos, target, color, role }) => {
    const podGroup = new THREE.Group();
    podGroup.position.set(pos[0], pos[1], pos[2]);
    podGroup.lookAt(target[0], target[1], target[2]);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.68, 0.4), wallMat);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.58, 0.08), railTrimMat);
    bezel.position.z = 0.18;
    podGroup.add(housing, bezel);

    const cellMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const cell = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.2), cellMat);
        cell.position.set(-0.42 + c * 0.42, -0.14 + r * 0.26, 0.23);
        podGroup.add(cell);
      }
    }
    scene.add(podGroup);

    const spot = new THREE.SpotLight(color, 42, 46, Math.PI / 5.8, 0.72, 1.28);
    spot.position.set(pos[0], pos[1], pos[2]);
    spot.target.position.set(target[0], target[1], target[2]);
    scene.add(spot, spot.target);

    const beamMat = makeVolumetricMat(color, 0.15);
    const beam = new THREE.Mesh(beamConeGeo, beamMat);
    beam.position.set(pos[0], pos[1], pos[2]);
    beam.lookAt(target[0], target[1], target[2]);
    scene.add(beam);
    rigSpotlights.push({ spot, baseIntensity: 42, role, beamMat });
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

  // Pit-side Outer Safety Catwalk Railings
  const railGeoLong = new THREE.BoxGeometry(pitW + 3.8, 0.06, 0.06);
  const railGeoShort = new THREE.BoxGeometry(0.06, 0.06, pitD + 3.2);
  [-pitD / 2 - 1.65, pitD / 2 + 1.65].forEach((rz) => {
    const rail = new THREE.Mesh(railGeoLong, railTrimMat);
    rail.position.set(0, 0.28, rz);
    envGroup.add(rail);
    for (let rx = -16; rx <= 16; rx += 3.2) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.08), railTrimMat);
      st.position.set(rx, 0.04, rz);
      envGroup.add(st);
    }
  });
  [-pitW / 2 - 1.85, pitW / 2 + 1.85].forEach((rx) => {
    const rail = new THREE.Mesh(railGeoShort, railTrimMat);
    rail.position.set(rx, 0.28, 0);
    envGroup.add(rail);
    for (let rz = -9; rz <= 9; rz += 3) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.08), railTrimMat);
      st.position.set(rx, 0.04, rz);
      envGroup.add(st);
    }
  });

  const trussTubeMat = new THREE.MeshBasicMaterial({ color: pal.leftSpot, toneMapped: false, transparent: true, opacity: 0.72 });
  const buildLatticeTrussColumn = (px: number, pz: number, h: number) => {
    const g = new THREE.Group();
    g.position.set(px, -0.35, pz);
    const w = 0.95;
    const chordGeo = new THREE.BoxGeometry(0.12, h, 0.12);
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
    const rungCount = Math.floor(h / 1.6);
    for (let r = 1; r <= rungCount; r++) {
      const ry = r * 1.6;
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
    const lightTube = new THREE.Mesh(new THREE.BoxGeometry(0.09, h * 0.65, 0.09), trussTubeMat);
    lightTube.position.set(px > 0 ? -0.5 : 0.5, h * 0.42, pz > 0 ? -0.5 : 0.5);
    g.add(lightTube);
    envGroup.add(g);
  };

  const colPositions: [number, number][] = [
    [-20.4, -13.6],
    [20.4, -13.6],
    [-20.4, 13.6],
    [20.4, 13.6],
    [-29.5, -22.5],
    [29.5, -22.5],
    [-29.5, 22.5],
    [29.5, 22.5],
  ];
  colPositions.forEach(([px, pz]) => buildLatticeTrussColumn(px, pz, 15.6));

  // Overhead North Truss Bridge & Live Jumbotron
  const topChord = new THREE.Mesh(new THREE.BoxGeometry(41.8, 0.24, 0.95), steelGirderMat);
  topChord.position.set(0, 11.95, -13.6);
  const botChord = new THREE.Mesh(new THREE.BoxGeometry(41.8, 0.24, 0.95), steelGirderMat);
  botChord.position.set(0, 11.1, -13.6);
  envGroup.add(topChord, botChord);
  for (let tx = -19.8; tx <= 19.8; tx += 2.2) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.85, 0.78), steelGirderMat);
    strut.position.set(tx, 11.52, -13.6);
    envGroup.add(strut);
  }

  const jumbotron = createJumbotronTexture({ ...initialJumbotron, accentCss: pal.trimCss });
  const jumbotronHousing = new THREE.Mesh(new THREE.BoxGeometry(14.8, 3.9, 0.7), wallMat);
  jumbotronHousing.position.set(0, 9.1, -13.6);
  const jumbotronScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(14.0, 3.4),
    new THREE.MeshBasicMaterial({ map: jumbotron.texture })
  );
  jumbotronScreen.position.set(0, 9.1, -13.22);
  const jumbotronFrame = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.14, 0.78), trimLedMat);
  jumbotronFrame.position.set(0, 11.12, -13.6);
  envGroup.add(jumbotronHousing, jumbotronScreen, jumbotronFrame);

  // Bleacher Banks + Crowd Flashes
  const crowdFlashes: { mesh: THREE.Mesh; timer: number }[] = [];
  const flashGeo = new THREE.SphereGeometry(0.09, 6, 6);
  const bleacherAccents: { mat: THREE.MeshBasicMaterial; role: 'ring' | 'left' | 'right' | 'trim' }[] = [];
  const buildBleacherBank = (
    length: number,
    tiers: number,
    originX: number,
    originZ: number,
    rotY: number,
    accentHex: number,
    role: 'ring' | 'left' | 'right' | 'trim'
  ) => {
    const bank = new THREE.Group();
    bank.position.set(originX, -0.35, originZ);
    bank.rotation.y = rotY;
    const accentMat = new THREE.MeshBasicMaterial({ color: accentHex, toneMapped: false, transparent: true, opacity: 0.75 });
    bleacherAccents.push({ mat: accentMat, role });
    const seatRowMat = new THREE.MeshStandardMaterial({ color: 0x162030, roughness: 0.7, metalness: 0.3 });
    for (let t = 0; t < tiers; t++) {
      const stepH = 0.9 + t * 0.88;
      const stepZ = t * 1.65;
      const bench = new THREE.Mesh(new THREE.BoxGeometry(length, stepH, 1.55), bleacherMat);
      bench.position.set(0, stepH * 0.5, -stepZ);
      bench.receiveShadow = true;
      bank.add(bench);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(length - 0.5, 0.055, 0.06), accentMat);
      strip.position.set(0, stepH - 0.05, -stepZ + 0.78);
      bank.add(strip);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(length - 0.8, 0.26, 0.15), seatRowMat);
      rail.position.set(0, stepH + 0.17, -stepZ - 0.5);
      bank.add(rail);

      for (let f = 0; f < 4; f++) {
        const fx = -length * 0.42 + Math.random() * length * 0.84;
        const flash = new THREE.Mesh(
          flashGeo,
          new THREE.MeshBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 0, toneMapped: false })
        );
        flash.position.set(fx, stepH + 0.45, -stepZ);
        bank.add(flash);
        crowdFlashes.push({ mesh: flash, timer: Math.random() * 4 });
      }
    }
    envGroup.add(bank);
  };

  buildBleacherBank(38, 4, 0, -14.8, 0, pal.ringHex, 'ring');
  buildBleacherBank(22.5, 3, -22.2, 0, Math.PI / 2, pal.leftSpot, 'left');
  buildBleacherBank(22.5, 3, 22.2, 0, -Math.PI / 2, pal.rightSpot, 'right');
  buildBleacherBank(36, 3, 0, 24.5, Math.PI, pal.trimHex, 'trim');

  // Hangar Bulkhead Walls
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(84, 19, 0.9), hangarWallMat);
  northWall.position.set(0, 9.0, -32.5);
  const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.9, 19, 72), hangarWallMat);
  westWall.position.set(-39.5, 9.0, 0);
  const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.9, 19, 72), hangarWallMat);
  eastWall.position.set(39.5, 9.0, 0);
  const southWall = new THREE.Mesh(new THREE.BoxGeometry(84, 19, 0.9), hangarWallMat);
  southWall.position.set(0, 9.0, 32.5);
  envGroup.add(northWall, westWall, eastWall, southWall);

  // Enclosed Roof Rafters & Canopy (hidden in top-down camera)
  const ceilingGroup = new THREE.Group();
  const roofPanelMat = new THREE.MeshStandardMaterial({ color: 0x070a12, roughness: 0.9, metalness: 0.3 });
  const ceilingSlab = new THREE.Mesh(new THREE.PlaneGeometry(84, 72), roofPanelMat);
  ceilingSlab.rotation.x = Math.PI / 2;
  ceilingSlab.position.y = 18.2;
  ceilingGroup.add(ceilingSlab);
  [-21, -10.5, 0, 10.5, 21].forEach((rx) => {
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.72, 68), steelGirderMat);
    rafter.position.set(rx, 17.4, 0);
    ceilingGroup.add(rafter);
  });
  const southRig = new THREE.Mesh(new THREE.BoxGeometry(36, 0.48, 0.48), steelGirderMat);
  southRig.position.set(0, 11.9, 11.2);
  const westRig = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 25), steelGirderMat);
  westRig.position.set(-17.5, 11.75, -0.7);
  const eastRig = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 25), steelGirderMat);
  eastRig.position.set(17.5, 11.75, -0.7);
  ceilingGroup.add(southRig, westRig, eastRig);
  scene.add(ceilingGroup);
  scene.add(envGroup);

  const applyTheme = (theme: ArenaTheme, jumbotronOpts: Omit<JumbotronRenderOpts, 'accentCss'>) => {
    currentTheme = theme;
    pal = ARENA_THEME_PALETTES[theme];
    (scene.background as THREE.Color).setHex(pal.bg);
    fog.color.setHex(pal.bg);
    fog.density = pal.fogDensity;

    hemiLight.color.setHex(pal.hemiSky);
    hemiLight.groundColor.setHex(pal.hemiGround);
    keyLight.color.setHex(pal.keyColor);
    blueSpot.color.setHex(pal.leftSpot);
    redSpot.color.setHex(pal.rightSpot);

    outerDeckMat.color.setHex(pal.outerFloor);
    wallMat.color.setHex(pal.wallColor);
    apronMat.color.setHex(pal.wallColor);
    hangarWallMat.color.setHex(pal.wallColor);
    steelGirderMat.color.setHex(pal.trussColor);

    floorMat.color.setHex(pal.floorTint);
    floorMat.map = theme === 'cyber' ? textures.cyberMap : textures.arenaFloorMap;
    floorMat.roughness = theme === 'scrapyard' ? 0.85 : 0.72;
    floorMat.metalness = theme === 'scrapyard' ? 0.56 : 0.72;
    floorMat.clearcoat = theme === 'scrapyard' ? 0.12 : 0.28;
    floorMat.needsUpdate = true;

    ringMat.color.setHex(pal.ringHex);
    trimRingMat.color.setHex(pal.trimHex);
    trimLedMat.color.setHex(pal.trimHex);
    trussTubeMat.color.setHex(pal.leftSpot);

    for (const bc of beaconMeshes) {
      (bc.material as THREE.MeshBasicMaterial).color.setHex(pal.trimHex);
    }
    for (const rs of rigSpotlights) {
      const c = rs.role === 'left' ? pal.leftSpot : rs.role === 'right' ? pal.rightSpot : pal.beamHex;
      rs.spot.color.setHex(c);
      (rs.beamMat.uniforms.uColor.value as THREE.Color).setHex(c);
    }
    for (const ba of bleacherAccents) {
      const c = ba.role === 'ring' ? pal.ringHex : ba.role === 'left' ? pal.leftSpot : ba.role === 'right' ? pal.rightSpot : pal.trimHex;
      ba.mat.color.setHex(c);
    }
    jumbotron.update({ ...jumbotronOpts, accentCss: pal.trimCss });
  };

  return {
    ceilingGroup,
    applyTheme,
    updateJumbotron: (opts) => jumbotron.update({ ...opts, accentCss: ARENA_THEME_PALETTES[currentTheme].trimCss }),
    stepAmbient: (dt, hitFlashBoost) => {
      for (const rs of rigSpotlights) {
        rs.spot.intensity = rs.baseIntensity + hitFlashBoost * 28;
      }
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
    },
    addContactShadow,
    dispose: () => {
      jumbotron.texture.dispose();
    },
  };
}
