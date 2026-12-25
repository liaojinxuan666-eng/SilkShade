(function () {
  const JIGGLE_KEYWORDS = [
    "breast", "bust", "chest_l", "chest_r", "mune", "oppai", "胸", "乳",
    "skirt", "裙", "hair", "髪", "ribbon", "bow", "cape", "sleeve", "tail"
  ];

  // 1) 骨骼/节点弹簧（用于导入的 .glb/.vrm 骨骼 + 裙摆/头发/蝴蝶结）
  class BoneSpringNode {
    constructor(object3D, options = {}) {
      this.obj = object3D;
      this.basePos = object3D.position.clone();
      this.baseRot = object3D.rotation.clone();
      this.baseScale = object3D.scale.clone();
      this.disp = new THREE.Vector3();
      this.vel = new THREE.Vector3();
      this.posScale = options.posScale ?? 0.028;
      this.rotScale = options.rotScale ?? 0.28;
      this.squashScale = options.squashScale ?? 0.0;
      this.maxDisp = options.maxDisp ?? 0.14;
      this.gravitySag = options.gravitySag ?? 0.0;
    }

    impulse(ix, iy, iz) {
      this.vel.x += ix;
      this.vel.y += iy;
      this.vel.z += iz;
    }

    resetPose() {
      this.disp.set(0, 0, 0);
      this.vel.set(0, 0, 0);
      this.obj.position.copy(this.basePos);
      this.obj.rotation.copy(this.baseRot);
      this.obj.scale.copy(this.baseScale);
    }

    step(dt, stiffness, damping, accel) {
      if (accel) {
        this.vel.x -= accel.x * 2.1 * dt;
        this.vel.y -= accel.y * 2.4 * dt;
        this.vel.z -= accel.z * 1.8 * dt;
      }

      const targetY = -this.gravitySag;
      const ax = -stiffness * this.disp.x - damping * this.vel.x;
      const ay = -stiffness * (this.disp.y - targetY) - damping * this.vel.y;
      const az = -stiffness * this.disp.z - damping * this.vel.z;

      this.vel.x += ax * dt;
      this.vel.y += ay * dt;
      this.vel.z += az * dt;

      this.disp.x += this.vel.x * dt;
      this.disp.y += this.vel.y * dt;
      this.disp.z += this.vel.z * dt;

      if (this.disp.length() > this.maxDisp) {
        this.disp.setLength(this.maxDisp);
      }

      this.obj.position.set(
        this.basePos.x + this.disp.x * this.posScale,
        this.basePos.y + this.disp.y * this.posScale,
        this.basePos.z + this.disp.z * this.posScale
      );
      this.obj.rotation.set(
        this.baseRot.x + this.disp.y * this.rotScale,
        this.baseRot.y + this.disp.x * this.rotScale,
        this.baseRot.z - this.disp.x * this.rotScale * 0.55
      );
      if (this.squashScale > 0) {
        // 体积守恒挤压拉伸：下坠时略微拉长变窄，回弹时微微鼓起
        const sy = 1.0 - this.disp.y * this.squashScale;
        const sxz = 1.0 / Math.sqrt(Math.max(0.75, sy));
        this.obj.scale.set(this.baseScale.x * sxz, this.baseScale.y * sy, this.baseScale.z * sxz);
      }
    }
  }

  // 2) 真软体顶点形变器（对没有独立骨骼的网格或素体表面，直接平滑驱动局部顶点肉感波动）
  class SoftVertexZone {
    constructor(mesh, localCenter, radius, options = {}) {
      this.mesh = mesh;
      this.localCenter = localCenter.clone();
      this.radius = radius;
      this.disp = new THREE.Vector3();
      this.vel = new THREE.Vector3();
      this.strength = options.strength ?? 0.032;
      this.maxDisp = options.maxDisp ?? 0.22;
      this.isCustom = Boolean(options.isCustom);

      // 若同一 geometry 被多个网格共享，先独立克隆，避免在左腿加点却牵连右腿
      if (mesh.geometry.userData._softOwner && mesh.geometry.userData._softOwner !== mesh) {
        mesh.geometry = mesh.geometry.clone();
      }
      const geo = mesh.geometry;
      geo.userData._softOwner = mesh;

      const posAttr = geo.attributes.position;
      if (!geo.userData._origPositions) {
        geo.userData._origPositions = new Float32Array(posAttr.array);
      }

      // 预计算受影响的顶点索引和光滑三次权重
      this.indices = [];
      this.weights = [];
      const orig = geo.userData._origPositions;
      const v = new THREE.Vector3();
      for (let i = 0; i < posAttr.count; i++) {
        v.set(orig[i * 3], orig[i * 3 + 1], orig[i * 3 + 2]);
        const d = v.distanceTo(localCenter);
        if (d < radius) {
          const t = 1.0 - d / radius;
          const w = t * t * (3.0 - 2.0 * t); // smoothstep cubic
          this.indices.push(i);
          this.weights.push(w);
        }
      }
    }

    getWorldCenter(out) {
      return out.copy(this.localCenter).applyMatrix4(this.mesh.matrixWorld);
    }

    impulse(ix, iy, iz) {
      this.vel.x += ix;
      this.vel.y += iy;
      this.vel.z += iz;
    }

    step(dt, stiffness, damping, accel) {
      if (accel) {
        this.vel.x -= accel.x * 2.5 * dt;
        this.vel.y -= accel.y * 2.8 * dt;
        this.vel.z -= accel.z * 2.1 * dt;
      }

      const ax = -stiffness * this.disp.x - damping * this.vel.x;
      const ay = -stiffness * this.disp.y - damping * this.vel.y;
      const az = -stiffness * this.disp.z - damping * this.vel.z;

      this.vel.x += ax * dt;
      this.vel.y += ay * dt;
      this.vel.z += az * dt;

      this.disp.x += this.vel.x * dt;
      this.disp.y += this.vel.y * dt;
      this.disp.z += this.vel.z * dt;

      if (this.disp.length() > this.maxDisp) {
        this.disp.setLength(this.maxDisp);
      }
    }
  }

  window.JiggleSystem = class JiggleSystem {
    constructor() {
      this.nodes = [];
      this.softZones = [];
      this.stiffness = 44;
      this.damping = 1.8;
      this.pendingAccel = new THREE.Vector3();
      this.lastCamAzimuth = 0;
    }

    restoreSoftMeshes(zones) {
      const meshes = new Set(zones.map((z) => z.mesh));
      meshes.forEach((mesh) => {
        const geo = mesh.geometry;
        const orig = geo?.userData?._origPositions;
        const pos = geo?.attributes?.position;
        if (orig && pos) {
          pos.array.set(orig);
          pos.needsUpdate = true;
          if (pos.count <= 4000) geo.computeVertexNormals();
        }
      });
    }

    clear() {
      this.restoreSoftMeshes(this.softZones);
      this.nodes = [];
      this.softZones = [];
    }

    clearCustomSoftZones() {
      const removed = this.softZones.filter((z) => z.isCustom);
      this.softZones = this.softZones.filter((z) => !z.isCustom);
      this.restoreSoftMeshes(removed);
      return removed.length;
    }

    getStats() {
      return {
        bones: this.nodes.length,
        softZones: this.softZones.length,
        customZones: this.softZones.filter((z) => z.isCustom).length
      };
    }

    registerBone(object3D, options) {
      if (this.nodes.some((n) => n.obj === object3D)) return;
      this.nodes.push(new BoneSpringNode(object3D, options));
    }

    registerSoftZone(mesh, localCenter, radius, options) {
      const zone = new SoftVertexZone(mesh, localCenter, radius, options);
      if (zone.indices.length > 0) {
        this.softZones.push(zone);
      }
      return zone;
    }

    autoBindFromRoot(root) {
      root.traverse((obj) => {
        const n = (obj.name || "").toLowerCase();
        if (n.includes("_stockingshell")) return;
        if (JIGGLE_KEYWORDS.some((kw) => n.includes(kw))) {
          const isSoft = n.includes("breast") || n.includes("bust") || n.includes("胸") || n.includes("mune") || n.includes("jiggle_soft");
          this.registerBone(obj, {
            posScale: isSoft ? 0.036 : 0.018,
            rotScale: isSoft ? 0.34 : 0.24,
            squashScale: isSoft ? 0.48 : 0.0,
            maxDisp: isSoft ? 0.16 : 0.12
          });
        }
      });
    }

    pokeAll(ix, iy, iz) {
      for (const n of this.nodes) n.impulse(ix, iy, iz);
      for (const z of this.softZones) z.impulse(ix * 1.1, iy * 1.1, iz * 1.1);
    }

    pokeNear(worldPoint, ix, iy, iz, radius = 0.42) {
      const tmp = new THREE.Vector3();
      let hitAny = false;

      for (const n of this.nodes) {
        n.obj.getWorldPosition(tmp);
        const d = tmp.distanceTo(worldPoint);
        if (d < radius) {
          const w = 1.0 - d / radius;
          n.impulse(ix * (0.45 + w), iy * (0.45 + w), iz * (0.45 + w));
          hitAny = true;
        }
      }

      for (const z of this.softZones) {
        z.getWorldCenter(tmp);
        const d = tmp.distanceTo(worldPoint);
        if (d < radius) {
          const w = 1.0 - d / radius;
          z.impulse(ix * (0.55 + w), iy * (0.55 + w), iz * (0.55 + w));
          hitAny = true;
        }
      }

      if (!hitAny) {
        this.pokeAll(ix * 0.45, iy * 0.45, iz * 0.45);
      }
    }

    pushAcceleration(ax, ay, az) {
      this.pendingAccel.set(ax, ay, az);
    }

    // 旋转视角时也能带动轻微惯性摇晃
    pushSpinDelta(dAzimuth) {
      if (Math.abs(dAzimuth) > 0.0005) {
        const imp = Math.max(-1.8, Math.min(1.8, dAzimuth * 16.0));
        for (const n of this.nodes) n.impulse(imp * 0.35, -Math.abs(imp) * 0.15, 0);
        for (const z of this.softZones) z.impulse(imp * 0.45, -Math.abs(imp) * 0.18, 0);
      }
    }

    update(dt) {
      const clampedDt = Math.min(dt, 0.033);
      for (const node of this.nodes) {
        node.step(clampedDt, this.stiffness, this.damping, this.pendingAccel);
      }

      // 批量更新软体顶点网格
      const touchedMeshes = new Set();
      for (const z of this.softZones) {
        z.step(clampedDt, this.stiffness, this.damping, this.pendingAccel);
        touchedMeshes.add(z.mesh);
      }

      touchedMeshes.forEach((mesh) => {
        const geo = mesh.geometry;
        const orig = geo.userData._origPositions;
        const pos = geo.attributes.position;
        if (!orig || !pos) return;
        pos.array.set(orig);

        let moved = false;
        for (const z of this.softZones) {
          if (z.mesh !== mesh) continue;
          const dx = z.disp.x * z.strength;
          const dy = z.disp.y * z.strength;
          const dz = z.disp.z * z.strength;
          if (dx * dx + dy * dy + dz * dz > 1e-10) moved = true;
          const idxs = z.indices;
          const ws = z.weights;
          for (let k = 0; k < idxs.length; k++) {
            const idx = idxs[k] * 3;
            const w = ws[k];
            pos.array[idx] += dx * w;
            pos.array[idx + 1] += dy * w;
            pos.array[idx + 2] += dz * w;
          }
        }
        pos.needsUpdate = true;
        if (moved && pos.count <= 4000) {
          geo.computeVertexNormals();
        }
      });

      this.pendingAccel.multiplyScalar(0.75);
    }
  };
})();
