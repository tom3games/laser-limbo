import { Body, N, NODES } from '../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60, b = new Body()
const g = b.wp[N.head].clone().add(new V(0, -1.0, 1.4)); b.grab('head'); b.drag('head', g)
const low = () => { let mn = 9, nm = ''; for (let i = 0; i < b.n; i++) if (b.wp[i].y < mn) { mn = b.wp[i].y; nm = NODES[i].name } return nm + ':' + mn.toFixed(2) }
const ev = +(process.env.EV || 6), up = +(process.env.UP || 9999)
for (let i = 0; i < 420; i++) {
  if (i === up) b.getUp()
  b.step(dt); if (b.state !== 'stand' && b.tasks.get('head')) b.release('head')
  if (i % ev === 0) console.log(i, b.state, 'T', b.T.toArray().map(v => v.toFixed(2)).join(','), 'vT', b.vT.length().toFixed(2), 'chest', b.wp[N.chest].toArray().map(v => v.toFixed(2)).join(','), 'low', low(), 'hands', b.wp[N.handR].y.toFixed(2), b.wp[N.handL].y.toFixed(2), 'pl', b.feet.map(f => f.planted ? 1 : 0).join(''), 'knee', b.measure().kneeR.toFixed(0), 'th', b.fall ? b.fall.th.toFixed(2) : '-')
}
