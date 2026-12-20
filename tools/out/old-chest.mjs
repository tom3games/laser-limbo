import { Body, N } from './body_old.js'
import * as THREE from 'three'
const b = new Body(), dt=1/60; const g = b.wp[N.chest].clone().add(new THREE.Vector3(0,-0.1,-0.6)); b.grab('chest'); b.drag('chest', g)
for (let i=0;i<30;i++){ b.step(dt); if(i%3==0) console.log(i, b.T.toArray().map(v=>v.toFixed(3)).join(','), b.com.z.toFixed(3), b.comInside, b.tasks.get('chest').target.z.toFixed(2)) }
