import * as THREE from 'three';
import { ARENA_SCALE, arenaAngleToThreeY, disposeObject, toWorldX, toWorldZ } from './arenaConfig';

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface DebrisChunk {
  mesh: THREE.Object3D;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
}

export interface WorldHpBarHandle {
  group: THREE.Group;
  update: (wx: number, wz: number, hpPct: number, statusTag?: string) => void;
  dispose: () => void;
}

export function createWorldHpBar(accentHex: number): WorldHpBarHandle {
  const group = new THREE.Group();
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.32, 0.14),
    new THREE.MeshBasicMaterial({ color: 0x09090b, transparent: true, opacity: 0.78, depthTest: false })
  );
  const fillMat = new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.92, depthTest: false });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.085), fillMat);
  fill.position.z = 0.002;
  group.add(bg, fill);
  group.position.y = 1.48;

  const statusMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0, depthTest: false });
  const statusPip = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.035), statusMat);
  statusPip.position.set(0, 0.1, 0.002);
  group.add(statusPip);

  return {
    group,
    update: (wx: number, wz: number, hpPct: number, statusTag?: string) => {
      group.position.set(wx, 1.48, wz);
      const frac = Math.max(0.001, Math.min(1, hpPct / 100));
      fill.scale.x = frac;
      fill.position.x = -(1 - frac) * 0.62;
      if (statusTag === 'BURN') {
        statusMat.color.setHex(0xf97316);
        statusMat.opacity = 0.95;
      } else if (statusTag === 'EMP') {
        statusMat.color.setHex(0xc084fc);
        statusMat.opacity = 0.95;
      } else if (statusTag === 'SHIELD') {
        statusMat.color.setHex(0x38bdf8);
        statusMat.opacity = 0.95;
      } else {
        statusMat.opacity = 0;
      }
    },
    dispose: () => disposeObject(group),
  };
}

function createTextSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '600 28px "Geist Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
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

export class ArenaVfxManager {
  private scene: THREE.Scene;
  private sparks: SparkParticle[] = [];
  private debrisChunks: DebrisChunk[] = [];
  private floorDecals: { mesh: THREE.Mesh; life: number; maxLife: number }[] = [];
  private sprites: { sp: THREE.Sprite; life: number }[] = [];
  private shockwaves: { mesh: THREE.Mesh; life: number; maxLife: number; grow: number }[] = [];
  private weaponBeams: {
    mesh: THREE.Mesh;
    life: number;
    maxLife: number;
    baseScaleX: number;
    baseScaleY: number;
    baseScaleZ: number;
    shrinkRadial?: boolean;
    expandForward?: boolean;
  }[] = [];
  private muzzleFlashes: { mesh: THREE.Mesh; life: number; maxLife: number; grow: number }[] = [];

