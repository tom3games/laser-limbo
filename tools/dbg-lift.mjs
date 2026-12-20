import { Body, N } from '../js/body.js'
import * as THREE from 'three'
const b = new Body(), V = THREE.Vector3
const node = id => ({ head: N.head, hips: N.pelvis, handR: N.handR, footR: N.ankleR })[id]
const pull = (id, d, n = 100) => { const g = b.wp[node(id)].clone().add(new V(...d)); b.grab(id); b.drag(id, g); for (let i = 0; i < n; i++) { b.step(1/60); if (id === 'footR' && i % 10 === 0) console.log(i, b.feet[0].planted, b.wp[N.ankleR].y.toFixed(3), b.tasks.get('footR').target.y.toFixed(3)) } const m = b.measure(); b.release(id); b.step(1/60); b.step(1/60); return m }
pull('footR', [0.05, 0.30, -0.15], 40)
