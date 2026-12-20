(function () {
  const nativePost = (payload) => {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.nativeBridge) {
      window.webkit.messageHandlers.nativeBridge.postMessage(payload);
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
  scene.fog = new THREE.FogExp2(0x190a30, 0.065);

  if (window.RoomEnvironment) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new window.RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.45;
  }

  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.05, 60);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 0.75;
  controls.maxDistance = 6.0;

  function resetCameraView() {
    const isPortrait = window.innerHeight > window.innerWidth;
    if (isPortrait) {
      camera.position.set(0, 0.92, 3.35);
      controls.target.set(0, 0.72, 0);
    } else {
      camera.position.set(0, 0.98, 2.95);
      controls.target.set(0, 0.88, 0);
    }
    controls.update();
  }
  resetCameraView();

  // --- Lights ---
  const ambientLight = new THREE.AmbientLight(0xe5d4ff, 0.55);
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

  // --- Starfield ---
  const starGeo = new THREE.BufferGeometry();
  const starCount = 720;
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
  let stockingEntries = []; // [{ shellMesh, material, tearMask, pullSpring }]
  let currentRoot = null;
  let currentVRM = null;
  let currentMixer = null;
  let currentActions = [];
  let savedModels = [];
  let activeModelId = "builtin_demo";

  const state = {
    mode: "orbit", // orbit | pull | tear | slide | poke | pick_leg | pick_jiggle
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
    rimIntensity: 1.2
  };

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

  // 为任意腿部网格套上独立外层丝袜壳（内层保持刚性皮肤，外层负责拉扯和破洞！）
  function attachStockingShell(baseMesh, legMinY, legMaxY, shellOffset = 0.0028) {
    const tearMask = window.createTearMaskCanvas();
    const mat = window.createStockingMaterial(tearMask.texture, {
      legMinY,
      legMaxY,
      shellOffset,
      pullRadius: 0.072
    });

    const shellMesh = new THREE.Mesh(baseMesh.geometry, mat);
    shellMesh.name = (baseMesh.name || "Leg") + "_StockingShell";
    shellMesh.position.copy(baseMesh.position);
    shellMesh.rotation.copy(baseMesh.rotation);
    shellMesh.scale.copy(baseMesh.scale);
    shellMesh.renderOrder = 2;

    if (baseMesh.parent) {
      baseMesh.parent.add(shellMesh);
    }

    const entry = { shellMesh, material: mat, tearMask, pullSpring: makePullSpring() };
    stockingEntries.push(entry);
    return entry;
  }

  // 生成高细分二次元风格测试素体（光滑曲线腿 + 双层丝袜壳 + 软体胸部 + 精致面部贴图）
  function createAnimeFaceTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fce0d2";
    ctx.fillRect(0, 0, 512, 512);

    // 腮红
    const drawBlush = (x, y) => {
      const g = ctx.createRadialGradient(x, y, 4, x, y, 32);
      g.addColorStop(0, "rgba(255, 130, 155, 0.45)");
      g.addColorStop(1, "rgba(255, 130, 155, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 32, 0, Math.PI * 2);
      ctx.fill();
    };
    drawBlush(212, 286);
    drawBlush(300, 286);

    // 眼睛
    const drawEye = (cx) => {
      ctx.fillStyle = "#2b1644";
      ctx.beginPath();
      ctx.ellipse(cx, 258, 18, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      const iris = ctx.createLinearGradient(cx, 240, cx, 278);
      iris.addColorStop(0, "#4b2478");
      iris.addColorStop(1, "#c882ff");
      ctx.fillStyle = iris;
      ctx.beginPath();
      ctx.ellipse(cx, 261, 14, 17, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(cx - 5, 251, 5.5, 0, Math.PI * 2);
      ctx.arc(cx + 6, 267, 2.5, 0, Math.PI * 2);
      ctx.fill();
    };
    drawEye(222);
    drawEye(290);

    // 微笑唇线
    ctx.strokeStyle = "#d9828b";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(256, 304, 10, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildDemoFigure() {
    const group = new THREE.Group();
    group.name = "DemoFigure";
    stockingEntries = [];
    jiggleSystem.clear();

    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xfad7c6,
      roughness: 0.48,
      metalness: 0.0,
      sheen: 0.35,
      sheenColor: new THREE.Color(0xffb8c6),
      sheenRoughness: 0.65
    });
    const outfitMat = new THREE.MeshPhysicalMaterial({
      color: 0x3a1c68,
      roughness: 0.38,
      metalness: 0.12,
      sheen: 0.6,
      sheenColor: new THREE.Color(0x9b66ff)
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf0cc82, roughness: 0.25, metalness: 0.75 });
    const hairMat = new THREE.MeshPhysicalMaterial({ color: 0x2a184d, roughness: 0.35, metalness: 0.15, clearcoat: 0.3 });

    // 高细分光滑样条腿部曲线 (80段竖向 × 48段径向，拉扯丝袜极度丝滑！)
    const legSpline = new THREE.SplineCurve([
      new THREE.Vector2(0.030, 0.04),
      new THREE.Vector2(0.036, 0.13),
      new THREE.Vector2(0.058, 0.32),
      new THREE.Vector2(0.050, 0.48),
      new THREE.Vector2(0.068, 0.65),
      new THREE.Vector2(0.088, 0.84),
      new THREE.Vector2(0.094, 0.96),
      new THREE.Vector2(0.085, 1.02)
    ]);
    const legPoints = legSpline.getPoints(72);
    const legGeo = new THREE.LatheGeometry(legPoints, 48);

    [-0.092, 0.092].forEach((x, idx) => {
      // 内层刚性皮肤腿（绝不形变）
      const skinLeg = new THREE.Mesh(legGeo, skinMat);
      skinLeg.name = idx === 0 ? "SkinLeg_L" : "SkinLeg_R";
      skinLeg.position.set(x, 0, 0);
      group.add(skinLeg);

      // 外层独立高密丝袜壳（每条腿独立破洞 + 独立拉扯）
      attachStockingShell(skinLeg, 0.04, 0.96, 0.0028);

      // 精致高跟鞋
      const heelGroup = new THREE.Group();
      heelGroup.position.set(x, 0, 0);
      const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.075, 8, 16), outfitMat);
      sole.rotation.x = Math.PI / 2;
      sole.position.set(0, 0.028, 0.032);
      heelGroup.add(sole);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.005, 0.055, 10), goldMat);
      pin.position.set(0, 0.028, -0.022);
      heelGroup.add(pin);
      group.add(heelGroup);
    });

    // 高细分腰臀与上身曲线
    const torsoSpline = new THREE.SplineCurve([
      new THREE.Vector2(0.155, 0.96),
      new THREE.Vector2(0.135, 1.05),
      new THREE.Vector2(0.096, 1.16),
      new THREE.Vector2(0.118, 1.29),
      new THREE.Vector2(0.128, 1.40),
      new THREE.Vector2(0.095, 1.48),
      new THREE.Vector2(0.038, 1.51)
    ]);
    const torsoGeo = new THREE.LatheGeometry(torsoSpline.getPoints(48), 44);
    const torso = new THREE.Mesh(torsoGeo, outfitMat);
    torso.name = "Torso_Body";
    group.add(torso);

    // 精致百褶短裙（带弹簧摆动）
    const skirtGeo = new THREE.CylinderGeometry(0.112, 0.255, 0.28, 64, 12, true);
    const sPos = skirtGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i), vy = sPos.getY(i), vz = sPos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const t = (0.14 - vy) / 0.28; // 0 at top, 1 at hem
      const pleat = 1.0 + Math.sin(ang * 18.0) * 0.055 * t;
      sPos.setXYZ(i, vx * pleat, vy, vz * pleat);
    }
    skirtGeo.computeVertexNormals();
    const skirt = new THREE.Mesh(skirtGeo, outfitMat);
    skirt.name = "Skirt_Pleated";
    skirt.position.set(0, 1.02, 0);
    group.add(skirt);

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.012, 16, 48), goldMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.set(0, 1.155, 0);
    group.add(belt);

    // 自然融合的软体胸部（带体积守恒挤压拉伸 + 软体顶点微波动）
    const bustGeo = new THREE.SphereGeometry(0.076, 36, 32);
    [-0.062, 0.062].forEach((x, idx) => {
      const bust = new THREE.Mesh(bustGeo.clone(), outfitMat);
      bust.name = idx === 0 ? "Breast_L_jiggle_soft" : "Breast_R_jiggle_soft";
      bust.scale.set(1.02, 0.94, 0.92);
      bust.position.set(x, 1.355, 0.072);
      group.add(bust);
      // 额外绑定软体顶点微震区，让表面有肉感波纹
      jiggleSystem.registerSoftZone(bust, new THREE.Vector3(0, -0.01, 0.04), 0.11, { strength: 0.045 });
    });

    // 光滑连接的手臂（带圆肩 + 上臂 + 小臂）
    [-1, 1].forEach((side) => {
      const armGroup = new THREE.Group();
      armGroup.position.set(side * 0.132, 1.435, 0);
      armGroup.rotation.z = side * -0.18;

      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.036, 20, 20), outfitMat);
      armGroup.add(shoulder);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.027, 0.17, 12, 20), skinMat);
      upperArm.position.set(0, -0.11, 0);
      armGroup.add(upperArm);

      const foreArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.023, 0.18, 12, 20), skinMat);
      foreArm.position.set(side * -0.012, -0.29, 0.02);
      foreArm.rotation.x = -0.15;
      armGroup.add(foreArm);

      group.add(armGroup);
    });

    // 脖颈 & 二次元面部
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.039, 0.095, 24), skinMat);
    neck.position.set(0, 1.535, 0);
    group.add(neck);

    const headMat = new THREE.MeshPhysicalMaterial({
      map: createAnimeFaceTexture(),
      roughness: 0.5,
      metalness: 0.0
    });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.112, 36, 36), headMat);
    head.scale.set(0.95, 1.04, 0.96);
    head.rotation.y = -Math.PI / 2;
    head.position.set(0, 1.66, 0.005);
    group.add(head);

    // 柔顺发冠 + 两侧鬓发 + 飘逸长马尾（带弹簧物理）
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 36, 28, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    hairCap.position.set(0, 1.672, -0.005);
    hairCap.rotation.x = -0.16;
    group.add(hairCap);

    [-0.088, 0.088].forEach((x, idx) => {
      const strand = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.22, 10, 16), hairMat);
      strand.name = idx === 0 ? "Hair_Side_L" : "Hair_Side_R";
      strand.position.set(x, 1.55, 0.045);
      strand.rotation.z = x < 0 ? 0.08 : -0.08;
      group.add(strand);
    });

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.62, 24), hairMat);
    tail.name = "Hair_Tail";
    tail.position.set(0, 1.38, -0.145);
    tail.rotation.x = 0.22;
    group.add(tail);

    jiggleSystem.autoBindFromRoot(group);
    return group;
  }

  function clearAnimationsUI() {
    const row = document.getElementById("anim-clips-row");
    row.innerHTML = "";
    currentMixer = null;
    currentActions = [];
  }

  function setActiveRoot(root, vrm = null, animations = []) {
    if (currentRoot) scene.remove(currentRoot);
    currentRoot = root;
    currentVRM = vrm;
    scene.add(root);
    clearAnimationsUI();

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

    applyStockingUniforms();
  }

  // --- GLB / VRM 模型加载器（支持 @pixiv/three-vrm SpringBone + 双层丝袜壳自动挂载） ---
  const gltfLoader = new GLTFLoader();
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

        stockingEntries = [];
        jiggleSystem.clear();

        // 自动识别腿部/丝袜网格，挂载独立外层丝袜壳
        const candidates = [];
        root.traverse((obj) => {
          if (obj.isMesh) {
            const nameL = ((obj.name || "") + " " + (obj.material?.name || "")).toLowerCase();
            if (["leg", "stocking", "thigh", "tights", "socks", "腿", "袜", "丝"].some((k) => nameL.includes(k))) {
              candidates.push(obj);
            }
          }
        });
        candidates.forEach((mesh) => attachStockingShell(mesh, 0.04, 0.92, 0.0025));

        jiggleSystem.autoBindFromRoot(root);
        setActiveRoot(root, vrm, gltf.animations || []);
        nativePost({
          action: "toast",
          text: candidates.length > 0
            ? `加载成功！已自动套用丝袜壳 (${candidates.length}处)`
            : "加载成功！点「指定腿部网格」轻点腿部即可套丝袜"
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

    for (const entry of stockingEntries) {
      const u = entry.material.uniforms;
      u.uStockingColor.value.setRGB(p.color[0], p.color[1], p.color[2]);
      u.uPattern.value = p.pattern;
      u.uDenier.value = state.denier;
      u.uGloss.value = state.gloss;
      u.uStockingTop.value = state.height;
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

  renderer.domElement.addEventListener("pointerdown", (e) => {
    if (state.mode === "orbit") return;
    updatePointer(e);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    raycaster.setFromCamera(pointer, camera);

    // 1) 手动指定导入模型的腿部网格
    if (state.mode === "pick_leg" && currentRoot) {
      const hits = raycaster.intersectObject(currentRoot, true);
      if (hits.length > 0 && hits[0].object.isMesh) {
        const mesh = hits[0].object;
        if (!findEntryByShell(mesh)) {
          attachStockingShell(mesh, 0.04, 0.92, 0.0025);
          applyStockingUniforms();
          nativePost({ action: "haptic", style: "success" });
          nativePost({ action: "toast", text: `已将丝袜套用到：${mesh.name || "所选网格"}` });
        }
      }
      return;
    }

    // 2) 手动在任意部位添加软体摇晃点（哪怕模型没骨骼也能摇！）
    if (state.mode === "pick_jiggle" && currentRoot) {
      const hits = raycaster.intersectObject(currentRoot, true);
      if (hits.length > 0 && hits[0].object.isMesh) {
        const hit = hits[0];
        const localPt = hit.object.worldToLocal(hit.point.clone());
        jiggleSystem.registerSoftZone(hit.object, localPt, 0.14, { strength: 0.042 });
        jiggleSystem.pokeNear(hit.point, 0, -1.6, -1.4);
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
        // 拉出 0.095m 弹性极限后自动嘶啦撕破并弹回！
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

  // --- Native Bridge Callbacks ---
  window.SilkNative = {
    onModelListUpdated(models, selectId) {
      savedModels = models || [];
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
      const btn = document.createElement("button");
      btn.className = "model-chip" + (m.id === activeModelId ? " active" : "");
      btn.textContent = m.name;
      btn.onclick = () => {
        activeModelId = m.id;
        renderModelChips();
        if (m.id === "builtin_demo") {
          setActiveRoot(buildDemoFigure());
        } else {
          loadImportedModel(m);
        }
      };
      bar.appendChild(btn);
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

  // Mode switcher
  const modeHints = {
    orbit: "单指拖动旋转 · 双指缩放",
    pull: "按住丝袜往外拽可局部拉起，拉超极限自动撕破",
    tear: "在丝袜上划屏撕出破洞，左右腿独立生效",
    slide: "在腿部上下滑动把丝袜往下褪",
    poke: "点击或滑动揉捏胸部/裙摆触发软体 Q 弹物理",
    pick_leg: "轻点导入模型的腿部网格，为其套上双层丝袜壳",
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
      applyStockingUniforms();
    };
  });

  // BG presets
  const bgThemes = { violet: 0x190a30, midnight: 0x091229, rose: 0x2a0c21, obsidian: 0x0b0b10 };
  document.querySelectorAll("#bg-presets .chip-btn").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll("#bg-presets .chip-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      const hex = bgThemes[b.dataset.bg];
      scene.background.setHex(hex);
      scene.fog.color.setHex(hex);
    };
  });

  document.getElementById("chk-stars").onchange = (e) => { starPoints.visible = e.target.checked; };
  document.getElementById("chk-motion").onchange = (e) => {
    state.motionEnabled = e.target.checked;
    nativePost({ action: "setMotionEnabled", enabled: state.motionEnabled });
  };
  document.getElementById("chk-breathe").onchange = (e) => { state.breathe = e.target.checked; };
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
  document.getElementById("btn-reset").onclick = resetCameraView;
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

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.033);
    const elapsed = clock.elapsedTime;

    controls.update();

    // 旋转视角惯性带动物理摇晃
    const curAzimuth = controls.getAzimuthalAngle();
    jiggleSystem.pushSpinDelta(curAzimuth - prevAzimuth);
    prevAzimuth = curAzimuth;

    // 独立更新每条腿丝袜壳的拉扯回弹弹簧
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
      entry.material.uniforms.uGrabPoint.value.copy(ps.grabPoint);
      entry.material.uniforms.uPullVector.value.copy(ps.pullVec);
      entry.material.uniforms.uPullStrength.value = ps.strength;
    }

    if (!state.paused) {
      if (currentMixer) currentMixer.update(dt);
      if (currentVRM) currentVRM.update(dt);
      if (state.breathe && currentRoot) {
        currentRoot.position.y = Math.sin(elapsed * 2.1) * 0.007;
      }
      starPoints.rotation.z += dt * 0.014;
      jiggleSystem.update(dt);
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
