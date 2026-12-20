import { Body, N, NODES } from '../../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1/60, b = new Body(); b.mode = process.argv[2]||'pd'
const g = b.wp[N.head].clone().add(new V(0, -1.0, 1.4)); b.grab('head'); b.drag('head', g)
let low = () => { let mn = 9, nm = ''; for (let i = 0; i < b.n; i++) if (b.wp[i].y < mn) { mn = b.wp[i].y; nm = NODES[i].name } return nm + ':' + mn.toFixed(3) }
let worst = 9, wn=''
for (let i = 0; i < 300; i++) { b.step(dt); if (b.state !== 'stand' && b.tasks.get('head')) b.release('head'); const m = b.measure(); if (m.minY < worst) { worst = m.minY; wn = i + ' ' + b.state + ' ' + low() } }
console.log('worst', worst.toFixed(3), wn)
const h0 = b.wp[N.handR].clone(), hg = b.wp[N.shR].clone().add(new V(0.05, 0.45, 0)); b.grab('handR'); b.drag('handR', hg)
for (let i = 0; i < 60; i++) { b.step(dt); if (i % 6 == 0) console.log(i, 'hand', b.wp[N.handR].toArray().map(v=>v.toFixed(2)).join(','), 'D', b.wpD[N.handR].toArray().map(v=>v.toFixed(2)).join(','), 'tgt', b.tasks.get('handR').target.toArray().map(v=>v.toFixed(2)).join(','), 'T', b.T.toArray().map(v=>v.toFixed(2)).join(','), 'TD', b.TD.toArray().map(v=>v.toFixed(2)).join(',')) }
