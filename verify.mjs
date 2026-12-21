import './mute-auto.mjs'
// 検査: node verify.mjs  （chromium と webkit。サーバは VPORT=8872 で自分で立てる）
import { MUTE_LAUNCH, muteContext } from './mute.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
const ROOT = import.meta.dirname; mkdirSync(ROOT + '/shots', { recursive: true })
const PORT = +(process.env.VPORT || 8872)
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 500))
const URL0 = `http://localhost:${PORT}/`
let pass = 0, fail = 0; const results = [], info = {}
async function t(name, fn) { try { const r = await fn(); if (r === false) throw new Error('false'); pass++; results.push(`ok   ${name}${r && r !== true ? '  ' + JSON.stringify(r) : ''}`) } catch (e) { fail++; results.push(`FAIL ${name}  ${e.message.split('\n')[0].slice(0, 400)}`) } }
const expect = (c, m) => { if (!c) throw new Error(typeof m === 'string' ? m : JSON.stringify(m)) }
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const r2 = v => Math.round(v * 100) / 100

async function open(browser, o = {}) {
  const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: !!o.touch, ...o.ctx }); await muteContext(ctx)
  await ctx.addInitScript(() => { try { localStorage.clear() } catch (e) {} })
  const p = await ctx.newPage(); p.errs = []
  p.on('pageerror', e => p.errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push('console ' + m.text().slice(0, 200)) })
  await p.goto(URL0 + (o.q || '?lang=ja')); await p.waitForFunction(() => window.__llReady, null, { timeout: 60000 })
  await p.evaluate((title) => { LL.pause(true); if (!title) { LL.game.startPractice(); LL.setCam('frontOblique') } }, !!o.title)
  await p.evaluate(HELPERS)
  return p
}
// ページの中で使う道具（API で 3D の目標を直接与える。指で動かす検査は別に本物のマウスで行う）
const HELPERS = () => {
  const b = LL.body, V = LL.THREE.Vector3
  window.H = {
    rest() { b.reset(true); LL.step(1) },
    pos(id) { return b.wp[LL.HANDLES.find(h => h.id === id).node].clone() },
    pull(id, d, frames = 100, keep = false) { const g = H.pos(id).add(new V(...d)); b.grab(id); b.drag(id, g); LL.step(frames); const m = b.measure(); const err = H.pos(id).distanceTo(g); if (!keep) { b.release(id); LL.step(2) } return { m, err } },
    m() { return b.measure() },
    // 足の滑り: つま先（接地点）の移動。かかとが上がっていない足は足首も
    slip(m0, m1) { let s = 0; for (let i = 0; i < 2; i++) for (const k of (m1.heel[i] > 0.01 ? ['toes'] : ['ankles', 'toes'])) s = Math.max(s, Math.hypot(...m1[k][i].map((v, j) => v - m0[k][i][j]))); return s },
    angleState() { return b.q.map(q => [q.x, q.y, q.z, q.w]).flat().concat(b.T.toArray()) },
  }
}

