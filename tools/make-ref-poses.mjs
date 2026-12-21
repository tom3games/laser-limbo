// node tools/make-ref-poses.mjs : 「逃げ道」の候補になる代表姿勢を本物の Body で作り、js/ref-poses.js に書き出す（2026-12-21 姿勢で決めるレーザー）
// 頭はつかめない（2026-12-20）ので、patterns.mjs の姿勢の head は chest に置き換える（同じ向き・量は 0.8 倍）。
// 書き出す物: 各姿勢のカプセル（体の当たり判定 NC×6。道すじ違いの形も）・作るのにかかる秒の目安（指 1.2m/s＋つかみ直し 0.35 秒／段）・
//             一度に1本の指で作れるか（PC でも作れる: 指示書18章）・足を動かすか。左右反転も別の姿勢として入れる
import { writeFileSync } from 'node:fs'
import { POSES } from './patterns.mjs'
import { NC, COLLIDERS } from '../js/laser-core.js'

const EXTRA = { // patterns.mjs に無い、よけ方の型（私の案）
  crouchArmsUp: [[['hips', 0, -0.3, 0]], [['handR', 0, 0.9, 0.05], ['handL', 0, 0.9, 0.05]]],
  leanBackDeep: [[['chest', 0, -0.2, 0.36]]],
  chestDown: [[['chest', 0, -0.35, -0.12]]],
  handRout: [[['handR', 0.35, 0.35, 0]]],
  stepLarms: [[['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['hips', -0.3, 0, 0], ['handR', -0.25, 0.45, -0.2]]],
  // 大きく横へ逃げる（2歩ずつ）: かがんだまま止まっている体を狙う線は、立った体の幅にも掛かるので横へ出るしか無い
  stepL2: [[['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['hips', -0.6, 0, 0]]],
  stepL2lean: [[['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['hips', -0.6, 0, 0], ['chest', -0.25, -0.08, 0]]],
  stepL2crouch: [[['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['hips', -0.6, -0.3, 0]]],
}
const toChest = st => st.map(stage => stage.map(([id, dx, dy, dz]) => id === 'head' ? ['chest', dx * 0.8, dy * 0.8, dz * 0.8] : [id, dx, dy, dz]))
const all = { ...Object.fromEntries(Object.entries(POSES).map(([k, st]) => [k, toChest(st)])), ...EXTRA }
// 片足を上げたまま保つ姿勢は逃げ道にしない（離すと足が下りる・踏み出しで崩れる。検査の bot でも作れなかった: 2026-12-21）
delete all.liftR; delete all.liftLean
// 足を踏み出す姿勢（feet: true）は最後の手段だけに使う（laser-core.js planGroup）: 踏み出した後に姿勢リセットすると足が戻りきらず（18cm）、
// そこから作る姿勢が代表姿勢と合わなくなる（bot で 10cm 当たった）。ふだんは足を動かさずに抜けられる線だけを出す

// 姿勢はブラウザの中（ゲームと同じ three・同じ Body）で作る。node の three は版が違い、同じ指の動きでも 6cm ほど違う姿勢になった（tools/dbg-repro.mjs）
// 道すじ違い: 別の姿勢から姿勢リセット（約1秒）→ 同じ指の動き、で作り直し、2cm を超えて違う形を全部持つ。逃げ道に数えるのは全部の形が抜けられる時だけ。12cm を超えて変わる姿勢は当てにならないので使わない（bot で再現できなかった）
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const sw = h => h.replace(/R$/, '_').replace(/L$/, 'R').replace(/_$/, 'L')
const mirrorStages = st => st.map(stage => stage.map(([h, dx, dy, dz]) => [sw(h), -dx, dy, dz]))
const STARTS = [all.crouchDeep, all.leanL, mirrorStages(all.leanL), all.leanBack, all.armsUp, all.chestDown, all.crouchFold] // 横へ踏み出した後のリセットは足が戻りきらず（18cm ずれる）、そこからしゃがむと転ぶので、ここには入れない（body.js の課題・PROGRESS に記録）
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8878
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 600))
const br = await chromium.launch({ ...MUTE_LAUNCH, args: [...MUTE_LAUNCH.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); await muteContext(ctx)
const page = await ctx.newPage(); await page.goto(`http://localhost:${PORT}/?lang=ja`); await page.waitForFunction(() => window.__llReady, null, { timeout: 60000 })
const res = await page.evaluate(async ([all, STARTS]) => {
  LL.pause(true)
  const { Body } = await import('./js/body.js?v=6'); const C = await import('./js/laser-core.js?v=4'); const V = LL.THREE.Vector3, dt = 1 / 60, NC = C.NC
  const applyStages = (b, stages) => {
    for (const st of stages) {
      const gs = st.map(([id, dx, dy, dz]) => { b.grab(id); const t = b.tasks.get(id); return [id, t.target.clone().add(new V(dx, dy, dz))] })
      const far = Math.max(...gs.map(([id, g]) => g.distanceTo(b.tasks.get(id).target))), n = Math.ceil(far / 1.2 / dt) + 45, st0 = gs.map(([id]) => b.tasks.get(id).target.clone())
      for (let i = 0; i < n; i++) { const u = Math.min(1, i * dt * 1.2 / Math.max(far, 1e-3)); gs.forEach(([id, g], j) => b.drag(id, st0[j].clone().lerp(g, u))); b.step(dt) }
      for (const [id] of gs) b.release(id); for (let i = 0; i < 20; i++) b.step(dt)
    }
    for (let i = 0; i < 40; i++) b.step(dt)
  }
  const make = st => { const b = new Body(); b.reset(true); for (let i = 0; i < 30; i++) b.step(dt); applyStages(b, st); return b }
  const capErr = (a, c) => { let m = 0; for (let i = 0; i < a.length; i++) { const j = i % 6; if (j === 2 || j === 5) continue; m = Math.max(m, Math.abs(a[i] - c[i])) } return m }
  const out = {}
  for (const [id, st] of Object.entries(all)) {
    const b0 = make(st); if (b0.state !== 'stand') { out[id] = { bad: b0.state }; continue }
    const base = Array.from(C.capsulesOf(b0.wp, b0.wq)), variants = [base]; let err = 0, bad = ''
    for (const s0 of STARTS) {
      const b = make(s0); b.reset(false); for (let i = 0; i < 100; i++) b.step(dt) // リセットが終わるまで（足を踏み直すと 1.57 秒）
      const ax = b.footMid(0); applyStages(b, st)
      if (b.state !== 'stand') { bad = '倒れる'; break }
      const c = Array.from(C.capsulesOf(b.wp, b.wq)); for (let i = 0; i < NC; i++) { c[i * 6] -= ax; c[i * 6 + 3] -= ax }
      err = Math.max(err, capErr(c, base)); if (variants.every(v => capErr(c, v) > 0.02)) variants.push(c)
    }
    out[id] = { bad, err, variants }
  }
  return out
}, [all, STARTS])
await br.close(); server.kill()
const r3 = c => c.map(v => +v.toFixed(3))
const mirrorCaps = c => { const m = c.slice(); for (let i = 0; i < NC; i++) { m[i * 6] = +(-m[i * 6]).toFixed(3); m[i * 6 + 3] = +(-m[i * 6 + 3]).toFixed(3) } return m }
const out = [], dropped = []
for (const [id, st] of Object.entries(all)) {
  const r = res[id]
  if (process.env.V) console.log('  道すじ', id.padEnd(16), r.variants ? `最大のずれ ${(r.err * 100).toFixed(0)}cm 形 ${r.variants.length}` : '', r.bad || '')
  if (r.bad || r.err > 0.12) { dropped.push(`${id}:${r.bad || (r.err * 100).toFixed(0) + 'cm'}`); continue }
  let move = 0
  // PC でも作れる秒: 指1本で1か所ずつ（離しても姿勢は残る: 指示書19章）。1か所 = 距離/1.2m/s ＋ つかみ直し 0.35 秒
  for (const stage of st) for (const [, dx, dy, dz] of stage) move += Math.hypot(dx, dy, dz) / 1.2 + 0.35
  const simple = st.every(stage => stage.length === 1)
  const feet = st.some(stage => stage.some(([h]) => h.startsWith('foot') || h.startsWith('knee')))
  const variants = r.variants.map(r3)
  // 検査の bot が同じ姿勢を作るための指の動き（立った姿勢から: [[[つかむ所, dx, dy, dz], ...同時], ...順に]）
  out.push({ id, move: +move.toFixed(2), simple, feet, caps: variants, stages: st })
  if (id !== 'stand') out.push({ id: id + '~', move: +move.toFixed(2), simple, feet, caps: variants.map(mirrorCaps), stages: mirrorStages(st) })
}
// カプセルの数字は mm の Int16 を base64 にして小さくする（読み込む側は laser-core.js の REF）
const pack = c => Buffer.from(Int16Array.from(c, v => Math.round(v * 1000)).buffer).toString('base64')
const packed = out.map(p => ({ ...p, caps: p.caps.map(pack) }))
const body = `// 自動生成: node tools/make-ref-poses.mjs（手で直さない）。逃げ道の候補の姿勢（本物の Body で作ったカプセル NC×6・mm の Int16 を base64）
export const REF_POSES = ${JSON.stringify(packed)}
`
writeFileSync(new URL('../js/ref-poses.js', import.meta.url), body)
console.log('姿勢', out.length, '（左右込み）', '形', out.reduce((n, p) => n + p.caps.length, 0), '外した', dropped.join(' ') || 'なし')
for (const p of out.filter(p => !p.id.endsWith('~'))) {
  let top = -1, lo = 9, hi = -9
  for (let i = 0; i < NC; i++) { const r = COLLIDERS[i].r, c = p.caps[0]; top = Math.max(top, c[i * 6 + 1] + r, c[i * 6 + 4] + r); lo = Math.min(lo, c[i * 6] - r, c[i * 6 + 3] - r); hi = Math.max(hi, c[i * 6] + r, c[i * 6 + 3] + r) }
  console.log(' ', p.id.padEnd(16), `上端 ${top.toFixed(2)} 左右 ${lo.toFixed(2)}〜${hi.toFixed(2)} 作る ${p.move}秒 ${p.simple ? '指1本' : '指2本+'}${p.feet ? ' 足' : ''}`)
}
