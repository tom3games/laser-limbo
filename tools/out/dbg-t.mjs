import { Body, N } from '../js/body_t.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60
const b = new Body(); b.mode = process.argv[2] || 'pd'
const id = process.argv[3] || 'chest', d = JSON.parse(process.argv[4] || '[0,-0.05,-0.32]')
const nd = { head: N.head, chest: N.chest, hips: N.pelvis, handR: N.handR }[id]
const g = b.wp[nd].clone().add(new V(...d)); b.grab(id); b.drag(id, g)
for (let i = 0; i < 150; i++) { b.step(dt); if (i % (+process.env.EV || 6) === 0 && i < (+process.env.MAXI || 999)) console.log(i, b.state, 'out', b.balOut.toFixed(3), 'P', b.balP.map(v => v.toFixed(2)).join(','), 'com', b.com.x.toFixed(2), b.com.z.toFixed(2), 'gap', (b.tasks.get(id)?.target.distanceTo(b.wpD[nd]).toFixed(2)), 'nan', b.nanCount, 'stepT', b.feet.map(f=>f.step?f.step.t.toFixed(2)+':'+f.step.goal.toArray().map(v=>v.toFixed(2))+' a:'+b.wp[f.ankle].toArray().map(v=>v.toFixed(2)):'-').join('|'), 'pl', b.feet.map(f => f.planted ? 1 : 0).join(''), 'st', b.staggers, 'chestY', b.wp[N.chest].y.toFixed(2), 'T', b.T.toArray().map(v => v.toFixed(2)).join(',')) }
