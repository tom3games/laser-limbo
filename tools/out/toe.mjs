import { Body, N } from '../../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1/60, b = new Body()
const g = b.wp[N.head].clone().add(new V(0, -1.0, 1.4)); b.grab('head'); b.drag('head', g)
for (let i = 0; i < 62; i++) { b.step(dt); if (i>=44) { const f=b.feet[1]; console.log(i, b.state, 'pl', f.planted, 'step', f.step && f.step.t.toFixed(2), f.step&&f.step.bal, 'toeY', b.wp[N.toeL].y.toFixed(3), 'toeD', b.wpD[N.toeL].y.toFixed(3), 'heelY', b.wp[N.heelL].y.toFixed(3), 'ank', b.wp[N.ankleL].y.toFixed(3), 'heelAng', (f.heel*57.3).toFixed(0), 'yaw', (f.yaw*57.3).toFixed(0)) } }
