import { Body, N, NODES } from '../../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, b = new Body(); const g = b.wp[N.handR].clone().add(new V(2, 2, -2)); b.grab('handR'); b.drag('handR', g)
let w = 9, info = ''
for (let i = 0; i < 120; i++) { b.step(1/60); const m = b.measure(); if (m.minY < w) { w = m.minY; let mn=9,nm=''; for (let k=0;k<b.n;k++) if (b.wp[k].y<mn){mn=b.wp[k].y;nm=NODES[k].name} info = i + ' ' + b.state + ' ' + nm + ' ' + mn.toFixed(3) + ' T ' + b.T.toArray().map(v=>v.toFixed(2)) + ' hand ' + b.wp[N.handR].toArray().map(v=>v.toFixed(2)) } }
console.log(w.toFixed(3), info)
