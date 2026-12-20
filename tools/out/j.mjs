import { Body, N, NODES } from '../../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, b = new Body(), [part, deg, from, to] = process.argv.slice(2), ang = deg * Math.PI / 180, nd = part === 'head' ? N.head : N.chest
b.grab(part); b.drag(part, b.wp[nd].clone().add(new V(Math.sin(ang) * 1.2, -0.6, Math.cos(ang) * 1.2)))
for (let i = 0; i < +to; i++) { if (b.state !== 'stand' && b.tasks.get(part)) b.release(part); b.step(1/60); if (i >= +from) { let mn=9,nm=''; for (let k=0;k<b.n;k++) if (b.wp[k].y<mn){mn=b.wp[k].y;nm=NODES[k].name} console.log(i, b.state, 'T', b.T.toArray().map(v=>v.toFixed(2)).join(','), 'TD', b.TD.toArray().map(v=>v.toFixed(2)).join(','), 'low', nm, mn.toFixed(2), 'pl', b.feet.map(f=>f.planted?1:0).join(''), 'A', b.feet.map(f=>f.A.x.toFixed(2)+','+f.A.z.toFixed(2)).join('|'), 'step', b.feet.map(f=>f.step?f.step.goal.z.toFixed(2):'-').join('|')) } }
