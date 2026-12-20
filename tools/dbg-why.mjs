// node tools/dbg-why.mjs id angDeg dist : 1回引いて、転ぶまでの経過（骨盤・脚の届かなさ・傾き・押し）を出す
import { Body, N } from '../js/body.js?v=4'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60
const [id, angD, dist] = [process.argv[2], +process.argv[3], +process.argv[4]]
const b = new Body(); b.reset(true); for (let i = 0; i < 30; i++) b.step(dt)
b.grab(id); const t0 = b.tasks.get(id).target.clone(), ang = angD * Math.PI / 180
const goal = t0.clone().add(new V(Math.cos(ang) * dist, Math.sin(ang) * dist, 0)), n = Math.ceil(dist / 1.2 / dt)
const TILT = () => { const c = b.wp[N.chest], p = b.wp[N.pelvis]; return Math.atan2(Math.hypot(c.x - p.x, c.z - p.z), c.y - p.y) * 180 / Math.PI }
for (let i = 0; i < n + 90; i++) {
  b.drag(id, t0.clone().lerp(goal, Math.min(1, i / n))); const ev0 = b.events.length; b.step(dt)
  const ev = b.events.slice(ev0).join(',')
  if (i % 4 === 0 || ev || b.state !== 'stand') console.log(i, b.state, 'T', b.T.toArray().map(v => v.toFixed(2)).join(' '), 'tilt', TILT().toFixed(0), 'out', (b.balOut * 100).toFixed(1), 'legErr', b.feet.map(f => (f.legErr * 100 || 0).toFixed(1)).join('/'), 'pl', b.feet.map(f => f.planted ? 1 : 0).join(''), 'A', b.feet.map(f => f.A.x.toFixed(2) + ',' + f.A.z.toFixed(2)).join(' '), ev, b.fallWhy || '', 'sh', b.shuffles || 0, 'roll', ((b.wp[N.hipR].y - b.wp[N.hipL].y) * 100).toFixed(1), 'kn', b.measure().kneeR.toFixed(0) + '/' + b.measure().kneeL.toFixed(0), 'brace', b.braces || 0)
  if (b.state !== 'stand') break
}
