// node tools/phase3.mjs [ik|pd] : Phase 3 の場面を数字で見る（ブラウザなし）。方式の比較にも使う
import { Body, N } from '../js/body.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60, mode = process.argv[2] || 'pd'
const mk = () => { const b = new Body(); b.mode = mode; return b }
const r2 = v => Math.round(v * 1000) / 1000
const node = { head: N.head, chest: N.chest, hips: N.pelvis, handR: N.handR, handL: N.handL, footR: N.ankleR, kneeR: N.kneeR }
const out = {}
// 1) 手を 1.5m/s で 0.3 秒横へ動かして止める: 指からの遅れ・行き過ぎ・収まるまで
{ const b = mk(); const p0 = b.wp[N.handR].clone(); b.grab('handR'); const g = p0.clone(); let lag = 0, mx = -9, t = 0, settle = 0
  for (let i = 0; i < 18; i++) { g.x += 1.5 * dt; b.drag('handR', g); b.step(dt) }
  lag = g.x - b.wp[N.handR].x
  const xs = []; for (let i = 0; i < 90; i++) { b.step(dt); xs.push(b.wp[N.handR].x) }
  const fin = xs[xs.length - 1]; mx = Math.max(...xs); for (let i = xs.length - 1; i >= 0; i--) if (Math.abs(xs[i] - fin) > 0.003) { settle = (i + 1) * dt; break }
  out.hand = { lagAtStopCm: r2(lag * 100), overshootCm: r2((mx - fin) * 100), settleS: r2(settle) } }
// 2) 手を動かしている途中で離す: 惰性で行き過ぎて、離した位置（保持の目標）へ戻る
{ const b = mk(); b.grab('handR'); const g = b.wp[N.handR].clone()
  for (let i = 0; i < 18; i++) { g.x += 1.5 * dt; b.drag('handR', g); b.step(dt) }
  b.release('handR'); const x0 = b.tasks.get('handR').target.x; const xs = []
  for (let i = 0; i < 90; i++) { b.step(dt); xs.push(b.wp[N.handR].x) }
  out.releaseHand = { pastReleaseCm: r2((Math.max(...xs) - x0) * 100), backToCm: r2((xs[xs.length - 1] - x0) * 100), peakAtS: r2((xs.indexOf(Math.max(...xs)) + 1) * dt) } }
// 2b) 腰を速く横へ動かして止める: 操作していない腕は遅れてついてくる（IK だけの時との差の最大）
{ const a = new Body(); a.mode = 'ik'; const b = mk(); for (const x of [a, b]) x.grab('hips'); const ga = a.wp[N.pelvis].clone(), gb = ga.clone(); let mx = 0, over = 0
  for (let i = 0; i < 90; i++) { if (i < 12) { ga.x -= 1.2 * dt; gb.x -= 1.2 * dt; a.drag('hips', ga); b.drag('hips', gb) } a.step(dt); b.step(dt); mx = Math.max(mx, a.wp[N.handL].distanceTo(b.wp[N.handL])) }
  out.freeArm = { maxLagVsIkCm: r2(mx * 100), finalDiffCm: r2(a.wp[N.handL].distanceTo(b.wp[N.handL]) * 100) } }
// 3) 矛盾した目標で振動しないか
{ const b = mk(); b.grab('handR'); b.drag('handR', new V(1, 1.2, -0.5)); b.grab('handL'); b.drag('handL', new V(-1, 0.3, 0.5)); b.grab('head'); b.drag('head', new V(0.3, 1.2, 0.4))
  for (let i = 0; i < 150; i++) b.step(dt); let mx = 0, prev = b.wp.map(p => p.clone())
  for (let i = 0; i < 60; i++) { b.step(dt); b.wp.forEach((p, k) => { mx = Math.max(mx, p.distanceTo(prev[k])); prev[k].copy(p) }) }
  out.conflict = { maxMovePerFrameMm: r2(mx * 1000), state: b.state, staggers: b.staggers } }
// 4) よろけ: 胸を前へ大きく押す → 1歩出て持ち直す（転ばない）
{ const b = mk(); const g = b.wp[N.chest].clone().add(new V(0, -0.05, -0.42)); b.grab('chest'); b.drag('chest', g); let first = -1
  const a0 = b.feet.map(f => f.A.clone())
  for (let i = 0; i < 120; i++) { b.step(dt); if (first < 0 && b.staggers) first = i; if (i === 50) b.release('chest') }
  out.stagger = { staggers: b.staggers, firstStepS: r2(first * dt), state: b.state, footMovedCm: b.feet.map((f, i) => r2(f.A.distanceTo(a0[i]) * 100)), err: r2(b.wp[N.chest].distanceTo(g)) } ; b.release('chest') }
