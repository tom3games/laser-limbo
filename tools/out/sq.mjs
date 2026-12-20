import { Body, N } from '../../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, b = new Body(), dt = 1/60
const pull = (id, d, n) => { const nd = { hips: N.pelvis }[id]; const g = b.wp[nd].clone().add(new V(...d)); b.grab(id); b.drag(id, g); for (let i = 0; i < n; i++) { b.step(dt); if (i % 5 == 0) console.log(id, i, b.state, 'out', b.balOut.toFixed(3), 'P', b.balP.map(v=>v.toFixed(3)).join(','), 'com', b.com.z.toFixed(3), 'cv', b.comVel.z.toFixed(2), 'sup', JSON.stringify(b.support.map(p=>p.map(v=>+v.toFixed(2)))), 'heel', (b.feet[0].heel*57.3).toFixed(0), 'gapz', (b.tasks.get(id).target.z - b.wpD[nd].z).toFixed(3), 'st', b.staggers) } b.release(id); b.step(dt); b.step(dt) }
pull('hips', [0, -0.25, 0], 100); pull('hips', [0, -0.15, 0], 100)
