import { Vector3 } from 'three'
import { COLLIDERS } from './laser-core.js?v=4'

// カプセルをカメラの上下左右の面の内側に置ける最短距離。
// 画面の中心を得点欄と技パネルの間に移し、ズーム分もあらかじめ空ける。
export function frameAction(camera, tracks, width, height, top, bottom, title) {
  const look = new Vector3(0, title ? 0.9 : 1.16, 0)
  const dir = new Vector3(0.235, 0.26, -0.937).normalize()
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), dir).normalize()
  const up = new Vector3().crossVectors(dir, right)
  const focal = height / (2 * Math.tan((camera.fov * Math.PI) / 360))
  const sx = (2 * focal * 1.055) / (width - 12),
    sy = (2 * focal * 1.055) / Math.max(100, bottom - top - 16)
  let d = title ? 3 : 3.3
  const p = new Vector3()
  function include(x, y, z, r) {
    p.set(x, y, z).sub(look)
    d = Math.max(d, p.dot(dir) + Math.max((Math.abs(p.dot(right)) + r) * sx, (Math.abs(p.dot(up)) + r) * sy) + r)
  }
  for (const track of title ? [[tracks.limbo[0]]] : Object.values(tracks)) {
    for (const { caps } of track) {
      for (let k = 0; k < caps.length; k += 3) include(caps[k], caps[k + 1], caps[k + 2], COLLIDERS[Math.floor(k / 6)].r)
    }
  }
  if (!title) {
    for (const x of [-1.05, 1.05]) for (const y of [0, 2.5]) include(x, y, 0, 0)
  }
  camera.position.copy(look).addScaledVector(dir, d)
  camera.lookAt(look)
  camera.setViewOffset(width, height, 0, (height - top - bottom) / 2, width, height)
  camera.updateMatrixWorld()
}
