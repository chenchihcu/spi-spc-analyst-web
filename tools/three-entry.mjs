// 3D 元件的打包入口：只匯出 src/render/view3d.mjs、src/render/problem-map.mjs 用到的 three.js 類別（測試另用 Vector3）。
// 新程式用到其他 THREE.* 時，在這裡加上名稱，再執行 node tools/build-three.mjs。tests/three-vendor.test.mjs 會檢查有沒有漏。
import { ColorManagement } from "three";

// 畫面顏色直接用介面的色碼（和 r128 相同）：不做 sRGB↔線性換算；輸出端由 renderer.outputColorSpace 設為線性
ColorManagement.enabled = false;

export {
  REVISION,
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DataTexture, DirectionalLight, DoubleSide, EdgesGeometry,
  Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments, LinearSRGBColorSpace,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, RGBAFormat, Raycaster, RepeatWrapping,
  RingGeometry, Scene, Vector2, Vector3, WebGLRenderer,
} from "three";