async function suite(name, browser) {
  const P = s => `[${name}] ${s}`
  let p = await open(browser)
  await t(P('起動時にエラーが出ない・拡大止め・公開用の head（canonical・OGP・noindex なし）'), async () => { expect(p.errs.length === 0, p.errs.join('|')); const v = await p.$eval('meta[name=viewport]', e => e.content); const h = await p.evaluate(() => ({ ni: !!document.querySelector('meta[name=robots]'), can: document.querySelector('link[rel=canonical]')?.href, og: document.querySelector('meta[property="og:image"]')?.content, tw: document.querySelector('meta[name="twitter:card"]')?.content })); expect(/maximum-scale=1/.test(v) && /user-scalable=no/.test(v) && !h.ni && h.can === 'https://tom3games.com/play/laser-limbo/' && /tom3games\.com\/play\/laser-limbo\/og\.png/.test(h.og) && h.tw === 'summary_large_image', h) })
  await t(P('文言 ja/en の鍵がそろっている（文言はファイルに分けてある）'), async () => {
    const miss = await p.evaluate(() => { const { ja, en } = LL.texts, out = []; const walk = (a, b, pre) => { for (const k in a) { if (!(k in b)) out.push(pre + k); else if (typeof a[k] === 'object') walk(a[k], b[k], pre + k + '.') } }; walk(ja, en, ''); walk(en, ja, ''); return out })
    expect(miss.length === 0, miss.join())
  })
  await t(P('立ち姿勢: 可動域内・骨の長さ一定・両足接地・重心が支持基底面の中'), async () => { const m = await p.evaluate(() => H.m()); expect(m.maxViol < 0.5 && m.lenErr < 1e-4 && m.planted.every(Boolean) && m.comInside && m.minY > -0.005, m); return { head: m.head, com: m.com } })

  // ---- 本物のマウスで9部位をつかんで動かす
  await t(P('本物のマウスで8部位それぞれをつかんで動かせる（頭はつかめない・可動域・骨の長さ・NaN）'), async () => {
    const out = {}
    for (const id of ['chest', 'hips', 'handR', 'handL', 'kneeR', 'kneeL', 'footR', 'footL']) {
      await p.evaluate(() => H.rest())
      const s0 = await p.evaluate(id => LL.handleXY(id), id)
      const d = { head: [40, 30], chest: [-30, 20], hips: [0, 50], handR: [-60, -80], handL: [60, -80], kneeR: [-20, -40], kneeL: [20, -40], footR: [-30, -50], footL: [30, -50] }[id]
      await p.mouse.move(s0.x, s0.y); await p.mouse.down()
      for (let k = 1; k <= 8; k++) { await p.mouse.move(s0.x + d[0] * k / 8, s0.y + d[1] * k / 8); await p.evaluate(() => LL.step(5)) }
      await p.evaluate(() => LL.step(40))
      const r = await p.evaluate(id => ({ grabbed: [...LL.ptrs.values()].map(q => q.id), s: LL.handleXY(id), m: H.m() }), id)
      await p.mouse.up(); await p.evaluate(() => LL.step(5))
      const moved = Math.hypot(r.s.x - s0.x, r.s.y - s0.y), toward = ((r.s.x - s0.x) * d[0] + (r.s.y - s0.y) * d[1]) / Math.hypot(...d)
      expect(r.grabbed.length === 1 && r.grabbed[0] === id, { id, grabbed: r.grabbed })
      expect(toward > 15 && r.m.maxViol < 0.5 && r.m.lenErr < 1e-4 && r.m.nan === 0, { id, moved, toward, viol: r.m.maxViol, worst: r.m.worst, len: r.m.lenErr })
      out[id] = Math.round(toward)
    }
    return out
  })
  await t(P('頭はつかめない: 頭を押すと胸をつかむ・前腕の途中を押すと手・太ももの途中を押すと膝（2026-12-20）'), async () => {
    await p.evaluate(() => H.rest()); const out = {}
    const mid = (a, b) => p.evaluate(([a, b]) => { const n = LL.N, w = LL.body.wp, v = w[n[a]].clone().lerp(w[n[b]], 0.5); return LL.screenOf(v.toArray()) }, [a, b])
    for (const [name, at] of [['head', await p.evaluate(() => LL.handleXY('head'))], ['arm', await mid('elbowR', 'wristR')], ['thigh', await mid('hipL', 'kneeL')]]) {
      await p.mouse.move(at.x, at.y); await p.mouse.down(); out[name] = await p.evaluate(() => [...LL.ptrs.values()].map(q => q.id).join()); await p.mouse.up(); await p.evaluate(() => LL.step(3))
    }
    expect(out.head === 'chest' && out.arm === 'handR' && out.thigh === 'kneeL', out); return out
  })
  await t(P('つかんだ部位は他の部位を横切っても切り替わらない'), async () => {
    await p.evaluate(() => H.rest())
    const a = await p.evaluate(() => LL.handleXY('chest')), c = await p.evaluate(() => LL.handleXY('footR'))
    await p.mouse.move(a.x, a.y); await p.mouse.down()
    for (let k = 1; k <= 10; k++) { await p.mouse.move(a.x, a.y + (c.y - a.y) * k / 10); await p.evaluate(() => LL.step(3)) }
    const g = await p.evaluate(() => [...LL.ptrs.values()].map(q => q.id)); await p.mouse.up(); await p.evaluate(() => LL.step(3))
    expect(g.length === 1 && g[0] === 'chest', g); return g
  })

  // ---- 連動（指示書11章）: 数値で
  let back
  await t(P('頭を後ろに引く → 胸が反る・腕が前へ・膝が曲がる・骨盤が前へ（固定アニメでなく重心から）'), async () => {
    const r = await p.evaluate(() => { H.rest(); const m0 = H.m(); const { m, err } = H.pull('head', [0, -0.12, 0.30], 100, true); return { m0, m, err, slip: H.slip(m0, m) } })
    const { m0, m } = r
    back = { spineExt: r2(m.spineExt - m0.spineExt), neck: r2(m.neckX - m0.neckX), armFwdR: r2(m.shR - m0.shR), armFwdL: r2(m.shL - m0.shL), kneeR: r2(m.kneeR - m0.kneeR), kneeL: r2(m.kneeL - m0.kneeL), pelvisFwd: r2((m0.pelvis[2] - m.pelvis[2]) * 100) + 'cm', headErr: r2(r.err * 100) + 'cm', slipMm: r2(r.slip * 1000), comInside: m.comInside }
    expect(back.spineExt > 20 && back.armFwdR > 8 && back.armFwdL > 8 && back.kneeR > 2 && m0.pelvis[2] - m.pelvis[2] > 0.03 && m.comInside && r.slip < 0.001 && m.maxViol < 0.5, back)
    return back
  })
  await t(P('離した後も姿勢が残る（2秒後に頭の移動量の85%以上）'), async () => {
    const r = await p.evaluate(() => { const m0 = { head: [0, 0, 0] }; const before = H.pos('head'); LL.body.release('head'); LL.step(120); const after = H.pos('head'); H.rest(); const rest = H.pos('head'); return { kept: after.distanceTo(rest) / before.distanceTo(rest), held: true } })
    expect(r.kept > 0.85, r); return { kept: r2(r.kept) }
  })
  await t(P('同じ操作でも今の姿勢で結果が変わる（右手を上で保持してから頭を後ろへ）'), async () => {
    const r = await p.evaluate(() => {
      H.rest(); H.pull('handR', [0.05, 1.0, 0.1], 100); const m0 = H.m(); const { m } = H.pull('head', [0, -0.12, 0.30], 100, true)
      return { armFwdL: m.shL - m0.shL, armFwdR: m.shR - m0.shR, knee: m.kneeR - m0.kneeR }
    })
    expect(Math.abs(r.armFwdL - parseFloat(back.armFwdL)) > 3 || Math.abs(r.knee - parseFloat(back.kneeR)) > 2, { r, back }); return { withHandUp: { armFwdL: r2(r.armFwdL), armFwdR: r2(r.armFwdR), knee: r2(r.knee) }, plain: { armFwdL: back.armFwdL, knee: back.kneeR } }
  })
  await t(P('頭を前に下げる → 背中が丸まる・膝が曲がる・腰が後ろへ'), async () => {
    const r = await p.evaluate(() => { H.rest(); const m0 = H.m(); const { m } = H.pull('head', [0, -0.25, -0.30]); return { spine: m.spineExt - m0.spineExt, knee: m.kneeR - m0.kneeR, pelvisBack: m.pelvis[2] - m0.pelvis[2], slip: H.slip(m0, m) } })
    expect(r.spine < -20 && r.knee > 4 && r.pelvisBack > 0.03 && r.slip < 0.001, r); return { spine: r2(r.spine), knee: r2(r.knee), pelvisBack: r2(r.pelvisBack * 100) + 'cm' }
  })
  await t(P('頭を横へ → 首と胸が横に傾く・腰が反対へ・片膝の曲がりが変わる'), async () => {
    const r = await p.evaluate(() => { H.rest(); const m0 = H.m(); const { m } = H.pull('head', [0.30, -0.05, 0]); return { side: ['spineL', 'spineM', 'spineU', 'chest', 'neck'].reduce((s, k) => s + m.ang[k].z, 0), pelvisX: m.pelvis[0] - m0.pelvis[0], dKnee: (m.kneeR - m.kneeL) } })
    expect(Math.abs(r.side) > 10 && r.pelvisX < -0.02 && Math.abs(r.dKnee) > 3, r); return { sideBend: r2(r.side), pelvisX: r2(r.pelvisX * 100) + 'cm', kneeDiff: r2(r.dKnee) }
  })
  await t(P('腰を下げる → 膝が曲がる・上半身が前へ・腕が前へ・足は滑らない'), async () => {
    const r = await p.evaluate(() => { H.rest(); const m0 = H.m(); const { m } = H.pull('hips', [0, -0.25, 0]); const deep = H.pull('hips', [0, -0.15, 0]).m; return { knee: m.kneeR, spine: m.spineExt - m0.spineExt, arm: m.shR - m0.shR, slip: H.slip(m0, m), minY: m.minY, inside: m.comInside, deepKnee: deep.kneeR, deepHeel: deep.heel[0], deepSlip: H.slip(m0, deep), deepMinY: deep.minY } })
    expect(r.knee > 45 && r.spine < -5 && r.arm > 5 && r.slip < 0.001 && r.minY > -0.01 && r.inside && r.deepSlip < 0.001 && r.deepMinY > -0.01, r); return { knee: r2(r.knee), spine: r2(r.spine), arm: r2(r.arm), deeper: { knee: r2(r.deepKnee), heelLift: r2(r.deepHeel) } }
  })
  await t(P('片足を持ち上げる → その足が浮き、重心が支持脚の上へ・支持脚は滑らない'), async () => {
    const r = await p.evaluate(() => { H.rest(); const m0 = H.m(); const { m } = H.pull('footR', [0.05, 0.30, -0.15]); return { planted: m.planted, comX: m.com[0], inside: m.comInside, slipL: Math.hypot(...m.ankles[1].map((v, j) => v - m0.ankles[1][j])), lifted: m.ankles[0][1] - m0.ankles[0][1] } })
    expect(!r.planted[0] && r.planted[1] && r.comX < -0.08 && r.inside && r.slipL < 0.001 && r.lifted > 0.2, r); return { comX: r2(r.comX * 100) + 'cm', lifted: r2(r.lifted * 100) + 'cm' }
  })
  await t(P('右手を遠くへ伸ばす → 肩が上がり、腰か胸が重心を補正する'), async () => {
    const r = await p.evaluate(() => { H.rest(); const m0 = H.m(); const { m } = H.pull('handR', [0.45, 0.55, -0.35]); return { sh: m.shR - m0.shR, pelvisX: m.pelvis[0] - m0.pelvis[0], armL: m.ang.shL.swing - m0.ang.shL.swing, inside: m.comInside } })
    expect(r.sh > 40 && (Math.abs(r.pelvisX) > 0.01 || Math.abs(r.armL) > 3) && r.inside, r); return { shoulder: r2(r.sh), pelvisX: r2(r.pelvisX * 100) + 'cm', leftArm: r2(r.armL) }
  })
  await t(P('両手を上げる → 背中が軽く反る'), async () => {
    const r = await p.evaluate(() => { H.rest(); const m0 = H.m(); H.pull('handR', [0, 1.05, 0.05], 90); const { m } = H.pull('handL', [0, 1.05, 0.05], 90); return { spine: m.spineExt - m0.spineExt, shR: m.shR, shL: m.shL } })
    expect(r.spine > 3, r); return { spine: r2(r.spine) }
  })

  // ---- 壊れない
  await t(P('届かない所へ引っぱる → 限界で止まる・伸びない・逆に折れない'), async () => {
    // Phase 3 から: 頭を遠くへ引き続けると踏み出し→転ぶ（転んだ時は届いてよい。伸びない・折れない・NaN なしは同じ）
    const r = await p.evaluate(() => { const out = []; for (const [id, d] of [['head', [0, -1.6, 1.5]], ['handR', [2, 2, -2]], ['footL', [-1, 1.5, 1]], ['kneeR', [0, 1.5, -1.5]], ['hips', [0, 1.5, 0]]]) { H.rest(); const { m, err } = H.pull(id, d, 120, true); out.push({ id, err, state: m.state, viol: m.maxViol, len: m.lenErr, minY: m.minY, nan: m.nan }); LL.body.release(id); LL.step(5) } H.rest(); return out })
    for (const o of r) expect((o.err > 0.2 || o.state !== 'stand') && o.viol < 0.5 && o.len < 1e-4 && o.minY > (o.state === 'stand' ? -0.01 : -0.11) && o.nan === 0, o)
    return r.map(o => o.id + ':' + r2(o.err) + 'm' + (o.state !== 'stand' ? '(' + o.state + ')' : ''))
  })
  await t(P('高速ドラッグ（毎コマ目標が跳ぶ）でも NaN・可動域違反・床抜けなし'), async () => {
    const r = await p.evaluate(() => { H.rest(); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; let worst = { viol: 0, len: 0, minY: 1 }; const V = LL.THREE.Vector3
      for (const id of ['head', 'handL', 'hips', 'footR', 'chest']) { LL.body.grab(id); for (let i = 0; i < 90; i++) { LL.body.drag(id, new V(rnd() * 2 - 1, rnd() * 2.2, rnd() * 1.2 - 0.6)); LL.step(1); const m = H.m(); worst.viol = Math.max(worst.viol, m.maxViol); worst.len = Math.max(worst.len, m.lenErr); worst.minY = Math.min(worst.minY, m.minY) } LL.body.release(id); LL.step(3) }
      return { ...worst, nan: H.m().nan, finite: H.angleState().every(Number.isFinite) } })
    expect(r.viol < 0.5 && r.len < 1e-4 && r.minY > -0.11 && r.nan === 0 && r.finite, r); return { viol: r2(r.viol), minY: r2(r.minY * 100) + 'cm' }
  })
  await t(P('矛盾した目標（両手を逆向きに引く）でも振動しない'), async () => {
    const r = await p.evaluate(() => { H.rest(); const V = LL.THREE.Vector3, b = LL.body; b.grab('handR'); b.drag('handR', new V(1.0, 1.2, -0.5)); b.grab('handL'); b.drag('handL', new V(-1.0, 0.3, 0.5)); b.grab('head'); b.drag('head', new V(0.3, 1.2, 0.4)); LL.step(150)
      let prev = H.angleState(), mx = 0; for (let i = 0; i < 60; i++) { LL.step(1); const s = H.angleState(); for (let k = 0; k < s.length; k++) mx = Math.max(mx, Math.abs(s[k] - prev[k])); prev = s } for (const id of ['handR', 'handL', 'head']) b.release(id); LL.step(3); return { maxDelta: mx } })
    expect(r.maxDelta < 2e-4, r); return { maxDeltaPerFrame: r.maxDelta.toExponential(2) }
  })
  await t(P('マルチタッチ: 2本の指で別の部位を同時に動かせる・同じ部位は2本目で取れない'), async () => {
    const r = await p.evaluate(() => {
      H.rest(); const c = document.querySelector('#c'), ev = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: id === 11, button: 0, buttons: type === 'pointerup' ? 0 : 1 }))
      const a = LL.handleXY('handR'), b0 = LL.handleXY('footL'), a0 = { ...a }
      ev('pointerdown', 11, a.x, a.y); ev('pointerdown', 12, b0.x, b0.y); ev('pointerdown', 13, a.x + 2, a.y + 2)
      const map = [...LL.ptrs.entries()].map(([k, v]) => k + ':' + v.id)
      for (let k = 1; k <= 10; k++) { ev('pointermove', 11, a.x - 6 * k, a.y - 8 * k); ev('pointermove', 12, b0.x + 2 * k, b0.y - 6 * k); LL.step(6) }
      const ha = LL.handleXY('handR'), hb = LL.handleXY('footL'), m = H.m()
      ev('pointerup', 11, 0, 0); ev('pointerup', 12, 0, 0); ev('pointerup', 13, 0, 0); LL.step(3)
      return { map, movedA: Math.hypot(ha.x - a0.x, ha.y - a0.y), movedB: Math.hypot(hb.x - b0.x, hb.y - b0.y), footUp: !m.planted[1], left: LL.ptrs.size, viol: m.maxViol }
    })
    const ids = r.map.map(s => s.split(':')[1])
    expect(ids.filter(i => i === 'handR').length === 1 && ids.includes('footL') && r.movedA > 30 && r.movedB > 20 && r.left === 0 && r.viol < 0.5, r); return { map: r.map, movedA: Math.round(r.movedA), movedB: Math.round(r.movedB) }
  })
  await t(P('姿勢リセット: 瞬間移動しない（最初の3コマは半分も戻らない）・3秒で立ち姿勢・両足接地'), async () => {
    const r = await p.evaluate(() => { H.rest(); const rest = H.pos('head'); H.pull('head', [0, -0.12, 0.3]); H.pull('footR', [0.1, 0.3, -0.25]); const before = H.pos('head'); document.querySelector('#bReset').click(); LL.step(3); const early = H.pos('head'); LL.step(180); const late = H.pos('head'), m = H.m()
      return { d0: before.distanceTo(rest), d3: early.distanceTo(rest), dEnd: late.distanceTo(rest), planted: m.planted, footR: m.ankles[0] } })
    expect(r.d3 > r.d0 * 0.5 && r.dEnd < 0.03 && r.planted.every(Boolean) && Math.abs(r.footR[0] - 0.122) < 0.03 && Math.abs(r.footR[2]) < 0.03, r); return { start: r2(r.d0 * 100) + 'cm', after3f: r2(r.d3 * 100) + 'cm', after3s: r2(r.dEnd * 100) + 'cm' }
  })
  await t(P('横に踏み出す→姿勢リセット→しゃがむ: 足が真ん中へ戻り（1.5cm 以内）、しゃがんでも転ばない'), async () => {
    const r = await p.evaluate(() => { H.rest(); H.pull('footL', [-0.3, 0, 0], 60); H.pull('footR', [-0.3, 0, 0], 60); document.querySelector('#bReset').click(); LL.step(240)
      const m = H.m(), a = m.ankles; let fell = false; const b2 = H.pull('hips', [0, -0.45, 0], 120, true).m; fell = b2.state !== 'stand'; LL.step(60)
      return { ankles: a, planted: m.planted, state: m.state, crouchState: b2.state, fell, minY: b2.minY } })
    expect(r.state === 'stand' && r.planted.every(Boolean) && Math.abs(Math.abs(r.ankles[0][0]) - 0.122) < 0.015 && Math.abs(Math.abs(r.ankles[1][0]) - 0.122) < 0.015 && !r.fell, r); return { ankleX: r.ankles.map(q => r2(q[0] * 100) + 'cm'), crouch: r.crouchState }
  })
  await t(P('奥行きボタン: 押してから縦にドラッグすると頭が前後（Z）に動く'), async () => {
    await p.evaluate(() => H.rest()); await p.click('#bDepth')
    const z0 = await p.evaluate(() => H.pos('head').z), s0 = await p.evaluate(() => LL.handleXY('head'))
    await p.mouse.move(s0.x, s0.y); await p.mouse.down(); for (let k = 1; k <= 6; k++) { await p.mouse.move(s0.x, s0.y - 12 * k); await p.evaluate(() => LL.step(6)) }
    await p.evaluate(() => LL.step(30)); const z1 = await p.evaluate(() => H.pos('head').z); await p.mouse.up(); await p.click('#bDepth'); await p.evaluate(() => LL.step(3))
    expect(z1 - z0 > 0.08, { z0, z1 }); return { dz: r2((z1 - z0) * 100) + 'cm' }
  })
  await t(P('止めずに実時間で動かしても（rAF・固定60Hz）胸が指について動き、離すと残る'), async () => {
    await p.evaluate(() => { H.rest(); LL.pause(false) })
    const s0 = await p.evaluate(() => LL.handleXY('chest'))
    await p.mouse.move(s0.x, s0.y); await p.mouse.down()
    for (let k = 1; k <= 10; k++) { await p.mouse.move(s0.x - 5 * k, s0.y + 6 * k); await p.waitForTimeout(40) }
    await p.waitForTimeout(500); const s1 = await p.evaluate(() => LL.handleXY('chest')); await p.mouse.up(); await p.waitForTimeout(700)
    const s2 = await p.evaluate(() => LL.handleXY('chest')); await p.evaluate(() => LL.pause(true))
    const gap = Math.hypot(s1.x - (s0.x - 50), s1.y - (s0.y + 60)), kept = Math.hypot(s2.x - s0.x, s2.y - s0.y) / Math.hypot(s1.x - s0.x, s1.y - s0.y)
    expect(gap < 25 && kept > 0.6 && p.errs.length === 0, { gap, kept, errs: p.errs }) // 胸は頭より重く、離すと少し戻る（頭はつかめなくした 2026-12-20。頭の時は 0.85）; return { gapPx: Math.round(gap), kept: r2(kept) }
  })
  // ---- Phase 3: 慣性・よろけ・転倒・起き上がり・fps・NaN
  await t(P('慣性: 手を動かしている途中で離すと、惰性で行き過ぎて離した位置へ戻る（IK だけの方式では行き過ぎない）'), async () => {
    const r = await p.evaluate(() => { const run = mode => { H.rest(); const b = LL.body; b.mode = mode; b.grab('handR'); const g = H.pos('handR'); for (let i = 0; i < 18; i++) { g.x += 1.5 / 60; b.drag('handR', g); LL.step(1) } b.release('handR'); const x0 = b.tasks.get('handR').target.x; let mx = -9; for (let i = 0; i < 90; i++) { LL.step(1); mx = Math.max(mx, H.pos('handR').x) } const back = H.pos('handR').x - x0; b.mode = 'pd'; H.rest(); return { past: mx - x0, back } }; return { pd: run('pd'), ik: run('ik') } })
    expect(r.pd.past > 0.02 && Math.abs(r.pd.back) < 0.04 && r.ik.past < 0.005, r); return { pdPastCm: r2(r.pd.past * 100), pdBackCm: r2(r.pd.back * 100), ikPastCm: r2(r.ik.past * 100) }
  })
  await t(P('よろけ: 胸を前へ大きく押すと、足が1歩出て（踏ん張り・よろけ）持ち直す（転ばない・軸足は滑らない）'), async () => {
    const r = await p.evaluate(() => { H.rest(); const b = LL.body, a0 = b.feet.map(f => f.A.clone()); b.grab('chest'); b.drag('chest', H.pos('chest').add(new LL.THREE.Vector3(0, -0.05, -0.42))); let first = -1, slipMax = 0
      for (let i = 0; i < 120; i++) { LL.step(1); if (first < 0 && (b.staggers || b.braces)) first = i; if (i === 50) b.release('chest'); for (let k = 0; k < 2; k++) if (b.feet[k].planted && b.feet[k].A.distanceTo(a0[k]) < 1e-6) slipMax = Math.max(slipMax, b.wp[b.feet[k].ankle].distanceTo(a0[k])) }
      const m = H.m(), br = b.braces || 0; H.rest(); return { staggers: m.staggers + br, firstS: first / 60, state: m.state, moved: Math.max(...[0, 1].map(k => b.feet[k].A.distanceTo(a0[k]))), slipMax, planted: m.planted } })
    expect(r.staggers >= 1 && r.state === 'stand' && r.planted.every(Boolean) && r.slipMax < 0.002, r); return { steps: r.staggers, firstStepS: r2(r.firstS), stanceSlipMm: r2(r.slipMax * 1000) }
  })
  await t(P('転倒: 頭を後ろへ引き続ける → 踏み出し → 転ぶ → 床に横たわる（跳ねない＝横たわって0.3秒後から胸が上がらない・床へ収まる0.3秒は1コマ25mm未満・伸びない・NaN なし）・ボタンが「起き上がる」'), async () => {
    const r = await p.evaluate(() => { H.rest(); const b = LL.body; b.grab('head'); b.drag('head', H.pos('head').add(new LL.THREE.Vector3(0, -1.0, 1.4))); let tf = -1, td = -1, viol = 0, len = 0, minY = 9, rise = 0, settle = 0, prevY = 9
      for (let i = 0; i < 240; i++) { LL.step(1); const m = H.m(); if (tf < 0 && m.state === 'fall') tf = i; if (tf >= 0 && b.tasks.get('head')) b.release('head'); if (td < 0 && m.state === 'down') td = i; viol = Math.max(viol, m.maxViol); len = Math.max(len, m.lenErr); minY = Math.min(minY, m.minY); const y = b.wp[LL.N.chest].y; if (td >= 0) { if (i - td < 18) settle = Math.max(settle, y - prevY); else rise = Math.max(rise, y - prevY) } prevY = y }
      const m = H.m(); return { tf: tf / 60, td: td / 60, state: m.state, chestY: b.wp[LL.N.chest].y, viol, len, minY, bounce: rise, settle, nan: m.nan, steps: m.staggers, label: document.querySelector('#bReset').textContent.trim() } })
    expect(r.tf > 0 && r.td > r.tf && r.state === 'down' && r.chestY < 0.3 && r.viol < 0.5 && r.len < 1e-4 && r.minY > -0.02 && r.bounce < 0.005 && r.settle < 0.025 && r.nan === 0 && r.label === '起き上がる', r)
    return { fallAtS: r2(r.tf), downAtS: r2(r.td), steps: r.steps, chestY: r2(r.chestY), minYcm: r2(r.minY * 100), bounceMm: r2(r.bounce * 1000), settleMm: r2(r.settle * 1000) }
  })
  await t(P('倒れたままでも部位をドラッグできる（本物のマウスで右手を上へ）'), async () => {
    const s0 = await p.evaluate(() => LL.handleXY('handR'))
    await p.mouse.move(s0.x, s0.y); await p.mouse.down()
    for (let k = 1; k <= 8; k++) { await p.mouse.move(s0.x, s0.y - 10 * k); await p.evaluate(() => LL.step(5)) }
    await p.evaluate(() => LL.step(20)); const r = await p.evaluate(() => ({ s: LL.handleXY('handR'), g: [...LL.ptrs.values()].map(q => q.id), state: LL.body.state, m: H.m() })); await p.mouse.up(); await p.evaluate(() => LL.step(3))
    const up = s0.y - r.s.y; expect(r.g[0] === 'handR' && up > 25 && r.state === 'down' && r.m.lenErr < 1e-4 && r.m.nan === 0, { up, ...r }); return { upPx: Math.round(up), state: r.state }
  })
  await t(P('起き上がる（ボタン）: 瞬間移動しない（1コマで骨盤 3cm 未満）・2秒で立ち姿勢・両足接地・ボタンが元に戻る'), async () => {
    await p.click('#bReset')
    const r = await p.evaluate(() => { const b = LL.body; let prev = b.T.clone(), mx = 0, tUp = -1; for (let i = 0; i < 150; i++) { LL.step(1); mx = Math.max(mx, b.T.distanceTo(prev)); prev.copy(b.T); if (tUp < 0 && b.state === 'stand') tUp = i } LL.step(60); const m = H.m(); return { mx, tUp: tUp / 60, state: m.state, pelvisY: m.pelvis[1], planted: m.planted, inside: m.comInside, viol: m.maxViol, label: document.querySelector('#bReset').textContent.trim() } })
    expect(r.mx < 0.03 && r.tUp > 0.5 && r.tUp < 2.5 && r.state === 'stand' && r.pelvisY > 0.95 && r.planted.every(Boolean) && r.inside && r.viol < 0.5 && r.label === '姿勢リセット', r)
    await p.evaluate(() => H.rest()); return { maxPelvisPerFrameCm: r2(r.mx * 100), standAtS: r2(r.tUp) }
  })
  await t(P('起き上がりの段取り: 横たわる→座る（腰が低く胸が起きる）→しゃがむ（足の上に腰）→立つ・1コマの骨盤 3cm 未満・床に入らない'), async () => {
    const r = await p.evaluate(() => { H.rest(); const b = LL.body, V = LL.THREE.Vector3; b.grab('head'); b.drag('head', H.pos('head').add(new V(0, -1.0, 1.4))); for (let i = 0; i < 240 && b.state !== 'down'; i++) { LL.step(1); if (b.state === 'fall' && b.tasks.get('head')) b.release('head') } LL.step(60)
      b.getUp(); let sat = -1, squat = -1, stood = -1, mx = 0, minY = 9, prev = b.T.clone()
      for (let i = 0; i < 150; i++) { LL.step(1); const ch = b.wp[LL.N.chest].y, py = b.T.y; if (sat < 0 && py < 0.4 && ch > 0.5) sat = i; if (sat >= 0 && squat < 0 && py > 0.4 && py < 0.65 && b.wp[LL.N.kneeR].y > 0.3) squat = i; if (stood < 0 && b.state === 'stand') stood = i; mx = Math.max(mx, b.T.distanceTo(prev)); prev.copy(b.T); minY = Math.min(minY, H.m().minY) }
      H.rest(); return { satS: sat / 60, squatS: squat / 60, standS: stood / 60, mx, minY } })
    expect(r.satS > 0 && r.squatS > r.satS && r.standS > r.squatS && r.standS < 2.2 && r.mx < 0.03 && r.minY > -0.002, r); return { sitAtS: r2(r.satS), squatAtS: r2(r.squatS), standAtS: r2(r.standS), maxPelvisCm: r2(r.mx * 100), minYmm: r2(r.minY * 1000) }
  })
  await t(P('起き上がる（腰を上へドラッグ）: 倒れた姿勢から腰をつかんで上へ引くと起き上がる'), async () => {
    const r = await p.evaluate(() => { H.rest(); const b = LL.body, V = LL.THREE.Vector3; b.grab('head'); b.drag('head', H.pos('head').add(new V(0, -1.0, 1.4))); for (let i = 0; i < 240 && b.state !== 'down'; i++) { LL.step(1); if (b.state === 'fall' && b.tasks.get('head')) b.release('head') } LL.step(30); const s0 = b.state
      b.grab('hips'); b.drag('hips', H.pos('hips').add(new V(0, 0.6, 0))); LL.step(10); const s1 = b.state; b.release('hips'); LL.step(150); const m = H.m(); H.rest(); return { s0, s1, end: m.state, pelvisY: m.pelvis[1] } })
    expect(r.s0 === 'down' && (r.s1 === 'rise' || r.s1 === 'stand') && r.end === 'stand' && r.pelvisY > 0.95, r); return r
  })
  await t(P('片足立ちで上げた足を持ったまま頭を横へ押す → 踏み出せず転ぶ（転んでも操作不能にならない）'), async () => {
    const r = await p.evaluate(() => { H.rest(); const b = LL.body, V = LL.THREE.Vector3; b.grab('footR'); b.drag('footR', H.pos('footR').add(new V(0.05, 0.3, -0.15))); LL.step(60); b.grab('head'); b.drag('head', H.pos('head').add(new V(0.7, -0.3, 0))); LL.step(150); b.release('head'); b.release('footR'); LL.step(60); const m = H.m(); const can = LL.HANDLES.every(h => LL.handleXY(h.id).x > -1e3); H.rest(); return { state: m.state, minY: m.minY, nan: m.nan, can } })
    expect(r.state === 'down' && r.minY > -0.11 && r.nan === 0 && r.can, r); return { state: r.state, minYcm: r2(r.minY * 100) }
  })
  await t(P('掃引: 頭・胸を8方向へ 1.2m 引いて転ぶ→横たわる→起き上がる（床に入らない・立ったまま骨盤が跳ばない・横たわって跳ねない・軸足が滑らない）'), async () => {
    const r = await p.evaluate(async () => { const { Body, N, NODES } = await import('./js/body.js?v=6'); const { sweep } = await import('./tools/sweep-core.mjs?v=1'); const { out, ...s } = sweep({ Body, N, NODES, V: LL.THREE.Vector3 }); H.rest(); return s })
    expect(r.worstMinYmm >= -5 && r.standCm < 3 && r.fallCm < 12 && r.bounceMm < 5 && r.settleMm < 25 && r.slipMm < 2 && r.nan === 0 && r.notStood === 0, r); return r
  })
  await t(P('フレームレートで変わらない: 同じ操作を描画 30fps と 60fps で進めても体は同じ（固定 1/60 秒）'), async () => {
    const r = await p.evaluate(() => { const run = (fdt, sec) => { H.rest(); const b = LL.body, V = LL.THREE.Vector3, p0 = H.pos('head'); b.grab('head'); LL.advance(sec, fdt, t => { const k = Math.min(1, t / 0.6); b.drag('head', p0.clone().add(new V(0, -0.12 * k, 0.3 * k))) }); const out = H.pos('head'); b.release('head'); H.rest(); return out }
      const a = run(1 / 60, 0.5), c = run(1 / 30, 0.5), a2 = run(1 / 60, 2), c2 = run(1 / 30, 2), c3 = run(1 / 20, 2); return { mid: a.distanceTo(c), end: a2.distanceTo(c2), end20: a2.distanceTo(c3) } })
    expect(r.mid < 0.01 && r.end < 0.002 && r.end20 < 0.002, r); return { midMm: r2(r.mid * 1000), endMm: r2(r.end * 1000), end20fpsMm: r2(r.end20 * 1000) }
  })
  await t(P('NaN が入っても安全な立ち姿勢へ戻る（数えて記録）'), async () => {
    const r = await p.evaluate(() => { H.rest(); const b = LL.body, n0 = b.nanCount; b.q[LL.N.spineM].x = NaN; LL.step(2); const m = H.m(); return { n: b.nanCount - n0, finite: H.angleState().every(Number.isFinite), state: m.state, planted: m.planted, viol: m.maxViol } })
    expect(r.n === 1 && r.finite && r.state === 'stand' && r.planted.every(Boolean) && r.viol < 0.5, r); return r
  })
  await t(P('言語切り替え（日本語→英語）・タイトルの言語ボタンで'), async () => { await p.evaluate(() => LL.game.toTitle()); await p.click('#bLang'); const s = await p.$eval('#bReset', e => e.textContent.trim()); await p.click('#bLang'); await p.click('#bLang'); await p.evaluate(() => { LL.game.startPractice(); LL.setCam('frontOblique') }); expect(s === 'Reset Pose', s); return s })

  // ---- 画面に全身が入る
  for (const [w, h, tag] of [[390, 844, 'sp'], [1280, 800, 'pc']]) {
    await t(P(`全身が画面内（${tag} ${w}x${h}・6つの姿勢・上下の文字とボタンを避ける）`), async () => {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150)
      const r = await p.evaluate(([w, h]) => {
        const poses = { rest: () => {}, headback: () => H.pull('head', [0, -0.15, 0.32]), squat: () => H.pull('hips', [0, -0.35, 0]), armsUp: () => { H.pull('handR', [0, 1.1, 0]); H.pull('handL', [0, 1.1, 0]) }, armsOut: () => { H.pull('handR', [0.7, 0.6, 0]); H.pull('handL', [-0.7, 0.6, 0]) }, legUp: () => H.pull('footR', [0.15, 0.4, -0.35]) }
        const out = {}; let worst = 9e9
        for (const [k, f] of Object.entries(poses)) { H.rest(); f(); LL.step(1); let mn = 9e9; for (let i = 0; i < LL.body.n; i++) { const s = LL.screenOf(LL.body.wp[i].toArray()); mn = Math.min(mn, s.x, w - s.x, s.y - 56, h - 70 - s.y) } out[k] = Math.round(mn); worst = Math.min(worst, mn) }
        H.rest(); return { out, worst }
      }, [w, h])
      await p.screenshot({ path: `${ROOT}/shots/verify-${name}-${tag}.png` })
      expect(r.worst > 0, r.out); return r.out
    })
  }
  await t(P('検査中にエラーが出ていない'), async () => { expect(p.errs.length === 0, p.errs.join('|')) })
  if (name === 'chromium') {
    await t(P('1ステップの計算時間（固定60Hz・4反復）'), async () => { const ms = await p.evaluate(() => { H.rest(); LL.body.grab('head'); LL.body.drag('head', new LL.THREE.Vector3(0, 1.4, 0.3)); const t0 = performance.now(); for (let i = 0; i < 300; i++) LL.body.step(1 / 60); LL.body.release('head'); return (performance.now() - t0) / 300 }); info.msPerStep = r2(ms); expect(ms < 3, ms); return { ms: r2(ms) } })
    // カメラ5案を数字で比べる（指示書6章）
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(150)
    info.cams = await p.evaluate(() => {
      const out = {}, V = LL.THREE.Vector3
      for (const k of Object.keys(LL.CAMS)) {
        LL.setCam(k); H.rest()
        const hs = LL.HANDLES.map(h => LL.handleXY(h.id)); let minD = 1e9
        for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) minD = Math.min(minD, Math.hypot(hs[i].x - hs[j].x, hs[i].y - hs[j].y))
        const hd = H.pos('head').toArray(), ft = LL.screenOf([0, 0, 0]), top = LL.screenOf(hd)
        const px = d => { const a = LL.screenOf(hd), b = LL.screenOf(hd.map((v, i) => v + d[i])); return Math.round(Math.hypot(a.x - b.x, a.y - b.y)) }
        const depthPx = Math.round(Math.hypot(LL.screenOf([0, 0.3, 0]).x - LL.screenOf([0, 0.3, 4]).x, LL.screenOf([0, 0.3, 0]).y - LL.screenOf([0, 0.3, 4]).y))
        // 斜め視点の操作平面で、頭を真後ろ(+Z)へどれだけ動かせるか: 画面上で頭を 60px 動かした時の Z の変化の最大
        let backZ = 0; const s0 = LL.handleXY('head'); const cam = LL.camera, n = new V(); cam.getWorldDirection(n)
        const plane = new LL.THREE.Plane().setFromNormalAndCoplanarPoint(n, H.pos('head')), rc = new LL.THREE.Raycaster()
        for (let a = 0; a < 360; a += 15) { const x = s0.x + 60 * Math.cos(a * Math.PI / 180), y = s0.y + 60 * Math.sin(a * Math.PI / 180); rc.setFromCamera(new LL.THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), cam); const hit = rc.ray.intersectPlane(plane, new V()); if (hit) backZ = Math.max(backZ, (hit.z - H.pos('head').z) / Math.max(1e-6, Math.hypot(hit.x - H.pos('head').x, hit.y - H.pos('head').y, hit.z - H.pos('head').z))) }
        out[k] = { minHandlePx: Math.round(minD), bodyPx: Math.round(Math.abs(ft.y - top.y)), corridor4mPx: depthPx, headBack25cmPx: px([0, 0, 0.25]), headSide25cmPx: px([0.25, 0, 0]), dragBackShare: Math.round(backZ * 100) / 100 }
      }
      LL.setCam('frontOblique'); return out
    })
  }
  await p.context().close()
}


