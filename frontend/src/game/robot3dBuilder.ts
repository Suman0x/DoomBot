import * as THREE from 'three';
import {
  BattleWeaponType,
  COMPONENT_MAP,
  PlacedComponent,
  RobotAppearance,
  RobotDesign,
} from '@doombot/shared';
import { ProceduralTextureSet } from './robot3dMaterials';

export interface Combat3DRig {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  hullMat: THREE.MeshPhysicalMaterial;
  baseHullColor: THREE.Color;
  wheelMeshes: THREE.Object3D[];
  coolingFans: THREE.Object3D[];
  debrisParts: THREE.Object3D[];
  lidarTurret?: THREE.Object3D;
  spinnerWeapon?: THREE.Object3D;
  pistonHead?: THREE.Object3D;
  thrusterFlames: THREE.Mesh[];
  shieldBubble: THREE.Mesh;
  auraRing: THREE.Mesh;
}

const COMP_SCALE = 0.0145; // scales workshop coords (-100..100) into ~1.45 unit combat bot

/** Creates a chamfered, beveled armored hull geometry tailored to chassis class. */
export function createBeveledHullGeometry(
  cw: number,
  ch: number,
  cl: number,
  chassisType: string
): THREE.BufferGeometry {
  const hw = cw * 0.48;
  const hl = cl * 0.48;
  const bevel = Math.min(0.055, ch * 0.16);
  const shape = new THREE.Shape();

  if (chassisType === 'body_heavy' || chassisType === 'body_juggernaut' || chassisType === 'body_brawler') {
    const cx = chassisType === 'body_brawler' ? hw * 0.22 : hw * 0.34;
    const cz = chassisType === 'body_brawler' ? hl * 0.22 : hl * 0.28;
    shape.moveTo(-hw + cx, -hl);
    shape.lineTo(hw - cx, -hl);
    shape.lineTo(hw, -hl + cz);
    shape.lineTo(hw, hl - cz);
    shape.lineTo(hw - cx, hl);
    shape.lineTo(-hw + cx, hl);
    shape.lineTo(-hw, hl - cz);
    shape.lineTo(-hw, -hl + cz);
    shape.closePath();
  } else if (chassisType === 'body_spider' || chassisType === 'body_orbital') {
    const rx = hw * 0.96;
    const rz = hl * 0.96;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      const sx = Math.cos(a) * rx;
      const sy = Math.sin(a) * rz;
      if (i === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    }
    shape.closePath();
  } else if (chassisType === 'body_racing' || chassisType === 'body_lightweight' || chassisType === 'body_stealth' || chassisType === 'body_interceptor') {
    const noseW = hw * 0.48;
    const chm = Math.min(hw, hl) * 0.14;
    shape.moveTo(-noseW, -hl);
    shape.lineTo(noseW, -hl);
    shape.lineTo(hw, -hl * 0.12);
    shape.lineTo(hw, hl - chm);
    shape.lineTo(hw - chm, hl);
    shape.lineTo(-hw + chm, hl);
    shape.lineTo(-hw, hl - chm);
    shape.lineTo(-hw, -hl * 0.12);
    shape.closePath();
  } else {
    const chm = Math.min(hw, hl) * 0.18;
    shape.moveTo(-hw + chm, -hl);
    shape.lineTo(hw - chm, -hl);
    shape.lineTo(hw, -hl + chm);
    shape.lineTo(hw, hl - chm);
    shape.lineTo(hw - chm, hl);
    shape.lineTo(-hw + chm, hl);
    shape.lineTo(-hw, hl - chm);
    shape.lineTo(-hw, -hl + chm);
    shape.closePath();
  }

  const extrudeDepth = Math.max(0.08, ch - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  // Orient shape (X, Y) -> (X, -Z), extrude +Z -> +Y so front (-hl) points toward -Z forward
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return geo;
}

/** Places all hex bolts across an assembly using a single InstancedMesh draw call. */
export function addInstancedHexBolts(
  parent: THREE.Object3D,
  positions: [number, number, number][],
  mat: THREE.Material,
  radius = 0.022,
  height = 0.024
) {
  if (!positions.length) return;
  const geo = new THREE.CylinderGeometry(radius, radius, height, 6);
  const inst = new THREE.InstancedMesh(geo, mat, positions.length);
  const dummy = new THREE.Object3D();
  positions.forEach(([x, y, z], idx) => {
    dummy.position.set(x, y, z);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  parent.add(inst);
}

/** Builds upper/lower suspension arms and angled coilover strut between chassis & wheel hub. */
export function buildSuspensionAssembly(
  parent: THREE.Object3D,
  wheelX: number,
  wheelZ: number,
  innerX: number,
  sideSign: number,
  steelMat: THREE.Material,
  coilMat: THREE.Material,
  darkMat: THREE.Material,
  yPos = 0.25
) {
  const span = Math.max(0.14, Math.abs(wheelX - innerX));
  const midX = (wheelX + innerX) * 0.5;

  // Lower & upper wishbone arms
  [-0.04, 0.06].forEach((dy, idx) => {
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(span, 0.028, idx === 0 ? 0.11 : 0.075),
      idx === 0 ? steelMat : darkMat
    );
    arm.position.set(midX, yPos + dy, wheelZ);
    parent.add(arm);
  });

  // Angled shock damper + coil spring rings
  const shockGrp = new THREE.Group();
  shockGrp.position.set(midX, yPos + 0.11, wheelZ);
  shockGrp.rotation.z = sideSign * 0.58;
  const damper = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, span * 0.92, 8), steelMat);
  shockGrp.add(damper);
  for (let r = -2; r <= 2; r++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 6, 12), coilMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = r * 0.026;
    shockGrp.add(ring);
  }
  parent.add(shockGrp);
}

/** Builds a shrouded cooling fan with multi-blade rotating rotor. */
export function buildCoolingFanAssembly(
  steelMat: THREE.Material,
  bladeMat: THREE.Material,
  accentMat: THREE.Material,
  radius = 0.13
): { group: THREE.Group; rotor: THREE.Group } {
  const group = new THREE.Group();
  const shroud = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.022, 8, 20), steelMat);
  shroud.rotation.x = Math.PI / 2;
  group.add(shroud);

  const rotor = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.28, radius * 0.28, 0.03, 12), accentMat);
  rotor.add(hub);
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.7, 0.012, radius * 0.26), bladeMat);
    blade.position.set(Math.cos(a) * radius * 0.45, 0, Math.sin(a) * radius * 0.45);
    blade.rotation.y = -a;
    blade.rotation.x = 0.36;
    rotor.add(blade);
  }
  group.add(rotor);
  return { group, rotor };
}