  private sharedSparkGeo = new THREE.SphereGeometry(0.055, 6, 6);
  private sharedSmokeGeo = new THREE.SphereGeometry(0.18, 8, 8);
  private sharedDecalGeo = new THREE.CircleGeometry(1, 16);
  private sharedShockRingGeo = new THREE.RingGeometry(0.25, 0.45, 28);
  private sharedBeamGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
  private sharedFlashGeo = new THREE.SphereGeometry(0.26, 10, 10);
  private sharedFlameConeGeo = new THREE.ConeGeometry(0.75, 2.8, 12);
  private upAxis = new THREE.Vector3(0, 1, 0);
  private sharedSmokeMat = new THREE.MeshBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.48 });
  private sparkMatCache = new Map<number, THREE.MeshBasicMaterial>();

  public hitFlashBoost = 0;
  public shakeIntensity = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private getSparkMat(color: number): THREE.MeshBasicMaterial {
    let m = this.sparkMatCache.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color });
      this.sparkMatCache.set(color, m);
    }
    return m;
  }

  public spawnSparks(wx: number, wy: number, wz: number, color: number, count = 14): void {
    if (count >= 10) this.hitFlashBoost = Math.min(1, this.hitFlashBoost + 0.42);
    const mat = this.getSparkMat(color);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sharedSparkGeo, mat);
      m.position.set(wx, wy, wz);
      this.scene.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.5;
      this.sparks.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 2.0 + Math.random() * 4.5,
        vz: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.65,
        gravity: 16,
      });
    }
  }

  public spawnSmoke(wx: number, wz: number): void {
    const m = new THREE.Mesh(this.sharedSmokeGeo, this.sharedSmokeMat);
    m.position.set(wx + (Math.random() - 0.5) * 0.3, 0.45, wz + (Math.random() - 0.5) * 0.3);
    this.scene.add(m);
    this.sparks.push({
      mesh: m,
      vx: (Math.random() - 0.5) * 0.5,
      vy: 1.4,
      vz: (Math.random() - 0.5) * 0.5,
      life: 0.55,
      maxLife: 0.55,
      gravity: -0.5,
    });
  }

  public spawnFloorDecal(wx: number, wz: number, radius: number, color: number, life = 5.5, opacity = 0.55): void {
    const mesh = new THREE.Mesh(
      this.sharedDecalGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    mesh.scale.setScalar(radius);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(wx, 0.032, wz);
    this.scene.add(mesh);
    this.floorDecals.push({ mesh, life, maxLife: life });
    if (this.floorDecals.length > 48) {
      const old = this.floorDecals.shift();
      if (old) {
        this.scene.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
    }
  }

  public spawnShockwave(wx: number, wz: number, color: number, grow = 6.5): void {
    const mesh = new THREE.Mesh(
      this.sharedShockRingGeo,
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(wx, 0.09, wz);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, life: 0.36, maxLife: 0.36, grow });
  }

  public spawnBeam(x1: number, z1: number, x2: number, z2: number, color: number, radius = 0.09, life = 0.24): void {
    const start = new THREE.Vector3(x1, 0.42, z1);
    const end = new THREE.Vector3(x2, 0.42, z2);
    const diff = new THREE.Vector3().subVectors(end, start);
    const len = Math.max(0.2, diff.length());
    const dir = diff.clone().normalize();
    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(this.upAxis, dir);

    // 1. Outer colored additive plasma halo
    const outerRadius = radius * 2.15;
    const halo = new THREE.Mesh(
      this.sharedBeamGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.set(outerRadius, len, outerRadius);
    halo.position.copy(mid);
    halo.quaternion.copy(quat);
    this.scene.add(halo);
    this.weaponBeams.push({
      mesh: halo,
      life,
      maxLife: life,
      baseScaleX: outerRadius,
      baseScaleY: len,
      baseScaleZ: outerRadius,
      shrinkRadial: true,
    });

    // 2. White-hot inner energy core
    const coreRadius = radius * 0.72;
    const core = new THREE.Mesh(
      this.sharedBeamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    core.scale.set(coreRadius, len, coreRadius);
    core.position.copy(mid);
    core.quaternion.copy(quat);
    this.scene.add(core);
    this.weaponBeams.push({
      mesh: core,
      life: life * 0.85,
      maxLife: life * 0.85,
      baseScaleX: coreRadius,
      baseScaleY: len,
      baseScaleZ: coreRadius,
      shrinkRadial: true,
    });

    // 3. Muzzle flash orb at weapon barrel
    const muzzle = new THREE.Mesh(
      this.sharedFlashGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    muzzle.position.copy(start);
    muzzle.scale.setScalar(0.85);
    this.scene.add(muzzle);
    this.muzzleFlashes.push({ mesh: muzzle, life: 0.14, maxLife: 0.14, grow: 2.8 });

    // 4. Impact flash + sparks + shock ring at hit point
    const impact = new THREE.Mesh(
      this.sharedFlashGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    impact.position.copy(end);
    impact.scale.setScalar(1.0);
    this.scene.add(impact);
    this.muzzleFlashes.push({ mesh: impact, life: 0.16, maxLife: 0.16, grow: 3.4 });

    this.spawnShockwave(x2, z2, color, 4.2);
    this.spawnSparks(x2, 0.42, z2, color, 8);
  }

  public spawnFlameCone(ax: number, ay: number, angleDeg: number): void {
    const rad = (angleDeg * Math.PI) / 180;
    const distWorld = 1.9;
    const wx = toWorldX(ax) + Math.cos(rad) * distWorld;
    const wz = toWorldZ(ay) + Math.sin(rad) * distWorld;

    // Outer orange thermal plume
    const outerCone = new THREE.Mesh(
      this.sharedFlameConeGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    outerCone.rotation.x = -Math.PI / 2;
    outerCone.rotation.z = -rad + Math.PI / 2;
    outerCone.position.set(wx, 0.38, wz);
    this.scene.add(outerCone);
    this.weaponBeams.push({
      mesh: outerCone,
      life: 0.28,
      maxLife: 0.28,
      baseScaleX: 1,
      baseScaleY: 1,
      baseScaleZ: 1,
      expandForward: true,
    });

    // Bright yellow inner jet
    const innerCone = new THREE.Mesh(
      this.sharedFlameConeGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    innerCone.rotation.x = -Math.PI / 2;
    innerCone.rotation.z = -rad + Math.PI / 2;
    innerCone.position.set(
      toWorldX(ax) + Math.cos(rad) * (distWorld * 0.75),
      0.4,
      toWorldZ(ay) + Math.sin(rad) * (distWorld * 0.75)
    );
    innerCone.scale.set(0.55, 0.72, 0.55);
    this.scene.add(innerCone);
    this.weaponBeams.push({
      mesh: innerCone,
      life: 0.2,
      maxLife: 0.2,
      baseScaleX: 0.55,
      baseScaleY: 0.72,
      baseScaleZ: 0.55,
      expandForward: true,
    });

    this.spawnSparks(wx, 0.38, wz, 0xfbbf24, 6);
  }

  public spawnPopup(wx: number, wz: number, text: string, color: string): void {
    const sp = createTextSprite(text, color);
    sp.position.set(wx, 1.35, wz);
    this.scene.add(sp);
    this.sprites.push({ sp, life: 0.75 });
  }

  public spawnExplosion(wx: number, wz: number): void {
    this.spawnSparks(wx, 0.4, wz, 0xf97316, 26);
    this.spawnSparks(wx, 0.4, wz, 0xfbbf24, 18);
    this.spawnShockwave(wx, wz, 0xfbbf24, 11);
    this.shakeIntensity = 0.45;
    this.hitFlashBoost = 1;
  }

  public detachArmorPart(part: THREE.Object3D): void {
    const worldPos = new THREE.Vector3();
    part.getWorldPosition(worldPos);
    const clone = part.clone();
    clone.position.copy(worldPos);
    part.visible = false;
    this.scene.add(clone);
    const ang = Math.random() * Math.PI * 2;
    const spd = 2.8 + Math.random() * 4.2;
    this.debrisChunks.push({
      mesh: clone,
      vx: Math.cos(ang) * spd,
      vy: 3.4 + Math.random() * 3.0,
      vz: Math.sin(ang) * spd,
      rx: (Math.random() - 0.5) * 14,
      ry: (Math.random() - 0.5) * 14,
      rz: (Math.random() - 0.5) * 14,
      life: 6.0,
    });
    this.spawnSparks(worldPos.x, worldPos.y, worldPos.z, 0xfbbf24, 12);
  }

  public step(dt: number): void {
    if (this.hitFlashBoost > 0.005) {
      this.hitFlashBoost = Math.max(0, this.hitFlashBoost - dt * 2.8);
    }

    for (let i = this.debrisChunks.length - 1; i >= 0; i--) {
      const dc = this.debrisChunks[i];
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
        this.scene.remove(dc.mesh);
        this.debrisChunks.splice(i, 1);
      }
    }

    for (let i = this.floorDecals.length - 1; i >= 0; i--) {
      const fd = this.floorDecals[i];
      fd.life -= dt;
      (fd.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (fd.life / fd.maxLife) * 0.55);
      if (fd.life <= 0) {
        this.scene.remove(fd.mesh);
        (fd.mesh.material as THREE.Material).dispose();
        this.floorDecals.splice(i, 1);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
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
        this.scene.remove(sp.mesh);
        this.sparks.splice(i, 1);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      const p = 1 - sw.life / sw.maxLife;
      sw.mesh.scale.setScalar(1 + p * sw.grow);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - p));
      if (sw.life <= 0) {
        this.scene.remove(sw.mesh);
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      }
    }

    for (let i = this.weaponBeams.length - 1; i >= 0; i--) {
      const wb = this.weaponBeams[i];
      wb.life -= dt;
      const frac = Math.max(0, wb.life / wb.maxLife);
      (wb.mesh.material as THREE.MeshBasicMaterial).opacity = Math.pow(frac, 0.75);
      if (wb.shrinkRadial) {
        // Taper beam thickness smoothly down as it dissipates
        const pulse = 0.85 + 0.15 * Math.sin((1 - frac) * Math.PI * 5);
        const rScale = Math.max(0.08, frac * pulse);
        wb.mesh.scale.set(wb.baseScaleX * rScale, wb.baseScaleY, wb.baseScaleZ * rScale);
      } else if (wb.expandForward) {
        const spread = 1 + (1 - frac) * 0.45;
        wb.mesh.scale.set(wb.baseScaleX * spread, wb.baseScaleY * (1 + (1 - frac) * 0.2), wb.baseScaleZ * spread);
      }
      if (wb.life <= 0) {
        this.scene.remove(wb.mesh);
        (wb.mesh.material as THREE.Material).dispose();
        this.weaponBeams.splice(i, 1);
      }
    }

    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      const mf = this.muzzleFlashes[i];
      mf.life -= dt;
      const frac = Math.max(0, mf.life / mf.maxLife);
      const scale = 0.6 + (1 - frac) * mf.grow;
      mf.mesh.scale.setScalar(scale);
      (mf.mesh.material as THREE.MeshBasicMaterial).opacity = frac * frac;
      if (mf.life <= 0) {
        this.scene.remove(mf.mesh);
        (mf.mesh.material as THREE.Material).dispose();
        this.muzzleFlashes.splice(i, 1);
      }
    }

    for (let i = this.sprites.length - 1; i >= 0; i--) {
      const st = this.sprites[i];
      st.life -= dt;
      st.sp.position.y += dt * 1.1;
      (st.sp.material as THREE.SpriteMaterial).opacity = Math.max(0, st.life / 0.75);
      if (st.life <= 0) {
        this.scene.remove(st.sp);
        const mat = st.sp.material as THREE.SpriteMaterial;
        mat.map?.dispose();
        disposeObject(st.sp);
        this.sprites.splice(i, 1);
      }
    }
  }

  public clearTransient(): void {
    for (const wb of this.weaponBeams) {
      this.scene.remove(wb.mesh);
      (wb.mesh.material as THREE.Material).dispose();
    }
    this.weaponBeams.length = 0;
    for (const mf of this.muzzleFlashes) {
      this.scene.remove(mf.mesh);
      (mf.mesh.material as THREE.Material).dispose();
    }
    this.muzzleFlashes.length = 0;
    for (const dc of this.debrisChunks) this.scene.remove(dc.mesh);
    this.debrisChunks.length = 0;
    for (const fd of this.floorDecals) {
      this.scene.remove(fd.mesh);
      (fd.mesh.material as THREE.Material).dispose();
    }
    this.floorDecals.length = 0;
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      (sw.mesh.material as THREE.Material).dispose();
    }
    this.shockwaves.length = 0;
    for (const sp of this.sparks) this.scene.remove(sp.mesh);
    this.sparks.length = 0;
    for (const st of this.sprites) {
      this.scene.remove(st.sp);
      const mat = st.sp.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      disposeObject(st.sp);
    }
    this.sprites.length = 0;
    this.hitFlashBoost = 0;
    this.shakeIntensity = 0;
  }

  public dispose(): void {
    this.clearTransient();
    this.sharedSparkGeo.dispose();
    this.sharedSmokeGeo.dispose();
    this.sharedDecalGeo.dispose();
    this.sharedShockRingGeo.dispose();
    this.sharedBeamGeo.dispose();
    this.sharedFlashGeo.dispose();
    this.sharedFlameConeGeo.dispose();
    this.sharedSmokeMat.dispose();
    this.sparkMatCache.forEach((m) => m.dispose());
    this.sparkMatCache.clear();
  }
}

export function createProjectileMesh(
  kind: 'plasma' | 'missile' | 'flak' | 'mortar' | 'vulcan' | 'harpoon',
  angleDeg: number
): THREE.Mesh {
  const bRad = (angleDeg * Math.PI) / 180;
  if (kind === 'missile') {
    const bolt = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.52, 8),
      new THREE.MeshBasicMaterial({ color: 0xfb7185 })
    );
    bolt.rotation.x = -Math.PI / 2;
    bolt.rotation.z = -bRad + Math.PI / 2;
    return bolt;
  }
  if (kind === 'flak') {
    const pellet = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfdba74 })
    );
    return pellet;
  }
  if (kind === 'mortar') {
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xfb923c, emissive: 0xea580c, emissiveIntensity: 0.9, roughness: 0.3 })
    );
    return shell;
  }
  if (kind === 'vulcan') {
    const slug = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.44),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    slug.rotation.y = arenaAngleToThreeY(angleDeg);
    return slug;
  }
  if (kind === 'harpoon') {
    const hook = new THREE.Mesh(
      new THREE.ConeGeometry(0.13, 0.58, 6),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    hook.rotation.x = -Math.PI / 2;
    hook.rotation.z = -bRad + Math.PI / 2;
    return hook;
  }
  const bolt = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.14, 0.65),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  bolt.rotation.y = arenaAngleToThreeY(angleDeg);
  return bolt;
}

