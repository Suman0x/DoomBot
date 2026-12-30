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

  public spawnFlipArc(wx: number, wz: number, color = 0xfbbf24): void {
    // Angled golden hydraulic flipper ramp snapping upward from the floor
    const ramp = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.14, 2.2),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ramp.position.set(wx, 0.55, wz);
    ramp.rotation.x = -0.78;
    this.scene.add(ramp);
    this.weaponBeams.push({
      mesh: ramp,
      life: 0.36,
      maxLife: 0.36,
      baseScaleX: 1,
      baseScaleY: 1,
      baseScaleZ: 1,
      shrinkRadial: true,
    });
    // Rising hydraulic arc sparks
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const fin = new THREE.Mesh(
        this.sharedSparkGeo,
        this.getSparkMat(color)
      );
      fin.position.set(wx + Math.cos(a) * 0.65, 0.25, wz + Math.sin(a) * 0.65);
      this.scene.add(fin);
      this.sparks.push({
        mesh: fin,
        vx: Math.cos(a) * 1.4,
        vy: 8.5 + Math.random() * 2.5,
        vz: Math.sin(a) * 1.4,
        life: 0.45,
        maxLife: 0.45,
        gravity: 14,
      });
    }
    this.spawnShockwave(wx, wz, color, 4.8);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
  }

  public spawnDashTrail(wx: number, wz: number, angleDeg: number): void {
    const rad = (angleDeg * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dz = Math.sin(rad);
    for (let i = 0; i < 4; i++) {
      const chev = new THREE.Mesh(
        new THREE.TorusGeometry(0.55 + i * 0.16, 0.06, 6, 3),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x38bdf8 : 0xe0f2fe,
          transparent: true,
          opacity: 0.9 - i * 0.15,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      chev.position.set(wx - dx * (i * 0.85), 0.48, wz - dz * (i * 0.85));
      chev.rotation.y = arenaAngleToThreeY(angleDeg);
      this.scene.add(chev);
      this.weaponBeams.push({
        mesh: chev,
        life: 0.26 + i * 0.06,
        maxLife: 0.26 + i * 0.06,
        baseScaleX: 1,
        baseScaleY: 1,
        baseScaleZ: 1,
        shrinkRadial: true,
      });
    }
    this.spawnSparks(wx, 0.35, wz, 0x38bdf8, 12);
  }

  public spawnEmpDome(wx: number, wz: number, radiusScale = 1): void {
    const dome = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        wireframe: true,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    dome.position.set(wx, 0.45, wz);
    this.scene.add(dome);
    this.muzzleFlashes.push({ mesh: dome, life: 0.45, maxLife: 0.45, grow: 5.5 * radiusScale });
    const tiltRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.2 * radiusScale, 0.07, 8, 32),
      new THREE.MeshBasicMaterial({
        color: 0xe879f9,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    tiltRing.position.set(wx, 0.6, wz);
    tiltRing.rotation.x = Math.PI * 0.38;
    tiltRing.rotation.z = 0.4;
    this.scene.add(tiltRing);
    this.weaponBeams.push({
      mesh: tiltRing,
      life: 0.42,
      maxLife: 0.42,
      baseScaleX: 1,
      baseScaleY: 1,
      baseScaleZ: 1,
      shrinkRadial: true,
    });
    this.spawnSparks(wx, 0.55, wz, 0xc084fc, 16);
  }

  public spawnAegisHalo(wx: number, wz: number): void {
    // Tall rotating golden cathedral ring + rising emerald/gold healing motes
    for (let i = 0; i < 2; i++) {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(1.65 + i * 0.45, 0.09, 8, 28),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0xfbbf24 : 0xfef08a,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.position.set(wx, 0.9 + i * 0.55, wz);
      halo.rotation.x = Math.PI / 2;
      this.scene.add(halo);
      this.weaponBeams.push({
        mesh: halo,
        life: 0.72,
        maxLife: 0.72,
        baseScaleX: 1,
        baseScaleY: 1,
        baseScaleZ: 1,
        shrinkRadial: true,
      });
    }
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.5 + Math.random() * 1.4;
      const m = new THREE.Mesh(this.sharedSparkGeo, this.getSparkMat(i % 2 === 0 ? 0xfef08a : 0x4ade80));
      m.position.set(wx + Math.cos(a) * r, 0.2, wz + Math.sin(a) * r);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vx: 0,
        vy: 3.4 + Math.random() * 2.5,
        vz: 0,
        life: 0.85,
        maxLife: 0.85,
        gravity: -1.5,
      });
    }
  }

  public spawnDefenseWrap(wx: number, wz: number): void {
    // 3 crisp cyan/white energy bands wrapping upward around the robot
    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(1.18 + i * 0.12, 0.065, 8, 28),
        new THREE.MeshBasicMaterial({
          color: i === 1 ? 0xffffff : 0x38bdf8,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      band.position.set(wx, 0.32 + i * 0.34, wz);
      band.rotation.x = Math.PI / 2;
      this.scene.add(band);
      this.weaponBeams.push({
        mesh: band,
        life: 0.42 + i * 0.08,
        maxLife: 0.42 + i * 0.08,
        baseScaleX: 1,
        baseScaleY: 1,
        baseScaleZ: 1,
        shrinkRadial: true,
      });
    }
    this.spawnShockwave(wx, wz, 0x38bdf8, 4.4);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const m = new THREE.Mesh(this.sharedSparkGeo, this.getSparkMat(i % 2 === 0 ? 0x38bdf8 : 0xe0f2fe));
      m.position.set(wx + Math.cos(a) * 1.15, 0.25, wz + Math.sin(a) * 1.15);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vx: -Math.cos(a) * 0.6,
        vy: 3.2 + Math.random() * 1.8,
        vz: -Math.sin(a) * 0.6,
        life: 0.5,
        maxLife: 0.5,
        gravity: -1.0,
      });
    }
  }

  public spawnCycloneBlades(wx: number, wz: number): void {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.08, 0.24),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xfbbf24 : 0xffffff,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      blade.position.set(wx + Math.cos(a) * 1.45, 0.48 + (i % 2) * 0.25, wz + Math.sin(a) * 1.45);
      blade.rotation.y = -a;
      this.scene.add(blade);
      this.weaponBeams.push({
        mesh: blade,
        life: 0.24,
        maxLife: 0.24,
        baseScaleX: 1,
        baseScaleY: 1,
        baseScaleZ: 1,
        shrinkRadial: true,
      });
    }
  }

  public spawnPlasmaBarrageFan(x1: number, z1: number, angleRad: number): void {
    [-0.18, 0, 0.18].forEach((off, idx) => {
      const a = angleRad + off;
      const len = 14;
      const x2 = x1 + Math.cos(a) * len;
      const z2 = z1 + Math.sin(a) * len;
      this.spawnBeam(x1, z1, x2, z2, idx === 1 ? 0xffffff : 0x38bdf8, idx === 1 ? 0.16 : 0.1, 0.34);
      const orb = new THREE.Mesh(
        this.sharedFlashGeo,
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      orb.position.set(x1 + Math.cos(a) * 1.6, 0.48, z1 + Math.sin(a) * 1.6);
      this.scene.add(orb);
      this.muzzleFlashes.push({ mesh: orb, life: 0.22, maxLife: 0.22, grow: 2.6 });
    });
  }

  public spawnFireBurst(wx: number, wz: number, radius = 1.9): void {
    this.spawnFloorDecal(wx, wz, radius, 0x1c0b05, 5.5, 0.68);
    this.spawnShockwave(wx, wz, 0xf97316, radius * 3.1);
    this.spawnSparks(wx, 0.3, wz, 0xf97316, 18);
    this.spawnSparks(wx, 0.55, wz, 0xfef08a, 10);
    const core = new THREE.Mesh(
      this.sharedFlashGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    core.position.set(wx, 0.45, wz);
    core.scale.setScalar(radius * 0.75);
    this.scene.add(core);
    this.muzzleFlashes.push({ mesh: core, life: 0.28, maxLife: 0.28, grow: 2.8 });
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
  }

  public spawnCraterImpact(wx: number, wz: number, color = 0xf59e0b, radius = 2.6): void {
    this.spawnFloorDecal(wx, wz, radius, 0x0f172a, 6.5, 0.72);
    this.spawnShockwave(wx, wz, color, radius * 4.1);
    this.spawnShockwave(wx, wz, 0xffffff, radius * 2.4);
    this.spawnSparks(wx, 0.35, wz, color, 26);
    this.spawnSparks(wx, 0.6, wz, 0xffffff, 10);
    this.spawnSmoke(wx, wz);
    this.hitFlashBoost = Math.min(1, this.hitFlashBoost + 0.55);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.62);
  }

  public spawnOverloadBlast(wx: number, wz: number, color = 0x38bdf8): void {
    this.spawnFloorDecal(wx, wz, 3.0, 0x090d16, 7.0, 0.75);
    this.spawnShockwave(wx, wz, color, 11.5);
    this.spawnShockwave(wx, wz, 0xe879f9, 8.2);
    this.spawnShockwave(wx, wz, 0xffffff, 5.2);
    this.spawnSparks(wx, 0.5, wz, color, 32);
    this.spawnSparks(wx, 0.8, wz, 0xffffff, 16);
    const flash = new THREE.Mesh(
      this.sharedFlashGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flash.position.set(wx, 0.6, wz);
    flash.scale.setScalar(1.6);
    this.scene.add(flash);
    this.muzzleFlashes.push({ mesh: flash, life: 0.24, maxLife: 0.24, grow: 5.5 });
    this.hitFlashBoost = 1;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.78);
  }

  public spawnFrostNova(wx: number, wz: number): void {
    this.spawnFloorDecal(wx, wz, 2.8, 0x0ea5e9, 5.5, 0.48);
    this.spawnShockwave(wx, wz, 0x7dd3fc, 9.6);
    this.spawnShockwave(wx, wz, 0xe0f2fe, 5.8);
    this.spawnSparks(wx, 0.4, wz, 0xbae6fd, 24);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const dist = 1.15 + Math.random() * 0.65;
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 1.35 + Math.random() * 0.5, 5),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x7dd3fc : 0xe0f2fe,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      spike.position.set(wx + Math.cos(a) * dist, 0.55, wz + Math.sin(a) * dist);
      spike.rotation.z = -Math.cos(a) * 0.35;
      spike.rotation.x = Math.sin(a) * 0.35;
      this.scene.add(spike);
      this.weaponBeams.push({
        mesh: spike,
        life: 0.55,
        maxLife: 0.55,
        baseScaleX: 1,
        baseScaleY: 1,
        baseScaleZ: 1,
        shrinkRadial: true,
      });
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
  }

  public spawnSkyBolt(wx: number, wz: number): void {
    // True jagged multi-segment zig-zag lightning bolt from sky to ground!
    let prevX = wx + (Math.random() - 0.5) * 2.2;
    let prevY = 14;
    let prevZ = wz + (Math.random() - 0.5) * 2.2;
    const segs = 7;
    for (let s = 1; s <= segs; s++) {
      const frac = s / segs;
      const nextY = 14 * (1 - frac);
      const jitter = s === segs ? 0 : 1.35 * (1 - frac * 0.45);
      const nextX = wx + (Math.random() - 0.5) * 2 * jitter;
      const nextZ = wz + (Math.random() - 0.5) * 2 * jitter;
      const p1 = new THREE.Vector3(prevX, prevY, prevZ);
      const p2 = new THREE.Vector3(nextX, nextY, nextZ);
      const diff = new THREE.Vector3().subVectors(p2, p1);
      const len = Math.max(0.2, diff.length());
      const segMesh = new THREE.Mesh(
        this.sharedBeamGeo,
        new THREE.MeshBasicMaterial({
          color: s % 2 === 0 ? 0xffffff : 0x22d3ee,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      segMesh.scale.set(0.24, len, 0.24);
      segMesh.position.copy(p1).add(p2).multiplyScalar(0.5);
      segMesh.quaternion.setFromUnitVectors(this.upAxis, diff.normalize());
      this.scene.add(segMesh);
      this.weaponBeams.push({
        mesh: segMesh,
        life: 0.34,
        maxLife: 0.34,
        baseScaleX: 0.24,
        baseScaleY: len,
        baseScaleZ: 0.24,
        shrinkRadial: true,
      });
      prevX = nextX;
      prevY = nextY;
      prevZ = nextZ;
    }
    this.spawnFloorDecal(wx, wz, 1.5, 0x0f172a, 5.0, 0.62);
    this.spawnShockwave(wx, wz, 0x22d3ee, 7.2);
    this.spawnSparks(wx, 0.55, wz, 0x67e8f9, 26);
    this.spawnSparks(wx, 0.8, wz, 0xffffff, 12);
    this.hitFlashBoost = Math.min(1, this.hitFlashBoost + 0.72);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
  }

  public spawnSuplexArc(x1: number, z1: number, x2: number, z2: number): void {
    // High overhead curved emerald grapple tether showing the exact flip arc
    const midX = (x1 + x2) * 0.5;
    const midZ = (z1 + z2) * 0.5;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(x1, 0.5, z1),
      new THREE.Vector3(midX, 4.6, midZ),
      new THREE.Vector3(x2, 0.5, z2)
    );
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 16, 0.12, 8, false),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(tube);
    this.weaponBeams.push({
      mesh: tube,
      life: 0.44,
      maxLife: 0.44,
      baseScaleX: 1,
      baseScaleY: 1,
      baseScaleZ: 1,
      shrinkRadial: true,
    });
    this.spawnFlipArc(x2, z2, 0x34d399);
  }

  public spawnOrbitalBeam(wx: number, wz: number): void {
    // Satellite target crosshair reticle on the floor + massive magenta/white sky cannon beam
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.08, 2.2),
        new THREE.MeshBasicMaterial({
          color: 0xf0abfc,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      bar.position.set(wx + Math.cos(a) * 1.9, 0.12, wz + Math.sin(a) * 1.9);
      bar.rotation.y = -a + Math.PI / 2;
      this.scene.add(bar);
      this.weaponBeams.push({
        mesh: bar,
        life: 0.58,
        maxLife: 0.58,
        baseScaleX: 1,
        baseScaleY: 1,
        baseScaleZ: 1,
        shrinkRadial: true,
      });
    }
    const outer = new THREE.Mesh(
      this.sharedBeamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe879f9,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    outer.scale.set(1.5, 18, 1.5);
    outer.position.set(wx, 9, wz);
    this.scene.add(outer);
    this.weaponBeams.push({
      mesh: outer,
      life: 0.48,
      maxLife: 0.48,
      baseScaleX: 1.5,
      baseScaleY: 18,
      baseScaleZ: 1.5,
      shrinkRadial: true,
    });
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
    core.scale.set(0.5, 18, 0.5);
    core.position.set(wx, 9, wz);
    this.scene.add(core);
    this.weaponBeams.push({
      mesh: core,
      life: 0.38,
      maxLife: 0.38,
      baseScaleX: 0.5,
      baseScaleY: 18,
      baseScaleZ: 0.5,
      shrinkRadial: true,
    });
    this.spawnCraterImpact(wx, wz, 0xe879f9, 2.9);
  }

  public spawnSolarFlare(wx: number, wz: number): void {
    // 8 radiating golden sun-ray beams bursting outward like a star!
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ray = new THREE.Mesh(
        this.sharedBeamGeo,
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xfef08a : 0xf59e0b,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ray.scale.set(0.18, 6.2, 0.18);
      ray.position.set(wx + Math.cos(a) * 3.1, 0.65, wz + Math.sin(a) * 3.1);
      ray.rotation.z = Math.PI / 2;
      ray.rotation.y = -a;
      this.scene.add(ray);
      this.weaponBeams.push({
        mesh: ray,
        life: 0.45,
        maxLife: 0.45,
        baseScaleX: 0.18,
        baseScaleY: 6.2,
        baseScaleZ: 0.18,
        shrinkRadial: true,
      });
    }
    this.spawnSparks(wx, 0.5, wz, 0xfef08a, 24);
    this.spawnSparks(wx, 0.75, wz, 0xf97316, 14);
    const orb = new THREE.Mesh(
      this.sharedFlashGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    orb.position.set(wx, 0.65, wz);
    orb.scale.setScalar(1.4);
    this.scene.add(orb);
    this.muzzleFlashes.push({ mesh: orb, life: 0.28, maxLife: 0.28, grow: 4.5 });
    this.hitFlashBoost = Math.min(1, this.hitFlashBoost + 0.65);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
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
