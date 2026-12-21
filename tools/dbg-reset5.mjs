import { POSES, makePose } from './patterns.mjs'
const b = makePose(POSES[process.argv[2]||'stepL']).b
b.reset(false)
for (let f=1;f<=130;f++){ b.step(1/60); if(f>=84&&f%3==0) console.log(f, b.feet.map(q=>`s${q.side} A${q.A.x.toFixed(2)} ank${b.wp[q.ankle].x.toFixed(2)} ${q.planted?'P':'-'}${q.step?'S':''}`).join(' | '), 'rs',b.resetSteps&&b.resetSteps.length,b.resetLeft,b.resetStepping,b.state, 'com',b.com.x.toFixed(2),'sup',b.supportC[0].toFixed(2)) }
