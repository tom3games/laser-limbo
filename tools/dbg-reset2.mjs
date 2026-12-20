// node tools/dbg-reset2.mjs : 姿勢リセット・起き上がりの骨盤の跳び・足の踏み直し先を測る（2026-12-20 転びにくくする直し）
import { Body, N, HANDLES } from '../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60
const pos = (b, id) => b.wp[HANDLES.find(h => h.id === id).node].clone()
const pull = (b, id, d, fr = 100) => { const g = pos(b, id).add(new V(...d)); b.grab(id); b.drag(id, g); for (let i = 0; i < fr; i++) b.step(dt); b.release(id); b.step(dt); b.step(dt) }
let b = new Body(); for (let i = 0; i < 30; i++) b.step(dt)
pull(b, 'head', [0, -0.12, 0.3]); pull(b, 'footR', [0.1, 0.3, -0.25])
b.reset(false); let log = []
for (let i = 0; i < 183; i++) { const ev0 = b.events.length, sh0 = b.shuffles || 0; b.step(dt); const ev = b.events.slice(ev0).join(','); if (ev || (b.shuffles || 0) !== sh0) log.push(i + ' ' + ev + ' sh' + (b.shuffles || 0) + ' A ' + b.feet.map(f => f.planted ? f.A.x.toFixed(3) + ',' + f.A.z.toFixed(3) : '-').join(' ')) }
console.log('reset', log.slice(0, 12).join('\n'), '\nfootR', b.wp[N.ankleR].toArray().map(v => v.toFixed(3)).join(' '))
// 起き上がり
b = new Body(); for (let i = 0; i < 30; i++) b.step(dt)
b.startFall(0, 1); for (let i = 0; i < 300 && b.state !== 'down'; i++) b.step(dt); for (let i = 0; i < 60; i++) b.step(dt)
b.getUp(); let prev = b.T.clone(), mx = 0, at = ''
for (let i = 0; i < 200; i++) { const s0 = b.state, ev0 = b.events.length; b.step(dt); const d = b.T.distanceTo(prev); if (d > mx) { mx = d; at = i + ':' + s0 + '>' + b.state + ' ' + b.events.slice(ev0).join(',') + ' T ' + b.T.toArray().map(v => v.toFixed(3)).join(' ') } prev.copy(b.T) }
console.log('rise max pelvis/frame', (mx * 100).toFixed(2) + 'cm', at)