// 5) 転倒: 頭を真後ろへ 1.5m 引き続ける → 転ぶ → 倒れた姿勢 → 腕をドラッグ → 起き上がり
{ const b = mk(); const g = b.wp[N.head].clone().add(new V(0, -1.0, 1.4)); b.grab('head'); b.drag('head', g); let tf = -1, td = -1, maxV = 0, minY = 9, bounce = 0, prevY = 9, viol = 0, len = 0
  for (let i = 0; i < 300; i++) { b.step(dt); if (tf < 0 && b.state === 'fall') tf = i; if (td < 0 && b.state === 'down') td = i; const m = b.measure(); minY = Math.min(minY, m.minY); viol = Math.max(viol, m.maxViol); len = Math.max(len, m.lenErr); const y = b.wp[N.chest].y; if (td >= 0 && y > prevY + 0.002) bounce = Math.max(bounce, y - prevY); prevY = y; if (tf >= 0 && b.tasks.get('head')) b.release('head') }
  const m = b.measure(); out.fall = { fallAtS: r2(tf * dt), downAtS: r2(td * dt), state: b.state, chestY: r2(b.wp[N.chest].y), pelvisY: r2(b.T.y), headY: r2(b.wp[N.head].y), minY: r2(minY), viol: r2(viol), len: len.toExponential(1), chestRiseAfterDownMm: r2(bounce * 1000), planted: m.planted, kneeR: r2(m.kneeR), staggers: b.staggers, hands: [r2(b.wp[N.handR].y), r2(b.wp[N.handL].y)] }
  // 倒れたまま右手をドラッグできる
  const h0 = b.wp[N.handR].clone(), hg = h0.clone().add(new V(0.2, 0.35, -0.1)); b.grab('handR'); b.drag('handR', hg); for (let i = 0; i < 60; i++) b.step(dt); b.release('handR')
  out.dragDown = { movedCm: r2(b.wp[N.handR].distanceTo(h0) * 100), errCm: r2(b.wp[N.handR].distanceTo(hg) * 100), state: b.state }
  // 起き上がり（ボタン）: 瞬間移動しない・立ち姿勢へ
  const p0 = b.T.clone(); b.getUp(); let maxStep = 0, prev = b.T.clone(), tUp = -1
  for (let i = 0; i < 360; i++) { b.step(dt); maxStep = Math.max(maxStep, b.T.distanceTo(prev)); prev.copy(b.T); if (tUp < 0 && b.state === 'stand') tUp = i }
  const m2 = b.measure(); out.rise = { standAtS: r2(tUp * dt), maxPelvisMovePerFrameCm: r2(maxStep * 100), pelvisY: r2(b.T.y), head: m2.head, planted: m2.planted, inside: m2.comInside, viol: r2(m2.maxViol), state: b.state } }
// 6) 片足立ちで頭を横へ大きく → 足は指で持っているので踏み出せず転ぶ
{ const b = mk(); const f = b.wp[N.ankleR].clone().add(new V(0.05, 0.3, -0.15)); b.grab('footR'); b.drag('footR', f); for (let i = 0; i < 60; i++) b.step(dt)
  b.grab('head'); b.drag('head', b.wp[N.head].clone().add(new V(0.7, -0.3, 0))); for (let i = 0; i < 150; i++) b.step(dt)
  out.oneLegFall = { state: b.state, staggers: b.staggers, minY: r2(b.measure().minY) } }
// 7) 30fps と 60fps: 同じ操作（頭を 0.6 秒かけて後ろへ）を描画のコマ間隔だけ変えて、固定 60Hz で進める
{ const run = fdt => { const b = mk(); const p0 = b.wp[N.head].clone(); b.grab('head'); let acc = 0, t = 0
    for (let f = 0; f < Math.round(2 / fdt); f++) { t += fdt; const k = Math.min(1, t / 0.6); b.drag('head', p0.clone().add(new V(0, -0.12 * k, 0.3 * k))); acc += fdt; while (acc >= dt - 1e-9) { b.step(dt); acc -= dt } }
    return b.wp[N.head].clone() }
  const a = run(1 / 60), c = run(1 / 30); out.fps = { headDiffMm: r2(a.distanceTo(c) * 1000) } }
// 8) NaN を入れても安全な姿勢へ
{ const b = mk(); b.q[N.spineM].x = NaN; b.step(dt); const m = b.measure(); out.nan = { nanCount: m.nan, finite: b.q.every(q => isFinite(q.x + q.w)), state: b.state, head: m.head } }
// 9) 速さ
{ const b = mk(); b.grab('head'); b.drag('head', new V(0, 1.4, 0.3)); const t0 = performance.now(); for (let i = 0; i < 300; i++) b.step(dt); out.msPerStep = r2((performance.now() - t0) / 300) }
console.log(mode, JSON.stringify(out, null, 1))
