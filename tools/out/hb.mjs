import { Body, N } from '../../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1/60, b = new Body()
const g = b.wp[N.head].clone().add(new V(0,-0.12,0.30)); b.grab('head'); b.drag('head', g)
for (let i = 0; i < 10; i++) { b.step(dt); console.log(i, 'T', b.T.z.toFixed(3), 'TD', b.TD.z.toFixed(3), 'vT', b.vT.z.toFixed(2), 'com', b.com.z.toFixed(3), 'cv', b.comVel.z.toFixed(2), 'head', b.wp[N.head].z.toFixed(3), 'headD', b.wpD[N.head].z.toFixed(3), 'chest', b.wp[N.chest].z.toFixed(3), b.wpD[N.chest].z.toFixed(3), 'hand', b.wp[N.handR].z.toFixed(3), b.wpD[N.handR].z.toFixed(3)) }