export function createSensorDebugGroup(): {
  group: THREE.Group;
  update: (opts: {
    visible: boolean;
    px: number;
    pz: number;
    angleDeg: number;
    sensorRangePx: number;
    weaponRangePx: number;
    ex: number;
    ez: number;
    losBlocked: boolean;
  }) => void;
} {
  const group = new THREE.Group();
  const sensorRing = new THREE.Mesh(
    new THREE.RingGeometry(0.97, 1.0, 48),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
  );
  sensorRing.rotation.x = -Math.PI / 2;

  const weaponRing = new THREE.Mesh(
    new THREE.RingGeometry(0.96, 1.0, 48),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.28 })
  );
  weaponRing.rotation.x = -Math.PI / 2;

  // Forward detection cone (56 degree half-angle)
  const coneGeo = new THREE.RingGeometry(0.1, 1.0, 24, 1, -Math.PI * 0.28, Math.PI * 0.56);
  const sensorCone = new THREE.Mesh(
    coneGeo,
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.14 })
  );
  sensorCone.rotation.x = -Math.PI / 2;

  const losMat = new THREE.LineBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.75 });
  const losGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]);
  const losLine = new THREE.Line(losGeo, losMat);

  group.add(sensorRing, weaponRing, sensorCone, losLine);
  group.visible = false;

  return {
    group,
    update: ({ visible, px, pz, angleDeg, sensorRangePx, weaponRangePx, ex, ez, losBlocked }) => {
      group.visible = visible;
      if (!visible) return;
      const sr = sensorRangePx * ARENA_SCALE;
      const wr = weaponRangePx * ARENA_SCALE;
      sensorRing.position.set(px, 0.036, pz);
      sensorRing.scale.setScalar(sr);

      weaponRing.position.set(px, 0.038, pz);
      weaponRing.scale.setScalar(wr);

      sensorCone.position.set(px, 0.034, pz);
      sensorCone.scale.setScalar(sr);
      sensorCone.rotation.z = -(angleDeg * Math.PI) / 180;

      const posAttr = losGeo.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(0, px, 0.3, pz);
      posAttr.setXYZ(1, ex, 0.3, ez);
      posAttr.needsUpdate = true;
      losMat.color.setHex(losBlocked ? 0xef4444 : 0x4ade80);
    },
  };
}
