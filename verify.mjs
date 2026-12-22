import './mute-auto.mjs'
// 検査: node verify.mjs  （chromium と webkit。サーバは VPORT=8872 で自分で立てる）
import { MUTE_LAUNCH, muteContext } from './mute.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
const ROOT = import.meta.dirname; mkdirSync(ROOT + '/shots', { recursive: true })
for(const f of readdirSync(ROOT+'/js').filter(f=>f.endsWith('.js'))) {
  if (/\(\?<([=!])/.test(readFileSync(ROOT+'/js/'+f,'utf8'))) throw Error('lookbehind '+f)
}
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
    const r = await p.evaluate(async () => { const { Body, N, NODES } = await import('./js/body.js?v=7'); const { sweep } = await import('./tools/sweep-core.mjs?v=1'); const { out, ...s } = sweep({ Body, N, NODES, V: LL.THREE.Vector3 }); H.rest(); return s })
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
  await t(P('通常はドラッグ無効・一時停止中は時計も技も止まる'),async()=>{
    await p.evaluate(()=>LL.step(220))
    const ok=await p.evaluate(()=>!LL.inputOn && LL.game.mode==='play' && !document.querySelector('#pad').hidden && document.querySelector('#botBar').hidden)
    expect(ok,'play')
    await p.tap('#bPause')
    expect(await p.evaluate(()=>{
      const a=LL.game.G.action,t=a.age,d=a.distance
      LL.step(120)
      return LL.game.G.paused && a.age===t && a.distance===d && !a.move
    }),'pause')
    await p.tap('#bResume')
  })
  await t(P('背後のカメラ・足と腕の振り・距離と連動する床・前方からのレーザー'),async()=>{
    const r=await p.evaluate(()=>{
      const a=LL.game.G.action
      LL.step(0)
      const z=LL.corridor.root.position.z, d=a.distance, gate=a.gateZ
      const frame=()=>[LL.N.ankleR,LL.N.handR,LL.N.pelvis].map((j,i)=>LL.body.wp[j][i===2?'y':'z'])
      const poses=[]
      for(let i=0;i<24;i++) { LL.step(2); poses.push(frame()) }
      const ranges=frame().map((_,j)=>Math.max(...poses.map(x=>x[j]))-Math.min(...poses.map(x=>x[j])))
      const facing=new LL.THREE.Vector3(0,0,-1).applyQuaternion(LL.body.wq[LL.N.pelvis])
      return {ranges,back:LL.camera.position.z<0 && LL.camera.position.y>2 && facing.z>.95,
        ground:Math.abs((z-LL.corridor.root.position.z)-(a.distance-d))<.001,
        ahead:LL.corridor.root.visible && LL.game.view.gate.visible && a.beams[0].z<gate && a.beams[0].z>0}
    })
    expect(r.back && r.ground && r.ahead && r.ranges[0]>.7 && r.ranges[1]>.35 && r.ranges[2]>.05,r)
  })
  await t(P('タッチで反り避け→着地後も走る→次の組で被弾・吹き飛び・距離と自己ベスト'),async()=>{
    await p.evaluate(()=>{
      window.realTouch=false
      document.querySelector('#pad').addEventListener('pointerdown',e=>{
        window.realTouch=e.isTrusted && e.pointerType==='touch'
      },true)
      const r=LL.game.G.action
      LL.step(r.wave.aim-r.age)
    })
    await p.tap('[data-move="limbo"]')
    const hit=await p.evaluate(()=>{
      const g=LL.game.G,a=g.action, start=a.distance
      LL.step(35)
      const pose=LL.body.wp[LL.N.head].y, mid=a.distance
      LL.step(50)
      const running=!a.move && LL.body.wp[LL.N.head].y>1.4 && start<mid && mid<a.distance
      for(let i=0;i<500 && g.mode==='play';i++) LL.sim(1)
      LL.step(0)
      return {touch:window.realTouch,pose,running,d:g.dodged,meters:Math.floor(a.distance),
        hud:document.querySelector('#hDodge').textContent,mode:g.mode,part:g.hit?.part,shot:g.shot.length}
    })
    expect(hit.touch && hit.pose<1 && hit.running && hit.d===1 && hit.part && hit.mode==='dying' &&
      hit.shot>100 && hit.meters>25 && hit.hud===hit.meters+'m',hit)
    const result=await p.evaluate(()=>{
      LL.step(34)
      const air=LL.body.state==='air' && LL.body.T.z<-.5
      LL.step(90)
      const $=s=>document.querySelector(s)
      return {air,mode:LL.game.mode,state:LL.body.state,score:$('#rHead').textContent,best:$('#rBest').textContent,
        rec:JSON.parse(localStorage.getItem('ll_run_best')),shot:!$('#rShot').hidden}
    })
    expect(result.air && result.mode==='result' && result.state==='down' && result.score===hit.hud &&
      result.best===hit.hud && result.rec.meters===hit.meters && result.rec.d===1 && result.shot,result)
    return hit
  })
  await t(P('リトライ・早押しで被弾・長いほうの記録を保持'),async()=>{
    const best=await p.textContent('#rBest')
    await p.tap('#bAgain')
    const ok=await p.evaluate(()=>{LL.step(120);return LL.game.mode==='play' && LL.game.G.action.age<10})
    expect(ok,'retry')
    await p.tap('[data-move="limbo"]')
    expect(await p.evaluate(best=>{
      const id=LL.game.G.action.move
      LL.step(320)
      return id==='limbo' && LL.game.mode==='result' && !LL.game.G.dodged &&
        document.querySelector('#rBest').textContent===best && LL.game.G.meters<LL.game.G.best.meters
    },best),'early')
  })
  await t(P('6技を実タッチ・旧上限の先も加速して継続・放置で被弾'),async()=>{
    await p.tap('#bAgain')
    const seen=new Set()
    for(let i=1;i<=36;i++){
      const id=await p.evaluate(index=>{
        const a=LL.game.G.action
        for(let j=0;j<500 && (!a.wave||a.index<index) && !a.hit;j++) LL.sim(1)
        if(a.hit || !a.wave || a.index!==index) throw Error('wave '+index)
        LL.step(a.wave.aim-a.age)
        return a.wave.id
      },i)
      await p.tap('[data-move="'+id+'"]')
      expect(await p.evaluate(id=>LL.game.G.action.move===id,id),id)
      if(!seen.has(id)) {
        await p.evaluate(()=>LL.step(35))
        await p.screenshot({path:ROOT+'/shots/action-'+name+'-'+id+'.png'})
        seen.add(id)
      }
    }
    const r=await p.evaluate(()=>{
      const g=LL.game.G,a=g.action
      for(let i=0;i<200 && a.index===36;i++) LL.sim(1)
      LL.step(0)
      const next=g.mode==='play' && a.index===37 && a.speed>7 && a.beams.length===4 && a.dodged>48
      LL.step(250)
      return {next,mode:g.mode,meters:g.meters,best:g.best.meters,head:document.querySelector('#rHead').textContent}
    })
    expect(seen.size===6 && r.next && r.meters>500 && r.best===r.meters && r.mode==='result' && r.head===r.meters+'m',r)
    return r
  })
  await t(P('P4 当たり判定: 止めた体に 600 本（種類・位置・速さ 2〜25m/s をばらばらに）→ 断面の計算と全部一致（すり抜け・誤判定 0）'), async () => {
    const r = await p.evaluate(async () => {
      const C = await import('./js/laser-core.js?v=5'); const g = LL.game, G = g.G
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
      const C = await import('./js/laser-core.js?v=5'); const g = LL.game, G = g.G; const out = []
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
      const C = await import('./js/laser-core.js?v=5'); const g = LL.game, G = g.G, b = LL.body; const out = []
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
      const C = await import('./js/laser-core.js?v=5'); const g = LL.game, G = g.G, res = []
      for (const dt of [1 / 60, 1 / 30, 1 / 20]) { g.startPractice(); LL.step(10); G.holdBody = true; const h0 = G.stats.hits; g.spawnPattern({ id: 'fast', lv: 1, warn: 0.2, app: 0.6, gap: 0, lasers: [{ k: 'h', y: 1.0 }] }, false, true); LL.advance(1.2, dt); res.push(G.stats.hits > h0 ? G.hit.part + '@' + G.hit.pt[2].toFixed(2) : 'miss'); G.holdBody = false }
      G.lasers = []; G.groups = []; return res
    })
    expect(r.every(x => x !== 'miss') && new Set(r.map(x => x.split('@')[0])).size === 1, r); return r
  })
  // 姿勢で決めるレーザー（2026-12-21 本人「ユーザーの姿勢とかで決めて欲しい。動かないと避けれないってのを連続させたい」）
  await t(P('姿勢で決める: 代表姿勢の全部の形 × 難しさ 0/0.5/1 × 1〜3本 → 止まったままなら必ず当たる・逃げ道0の配置 0 件・決められない 0 件'), async () => {
    const r = await p.evaluate(async () => {
      const C = await import('./js/laser-core.js?v=5'); let s = 3; const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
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
    expect(r.ok === true && r.played >= 5, r); return r
  })
  await t(P('コンソールエラー 0'), async () => { expect(p.errs.length === 0, p.errs.slice(0, 3).join('|')); return true })
  await p.context().close()

  for (const [width,height] of [[360,640],[390,844],[430,932]]) for (const lang of ['ja','en','ko']) {
    await t(P(lang+' '+width+'x'+height+' 全画面・3ページ・タッチ・無音・エラー0'),async()=>{
      const page=await open(browser,{title:true,touch:true,q:'?lang='+lang,ctx:{viewport:{width,height}}})
      try {
        async function inspect(mode,selectors) {
          const issues=await page.evaluate(({mode,selectors,lang})=>{
            LL.step(0)
            const bad=[]
            if((mode==='pause' ? !LL.game.G.paused : LL.game.mode!==mode) || LL.lang()!==lang) bad.push(LL.game.mode+'/'+LL.lang())
            if(document.documentElement.scrollHeight>innerHeight || document.documentElement.scrollWidth>innerWidth) bad.push('scroll')
            for (const el of document.querySelectorAll('.view:not([hidden]),.view:not([hidden]) .wrap'))
              if(el.scrollHeight>el.clientHeight+1) bad.push('scroll '+el.className)
            const list=[]
            for(const el of document.querySelectorAll(selectors)){
              const r=el.getBoundingClientRect(), id=el.id||el.dataset.move||el.className
              if(!r.width||!r.height) continue
              if(r.top<-.5||r.left<-.5||r.bottom>innerHeight+.5||r.right>innerWidth+.5||el.scrollWidth>el.clientWidth+1||(el.tagName==='BUTTON' && el.scrollHeight>el.clientHeight+1)) bad.push('overflow '+id)
              if(el.tagName==='BUTTON' && (r.height<39.5||r.width<39.5)) bad.push('small '+id)
              if(/undefined/.test(el.textContent)) bad.push('text '+id)
              for(const [label,b] of list) if(Math.min(b.right,r.right)-Math.max(b.left,r.left)>1 && Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top)>1) bad.push(label+'/'+id)
              list.push([id,r])
            }
            if(!list.length) bad.push('empty')
            if(mode==='play'||mode==='title'){
              const top=document.querySelector(mode==='play'?'#topPlay':'#tLead').getBoundingClientRect().bottom
              const bottom=document.querySelector(mode==='play'?'#pad':'#tBest').getBoundingClientRect().top
              if(LL.body.wp.some(p=>{
                const {x,y}=LL.screenOf(p.toArray())
                return x<0||x>innerWidth||y<top||y>bottom
              })) bad.push('body')
            }
            if(mode==='play'){
              const buttons=[...document.querySelectorAll('#pad button')]
              if(buttons.length!==6 || buttons.some(b=>!b.querySelector('svg') || b.textContent!==LL.texts[lang].moves[b.dataset.move])) bad.push('moves')
            }
            return bad
          },{mode,selectors,lang})
          expect(!issues.length,[mode,issues])
        }
        await inspect('title','#vTitle button,.logo,.lead,.kicker')
        await page.evaluate(()=>{
          for (const id of ['vTitle','vHow','vResult']) {
            const slot=document.createElement('div')
            slot.id=id+'Ad'
            slot.style.cssText='width:300px;height:250px;flex:none;margin-top:8px'
            document.querySelector('#'+id+' .wrap').appendChild(slot)
          }
        })
        await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))))
        await inspect('title','#vTitle button,.logo,.lead,.kicker,#vTitleAd')
        await page.tap('#bStart')
        let y
        for(let i=0;i<3;i++) {
          await inspect('how','#vHow button,.card,#hPg,#vHowAd')
          const rect=await page.locator('#bHowNext').boundingBox()
          if(i) expect(Math.abs(rect.y-y)<1,'next button moved')
          y=rect.y
          await page.tap('#bHowNext')
        }
        await inspect('intro','#topPlay button,.stat,.moves button,.rail')
        await page.evaluate(()=>LL.step(220))
        await inspect('play','#topPlay button,.stat,.moves button,.rail')
        await page.tap('#bPause')
        await inspect('pause','#vPause p,#vPause button')
        await page.tap('#bResume')
        await page.evaluate(()=>{const a=LL.game.G.action;LL.step(a.wave.aim-a.age)})
        await page.tap('[data-move="flip"]')
        await page.evaluate(()=>{
          for(let i=0;i<80 && LL.game.mode==='play';i++) LL.sim(1)
          LL.step(0)
        })
        expect(await page.evaluate(()=>LL.game.mode==='dying' && LL.game.G.action.move==='flip' && LL.game.G.shot.length>100),'touch')
        await page.evaluate(()=>LL.step(140))
        await page.locator('#rShot').evaluate(el=>el.decode())
        await inspect('result','#vResult button,#rHead,#rLine,#rNeed,#rShot,.rgrid,#rNew,#tmSupport,#tmHome,#vResultAd')
        expect(await page.evaluate(()=>window.__muteOk() && LL.game.G.result.rec.d===0 &&
          LL.game.G.meters>0 && document.querySelector('#rHead').textContent===Math.floor(LL.game.G.action.distance)+'m' &&
          document.querySelector('#rBest').textContent===document.querySelector('#rHead').textContent && LL.game.G.hit?.part && document.querySelector('#rNeed').textContent.includes(LL.texts[LL.lang()].moves.flip)),'mute/hit')
        await page.tap('#bHome2')
        await inspect('title','#vTitle button,.logo,.lead,.kicker,#tBest,#vTitleAd')
        expect((await page.textContent('#tBest')).includes(await page.textContent('#rBest')),'title best')
        await page.tap('#bPractice')
        await inspect('practice','#topPractice button,#botBar button,.ttl')
        expect(!page.errs.length,page.errs)
      } finally { await page.context().close() }
    })
  }
}
try {
  for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
    const browser=await engine.launch(name==='chromium'?{args:[...MUTE_LAUNCH.args,...GL]}:MUTE_LAUNCH)
    try {
      if(!process.env.ONLY2) await suite(name,browser)
      await suite2(name,browser)
    } finally { await browser.close() }
  }
} finally { server.kill() }
const txt = results.join('\n') + `\n\n${pass} ok / ${fail} fail\n` + (info.cams ? '\nカメラ5案（390x844）:\n' + Object.entries(info.cams).map(([k, v]) => k.padEnd(14) + JSON.stringify(v)).join('\n') + '\n' : '')
console.log(txt); writeFileSync(ROOT + '/shots/verify-result.txt', txt + '\nDONE ' + new Date().toISOString() + '\n')
process.exit(fail ? 1 : 0)
