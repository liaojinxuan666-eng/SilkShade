(function () {
  const nativePost = (payload) => {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.nativeBridge) {
      window.webkit.messageHandlers.nativeBridge.postMessage(payload);
    }
  };

  // --- Scene Setup ---
  const canvas = document.getElementById("gl-canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b0b33);
  scene.fog = new THREE.FogExp2(0x1b0b33, 0.08);

  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.05, 60);
  camera.position.set(0, 1.05, 3.35);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.92, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 0.9;
  controls.maxDistance = 6.0;
  controls.update();

  // --- Lights ---
  const ambientLight = new THREE.AmbientLight(0xd9c2ff, 0.65);
  scene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight(0xfff4ff, 1.45);
  keyLight.position.set(2.2, 3.2, 2.6);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xc26bff, 1.25);
  rimLight.position.set(-2.5, 2.0, -2.2);
  scene.add(rimLight);

  // --- Starfield Background ---
  const starGeo = new THREE.BufferGeometry();
  const starCount = 650;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 18;
    starPos[i * 3 + 1] = (Math.random() - 0.3) * 12;
    starPos[i * 3 + 2] = -2 - Math.random() * 14;
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xe8ccff,
    size: 0.045,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  scene.add(starPoints);

  // --- Core Systems ---
  const tearMask = window.createTearMaskCanvas();
  const jiggleSystem = new window.JiggleSystem();
  let stockingMaterials = [];
  let legMeshes = [];
  let currentRoot = null;
  let savedModels = [];
  let activeModelId = "builtin_demo";

  const state = {
    mode: "orbit", // orbit | pull | tear | slide | poke
    paused: false,
    breathe: true,
    motionEnabled: true,
    tearSize: 20,
    preset: window.STOCKING_PRESETS[1],
    gloss: 0.48,
    sheer: 0.34,
    height: 0.92,
    lightAngle: 42,
    lightIntensity: 1.2,
    rimIntensity: 1.1,
    pullSpring: {
      active: false,
      grabPoint: new THREE.Vector3(),
      grabUv: new THREE.Vector2(),
      pullVec: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      strength: 0
    }
  };

  // --- Built-in Stylized Anime Test Mannequin (for instant testing out of the box) ---
  function buildDemoFigure() {
    const group = new THREE.Group();
    group.name = "DemoFigure";
    stockingMaterials = [];
    legMeshes = [];
    jiggleSystem.clear();

    const stockMat = window.createStockingMaterial(tearMask.texture, {
      useLegHeightMask: true,
      legMinY: 0.05,
      legMaxY: 0.96
    });
    stockingMaterials.push(stockMat);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf6d0be, roughness: 0.55, metalness: 0.02 });
    const outfitMat = new THREE.MeshStandardMaterial({ color: 0x3b1d66, roughness: 0.42, metalness: 0.18 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6c17a, roughness: 0.3, metalness: 0.65 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x2d1b54, roughness: 0.38, metalness: 0.12 });

    // Sculpted Legs (LatheGeometry for smooth thigh-to-ankle curve)
    const legProfile = [
      new THREE.Vector2(0.036, 0.04),
      new THREE.Vector2(0.042, 0.14),
      new THREE.Vector2(0.062, 0.34),
      new THREE.Vector2(0.054, 0.50),
      new THREE.Vector2(0.072, 0.66),
      new THREE.Vector2(0.095, 0.88),
      new THREE.Vector2(0.092, 0.98)
    ];
    const legGeo = new THREE.LatheGeometry(legProfile, 36);

    [-0.105, 0.105].forEach((x, idx) => {
      const leg = new THREE.Mesh(legGeo, stockMat);
      leg.name = idx === 0 ? "Leg_L" : "Leg_R";
      leg.position.set(x, 0, 0);
      group.add(leg);
      legMeshes.push(leg);

      // Heels
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.05, 0.13), outfitMat);
      shoe.position.set(x, 0.025, 0.025);
      group.add(shoe);
    });

    // Hips & Short Dress
    const skirtGeo = new THREE.CylinderGeometry(0.115, 0.24, 0.28, 32, 1, true);
    const skirt = new THREE.Mesh(skirtGeo, outfitMat);
    skirt.name = "Skirt_Soft";
    skirt.position.set(0, 1.02, 0);
    group.add(skirt);

    const waistRing = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.015, 12, 32), trimMat);
    waistRing.rotation.x = Math.PI / 2;
    waistRing.position.set(0, 1.15, 0);
    group.add(waistRing);

    // Torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.105, 0.34, 24), outfitMat);
    torso.position.set(0, 1.32, 0);
    group.add(torso);

    // Soft Jiggle Nodes (Left / Right Chest)
    const bustGeo = new THREE.SphereGeometry(0.088, 24, 24);
    [-0.072, 0.072].forEach((x, idx) => {
      const bust = new THREE.Mesh(bustGeo, outfitMat);
      bust.name = idx === 0 ? "Breast_L_jiggle_soft" : "Breast_R_jiggle_soft";
      bust.scale.set(1.0, 0.92, 1.05);
      bust.position.set(x, 1.36, 0.078);
      group.add(bust);
    });

    // Neck & Head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.09, 16), skinMat);
    neck.position.set(0, 1.53, 0);
    group.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 28, 28), skinMat);
    head.position.set(0, 1.66, 0);
    group.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.133, 28, 24, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hair.position.set(0, 1.675, -0.01);
    group.add(hair);

    const ponytail = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.55, 16), hairMat);
    ponytail.name = "Hair_Tail";
    ponytail.position.set(0, 1.44, -0.14);
    ponytail.rotation.x = 0.25;
    group.add(ponytail);

    // Arms
    [-0.185, 0.185].forEach((x) => {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.44, 16), skinMat);
      arm.position.set(x, 1.24, 0);
      arm.rotation.z = x < 0 ? 0.22 : -0.22;
      group.add(arm);
    });

    jiggleSystem.autoBindFromRoot(group);
    return group;
  }

  function setActiveRoot(root) {
    if (currentRoot) {
      scene.remove(currentRoot);
    }
    currentRoot = root;
    scene.add(root);
    applyStockingUniforms();
  }

  // --- Load User-Imported .glb / .vrm Model ---
  const gltfLoader = new GLTFLoader();
  function loadImportedModel(modelObj) {
    gltfLoader.load(
      modelObj.url,
      (gltf) => {
        const root = gltf.scene;
        // Auto-normalize height to ~1.75 units standing at y=0
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = size.y > 0.001 ? 1.75 / size.y : 1.0;
        root.scale.setScalar(scale);

        box.setFromObject(root);
        const center = new THREE.Vector3();
        box.getCenter(center);
        root.position.set(-center.x, -box.min.y, -center.z);

        stockingMaterials = [];
        legMeshes = [];
        jiggleSystem.clear();

        const stockMat = window.createStockingMaterial(tearMask.texture, {
          useLegHeightMask: true,
          legMinY: 0.04,
          legMaxY: 0.92
        });

        let foundLegNamed = false;
        root.traverse((obj) => {
          if (obj.isMesh) {
            const nameL = ((obj.name || "") + " " + (obj.material?.name || "")).toLowerCase();
            if (["leg", "stocking", "thigh", "tights", "body", "skin", "腿", "袜", "丝", "体"].some((k) => nameL.includes(k))) {
              obj.material = stockMat;
              legMeshes.push(obj);
              foundLegNamed = true;
            }
          }
        });

        if (!foundLegNamed) {
          // 兜底：若模型网格名不规范，将所有网格加入可交互列表
          root.traverse((obj) => {
            if (obj.isMesh) legMeshes.push(obj);
          });
        }
        stockingMaterials.push(stockMat);
        jiggleSystem.autoBindFromRoot(root);
        setActiveRoot(root);
        nativePost({ action: "haptic", style: "success" });
      },
      undefined,
      (err) => {
        console.error("GLTF load error:", err);
      }
    );
  }

  function applyStockingUniforms() {
    const p = state.preset;
    const rad = (state.lightAngle * Math.PI) / 180;
    const lDir = new THREE.Vector3(Math.cos(rad) * 2.5, 2.8, Math.sin(rad) * 2.5);
    keyLight.position.copy(lDir);
    keyLight.intensity = state.lightIntensity * 1.2;
    rimLight.intensity = state.rimIntensity * 1.1;

    for (const mat of stockingMaterials) {
      mat.uniforms.uStockingColor.value.setRGB(p.color[0], p.color[1], p.color[2]);
      mat.uniforms.uPattern.value = p.pattern;
      mat.uniforms.uSheer.value = state.sheer;
      mat.uniforms.uGloss.value = state.gloss;
      mat.uniforms.uStockingTop.value = state.height;
      mat.uniforms.uLightDir.value.copy(lDir).normalize();
      mat.uniforms.uLightColor.value.copy(keyLight.color);
      mat.uniforms.uLightIntensity.value = state.lightIntensity;
      mat.uniforms.uRimColor.value.copy(rimLight.color);
      mat.uniforms.uRimIntensity.value = state.rimIntensity;
    }
  }

  // --- Pointer / Touch Interaction (Pull / Tear / Slide / Poke) ---
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let isInteracting = false;
  let lastPointerY = 0;
  let lastTearTime = 0;

  function updatePointer(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function raycastTarget(targets) {
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(targets, true);
  }

  renderer.domElement.addEventListener("pointerdown", (e) => {
    if (state.mode === "orbit") return;
    updatePointer(e);
    lastPointerY = e.clientY;

    if (state.mode === "poke") {
      const hits = raycastTarget(currentRoot ? [currentRoot] : []);
      if (hits.length > 0) {
        jiggleSystem.pokeNear(hits[0].point, (Math.random() - 0.5) * 1.4, -1.6, -1.8);
        nativePost({ action: "haptic", style: "medium" });
      }
      return;
    }

    const hits = raycastTarget(legMeshes);
    if (hits.length === 0) return;

    isInteracting = true;
    controls.enabled = false;
    const hit = hits[0];

    if (state.mode === "pull") {
      state.pullSpring.active = true;
      state.pullSpring.grabPoint.copy(hit.point);
      if (hit.uv) state.pullSpring.grabUv.copy(hit.uv);
      state.pullSpring.pullVec.set(0, 0, 0);
      state.pullSpring.vel.set(0, 0, 0);
      state.pullSpring.strength = 1.0;
      nativePost({ action: "haptic", style: "light" });
    } else if (state.mode === "tear" && hit.uv) {
      tearMask.tearAt(hit.uv.x, hit.uv.y, state.tearSize);
      nativePost({ action: "haptic", style: "tear" });
    }
  });

  renderer.domElement.addEventListener("pointermove", (e) => {
    if (!isInteracting) return;
    updatePointer(e);

    if (state.mode === "pull" && state.pullSpring.active) {
      const planeNormal = new THREE.Vector3();
      camera.getWorldDirection(planeNormal).negate();
      const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, state.pullSpring.grabPoint);
      raycaster.setFromCamera(pointer, camera);
      const targetPt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(dragPlane, targetPt)) {
        const delta = targetPt.sub(state.pullSpring.grabPoint);
        const len = delta.length();
        // 拉扯超过 0.24 米阈值自动嘶啦撕破！
        if (len > 0.24) {
          tearMask.tearAt(state.pullSpring.grabUv.x, state.pullSpring.grabUv.y, state.tearSize * 1.35);
          state.pullSpring.active = false;
          state.pullSpring.vel.copy(delta).multiplyScalar(-8);
          isInteracting = false;
          controls.enabled = state.mode === "orbit";
          nativePost({ action: "haptic", style: "snap" });
        } else {
          state.pullSpring.pullVec.copy(delta).clampLength(0, 0.24);
        }
      }
    } else if (state.mode === "tear") {
      const now = performance.now();
      if (now - lastTearTime > 45) {
        const hits = raycastTarget(legMeshes);
        if (hits.length > 0 && hits[0].uv) {
          tearMask.tearAt(hits[0].uv.x, hits[0].uv.y, state.tearSize);
          nativePost({ action: "haptic", style: "tear" });
          lastTearTime = now;
        }
      }
    } else if (state.mode === "slide") {
      const dy = (e.clientY - lastPointerY) * 0.0028;
      lastPointerY = e.clientY;
      state.height = Math.max(0.08, Math.min(1.0, state.height - dy));
      document.getElementById("sl-height").value = Math.round(state.height * 100);
      document.getElementById("val-height").textContent = Math.round(state.height * 100) + "%";
      applyStockingUniforms();
    }
  });

  window.addEventListener("pointerup", () => {
    if (state.pullSpring.active) {
      state.pullSpring.active = false;
      nativePost({ action: "haptic", style: "snap" });
    }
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
      starPoints.rotation.y = gx * 0.12;
      starPoints.rotation.x = gy * 0.08;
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
      state.sheer = p.sheer;
      state.height = p.height;
      document.getElementById("sl-gloss").value = Math.round(p.gloss * 100);
      document.getElementById("val-gloss").textContent = Math.round(p.gloss * 100) + "%";
      document.getElementById("sl-sheer").value = Math.round(p.sheer * 100);
      document.getElementById("val-sheer").textContent = Math.round(p.sheer * 100) + "%";
      document.getElementById("sl-height").value = Math.round(p.height * 100);
      document.getElementById("val-height").textContent = Math.round(p.height * 100) + "%";
      document.getElementById("panel-title").textContent = `丝袜 · ${p.name}`;
      document.querySelectorAll(".preset-card").forEach((el) => el.classList.remove("active"));
      card.classList.add("active");
      applyStockingUniforms();
      nativePost({ action: "haptic", style: "light" });
    };
    presetGrid.appendChild(card);
  });

  // Tabs
  document.querySelectorAll(".rail-btn").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".rail-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.querySelectorAll(".tab-content").forEach((t) => t.classList.remove("active"));
      const tab = btn.dataset.tab;
      document.getElementById("tab-" + tab).classList.add("active");
      document.getElementById("control-panel").classList.remove("collapsed");
      const titles = { stockings: `丝袜 · ${state.preset.name}`, interact: "互动与物理", lighting: "实时光照", env: "场景环境" };
      document.getElementById("panel-title").textContent = titles[tab];
    };
  });

  document.getElementById("btn-collapse-panel").onclick = () => {
    document.getElementById("control-panel").classList.toggle("collapsed");
  };

  // Mode buttons
  const modeHints = {
    orbit: "单指拖动旋转 / 双指缩放",
    pull: "按住腿部往外拽可拉扯丝袜，拉太长会撕破",
    tear: "在腿部划屏即可撕出不规则破洞与抽丝",
    slide: "在腿部上下滑动可把丝袜往下褪",
    poke: "点击角色胸部/裙摆触发弹性物理摇晃"
  };
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.onclick = () => {
      state.mode = btn.dataset.mode;
      controls.enabled = state.mode === "orbit";
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("bottom-hint").textContent = modeHints[state.mode];
      nativePost({ action: "haptic", style: "light" });
    };
  });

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
  bindSlider("sl-sheer", "val-sheer", "%", (v) => { state.sheer = v / 100; applyStockingUniforms(); });
  bindSlider("sl-height", "val-height", "%", (v) => { state.height = v / 100; applyStockingUniforms(); });
  bindSlider("sl-stiffness", "val-stiffness", "", (v) => { jiggleSystem.stiffness = v; });
  bindSlider("sl-damping", "val-damping", "", (v) => { jiggleSystem.damping = v / 10; });
  bindSlider("sl-tear-size", "val-tear-size", "", (v) => { state.tearSize = v; });
  bindSlider("sl-light-angle", "val-light-angle", "°", (v) => { state.lightAngle = v; applyStockingUniforms(); });
  bindSlider("sl-light-int", "val-light-int", "%", (v) => { state.lightIntensity = v / 100; applyStockingUniforms(); });
  bindSlider("sl-rim-int", "val-rim-int", "%", (v) => { state.rimIntensity = v / 100; applyStockingUniforms(); });

  // Light presets
  const lightThemes = {
    starlight: { key: 0xfff4ff, rim: 0xc26bff },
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
  const bgThemes = { violet: 0x1b0b33, midnight: 0x091229, rose: 0x2a0c21, obsidian: 0x0b0b10 };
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

  document.getElementById("btn-repair-tear").onclick = () => {
    tearMask.reset();
    nativePost({ action: "haptic", style: "success" });
  };
  document.getElementById("btn-import-model").onclick = () => {
    nativePost({ action: "importModel" });
  };
  document.getElementById("btn-disguise").onclick = () => {
    nativePost({ action: "toggleDisguise" });
  };
  document.getElementById("btn-pause").onclick = (e) => {
    state.paused = !state.paused;
    e.target.textContent = state.paused ? "▶" : "⏸";
  };
  document.getElementById("btn-reset").onclick = () => {
    camera.position.set(0, 1.05, 3.35);
    controls.target.set(0, 0.92, 0);
    controls.update();
  };
  document.getElementById("btn-photo").onclick = () => {
    renderer.render(scene, camera);
    const dataUrl = canvas.toDataURL("image/png");
    nativePost({ action: "savePhoto", dataUrl });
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
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.033);
    const elapsed = clock.elapsedTime;

    controls.update();

    // 更新丝袜拉扯弹簧回弹
    const ps = state.pullSpring;
    if (!ps.active && (ps.pullVec.lengthSq() > 1e-6 || ps.vel.lengthSq() > 1e-6)) {
      const k = 220;
      const c = 14;
      const ax = -k * ps.pullVec.x - c * ps.vel.x;
      const ay = -k * ps.pullVec.y - c * ps.vel.y;
      const az = -k * ps.pullVec.z - c * ps.vel.z;
      ps.vel.x += ax * dt;
      ps.vel.y += ay * dt;
      ps.vel.z += az * dt;
      ps.pullVec.addScaledVector(ps.vel, dt);
    }

    for (const mat of stockingMaterials) {
      mat.uniforms.uGrabPoint.value.copy(ps.grabPoint);
      mat.uniforms.uPullVector.value.copy(ps.pullVec);
      mat.uniforms.uPullStrength.value = ps.strength;
    }

    if (!state.paused) {
      if (state.breathe && currentRoot) {
        currentRoot.position.y = Math.sin(elapsed * 2.1) * 0.008;
      }
      starPoints.rotation.z += dt * 0.015;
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
