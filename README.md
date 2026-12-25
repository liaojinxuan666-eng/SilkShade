# Silk & Shade (iOS)

SwiftUI + WKWebView 混编 3D 角色展示与丝袜实时 Shader 互动 App（v2.1.0，个人离线自用版）。

## 功能特性

- **16 套实时丝袜 Shader 预设**：极薄黑丝、经典黑丝、亮面黑丝、珍珠白丝、自然裸足、烟灰渐变、紫晶丝缎、酒红丝绒、花卉蕾丝、菱格提花、细网渔网、法式竖线、星钻微闪、樱粉渐变、蕾丝过膝、白丝过膝；支持实时调节**光泽 / 丹尼数（5D–100D）/ 袜长**。
- **双层独立丝袜壳 + 骨骼动画支持**：
  - 自动适配静态网格与带骨骼动画的 `SkinnedMesh` / `MorphTarget`，丝袜壳在世界空间定厚抬起，跟随角色动作与变形。
  - 「拉扯丝袜」：按住腿部往外拽可弹性拔起并局部透肉，松手回弹，拉超极限自动撕破。
  - 「划屏撕裂」：手指划过实时绘制破洞与纵向抽丝，支持 UV 接缝无缝过渡与一键修复。
  - 「向下褪袜」：上下滑动实时调节袜长。
  - 「指定/移除腿部」：轻点导入模型的任意网格即可套上或移除丝袜壳。
- **物理摇晃（JiggleSystem + VRM SpringBone）**：
  - 内置 `@pixiv/three-vrm`（VRM SpringBone + 自动旋转矫正 + 表情控制与自然眨眼）、`DRACOLoader` 离线 WASM 解码器、`MeshoptDecoder` 与 `RoomEnvironment` 棚拍 IBL。
  - 自动识别模型中的胸部/裙摆/头发/蝴蝶结骨骼，支持**揉/戳物理**、**自定义添加/清除软体摇晃点**与 **iPhone 陀螺仪惯性摇晃**（切后台或开启老板键自动暂停省电）。
- **相机机位与展示台**：右侧快捷栏一键平滑切换**全 / 上 / 腿**三档机位，内置暗紫星环展示台、4 套光照预设、4 套背景氛围与一键无损截屏存相册。
- **沙盒模型管理与隐私老板键**：支持从 iPhone「文件」导入 `.glb` / `.gltf` / `.vrm` 并持久化保存，支持在顶部胶囊直接删除已导入模型；右上角 👁️ 一键切换“备忘录”伪装界面（双击右上角“完成”返回）。

## 一键自动打 iOS `.ipa`（GitHub Actions）

1. 将代码推到 GitHub 仓库（`main`/`master` 或提 PR 均会自动触发 **Build Unsigned iOS IPA**，也支持手动 `workflow_dispatch`）。
2. 工作流会自动：
   - 运行 `scripts/bundle-vendor.sh`，离线打包 `three@0.170.0` + `@pixiv/three-vrm` + `RoomEnvironment` + `DRACOLoader`（含离线 WASM）+ `MeshoptDecoder` 到 `SilkShade/Web/vendor/`
   - 用 `xcodegen` 生成 Xcode 工程并编译无签名 `.app`（含定制 AppIcon）
   - 打包产出 **`SilkShade-unsigned.ipa`** 供下载
3. 用 TrollStore / SideStore / AltStore / Feather 安装到 iPhone 即可。

## 本地浏览器预览调试

```bash
bash scripts/bundle-vendor.sh
python3 -m http.server 8080 --directory SilkShade/Web
```

## 二游官方模型（`.pmx` → `.glb`）导入指南

1. 在 **模之屋（Aplaybox）** 下载喜欢的二游官方免费 `.pmx` 模型。
2. 电脑打开 **Blender**（安装免费插件 `mmd_tools`）：
   - `File → Import → MikuMikuDance Model (.pmx)` 导入模型
   - （可选）将腿部网格命名为含 `Leg` 或 `Stocking` 字样，App 导入时会自动套用丝袜 Shader
   - `File → Export → glTF 2.0 (.glb)` 导出单个 `.glb` 文件（支持 Draco 压缩）
3. 用 AirDrop / iCloud 把 `.glb` 或 `.vrm` 传到 iPhone，在 App 内点 **「＋」** 导入即可加载。
