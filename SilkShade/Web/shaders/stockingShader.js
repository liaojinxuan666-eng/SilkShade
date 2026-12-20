(function () {
  window.STOCKING_PRESETS = [
    { id: "sheer_black", name: "极薄黑丝", color: [0.06, 0.05, 0.08], sheer: 0.52, gloss: 0.48, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#2a2130,#09070d)" },
    { id: "classic_black", name: "经典黑丝", color: [0.04, 0.04, 0.06], sheer: 0.34, gloss: 0.42, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#18151d,#050408)" },
    { id: "gloss_black", name: "亮面黑丝", color: [0.05, 0.04, 0.08], sheer: 0.36, gloss: 0.92, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#5a4c6e,#0b0910)" },
    { id: "pearl_white", name: "珍珠白丝", color: [0.95, 0.92, 0.97], sheer: 0.40, gloss: 0.68, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#ffffff,#d8cde3)" },
    { id: "natural_skin", name: "自然肤色", color: [0.95, 0.78, 0.72], sheer: 0.95, gloss: 0.22, height: 0.05, pattern: 0, swatch: "linear-gradient(135deg,#f8d4c5,#e6b09c)" },
    { id: "smoke_grad", name: "烟灰渐变", color: [0.16, 0.14, 0.22], sheer: 0.45, gloss: 0.55, height: 0.92, pattern: 4, swatch: "linear-gradient(180deg,#cbb8d8,#211b2b)" },
    { id: "amethyst", name: "紫晶丝缎", color: [0.28, 0.12, 0.42], sheer: 0.42, gloss: 0.80, height: 0.96, pattern: 0, swatch: "linear-gradient(135deg,#8b48c9,#2a1040)" },
    { id: "floral_lace", name: "花卉蕾丝", color: [0.08, 0.06, 0.10], sheer: 0.58, gloss: 0.45, height: 0.88, pattern: 3, swatch: "radial-gradient(circle,#403050 25%,#120d18 65%)" },
    { id: "diamond", name: "菱格提花", color: [0.07, 0.06, 0.10], sheer: 0.48, gloss: 0.52, height: 0.92, pattern: 1, swatch: "repeating-linear-gradient(45deg,#1d1624 0 4px,#463757 4px 6px)" },
    { id: "fine_net", name: "细网丝袜", color: [0.05, 0.04, 0.07], sheer: 0.66, gloss: 0.35, height: 0.92, pattern: 2, swatch: "repeating-linear-gradient(45deg,#0f0b14 0 3px,#665578 3px 4px)" },
    { id: "lace_thigh", name: "蕾丝过膝", color: [0.05, 0.04, 0.07], sheer: 0.38, gloss: 0.56, height: 0.72, pattern: 5, swatch: "linear-gradient(180deg,#f5d0c0 0 28%,#181220 32% 100%)" },
    { id: "white_thigh", name: "白丝过膝", color: [0.96, 0.93, 0.98], sheer: 0.36, gloss: 0.64, height: 0.72, pattern: 5, swatch: "linear-gradient(180deg,#f5d0c0 0 28%,#ffffff 32% 100%)" }
  ];

  const VERTEX_SHADER = `
    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vPosW;
    varying float vStretch;

    uniform vec3 uGrabPoint;
    uniform vec3 uPullVector;
    uniform float uPullRadius;
    uniform float uPullStrength;

    void main() {
      vUv = uv;
      vec4 worldPos = modelMatrix * vec4(position, 1.0);

      float d = distance(worldPos.xyz, uGrabPoint);
      float influence = exp(-(d * d) / max(0.0001, uPullRadius * uPullRadius));
      vec3 offset = uPullVector * influence * uPullStrength;

      worldPos.xyz += offset;
      vStretch = clamp(length(offset) * 5.0, 0.0, 1.0);

      vPosW = worldPos.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);

      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const FRAGMENT_SHADER = `
    precision highp float;

    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vPosW;
    varying float vStretch;

    uniform vec3 uSkinColor;
    uniform vec3 uStockingColor;
    uniform float uSheer;
    uniform float uGloss;
    uniform float uStockingTop;
    uniform int uPattern;
    uniform vec3 uLightDir;
    uniform vec3 uLightColor;
    uniform float uLightIntensity;
    uniform vec3 uRimColor;
    uniform float uRimIntensity;
    uniform sampler2D uTearMask;
    uniform float uUseLegHeightMask;
    uniform float uLegMinY;
    uniform float uLegMaxY;

    // 程序化花纹：0=纯色, 1=菱格, 2=细网, 3=花卉蕾丝, 4=烟灰渐变, 5=过膝蕾丝边
    float evalPattern(vec2 uv, float legH, out float laceBand) {
      laceBand = 0.0;
      vec2 pUv = uv * vec2(1.0, 1.0 + vStretch * 0.35);

      if (uPattern == 1) {
        vec2 g = fract(pUv * vec2(18.0, 36.0)) - 0.5;
        float dia = abs(g.x) + abs(g.y);
        return smoothstep(0.36, 0.44, dia) * 0.45 + 0.55;
      } else if (uPattern == 2) {
        vec2 g = abs(fract(pUv * vec2(32.0, 64.0)) - 0.5);
        float net = max(smoothstep(0.38, 0.46, g.x + g.y), smoothstep(0.42, 0.49, max(g.x, g.y)));
        return mix(0.18, 1.0, net);
      } else if (uPattern == 3) {
        vec2 cell = fract(pUv * vec2(10.0, 22.0)) - 0.5;
        float r = length(cell);
        float a = atan(cell.y, cell.x);
        float petal = 0.24 + 0.10 * cos(a * 6.0);
        float flower = 1.0 - smoothstep(petal - 0.04, petal + 0.04, r);
        return mix(0.42, 1.0, flower);
      } else if (uPattern == 4) {
        return clamp(mix(1.0, 0.28, legH), 0.15, 1.0);
      } else if (uPattern == 5) {
        float distTop = abs(legH - uStockingTop);
        if (distTop < 0.065) {
          float wave = 0.5 + 0.5 * sin(uv.x * 62.8318);
          laceBand = smoothstep(0.065, 0.01, distTop) * (0.55 + 0.45 * wave);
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

      float NdotV = clamp(abs(dot(N, V)), 0.0, 1.0);
      float NdotL = dot(N, L);

      // 二次元柔和半兰伯特光影
      float toonDiff = smoothstep(-0.25, 0.55, NdotL) * 0.72 + 0.35;

      // 归一化腿部高度 (0=脚踝, 1=大腿根)
      float legH = uUseLegHeightMask > 0.5
        ? clamp((vPosW.y - uLegMinY) / max(0.001, uLegMaxY - uLegMinY), 0.0, 1.0)
        : vUv.y;

      // 袜长裁切 + 袜口堆积感
      float inStocking = 1.0 - smoothstep(uStockingTop - 0.012, uStockingTop + 0.012, legH);

      // 采样动态撕裂遮罩 (R通道: 1=完整, 0=撕破; G通道: 边缘抽丝高亮)
      vec4 tearSample = texture2D(uTearMask, vUv);
      float tearIntact = tearSample.r;
      float tearEdge = tearSample.g;

      float laceBand = 0.0;
      float patternDensity = evalPattern(vUv, legH, laceBand);

      // 菲涅尔透肉：正对镜头透肤色，边缘纤维堆叠变深，拉扯时局部变薄透肉
      float fresnel = pow(1.0 - NdotV, 2.15);
      float effectiveSheer = clamp(uSheer + vStretch * 0.32, 0.05, 0.98);
      float stockCoverage = mix(1.0 - effectiveSheer, 0.96, fresnel);
      stockCoverage *= patternDensity;
      stockCoverage = clamp(stockCoverage + laceBand * 0.35, 0.0, 1.0);

      float finalMask = inStocking * tearIntact * stockCoverage;

      // 丝袜与皮肤底色混合
      vec3 baseAlbedo = mix(uSkinColor, uStockingColor, finalMask);

      // 破洞撕裂边缘加深 + 微微脱丝光泽
      baseAlbedo = mix(baseAlbedo, uStockingColor * 0.45, tearEdge * inStocking * 0.65);

      // 袜口轻微勒肉阴影
      float topCrease = exp(-pow((legH - uStockingTop) * 42.0, 2.0)) * step(0.08, uStockingTop);
      baseAlbedo *= (1.0 - topCrease * 0.14);

      // 双层高光：宽柔丝绸光泽 + 细锐尼龙反光
      float specSoft = pow(max(dot(N, H), 0.0), mix(14.0, 42.0, uGloss)) * (0.28 + 0.55 * uGloss);
      float specSharp = pow(max(dot(N, H), 0.0), mix(48.0, 140.0, uGloss)) * (0.15 + 0.75 * uGloss);
      float sheenMask = mix(0.18, 1.0, finalMask);
      vec3 specular = uLightColor * (specSoft + specSharp) * sheenMask * uLightIntensity * 0.55;

      // 轮廓边缘光 (Rim Light)
      float rim = pow(1.0 - NdotV, 3.2) * uRimIntensity * 0.45;
      vec3 rimGlow = uRimColor * rim;

      vec3 color = baseAlbedo * uLightColor * toonDiff * uLightIntensity + specular + rimGlow;

      gl_FragColor = vec4(color, 1.0);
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
      const cx = (u % 1 + 1) % 1 * 512;
      const cy = (1 - Math.max(0, Math.min(1, v))) * 512;

      // 外圈脱丝边缘 (G通道)
      const gradEdge = ctx.createRadialGradient(cx, cy, radiusPx * 0.5, cx, cy, radiusPx * 1.45);
      gradEdge.addColorStop(0, "rgba(0, 255, 0, 0.95)");
      gradEdge.addColorStop(0.7, "rgba(180, 220, 0, 0.75)");
      gradEdge.addColorStop(1, "rgba(255, 0, 0, 0)");
      ctx.fillStyle = gradEdge;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // 中心撕裂破洞 (不规则锯齿多边形, R=0)
      ctx.fillStyle = "rgb(0, 0, 0)";
      ctx.beginPath();
      const spikes = 11;
      for (let i = 0; i <= spikes; i++) {
        const ang = (i / spikes) * Math.PI * 2;
        const jitter = 0.68 + Math.random() * 0.48;
        const rx = cx + Math.cos(ang) * radiusPx * jitter;
        const ry = cy + Math.sin(ang) * radiusPx * jitter * 1.25;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.fill();

      // 竖向抽丝细纹
      ctx.strokeStyle = "rgba(80, 255, 0, 0.55)";
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        const ox = (Math.random() - 0.5) * radiusPx;
        ctx.beginPath();
        ctx.moveTo(cx + ox, cy - radiusPx * 1.8);
        ctx.lineTo(cx + ox + (Math.random() - 0.5) * 4, cy + radiusPx * 2.1);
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
      uniforms: {
        uSkinColor: { value: new THREE.Color(0xf6d0be) },
        uStockingColor: { value: new THREE.Color(0.04, 0.04, 0.06) },
        uSheer: { value: 0.34 },
        uGloss: { value: 0.48 },
        uStockingTop: { value: 0.92 },
        uPattern: { value: 0 },
        uLightDir: { value: new THREE.Vector3(0.6, 0.8, 0.7).normalize() },
        uLightColor: { value: new THREE.Color(0xf8efff) },
        uLightIntensity: { value: 1.2 },
        uRimColor: { value: new THREE.Color(0xc57bff) },
        uRimIntensity: { value: 1.1 },
        uTearMask: { value: tearTexture },
        uUseLegHeightMask: { value: options.useLegHeightMask ? 1.0 : 0.0 },
        uLegMinY: { value: options.legMinY ?? -1.2 },
        uLegMaxY: { value: options.legMaxY ?? 0.1 },
        uGrabPoint: { value: new THREE.Vector3(0, -10, 0) },
        uPullVector: { value: new THREE.Vector3(0, 0, 0) },
        uPullRadius: { value: 0.16 },
        uPullStrength: { value: 0.0 }
      }
    });
  };
})();
