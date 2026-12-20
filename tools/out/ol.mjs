import { Body, N } from '../../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1/60, b = new Body()
const f = b.wp[N.ankleR].clone().add(new V(0.05, 0.3, -0.15)); b.grab('footR'); b.drag('footR', f); for (let i = 0; i < 60; i++) b.step(dt)
const g = b.wp[N.head].clone().add(new V(...JSON.parse(process.argv[2] || '[0.7,-0.3,0]'))); b.grab('head'); b.drag('head', g)
for (let i = 0; i < 150; i++) { b.step(dt); if (i % 10 == 0) console.log(i, b.state, 'out', b.balOut.toFixed(3), 'fallT', b.fallT.toFixed(2), 'P', b.balP.map(v=>v.toFixed(2)).join(','), 'com', b.com.x.toFixed(2), b.com.z.toFixed(2), 'gap', b.tasks.get('head').target.distanceTo(b.wpD[N.head]).toFixed(2), 'head', b.wp[N.head].toArray().map(v=>v.toFixed(2)).join(','), 'pl', b.feet.map(f=>f.planted?1:0).join('')) }
