(function () {
  const JIGGLE_KEYWORDS = [
    "breast", "bust", "chest_l", "chest_r", "mune", "oppai", "胸", "乳",
    "skirt", "裙", "hair", "髪", "ribbon", "cape", "sleeve"
  ];

  class SpringNode {
    constructor(object3D, options = {}) {
      this.obj = object3D;
      this.basePos = object3D.position.clone();
      this.baseRot = object3D.rotation.clone();
      this.disp = new THREE.Vector3();
      this.vel = new THREE.Vector3();
      this.stiffness = options.stiffness ?? 48;
      this.damping = options.damping ?? 4.2;
      this.posScale = options.posScale ?? 0.035;
      this.rotScale = options.rotScale ?? 0.28;
      this.maxDisp = options.maxDisp ?? 0.14;
    }

    impulse(ix, iy, iz) {
      this.vel.x += ix;
      this.vel.y += iy;
      this.vel.z += iz;
    }

    step(dt, globalStiffness, globalDamping, accel) {
      const k = globalStiffness ?? this.stiffness;
      const c = globalDamping ?? this.damping;

      // 外力（手机陀螺仪加速度惯性）
      if (accel) {
        this.vel.x -= accel.x * 1.6 * dt;
        this.vel.y -= accel.y * 1.9 * dt;
        this.vel.z -= accel.z * 1.4 * dt;
      }

      // 二阶阻尼弹簧: a = -k*x - c*v
      const ax = -k * this.disp.x - c * this.vel.x;
      const ay = -k * this.disp.y - c * this.vel.y;
      const az = -k * this.disp.z - c * this.vel.z;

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
        this.baseRot.z - this.disp.x * this.rotScale * 0.6
      );
    }
  }

  window.JiggleSystem = class JiggleSystem {
    constructor() {
      this.nodes = [];
      this.stiffness = 48;
      this.damping = 4.2;
      this.pendingAccel = new THREE.Vector3();
    }

    clear() {
      this.nodes = [];
    }

    register(object3D, options) {
      this.nodes.push(new SpringNode(object3D, options));
    }

    autoBindFromRoot(root) {
      root.traverse((obj) => {
        const n = (obj.name || "").toLowerCase();
        if (JIGGLE_KEYWORDS.some((kw) => n.includes(kw))) {
          const isSoft = n.includes("breast") || n.includes("bust") || n.includes("胸") || n.includes("mune") || n.includes("jiggle_soft");
          this.register(obj, {
            posScale: isSoft ? 0.05 : 0.02,
            rotScale: isSoft ? 0.36 : 0.22,
            maxDisp: isSoft ? 0.16 : 0.12
          });
        }
      });
    }

    pokeAll(ix, iy, iz) {
      for (const node of this.nodes) {
        node.impulse(ix, iy, iz);
      }
    }

    pokeNear(worldPoint, ix, iy, iz, radius = 0.45) {
      const tmp = new THREE.Vector3();
      let hitAny = false;
      for (const node of this.nodes) {
        node.obj.getWorldPosition(tmp);
        const d = tmp.distanceTo(worldPoint);
        if (d < radius) {
          const w = 1.0 - d / radius;
          node.impulse(ix * (0.5 + w), iy * (0.5 + w), iz * (0.5 + w));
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

    update(dt) {
      const clampedDt = Math.min(dt, 0.033);
      for (const node of this.nodes) {
        node.step(clampedDt, this.stiffness, this.damping, this.pendingAccel);
      }
      this.pendingAccel.multiplyScalar(0.8);
    }
  };
})();
