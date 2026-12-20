import { Body, N, NODES } from '../../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, b = new Body(); const g = b.wp[N.head].clone().add(new V(0, -1.6, 1.5)); b.grab('head'); b.drag('head', g)
for (let i = 0; i < 120; i++) { b.step(1/60); const m = b.measure(); if (m.minY < -0.03) { let mn=9,nm=''; for (let k=0;k<b.n;k++) if (b.wp[k].y<mn){mn=b.wp[k].y;nm=NODES[k].name} console.log(i, b.state, m.minY.toFixed(3), nm, mn.toFixed(3), 'pl', m.planted, 'T', b.T.toArray().map(v=>v.toFixed(2))); } }
