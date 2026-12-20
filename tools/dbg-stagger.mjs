// node tools/dbg-stagger.mjs [noLand] [noCan] [noOut] : verify の「よろけ: 軸足は滑らない」を node で再現
import { Body, N, BAL } from '../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60, args = process.argv.slice(2)
if (args.includes('noLand')) Body.prototype.landTouchingFeet = function () { return false }
if (args.includes('noCan')) Body.prototype.canPlant = function () { return true }
if (args.includes('noOut')) BAL.pelvisOut = 99
const b = new Body(); b.reset(true); b.step(dt)
const a0 = b.feet.map(f => f.A.clone()); b.grab('chest'); b.drag('chest', b.wp[N.chest].clone().add(new V(0, -0.05, -0.42)))
let slipMax = 0, at = -1
for (let i = 0; i < 120; i++) { b.step(dt); if (i === 50) b.release('chest')
  for (let k = 0; k < 2; k++) if (b.feet[k].planted && b.feet[k].A.distanceTo(a0[k]) < 1e-6) { const s = b.wp[b.feet[k].ankle].distanceTo(a0[k]); if (s > slipMax) { slipMax = s; at = i + ':' + k } }
  if (process.env.V) console.log(i, b.state, b.feet.map(f => (f.planted ? 'P' : f.step ? 'S' : '-') + ' heel' + (f.heel * 57.3).toFixed(0) + ' d' + (b.wp[f.ankle].distanceTo(f.heel > 0 ? f.Aeff : f.A) * 1000).toFixed(1)).join(' | '), 'legFail', (b.legFail * 1000).toFixed(1), 'T', b.T.toArray().map(v => v.toFixed(3)).join(','))
}
console.log(args.join(',') || 'all', { staggers: b.staggers, state: b.state, slipMm: +(slipMax * 1000).toFixed(2), at, planted: b.feet.map(f => f.planted) })
