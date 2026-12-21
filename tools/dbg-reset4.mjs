import { POSES, makePose } from './patterns.mjs'
const b = makePose(POSES[process.argv[2]||'stepL']).b
const p=()=>b.feet.map(f=>`${f.side>0?'R':'L'}(${b.wp[f.ankle].x.toFixed(2)},${b.wp[f.ankle].y.toFixed(2)}${f.planted?'':' air'}${f.step?' g'+f.step.goal.x.toFixed(2):''})`).join(' ')
console.log('before',p()); b.reset(false)
for (let f=1;f<=Number(process.argv[3]||240);f++){ b.step(1/60); if(f%12==0) console.log(f, p(), 'rs',b.resetSteps?.length, 'T',b.resetT.toFixed(2), 'pel',b.T.x.toFixed(2),b.state) }
console.log(b.feet.map(f=>[f.side,f.A.x,f.A.z,f.planted]))
