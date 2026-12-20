// node tools/dbg-sweep.mjs head|chest deg : sweep の1場面をコマごとに（骨盤の移動 > 3cm・床に入った・跳ねのコマだけ表示）
import { Body, N, NODES } from '../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60, part = process.argv[2] || 'chest', a = +(process.argv[3] || 0) * Math.PI / 180
const b = new Body(), nd = part === 'head' ? N.head : N.chest
b.grab(part); b.drag(part, b.wp[nd].clone().add(new V(Math.sin(a) * 1.2, -0.6, Math.cos(a) * 1.2)))
let prev = b.T.clone(), prevY = b.wp[N.chest].y, ps = ''
for (let i = 0; i < 600; i++) {
  if (b.state !== 'stand' && b.tasks.get(part)) b.release(part)
  if (i === 300) b.getUp()
  b.step(dt)
  const m = b.measure(), dT = b.T.distanceTo(prev), cy = b.wp[N.chest].y; let mn = 9, nm = ''; for (let k = 0; k < b.n; k++) if (b.wp[k].y < mn) { mn = b.wp[k].y; nm = NODES[k].name }
  const st = b.state + b.feet.map(f => f.planted ? 'P' : f.step ? 'S' : '-').join('')
  if (dT > 0.03 || m.minY < -0.002 || (b.state === 'down' && cy - prevY > 0.005) || st !== ps || process.env.ALL) console.log(i, st, 'dT', (dT * 100).toFixed(1), 'minY', (m.minY * 1000).toFixed(1), nm, 'chestY', cy.toFixed(3), 'T', b.T.toArray().map(v => v.toFixed(3)).join(','), 'legFail', ((b.legFail || 0) * 100).toFixed(1))
  ps = st; prev.copy(b.T); prevY = cy
}