export function buildCombat3DRobot(opts: {
  chassisType?: string;
  components?: PlacedComponent[];
  appearance?: Partial<RobotAppearance>;
  weaponType: BattleWeaponType;
  textures: ProceduralTextureSet;
  fallbackPrimary?: string;
  fallbackLed?: string;
}): Combat3DRig {
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  const wheelMeshes: THREE.Object3D[] = [];
  const coolingFans: THREE.Object3D[] = [];
  const debrisParts: THREE.Object3D[] = [];
  const registerDebris = (part: THREE.Object3D) => {
    part.userData.origPos = part.position.clone();
    part.userData.origRot = part.rotation.clone();
    debrisParts.push(part);
  };
  const thrusterFlames: THREE.Mesh[] = [];
  let lidarTurret: THREE.Object3D | undefined;
  let spinnerWeapon: THREE.Object3D | undefined;
  let pistonHead: THREE.Object3D | undefined;

  const chassisType = opts.chassisType || 'body_basic';
  const components = opts.components || [];
  const app = opts.appearance;
  const primary = new THREE.Color(app?.primaryColor || opts.fallbackPrimary || '#27272A');
  const secondary = new THREE.Color(app?.secondaryColor || '#334155');
  const led = new THREE.Color(app?.ledColor || opts.fallbackLed || '#A3E635');
  const skin = app?.skin || 'matte_carbon';

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: skin === 'hazard_stripe' || skin === 'cyber_grid' ? 0xffffff : primary,
    map: skin === 'hazard_stripe' ? opts.textures.hazardMap : skin === 'cyber_grid' ? opts.textures.cyberMap : null,
    normalMap: opts.textures.panelNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    bumpMap: skin === 'brushed_titanium' ? opts.textures.brushedBump : opts.textures.carbonBump,
    bumpScale: 0.012,
    roughnessMap: opts.textures.armorRoughness,
    roughness: skin === 'brushed_titanium' ? 0.3 : 0.48,
    metalness: skin === 'brushed_titanium' ? 0.85 : 0.58,
    clearcoat: skin === 'matte_carbon' ? 0.28 : 0.14,
    clearcoatRoughness: 0.35,
    envMapIntensity: 1.25,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: secondary,
    normalMap: opts.textures.panelNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: opts.textures.armorRoughness,
    roughness: 0.38,
    metalness: 0.72,
    envMapIntensity: 1.15,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    bumpMap: opts.textures.brushedBump,
    bumpScale: 0.008,
    roughness: 0.24,
    metalness: 0.92,
    envMapIntensity: 1.25,
  });

  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.26,
    metalness: 0.88,
    envMapIntensity: 1.15,
  });

  const pcbMat = new THREE.MeshStandardMaterial({
    color: 0x064e3b,
    roughness: 0.42,
    metalness: 0.28,
  });

  const darkRubberMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    normalMap: opts.textures.tireNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    bumpMap: opts.textures.tireBump,
    bumpScale: 0.025,
    roughness: 0.84,
    metalness: 0.1,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.35,
    metalness: 0.55,
  });

  const ledMat = new THREE.MeshStandardMaterial({
    color: led,
    emissive: led,
    emissiveIntensity: 1.95,
    roughness: 0.18,
  });

  const chassisDef = COMPONENT_MAP[chassisType] || COMPONENT_MAP['body_basic'];
  const cw = chassisDef.width * COMP_SCALE;
  const cl = chassisDef.height * COMP_SCALE;
  const ch =
    chassisType === 'body_heavy' || chassisType === 'body_juggernaut' || chassisType === 'boss_furnace_jaw'
      ? 0.42
      : chassisType === 'body_racing' || chassisType === 'boss_razor_wing'
        ? 0.24
        : chassisType === 'boss_tesla_pylon'
          ? 0.46
          : chassisType === 'boss_recon_trike'
            ? 0.28
            : 0.33;
  const chassisY = 0.34;

  // Lower dark steel belly skid plate + reinforced bumpers
  const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.92, 0.05, cl * 0.94), steelMat);
  skidPlate.position.y = chassisY - ch / 2 - 0.015;
  skidPlate.castShadow = true;
  bodyTilt.add(skidPlate);

  // Beveled Sculpted Armor Hull (no flat boxes)
  const hullGeo = createBeveledHullGeometry(cw, ch, cl, chassisType);
  const hull = new THREE.Mesh(hullGeo, primaryMat);
  hull.position.y = chassisY;
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyTilt.add(hull);

  // Apex Sovereign & Void Phantom custom combat chassis armor
  if (chassisType === 'body_apex_sovereign' || chassisType === 'boss_viper_fang') {
    const aGold = new THREE.MeshStandardMaterial({
      color: chassisType === 'boss_viper_fang' ? 0x10b981 : 0xe8bc4a,
      emissive: chassisType === 'boss_viper_fang' ? 0x064e3b : 0x5a3d08,
      emissiveIntensity: 0.35,
      metalness: 0.88,
      roughness: 0.2,
    });
    const aViolet = new THREE.MeshStandardMaterial({
      color: chassisType === 'boss_viper_fang' ? 0x6ee7b7 : 0xd8b4fe,
      emissive: chassisType === 'boss_viper_fang' ? 0x10b981 : 0xa855f7,
      emissiveIntensity: 1.9,
    });
    [-1, 1].forEach((side) => {
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.24, ch * 0.9, cl * 0.66), secondaryMat);
      pauldron.position.set(side * (cw * 0.52), chassisY + 0.08, -0.02);
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.62, 4), aGold);
      wing.position.set(side * (cw * 0.62), chassisY + 0.34, 0.16);
      wing.rotation.z = side * -0.62;
      bodyTilt.add(pauldron, wing);
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), aViolet);
    gem.position.set(0, chassisY + 0.02, -cl * 0.54);
    bodyTilt.add(gem);
  }
  if (chassisType === 'body_void_phantom' || chassisType === 'boss_glacier_stalker') {
    const isGlacier = chassisType === 'boss_glacier_stalker';
    const vPlasma = new THREE.MeshStandardMaterial({
      color: isGlacier ? 0xbae6fd : 0xe879f9,
      emissive: isGlacier ? 0x0284c7 : 0xa855f7,
      emissiveIntensity: 2.0,
    });
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, cl * 0.52), secondaryMat);
      wing.position.set(side * (cw * 0.62), chassisY + 0.06, 0.1);
      wing.rotation.y = side * -0.45;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.05), vPlasma);
      edge.position.set(side * (cw * 0.62), chassisY + 0.08, -0.08);
      edge.rotation.y = side * -0.45;
      bodyTilt.add(wing, edge);
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(cw * 0.44, 0.025, 8, 24), vPlasma);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, chassisY + ch * 0.55 + 0.12, 0.08);
    bodyTilt.add(halo);
  }

  // ===== STORY BOSS EXCLUSIVE 3D PARTS (NOT AVAILABLE IN WORKSHOP) =====
  if (chassisType === 'boss_recon_trike') {
    // Level 1: Volt-01 Scout — outrigger boom arms, side battery canisters, tri-antenna comms mast
    const skyGlow = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 1.7 });
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.32 });
    [-1, 1].forEach((side) => {
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.72), slateMat);
      boom.position.set(side * (cw * 0.56), chassisY + 0.02, -0.22);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 10), secondaryMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(side * (cw * 0.62), chassisY + 0.02, 0.12);
      const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.45, 8), skyGlow);
      cell.rotation.x = Math.PI / 2;
      cell.position.set(side * (cw * 0.62), chassisY + 0.02, 0.12);
      const noseProng = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 6), skyGlow);
      noseProng.rotation.x = -Math.PI / 2;
      noseProng.position.set(side * (cw * 0.56), chassisY + 0.02, -0.68);
      bodyTilt.add(boom, pod, cell, noseProng);
    });
    // Tri-antenna comms mast
    [-0.14, 0, 0.14].forEach((ox, i) => {
      const mastH = i === 1 ? 0.68 : 0.44;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, mastH, 6), slateMat);
      mast.position.set(ox, chassisY + ch * 0.5 + mastH / 2 + 0.06, cl * 0.28);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), skyGlow);
      tip.position.set(ox, chassisY + ch * 0.5 + mastH + 0.07, cl * 0.28);
      bodyTilt.add(mast, tip);
    });
  } else if (chassisType === 'boss_razor_wing') {
    // Level 2: Razorback Striker — swept delta blades, twin front saw mandibles, dorsal shark fin, afterburners
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.75, metalness: 0.85, roughness: 0.18 });
    const exhaustMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 2.2 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.78, roughness: 0.26 });
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.045, 0.58), darkMetal);
      wing.position.set(side * (cw * 0.76), chassisY + 0.06, 0.12);
      wing.rotation.y = side * -0.52;
      wing.rotation.z = side * 0.1;
      const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.025, 0.06), bladeMat);
      wingEdge.position.set(side * (cw * 0.76), chassisY + 0.07, -0.14);
      wingEdge.rotation.y = side * -0.52;
      // Twin front mandible blades
      const mandible = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.66, 4), bladeMat);
      mandible.rotation.x = -Math.PI / 2;
      mandible.rotation.z = side * 0.2;
      mandible.position.set(side * (cw * 0.34), chassisY - 0.02, -cl * 0.66);
      // Twin rear afterburners
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.28, 12), darkMetal);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(side * (cw * 0.28), chassisY + 0.05, cl * 0.56);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.42, 8), exhaustMat);
      flame.rotation.x = Math.PI / 2;
      flame.position.set(side * (cw * 0.28), chassisY + 0.05, cl * 0.8);
      bodyTilt.add(wing, wingEdge, mandible, nozzle, flame);
    });
    // Dorsal shark fin
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.52, 0.56), bladeMat);
    fin.position.set(0, chassisY + ch * 0.5 + 0.26, 0.14);
    fin.rotation.x = -0.35;
    bodyTilt.add(fin);
  } else if (chassisType === 'boss_furnace_jaw') {
    // Level 4: Cinder Maw — hinged furnace jaws, twin smokestack exhaust chimneys, glowing magma core
    const magmaMat = new THREE.MeshStandardMaterial({ color: 0xfdba74, emissive: 0xea580c, emissiveIntensity: 2.3 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x292524, metalness: 0.72, roughness: 0.42 });
    const rustAccent = new THREE.MeshStandardMaterial({ color: 0xc2410c, metalness: 0.55, roughness: 0.36 });
    // Twin rear furnace smokestacks
    [-1, 1].forEach((side) => {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.74, 10), ironMat);
      stack.position.set(side * (cw * 0.36), chassisY + ch * 0.5 + 0.32, cl * 0.26);
      stack.rotation.x = 0.22;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.1, 10), magmaMat);
      cap.position.set(side * (cw * 0.36), chassisY + ch * 0.5 + 0.68, cl * 0.34);
      // Heavy hinged jaw crushers
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.64), ironMat);
      jaw.position.set(side * (cw * 0.38), chassisY - 0.04, -cl * 0.58);
      jaw.rotation.y = side * 0.18;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 4), rustAccent);
      tooth.rotation.x = -Math.PI / 2;
      tooth.position.set(side * (cw * 0.32), chassisY - 0.04, -cl * 0.9);
      // Flared heat-shield cowls
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, cl * 0.74), rustAccent);
      shield.position.set(side * (cw * 0.58), chassisY + 0.04, 0.04);
      shield.rotation.z = side * -0.24;
      bodyTilt.add(stack, cap, jaw, tooth, shield);
    });
    // Exposed glowing furnace grate across chest
    const core = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.52, 0.22, 0.08), magmaMat);
    core.position.set(0, chassisY + 0.02, -cl * 0.5);
    bodyTilt.add(core);
  } else if (chassisType === 'boss_glacier_stalker') {
    // Level 5: Glacier Fang — crystalline ice-shard shoulder spikes, cryo crown, harpoon spear rig
    const iceMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 1.45, metalness: 0.4, roughness: 0.12, transparent: true, opacity: 0.92 });
    const frostMetal = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.18 });
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 3; i++) {
        const shardH = 0.58 - i * 0.12;
        const shard = new THREE.Mesh(new THREE.ConeGeometry(0.08, shardH, 5), iceMat);
        shard.position.set(side * (cw * 0.54), chassisY + ch * 0.38 + shardH * 0.3, -0.18 + i * 0.22);
        shard.rotation.z = side * -0.42;
        shard.rotation.x = 0.22;
        bodyTilt.add(shard);
      }
    });
    // Dorsal cryo spine & barbed harpoon crown
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.54, 6), iceMat);
    crown.position.set(0, chassisY + ch * 0.5 + 0.3, -0.05);
    const spearShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.88, 8), frostMetal);
    spearShaft.rotation.x = Math.PI / 2;
    spearShaft.position.set(0, chassisY + 0.18, -cl * 0.68);
    const spearHead = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 4), iceMat);
    spearHead.rotation.x = -Math.PI / 2;
    spearHead.position.set(0, chassisY + 0.18, -cl * 1.14);
    bodyTilt.add(crown, spearShaft, spearHead);
  } else if (chassisType === 'boss_tesla_pylon') {
    // Level 6: Arc Weaver — triple dorsal Tesla coil spires, floating induction rings, orbiting capacitor orbs
    const arcMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x06b6d4, emissiveIntensity: 2.3 });
    const coilMetal = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.78, roughness: 0.25 });
    const copperRing = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.88, roughness: 0.2 });
    // Center tall Tesla spire + 2 side spires
    [
      { x: 0, z: 0.08, h: 0.86 },
      { x: -cw * 0.44, z: 0.16, h: 0.58 },
      { x: cw * 0.44, z: 0.16, h: 0.58 },
    ].forEach((sp) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, sp.h, 10), coilMetal);
      pole.position.set(sp.x, chassisY + ch * 0.5 + sp.h / 2, sp.z);
      bodyTilt.add(pole);
      for (let r = 0; r < 3; r++) {
        const torus = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 8, 18), copperRing);
        torus.rotation.x = Math.PI / 2;
        torus.position.set(sp.x, chassisY + ch * 0.5 + 0.16 + r * 0.16, sp.z);
        bodyTilt.add(torus);
      }
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 12), arcMat);
      orb.position.set(sp.x, chassisY + ch * 0.5 + sp.h + 0.06, sp.z);
      bodyTilt.add(orb);
    });
    // Wide hovering magnetic induction ring around chassis waist
    const waistRing = new THREE.Mesh(new THREE.TorusGeometry(cw * 0.72, 0.032, 8, 32), arcMat);
    waistRing.rotation.x = Math.PI / 2;
    waistRing.position.set(0, chassisY + 0.04, 0);
    bodyTilt.add(waistRing);
  } else if (chassisType === 'boss_viper_fang') {
    // Level 8: Viper Stalker — cobra hood collar, twin curved venom fangs, articulated scorpion stinger tail
    const venomMat = new THREE.MeshStandardMaterial({ color: 0x6ee7b7, emissive: 0x10b981, emissiveIntensity: 2.2 });
    const stealthMat = new THREE.MeshStandardMaterial({ color: 0x09090b, metalness: 0.82, roughness: 0.22 });
    [-1, 1].forEach((side) => {
      // Flared cobra hood plates
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.12), stealthMat);
      hood.position.set(side * (cw * 0.54), chassisY + 0.22, -cl * 0.18);
      hood.rotation.z = side * -0.4;
      hood.rotation.y = side * -0.35;
      const hoodEdge = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.045, 0.14), venomMat);
      hoodEdge.position.set(side * (cw * 0.58), chassisY + 0.42, -cl * 0.18);
      hoodEdge.rotation.z = side * -0.4;
      hoodEdge.rotation.y = side * -0.35;
      // Twin curved venom fang blades
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.78, 5), venomMat);
      fang.rotation.x = -Math.PI / 2 - 0.1;
      fang.rotation.z = side * 0.28;
      fang.position.set(side * (cw * 0.34), chassisY - 0.02, -cl * 0.76);
      bodyTilt.add(hood, hoodEdge, fang);
    });
    // Articulated scorpion tail arcing over the back
    const tailSegs = [
      { y: 0.34, z: 0.48, rx: 0.4 },
      { y: 0.62, z: 0.56, rx: 0.05 },
      { y: 0.88, z: 0.42, rx: -0.55 },
      { y: 1.0, z: 0.14, rx: -1.1 },
    ];
    tailSegs.forEach((seg) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.32), stealthMat);
      part.position.set(0, chassisY + seg.y, seg.z);
      part.rotation.x = seg.rx;
      bodyTilt.add(part);
    });
    const stinger = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.38, 6), venomMat);
    stinger.position.set(0, chassisY + 0.96, -0.14);
    stinger.rotation.x = -Math.PI / 2 - 0.35;
    bodyTilt.add(stinger);
  }

  // Side armored cheek skirts & reinforced rails (detachable on heavy hull damage)
  [-1, 1].forEach((side) => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, ch * 0.52, cl * 0.72), secondaryMat);
    skirt.position.set(side * (cw * 0.49), chassisY - 0.03, cl * 0.04);
    skirt.castShadow = true;
    bodyTilt.add(skirt);
    registerDebris(skirt);
  });

  // Top Electronics Deck on 4 Brass Standoffs + Heatsink + Spinning Cooling Fan
  const deckY = chassisY + ch / 2 + 0.045;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.72, 0.05, cl * 0.68), secondaryMat);
  deck.position.y = deckY;
  deck.castShadow = true;
  bodyTilt.add(deck);
  registerDebris(deck);

  [
    [-cw * 0.28, -cl * 0.26],
    [cw * 0.28, -cl * 0.26],
    [-cw * 0.28, cl * 0.26],
    [cw * 0.28, cl * 0.26],
  ].forEach(([sx, sz]) => {
    const standoff = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 8), copperMat);
    standoff.position.set(sx, chassisY + ch / 2 + 0.015, sz);
    bodyTilt.add(standoff);
  });

  const pcb = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.42, 0.025, cl * 0.32), pcbMat);
  pcb.position.set(0, deckY + 0.032, cl * 0.05);
  bodyTilt.add(pcb);

  // Aluminum heatsink fins + spinning turbine fan
  for (let f = -2; f <= 2; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.34, 0.045, 0.014), steelMat);
    fin.position.set(0, deckY + 0.05, cl * 0.14 + f * 0.038);
    bodyTilt.add(fin);
  }
  const fan = buildCoolingFanAssembly(steelMat, darkRubberMat, copperMat, Math.min(0.14, cw * 0.16));
  fan.group.position.set(0, deckY + 0.042, -cl * 0.16);
  bodyTilt.add(fan.group);
  coolingFans.push(fan.rotor);

  // Corner hex bolts across top deck & side rails (single InstancedMesh)
  addInstancedHexBolts(
    bodyTilt,
    [
      [-cw * 0.31, deckY + 0.032, -cl * 0.29],
      [cw * 0.31, deckY + 0.032, -cl * 0.29],
      [-cw * 0.31, deckY + 0.032, cl * 0.29],
      [cw * 0.31, deckY + 0.032, cl * 0.29],
      [-cw * 0.46, chassisY + 0.05, -cl * 0.22],
      [cw * 0.46, chassisY + 0.05, -cl * 0.22],
      [-cw * 0.46, chassisY + 0.05, cl * 0.22],
      [cw * 0.46, chassisY + 0.05, cl * 0.22],
    ],
    steelMat,
    0.022,
    0.022
  );

  // Braided hydraulic power conduits from rear battery bay into front weapon harness
  [-0.08, 0.08].forEach((hx, idx) => {
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hx * 1.4, deckY + 0.03, cl * 0.26),
      new THREE.Vector3(hx * 2.1, deckY + 0.09, 0),
      new THREE.Vector3(hx * 1.2, chassisY + 0.06, -cl * 0.38),
    ]);
    const hose = new THREE.Mesh(
      new THREE.TubeGeometry(hoseCurve, 12, 0.016, 6, false),
      idx === 0 ? copperMat : steelMat
    );
    bodyTilt.add(hose);
  });

  // Recessed armored optic bezel respecting Workshop eyeStyle selection
  const visorZ = chassisType === 'body_racing' || chassisType === 'body_lightweight' || chassisType === 'body_stealth' || chassisType === 'body_interceptor' ? -cl * 0.44 : -cl * 0.49;
  const eyeStyle = app?.eyeStyle || 'visor';
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.56, 0.11, 0.06), darkRubberMat);
  bezel.position.set(0, chassisY + ch * 0.14, visorZ);
  bodyTilt.add(bezel);
  if (eyeStyle === 'dual_optics') {
    [-cw * 0.14, cw * 0.14].forEach((ex) => {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.075, 12), ledMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(ex, chassisY + ch * 0.14, visorZ - 0.01);
      bodyTilt.add(lens);
    });
  } else if (eyeStyle === 'cyclops') {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), ledMat);
    eye.position.set(0, chassisY + ch * 0.14, visorZ - 0.018);
    bodyTilt.add(eye);
  } else if (eyeStyle === 'tactical') {
    [-cw * 0.17, 0, cw * 0.17].forEach((ex) => {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.11, 0.04, 0.075), ledMat);
      slit.position.set(ex, chassisY + ch * 0.14, visorZ - 0.01);
      bodyTilt.add(slit);
    });
  } else if (eyeStyle === 'matrix') {
    [-0.16, -0.055, 0.055, 0.16].forEach((ex) => {
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.075), ledMat);
      dot.position.set(ex * cw * 1.1, chassisY + ch * 0.14, visorZ - 0.01);
      bodyTilt.add(dot);
    });
  } else {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.46, 0.065, 0.07), ledMat);
    visor.position.set(0, chassisY + ch * 0.14, visorZ - 0.008);
    bodyTilt.add(visor);
  }

  // Appearance Accessories (Spoiler, Roll Cage, Antenna, Beacon)
  const acc = app?.accessory || 'none';
  if (acc === 'spoiler') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.95, 0.04, 0.2), secondaryMat);
    wing.position.set(0, chassisY + ch / 2 + 0.18, cl * 0.36);
    wing.rotation.x = -0.18;
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.08), steelMat);
    postL.position.set(-cw * 0.32, chassisY + ch / 2 + 0.09, cl * 0.36);
    const postR = postL.clone();
    postR.position.x = cw * 0.32;
    bodyTilt.add(wing, postL, postR);
    registerDebris(wing);
  } else if (acc === 'roll_cage') {
    const cage = new THREE.Mesh(
      new THREE.TorusGeometry(cw * 0.44, 0.032, 6, 16, Math.PI),
      steelMat
    );
    cage.position.set(0, chassisY + ch / 2 + 0.02, 0);
    bodyTilt.add(cage);
    registerDebris(cage);
  } else if (acc === 'antenna') {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.42, 6), steelMat);
    mast.position.set(cw * 0.3, chassisY + ch / 2 + 0.22, cl * 0.25);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), ledMat);
    tip.position.set(cw * 0.3, chassisY + ch / 2 + 0.44, cl * 0.25);
    bodyTilt.add(mast, tip);
    registerDebris(mast);
  } else if (acc === 'beacon') {
    const bc = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.1, 10), ledMat);
    bc.position.set(0, chassisY + ch / 2 + 0.08, cl * 0.2);
    bodyTilt.add(bc);
    registerDebris(bc);
  }

  // Rear Thrusters (always visible on combat chassis for boost feedback)
  [-cw * 0.28, cw * 0.28].forEach((tx) => {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.14, 12), steelMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(tx, chassisY - 0.02, cl / 2 + 0.05);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.42, 10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.7 })
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.set(tx, chassisY - 0.02, cl / 2 + 0.26);
    flame.scale.set(0.4, 0.2, 0.4);
    bodyTilt.add(nozzle, flame);
    thrusterFlames.push(flame);
  });

  // Drivetrain & Components
  let hasDrive = false;
  for (const placed of components) {
    const def = COMPONENT_MAP[placed.componentId];
    if (!def || def.category === 'body') continue;

    const px = placed.x * COMP_SCALE;
    const pz = placed.y * COMP_SCALE;

    if (def.category === 'movement') {
      hasDrive = true;
      const sideSign = px >= 0 ? 1 : -1;
      if (def.id !== 'move_hover_thruster') {
        const innerX = sideSign * Math.max(0.18, cw * 0.38);
        buildSuspensionAssembly(bodyTilt, px, pz, innerX, sideSign, steelMat, copperMat, darkRubberMat, 0.25);
      }

      if (def.id === 'move_hover_thruster' || def.id === 'move_vector_jets') {
        const isIon = def.id === 'move_vector_jets';
        const jetHex = isIon ? 0x06b6d4 : 0x38bdf8;
        const hoverGroup = new THREE.Group();
        hoverGroup.position.set(px, 0.28, pz);
        const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, isIon ? 0.28 : 0.2, 20, 1, true), secondaryMat);
        shroud.castShadow = true;
        if (isIon) shroud.rotation.x = Math.PI / 2;
        const rimCap = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 20), steelMat);
        if (isIon) rimCap.position.z = 0.13;
        else {
          rimCap.rotation.x = Math.PI / 2;
          rimCap.position.y = 0.09;
        }
        const glow = new THREE.Mesh(
          isIon ? new THREE.ConeGeometry(0.22, 0.46, 12) : new THREE.CylinderGeometry(0.22, 0.28, 0.18, 16),
          new THREE.MeshBasicMaterial({ color: jetHex, transparent: true, opacity: isIon ? 0.7 : 0.42 })
        );
        if (isIon) {
          glow.rotation.x = Math.PI / 2;
          glow.position.z = 0.36;
          thrusterFlames.push(glow);
        } else {
          glow.position.y = -0.15;
        }
        hoverGroup.add(shroud, rimCap, glow);
        bodyTilt.add(hoverGroup);
      } else if (def.id === 'move_gyro_spheres') {
        const orbGroup = new THREE.Group();
        orbGroup.position.set(px, 0.25, pz);
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 18, 18),
          new THREE.MeshStandardMaterial({ color: 0x4c1d95, metalness: 0.55, roughness: 0.25 })
        );
        sphere.castShadow = true;
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.27, 0.025, 8, 20),
          new THREE.MeshBasicMaterial({ color: 0xa78bfa })
        );
        halo.rotation.x = Math.PI / 2;
        orbGroup.add(sphere, halo);
        bodyTilt.add(orbGroup);
        wheelMeshes.push(sphere);
      } else if (def.id === 'move_quad_tracks') {
        const trackGroup = new THREE.Group();
        trackGroup.position.set(px, 0.23, pz);
        const belt = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 1.32), darkRubberMat);
        belt.castShadow = true;
        const armorSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.17, 1.18), secondaryMat);
        armorSkirt.position.y = 0.06;
        trackGroup.add(belt, armorSkirt);
        [-0.48, -0.16, 0.16, 0.48].forEach((rz) => {
          const rw = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 12), steelMat);
          rw.rotation.z = Math.PI / 2;
          rw.position.set(0, -0.05, rz);
          trackGroup.add(rw);
        });
        bodyTilt.add(trackGroup);
      } else if (def.id === 'move_hydraulic_leg') {
        const legGroup = new THREE.Group();
        legGroup.position.set(px, 0.24, pz);
        const hip = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 12), secondaryMat);
        hip.rotation.z = Math.PI / 2;
        hip.position.y = 0.12;
        const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.14), steelMat);
        thigh.position.set(sideSign * 0.07, 0.06, -0.08);
        thigh.rotation.x = 0.45;
        const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.28, 8), copperMat);
        piston.position.set(sideSign * 0.07, 0.02, 0.08);
        piston.rotation.x = -0.35;
        const shin = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.11), secondaryMat);
        shin.position.set(sideSign * 0.09, -0.1, 0);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.34), darkRubberMat);
        foot.position.set(sideSign * 0.09, -0.22, 0);
        legGroup.add(hip, thigh, piston, shin, foot);
        bodyTilt.add(legGroup);
      } else if (def.id === 'move_maglev_skid') {
        const skidGroup = new THREE.Group();
        skidGroup.position.set(px, 0.22, pz);
        const skidBody = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 1.12), darkRubberMat);
        skidBody.castShadow = true;
        const magPlate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.98), secondaryMat);
        magPlate.position.y = 0.11;
        skidGroup.add(skidBody, magPlate);
        [-0.32, 0, 0.32].forEach((cz) => {
          const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.36, 12), copperMat);
          coil.rotation.z = Math.PI / 2;
          coil.position.set(0, -0.04, cz);
          skidGroup.add(coil);
        });
        bodyTilt.add(skidGroup);
      } else if (def.id === 'move_quantum_treads') {
        const trackGroup = new THREE.Group();
        trackGroup.position.set(px, 0.22, pz);
        const obs = new THREE.MeshStandardMaterial({ color: 0x1b1529, metalness: 0.65, roughness: 0.3 });
        const gold = new THREE.MeshStandardMaterial({ color: 0xe8bc4a, metalness: 0.88, roughness: 0.22 });
        const vio = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, emissive: 0xa855f7, emissiveIntensity: 1.8 });
        const belt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 1.32), obs);
        belt.castShadow = true;
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 1.38), gold);
        skirt.position.y = 0.15;
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 1.1), vio);
        strip.position.y = 0.06;
        trackGroup.add(belt, skirt, strip);
        [-0.45, 0, 0.45].forEach((rz) => {
          const rw = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.36, 12), vio);
          rw.rotation.z = Math.PI / 2;
          rw.position.set(0, -0.05, rz);
          trackGroup.add(rw);
          wheelMeshes.push(rw);
        });
        bodyTilt.add(trackGroup);
      } else if (def.id === 'move_warp_thrusters') {
        const pod = new THREE.Group();
        pod.position.set(px, 0.24, pz);
        const cGlow = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 1.8 });
        const gold = new THREE.MeshStandardMaterial({ color: 0xe8bc4a, metalness: 0.88, roughness: 0.22 });
        const hull = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.92), steelMat);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.96), gold);
        trim.position.y = 0.11;
        const jet = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.46, 8), cGlow);
        jet.rotation.x = Math.PI / 2;
        jet.position.set(0, 0, 0.62);
        thrusterFlames.push(jet);
        pod.add(hull, trim, jet);
        bodyTilt.add(pod);
      } else if (def.shape === 'track') {
        const trackGroup = new THREE.Group();
        trackGroup.position.set(px, 0.22, pz);
        const belt = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 1.18), darkRubberMat);
        belt.castShadow = true;
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.15, 1.02), secondaryMat);
        skirt.position.y = 0.05;
        trackGroup.add(belt, skirt);
        [-0.4, 0, 0.4].forEach((rz) => {
          const rw = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.34, 12), steelMat);
          rw.rotation.z = Math.PI / 2;
          rw.position.set(0, -0.05, rz);
          trackGroup.add(rw);
        });
        bodyTilt.add(trackGroup);
      } else {
        const spinGroup = new THREE.Group();
        spinGroup.position.set(px, 0.25, pz);
        const wheelR = def.id === 'move_turbo_motor' ? 0.27 : 0.25;
        const wheelW = def.id === 'move_mecanum' || def.id === 'move_omni_drive' ? 0.26 : 0.23;

        const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 24), darkRubberMat);
        tire.rotation.z = Math.PI / 2;
        tire.castShadow = true;
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.64, wheelR * 0.64, wheelW + 0.015, 16), secondaryMat);
        rim.rotation.z = Math.PI / 2;
        const brakeRotor = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.54, wheelR * 0.54, wheelW + 0.022, 16), steelMat);
        brakeRotor.rotation.z = Math.PI / 2;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.24, wheelR * 0.24, wheelW + 0.045, 8), copperMat);
        hub.rotation.z = Math.PI / 2;
        spinGroup.add(tire, rim, brakeRotor, hub);

        // Brake caliper mounted cleanly inboard
        const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.1), caliperMat);
        caliper.position.set(px - sideSign * 0.07, 0.3, pz - 0.04);
        bodyTilt.add(caliper);

        if (def.id === 'move_mecanum' || def.id === 'move_omni_drive') {
          const rollerCount = def.id === 'move_mecanum' ? 8 : 10;
          for (let r = 0; r < rollerCount; r++) {
            const ang = (r * Math.PI * 2) / rollerCount;
            const roller = new THREE.Mesh(
              new THREE.CylinderGeometry(0.038, 0.038, wheelW * 0.72, 8),
              def.id === 'move_mecanum' ? copperMat : steelMat
            );
            roller.position.set(0, Math.cos(ang) * wheelR, Math.sin(ang) * wheelR);
            roller.rotation.x = ang;
            if (def.id === 'move_mecanum') roller.rotation.z = Math.PI / 4;
            spinGroup.add(roller);
          }
        } else {
          // 5-Spoke machined alloy wheel + molded tire tread lugs
          for (let s = 0; s < 5; s++) {
            const spoke = new THREE.Mesh(new THREE.BoxGeometry(wheelW + 0.028, 0.032, wheelR * 1.12), steelMat);
            spoke.rotation.x = (s * Math.PI) / 5;
            spinGroup.add(spoke);
          }
          for (let l = 0; l < 10; l++) {
            const la = (l * Math.PI * 2) / 10;
            const lug = new THREE.Mesh(new THREE.BoxGeometry(wheelW * 0.94, 0.026, 0.055), darkRubberMat);
            lug.position.set(0, Math.cos(la) * wheelR, Math.sin(la) * wheelR);
            lug.rotation.x = la;
            spinGroup.add(lug);
          }
        }

        bodyTilt.add(spinGroup);
        wheelMeshes.push(spinGroup);

        if (def.id === 'move_turbo_motor') {
          const motorCan = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 14), copperMat);
          motorCan.rotation.z = Math.PI / 2;
          motorCan.position.set(px - sideSign * 0.19, 0.25, pz);
          bodyTilt.add(motorCan);
        }
      }
    } else if (def.id === 'sensor_quantum_eye') {
      const turret = new THREE.Group();
      turret.position.set(px + 0.16, chassisY + ch / 2 + 0.24, pz + 0.22);
      const gold = new THREE.MeshStandardMaterial({ color: 0xe8bc4a, metalness: 0.88, roughness: 0.22 });
      const vio = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, emissive: 0xa855f7, emissiveIntensity: 1.9 });
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), vio);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 20), gold);
      ring.rotation.x = Math.PI / 3;
      turret.add(core, ring);
      bodyTilt.add(turret);
      lidarTurret = turret;
    } else if (def.id === 'sensor_chronos_lidar') {
      const turret = new THREE.Group();
      turret.position.set(px + 0.16, chassisY + ch / 2 + 0.2, pz + 0.22);
      const gold = new THREE.MeshStandardMaterial({ color: 0xe8bc4a, metalness: 0.88, roughness: 0.22 });
      const amber = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.8 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 8, 20), amber);
      ring.rotation.x = Math.PI / 2;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.18, 8), gold);
      turret.add(ring, core);
      bodyTilt.add(turret);
      lidarTurret = turret;
    } else if (def.id === 'sensor_camera' || def.id === 'sensor_radar_dish' || def.id === 'sensor_quantum_lidar') {
      const turret = new THREE.Group();
      turret.position.set(px, chassisY + ch / 2 + 0.14, pz);
      const dome = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.18, 0.14, 14),
        def.id === 'sensor_quantum_lidar'
          ? new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x7e22ce, emissiveIntensity: 0.45, metalness: 0.7 })
          : steelMat
      );
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.16), ledMat);
      eye.position.set(0, 0.04, -0.1);
      turret.add(dome, eye);
      bodyTilt.add(turret);
      lidarTurret = turret;
    } else if (def.id === 'add_emp_coil' || def.id === 'add_overclock_core' || def.id === 'add_phase_capacitor') {
      const coilHex = def.id === 'add_overclock_core' ? 0xf59e0b : def.id === 'add_phase_capacitor' ? 0x2dd4bf : 0xa855f7;
      const coil = new THREE.Mesh(
        new THREE.TorusGeometry(0.16, 0.04, 8, 16),
        new THREE.MeshStandardMaterial({ color: coilHex, emissive: coilHex, emissiveIntensity: 1.1 })
      );
      coil.rotation.x = Math.PI / 2;
      coil.position.set(px, chassisY + ch / 2 + 0.12, pz);
      bodyTilt.add(coil);
    } else if (def.category === 'sensor') {
      const sensorPod = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.14), steelMat);
      sensorPod.position.set(px, chassisY + ch * 0.22, pz);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.04), ledMat);
      lens.position.set(0, 0, -0.07);
      sensorPod.add(lens);
      bodyTilt.add(sensorPod);
    } else if (def.category === 'weapon') {
      // Render EVERY Workshop-mounted weapon visibly at its actual slot on the combat robot
      const wGrp = new THREE.Group();
      const slotY = placed.slotId === 'slot_top' ? chassisY + ch * 0.6 : chassisY + 0.14;
      wGrp.position.set(px, slotY, pz);
      wGrp.rotation.y = (-placed.rotation * Math.PI) / 180;
      if (def.id === 'weapon_singularity_cannon') {
        const obs = new THREE.MeshStandardMaterial({ color: 0x1b1529, metalness: 0.72, roughness: 0.28 });
        const gold = new THREE.MeshStandardMaterial({ color: 0xe8bc4a, metalness: 0.88, roughness: 0.22 });
        const vio = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, emissive: 0x9333ea, emissiveIntensity: 2.1 });
        const breech = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.48), obs);
        [-0.2, 0.2].forEach((bx) => {
          const prong = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.82), gold);
          prong.position.set(bx, 0, -0.46);
          wGrp.add(prong);
        });
        const orb = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 8, 16), vio);
        orb.position.set(0, 0, -0.58);
        wGrp.add(breech, orb);
      } else if (def.id === 'weapon_nova_lance') {
        const gold = new THREE.MeshStandardMaterial({ color: 0xe8bc4a, metalness: 0.88, roughness: 0.22 });
        const glow = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.9 });
        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.4), steelMat);
        const spear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.96, 6), gold);
        spear.rotation.x = -Math.PI / 2;
        spear.position.z = -0.62;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 8, 14), glow);
        ring.position.z = -0.34;
        wGrp.add(housing, spear, ring);
      } else if (def.id === 'weapon_saw_blade') {
        const ring = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.42, 0.06, 16),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.45, metalness: 0.8 })
        );
        wGrp.add(ring);
      } else if (def.id === 'weapon_missile_pod') {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.34), steelMat);
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 8), new THREE.MeshBasicMaterial({ color: 0xfb7185 }));
        nose.rotation.x = -Math.PI / 2;
        nose.position.z = -0.22;
        wGrp.add(pod, nose);
      } else if (def.id === 'weapon_railgun') {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.78), steelMat);
        rail.position.z = -0.24;
        const glow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.72), new THREE.MeshBasicMaterial({ color: 0xe879f9 }));
        glow.position.set(0, 0.06, -0.24);
        wGrp.add(rail, glow);
      } else if (def.id === 'weapon_pneumatic_hammer') {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.56), steelMat);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.22), new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.4 }));
        head.position.z = -0.32;
        wGrp.add(arm, head);
      } else if (def.id === 'weapon_plasma_cannon' || def.id === 'weapon_arc_taser') {
        const col = def.id === 'weapon_arc_taser' ? 0x22d3ee : 0x38bdf8;
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.36), darkRubberMat);
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.45, 10), steelMat);
        tip.rotation.x = Math.PI / 2;
        tip.position.z = -0.26;
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), new THREE.MeshBasicMaterial({ color: col }));
        orb.position.z = -0.48;
        wGrp.add(pod, tip, orb);
      } else if (def.id === 'weapon_flamethrower') {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.36, 10), copperMat);
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.32, 10), steelMat);
        nozzle.rotation.x = Math.PI / 2;
        nozzle.position.z = -0.22;
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 8), new THREE.MeshBasicMaterial({ color: 0xf97316 }));
        flame.rotation.x = -Math.PI / 2;
        flame.position.z = -0.4;
        wGrp.add(tank, nozzle, flame);
      } else if (def.id === 'weapon_cryo_beam') {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.4), steelMat);
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.44, 10), new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
        tip.rotation.x = Math.PI / 2;
        tip.position.z = -0.28;
        wGrp.add(pod, tip);
      } else if (def.id === 'weapon_scatter_flak') {
        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.32), darkRubberMat);
        [-0.14, 0, 0.14].forEach((bx) => {
          const b = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.38, 8), steelMat);
          b.rotation.x = Math.PI / 2;
          b.position.set(bx, 0, -0.22);
          wGrp.add(b);
        });
        wGrp.add(housing);
      } else if (def.id === 'weapon_harpoon_winch') {
        const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.32, 12), darkRubberMat);
        spool.rotation.z = Math.PI / 2;
        const spear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.48, 6), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
        spear.rotation.x = -Math.PI / 2;
        spear.position.z = -0.32;
        wGrp.add(spool, spear);
      } else if (def.id === 'weapon_cluster_mortar') {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.56, 12), steelMat);
        tube.rotation.x = Math.PI / 4;
        tube.position.set(0, 0.18, -0.1);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 16), new THREE.MeshBasicMaterial({ color: 0xfb923c }));
        rim.position.set(0, 0.36, -0.28);
        wGrp.add(tube, rim);
      } else if (def.id === 'weapon_vulcan_gatling') {
        const drum = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.28), darkRubberMat);
        [-0.06, 0.06].forEach((bx) => {
          [-0.05, 0.05].forEach((by) => {
            const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.58, 8), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
            b.rotation.x = Math.PI / 2;
            b.position.set(bx, by, -0.32);
            wGrp.add(b);
          });
        });
        wGrp.add(drum);
      } else if (def.id === 'weapon_sonic_repulsor') {
        const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.1, 0.26, 16), steelMat);
        dish.rotation.x = Math.PI / 2;
        dish.position.z = -0.16;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 16), new THREE.MeshBasicMaterial({ color: 0xa78bfa }));
        ring.position.z = -0.3;
        wGrp.add(dish, ring);
      } else {
        const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.2, 0.22), steelMat);
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 6), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
        spike.rotation.x = -Math.PI / 2;
        spike.position.z = -0.18;
        wGrp.add(wedge, spike);
      }
      bodyTilt.add(wGrp);
    } else if (def.category === 'additional') {
      const customMat = placed.colorOverride
        ? new THREE.MeshStandardMaterial({ color: new THREE.Color(placed.colorOverride), metalness: 0.55, roughness: 0.38 })
        : secondaryMat;
      const modGrp = new THREE.Group();
      modGrp.position.set(px, chassisY + ch * 0.28, pz);
      modGrp.rotation.y = (-placed.rotation * Math.PI) / 180;
      if (def.id === 'add_solar_array') {
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(0.62, 0.04, 0.46),
          new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.65, roughness: 0.18, emissive: 0x1e3a8a, emissiveIntensity: 0.35 })
        );
        panel.position.y = 0.08;
        modGrp.add(panel);
      } else if (def.id === 'add_cooling_fan') {
        const fan = buildCoolingFanAssembly(steelMat, darkRubberMat, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }), 0.14);
        fan.group.position.y = 0.08;
        modGrp.add(fan.group);
        coolingFans.push(fan.rotor);
      } else if (def.id === 'add_gyro_fin') {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.06), customMat);
        fin.position.y = 0.12;
        modGrp.add(fin);
      } else if (def.id === 'add_reactive_thorns') {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.16), steelMat);
        modGrp.add(plate);
        [-0.22, 0, 0.22].forEach((sx) => {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 6), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
          spike.rotation.x = -Math.PI / 2;
          spike.position.set(sx, 0.02, -0.16);
          modGrp.add(spike);
        });
      } else if (def.id === 'add_nano_repair') {
        const bay = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.3), darkRubberMat);
        const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.06), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
        cross1.position.y = 0.08;
        const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.22), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
        cross2.position.y = 0.08;
        modGrp.add(bay, cross1, cross2);
      } else if (def.id === 'add_nitro_thruster') {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.28), customMat);
        const plume = new THREE.Mesh(
          new THREE.ConeGeometry(0.09, 0.36, 8),
          new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.8 })
        );
        plume.rotation.x = Math.PI / 2;
        plume.position.set(0, 0, 0.28);
        thrusterFlames.push(plume);
        modGrp.add(pod, plume);
      } else if (def.id === 'add_aegis_core') {
        const gold = new THREE.MeshStandardMaterial({ color: 0xe8bc4a, metalness: 0.88, roughness: 0.22 });
        const cyan = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 1.8 });
        const hex = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 6, 6), gold);
        hex.rotation.x = Math.PI / 2;
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), cyan);
        crystal.position.y = 0.08;
        modGrp.add(hex, crystal);
      } else if (def.id === 'add_infinity_reactor') {
        const gold = new THREE.MeshStandardMaterial({ color: 0xe8bc4a, metalness: 0.88, roughness: 0.22 });
        const amber = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.9 });
        const vio = new THREE.MeshStandardMaterial({ color: 0xd8b4fe, emissive: 0xa855f7, emissiveIntensity: 1.8 });
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), amber);
        core.position.y = 0.16;
        const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.032, 8, 20), gold);
        r1.position.y = 0.16;
        r1.rotation.x = Math.PI / 3;
        const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.028, 8, 20), vio);
        r2.position.y = 0.16;
        r2.rotation.y = Math.PI / 3;
        modGrp.add(core, r1, r2);
      } else if (def.id === 'add_armor_plate' || def.id === 'add_plasma_shield' || def.id === 'add_hydraulic_ram') {
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.22, 0.16), def.id === 'add_plasma_shield' ? new THREE.MeshStandardMaterial({ color: 0x475569, emissive: 0x38bdf8, emissiveIntensity: 0.25, metalness: 0.75 }) : steelMat);
        modGrp.add(shield);
      } else if (def.id === 'add_led_bar') {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.1), ledMat);
        bar.position.y = 0.06;
        modGrp.add(bar);
      } else {
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.26), def.id.includes('supercap') ? new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x22c55e, emissiveIntensity: 0.25 }) : customMat);
        pack.castShadow = true;
        modGrp.add(pack);
      }
      bodyTilt.add(modGrp);
    }
  }

  // Fallback combat wheels if bot has none mounted
  if (!hasDrive) {
    [-cw * 0.56, cw * 0.56].forEach((wx) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 16), darkRubberMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.22, 0);
      wheel.castShadow = true;
      bodyTilt.add(wheel);
      wheelMeshes.push(wheel);
    });
  }

  // Bold 3D Primary Weapon Assembly mounted cleanly in front of ANY nose cone (-Z forward)
  const hasWedgeNose = chassisType === 'body_racing' || chassisType === 'body_lightweight' || chassisType === 'body_stealth' || chassisType === 'body_interceptor';
  const noseExtentZ = hasWedgeNose ? cl * 0.66 : cl * 0.52;
  const frontZ = -noseExtentZ - 0.18;
  if (opts.weaponType === 'piston_ram') {
    const ramGroup = new THREE.Group();
    const baseZ = frontZ - 0.08;
    ramGroup.position.set(0, chassisY - 0.02, baseZ);
    ramGroup.userData.baseZ = baseZ;
    const plow = new THREE.Mesh(new THREE.BoxGeometry(cw * 1.28, 0.3, 0.2), steelMat);
    const spikeMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      metalness: 0.75,
      roughness: 0.25,
    });
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.48, 6), spikeMat);
    spike.rotation.x = -Math.PI / 2;
    spike.position.z = -0.24;
    [-cw * 0.35, cw * 0.35].forEach((cx) => {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 10), copperMat);
      cyl.rotation.x = Math.PI / 2;
      cyl.position.set(cx, 0, 0.18);
      ramGroup.add(cyl);
    });
    ramGroup.add(plow, spike);
    bodyTilt.add(ramGroup);
    pistonHead = ramGroup;
  } else if (opts.weaponType === 'plasma_laser') {
    const laserGroup = new THREE.Group();
    const baseZ = frontZ - 0.1;
    laserGroup.position.set(0, chassisY + ch * 0.22, baseZ);
    laserGroup.userData.baseZ = baseZ;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.76, 0.2, 0.38), darkRubberMat);
    laserGroup.add(housing);
    [-0.24, 0.24].forEach((bx) => {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.62, 12), steelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(bx, 0.02, -0.28);
      const coilRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.095, 0.025, 8, 16),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      coilRing.position.set(bx, 0.02, -0.52);
      const muzzle = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      muzzle.position.set(bx, 0.02, -0.6);
      laserGroup.add(barrel, coilRing, muzzle);
    });
    bodyTilt.add(laserGroup);
    pistonHead = laserGroup;
  } else if (opts.weaponType === 'flame_sweep') {
    const flameGroup = new THREE.Group();
    const baseZ = frontZ - 0.08;
    flameGroup.position.set(0, chassisY + 0.04, baseZ);
    flameGroup.userData.baseZ = baseZ;
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, cw * 0.56, 12), copperMat);
    tank.rotation.z = Math.PI / 2;
    tank.position.set(0, 0.14, 0.18);
    flameGroup.add(tank);
    [-0.22, 0.22].forEach((fx) => {
      const nozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.065, 0.42, 12),
        new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.7, roughness: 0.28 })
      );
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(fx, 0, -0.14);
      const pilot = new THREE.Mesh(
        new THREE.ConeGeometry(0.09, 0.26, 8),
        new THREE.MeshBasicMaterial({ color: 0xfb923c })
      );
      pilot.rotation.x = -Math.PI / 2;
      pilot.position.set(fx, 0, -0.4);
      flameGroup.add(nozzle, pilot);
    });
    bodyTilt.add(flameGroup);
    pistonHead = flameGroup;
  } else if (opts.weaponType === 'railgun_slug') {
    const railGroup = new THREE.Group();
    const baseZ = -cl * 0.22;
    railGroup.position.set(0, chassisY + ch * 0.52, baseZ);
    railGroup.userData.baseZ = baseZ;
    const breech = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.52), darkRubberMat);
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 1.08), steelMat);
    railL.position.set(-0.11, 0.03, -0.58);
    const railR = railL.clone();
    railR.position.x = 0.11;
    [-0.3, -0.62, -0.94].forEach((cz) => {
      const glowCoil = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.06, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xe879f9 })
      );
      glowCoil.position.set(0, 0.04, cz);
      railGroup.add(glowCoil);
    });
    railGroup.add(breech, railL, railR);
    bodyTilt.add(railGroup);
    pistonHead = railGroup;
  } else if (opts.weaponType === 'missile_salvo') {
    const pod = new THREE.Group();
    const baseZ = -0.04;
    pod.position.set(0, chassisY + ch * 0.62, baseZ);
    pod.userData.baseZ = baseZ;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.34, 0.48), steelMat);
    pod.add(housing);
    [-0.24, 0, 0.24].forEach((mx) => {
      [-0.07, 0.08].forEach((my) => {
        const tip = new THREE.Mesh(
          new THREE.ConeGeometry(0.07, 0.16, 10),
          new THREE.MeshBasicMaterial({ color: 0xfb7185 })
        );
        tip.rotation.x = -Math.PI / 2;
        tip.position.set(mx, my, -0.28);
        pod.add(tip);
      });
    });
    bodyTilt.add(pod);
    pistonHead = pod;
  } else if (opts.weaponType === 'seismic_hammer') {
    const hammerGroup = new THREE.Group();
    const baseZ = -cl * 0.14;
    hammerGroup.position.set(0, chassisY + ch * 0.56, baseZ);
    hammerGroup.userData.baseZ = baseZ;
    hammerGroup.userData.swingHammer = true;
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.18, 12), copperMat);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.96), steelMat);
    arm.position.set(0, 0.16, -0.46);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.34, 0.34),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.4,
        metalness: 0.65,
        roughness: 0.28,
      })
    );
    head.position.set(0, 0.18, -0.92);
    hammerGroup.add(pivot, arm, head);
    bodyTilt.add(hammerGroup);
    pistonHead = hammerGroup;
  } else if (opts.weaponType === 'arc_emitter') {
    const arcGroup = new THREE.Group();
    const baseZ = frontZ - 0.12;
    arcGroup.position.set(0, chassisY + 0.08, baseZ);
    arcGroup.userData.baseZ = baseZ;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.26, 14), copperMat);
    core.position.z = 0.14;
    arcGroup.add(core);
    [-0.24, 0.24].forEach((tx) => {
      const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.58, 10), steelMat);
      prong.rotation.x = Math.PI / 2;
      prong.position.set(tx, 0.04, -0.2);
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
      spark.position.set(tx, 0.04, -0.5);
      arcGroup.add(prong, spark);
    });
    bodyTilt.add(arcGroup);
    pistonHead = arcGroup;
  } else if (opts.weaponType === 'cryo_beam') {
    const cryoGroup = new THREE.Group();
    const baseZ = frontZ - 0.1;
    cryoGroup.position.set(0, chassisY + ch * 0.2, baseZ);
    cryoGroup.userData.baseZ = baseZ;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.62, 0.22, 0.44), steelMat);
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, cw * 0.52, 12),
      new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 0.6, metalness: 0.4 })
    );
    tank.rotation.z = Math.PI / 2;
    tank.position.set(0, 0.15, 0.1);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.56, 12), new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, 0, -0.36);
    cryoGroup.add(housing, tank, muzzle);
    bodyTilt.add(cryoGroup);
    pistonHead = cryoGroup;
  } else if (opts.weaponType === 'scatter_flak') {
    const flakGroup = new THREE.Group();
    const baseZ = frontZ - 0.08;
    flakGroup.position.set(0, chassisY + 0.08, baseZ);
    flakGroup.userData.baseZ = baseZ;
    const block = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.9, 0.24, 0.34), darkRubberMat);
    flakGroup.add(block);
    [-0.24, -0.08, 0.08, 0.24].forEach((bx) => {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.48, 10), steelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(bx, 0, -0.26);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.06, 10), new THREE.MeshBasicMaterial({ color: 0xfdba74 }));
      tip.rotation.x = Math.PI / 2;
      tip.position.set(bx, 0, -0.5);
      flakGroup.add(barrel, tip);
    });
    bodyTilt.add(flakGroup);
    pistonHead = flakGroup;
  } else if (opts.weaponType === 'grapple_harpoon') {
    const harpGroup = new THREE.Group();
    const baseZ = frontZ - 0.1;
    harpGroup.position.set(0, chassisY + 0.12, baseZ);
    harpGroup.userData.baseZ = baseZ;
    const winch = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.44, 14), darkRubberMat);
    winch.rotation.z = Math.PI / 2;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.68), steelMat);
    rail.position.z = -0.26;
    const spear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.46, 6), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
    spear.rotation.x = -Math.PI / 2;
    spear.position.z = -0.66;
    harpGroup.add(winch, rail, spear);
    bodyTilt.add(harpGroup);
    pistonHead = harpGroup;
  } else if (opts.weaponType === 'cluster_mortar') {
    const mortarGroup = new THREE.Group();
    const baseZ = -0.06;
    mortarGroup.position.set(0, chassisY + ch * 0.52, baseZ);
    mortarGroup.userData.baseZ = baseZ;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.18, 14), darkRubberMat);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.78, 14), steelMat);
    tube.rotation.x = Math.PI / 4;
    tube.position.set(0, 0.28, -0.18);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 8, 16), new THREE.MeshBasicMaterial({ color: 0xfb923c }));
    glow.position.set(0, 0.54, -0.44);
    mortarGroup.add(base, tube, glow);
    bodyTilt.add(mortarGroup);
    pistonHead = mortarGroup;
  } else if (opts.weaponType === 'vulcan_burst') {
    const gunGroup = new THREE.Group();
    const baseZ = frontZ - 0.1;
    gunGroup.position.set(0, chassisY + ch * 0.24, baseZ);
    gunGroup.userData.baseZ = baseZ;
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.38), darkRubberMat);
    gunGroup.add(receiver);
    for (let k = 0; k < 6; k++) {
      const ang = (k * Math.PI * 2) / 6;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.78, 8), steelMat);
      b.rotation.x = Math.PI / 2;
      b.position.set(Math.cos(ang) * 0.095, Math.sin(ang) * 0.095, -0.44);
      gunGroup.add(b);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.025, 8, 16), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    ring.position.set(0, 0, -0.78);
    gunGroup.add(ring);
    bodyTilt.add(gunGroup);
    pistonHead = gunGroup;
  } else if (opts.weaponType === 'sonic_repulsor') {
    const sonicGroup = new THREE.Group();
    const baseZ = frontZ - 0.08;
    sonicGroup.position.set(0, chassisY + 0.08, baseZ);
    sonicGroup.userData.baseZ = baseZ;
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.16, 0.36, 18), steelMat);
    emitter.rotation.x = Math.PI / 2;
    emitter.position.z = -0.14;
    const waveRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 10, 20), new THREE.MeshBasicMaterial({ color: 0xa78bfa }));
    waveRing.position.z = -0.32;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), new THREE.MeshBasicMaterial({ color: 0xc4b5fd }));
    core.position.z = -0.22;
    sonicGroup.add(emitter, waveRing, core);
    bodyTilt.add(sonicGroup);
    pistonHead = sonicGroup;
  } else {
    // Big Glowing Spinning Saw Disc mounted cleanly ahead of bumper
    const spinner = new THREE.Group();
    spinner.position.set(0, chassisY - 0.04, frontZ - 0.22);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(cw * 0.66, cw * 0.66, 0.06, 20), steelMat);
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(cw * 0.2, cw * 0.2, 0.12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    spinner.add(disc, hub);
    for (let t = 0; t < 8; t++) {
      const a = (t * Math.PI * 2) / 8;
      const tooth = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.08, 0.16),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.7 })
      );
      tooth.position.set(Math.cos(a) * cw * 0.66, 0, Math.sin(a) * cw * 0.66);
      tooth.rotation.y = a;
      spinner.add(tooth);
    }
    bodyTilt.add(spinner);
    spinnerWeapon = spinner;
  }

  // Kinetic Brace 3D Energy Shield Sphere (hidden unless active)
  const shieldBubble = new THREE.Mesh(
    new THREE.IcosahedronGeometry(Math.max(cw, cl) * 0.85, 1),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      wireframe: true,
      transparent: true,
      opacity: 0,
    })
  );
  shieldBubble.position.y = chassisY;
  root.add(shieldBubble);

  // Ground Status Aura Ring
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 0.98, 32),
    new THREE.MeshBasicMaterial({ color: led, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.045;
  root.add(auraRing);

  return {
    root,
    bodyTilt,
    hullMat: primaryMat,
    baseHullColor: primaryMat.color.clone(),
    wheelMeshes,
    coolingFans,
    debrisParts,
    lidarTurret,
    spinnerWeapon,
    pistonHead,
    thrusterFlames,
    shieldBubble,
    auraRing,
  };
}

export function getBossVisualSpec(name: string): {
  chassisType: string;
  components: PlacedComponent[];
  appearance: Partial<RobotAppearance>;
} {
  // Level 1: Volt-01 Scout — Boss-exclusive outrigger recon frame + Chronos LiDAR (Apex)
  if (name.includes('Volt-01') || name.includes('Scout')) {
    return {
      chassisType: 'boss_recon_trike',
      components: [
        { instanceId: 'b1', componentId: 'move_turbo_motor', slotId: 'slot_wl', x: -56, y: 12, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_turbo_motor', slotId: 'slot_wr', x: 56, y: 12, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_arc_taser', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
        { instanceId: 'b4', componentId: 'weapon_vulcan_gatling', slotId: 'slot_sl', x: -50, y: -24, rotation: 0 },
        { instanceId: 'b5', componentId: 'sensor_chronos_lidar', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#0F172A',
        secondaryColor: '#0284C7',
        ledColor: '#38BDF8',
        eyeStyle: 'cyclops',
        skin: 'cyber_grid',
        accessory: 'antenna',
      },
    };
  }
  // Level 2: Razorback Striker — Boss-exclusive swept delta wing frame + Warp Thrusters & Nova Lance (Apex)
  if (name.includes('Razorback')) {
    return {
      chassisType: 'boss_razor_wing',
      components: [
        { instanceId: 'b1', componentId: 'move_warp_thrusters', slotId: 'slot_wl', x: -60, y: 10, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_warp_thrusters', slotId: 'slot_wr', x: 60, y: 10, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_scatter_flak', slotId: 'slot_front', x: 0, y: -76, rotation: 0 },
        { instanceId: 'b4', componentId: 'weapon_vulcan_gatling', slotId: 'slot_sr', x: 52, y: -22, rotation: 0 },
        { instanceId: 'b5', componentId: 'sensor_ultrasonic', slotId: 'slot_top', x: 0, y: -10, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#111827',
        secondaryColor: '#0369A1',
        ledColor: '#38BDF8',
        eyeStyle: 'tactical',
        skin: 'stealth_alloy',
        accessory: 'spoiler',
      },
    };
  }
  // Level 3: Bastion Juggernaut — heavy tracked sumo titan with piston ram + thorns
  if (name.includes('Bastion') || name.includes('Ironclad')) {
    return {
      chassisType: 'body_heavy',
      components: [
        { instanceId: 'b1', componentId: 'move_quad_tracks', slotId: 'slot_wl', x: -66, y: 0, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_quad_tracks', slotId: 'slot_wr', x: 66, y: 0, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_pneumatic_hammer', slotId: 'slot_front', x: 0, y: -68, rotation: 0 },
        { instanceId: 'b4', componentId: 'weapon_sonic_repulsor', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
        { instanceId: 'b5', componentId: 'add_reactive_thorns', slotId: 'slot_sl', x: -54, y: -32, rotation: 0 },
        { instanceId: 'b6', componentId: 'add_aegis_core', slotId: 'slot_rear', x: 0, y: 66, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#27272A',
        secondaryColor: '#991B1B',
        ledColor: '#F87171',
        eyeStyle: 'visor',
        skin: 'hazard_stripe',
        accessory: 'roll_cage',
      },
    };
  }
  // Level 4: Cinder Maw — Boss-exclusive furnace jaw frame + Quantum Treads & Infinity Reactor (Apex)
  if (name.includes('Cinder') || name.includes('Pyro')) {
    return {
      chassisType: 'boss_furnace_jaw',
      components: [
        { instanceId: 'b1', componentId: 'move_quantum_treads', slotId: 'slot_wl', x: -64, y: 6, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_quantum_treads', slotId: 'slot_wr', x: 64, y: 6, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_flamethrower', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
        { instanceId: 'b4', componentId: 'add_armor_plate', slotId: 'slot_rear', x: 0, y: 70, rotation: 0 },
        { instanceId: 'b5', componentId: 'weapon_scatter_flak', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
        { instanceId: 'b6', componentId: 'add_nitro_thruster', slotId: 'slot_sr', x: 54, y: 20, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#1C1917',
        secondaryColor: '#EA580C',
        ledColor: '#FB923C',
        eyeStyle: 'matrix',
        skin: 'hazard_stripe',
        accessory: 'none',
      },
    };
  }
  // Level 5: Glacier Fang — Boss-exclusive ice-shard stalker + Quantum Eye & Nova Lance (Apex)
  if (name.includes('Glacier') || name.includes('Valkyrie')) {
    return {
      chassisType: 'boss_glacier_stalker',
      components: [
        { instanceId: 'b1', componentId: 'move_gyro_spheres', slotId: 'slot_wl', x: -58, y: 10, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_gyro_spheres', slotId: 'slot_wr', x: 58, y: 10, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_cryo_beam', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
        { instanceId: 'b4', componentId: 'sensor_quantum_eye', slotId: 'slot_top', x: 0, y: -10, rotation: 0 },
        { instanceId: 'b5', componentId: 'add_cooling_fan', slotId: 'slot_rear', x: 0, y: 66, rotation: 0 },
        { instanceId: 'b6', componentId: 'weapon_nova_lance', slotId: 'slot_sl', x: -52, y: -26, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#E2E8F0',
        secondaryColor: '#0284C7',
        ledColor: '#38BDF8',
        eyeStyle: 'dual_optics',
        skin: 'brushed_titanium',
        accessory: 'none',
      },
    };
  }
  // Level 6: Arc Weaver — Boss-exclusive triple Tesla spire frame + Singularity Cannon, Aegis Core & Chronos LiDAR (Apex)
  if (name.includes('Arc Weaver') || name.includes('Tesla')) {
    return {
      chassisType: 'boss_tesla_pylon',
      components: [
        { instanceId: 'b1', componentId: 'move_gyro_spheres', slotId: 'slot_wl', x: -64, y: 2, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_gyro_spheres', slotId: 'slot_wr', x: 64, y: 2, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_arc_taser', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
        { instanceId: 'b4', componentId: 'sensor_chronos_lidar', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
        { instanceId: 'b5', componentId: 'add_supercap_bank', slotId: 'slot_rear', x: 0, y: 70, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#1E1B4B',
        secondaryColor: '#0891B2',
        ledColor: '#22D3EE',
        eyeStyle: 'matrix',
        skin: 'cyber_grid',
        accessory: 'none',
      },
    };
  }
  // Level 7: Gravity Warden (Mid-Boss) — floating maglev hammer siege mech
  if (name.includes('Gravity Warden')) {
    return {
      chassisType: 'body_orbital',
      components: [
        { instanceId: 'b1', componentId: 'move_maglev_skid', slotId: 'slot_wl', x: -66, y: 4, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_maglev_skid', slotId: 'slot_wr', x: 66, y: 4, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_singularity_cannon', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
        { instanceId: 'b4', componentId: 'weapon_pneumatic_hammer', slotId: 'slot_sr', x: 52, y: -22, rotation: 0 },
        { instanceId: 'b5', componentId: 'add_plasma_shield', slotId: 'slot_rear', x: 0, y: 72, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#F1F5F9',
        secondaryColor: '#4F46E5',
        ledColor: '#A78BFA',
        eyeStyle: 'cyclops',
        skin: 'brushed_titanium',
        accessory: 'beacon',
      },
    };
  }
  // Level 8: Viper Stalker — Boss-exclusive cobra hood & scorpion stinger tail + Warp Thrusters, Singularity Cannon & Quantum Eye (Apex)
  if (name.includes('Viper Stalker')) {
    return {
      chassisType: 'boss_viper_fang',
      components: [
        { instanceId: 'b1', componentId: 'move_warp_thrusters', slotId: 'slot_wl', x: -64, y: 6, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_warp_thrusters', slotId: 'slot_wr', x: 64, y: 6, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_nova_lance', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
        { instanceId: 'b4', componentId: 'sensor_quantum_eye', slotId: 'slot_top', x: 0, y: -10, rotation: 0 },
        { instanceId: 'b5', componentId: 'weapon_sonic_repulsor', slotId: 'slot_sr', x: 52, y: -24, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#09090B',
        secondaryColor: '#059669',
        ledColor: '#34D399',
        eyeStyle: 'dual_optics',
        skin: 'stealth_alloy',
        accessory: 'none',
      },
    };
  }
  // Level 9: Solaris Aegis — gold-armored mecanum defender with plasma + sonic repulsor
  if (name.includes('Solaris Aegis')) {
    return {
      chassisType: 'body_basic',
      components: [
        { instanceId: 'b1', componentId: 'move_mecanum', slotId: 'slot_wl', x: -58, y: 6, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_mecanum', slotId: 'slot_wr', x: 58, y: 6, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_plasma_cannon', slotId: 'slot_front', x: 0, y: -72, rotation: 0 },
        { instanceId: 'b4', componentId: 'weapon_sonic_repulsor', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
        { instanceId: 'b5', componentId: 'add_solar_array', slotId: 'slot_rear', x: 0, y: 66, rotation: 0 },
        { instanceId: 'b6', componentId: 'add_plasma_shield', slotId: 'slot_sl', x: -54, y: -28, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#18181B',
        secondaryColor: '#CA8A04',
        ledColor: '#FACC15',
        eyeStyle: 'visor',
        skin: 'brushed_titanium',
        accessory: 'roll_cage',
      },
    };
  }
  // Level 10: Crimson Sentinel (Gatekeeper) — crimson brawler with missile pod + overclock
  if (name.includes('Crimson Sentinel')) {
    return {
      chassisType: 'body_brawler',
      components: [
        { instanceId: 'b1', componentId: 'move_tank_tracks', slotId: 'slot_wl', x: -64, y: 4, rotation: 0 },
        { instanceId: 'b2', componentId: 'move_tank_tracks', slotId: 'slot_wr', x: 64, y: 4, rotation: 0 },
        { instanceId: 'b3', componentId: 'weapon_missile_pod', slotId: 'slot_front', x: 0, y: -74, rotation: 0 },
        { instanceId: 'b4', componentId: 'weapon_plasma_cannon', slotId: 'slot_top', x: 0, y: -10, rotation: 0 },
        { instanceId: 'b5', componentId: 'add_overclock_core', slotId: 'slot_rear', x: 0, y: 70, rotation: 0 },
        { instanceId: 'b6', componentId: 'add_armor_plate', slotId: 'slot_sl', x: -56, y: -32, rotation: 0 },
      ],
      appearance: {
        primaryColor: '#18181B',
        secondaryColor: '#BE123C',
        ledColor: '#F43F5E',
        eyeStyle: 'tactical',
        skin: 'stealth_alloy',
        accessory: 'spoiler',
      },
    };
  }
  // Level 11: Omega Overlord (Final Boss) — colossal arachnid dreadnought with railgun + cluster mortar
  return {
    chassisType: 'body_juggernaut',
    components: [
      { instanceId: 'b1', componentId: 'move_hydraulic_leg', slotId: 'slot_wl', x: -72, y: 4, rotation: 0 },
      { instanceId: 'b2', componentId: 'move_hydraulic_leg', slotId: 'slot_wr', x: 72, y: 4, rotation: 0 },
      { instanceId: 'b3', componentId: 'weapon_railgun', slotId: 'slot_front', x: 0, y: -78, rotation: 0 },
      { instanceId: 'b4', componentId: 'weapon_cluster_mortar', slotId: 'slot_top', x: 0, y: -8, rotation: 0 },
      { instanceId: 'b5', componentId: 'add_overclock_core', slotId: 'slot_rear', x: 0, y: 76, rotation: 0 },
      { instanceId: 'b6', componentId: 'add_nano_repair', slotId: 'slot_sl', x: -60, y: -40, rotation: 0 },
    ],
    appearance: {
      primaryColor: '#0A0A0D',
      secondaryColor: '#6B21A8',
      ledColor: '#C084FC',
      eyeStyle: 'dual_optics',
      skin: 'cyber_grid',
      accessory: 'beacon',
    },
  };
}

export function buildDesignSummary(d?: RobotDesign): {
  chassisType: string;
  components: PlacedComponent[];
  appearance: Partial<RobotAppearance>;
} | null {
  if (!d) return null;
  return { chassisType: d.chassisType, components: d.components || [], appearance: d.appearance };
}

/**
 * Custom colossal Final Boss 3D dreadnought rig for Level 11: Omega Overlord.
 * Forward axis is -Z, floor contact sits precisely at Y = 0.
 */
export function buildOmegaOverlord3DRig(textures: ProceduralTextureSet): Combat3DRig {
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  // Palette tuned for high contrast & regal threat inside The Obsidian Core
  const obsidianMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#211B30'),
    normalMap: textures.panelNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.armorRoughness,
    roughness: 0.34,
    metalness: 0.62,
    clearcoat: 0.25,
    clearcoatRoughness: 0.32,
    envMapIntensity: 1.45,
  });

  const darkPlateMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#15111F'),
    roughness: 0.42,
    metalness: 0.58,
    envMapIntensity: 1.25,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#E8BC4A'),
    emissive: new THREE.Color('#5A3D08'),
    emissiveIntensity: 0.22,
    roughness: 0.22,
    metalness: 0.88,
    envMapIntensity: 1.6,
  });

  const violetGlowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#D8B4FE'),
    emissive: new THREE.Color('#A855F7'),
    emissiveIntensity: 1.85,
    roughness: 0.12,
    metalness: 0.15,
  });

  const debrisParts: THREE.Object3D[] = [];
  const wheelMeshes: THREE.Object3D[] = [];
  const thrusterFlames: THREE.Mesh[] = [];
  const reactorRings: THREE.Mesh[] = [];

  const registerDebris = (obj: THREE.Object3D) => {
    obj.userData.origPos = obj.position.clone();
    obj.userData.origRot = obj.rotation.clone();
    debrisParts.push(obj);
  };

  // --- 1. Colossal Dual Chain-Drive Armored Track Pods (bottom rests flush at Y = 0.00) ---
  [-1, 1].forEach((sx) => {
    const tx = sx * 1.16;

    // Inner structural track frame beam
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 2.32), darkPlateMat);
    frame.position.set(tx, 0.44, 0);
    frame.castShadow = true;
    frame.receiveShadow = true;
    root.add(frame);

    // Armored outer side skirt plate with gold trim & violet plasma vents
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 2.46), obsidianMat);
    skirt.position.set(tx + sx * 0.28, 0.62, 0);
    skirt.castShadow = true;
    const skirtTrim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 2.52), goldMat);
    skirtTrim.position.set(tx + sx * 0.28, 0.78, 0);
    const ventStrip = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.07, 1.88), violetGlowMat);
    ventStrip.position.set(tx + sx * 0.28, 0.58, 0);
    root.add(skirt, skirtTrim, ventStrip);

    // Front & rear angled armored fender mudguards
    [-1, 1].forEach((sz) => {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.54), obsidianMat);
      guard.position.set(tx, 0.76, sz * 1.24);
      guard.rotation.x = sz * 0.46;
      guard.castShadow = true;
      const gTrim = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.12), goldMat);
      gTrim.position.set(tx, 0.64, sz * 1.46);
      root.add(guard, gTrim);

      // Elevated front/rear toothed drive sprockets
      const sprocket = new THREE.Group();
      sprocket.position.set(tx, 0.46, sz * 1.18);
      const spDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.54, 12), darkPlateMat);
      spDrum.rotation.z = Math.PI / 2;
      spDrum.castShadow = true;
      const spRim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 8, 12), goldMat);
      spRim.rotation.y = Math.PI / 2;
      spRim.position.x = sx * 0.24;
      const spHub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.58, 8), violetGlowMat);
      spHub.rotation.z = Math.PI / 2;
      sprocket.add(spDrum, spRim, spHub);
      wheelMeshes.push(sprocket);
      root.add(sprocket);
    });

    // 5 heavy armored road wheels per side (grounded smoothly on chain links)
    [-0.86, -0.43, 0, 0.43, 0.86].forEach((wz) => {
      const wheel = new THREE.Group();
      wheel.position.set(tx, 0.31, wz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.52, 12), darkPlateMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 6, 12), goldMat);
      rim.rotation.y = Math.PI / 2;
      rim.position.x = sx * 0.24;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.56, 6), violetGlowMat);
      hub.rotation.z = Math.PI / 2;
      wheel.add(tire, rim, hub);
      wheelMeshes.push(wheel);
      root.add(wheel);
    });

    // Bottom chain-drive tread links resting flush at Y = 0.00 (center 0.04, height 0.08)
    for (let z = -1.04; z <= 1.05; z += 0.26) {
      const bLink = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.2), darkPlateMat);
      bLink.position.set(tx, 0.04, z);
      bLink.receiveShadow = true;
      const bCleat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 0.06), goldMat);
      bCleat.position.set(tx, 0.015, z);
      root.add(bLink, bCleat);

      // Top chain-drive return links
      const tLink = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.2), darkPlateMat);
      tLink.position.set(tx, 0.78, z);
      root.add(tLink);
    }

    // Wrap-around front & rear curved chain links connecting bottom & top runs
    [-1, 1].forEach((sz) => {
      for (let i = 0; i < 4; i++) {
        const ang = (i / 3) * Math.PI - Math.PI / 2;
        const cz = sz * (1.18 + Math.cos(ang) * 0.34);
        const cy = 0.42 - Math.sin(ang) * 0.36;
        const link = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.22), darkPlateMat);
        link.position.set(tx, cy, cz);
        link.rotation.x = sz * (ang + Math.PI / 2);
        root.add(link);
      }
    });
  });

  // Central Armored Axle Bridge & Front Siege Ramming Wedge connecting both track pods
  const deckBridge = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.42, 2.08), darkPlateMat);
  deckBridge.position.set(0, 0.56, 0);
  deckBridge.castShadow = true;
  deckBridge.receiveShadow = true;
  const frontWedge = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.36, 0.58), obsidianMat);
  frontWedge.position.set(0, 0.36, -1.16);
  frontWedge.rotation.x = 0.48;
  frontWedge.castShadow = true;
  root.add(deckBridge, frontWedge);

  // Golden siege ramming teeth along the front wedge
  [-0.72, -0.36, 0, 0.36, 0.72].forEach((rx) => {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.36, 4), goldMat);
    tooth.position.set(rx, 0.24, -1.48);
    tooth.rotation.x = -Math.PI / 2.15;
    tooth.castShadow = true;
    root.add(tooth);
  });

  // --- 2. Lower Pelvis & Heavy Dreadnought Torso (seated cleanly onto the track bridge) ---
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.88, 0.52, 8), darkPlateMat);
  pelvis.position.set(0, 0.96, 0);
  pelvis.castShadow = true;
  const pelvisTrim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.055, 8, 8), goldMat);
  pelvisTrim.rotation.x = Math.PI / 2;
  pelvisTrim.position.set(0, 0.82, 0);
  bodyTilt.add(pelvis, pelvisTrim);

  // Main upper chest armor hull
  const chest = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.96, 1.38), obsidianMat);
  chest.position.set(0, 1.66, -0.02);
  chest.castShadow = true;
  chest.receiveShadow = true;
  bodyTilt.add(chest);

  // Angled chest armor plates + golden ribs
  [-0.58, 0.58].forEach((px) => {
    const breastPlate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.76, 0.32), darkPlateMat);
    breastPlate.position.set(px, 1.68, -0.68);
    breastPlate.rotation.y = px < 0 ? 0.22 : -0.22;
    breastPlate.castShadow = true;
    const ribTrim = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.34), goldMat);
    ribTrim.position.set(px, 1.98, -0.68);
    ribTrim.rotation.y = px < 0 ? 0.22 : -0.22;
    bodyTilt.add(breastPlate, ribTrim);
    registerDebris(breastPlate);
  });

  // Glowing Chest Reactor Core (faceted violet diamond crystal framed in gold)
  const coreFrame = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), goldMat);
  coreFrame.position.set(0, 1.64, -0.78);
  coreFrame.scale.set(0.85, 1.15, 0.45);
  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), violetGlowMat);
  chestCore.position.set(0, 1.64, -0.86);
  chestCore.scale.set(0.8, 1.12, 0.45);
  bodyTilt.add(coreFrame, chestCore);

  // --- 3. Tiered Shoulder Pauldrons with Golden Wing Blades ---
  [-1, 1].forEach((sx) => {
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.58, 1.16), obsidianMat);
    pauldron.position.set(sx * 1.18, 1.96, 0.04);
    pauldron.rotation.z = sx * -0.18;
    pauldron.castShadow = true;
    const pGold = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.09, 1.22), goldMat);
    pGold.position.set(sx * 1.18, 2.24, 0.04);
    pGold.rotation.z = sx * -0.18;
    const wingBlade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.95, 4), goldMat);
    wingBlade.position.set(sx * 1.56, 2.48, 0.14);
    wingBlade.rotation.z = sx * -0.58;
    wingBlade.castShadow = true;
    bodyTilt.add(pauldron, pGold, wingBlade);
    registerDebris(pauldron);
    registerDebris(wingBlade);
  });

  // --- 4. Horned Crowned Dreadnought Head ---
  const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 1), obsidianMat);
  head.position.set(0, 2.38, -0.26);
  head.scale.set(0.95, 0.85, 1.12);
  head.castShadow = true;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.24), violetGlowMat);
  visor.position.set(0, 2.4, -0.68);
  const centerCrown = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.56, 4), goldMat);
  centerCrown.position.set(0, 2.86, -0.32);
  bodyTilt.add(head, visor, centerCrown);

  // Sweeping twin golden crown horns
  [-1, 1].forEach((sx) => {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.78, 4), goldMat);
    horn.position.set(sx * 0.34, 2.82, -0.24);
    horn.rotation.z = sx * -0.42;
    horn.rotation.x = -0.22;
    horn.castShadow = true;
    bodyTilt.add(horn);
  });

  // --- 5. Twin Colossal Shoulder-Mounted Siege Railguns (facing -Z forward) ---
  [-1, 1].forEach((sx) => {
    const gunMount = new THREE.Group();
    gunMount.position.set(sx * 1.16, 2.48, -0.22);

    const turret = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.92), darkPlateMat);
    turret.castShadow = true;
    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 1.75), obsidianMat);
    upperRail.position.set(0, 0.11, -1.12);
    const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 1.75), obsidianMat);
    lowerRail.position.set(0, -0.11, -1.12);
    const accelCore = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.65), violetGlowMat);
    accelCore.position.set(0, 0, -1.08);
    const muzzleGold = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.16), goldMat);
    muzzleGold.position.set(0, 0, -1.96);
    const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 1.35), goldMat);
    sideTrim.position.set(0, 0.19, -0.92);

    gunMount.add(turret, upperRail, lowerRail, accelCore, muzzleGold, sideTrim);
    bodyTilt.add(gunMount);
  });

  // --- 6. Twin Dorsal Reactor Spires (massive silhouette on rear +Z) ---
  [-0.58, 0.58].forEach((sx) => {
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 1.35, 6), obsidianMat);
    spire.position.set(sx, 2.42, 0.72);
    spire.rotation.x = 0.28;
    spire.castShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 6), goldMat);
    cap.position.set(sx, 3.16, 0.94);
    cap.rotation.x = 0.28;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 8, 16), violetGlowMat);
    ring.position.set(sx, 2.62, 0.78);
    ring.rotation.x = Math.PI / 2 + 0.28;
    reactorRings.push(ring);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.75, 8),
      new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.72 })
    );
    flame.position.set(sx, 1.56, 0.95);
    flame.rotation.x = Math.PI * 0.85;
    thrusterFlames.push(flame);

    bodyTilt.add(spire, cap, ring, flame);
  });

  // Ground Status Aura Ring sized for the colossal dreadnought
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(1.75, 2.02, 48),
    new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.05;
  root.add(auraRing);

  // Shield bubble sized cleanly around the dreadnought
  const shieldBubble = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.55, 1),
    new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      wireframe: true,
      transparent: true,
      opacity: 0,
    })
  );
  shieldBubble.position.y = 1.45;
  root.add(shieldBubble);

  // Store refs for subtle idle breathing & core pulse in ThreeBattleArena
  root.userData.omegaParts = { chestCore, reactorRings };
  // Give the boss an intimidating final-boss scale
  root.scale.setScalar(1.28);

  return {
    root,
    bodyTilt,
    hullMat: obsidianMat,
    baseHullColor: obsidianMat.color.clone(),
    wheelMeshes,
    coolingFans: [],
    debrisParts,
    lidarTurret: undefined,
    spinnerWeapon: undefined,
    pistonHead: undefined,
    thrusterFlames,
    shieldBubble,
    auraRing,
  };
}
