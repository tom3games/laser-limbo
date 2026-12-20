import { Body, N } from '../../js/body.js'
const dt=1/60, b = new Body(); b.mode = process.argv[2]||'pd'; b.grab('hips'); const g = b.wp[N.pelvis].clone()
for (let i = 0; i < 60; i++) { if (i<12) { g.x -= 1.2 * dt; b.drag('hips', g) } b.step(dt); if (i%3==0) console.log(i, 'pel', b.T.x.toFixed(3), 'handL', b.wp[N.handL].x.toFixed(3), 'handR', b.wp[N.handR].x.toFixed(3), b.state, b.staggers, 'pl', b.feet.map(f=>f.planted?1:0).join(''), b.balOut.toFixed(2)) }
