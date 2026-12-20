// node tools/tune.mjs : 体の解き方を数字で見る（ブラウザなし）
import { Body, N } from '../js/body.js'
import * as THREE from 'three'
const b = new Body(); const dt = 1 / 60
const f = (o) => JSON.stringify(o, (k, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v)
const pick = m => ({ spine: m.spineExt, neck: m.neckX, kR: m.kneeR, kL: m.kneeL, shR: m.shR, shL: m.shL, pel: m.pelvis, com: m.com, in: m.comInside, head: m.head, viol: m.maxViol, worst: m.worst, len: m.lenErr, minY: m.minY })
const m0 = b.measure(); console.log('rest', f(pick(m0)), 'ankles', f(m0.ankles))
const run = (n) => { const t0 = performance.now(); for (let i = 0; i < n; i++) b.step(dt); return (performance.now() - t0) / n }
const scen = process.argv[2] || 'headback'
const D = { headback: ['head', [0, -0.12, 0.30]], headfwd: ['head', [0, -0.25, -0.30]], headside: ['head', [0.30, -0.05, 0]], hipsdown: ['hips', [0, -0.30, 0]], hipsback: ['hips', [0, -0.15, 0.20]], handR: ['handR', [0.5, 0.6, -0.3]], footR: ['footR', [0.1, 0.35, -0.2]], kneeR: ['kneeR', [0, 0.3, -0.2]], handsUp: ['handR', [0, 1.1, 0]] }[scen]
const id = D[0], start = b.wp[b.tasks.get?.(id)?.node ?? N[{ head: 'head', hips: 'pelvis', handR: 'handR', footR: 'ankleR', kneeR: 'kneeR' }[id]]].clone()
b.grab(id); const goal = start.clone().add(new THREE.Vector3(...D[1])); b.drag(id, goal)
const ms = run(90)
const m1 = b.measure(); console.log(scen, f(pick(m1)), 'err', f(b.wp[b.tasks.get(id).node].distanceTo(goal)), 'ms/step', ms.toFixed(2))
console.log('slip', f(m1.ankles.map((a, i) => Math.hypot(a[0] - m0.ankles[i][0], a[1] - m0.ankles[i][1], a[2] - m0.ankles[i][2]))), 'planted', m1.planted)
b.release(id); run(120); const m2 = b.measure(); console.log('after release 2s', f(pick(m2)))
const held = b.wp[b.tasks.get(id)?.node ?? 0]; console.log('retained', f(new THREE.Vector3(...m2.head).sub(new THREE.Vector3(...m0.head)).length() / new THREE.Vector3(...m1.head).sub(new THREE.Vector3(...m0.head)).length()))
b.reset(false); run(150); console.log('after reset', f(pick(b.measure())))
