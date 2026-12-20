import { Body } from '../js/body.js'
import * as THREE from 'three'
const b = new Body(), V = THREE.Vector3
const pull = (id, d) => { const n = { head: 9, footR: 0 }; const node = id === 'head' ? 6 : b.feet[0].ankle; const g = b.wp[node].clone().add(new V(...d)); b.grab(id); b.drag(id, g); for (let i = 0; i < 100; i++) b.step(1/60); b.release(id); b.step(1/60); b.step(1/60) }
pull('head', [0, -0.12, 0.3]); pull('footR', [0.1, 0.3, -0.25])
console.log('before', b.feet.map(f => f.planted), [...b.tasks.keys()])
b.reset(false)
for (let i = 0; i < 200; i++) { b.step(1/60); if (i % 20 === 0) console.log(i, b.feet[0].planted, JSON.stringify(b.feet[0].step && { t: b.feet[0].step.t.toFixed(2) }), b.wp[b.feet[0].ankle].toArray().map(v => v.toFixed(3)).join(','), b.resetSteps && b.resetSteps.length) }
