#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PACK_DIR="$(mktemp -d)"
trap 'rm -rf "$PACK_DIR"' EXIT

cat << 'EOF' > "$PACK_DIR/package.json"
{
  "name": "silkshade-vendor-packer",
  "private": true
}
EOF

npm --prefix "$PACK_DIR" install --no-audit --no-fund \
  three@0.170.0 \
  @pixiv/three-vrm@3.3.3 \
  esbuild

cat << 'EOF' > "$PACK_DIR/entry.js"
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

window.THREE = THREE;
window.OrbitControls = OrbitControls;
window.GLTFLoader = GLTFLoader;
window.DRACOLoader = DRACOLoader;
window.RoomEnvironment = RoomEnvironment;
window.MeshoptDecoder = MeshoptDecoder;
window.VRMLoaderPlugin = VRMLoaderPlugin;
window.VRMUtils = VRMUtils;
EOF

OUT_DIR="$ROOT_DIR/SilkShade/Web/vendor"
mkdir -p "$OUT_DIR/draco"

"$PACK_DIR/node_modules/.bin/esbuild" "$PACK_DIR/entry.js" \
  --bundle \
  --minify \
  --format=iife \
  --target=safari16 \
  --outfile="$OUT_DIR/three-bundle.js"

cp "$PACK_DIR/node_modules/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js" "$OUT_DIR/draco/"
cp "$PACK_DIR/node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm" "$OUT_DIR/draco/"
cp "$PACK_DIR/node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.js" "$OUT_DIR/draco/"

ls -lh "$OUT_DIR/three-bundle.js" "$OUT_DIR/draco/"
