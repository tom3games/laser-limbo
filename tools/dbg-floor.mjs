import { Body, N, NODES } from '../js/body.js'
import * as THREE from 'three'
const b = new Body(), V = THREE.Vector3
const node = id => ({ head: N.head, hips: N.pelvis, handR: N.handR })[id]
const pull = (id, d, n = 120) => { const g = b.wp[node(id)].clone().add(new V(...d)); b.grab(id); b.drag(id, g); for (let i = 0; i < n; i++) b.step(1/60); const m = b.measure(); b.release(id); return m }
let m = pull('head', [0, -1.6, 1.5])
const low = NODES.map((nd, i) => [nd.name, b.wp[i].y.toFixed(3)]).filter(x => x[1] < 0.12); console.log('head pull low points', low.join(' '), 'minY', m.minY.toFixed(3))
b.reset(true); m = pull('hips', [0, -0.25, 0]); console.log('squat', JSON.stringify({ knee: m.kneeR.toFixed(1), heel: m.heel.map(v => v.toFixed(1)), com: m.com, margin: m.comMargin.toFixed(3), sup: b.support.map(p => p.map(v => v.toFixed(2)).join(',')).join(' ') }))
b.reset(true); pull('head', [0, -1.6, 1.5]); const f = b.feet[0]
const P = v => v.toArray().map(x => x.toFixed(3)).join(',')
console.log('pelvis', P(b.T), 'hip', P(b.wp[f.hip]), 'knee', P(b.wp[f.knee]), 'ankle', P(b.wp[f.ankle]), 'Aeff', P(f.Aeff), 'toeT', P(f.toe), 'toeW', P(b.wp[f.toeN]), 'heel', (f.heel*180/Math.PI).toFixed(1), 'kneeAng', b.measure().kneeR.toFixed(1), JSON.stringify(b.measure().ang.ankleR), JSON.stringify(b.measure().ang.hipR))
