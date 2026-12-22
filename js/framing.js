import { Vector3 } from 'three'
import { COLLIDERS, CW, CH } from './laser-core.js?v=5'

// 背後から少し見下ろす。人物を下寄りに置き、奥の門と手前の靴の両方を
// HUD とパッドの間に収める。リサイズ時のみ投影を解き直す。
export function frameAction(camera, tracks, width, height, top, bottom, title) {
  const space = Math.max(48, bottom - top)
  const center = top + space * (title ? .5 : .575)
  const look = new Vector3(0, title ? .92 : 1.12, 0)
  const dir = new Vector3(), right = new Vector3(), up = new Vector3(), p = new Vector3()
  const focal = height / (2 * Math.tan(camera.fov * Math.PI / 360))
  const margin = title ? 4 : 10
  function fits(x, y, z, r) {
    p.set(x, y, z).sub(camera.position)
    const f = focal / (-p.dot(dir) - r)
    const py = center - p.dot(up) * f
    return f > 0 && (Math.abs(p.dot(right)) + r) * f < width * .5 - margin &&
      py - r * f >= top + margin && py + r * f <= top + space - margin
  }
  function allFit() {
    dir.subVectors(camera.position, look).normalize()
    right.set(dir.z, 0, -dir.x).normalize()
    up.crossVectors(dir, right)
    if (!title) {
      for (const x of [-CW, CW]) {
        if (!fits(x, CH, 16, .04) || !fits(x, 0, 0, .04)) return false
      }
    }
    for (const track of title ? [tracks.run] : Object.values(tracks)) {
      for (const { caps } of track) {
        for (let i = 0; i < caps.length; i += 3) {
          if (!fits(caps[i], caps[i+1], caps[i+2], COLLIDERS[Math.floor(i / 6)].r)) return false
        }
      }
    }
    return true
  }
  let lo = 2, hi = 58
  const set = d => camera.position.set(title ? .62 : .32, title ? 2.55 : 3.35, -d)
  for (let i = 0; i < 14; i++) {
    const d = (lo + hi) / 2
    set(d)
    if (allFit()) hi = d
    else lo = d
  }
  set(hi)
  camera.lookAt(look)
  camera.setViewOffset(width, height, 0, height / 2 - center, width, height)
  camera.updateMatrixWorld()
}
