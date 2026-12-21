// node tools/dbg-checks.mjs : verify の体の検査のうち、転びにくくする直しで動いた所を node で（2026-12-20）
import { Body, N, HANDLES } from '../.wip/body-pub.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60
const fresh = () => { const b = new Body(); b.reset(true); b.step(dt); return b }
const pos = (b, id) => b.wp[HANDLES.find(h => h.id === id).node].clone()
const st = b => b.q.map(q => [q.x, q.y, q.z, q.w]).flat().concat(b.T.toArray())
{ // 矛盾した目標
  const b = fresh(); b.grab('handR'); b.drag('handR', new V(1.0, 1.2, -0.5)); b.grab('handL'); b.drag('handL', new V(-1.0, 0.3, 0.5)); b.grab('head'); b.drag('head', new V(0.3, 1.2, 0.4))
  for (let i = 0; i < 150; i++) b.step(dt)
  let prev = st(b), mx = 0, ev = []; for (let i = 0; i < 60; i++) { const e0 = b.events.length, s0 = b.shuffles || 0; b.step(dt); const s = st(b); for (let k = 0; k < s.length; k++) mx = Math.max(mx, Math.abs(s[k] - prev[k])); prev = s; if (b.events.length > e0 || (b.shuffles || 0) > s0) ev.push(i + ':' + b.events.slice(e0).join(',') + ((b.shuffles || 0) > s0 ? 'shuffle' : '')) }
  console.log('矛盾 maxDelta', mx.toExponential(2), '(< 2e-4)', b.state, ev.slice(0, 8).join(' '), 'legErr', b.feet.map(f => (f.legErr * 1000).toFixed(1)).join('/'))
}
{ // 起き上がりの段取り
  const b = fresh(); b.grab('head'); b.drag('head', pos(b, 'head').add(new V(0, -1.0, 1.4))); for (let i = 0; i < 240 && b.state !== 'down'; i++) { b.step(dt); if (b.state === 'fall' && b.tasks.get('head')) b.release('head') } for (let i = 0; i < 60; i++) b.step(dt)
  b.getUp(); let prev = b.T.clone(), mx = 0, at = ''
  for (let i = 0; i < 150; i++) { const s0 = b.state, e0 = b.events.length; b.step(dt); const d = b.T.distanceTo(prev); if (d > mx) { mx = d; at = i + ' ' + s0 + '>' + b.state + ' ' + b.events.slice(e0).join(',') } prev.copy(b.T) }
  console.log('起き上がり mx', (mx * 100).toFixed(2), 'cm (< 3)', at)
}
{ // 片足立ちで頭を横へ
  const b = fresh(); b.grab('footR'); b.drag('footR', pos(b, 'footR').add(new V(0.05, 0.3, -0.15))); for (let i = 0; i < 60; i++) b.step(dt); b.grab('head'); b.drag('head', pos(b, 'head').add(new V(0.7, -0.3, 0))); for (let i = 0; i < 150; i++) b.step(dt)
  console.log('片足立ち+頭横', b.state, b.fallWhy || '', 'balOut', (b.balOut * 100).toFixed(1))
}
