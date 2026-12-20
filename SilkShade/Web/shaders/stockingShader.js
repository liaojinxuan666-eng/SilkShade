(function () {
  window.STOCKING_PRESETS = [
    { id: "sheer_black", name: "极薄黑丝", color: [0.05, 0.04, 0.07], denier: 14, gloss: 0.58, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#3b2d47,#0a070f)" },
    { id: "classic_black", name: "经典黑丝", color: [0.03, 0.03, 0.05], denier: 28, gloss: 0.48, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#1d1724,#050408)" },
    { id: "gloss_black", name: "亮面黑丝", color: [0.04, 0.03, 0.07], denier: 32, gloss: 0.96, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#786491,#0b0912)" },
    { id: "pearl_white", name: "珍珠白丝", color: [0.98, 0.95, 1.00], denier: 34, gloss: 0.72, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#ffffff,#d8cde6)" },
    { id: "natural_skin", name: "自然裸足", color: [0.98, 0.80, 0.72], denier: 5, gloss: 0.25, height: 0.04, pattern: 0, swatch: "linear-gradient(135deg,#fad8c8,#e8b49e)" },
    { id: "smoke_grad", name: "烟灰渐变", color: [0.14, 0.12, 0.20], denier: 26, gloss: 0.56, height: 0.94, pattern: 4, swatch: "linear-gradient(180deg,#d8c4e3,#1e1829)" },
    { id: "amethyst", name: "紫晶丝缎", color: [0.32, 0.12, 0.48], denier: 26, gloss: 0.85, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#9f57e0,#2b0f42)" },
    { id: "floral_lace", name: "花卉蕾丝", color: [0.06, 0.04, 0.09], denier: 22, gloss: 0.50, height: 0.90, pattern: 3, swatch: "radial-gradient(circle,#4d3861 25%,#120d1a 65%)" },
    { id: "diamond", name: "菱格提花", color: [0.05, 0.04, 0.08], denier: 24, gloss: 0.55, height: 0.92, pattern: 1, swatch: "repeating-linear-gradient(45deg,#1d1624 0 4px,#57426e 4px 6px)" },
    { id: "fine_net", name: "细网渔网", color: [0.04, 0.03, 0.06], denier: 36, gloss: 0.38, height: 0.92, pattern: 2, swatch: "repeating-linear-gradient(45deg,#0f0b14 0 3px,#715e87 3px 4px)" },
    { id: "lace_thigh", name: "蕾丝过膝", color: [0.04, 0.03, 0.06], denier: 30, gloss: 0.58, height: 0.72, pattern: 5, swatch: "linear-gradient(180deg,#fad8c8 0 28%,#181220 32% 100%)" },
    { id: "white_thigh", name: "白丝过膝", color: [0.98, 0.95, 1.00], denier: 34, gloss: 0.68, height: 0.72, pattern: 5, swatch: "linear-gradient(180deg,#fad8c8 0 28%,#ffffff 32% 100%)" }
  ];

  // 外层独立丝袜壳 Vertex Shader：只拉扯外层丝袜，绝不拉弯内层皮肤腿！
  const VERTEX_SHADER = `
    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vPosW;
    varying float vStretch;
    varying float vShellLift;

    uniform float uShellOffset;
    uniform vec3 uGrabPoint;
    uniform vec3 uPullVector;
    uniform float uPullRadius;
    uniform float uPullStrength;

    void main() {
      vUv = uv;
      vec3 displaced = position + normal * uShellOffset;
      vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
      vec3 worldNormal = normalize(mat3(modelMatrix) * normal);

      // 局部弹性拉扯：高斯权重 + 只沿外向/切向平滑拔起
      float d = distance(worldPos.xyz, uGrabPoint);
      float w = exp(-(d * d) / max(0.0001, uPullRadius * uPullRadius));
      vec3 pullDisp = uPullVector * w * uPullStrength;

      // 防止把丝袜往腿肉里面按进去（穿模保护）
      float inward = dot(pullDisp, worldNormal);
      if (inward < 0.0) {
        pullDisp -= worldNormal * inward * 0.92;
      }

      worldPos.xyz += pullDisp;
      float lift = length(pullDisp);
      vStretch = clamp(lift * 11.0, 0.0, 1.0);
      vShellLift = lift;

      // 近似扰动法线，让拉起来的丝袜尖峰有真实立体高光
      vec3 toGrab = worldPos.xyz - uGrabPoint;
      float grad = -2.0 * w / max(0.0001, uPullRadius * uPullRadius);
      vec3 perturbedN = normalize(worldNormal - toGrab * grad * lift * 0.35);

      vPosW = worldPos.xyz;
      vNormalW = perturbedN;

      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  // 基于 Beer-Lambert 光学透射率 + 各向异性丝绸高光 + 真实 Alpha 破洞的丝袜 Fragment Shader
  const FRAGMENT_SHADER = `
    precision highp float;

    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vPosW;
    varying float vStretch;
    varying float vShellLift;

    uniform vec3 uStockingColor;
    uniform float uDenier;       // 5 ~ 100
    uniform float uGloss;        // 0 ~ 1
    uniform float uStockingTop;  // 0 ~ 1
    uniform int uPattern;
    uniform vec3 uLightDir;
    uniform vec3 uLightColor;
    uniform float uLightIntensity;
    uniform vec3 uRimColor;
    uniform float uRimIntensity;
    uniform sampler2D uTearMask;
    uniform float uLegMinY;
    uniform float uLegMaxY;

    float evalPattern(vec2 uv, float legH, out float laceBand) {
      laceBand = 0.0;
      vec2 pUv = uv * vec2(1.0 + vStretch * 0.25, 1.0 + vStretch * 0.45);

      if (uPattern == 1) {
        // 菱格提花
        vec2 g = fract(pUv * vec2(16.0, 34.0)) - 0.5;
        float dia = abs(g.x) + abs(g.y);
        float rib = smoothstep(0.38, 0.46, dia);
        return mix(0.52, 1.0, rib);
      } else if (uPattern == 2) {
        // 细网渔网（网眼完全透明露出底下皮肤！）
        vec2 g = abs(fract(pUv * vec2(26.0, 56.0)) - 0.5);
        float d1 = abs((g.x + g.y) - 0.5);
        float strand = 1.0 - smoothstep(0.055, 0.095, d1);
        return strand;
      } else if (uPattern == 3) {
        // 花卉蕾丝
        vec2 cell = fract(pUv * vec2(9.0, 20.0)) - 0.5;
        float r = length(cell);
        float a = atan(cell.y, cell.x);
        float petal = 0.24 + 0.11 * cos(a * 6.0);
        float flower = 1.0 - smoothstep(petal - 0.04, petal + 0.04, r);
        return mix(0.32, 1.0, flower);
      } else if (uPattern == 4) {
        // 烟灰渐变（脚踝厚、大腿极薄）
        return clamp(mix(1.15, 0.24, legH), 0.15, 1.15);
      } else if (uPattern == 5) {
        // 过膝袜蕾丝袜口
        float distTop = abs(legH - uStockingTop);
        if (distTop < 0.068) {
          float wave = 0.5 + 0.5 * sin(uv.x * 62.8318);
          laceBand = smoothstep(0.068, 0.012, distTop) * (0.55 + 0.45 * wave);
        }
        return 1.0;
      }
      return 1.0;
    }

    void main() {
      vec3 N = normalize(vNormalW);
      vec3 V = normalize(cameraPosition - vPosW);
      vec3 L = normalize(uLightDir);
      vec3 H = normalize(L + V);

      float legH = clamp((vPosW.y - uLegMinY) / max(0.001, uLegMaxY - uLegMinY), 0.0, 1.0);
      float inStocking = 1.0 - smoothstep(uStockingTop - 0.012, uStockingTop + 0.012, legH);
      if (inStocking < 0.01) discard;

      // 破洞遮罩采样（R=1 完整, R=0 撕破直接透出底下真皮肤; G=撕裂卷边抽丝）
      vec4 tearSample = texture2D(uTearMask, vUv);
      float tearIntact = tearSample.r;
      float tearEdge = tearSample.g;
      if (tearIntact < 0.06 && tearEdge < 0.08) discard;

      float laceBand = 0.0;
      float patternDensity = evalPattern(vUv, legH, laceBand);

      // Beer-Lambert 丹尼数光学透射模型：
      // 视角越贴边 (NdotV 越小)，光线穿过纤维路径越长，丝袜越浓黑/浓郁；正对视线自然透出底下粉嫩皮肤！
      float NdotV = clamp(abs(dot(N, V)), 0.08, 1.0);
      float denierFactor = (uDenier / 30.0) * (1.0 - vStretch * 0.52);
      float opticalDepth = (denierFactor * 0.72) / pow(NdotV, 0.85);
      float opacity = 1.0 - exp(-opticalDepth);

      // 细微纵向尼龙微织纹（近看更有质感）
      float microWeave = 0.96 + 0.04 * sin(vUv.x * 320.0) * cos(vUv.y * 520.0);

      float alpha = clamp(opacity * patternDensity * microWeave + laceBand * 0.42, 0.0, 0.97);
      alpha *= inStocking;

      // 撕裂边缘加深并卷边
      float edgeBoost = tearEdge * (1.0 - tearIntact * 0.5);
      alpha = clamp(alpha * tearIntact + edgeBoost * 0.75, 0.0, 0.98);
      if (alpha < 0.03) discard;

      // 各向异性纵向丝绸高光（Kajiya-Kay 近似）
      vec3 T = normalize(cross(N, vec3(0.0, 1.0, 0.0)) + vec3(0.0001));
      float TdotH = dot(T, H);
      float sinTH = sqrt(max(0.0, 1.0 - TdotH * TdotH));
      float anisoSpec = pow(sinTH, mix(24.0, 96.0, uGloss)) * (0.25 + 0.95 * uGloss);

      float NdotL = dot(N, L);
      float diff = smoothstep(-0.25, 0.75, NdotL) * 0.65 + 0.35;

      // 丝袜表面微绒边缘光
      float fresnel = pow(1.0 - NdotV, 2.8);
      vec3 sheenTint = mix(uStockingColor + vec3(0.18), uRimColor, 0.45);
      vec3 rimGlow = sheenTint * fresnel * uRimIntensity * (0.35 + 0.55 * uGloss);

      // 拉扯张力微高光
      vec3 stretchSheen = vec3(0.85, 0.78, 1.0) * vStretch * 0.25;

      vec3 col = uStockingColor * uLightColor * diff * uLightIntensity;
      col += uLightColor * anisoSpec * uLightIntensity * 0.52;
      col += rimGlow + stretchSheen;

      // 破洞卷边略微加深更有立体感
      col = mix(col, uStockingColor * 0.35, edgeBoost * 0.55);

      gl_FragColor = vec4(col, alpha);
    }
  `;

  window.createTearMaskCanvas = function () {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");

    function reset() {
      ctx.fillStyle = "rgb(255, 0, 0)";
      ctx.fillRect(0, 0, 512, 512);
    }
    reset();

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;

    function tearAt(u, v, radiusPx) {
      const cx = (((u % 1) + 1) % 1) * 512;
      const cy = (1 - Math.max(0, Math.min(1, v))) * 512;

      // 卷边抽丝光晕 (G通道)
      const gradEdge = ctx.createRadialGradient(cx, cy, radiusPx * 0.45, cx, cy, radiusPx * 1.4);
      gradEdge.addColorStop(0, "rgba(0, 255, 0, 0.92)");
      gradEdge.addColorStop(0.68, "rgba(160, 230, 0, 0.72)");
      gradEdge.addColorStop(1, "rgba(255, 0, 0, 0)");
      ctx.fillStyle = gradEdge;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx * 1.4, 0, Math.PI * 2);
      ctx.fill();

      // 有机撕裂破洞 (R=0)
      ctx.fillStyle = "rgb(0, 0, 0)";
      ctx.beginPath();
      const spikes = 13;
      for (let i = 0; i <= spikes; i++) {
        const ang = (i / spikes) * Math.PI * 2;
        const jitter = 0.65 + Math.random() * 0.52;
        const rx = cx + Math.cos(ang) * radiusPx * jitter;
        const ry = cy + Math.sin(ang) * radiusPx * jitter * 1.35;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.fill();

      // 纵向抽丝细纹 (Ladder runs)
      ctx.strokeStyle = "rgba(70, 255, 0, 0.6)";
      ctx.lineWidth = 1.4;
      for (let k = 0; k < 4; k++) {
        const ox = (Math.random() - 0.5) * radiusPx * 1.1;
        ctx.beginPath();
        ctx.moveTo(cx + ox, cy - radiusPx * (1.2 + Math.random() * 1.4));
        ctx.lineTo(cx + ox + (Math.random() - 0.5) * 3, cy + radiusPx * (1.5 + Math.random() * 1.8));
        ctx.stroke();
      }

      texture.needsUpdate = true;
    }

    return { canvas, texture, reset, tearAt };
  };

  window.createStockingMaterial = function (tearTexture, options = {}) {
    return new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uShellOffset: { value: options.shellOffset ?? 0.0028 },
        uStockingColor: { value: new THREE.Color(0.03, 0.03, 0.05) },
        uDenier: { value: 25.0 },
        uGloss: { value: 0.55 },
        uStockingTop: { value: 0.94 },
        uPattern: { value: 0 },
        uLightDir: { value: new THREE.Vector3(0.6, 0.8, 0.7).normalize() },
        uLightColor: { value: new THREE.Color(0xfff4ff) },
        uLightIntensity: { value: 1.25 },
        uRimColor: { value: new THREE.Color(0xc57bff) },
        uRimIntensity: { value: 1.2 },
        uTearMask: { value: tearTexture },
        uLegMinY: { value: options.legMinY ?? 0.04 },
        uLegMaxY: { value: options.legMaxY ?? 0.96 },
        uGrabPoint: { value: new THREE.Vector3(0, -10, 0) },
        uPullVector: { value: new THREE.Vector3(0, 0, 0) },
        uPullRadius: { value: options.pullRadius ?? 0.072 },
        uPullStrength: { value: 0.0 }
      }
    });
  };
})();
