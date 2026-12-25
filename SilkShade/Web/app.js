(function () {
  const hasNativeBridge = () =>
    Boolean(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.nativeBridge);

  let webToastTimer = null;
  function showWebToast(text) {
    const el = document.getElementById("web-toast");
    if (!el) return;
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(webToastTimer);
    webToastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  const nativePost = (payload) => {
    if (hasNativeBridge()) {
      window.webkit.messageHandlers.nativeBridge.postMessage(payload);
    } else if (payload.action === "toast" && payload.text) {
      showWebToast(payload.text);
    }
  };

  // --- Renderer & Studio IBL Environment ---
  const canvas = document.getElementById("gl-canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x190a30);
  scene.fog = new THREE.FogExp2(0x190a30, 0.062);

  if (window.RoomEnvironment) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new window.RoomEnvironment();
    scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environmentIntensity = 0.48;
    roomEnv.dispose();
    pmrem.dispose();
  }

  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.05, 60);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 0.65;
  controls.maxDistance = 6.0;

  // 平滑相机机位过渡状态
  const camTransition = {
    active: false,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
    progress: 1.0,
    duration: 0.45
  };

  controls.addEventListener("start", () => {
    camTransition.active = false;
  });

  function getCameraFraming(preset) {
    const isPortrait = window.innerHeight > window.innerWidth;
    if (preset === "upper") {
      return isPortrait
        ? { pos: [0, 1.38, 1.85], target: [0, 1.18, 0] }
        : { pos: [-0.18, 1.44, 1.62], target: [-0.18, 1.38, 0] };
    }
    if (preset === "legs") {
      return isPortrait
        ? { pos: [0.16, 0.50, 2.25], target: [0, 0.24, 0] }
        : { pos: [-0.10, 0.54, 1.85], target: [-0.18, 0.48, 0] };
    }
    // full
    return isPortrait
      ? { pos: [0, 0.92, 5.15], target: [0, 0.44, 0] }
      : { pos: [-0.22, 1.02, 3.65], target: [-0.22, 0.94, 0] };
  }

  function applyCameraPreset(preset, instant = false) {
    state.camPreset = preset;
    document.querySelectorAll(".cam-preset").forEach((b) => {
      b.classList.toggle("active", b.dataset.cam === preset);
    });
    const f = getCameraFraming(preset);
    if (instant) {
      camTransition.active = false;
      camera.position.set(f.pos[0], f.pos[1], f.pos[2]);
      controls.target.set(f.target[0], f.target[1], f.target[2]);
      controls.update();
    } else {
      camTransition.fromPos.copy(camera.position);
      camTransition.toPos.set(f.pos[0], f.pos[1], f.pos[2]);
      camTransition.fromTarget.copy(controls.target);
      camTransition.toTarget.set(f.target[0], f.target[1], f.target[2]);
      camTransition.progress = 0;
      camTransition.active = true;
    }
  }

  // --- Lights ---
  const ambientLight = new THREE.AmbientLight(0xe5d4ff, 0.52);
  scene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight(0xfff6ff, 1.5);
  keyLight.position.set(2.0, 3.2, 2.8);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x9b7cff, 0.55);
  fillLight.position.set(-2.2, 1.5, 1.8);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xc874ff, 1.35);
  rimLight.position.set(-2.4, 2.2, -2.5);
  scene.add(rimLight);

  // --- Showcase Stage Pedestal (暗紫玻璃感展示台 + 双层发光星环) ---
  function buildStagePedestal() {
    const stageGroup = new THREE.Group();
    stageGroup.name = "StagePedestal";

    const discGeo = new THREE.CylinderGeometry(0.68, 0.74, 0.036, 64);
    const discMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a0e32,
      roughness: 0.22,
      metalness: 0.35,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = -0.02;
    stageGroup.add(disc);

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xc57bff,
      transparent: true,
      opacity: 0.72
    });
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.685, 0.0055, 12, 96), outerRingMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = -0.002;
    stageGroup.add(outerRing);

    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xf2d9ff,
      transparent: true,
      opacity: 0.38
    });
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.003, 10, 72), innerRingMat);
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.001;
    stageGroup.add(innerRing);

    // 柔和地面光晕贴图
    const glowCanvas = document.createElement("canvas");
    glowCanvas.width = 256;
    glowCanvas.height = 256;
    const gctx = glowCanvas.getContext("2d");
    const rad = gctx.createRadialGradient(128, 128, 12, 128, 128, 126);
    rad.addColorStop(0, "rgba(195, 125, 255, 0.38)");
    rad.addColorStop(0.55, "rgba(130, 72, 220, 0.14)");
    rad.addColorStop(1, "rgba(130, 72, 220, 0)");
    gctx.fillStyle = rad;
    gctx.fillRect(0, 0, 256, 256);

    const glowTex = new THREE.CanvasTexture(glowCanvas);
    const glowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 2.1),
      new THREE.MeshBasicMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    glowPlane.rotation.x = -Math.PI / 2;
    glowPlane.position.y = -0.037;
    stageGroup.add(glowPlane);

    stageGroup.userData = { outerRingMat, innerRingMat, discMat };
    return stageGroup;
  }

  const stagePedestal = buildStagePedestal();
  scene.add(stagePedestal);

  // --- Starfield ---
  const starGeo = new THREE.BufferGeometry();
  const starCount = 780;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 18;
    starPos[i * 3 + 1] = (Math.random() - 0.25) * 12;
    starPos[i * 3 + 2] = -2.2 - Math.random() * 14;
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xebd4ff,
    size: 0.042,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  scene.add(starPoints);

  // --- Core State ---
  const jiggleSystem = new window.JiggleSystem();
  let stockingEntries = []; // [{ baseMesh, shellMesh, material, tearMask, pullSpring }]
  let currentRoot = null;
  let baseRootY = 0;
  let currentVRM = null;
  let currentMixer = null;
  let currentActions = [];
  let demoFaceController = null;
  let savedModels = [];
  let activeModelId = "builtin_demo";

  const state = {
    mode: "orbit", // orbit | pull | tear | slide | poke | pick_leg | pick_jiggle
    camPreset: "full",
    paused: false,
    breathe: true,
    autoRotate: false,
    motionEnabled: true,
    tearSize: 18,
    preset: window.STOCKING_PRESETS[1],
    gloss: 0.55,
    denier: 25,
    height: 0.94,
    lightAngle: 38,
    lightIntensity: 1.25,
    rimIntensity: 1.2,
    activeExpression: "neutral"
  };

  applyCameraPreset("full", true);

  function updatePhysicsBadge() {
    const el = document.getElementById("physics-badge");
    if (!el) return;
    const s = jiggleSystem.getStats();
    el.textContent = `丝袜 ${stockingEntries.length} · 物理 ${s.bones + s.softZones}`;
  }

  function makePullSpring() {
    return {
      active: false,
      grabPoint: new THREE.Vector3(),
      grabUv: new THREE.Vector2(),
      pullVec: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      strength: 1.0
    };
  }

  function computeMeshRelativeYBounds(mesh) {
    mesh.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(mesh);
    if (!box.isEmpty()) {
      const minY = box.min.y - baseRootY;
      const maxY = box.max.y - baseRootY;
      if (maxY - minY > 0.05) {
        return { legMinY: minY, legMaxY: maxY };
      }
    }
    return { legMinY: 0.04, legMaxY: 0.92 };
  }

  // 为任意腿部网格（静态 Mesh 或带骨骼动画的 SkinnedMesh）套上独立外层丝袜壳
  function attachStockingShell(baseMesh, legMinY, legMaxY, shellOffset = 0.0028) {
    let minY = legMinY;
    let maxY = legMaxY;
    if (minY == null || maxY == null) {
      const bounds = computeMeshRelativeYBounds(baseMesh);
      minY = bounds.legMinY;
      maxY = bounds.legMaxY;
    }

    const tearMask = window.createTearMaskCanvas();
    const mat = window.createStockingMaterial(tearMask.texture, {
      legMinY: minY,
      legMaxY: maxY,
      rootY: currentRoot ? currentRoot.position.y : baseRootY,
      shellOffset,
      pullRadius: 0.072
    });

    let shellMesh;
    if (baseMesh.isSkinnedMesh && baseMesh.skeleton) {
      shellMesh = new THREE.SkinnedMesh(baseMesh.geometry, mat);
      shellMesh.bindMode = baseMesh.bindMode;
      shellMesh.bind(baseMesh.skeleton, baseMesh.bindMatrix.clone());
      shellMesh.frustumCulled = false;
    } else {
      shellMesh = new THREE.Mesh(baseMesh.geometry, mat);
    }

    if (baseMesh.morphTargetDictionary && baseMesh.morphTargetInfluences) {
      shellMesh.morphTargetDictionary = baseMesh.morphTargetDictionary;
      shellMesh.morphTargetInfluences = baseMesh.morphTargetInfluences.slice();
    }

    shellMesh.name = (baseMesh.name || "Leg") + "_StockingShell";
    shellMesh.position.copy(baseMesh.position);
    shellMesh.rotation.copy(baseMesh.rotation);
    shellMesh.scale.copy(baseMesh.scale);
    shellMesh.renderOrder = 2;

    if (baseMesh.parent) {
      baseMesh.parent.add(shellMesh);
    }

    const entry = { baseMesh, shellMesh, material: mat, tearMask, pullSpring: makePullSpring() };
    stockingEntries.push(entry);
    updatePhysicsBadge();
    return entry;
  }

  function removeStockingEntry(entry) {
    if (!entry) return;
    if (entry.shellMesh.parent) {
      entry.shellMesh.parent.remove(entry.shellMesh);
    }
    entry.material.dispose();
    entry.tearMask.texture.dispose();
    stockingEntries = stockingEntries.filter((e) => e !== entry);
    updatePhysicsBadge();
  }

  function disposeStockingEntries() {
    for (const entry of stockingEntries) {
      if (entry.shellMesh.parent) entry.shellMesh.parent.remove(entry.shellMesh);
      entry.material.dispose();
      entry.tearMask.texture.dispose();
    }
    stockingEntries = [];
  }

  function disposeObject3D(root) {
    if (!root) return;
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    const texKeys = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "alphaMap", "bumpMap"];

    root.traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          materials.add(m);
          for (const k of texKeys) {
            if (m[k] && m[k].isTexture) textures.add(m[k]);
          }
        }
      }
    });

    textures.forEach((t) => t.dispose());
    materials.forEach((m) => m.dispose());
    geometries.forEach((g) => g.dispose());
  }

  // --- 精致二次元面部贴图控制器（支持实时表情切换与自然眨眼） ---
  function createDemoFaceController() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;

    let mood = "neutral"; // neutral | happy | wink | shy
    let blinkState = false;

    function drawFace() {
      ctx.fillStyle = "#fce0d2";
      ctx.fillRect(0, 0, 512, 512);

      // 柔和鼻梁高光与下巴阴影
      const cheekShadow = ctx.createRadialGradient(256, 260, 20, 256, 265, 140);
      cheekShadow.addColorStop(0, "rgba(255, 240, 232, 0.35)");
      cheekShadow.addColorStop(1, "rgba(232, 180, 165, 0.18)");
      ctx.fillStyle = cheekShadow;
      ctx.fillRect(0, 0, 512, 512);

      // 腮红（害羞时更红润并带斜线）
      const blushAlpha = mood === "shy" ? 0.72 : mood === "happy" ? 0.56 : 0.42;
      const drawBlush = (x, y) => {
        const g = ctx.createRadialGradient(x, y, 4, x, y, 36);
        g.addColorStop(0, `rgba(255, 118, 152, ${blushAlpha})`);
        g.addColorStop(1, "rgba(255, 118, 152, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 36, 0, Math.PI * 2);
        ctx.fill();

        if (mood === "shy") {
          ctx.strokeStyle = "rgba(255, 92, 130, 0.42)";
          ctx.lineWidth = 2;
          for (let i = -1; i <= 1; i++) {
            ctx.beginPath();
            ctx.moveTo(x + i * 9 - 4, y + 7);
            ctx.lineTo(x + i * 9 + 4, y - 5);
            ctx.stroke();
          }
        }
      };
      drawBlush(208, 286);
      drawBlush(304, 286);

      // 眉毛
      ctx.strokeStyle = "#3c205c";
      ctx.lineWidth = 3.8;
      ctx.lineCap = "round";
      const drawBrow = (cx, dir) => {
        ctx.beginPath();
        const lift = mood === "shy" ? -4 : mood === "happy" ? -3 : 0;
        ctx.moveTo(cx - 21 * dir, 226 + lift);
        ctx.quadraticCurveTo(cx, 218 + lift, cx + 19 * dir, 228);
        ctx.stroke();
      };
      drawBrow(216, 1);
      drawBrow(296, -1);

      // 眼睛绘制（睁眼 / 眨眼 / 笑眼）
      const drawClosedEye = (cx, smileArc) => {
        ctx.strokeStyle = "#26123d";
        ctx.lineWidth = 5.0;
        ctx.lineCap = "round";
        ctx.beginPath();
        if (smileArc) {
          ctx.arc(cx, 272, 20, 1.15 * Math.PI, 1.85 * Math.PI);
        } else {
          ctx.arc(cx, 256, 20, 0.15 * Math.PI, 0.85 * Math.PI);
        }
        ctx.stroke();
      };

      const drawOpenEye = (cx) => {
        // 眼白
        ctx.fillStyle = "#fff9fd";
        ctx.beginPath();
        ctx.ellipse(cx, 266, 22, 24, 0, 0, Math.PI * 2);
        ctx.fill();

        // 上睫毛
        ctx.fillStyle = "#1c0b30";
        ctx.beginPath();
        ctx.ellipse(cx, 254, 24, 14, 0, Math.PI, Math.PI * 2);
        ctx.fill();

        // 虹膜双层渐变
        const iris = ctx.createLinearGradient(cx, 246, cx, 288);
        iris.addColorStop(0, "#2f1557");
        iris.addColorStop(0.55, "#8742db");
        iris.addColorStop(1, "#ebb5ff");
        ctx.fillStyle = iris;
        ctx.beginPath();
        ctx.ellipse(cx, 268, 16.5, 19.5, 0, 0, Math.PI * 2);
        ctx.fill();

        // 瞳孔
        ctx.fillStyle = "#1a0830";
        ctx.beginPath();
        ctx.ellipse(cx, 267, 7.2, 9.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // 底部反光弧
        ctx.strokeStyle = "rgba(255, 228, 255, 0.78)";
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(cx, 271, 11.5, 0.2 * Math.PI, 0.8 * Math.PI);
        ctx.stroke();

        // 灵动高光点
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(cx - 6.5, 257, 6.0, 0, Math.PI * 2);
        ctx.arc(cx + 7.5, 276, 2.8, 0, Math.PI * 2);
        ctx.fill();
      };

      if (blinkState) {
        drawClosedEye(216, false);
        drawClosedEye(296, false);
      } else if (mood === "happy") {
        drawClosedEye(216, true);
        drawClosedEye(296, true);
      } else if (mood === "wink") {
        drawOpenEye(216);
        drawClosedEye(296, true);
      } else {
        drawOpenEye(216);
        drawOpenEye(296);
      }

      // 鼻子微点
      ctx.fillStyle = "rgba(205, 138, 124, 0.55)";
      ctx.beginPath();
      ctx.arc(256, 294, 2.0, 0, Math.PI * 2);
      ctx.fill();

      // 嘴唇
      ctx.strokeStyle = "#d96b7e";
      ctx.lineWidth = 3.6;
      ctx.lineCap = "round";
      if (mood === "happy") {
        ctx.fillStyle = "#f28da0";
        ctx.beginPath();
        ctx.arc(256, 310, 12.5, 0.08 * Math.PI, 0.92 * Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (mood === "shy") {
        ctx.beginPath();
        ctx.moveTo(246, 316);
        ctx.quadraticCurveTo(251, 311, 256, 315);
        ctx.quadraticCurveTo(261, 319, 266, 314);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(256, 312, 10.5, 0.16 * Math.PI, 0.84 * Math.PI);
        ctx.stroke();
      }

      tex.needsUpdate = true;
    }

    drawFace();

    return {
      texture: tex,
      setMood(nextMood) {
        if (mood === nextMood) return;
        mood = nextMood;
        drawFace();
      },
      setBlink(isClosed) {
        if (blinkState === isClosed) return;
        blinkState = isClosed;
        drawFace();
      }
    };
  }

  // 生成高细分二次元风格测试素体（光滑曲线腿 + 双层丝袜壳 + 软体胸部 + 精致发丝与表情）
  function buildDemoFigure() {
    const group = new THREE.Group();
    group.name = "DemoFigure";
    disposeStockingEntries();
    jiggleSystem.clear();

    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xfad7c6,
      roughness: 0.45,
      metalness: 0.0,
      sheen: 0.35,
      sheenColor: new THREE.Color(0xffb8c6),
      sheenRoughness: 0.62
    });
    const outfitMat = new THREE.MeshPhysicalMaterial({
      color: 0x351962,
      roughness: 0.34,
      metalness: 0.14,
      sheen: 0.65,
      sheenColor: new THREE.Color(0xb47dff)
    });
    const trimMat = new THREE.MeshPhysicalMaterial({
      color: 0x1b0d33,
      roughness: 0.28,
      metalness: 0.25,
      clearcoat: 0.45
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2cf84, roughness: 0.22, metalness: 0.82 });
    const hairMat = new THREE.MeshPhysicalMaterial({
      color: 0x2a164f,
      roughness: 0.32,
      metalness: 0.12,
      clearcoat: 0.38,
      sheen: 0.5,
      sheenColor: new THREE.Color(0x9a64ff)
    });

    // 高细分光滑样条腿部曲线 (72段竖向 × 48段径向，每条腿独立几何体避免软体点互相牵连)
    const legSpline = new THREE.SplineCurve([
      new THREE.Vector2(0.029, 0.04),
      new THREE.Vector2(0.035, 0.13),
      new THREE.Vector2(0.058, 0.32),
      new THREE.Vector2(0.049, 0.48),
      new THREE.Vector2(0.068, 0.65),
      new THREE.Vector2(0.089, 0.84),
      new THREE.Vector2(0.095, 0.96),
      new THREE.Vector2(0.086, 1.02)
    ]);
    const legPoints = legSpline.getPoints(72);
    const baseLegGeo = new THREE.LatheGeometry(legPoints, 48);

    [-0.092, 0.092].forEach((x, idx) => {
      const legGeo = idx === 0 ? baseLegGeo : baseLegGeo.clone();
      const skinLeg = new THREE.Mesh(legGeo, skinMat);
      skinLeg.name = idx === 0 ? "SkinLeg_L" : "SkinLeg_R";
      skinLeg.position.set(x, 0, 0);
      group.add(skinLeg);

      // 外层独立高密丝袜壳（每条腿独立破洞 + 独立拉扯）
      attachStockingShell(skinLeg, 0.04, 0.96, 0.0028);

      // 精致漆皮高跟鞋 + 踝带 + 金色细跟
      const heelGroup = new THREE.Group();
      heelGroup.position.set(x, 0, 0);
      const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.078, 8, 18), trimMat);
      sole.rotation.x = Math.PI / 2;
      sole.position.set(0, 0.026, 0.034);
      heelGroup.add(sole);

      const ankleStrap = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0045, 10, 28), trimMat);
      ankleStrap.rotation.x = Math.PI / 2;
      ankleStrap.position.set(0, 0.068, 0);
      heelGroup.add(ankleStrap);

      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0045, 0.056, 12), goldMat);
      pin.position.set(0, 0.028, -0.022);
      heelGroup.add(pin);
      group.add(heelGroup);
    });

    // 高细分腰臀与上身曲线
    const torsoSpline = new THREE.SplineCurve([
      new THREE.Vector2(0.155, 0.96),
      new THREE.Vector2(0.136, 1.05),
      new THREE.Vector2(0.094, 1.16),
      new THREE.Vector2(0.118, 1.29),
      new THREE.Vector2(0.128, 1.40),
      new THREE.Vector2(0.094, 1.48),
      new THREE.Vector2(0.038, 1.51)
    ]);
    const torsoGeo = new THREE.LatheGeometry(torsoSpline.getPoints(48), 44);
    const torso = new THREE.Mesh(torsoGeo, outfitMat);
    torso.name = "Torso_Body";
    group.add(torso);

    // 精致百褶短裙（带弹簧摆动 + 金色腰带）
    const skirtGeo = new THREE.CylinderGeometry(0.11, 0.258, 0.285, 64, 14, true);
    const sPos = skirtGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i), vy = sPos.getY(i), vz = sPos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const t = (0.1425 - vy) / 0.285;
      const pleat = 1.0 + Math.sin(ang * 18.0) * 0.058 * t;
      sPos.setXYZ(i, vx * pleat, vy, vz * pleat);
    }
    skirtGeo.computeVertexNormals();
    const skirt = new THREE.Mesh(skirtGeo, outfitMat);
    skirt.name = "Skirt_Pleated";
    skirt.position.set(0, 1.02, 0);
    group.add(skirt);

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.011, 16, 48), goldMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.set(0, 1.155, 0);
    group.add(belt);

    // 领口颈环 + 胸前蝴蝶结丝带（带物理摇晃）
    const choker = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.006, 12, 32), trimMat);
    choker.rotation.x = Math.PI / 2;
    choker.position.set(0, 1.525, 0);
    group.add(choker);

    const pendant = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 0), goldMat);
    pendant.position.set(0, 1.505, 0.044);
    group.add(pendant);

    const bowGroup = new THREE.Group();
    bowGroup.name = "Ribbon_Bow_Back";
    bowGroup.position.set(0, 1.14, -0.115);
    [-1, 1].forEach((side) => {
      const loop = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 14), trimMat);
      loop.scale.set(1.2, 0.72, 0.45);
      loop.position.set(side * 0.038, 0.01, -0.01);
      loop.rotation.z = side * -0.22;
      bowGroup.add(loop);

      const tailRibbon = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.16, 0.008), trimMat);
      tailRibbon.position.set(side * 0.025, -0.075, -0.015);
      tailRibbon.rotation.z = side * 0.18;
      bowGroup.add(tailRibbon);
    });
    group.add(bowGroup);

    // 自然融合的软体胸部（带体积守恒挤压拉伸 + 软体顶点微波动）
    const bustGeo = new THREE.SphereGeometry(0.072, 36, 32);
    [-0.056, 0.056].forEach((x, idx) => {
      const bust = new THREE.Mesh(idx === 0 ? bustGeo : bustGeo.clone(), outfitMat);
      bust.name = idx === 0 ? "Breast_L_jiggle_soft" : "Breast_R_jiggle_soft";
      bust.scale.set(1.04, 0.90, 0.80);
      bust.position.set(x, 1.352, 0.056);
      group.add(bust);
      jiggleSystem.registerSoftZone(bust, new THREE.Vector3(0, -0.01, 0.04), 0.11, { strength: 0.045 });
    });

    // 光滑连接的手臂（圆肩 + 上臂 + 小臂 + 精致腕环与小手，自然微张于身侧）
    [-1, 1].forEach((side) => {
      const armGroup = new THREE.Group();
      armGroup.position.set(side * 0.132, 1.435, 0);
      armGroup.rotation.z = side * 0.15;

      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.036, 20, 20), outfitMat);
      armGroup.add(shoulder);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.17, 12, 20), skinMat);
      upperArm.position.set(0, -0.11, 0);
      armGroup.add(upperArm);

      const foreArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.18, 12, 20), skinMat);
      foreArm.position.set(side * 0.012, -0.29, 0.022);
      foreArm.rotation.x = -0.14;
      armGroup.add(foreArm);

      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.005, 10, 24), goldMat);
      cuff.rotation.x = Math.PI / 2 - 0.14;
      cuff.position.set(side * 0.014, -0.375, 0.036);
      armGroup.add(cuff);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 16), skinMat);
      hand.scale.set(0.82, 1.25, 0.65);
      hand.position.set(side * 0.015, -0.415, 0.042);
      armGroup.add(hand);

      group.add(armGroup);
    });

    // 脖颈 & 二次元面部
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.095, 24), skinMat);
    neck.position.set(0, 1.535, 0);
    group.add(neck);

    demoFaceController = createDemoFaceController();
    const headMat = new THREE.MeshPhysicalMaterial({
      map: demoFaceController.texture,
      roughness: 0.48,
      metalness: 0.0
    });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.112, 36, 36), headMat);
    head.scale.set(0.95, 1.04, 0.96);
    head.rotation.y = -Math.PI / 2;
    head.position.set(0, 1.66, 0.005);
    group.add(head);

    // 柔顺发冠 + 分层刘海 + 两侧鬓发 + 双层飘逸马尾（带弹簧物理）
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 36, 28, 0, Math.PI * 2, 0, Math.PI * 0.46), hairMat);
    hairCap.position.set(0, 1.674, -0.008);
    hairCap.rotation.x = -0.32;
    group.add(hairCap);

    // 分层前刘海发束（自然轻覆额头，不遮挡双眼）
    [-0.054, -0.026, 0, 0.026, 0.054].forEach((bx, i) => {
      const len = i === 2 ? 0.044 : 0.056;
      const bang = new THREE.Mesh(new THREE.ConeGeometry(0.019, len, 12), hairMat);
      bang.rotation.x = Math.PI - 0.18;
      bang.rotation.z = -bx * 2.2;
      bang.position.set(bx, 1.738 - Math.abs(bx) * 0.22, 0.094 - Math.abs(bx) * 0.3);
      group.add(bang);
    });

    [-0.088, 0.088].forEach((x, idx) => {
      const strand = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.24, 10, 16), hairMat);
      strand.name = idx === 0 ? "Hair_Side_L" : "Hair_Side_R";
      strand.position.set(x, 1.545, 0.044);
      strand.rotation.z = x < 0 ? 0.08 : -0.08;
      group.add(strand);
    });

    // 发饰金环 + 主长马尾
    const hairTie = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 12, 28), goldMat);
    hairTie.position.set(0, 1.68, -0.118);
    hairTie.rotation.x = 0.45;
    group.add(hairTie);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.66, 24), hairMat);
    tail.name = "Hair_Tail";
    tail.position.set(0, 1.37, -0.155);
    tail.rotation.x = 0.24;
    group.add(tail);

    jiggleSystem.autoBindFromRoot(group);
    return group;
  }

  function clearAnimationsUI() {
    const row = document.getElementById("anim-clips-row");
    row.innerHTML = "";
    if (currentMixer && currentRoot) {
      currentMixer.stopAllAction();
      currentMixer.uncacheRoot(currentRoot);
    }
    currentMixer = null;
    currentActions = [];
  }

  function renderExpressionUI(vrm) {
    const row = document.getElementById("expression-row");
    row.innerHTML = "";
    state.activeExpression = "neutral";

    if (vrm && vrm.expressionManager) {
      const presets = [
        { key: "neutral", label: "自然" },
        { key: "happy", label: "开心" },
        { key: "relaxed", label: "温柔" },
        { key: "surprised", label: "惊讶" },
        { key: "sad", label: "楚楚" }
      ];
      const available = presets.filter((p) => p.key === "neutral" || vrm.expressionManager.getExpression(p.key));
      if (available.length <= 1) return;

      available.forEach((p) => {
        const btn = document.createElement("button");
        btn.className = "chip-btn" + (p.key === "neutral" ? " active" : "");
        btn.textContent = "☺ " + p.label;
        btn.onclick = () => {
          available.forEach((item) => {
            if (item.key !== "neutral") vrm.expressionManager.setValue(item.key, 0);
          });
          if (p.key !== "neutral") vrm.expressionManager.setValue(p.key, 0.9);
          state.activeExpression = p.key;
          row.querySelectorAll(".chip-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          nativePost({ action: "haptic", style: "light" });
        };
        row.appendChild(btn);
      });
    } else if (demoFaceController) {
      const moods = [
        { key: "neutral", label: "微笑" },
        { key: "happy", label: "开心" },
        { key: "wink", label: "眨眼" },
        { key: "shy", label: "害羞" }
      ];
      moods.forEach((m) => {
        const btn = document.createElement("button");
        btn.className = "chip-btn" + (m.key === "neutral" ? " active" : "");
        btn.textContent = "☺ " + m.label;
        btn.onclick = () => {
          demoFaceController.setMood(m.key);
          state.activeExpression = m.key;
          row.querySelectorAll(".chip-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          nativePost({ action: "haptic", style: "light" });
        };
        row.appendChild(btn);
      });
    }
  }

  function setActiveRoot(root, vrm = null, animations = []) {
    clearAnimationsUI();
    if (currentRoot) {
      scene.remove(currentRoot);
      disposeObject3D(currentRoot);
    }

    currentRoot = root;
    baseRootY = root.position.y;
    currentVRM = vrm;
    if (vrm) demoFaceController = null;
    scene.add(root);

    if (animations && animations.length > 0) {
      currentMixer = new THREE.AnimationMixer(root);
      const row = document.getElementById("anim-clips-row");
      animations.forEach((clip, idx) => {
        const action = currentMixer.clipAction(clip);
        currentActions.push(action);
        const btn = document.createElement("button");
        btn.className = "chip-btn" + (idx === 0 ? " active" : "");
        btn.textContent = "▶ " + (clip.name || `动作 ${idx + 1}`);
        btn.onclick = () => {
          currentActions.forEach((a) => a.stop());
          action.reset().play();
          row.querySelectorAll(".chip-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
        };
        row.appendChild(btn);
        if (idx === 0) action.play();
      });
    }

    renderExpressionUI(vrm);
    applyStockingUniforms();
    updatePhysicsBadge();
  }

  // --- GLB / VRM 模型加载器（支持 Draco + Meshopt + @pixiv/three-vrm SpringBone + SkinnedMesh 双层丝袜壳） ---
  const gltfLoader = new GLTFLoader();
  if (window.DRACOLoader) {
    const dracoLoader = new window.DRACOLoader();
    dracoLoader.setDecoderPath("vendor/draco/");
    gltfLoader.setDRACOLoader(dracoLoader);
  }
  if (window.MeshoptDecoder) {
    gltfLoader.setMeshoptDecoder(window.MeshoptDecoder);
  }
  if (window.VRMLoaderPlugin) {
    gltfLoader.register((parser) => new window.VRMLoaderPlugin(parser));
  }

  function loadImportedModel(modelObj) {
    gltfLoader.load(
      modelObj.url,
      (gltf) => {
        const vrm = gltf.userData?.vrm || null;
        if (vrm && window.VRMUtils) {
          window.VRMUtils.removeUnnecessaryVertices(gltf.scene);
          window.VRMUtils.removeUnnecessaryJoints(gltf.scene);
          window.VRMUtils.rotateVRM0(vrm);
        }

        const root = vrm ? vrm.scene : gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = size.y > 0.001 ? 1.72 / size.y : 1.0;
        root.scale.setScalar(scale);

        box.setFromObject(root);
        const center = new THREE.Vector3();
        box.getCenter(center);
        root.position.set(-center.x, -box.min.y, -center.z);
        root.updateMatrixWorld(true);

        disposeStockingEntries();
        jiggleSystem.clear();
        demoFaceController = null;
        baseRootY = root.position.y;

        // 自动识别腿部/丝袜网格，挂载支持骨骼动画的独立外层丝袜壳
        const candidates = [];
        root.traverse((obj) => {
          if (obj.isMesh) {
            const matName = Array.isArray(obj.material)
              ? obj.material.map((m) => m.name || "").join(" ")
              : (obj.material?.name || "");
            const nameL = ((obj.name || "") + " " + matName).toLowerCase();
            if (["leg", "stocking", "thigh", "tights", "socks", "腿", "袜", "丝"].some((k) => nameL.includes(k))) {
              candidates.push(obj);
            }
          }
        });
        candidates.forEach((mesh) => attachStockingShell(mesh, null, null, 0.0028));

        jiggleSystem.autoBindFromRoot(root);
        setActiveRoot(root, vrm, gltf.animations || []);

        const vrmTag = vrm ? "（已启用 VRM SpringBone）" : "";
        nativePost({
          action: "toast",
          text: candidates.length > 0
            ? `加载成功${vrmTag}！已套用丝袜壳 (${candidates.length}处)`
            : `加载成功${vrmTag}！点「指定/移除腿部」轻点腿部即可套丝袜`
        });
        nativePost({ action: "haptic", style: "success" });
      },
      undefined,
      (err) => {
        console.error("GLTF load error:", err);
        nativePost({ action: "toast", text: "模型解析失败，请确认是标准 .glb 或 .vrm" });
      }
    );
  }

  function applyStockingUniforms() {
    const p = state.preset;
    const rad = (state.lightAngle * Math.PI) / 180;
    const lDir = new THREE.Vector3(Math.cos(rad) * 2.5, 2.8, Math.sin(rad) * 2.5);
    keyLight.position.copy(lDir);
    keyLight.intensity = state.lightIntensity * 1.2;
    rimLight.intensity = state.rimIntensity * 1.15;

    const rootY = currentRoot ? currentRoot.position.y : baseRootY;
    for (const entry of stockingEntries) {
      const u = entry.material.uniforms;
      u.uStockingColor.value.setRGB(p.color[0], p.color[1], p.color[2]);
      u.uPattern.value = p.pattern;
      u.uDenier.value = state.denier;
      u.uGloss.value = state.gloss;
      u.uStockingTop.value = state.height;
      u.uRootY.value = rootY;
      u.uLightDir.value.copy(lDir).normalize();
      u.uLightColor.value.copy(keyLight.color);
      u.uLightIntensity.value = state.lightIntensity;
      u.uRimColor.value.copy(rimLight.color);
      u.uRimIntensity.value = state.rimIntensity;
    }
  }

  // --- Touch & Pointer Interactions ---
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let activePullEntry = null;
  let isInteracting = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let lastTearTime = 0;
  let lastPokeTime = 0;

  function updatePointer(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function getShellMeshes() {
    return stockingEntries.map((e) => e.shellMesh);
  }

  function findEntryByShell(mesh) {
    return stockingEntries.find((e) => e.shellMesh === mesh) || null;
  }

  function findEntryByBase(mesh) {
    return stockingEntries.find((e) => e.baseMesh === mesh) || null;
  }

  renderer.domElement.addEventListener("pointerdown", (e) => {
    if (state.mode === "orbit") return;
    updatePointer(e);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    raycaster.setFromCamera(pointer, camera);

    // 1) 手动指定或取消导入模型的腿部网格（点未套网格添加，点已套网格移除）
    if (state.mode === "pick_leg" && currentRoot) {
      const hits = raycaster.intersectObject(currentRoot, true);
      if (hits.length > 0 && hits[0].object.isMesh) {
        const mesh = hits[0].object;
        const existing = findEntryByShell(mesh) || findEntryByBase(mesh);
        if (existing) {
          const baseName = existing.baseMesh?.name || "所选网格";
          removeStockingEntry(existing);
          nativePost({ action: "haptic", style: "light" });
          nativePost({ action: "toast", text: `已移除丝袜壳：${baseName}` });
        } else {
          attachStockingShell(mesh, null, null, 0.0028);
          applyStockingUniforms();
          nativePost({ action: "haptic", style: "success" });
          nativePost({ action: "toast", text: `已套用丝袜壳：${mesh.name || "所选网格"}` });
        }
      }
      return;
    }

    // 2) 手动在任意部位添加软体摇晃点（哪怕模型没骨骼也能摇！）
    if (state.mode === "pick_jiggle" && currentRoot) {
      const hits = raycaster.intersectObject(currentRoot, true);
      if (hits.length > 0 && hits[0].object.isMesh) {
        const hit = hits[0];
        // 若点到外层丝袜壳，自动绑定到底层腿部网格，避免丝袜与底层分离
        const shellEntry = findEntryByShell(hit.object);
        const targetMesh = shellEntry ? shellEntry.baseMesh : hit.object;
        const localPt = targetMesh.worldToLocal(hit.point.clone());
        jiggleSystem.registerSoftZone(targetMesh, localPt, 0.14, { strength: 0.042, isCustom: true });
        if (shellEntry && shellEntry.shellMesh.geometry !== targetMesh.geometry) {
          shellEntry.shellMesh.geometry = targetMesh.geometry;
        }
        jiggleSystem.pokeNear(hit.point, 0, -1.6, -1.4);
        updatePhysicsBadge();
        nativePost({ action: "haptic", style: "medium" });
        nativePost({ action: "toast", text: "已在此处添加软体摇晃点 ✨" });
      }
      return;
    }

    // 3) 揉/戳物理模式（支持点按和持续滑动揉动）
    if (state.mode === "poke" && currentRoot) {
      const hits = raycaster.intersectObject(currentRoot, true);
      if (hits.length > 0) {
        isInteracting = true;
        controls.enabled = false;
        jiggleSystem.pokeNear(hits[0].point, (Math.random() - 0.5) * 1.4, -1.7, -1.6);
        nativePost({ action: "haptic", style: "soft" });
      }
      return;
    }

    // 4) 丝袜互动（拉扯 / 撕裂 / 褪袜）
    const hits = raycaster.intersectObjects(getShellMeshes(), false);
    if (hits.length === 0) return;

    const hit = hits[0];
    const entry = findEntryByShell(hit.object);
    if (!entry) return;

    isInteracting = true;
    controls.enabled = false;

    if (state.mode === "pull") {
      activePullEntry = entry;
      entry.pullSpring.active = true;
      entry.pullSpring.grabPoint.copy(hit.point);
      if (hit.uv) entry.pullSpring.grabUv.copy(hit.uv);
      entry.pullSpring.pullVec.set(0, 0, 0);
      entry.pullSpring.vel.set(0, 0, 0);
      nativePost({ action: "haptic", style: "light" });
    } else if (state.mode === "tear" && hit.uv) {
      entry.tearMask.tearAt(hit.uv.x, hit.uv.y, state.tearSize);
      nativePost({ action: "haptic", style: "tear" });
    }
  });

  renderer.domElement.addEventListener("pointermove", (e) => {
    if (!isInteracting) return;
    updatePointer(e);

    if (state.mode === "poke" && currentRoot) {
      const dx = (e.clientX - lastPointerX) * 0.08;
      const dy = -(e.clientY - lastPointerY) * 0.08;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(currentRoot, true);
      if (hits.length > 0) {
        jiggleSystem.pokeNear(hits[0].point, dx, dy, -0.45);
        const now = performance.now();
        if (now - lastPokeTime > 120) {
          nativePost({ action: "haptic", style: "soft" });
          lastPokeTime = now;
        }
      }
      return;
    }

    if (state.mode === "pull" && activePullEntry && activePullEntry.pullSpring.active) {
      const ps = activePullEntry.pullSpring;
      const planeNormal = new THREE.Vector3();
      camera.getWorldDirection(planeNormal).negate();
      const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, ps.grabPoint);
      raycaster.setFromCamera(pointer, camera);
      const targetPt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(dragPlane, targetPt)) {
        const delta = targetPt.sub(ps.grabPoint);
        const len = delta.length();
        // 拉出 0.095m 弹性极限后自动嘶啦撕破并弹回
        if (len > 0.095) {
          activePullEntry.tearMask.tearAt(ps.grabUv.x, ps.grabUv.y, state.tearSize * 1.3);
          ps.active = false;
          ps.vel.copy(delta).multiplyScalar(-12);
          activePullEntry = null;
          isInteracting = false;
          controls.enabled = state.mode === "orbit";
          nativePost({ action: "haptic", style: "snap" });
        } else {
          ps.pullVec.copy(delta).clampLength(0, 0.095);
        }
      }
    } else if (state.mode === "tear") {
      const now = performance.now();
      if (now - lastTearTime > 42) {
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(getShellMeshes(), false);
        if (hits.length > 0 && hits[0].uv) {
          const entry = findEntryByShell(hits[0].object);
          if (entry) {
            entry.tearMask.tearAt(hits[0].uv.x, hits[0].uv.y, state.tearSize);
            nativePost({ action: "haptic", style: "tear" });
            lastTearTime = now;
          }
        }
      }
    } else if (state.mode === "slide") {
      const dy = (e.clientY - lastPointerY) * 0.0028;
      lastPointerY = e.clientY;
      state.height = Math.max(0.06, Math.min(1.0, state.height - dy));
      document.getElementById("sl-height").value = Math.round(state.height * 100);
      document.getElementById("val-height").textContent = Math.round(state.height * 100) + "%";
      applyStockingUniforms();
    }
  });

  window.addEventListener("pointerup", () => {
    if (activePullEntry && activePullEntry.pullSpring.active) {
      activePullEntry.pullSpring.active = false;
      nativePost({ action: "haptic", style: "snap" });
    }
    activePullEntry = null;
    isInteracting = false;
    controls.enabled = state.mode === "orbit";
  });

  // --- 删除确认弹窗 ---
  let pendingDeleteModel = null;
  const confirmModal = document.getElementById("confirm-modal");
  const confirmTitle = document.getElementById("confirm-title");
  const confirmDesc = document.getElementById("confirm-desc");

  function openDeleteConfirm(modelObj) {
    pendingDeleteModel = modelObj;
    confirmTitle.textContent = `删除「${modelObj.name}」？`;
    confirmDesc.textContent = `将从本地沙盒移除 ${modelObj.fileName}，此操作不可撤销。`;
    confirmModal.hidden = false;
  }

  document.getElementById("confirm-cancel").onclick = () => {
    pendingDeleteModel = null;
    confirmModal.hidden = true;
  };
  document.getElementById("confirm-ok").onclick = () => {
    const target = pendingDeleteModel;
    pendingDeleteModel = null;
    confirmModal.hidden = true;
    if (!target) return;

    if (activeModelId === target.id) {
      activeModelId = "builtin_demo";
      setActiveRoot(buildDemoFigure());
    }
    savedModels = savedModels.filter((m) => m.id !== target.id);
    renderModelChips();
    nativePost({ action: "deleteModel", fileName: target.fileName });
    nativePost({ action: "toast", text: `已删除模型：${target.name}` });
    nativePost({ action: "haptic", style: "light" });
  };

  // --- Native Bridge Callbacks ---
  window.SilkNative = {
    onModelListUpdated(models, selectId) {
      savedModels = models || [];
      if (activeModelId !== "builtin_demo" && !savedModels.some((m) => m.id === activeModelId)) {
        activeModelId = "builtin_demo";
        setActiveRoot(buildDemoFigure());
      }
      renderModelChips();
      if (selectId) {
        const found = savedModels.find((m) => m.id === selectId);
        if (found) {
          activeModelId = found.id;
          renderModelChips();
          loadImportedModel(found);
        }
      }
    },
    onMotion(ax, ay, az, gx, gy) {
      if (!state.motionEnabled) return;
      jiggleSystem.pushAcceleration(ax, ay, az);
      starPoints.rotation.y = gx * 0.14;
      starPoints.rotation.x = gy * 0.09;
    }
  };

  // --- UI Binding ---
  function renderModelChips() {
    const bar = document.getElementById("model-pill");
    bar.innerHTML = "";
    const list = [{ id: "builtin_demo", name: "测试素体" }, ...savedModels];
    list.forEach((m) => {
      const wrap = document.createElement("div");
      wrap.className = "model-chip-wrap" + (m.id === activeModelId ? " active" : "");

      const btn = document.createElement("button");
      btn.className = "model-chip";
      btn.textContent = m.name;
      btn.onclick = () => {
        if (activeModelId === m.id) return;
        activeModelId = m.id;
        renderModelChips();
        if (m.id === "builtin_demo") {
          setActiveRoot(buildDemoFigure());
        } else {
          loadImportedModel(m);
        }
      };
      wrap.appendChild(btn);

      if (m.id !== "builtin_demo") {
        const delBtn = document.createElement("button");
        delBtn.className = "model-chip-del";
        delBtn.title = "删除模型";
        delBtn.textContent = "×";
        delBtn.onclick = (ev) => {
          ev.stopPropagation();
          openDeleteConfirm(m);
        };
        wrap.appendChild(delBtn);
      }

      bar.appendChild(wrap);
    });
  }

  const presetGrid = document.getElementById("preset-grid");
  window.STOCKING_PRESETS.forEach((p) => {
    const card = document.createElement("button");
    card.className = "preset-card" + (p.id === state.preset.id ? " active" : "");
    card.innerHTML = `<div class="swatch" style="background:${p.swatch}"></div><span>${p.name}</span>`;
    card.onclick = () => {
      state.preset = p;
      state.gloss = p.gloss;
      state.denier = p.denier;
      state.height = p.height;
      document.getElementById("sl-gloss").value = Math.round(p.gloss * 100);
      document.getElementById("val-gloss").textContent = Math.round(p.gloss * 100) + "%";
      document.getElementById("sl-denier").value = p.denier;
      document.getElementById("val-denier").textContent = p.denier + "D";
      document.getElementById("sl-height").value = Math.round(p.height * 100);
      document.getElementById("val-height").textContent = Math.round(p.height * 100) + "%";
      document.querySelectorAll(".preset-card").forEach((el) => el.classList.remove("active"));
      card.classList.add("active");
      applyStockingUniforms();
      nativePost({ action: "haptic", style: "light" });
    };
    presetGrid.appendChild(card);
  });

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.querySelectorAll(".tab-content").forEach((t) => t.classList.remove("active"));
      document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
      document.getElementById("control-sheet").classList.remove("collapsed");
      document.getElementById("btn-collapse-sheet").textContent = "⌄";
    };
  });

  document.getElementById("btn-collapse-sheet").onclick = (e) => {
    const sheet = document.getElementById("control-sheet");
    sheet.classList.toggle("collapsed");
    e.target.textContent = sheet.classList.contains("collapsed") ? "⌃" : "⌄";
  };

  // Camera presets
  document.querySelectorAll(".cam-preset").forEach((btn) => {
    btn.onclick = () => {
      applyCameraPreset(btn.dataset.cam, false);
      nativePost({ action: "haptic", style: "light" });
    };
  });

  // Mode switcher
  const modeHints = {
    orbit: "单指拖动旋转 · 双指缩放",
    pull: "按住丝袜往外拽可局部拉起，拉超极限自动撕破",
    tear: "在丝袜上划屏撕出破洞，左右腿独立生效",
    slide: "在腿部上下滑动把丝袜往下褪",
    poke: "点击或滑动揉捏胸部/裙摆触发软体 Q 弹物理",
    pick_leg: "轻点网格套上双层丝袜壳，再次轻点可移除",
    pick_jiggle: "轻点模型任意部位，添加软体摇晃物理点"
  };

  function setMode(mode) {
    state.mode = mode;
    controls.enabled = mode === "orbit";
    document.querySelectorAll(".mode-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === mode);
    });
    document.getElementById("btn-pick-leg").classList.toggle("active", mode === "pick_leg");
    document.getElementById("mode-toast").textContent = modeHints[mode] || "";
    nativePost({ action: "haptic", style: "light" });
  }

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.onclick = () => setMode(btn.dataset.mode);
  });

  document.getElementById("btn-pick-leg").onclick = () => {
    setMode(state.mode === "pick_leg" ? "orbit" : "pick_leg");
  };

  document.getElementById("btn-clear-jiggle").onclick = () => {
    const count = jiggleSystem.clearCustomSoftZones();
    updatePhysicsBadge();
    nativePost({ action: "haptic", style: "light" });
    nativePost({ action: "toast", text: count > 0 ? `已清除 ${count} 个自定义摇晃点` : "当前没有自定义摇晃点" });
  };

  // Sliders
  const bindSlider = (id, valId, suffix, fn) => {
    const el = document.getElementById(id);
    const lbl = document.getElementById(valId);
    el.oninput = () => {
      lbl.textContent = el.value + suffix;
      fn(Number(el.value));
    };
  };
  bindSlider("sl-gloss", "val-gloss", "%", (v) => { state.gloss = v / 100; applyStockingUniforms(); });
  bindSlider("sl-denier", "val-denier", "D", (v) => { state.denier = v; applyStockingUniforms(); });
  bindSlider("sl-height", "val-height", "%", (v) => { state.height = v / 100; applyStockingUniforms(); });
  bindSlider("sl-stiffness", "val-stiffness", "", (v) => { jiggleSystem.stiffness = v; });
  bindSlider("sl-damping", "val-damping", "", (v) => { jiggleSystem.damping = v / 10; });
  bindSlider("sl-tear-size", "val-tear-size", "", (v) => { state.tearSize = v; });
  bindSlider("sl-light-angle", "val-light-angle", "°", (v) => { state.lightAngle = v; applyStockingUniforms(); });
  bindSlider("sl-light-int", "val-light-int", "%", (v) => { state.lightIntensity = v / 100; applyStockingUniforms(); });
  bindSlider("sl-rim-int", "val-rim-int", "%", (v) => { state.rimIntensity = v / 100; applyStockingUniforms(); });

  // Light presets
  const lightThemes = {
    starlight: { key: 0xfff6ff, rim: 0xc874ff },
    studio: { key: 0xffffff, rim: 0xe6f0ff },
    sunset: { key: 0xffd2a6, rim: 0xff7096 },
    cyber: { key: 0x99f3ff, rim: 0xff4df0 }
  };
  document.querySelectorAll("#light-presets .chip-btn").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll("#light-presets .chip-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      const t = lightThemes[b.dataset.light];
      keyLight.color.setHex(t.key);
      rimLight.color.setHex(t.rim);
      stagePedestal.userData.outerRingMat.color.setHex(t.rim);
      applyStockingUniforms();
    };
  });

  // BG presets
  const bgThemes = {
    violet: { bg: 0x190a30, ring: 0xc57bff, disc: 0x1a0e32 },
    midnight: { bg: 0x091229, ring: 0x6ea8ff, disc: 0x0c1936 },
    rose: { bg: 0x2a0c21, ring: 0xff7aa8, disc: 0x2b1024 },
    obsidian: { bg: 0x0b0b10, ring: 0xb0a8c4, disc: 0x13131b }
  };
  document.querySelectorAll("#bg-presets .chip-btn").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll("#bg-presets .chip-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      const theme = bgThemes[b.dataset.bg];
      scene.background.setHex(theme.bg);
      scene.fog.color.setHex(theme.bg);
      stagePedestal.userData.outerRingMat.color.setHex(theme.ring);
      stagePedestal.userData.discMat.color.setHex(theme.disc);
    };
  });

  document.getElementById("chk-stars").onchange = (e) => { starPoints.visible = e.target.checked; };
  document.getElementById("chk-stage").onchange = (e) => { stagePedestal.visible = e.target.checked; };
  document.getElementById("chk-motion").onchange = (e) => {
    state.motionEnabled = e.target.checked;
    nativePost({ action: "setMotionEnabled", enabled: state.motionEnabled });
  };
  document.getElementById("chk-breathe").onchange = (e) => {
    state.breathe = e.target.checked;
    if (!state.breathe && currentRoot) {
      currentRoot.position.y = baseRootY;
      applyStockingUniforms();
    }
  };
  document.getElementById("chk-autorotate").onchange = (e) => {
    state.autoRotate = e.target.checked;
    controls.autoRotate = state.autoRotate;
    controls.autoRotateSpeed = 1.6;
  };

  document.getElementById("btn-repair-tear").onclick = () => {
    stockingEntries.forEach((e) => e.tearMask.reset());
    nativePost({ action: "haptic", style: "success" });
    nativePost({ action: "toast", text: "丝袜破洞已修复 ✨" });
  };
  document.getElementById("btn-import-top").onclick = () => nativePost({ action: "importModel" });
  document.getElementById("btn-disguise").onclick = () => nativePost({ action: "toggleDisguise" });
  document.getElementById("btn-pause").onclick = (e) => {
    state.paused = !state.paused;
    e.target.textContent = state.paused ? "▶" : "⏸";
  };
  document.getElementById("btn-reset").onclick = () => applyCameraPreset("full", false);
  document.getElementById("btn-photo").onclick = () => {
    renderer.render(scene, camera);
    nativePost({ action: "savePhoto", dataUrl: canvas.toDataURL("image/png") });
  };
  document.getElementById("btn-hide-ui").onclick = () => {
    document.body.classList.toggle("ui-hidden");
  };

  // --- Boot ---
  setActiveRoot(buildDemoFigure());
  renderModelChips();
  nativePost({ action: "listModels" });

  // --- Main Render Loop ---
  const clock = new THREE.Clock();
  let prevAzimuth = controls.getAzimuthalAngle();
  let nextBlinkTime = 3.2;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.033);
    const elapsed = clock.elapsedTime;

    // 平滑机位过渡
    if (camTransition.active) {
      camTransition.progress = Math.min(1.0, camTransition.progress + dt / camTransition.duration);
      const t = 1.0 - Math.pow(1.0 - camTransition.progress, 3);
      camera.position.lerpVectors(camTransition.fromPos, camTransition.toPos, t);
      controls.target.lerpVectors(camTransition.fromTarget, camTransition.toTarget, t);
      if (camTransition.progress >= 1.0) camTransition.active = false;
    }

    controls.update();

    // 旋转视角惯性带动物理摇晃
    const curAzimuth = controls.getAzimuthalAngle();
    jiggleSystem.pushSpinDelta(curAzimuth - prevAzimuth);
    prevAzimuth = curAzimuth;

    if (!state.paused) {
      if (currentMixer) currentMixer.update(dt);

      // 自动自然眨眼（同时支持 VRM 表情管理器与内置二次元素体）
      if (elapsed >= nextBlinkTime) {
        const blinkPhase = elapsed - nextBlinkTime;
        const blinkDur = 0.14;
        if (blinkPhase < blinkDur) {
          const w = Math.sin((blinkPhase / blinkDur) * Math.PI);
          if (currentVRM?.expressionManager && state.activeExpression === "neutral") {
            currentVRM.expressionManager.setValue("blink", w);
          } else if (demoFaceController && state.activeExpression === "neutral") {
            demoFaceController.setBlink(w > 0.45);
          }
        } else {
          if (currentVRM?.expressionManager && state.activeExpression === "neutral") {
            currentVRM.expressionManager.setValue("blink", 0);
          } else if (demoFaceController) {
            demoFaceController.setBlink(false);
          }
          nextBlinkTime = elapsed + 2.8 + Math.random() * 2.8;
        }
      }

      if (currentVRM) currentVRM.update(dt);
      if (state.breathe && currentRoot) {
        currentRoot.position.y = baseRootY + Math.sin(elapsed * 2.1) * 0.007;
      }
      starPoints.rotation.z += dt * 0.014;
      jiggleSystem.update(dt);
    }

    // 独立更新每条腿丝袜壳的拉扯回弹弹簧、根节点高度及 MorphTarget 同步
    const rootY = currentRoot ? currentRoot.position.y : baseRootY;
    for (const entry of stockingEntries) {
      const ps = entry.pullSpring;
      if (!ps.active && (ps.pullVec.lengthSq() > 1e-7 || ps.vel.lengthSq() > 1e-7)) {
        const k = 280;
        const c = 15;
        const ax = -k * ps.pullVec.x - c * ps.vel.x;
        const ay = -k * ps.pullVec.y - c * ps.vel.y;
        const az = -k * ps.pullVec.z - c * ps.vel.z;
        ps.vel.x += ax * dt;
        ps.vel.y += ay * dt;
        ps.vel.z += az * dt;
        ps.pullVec.addScaledVector(ps.vel, dt);
      }

      if (entry.baseMesh?.morphTargetInfluences && entry.shellMesh?.morphTargetInfluences) {
        const src = entry.baseMesh.morphTargetInfluences;
        const dst = entry.shellMesh.morphTargetInfluences;
        for (let i = 0; i < src.length && i < dst.length; i++) dst[i] = src[i];
      }

      const u = entry.material.uniforms;
      u.uRootY.value = rootY;
      u.uGrabPoint.value.copy(ps.grabPoint);
      u.uPullVector.value.copy(ps.pullVec);
      u.uPullStrength.value = ps.strength;
    }

    renderer.render(scene, camera);
  }
  animate();

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
})();
