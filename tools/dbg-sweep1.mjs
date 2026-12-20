// node tools/dbg-sweep1.mjs part deg [frames] : 掃引の1本をコマごとに（足の滑り・床抜け・踏ん張り）
import { Body, N } from '../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60, [part, deg, fr] = [process.argv[2], +process.argv[3], +(process.argv[4] || 80)]
const b = new Body(), a = deg * Math.PI / 180, nd = part === 'head' ? N.head : N.chest
b.grab(part); b.drag(part, b.wp[nd].clone().add(new V(Math.sin(a) * 1.2, -0.6, Math.cos(a) * 1.2)))
let prevT = b.T.clone()
for (let i = 0; i < fr; i++) {
  if (b.state !== 'stand' && b.tasks.get(part)) b.release(part)
  if (i === 300) b.getUp()
  const A0 = b.feet.map(f => f.planted ? f.A.clone() : null), ev0 = b.events.length; b.step(dt)
  const slip = b.feet.map((f, k) => f.planted && A0[k] && A0[k].distanceTo(f.A) < 1e-9 ? b.wp[f.ankle].distanceTo(f.heel > 0 ? f.Aeff : f.A) : 0)
  const m = b.measure(), dT = b.T.distanceTo(prevT); prevT.copy(b.T)
  console.log(i, b.state, 'T', b.T.toArray().map(v => v.toFixed(2)).join(' '), 'dT', (dT * 100).toFixed(1), 'slip', slip.map(v => (v * 1000).toFixed(0)).join('/'), 'minY', (m.minY * 1000).toFixed(0), 'pl', b.feet.map(f => f.planted ? 1 : f.step ? 's' : 0).join(''), 'A', b.feet.map(f => f.A.x.toFixed(2) + ',' + f.A.z.toFixed(2)).join(' '), 'e', (b.braceE || 0).toFixed(2), b.events.slice(ev0).join(','), b.fallWhy || '')
}
