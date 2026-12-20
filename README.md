# Silk & Shade (iOS)

SwiftUI + WKWebView 混编 3D 角色展示与丝袜实时 Shader 互动 App（个人离线自用版）。

## 功能特性

- **12 套实时丝袜 Shader 预设**：极薄黑丝、经典黑丝、亮面黑丝、珍珠白丝、自然肤色、烟灰渐变、紫晶丝缎、花卉蕾丝、菱格提花、细网丝袜、蕾丝过膝、白丝过膝，支持实时调节**光泽 / 透肉 / 袜长**。
- **丝袜拉扯 + 回弹 + 划屏撕裂 + 褪袜**：
  - 「拉扯回弹」模式：按住腿部往外拽，顶点弹性形变并局部透肉；松手弹回震动，拉超阈值自动嘶啦撕破。
  - 「划屏撕裂」模式：手指在腿上滑过实时绘制不规则破洞与抽丝边缘，支持一键修复。
  - 「向下褪袜」模式：上下滑动实时拉低过膝袜高度。
- **物理摇晃（JiggleBone）**：自动识别导入模型中的胸部/裙摆/头发骨骼（`Breast`、`胸`、`Skirt`、`Hair` 等），支持**戳一戳**触发弹性回弹与 **iPhone 陀螺仪晃动** 惯性摇晃，可调柔软度与阻尼。
- **随时导入二游模型**：点击「+ 导入 .glb/.vrm」直接从 iPhone“文件” App 导入并持久化到沙盒，无需重编 App。
- **隐私老板键**：右上角 👁️ 一键切换“备忘录”伪装界面（双击右上角“完成”返回）。

## 一键自动打 iOS `.ipa`（GitHub Actions）

1. 将本文件夹推到你自己的 GitHub 仓库（Private 私有库即可）。
2. 进入仓库 **Actions** 页面，运行 **Build Unsigned iOS IPA**（push 到 `main` 会自动触发）。
3. 工作流会自动：
   - 用 `esbuild` 将 `three@0.170.0` + `OrbitControls` + `GLTFLoader` 离线打进 `SilkShade/Web/vendor/three-bundle.js`
   - 用 `xcodegen` 生成 Xcode 工程并编译无签名 `.app`
   - 打包产出 **`SilkShade-unsigned.ipa`** 供下载
4. 用 TrollStore / SideStore / AltStore / Feather 装进 iPhone 即可。

## 二游官方模型（`.pmx` → `.glb`）导入指南

1. 在 **模之屋（Aplaybox）** 下载喜欢的二游官方免费 `.pmx` 模型。
2. 电脑打开 **Blender**（安装免费插件 `mmd_tools`）：
   - `File → Import → MikuMikuDance Model (.pmx)` 导入模型
   - （可选）将腿部网格命名为含 `Leg` 或 `Stocking` 字样，App 导入时会自动套用丝袜 Shader
   - `File → Export → glTF 2.0 (.glb)` 导出单个 `.glb` 文件
3. 用 AirDrop / iCloud 把 `.glb` 传到 iPhone，在 App 内点 **「+ 导入 .glb/.vrm」** 即可加载。