// ================================================================ Phase 4〜8（レーザー・ゲーム進行・スマホ・画面）
async function suite2(name, browser) {
  const P = s => `[${name}] ${s}`
  let p = await open(browser, { title: true, touch: true })
  await t(P('P8 タイトル: 題名・はじめる・？・練習・言語・音。ベスト無し。人物の操作は無効'), async () => {
    const r = await p.evaluate(() => ({ title: !document.querySelector('#vTitle').hidden, start: document.querySelector('#bStart').textContent, input: LL.inputOn, play: document.querySelector('#topPlay').hidden, best: document.querySelector('#tBest').textContent }))
    expect(r.title && r.start === 'はじめる' && !r.input && r.play && r.best === '', r); return r
  })
  await t(P('P8 遊び方: はじめる→3ページ（次へは全ページ同じ位置）→スタートで開始の演出へ'), async () => {
    await p.tap('#bStart')
    const rects = []
    for (let i = 0; i < 3; i++) { rects.push(await p.evaluate(() => { const r = document.querySelector('#bHowNext').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), document.querySelector('#hPg').textContent, document.querySelector('#bHowNext span').textContent] })); await p.tap('#bHowNext') }
    const same = rects.every(r => r[0] === rects[0][0] && r[1] === rects[0][1])
    const m = await p.evaluate(() => LL.game.mode)
    expect(same && rects[2][4] === 'スタート' && rects[0][3] === '1 / 3' && m === 'intro', { rects, m }); return rects.map(r => r[3] + ' ' + r[4])
  })
  await t(P('P4 開始の演出: 照明→扉→警告灯→3・2・1→操作できる。最初のレーザーは予告から'), async () => {
    const r = await p.evaluate(() => { const o = []; for (let i = 0; i < 4 * 60; i++) { LL.sim(1); if (i % 30 === 0) o.push([i / 60, LL.game.mode, +LL.renderer?.toneMappingExposure || 0, LL.room.alarm ? 1 : 0]) } return { o, mode: LL.game.mode, input: LL.inputOn, lasers: LL.game.G.lasers.map(L => L.phase), alarm: LL.room.alarm } })
    expect(r.mode === 'play' && r.input && r.lasers[0] === 'warn', r); return { lasers: r.lasers }
  })
  await t(P('P4 予告→形成→移動。予告の秒・到達の秒がパターンどおり（速さだけで難しさを上げない）'), async () => {
    const r = await p.evaluate(() => { const g = LL.game, G = g.G; g.startPractice(); G.holdBody = true; g.spawnPattern({ ...LL.game.G.run[0], warn: 1.35, app: 3.8, id: 'auto0', lasers: [{ k: 'h', y: 2.2 }] }, false, true); const L = G.lasers[0]; let tw = 0, tm = null, tArr = null; for (let i = 0; i < 9 * 60; i++) { LL.sim(1); if (L.phase === 'warn') tw += 1 / 60; if (L.phase === 'move' && tm == null) tm = i / 60; if (tm != null && tArr == null && L.z <= 0) tArr = i / 60 - tm; if (tArr != null) break } G.holdBody = false; const out = { id: L.grp.p.id, warn: +tw.toFixed(2), want: L.grp.p.warn, app: +(tArr ?? -1).toFixed(2), wantApp: L.grp.p.app, mode: G.mode }; LL.game.startRun(false); LL.sim(60 * 2.2); return out })
    expect(Math.abs(r.warn - r.want) < 0.05 && Math.abs(r.app - r.wantApp) < 0.06, r); return r
  })
  await t(P('P4 立ったままなら最初のレーザー（頭の高さ）が頭に当たり、ゲームオーバー→結果'), async () => {
    const r = await p.evaluate(() => { for (let i = 0; i < 12 * 60 && LL.game.mode !== 'result'; i++) LL.sim(1); LL.step(0); const G = LL.game.G; return { mode: G.mode, part: G.hit && G.hit.part, need: G.hit && +G.hit.need.toFixed(3), line: document.querySelector('#rLine').textContent, needTx: document.querySelector('#rNeed').textContent, head: document.querySelector('#rHead').textContent, shot: (document.querySelector('#rShot').src || '').slice(0, 22), best: localStorage.getItem('ll_best') } })
    expect(r.mode === 'result' && r.part === 'head' && r.line === '頭が当たりました。' && r.needTx === `あと${Math.ceil(r.need * 100)}cmで回避できました。` && r.head === 'GAME OVER' && r.shot.startsWith('data:image/jpeg') && r.best, r); return r
  })
  await t(P('P8 結果画面: もう一回・X・家・言語。共有文に作者とタグ・当たった部位'), async () => {
    const r = await p.evaluate(() => { let url = ''; const o = window.open; window.open = u => { url = u }; document.querySelector('#bShare').click(); window.open = o; return { url: decodeURIComponent(url), btns: ['#bRetry', '#bShare', '#bHome2', '#bLang2'].map(s => !!document.querySelector(s).offsetParent) } })
    expect(r.btns.every(Boolean) && r.url.includes('作 @ktomo_dev\n#LaserLimbo') && r.url.includes('頭が当たりました') && r.url.includes('tom3games.com/play/laser-limbo/'), r); return r.url.split('text=')[1].slice(0, 80)
  })
  await t(P('P5 もう一回: 遊び方と長い演出を飛ばし、体・回避数・時間が初期に戻る'), async () => {
    await p.tap('#bRetry')
    const r = await p.evaluate(() => { const G = LL.game.G; const a = { mode: G.mode, intro: G.introLen, dodged: G.dodged, t: G.t, state: LL.body.state, how: !document.querySelector('#vHow').hidden }; for (let i = 0; i < 2 * 60; i++) LL.sim(1); a.after = G.mode; return a })
    expect(r.mode === 'intro' && r.intro < 2.5 && r.dodged === 0 && r.t === 0 && r.state === 'stand' && !r.how && r.after === 'play', r); return r
  })
  await t(P('P5 一時停止: 止まっている間はレーザーも時間も進まない・再開で続く'), async () => {
    await p.tap('#bPause')
    const r = await p.evaluate(() => { const G = LL.game.G, z0 = G.lasers.map(L => L.z + L.phase), t0 = G.t; LL.step(120); const same = G.lasers.map(L => L.z + L.phase).join() === z0.join() && G.t === t0; return { paused: G.paused, same, view: !document.querySelector('#vPause').hidden } })
    await p.tap('#bResume'); const t1 = await p.evaluate(() => { const t0 = LL.game.G.t; LL.step(30); return +(LL.game.G.t - t0).toFixed(2) })
    expect(r.paused && r.same && r.view && t1 === 0.5, { r, t1 }); return { t1 }
  })
  await t(P('P5 回避成功とクリア: しゃがんで保持→頭の高さのレーザーが通過→回避数1・クリア・ベスト更新'), async () => {
    const r = await p.evaluate(async () => {
      const { PATTERNS } = await import('./js/laser-core.js?v=4'); const g = LL.game, G = g.G
      g.startRun(false); G.run = [{ p: PATTERNS.find(x => x.id === 'head-high'), mirror: false }]; G.total = 1
      H.pull('hips', [0, -0.42, 0.05], 100)
      for (let i = 0; i < 20 * 60 && G.mode !== 'result'; i++) LL.sim(1)
      return { mode: G.mode, dodged: G.dodged, clear: G.result && G.result.clear, head: document.querySelector('#rHead').textContent, best: JSON.parse(localStorage.getItem('ll_best')), newBest: document.querySelector('#rNew').textContent, hits: G.stats.hits }
    })
    expect(r.mode === 'result' && r.dodged === 1 && r.clear && r.head === 'CLEAR' && r.best.c, r); return r
  })
  await t(P('P4 当たり判定: 止めた体に 600 本（種類・位置・速さ 2〜25m/s をばらばらに）→ 断面の計算と全部一致（すり抜け・誤判定 0）'), async () => {
    const r = await p.evaluate(async () => {
      const C = await import('./js/laser-core.js?v=4'); const g = LL.game, G = g.G
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      const poses = [[], [['hips', [0, -0.3, 0]]], [['head', [-0.3, -0.1, 0]]], [['handR', [0.3, 0.6, -0.2]], ['footL', [0, 0.25, -0.1]]]]
      let mism = 0, n = 0, hits = 0, border = 0; const bad = []
      for (const pose of poses) {
        g.startPractice(); for (const [id, d] of pose) H.pull(id, d, 90, true); LL.step(20); G.holdBody = true
        for (let k = 0; k < 150; k++) {
          const kind = ['h', 'v', 'd'][Math.floor(rnd() * 3)], spec = kind === 'h' ? { k: 'h', y: 0.05 + rnd() * 1.9 } : kind === 'v' ? { k: 'v', x: -0.8 + rnd() * 1.6 } : { k: 'd', x: -0.5 + rnd(), y: 0.4 + rnd() * 1.4, deg: -70 + rnd() * 140 }
          const app = 10 / (2 + rnd() * 23), pat = { id: 'rnd', lv: 1, warn: 0, app, gap: 0, lasers: [spec] }
          const want = C.clearance2D(g.caps(), spec, false)
          G.lasers = []; G.groups = []; G.practiceLaser = false; G.practiceHitT = 0; const h0 = G.stats.hits, p0 = G.stats.passes
          g.G.mode = 'practice'; const grp = (function () { const P0 = C.PATTERNS; return null })()
          const gr = g.spawnPattern(pat, false, true)
          for (let i = 0; i < 400 && G.stats.hits === h0 && G.stats.passes === p0; i++) LL.sim(1)
          const hit = G.stats.hits > h0; n++; if (hit) hits++
          if (Math.abs(want.gap) < 0.002) { border++; continue }
          if (hit !== (want.gap < 0)) { mism++; if (bad.length < 4) bad.push({ spec, app: +app.toFixed(2), gap: +want.gap.toFixed(4), hit }) }
        }
        G.holdBody = false
      }
      G.lasers = []; G.groups = []
      return { n, hits, border, mism, bad }
    })
    expect(r.mism === 0 && r.hits > 100 && r.n - r.hits > 100, r); return r
  })
  await t(P('P4 全パターン×左右: 立ったままなら必ず当たり、代表姿勢（tools/patterns.mjs）で抜ける'), async () => {
    const r = await p.evaluate(async () => {
      const C = await import('./js/laser-core.js?v=4'); const g = LL.game, G = g.G; const out = []
      for (const pat of C.PATTERNS) for (const m of pat.mirror ? [false, true] : [false]) {
        g.startPractice(); LL.step(10); G.holdBody = true; const h0 = G.stats.hits
        g.spawnPattern(pat, m, true); for (let i = 0; i < 900 && G.stats.hits === h0 && G.lasers.some(L => L.phase !== 'stop' && L.z > -1); i++) LL.sim(1)
        if (G.stats.hits === h0) out.push(pat.id + (m ? '~' : '')); G.holdBody = false
      }
      G.lasers = []; G.groups = []; return out
    })
    // 床から開く V 字（floor-*）だけは、足を閉じて立っていれば抜けるように作った（寝転んでいると当たる）
    expect(r.join() === 'floor-v,floor-half,floor-half~', r); return '立ったままで抜けるのは床の V 字だけ'
  })
  await t(P('P4 寝転んだまま（前・後・横に転んで横たわる）では床の V 字を含むパターンに必ず当たる'), async () => {
    const r = await p.evaluate(async () => {
      const C = await import('./js/laser-core.js?v=4'); const g = LL.game, G = g.G, b = LL.body; const out = []
      for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
        g.startPractice(); LL.step(10); b.startFall(dx, dz); for (let i = 0; i < 400 && b.state !== 'down'; i++) LL.sim(1); LL.sim(60)
        for (const pat of C.PATTERNS.filter(q => q.lasers.some(L => L.k === 'd' && L.y < 0))) for (const m of pat.mirror ? [false, true] : [false]) {
          G.holdBody = true; const h0 = G.stats.hits
          g.spawnPattern(pat, m, true); for (let i = 0; i < 900 && G.stats.hits === h0 && G.lasers.some(L => L.phase !== 'stop' && L.z > -1); i++) LL.sim(1)
          if (G.stats.hits === h0) out.push(dx + ',' + dz + ':' + pat.id + (m ? '~' : '')); G.holdBody = false; G.lasers = []; G.groups = []; G.practiceHitT = 0
        }
      }
      return out
    })
    expect(r.length === 0, r); return '寝たまま抜けた 0'
  })
  await t(P('P4 低い fps（20fps）でも同じ所で当たる（固定 60Hz＋掃引）'), async () => {
    const r = await p.evaluate(async () => {
      const C = await import('./js/laser-core.js?v=4'); const g = LL.game, G = g.G, res = []
      for (const dt of [1 / 60, 1 / 30, 1 / 20]) { g.startPractice(); LL.step(10); G.holdBody = true; const h0 = G.stats.hits; g.spawnPattern({ id: 'fast', lv: 1, warn: 0.2, app: 0.6, gap: 0, lasers: [{ k: 'h', y: 1.0 }] }, false, true); LL.advance(1.2, dt); res.push(G.stats.hits > h0 ? G.hit.part + '@' + G.hit.pt[2].toFixed(2) : 'miss'); G.holdBody = false }
      G.lasers = []; G.groups = []; return res
    })
    expect(r.every(x => x !== 'miss') && new Set(r.map(x => x.split('@')[0])).size === 1, r); return r
  })
  // 姿勢で決めるレーザー（2026-12-21 本人「ユーザーの姿勢とかで決めて欲しい。動かないと避けれないってのを連続させたい」）
  await t(P('姿勢で決める: 予告の瞬間の姿勢を狙う（しゃがんで保持→その姿勢に当たる線）・逃げ道あり'), async () => {
    const r = await p.evaluate(async () => {
      const C = await import('./js/laser-core.js?v=4'); const g = LL.game, G = g.G
      g.startRun(false); LL.sim(60 * 1.95); G.nextAt = 99 // 演出の終わり。1本目を止めておく
      H.pull('hips', [0, -0.42, 0.05], 100, true); G.nextAt = G.t; const cy = +LL.body.T.y.toFixed(2) // 腰を下げて持ったまま → この姿勢で1本目を決めさせる
      const caps0 = Float64Array.from(g.caps())
      for (let i = 0; i < 60 * 3 && !G.groups.length; i++) LL.sim(1)
      const g1 = G.groups[0], hit1 = C.hitInfo(g.caps(), g1.p.lasers), stand1 = C.hitInfo(C.REF.find(q => q.id === 'stand').caps[0], g1.p.lasers)
      H.pull('hips', [0, 0.42, -0.05], 30); g.toTitle()
      return { kind: g1.p.lasers.map(x => x.k).join(''), hitNow: hit1.hit, need: +hit1.need.toFixed(3), parts: hit1.parts, esc: g1.p.escapes.length, crouchY: cy, standHit: stand1.hit, warn: g1.p.warn, app: g1.p.app, mode: G.mode }
    })
    expect(r.hitNow && r.need >= 0.04 && r.esc >= 1 && r.crouchY < 0.85, r); return r
  })
  await t(P('姿勢で決める: 代表姿勢の全部の形 × 難しさ 0/0.5/1 × 1〜3本 → 止まったままなら必ず当たる・逃げ道0の配置 0 件・決められない 0 件'), async () => {
    const r = await p.evaluate(async () => {
      const C = await import('./js/laser-core.js?v=4'); let s = 3; const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
      let plans = 0, still = 0, noEsc = 0, none = 0
      for (const P of C.REF) for (const c of P.caps) for (const k of [0, 0.5, 1]) {
        const n = 1 + Math.floor(rand() * 3), D = C.diffAt(k), budget = D.warn + 0.18 + D.app - 0.6 - (C.standDev(c, 0) > C.STAND_TOL ? C.RESET_COST : 0)
        const plan = C.planGroup({ caps: c, anchorX: 0, n, k, budget, rand, slows: [0, 0.8, 1.6, 2.4, 3.2, 4.0] })
        if (!plan) { none++; continue }
        plans++; if (!C.hitInfo(c, plan.lasers).hit) still++
        if (!plan.escapes.some(e => C.REF.find(q => q.id === e.id).caps.every(v => plan.lasers.every(L => C.clearance2D(v, L, false).gap > 0)))) noEsc++
      }
      return { plans, still, noEsc, none }
    })
    expect(r.plans > 250 && r.still === 0 && r.noEsc === 0 && r.none === 0, r); return r
  })
  await t(P('姿勢で決める: 何もしないと1本目で当たる（10秒以内）・難しさで予告と接近が縮み本数が増える'), async () => {
    const r = await p.evaluate(async () => {
      const C = await import('./js/laser-core.js?v=4'); const g = LL.game, G = g.G; g.startRun(false)
      for (let i = 0; i < 60 * 15 && G.mode === 'play' || i < 60 * 2.5; i++) LL.sim(1)
      const out = { mode: G.mode, dodged: G.dodged, t: +G.t.toFixed(1), d0: C.diffAt(0), d1: C.diffAt(1) }
      const run = C.makeAutoRun(); out.n0 = run.slice(0, 7).reduce((a, x) => a + x.n, 0) / 7; out.n1 = run.slice(-6).reduce((a, x) => a + x.n, 0) / 6
      g.toTitle(); return out
    })
    expect(r.dodged === 0 && r.t < 10 && r.mode !== 'play' && r.d1.warn < r.d0.warn && r.d1.app < r.d0.app && r.d1.lead > r.d0.lead && r.n1 > r.n0 && r.d1.warn >= 0.8 && r.d1.app >= 1.5, r); return { t: r.t, warn: [r.d0.warn, r.d1.warn], app: [r.d0.app, r.d1.app], n: [r.n0, +r.n1.toFixed(1)] }
  })
  await t(P('P3 残り: 起き上がり中は「転んだ！」を出したままにしない'), async () => {
    const r = await p.evaluate(() => { LL.game.startPractice(); LL.body.startFall(0, -0.4); LL.step(2); const shown = document.querySelector('#toast').classList.contains('show'); for (let i = 0; i < 120 && LL.body.state !== 'down'; i++) LL.sim(1); document.querySelector('#bReset').click(); LL.step(3); return { shown, rising: LL.body.state, after: document.querySelector('#toast').classList.contains('show') } })
    expect(r.shown && r.rising === 'rise' && !r.after, r); return r
  })
  await t(P('P8 3言語: 全画面の文言が埋まる（undefined・空なし）・言語は ja→en→ko の順'), async () => {
    const r = await p.evaluate(() => { const g = LL.game; g.toTitle(); const out = []; for (let i = 0; i < 3; i++) { document.querySelector('#bLang').click(); const tx = [...document.querySelectorAll('[data-t]')].map(e => e.textContent); g.openHow('title'); const how = document.querySelector('#hItems').textContent; out.push([LL.lang(), tx.filter(x => !x || /undefined/.test(x)).length, /undefined/.test(how), document.querySelector('.langName').textContent]); g.toTitle() } return out })
    expect(r.map(x => x[0]).join() === 'en,ko,ja' && r.every(x => x[1] === 0 && !x[2]), r); return r.map(x => x[0] + ':' + x[3]).join(' ')
  })
  await t(P('P8 音: 鳴らす操作の後も実際は無音（検査）・効果音を呼んだ回数'), async () => {
    const r = await p.evaluate(() => ({ ok: window.__muteOk ? window.__muteOk() : null, played: typeof Snd !== 'undefined' ? Object.keys(Snd.played).length : -1 }))
    expect(r.ok !== false && r.played >= 5, r); return r
  })
  await t(P('コンソールエラー 0'), async () => { expect(p.errs.length === 0, p.errs.slice(0, 3).join('|')); return true })
  await p.context().close()

  // 画面の大きさ: 一画面に収まる・はみ出さない・押せる物が重ならない（スマホ縦 3サイズ＋背の低い画面）
  for (const [w, h] of [[390, 844], [360, 640], [430, 932], [375, 553]]) {
    p = await open(browser, { title: true, touch: true, ctx: { viewport: { width: w, height: h } } })
    await t(P(`P6 ${w}x${h}: タイトル・遊び方・遊ぶ・結果が一画面・押す物が画面内で重ならない`), async () => {
      const shot = async n => { if (w === 390 || w === 360) await p.screenshot({ path: `${ROOT}/shots/v-${name}-${n}-${w}.png` }) }
      const measure = sel => p.evaluate(sel => { const vis = e => e && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden'; const els = [...document.querySelectorAll(sel)].filter(vis).map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, tag: e.tagName, x: r.x, y: r.y, w: r.width, h: r.height } }); const out = els.filter(r => r.x < -1 || r.y < -1 || r.x + r.w > innerWidth + 1 || r.y + r.h > innerHeight + 1).map(r => r.id); let ov = []; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i], b = els[j]; if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1) ov.push(a.id + '/' + b.id) } return { out, ov, sh: document.documentElement.scrollHeight <= innerHeight, small: els.filter(r => r.tag === 'BUTTON' && r.h < 40).map(r => r.id) } }, sel)
      const res = {}
      res.title = await measure('#vTitle button, #vTitle .logo, #vTitle .lead'); await shot('title')
      await p.tap('#bStart'); res.how = await measure('#vHow button, #vHow .card'); await shot('how')
      for (let i = 0; i < 3; i++) await p.tap('#bHowNext')
      await p.evaluate(() => { LL.step(60 * 6) }); res.play = await measure('.ui button:not([hidden]), .stat'); await shot('play')
      await p.evaluate(() => { for (let i = 0; i < 12 * 60 && LL.game.mode !== 'result'; i++) LL.sim(1) })
      await p.evaluate(() => new Promise(r => setTimeout(r, 300)))
      res.result = await measure('#vResult button, #rShot, #rHead, #rLine, .rgrid, #tmSupport'); await shot('result')
      const bad = Object.entries(res).filter(([, v]) => v.out.length || v.ov.length || !v.sh || v.small.length)
      expect(bad.length === 0, bad); return 'ok'
    })
    await p.context().close()
  }
}

const cr = await chromium.launch({ ...MUTE_LAUNCH, args: [...MUTE_LAUNCH.args, ...GL] })
if (!process.env.ONLY2) await suite('chromium', cr)
await suite2('chromium', cr); await cr.close()
const wk = await webkit.launch(MUTE_LAUNCH)
if (!process.env.ONLY2) await suite('webkit', wk)
await suite2('webkit', wk); await wk.close()
server.kill()
const txt = results.join('\n') + `\n\n${pass} ok / ${fail} fail\n` + (info.cams ? '\nカメラ5案（390x844）:\n' + Object.entries(info.cams).map(([k, v]) => k.padEnd(14) + JSON.stringify(v)).join('\n') + '\n' : '')
console.log(txt); writeFileSync(ROOT + '/shots/verify-result.txt', txt + '\nDONE ' + new Date().toISOString() + '\n')
process.exit(fail ? 1 : 0)
