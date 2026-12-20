globalThis.DBG=1
import { Body, N } from '../../js/body_t.js'
import * as THREE from 'three'
for (const mode of ['ik','pd']) { const b = new Body(); b.mode = mode; const g = b.wp[N.chest].clone().add(new THREE.Vector3(0,-0.1,-0.6)); b.grab('chest'); b.drag('chest', g)
for (let i=0;i<3;i++){ b.step(1/60); console.log(mode,i,'T',b.T.toArray().map(v=>v.toFixed(3)).join(','),'TD',b.TD.toArray().map(v=>v.toFixed(3)).join(','),'tgt',b.tasks.get('chest').target.z.toFixed(3),'chest',b.wp[N.chest].z.toFixed(3), 'ankR', b.wp[N.ankleR].toArray().map(v=>v.toFixed(3)).join(','), 'heel', b.feet[0].heel.toFixed(2)) } }
