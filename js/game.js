// ゲームの進行（タイトル→遊び方→開始の演出→レーザー→結果）・当たり判定の実行・音・画面。
// 体の姿勢は body.js だけが決める。ここは体を読んで、レーザーを動かし、当たったかを数える（指示書44章の 9〜11）
import { ZS, Z_END, NEAR, NC, COLLIDERS, LASER_R, capsulesOf, segSeg, lastST, lineAt, PATTERNS, needToClear, planGroup, diffAt, makeAutoRun, standDev, STAND_TOL, RESET_COST } from './laser-core.js?v=3'
import { buildLaserView } from './laser-view.js?v=3'

const $ = s => document.querySelector(s)
const S = () => (typeof Snd !== 'undefined' ? Snd : null)
const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const GROUP = p => p // 部位の分け（頭・胸・腰・右肩・右腕・右手・右足・右の靴…）

export function createGame(o) {
  const { THREE, scene, body, room, renderer, canvas, store } = o
  const view = buildLaserView(scene)
  const sfx = { warn: 'snd/warn.mp3', form: 'snd/form.mp3', pass: 'snd/pass.mp3', zap: 'snd/zap.mp3', boot: 'snd/boot.mp3', count: 'snd/count.mp3', dodge: 'snd/dodge.mp3', near: 'snd/near.mp3', door: 'snd/door.mp3', thud: 'snd/thud.mp3', clear: 'snd/clear.mp3', over: 'snd/over.mp3', cloth: 'snd/cloth.mp3', grunt: ['snd/grunt_01.mp3', 'snd/grunt_02.mp3', 'snd/grunt_03.mp3'] }
  S()?.def(sfx)
  const play = (k, opt) => S()?.play(k, opt)
  let muted = store.get('ll_mute') === '1'; S()?.setMute(muted)
  // 音を起こす: iPhone の WebKit は指の pointerdown では AudioContext を起こせない（touchend・click が要る）。全部で init する（2回目以降は止まっていれば resume だけ）
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click']) addEventListener(ev, () => { const s = S(); if (s) { s.init(); if (!s.loops.hum && G.mode !== 'title') s.loop('hum', 'snd/hum.mp3', VOL.hum) } }, true)
  // BGM と持続音（2026-12-20 本人「音も入れてよ」「レーザーの効果音はびぃぃぃんって感じやろ」）。音量は素材をどれも約 -16 LUFS にそろえた上での倍率
  const VOL = { bgm: 0.3, bgmPractice: 0.2, bgmResult: 0.14, hum: 0.12, beamMin: 0.12, beamMax: 0.55 }
  function music(v) { // 曲は頭から鳴らし直さない（流れている時は音量だけ変える）
    const s = S(); if (!s) return; s.init(); const l = s.loops.bgm
    if (!v) { if (l) s.loop('bgm', null, 0, 0.8); return }
    if (l && l.node) { l.vol = v; const g = l.g.gain; g.cancelScheduledValues(s.now()); g.setTargetAtTime(v, s.now(), 0.3) } else if (l) l.vol = v; else s.loop('bgm', 'snd/bgm.mp3', v, 0.8)
  }
  // レーザーの持続音（電気のうなり）: 形成で低い音から立ち上がり、近づくほど高く大きくなる。消えたら静かに止む
  let beamOn = false
  function beamSound() {
    const s = S(); if (!s || !s.ctx) return
    let c = -1; for (const L of G.lasers) if (L.phase === 'form') c = Math.max(c, 0); else if (L.phase === 'move' && L.z > -1.5) c = Math.max(c, 1 - Math.min(1, Math.max(0, L.z / ZS)))
    if (c >= 0 && !beamOn) { beamOn = true; if (!s.loops.beam) s.loop('beam', 'snd/beam.wav', 0.0001, 0.05) }
    const l = s.loops.beam; if (!l || !l.node) return
    const t = s.now(), gain = c < 0 ? 0.0001 : VOL.beamMin + (VOL.beamMax - VOL.beamMin) * Math.pow(c, 1.5), rate = c < 0 ? 0.6 : 0.72 + 0.5 * c
    l.g.gain.setTargetAtTime(gain, t, c < 0 ? 0.12 : 0.05); l.node.playbackRate.setTargetAtTime(rate, t, c < 0 ? 0.2 : 0.06)
    if (c < 0) beamOn = false
  }

  // ---------------------------------------------------------------- 状態
  const G = {
    mode: 'title', paused: false, t: 0, phaseT: 0, run: [], idx: 0, groups: [], lasers: [], dodged: 0, near: 0, total: 0, lv: 1,
    hit: null, introLen: 0, shotWanted: false, shot: '', howSeen: false, howFor: 'play', howPage: 0, holdBody: false, best: null, result: null, nextAt: 0, practiceLaser: false,
    stats: { hits: 0, passes: 0, samples: 0, plans: [], noPlan: 0 },
  }
  try { G.best = JSON.parse(store.get('ll_best') || 'null') } catch (e) { G.best = null }
  const capsNow = new Float64Array(NC * 6), capsPrev = new Float64Array(NC * 6), capsLerp = new Float64Array(NC * 6)
  let capsInit = false

  // ---------------------------------------------------------------- レーザー（1本ずつ）
  function spawnGroup(p, mirror, practice) {
    const grp = { p, mirror, lasers: [], passed: false, practice, t0: G.t }
    for (const spec of p.lasers) {
      const L = { spec, mirror, grp, phase: 'warn', tw: 0, z: ZS, zP: ZS, u: 0, line: new Float64Array(4), lineP: new Float64Array(4), v: ZS / p.app, minGap: 1e9, minPart: null, minPt: null, gaps: {}, passed: false, sounded: false }
      lineAt(spec, ZS, mirror, L.line); L.lineP.set(L.line)
      grp.lasers.push(L); G.lasers.push(L)
    }
    G.groups.push(grp)
    play('warn', { vol: 0.7 }); room.setAlarm(true)
    return grp
  }
  // 姿勢で決めるレーザー: 予告を出すこの瞬間の体を読んで線を決める（laser-core.js の planGroup）
  // 前の組がまだ来ている間に決める時は、その組が体を抜けるまで動けない分を、逃げ道を作れる秒から引く
  const SLOWS = [0, 0.8, 1.6, 2.4, 3.2, 4.0]
  function arrivalOf(g) { return g.t0 + g.p.warn + 0.18 + g.p.app }
  function planNow(slot, practice) {
    const D = diffAt(slot.k), down = body.state !== 'stand'
    const app = D.app + (down ? 1.6 : 0), warn = D.warn // 倒れている時は起き上がる分だけ遅く来る
    let busyFor = 0; for (const g of G.groups) if (!g.passed && !g.practice) busyFor = Math.max(busyFor, arrivalOf(g) - G.t)
    // 逃げ道を作れる秒 = 予告＋接近 − 前の組を抜けるまで − 反応 0.6 秒 − 倒れていれば起き上がり − 立った姿勢から外れていれば姿勢リセットの分
    // 逃げ道の姿勢を置く場所: そのままなら今の足の位置。姿勢リセット・起き上がりを挟むなら、リセットは足を通路の真ん中へ戻すので真ん中（0）
    const footX = down ? Math.max(-0.6, Math.min(0.6, body.T.x)) : body.footMid(0)
    const needReset = down || standDev(capsNow, footX) > STAND_TOL
    const anchorX = needReset ? [footX, footX * 0.5, 0] : footX // リセットは足を真ん中へ踏み直すが、戻りきらないこともある（今の位置〜真ん中のどこでも抜けられる物だけ）
    const budget = warn + 0.18 + app - busyFor - 0.6 - (down ? 1.9 : needReset ? RESET_COST : 0)
    const last = G.groups.length ? G.groups[G.groups.length - 1].p.lasers : G.lastLasers
    // 今の姿勢から間に合う逃げ道が無ければ、遅く来るレーザーにして逃げ道を作る時間を足す（低くかがんだままの時など）
    const plan = planGroup({ caps: capsNow, anchorX, footX, n: slot.n, k: slot.k, budget, slows: SLOWS, last, first: slot.first })
    if (!plan) return null
    const slow = plan.slow
    G.lastLasers = plan.lasers
    if (!practice) G.stats.plans.push({ i: G.idx, k: +slot.k.toFixed(2), n: plan.lasers.length, esc: plan.escapes.length, relaxed: plan.relaxed, slow, need: +plan.need.toFixed(3), budget: +(budget + slow).toFixed(2), busyFor: +busyFor.toFixed(2), down, t: +G.t.toFixed(2) })
    return { id: 'auto', lv: slot.lv || 1, warn, app: app + slow, gap: 0, mirror: false, auto: true, lasers: plan.lasers, escapes: plan.escapes.slice().sort((x, y) => y.gap - x.gap).map(e => e.id), anchorX: footX } // 逃げ道は隙間の広い順
  }
  function spawnAuto(slot) {
    const p = planNow({ ...slot, first: G.idx === 0 }, false)
    if (!p) { G.stats.noPlan++; G.nextAt = G.t + 0.25; return } // 逃げ道のある線が無ければ出さない（少し待って今の姿勢で決め直す）
    if (p.lasers.length !== slot.n) { G.total += p.lasers.length - slot.n; slot.n = p.lasers.length }
    G.idx++; G.lv = slot.lv
    const g = spawnGroup(p, false, false)
    const nx = G.run[G.idx]
    if (nx && nx.auto) G.nextAt = arrivalOf(g) - diffAt(nx.k).lead
  }
  const _seg = new Float64Array(4)
  // 1ステップ分のレーザーを動かして、体との接触を掃引で調べる（前のコマ→今のコマの間を 1cm ごとに、体の姿勢も同じ割合で補間）
  function stepLasers(dt) {
    let bodyMinZ = 1e9, bodyMaxZ = -1e9
    for (let i = 0; i < NC; i++) { const k = i * 6, r = COLLIDERS[i].r; bodyMinZ = Math.min(bodyMinZ, capsNow[k + 2] - r, capsNow[k + 5] - r); bodyMaxZ = Math.max(bodyMaxZ, capsNow[k + 2] + r, capsNow[k + 5] + r) }
    for (const L of G.lasers) {
      L.tw += dt
      if (L.phase === 'warn') { if (L.tw >= L.grp.p.warn) { L.phase = 'form'; L.tw = 0; play('form', { vol: 0.5 }); const sb = S()?.loops.beam; if (sb && sb.node) sb.node.playbackRate.setValueAtTime(0.5, S().now()) } continue }
      if (L.phase === 'form') { L.u = Math.min(1, L.tw / 0.18); if (L.u >= 1) { L.phase = 'move'; L.tw = 0; if (!G.lasers.some(M => M.phase === 'warn')) room.setAlarm(null) } continue }
      if (L.phase !== 'move') continue
      L.zP = L.z; L.lineP.set(L.line); L.z -= L.v * dt; lineAt(L.spec, L.z, L.mirror, L.line)
      if (!L.sounded && L.z < 1.2) { L.sounded = true; play('pass', { vol: 0.5 }) }
      // 体の奥行きの範囲に入っている時だけ細かく調べる
      const zHi = Math.max(L.zP, L.z), zLo = Math.min(L.zP, L.z)
      if (zLo > bodyMaxZ + 0.01 || zHi < bodyMinZ - 0.01) { if (!L.passed && L.z < bodyMinZ - 0.05) pass(L); continue }
      const n = Math.max(1, Math.ceil((zHi - zLo) / 0.01))
      for (let s = 1; s <= n; s++) {
        const f = s / n, z = L.zP + (L.z - L.zP) * f
        for (let j = 0; j < 4; j++) _seg[j] = L.lineP[j] + (L.line[j] - L.lineP[j]) * f
        for (let j = 0; j < NC * 6; j++) capsLerp[j] = capsPrev[j] + (capsNow[j] - capsPrev[j]) * f
        G.stats.samples++
        for (let i = 0; i < NC; i++) {
          const k = i * 6, r = COLLIDERS[i].r
          const za = capsLerp[k + 2], zb = capsLerp[k + 5]
          if (Math.min(za, zb) - r > z || Math.max(za, zb) + r < z) continue
          const d = segSeg(capsLerp[k], capsLerp[k + 1], za, capsLerp[k + 3], capsLerp[k + 4], zb, _seg[0], _seg[1], z, _seg[2], _seg[3], z) - r - LASER_R
          const g = GROUP(COLLIDERS[i].part)
          if (d < (L.gaps[g] ?? 1e9)) L.gaps[g] = d
          if (d < L.minGap) { const [, tt] = lastST(); L.minGap = d; L.minPart = COLLIDERS[i].part; L.minPt = [_seg[0] + (_seg[2] - _seg[0]) * tt, _seg[1] + (_seg[3] - _seg[1]) * tt, z] }
          if (d < 0) return hitBy(L, i, f)
        }
      }
      if (!L.passed && L.z < bodyMinZ - 0.05) pass(L)
    }
    // 消す
    for (let i = G.lasers.length - 1; i >= 0; i--) if (G.lasers[i].z < Z_END) G.lasers.splice(i, 1)
    for (let i = G.groups.length - 1; i >= 0; i--) { const g = G.groups[i]; if (g.lasers.every(L => L.passed || L.z < Z_END)) { if (!g.passed) { g.passed = true; groupPassed(g) } if (g.lasers.every(L => L.z < Z_END)) G.groups.splice(i, 1) } }
  }
  function pass(L) {
    L.passed = true; G.stats.passes++
    if (L.grp.practice) return
    G.dodged++
    if (L.minGap < NEAR) { G.near++; play('near', { vol: 0.8 }); play('cloth', { vol: 0.5 }); G.nearFx = 0.35; G.nearPt = L.minPt }
  }
  function groupPassed(g) {
    if (g.practice) { G.practiceLaser = false; return }
    play('dodge', { vol: 0.45 })
    if (!g.p.auto) G.nextAt = G.t + g.p.gap
  }
  function hitBy(L, i, f) {
    G.stats.hits++
    const part = COLLIDERS[i].part
    // あと何 cm: 当たったカプセルが線の片側へ抜けるのに要る量（同じ部位の他のカプセルも含めて最大）
    let need = 0
    for (let j = 0; j < NC; j++) if (COLLIDERS[j].part === part) need = Math.max(need, needToClear(capsLerp, j, _seg))
    // 近くを抜けていた別の部位（「頭は避けたのに」）
    let nearPart = null, best = 0.08
    for (const g in L.gaps) { const gap = L.gaps[g]; if (g !== GROUP(part) && gap >= 0 && gap < best) { best = gap; nearPart = g } }
    const idxs = []; for (let j = 0; j < NC && idxs.length < 3; j++) if (COLLIDERS[j].part === part) idxs.push(j)
    const [, tt] = lastST()
    const pt = new THREE.Vector3(_seg[0] + (_seg[2] - _seg[0]) * tt, _seg[1] + (_seg[3] - _seg[1]) * tt, L.zP + (L.z - L.zP) * f)
    L.z = pt.z; lineAt(L.spec, L.z, L.mirror, L.line)
    G.hit = { part, need, nearPart, unstable: body.state !== 'stand' || body.comMargin < -0.01, practice: L.grp.practice, kind: L.spec.k, pattern: L.grp.p.id, pt: pt.toArray(), idxs, t: G.t }
    view.showHit(capsLerp, idxs, pt)
    play('zap', { vol: 0.9 }); play('grunt', { vol: 0.75, delay: 0.05 }); S()?.duck(0.35, 1.2)
    flash(L.grp.practice ? 0.35 : 0.8)
    if (L.grp.practice) { for (const M of L.grp.lasers) M.phase = 'stop'; G.practiceHitT = 0.9; return }
    for (const M of G.lasers) M.phase = M.phase === 'move' ? 'stop' : M.phase === 'warn' ? 'gone' : M.phase
    G.lasers = G.lasers.filter(M => M.phase !== 'gone')
    G.mode = 'dying'; G.phaseT = 0; G.holdBody = true; G.shotWanted = true; o.onInput(false)
    room.setAlarm(true)
  }
  function flash(a) { const f = $('#flash'); f.style.transition = 'none'; f.style.opacity = a; requestAnimationFrame(() => { f.style.transition = 'opacity .6s'; f.style.opacity = 0 }) }

  // ---------------------------------------------------------------- 1ステップ（固定 1/60 秒。main.js の tick から体のステップの後に呼ぶ）
  function step(dt) {
    if (G.paused) return
    capsulesOf(body.wp, body.wq, capsNow); if (!capsInit) { capsPrev.set(capsNow); capsInit = true }
    G.phaseT += dt
    if (G.mode === 'intro') intro(dt)
    if (G.mode === 'play') {
      G.t += dt
      const busy = G.groups.some(g => !g.passed && !g.practice), r = G.run[G.idx]
      if (r && r.auto ? G.t >= G.nextAt : !busy && G.t >= G.nextAt) {
        if (r && r.auto) spawnAuto(r)
        else if (r) { G.idx++; G.lv = r.p.lv; spawnGroup(r.p, r.mirror, false) }
        else if (!G.groups.length) return finish(true)
      }
    }
    if (G.mode === 'play' || G.mode === 'practice') stepLasers(dt)
    if (G.mode === 'practice' && G.practiceHitT > 0) { G.practiceHitT -= dt; if (G.practiceHitT <= 0) { view.hideHit(); G.lasers = G.lasers.filter(L => L.grp.practice && L.phase !== 'stop'); G.groups = G.groups.filter(g => g.lasers.some(L => L.phase !== 'stop')); G.practiceLaser = false; room.setAlarm(null) } }
    if (G.mode === 'dying') {
      if (G.phaseT > 0.55 && G.holdBody) { // 力が抜けて倒れる（指示書35章）
        G.holdBody = false; o.releaseAll(); view.hideHit()
        if (body.state === 'stand') body.startFall((Math.random() - 0.5) * 0.2, -0.3)
        play('thud', { vol: 0.7, delay: 0.5 })
      }
      if (G.phaseT > 2.0) finish(false)
    }
    if (G.mode === 'clearing' && G.phaseT > 2.2) showResult()
    capsPrev.set(capsNow)
  }
  function intro(dt) {
    const t = G.phaseT, full = G.introLen > 2.5
    if (full) {
      // 照明が点く（ちらついてから全部）→ 扉が閉まる → 警告灯 → 装置の起動 → 3・2・1
      const ex = t < 0.25 ? 0.12 : t < 0.32 ? 0.8 : t < 0.4 ? 0.2 : t < 0.55 ? 1.05 * (t - 0.4) / 0.15 + 0.2 : 1.05
      renderer.toneMappingExposure = Math.min(1.05, ex)
      if (t >= 0.7 && t - dt < 0.7) play('door', { vol: 0.8 })
      view.setDoors(Math.min(1, Math.max(0, (t - 0.45) / 0.3)))
      if (t >= 1.0 && t - dt < 1.0) room.setAlarm(true)
      if (t >= 1.35 && t - dt < 1.35) play('boot', { vol: 0.6 })
      G.gateGlow = Math.max(0, Math.min(1, (t - 1.35) / 0.4))
    } else G.gateGlow = 1
    const c0 = G.introLen - 1.8
    for (let k = 0; k < 3; k++) { const at = c0 + k * 0.6; if (t >= at && t - dt < at) count(String(3 - k)) }
    if (t >= G.introLen) { count(o.T().go, true); room.setAlarm(null); G.mode = 'play'; G.phaseT = 0; G.t = 0; G.nextAt = 0.4; renderer.toneMappingExposure = 1.05 }
  }
  function count(s, word) {
    const c = $('#count'); c.textContent = s; c.style.fontSize = word ? '44px' : ''; c.classList.remove('go'); void c.offsetWidth; c.classList.add('go')
    play('count', { vol: word ? 0.3 : 0.5, rate: word ? 1.5 : 1 })
  }

  // ---------------------------------------------------------------- 画面の切り替え
  const views = ['#vTitle', '#vHow', '#vResult', '#vPause']
  function showView(id) { for (const v of views) $(v).hidden = v !== id }
  function hud(mode) {
    $('#topPlay').hidden = !(mode === 'play' || mode === 'intro' || mode === 'dying' || mode === 'clearing')
    $('#topPractice').hidden = mode !== 'practice'
    $('#botBar').hidden = !(mode === 'play' || mode === 'intro' || mode === 'practice' || mode === 'dying' || mode === 'clearing')
    $('#bLaser').hidden = mode !== 'practice'
    $('#hint').hidden = mode !== 'practice'
  }
  function clearLasers() { G.lasers = []; G.groups = []; view.hideHit(); G.hit = null; G.practiceLaser = false; room.setAlarm(null) }
  function toTitle() {
    G.mode = 'title'; G.paused = false; clearLasers(); o.releaseAll(); body.reset(true); capsInit = false
    view.setDoors(0); G.gateGlow = 0; renderer.toneMappingExposure = 1.05
    showView('#vTitle'); hud('title'); o.onInput(false); renderBest(); music(0); S()?.loop('hum', null)
  }
  function startRun(full) {
    clearLasers(); o.releaseAll(); body.reset(true); capsInit = false
    G.run = makeAutoRun(); G.total = G.run.reduce((s, r) => s + (r.auto ? r.n : r.p.lasers.length), 0); G.lastLasers = null; G.stats.plans = []; G.stats.noPlan = 0
    G.idx = 0; G.dodged = 0; G.near = 0; G.t = 0; G.lv = 1; G.result = null; G.shot = ''
    G.mode = 'intro'; G.phaseT = 0; G.introLen = full ? 3.4 : 1.9; G.paused = false
    view.setDoors(full ? 0 : 1); if (full) renderer.toneMappingExposure = 0.12
    showView(null); hud('intro'); o.onInput(true)
    const s = S(); if (s) { s.init(); s.loop('hum', 'snd/hum.mp3', VOL.hum) } music(VOL.bgm)
  }
  function startPractice() {
    clearLasers(); o.releaseAll(); body.reset(true); capsInit = false
    G.mode = 'practice'; G.paused = false; view.setDoors(1); G.gateGlow = 0.4; renderer.toneMappingExposure = 1.05
    showView(null); hud('practice'); o.onInput(true); music(VOL.bgmPractice)
  }
  function finish(clear) {
    if (clear) { G.mode = 'clearing'; G.phaseT = 0; view.setDoors(0); play('clear', { vol: 0.8 }); room.setAlarm(false); G.result = { clear: true }; o.onInput(false); return }
    showResult()
  }
  function showResult() {
    const clear = G.mode === 'clearing'
    G.mode = 'result'; o.onInput(false); o.releaseAll()
    if (!clear) play('over', { vol: 0.6 })
    const rec = { d: G.dodged, t: Math.round(G.t * 10) / 10, n: G.near, c: clear }
    const better = !G.best || rec.d > G.best.d || (rec.d === G.best.d && rec.t > G.best.t)
    if (better) { G.best = rec; store.set('ll_best', JSON.stringify(rec)) }
    G.result = { clear, rec, newBest: better, hit: G.hit }
    renderResult(); showView('#vResult'); hud('result'); music(VOL.bgmResult)
  }
  function lineSpans(el, parts) { el.textContent = ''; for (const p of parts) { const s = document.createElement('span'); s.textContent = p; el.appendChild(s) } }
  function hitTexts() {
    const T = o.T(), h = G.result.hit
    if (G.result.clear || !h) return { line: T.clearLine(G.total), need: '' }
    const name = k => T.hitParts[k] || k
    return { line: T.hitLine(name(h.part), h.nearPart && name(h.nearPart), h.unstable), need: h.need > 0.002 ? T.needLine(Math.max(1, Math.ceil(h.need * 100))) : '' }
  }
  function renderResult() {
    if (!G.result) return
    const T = o.T(), r = G.result, tx = hitTexts()
    $('#rHead').textContent = r.clear ? T.clear : T.over; $('#rHead').classList.toggle('clear', r.clear)
    lineSpans($('#rLine'), tx.line); $('#rNeed').textContent = tx.need; $('#rNeed').hidden = !tx.need
    $('#rDodge').textContent = `${r.rec.d}/${G.total}`; $('#rTime').textContent = fmt(r.rec.t); $('#rNear').textContent = r.rec.n
    $('#rBest').textContent = G.best ? G.best.d : r.rec.d; $('#rNew').textContent = r.newBest && r.rec.d > 0 ? T.newBest : ''
    const img = $('#rShot'); img.hidden = !G.shot; if (G.shot) img.src = G.shot
  }
  function renderBest() { const T = o.T(); $('#tBest').textContent = G.best ? T.bestLine(G.best.d, fmt(G.best.t)) : '' }

  // 遊び方（数ページ＋下に広告。次へボタンは全ページ同じ要素・同じ位置）
  const ICONS = {
    drag: '<svg viewBox="0 0 56 56" fill="none" stroke="#eef1f4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="22" cy="11" r="5"/><path d="M22 16v16M22 32l-6 14M22 32l6 14M12 22l10-3 10 3"/><circle cx="40" cy="14" r="7" stroke="#ffb547"/><path d="M34 13l-8-1" stroke="#ffb547" stroke-dasharray="2 3"/></svg>',
    chain: '<svg viewBox="0 0 56 56" fill="none" stroke="#eef1f4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="33" cy="10" r="5"/><path d="M31 15c-4 6-5 11-4 17M27 32l-5 15M27 32l7 15M29 19l-12 4"/><path d="M40 8l6-2M42 14l5 1" stroke="#ffb547"/></svg>',
    gate: '<svg viewBox="0 0 56 56" fill="none" stroke-linecap="round"><rect x="6" y="6" width="44" height="44" rx="3" stroke="#59616c" stroke-width="3"/><path d="M8 24h40" stroke="#ff3b30" stroke-width="3"/><path d="M8 24h40" stroke="#ff3b30" stroke-width="9" opacity=".25"/><path d="M50 24l4 0" stroke="#ff3b30" stroke-width="2" stroke-dasharray="2 2"/></svg>',
    hit: '<svg viewBox="0 0 56 56" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="10" r="5" stroke="#eef1f4" stroke-width="2.4"/><path d="M24 15v17M24 32l-6 14M24 32l6 14M24 20l14-4" stroke="#eef1f4" stroke-width="2.4"/><path d="M4 17h48" stroke="#ff3b30" stroke-width="2.6"/><circle cx="37" cy="16" r="5" stroke="#ff3b30" stroke-width="2"/></svg>',
    hold: '<svg viewBox="0 0 56 56" fill="none" stroke="#eef1f4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="20" cy="12" r="5"/><path d="M20 17v15M20 32l-6 14M20 32l6 14M20 21l12-9"/><circle cx="34" cy="10" r="5" stroke="#9fd3ff"/><path d="M44 30h8M48 26v8" stroke="#9fd3ff" opacity="0"/></svg>',
    rise: '<svg viewBox="0 0 56 56" fill="none" stroke="#eef1f4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="40" r="4.5"/><path d="M15 42h22l10 4M24 42l6-8" /><path d="M40 12v14M34 18l6-6 6 6" stroke="#ffb547"/></svg>',
  }
  function renderHow() {
    const T = o.T(), pg = T.how[G.howPage], last = G.howPage === T.how.length - 1
    $('#hH').textContent = pg.h
    $('#hItems').innerHTML = pg.items.map(([ic, a, b]) => `<div class="item">${ICONS[ic]}<p>${a}<small>${b}</small></p></div>`).join('')
    $('#hPg').textContent = `${G.howPage + 1} / ${T.how.length}`
    $('#bHowNext span').textContent = last ? (G.howFor === 'play' ? T.play : T.close) : T.next
  }
  // 次へのボタンが全ページ同じ位置に来るよう、説明の欄はいちばん背の高いページに合わせる（言語・画面幅で変わるので開くたびに測る）
  function openHow(forWhat) {
    G.howFor = forWhat; G.mode = 'how'; showView('#vHow'); const box = $('#hItems'); box.style.minHeight = ''
    let mh = 0; for (G.howPage = o.T().how.length - 1; G.howPage >= 0; G.howPage--) { renderHow(); mh = Math.max(mh, box.offsetHeight) }
    G.howPage = 0; box.style.minHeight = mh + 'px'; renderHow()
  }
  $('#bHowNext').addEventListener('click', () => {
    const T = o.T()
    if (G.howPage < T.how.length - 1) { G.howPage++; renderHow(); play('cloth', { vol: 0.3 }); return }
    G.howSeen = true
    if (G.howFor === 'play') startRun(true); else toTitle()
  })
  $('#bStart').addEventListener('click', () => { if (!G.howSeen) openHow('play'); else startRun(true) })
  $('#bHow').addEventListener('click', () => openHow('title'))
  $('#bPractice').addEventListener('click', startPractice)
  $('#bHome').addEventListener('click', toTitle); $('#bHome2').addEventListener('click', toTitle)
  $('#bRetry').addEventListener('click', () => startRun(false))
  $('#bPause').addEventListener('click', () => setPause(true))
  $('#bResume').addEventListener('click', () => setPause(false))
  $('#bQuit').addEventListener('click', toTitle)
  $('#bLaser').addEventListener('click', () => {
    if (G.mode !== 'practice' || G.practiceLaser) return
    const p = planNow({ k: 0.15, n: 1, lv: 1 }, true); if (!p) return // 練習でも今の姿勢を狙う
    G.practiceLaser = true; spawnGroup(p, false, true)
  })
  $('#bSnd').addEventListener('click', () => { muted = !muted; store.set('ll_mute', muted ? '1' : '0'); S()?.setMute(muted); syncSnd() })
  function syncSnd() { $('#sndWave').toggleAttribute('hidden', muted); $('#sndX').toggleAttribute('hidden', !muted) }
  syncSnd()
  $('#bShare').addEventListener('click', () => {
    const T = o.T(), r = G.result; if (!r) return
    const text = T.share(r.clear, r.clear ? G.total : r.rec.d, r.clear ? '' : hitTexts().line.join('').trim()) + '\n#LaserLimbo'
    const by = ({ ja: '作', ko: '제작' }[(document.documentElement.lang || '').slice(0, 2)] || 'by') + ' @ktomo_dev'
    const withBy = text.replace(/\n(#[^\n]*)$/, '\n' + by + '\n$1')
    open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(withBy) + '&url=' + encodeURIComponent('https://tom3games.com/play/laser-limbo/'), '_blank')
  })
  function setPause(b) {
    if (b && !(G.mode === 'play' || G.mode === 'intro' || G.mode === 'practice')) return
    G.paused = b; showView(b ? '#vPause' : null); if (b) o.releaseAll()
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && (G.mode === 'play' || G.mode === 'intro')) setPause(true) })

  // ---------------------------------------------------------------- 描画の前後
  function frame(dt) {
    if (G.nearFx > 0) G.nearFx -= dt
    beamSound()
    // 遊んでいる間の表示（数字だけ）
    if (!$('#topPlay').hidden) { $('#hDodge').textContent = `${G.dodged}/${G.total}`; $('#hLv').textContent = G.lv; $('#hTime').textContent = fmt(G.t) }
  }
  const list = []
  function draw() {
    list.length = 0
    for (const L of G.lasers) list.push(L.phase === 'gone' ? null : L)
    view.update(1 / 60, list, G.gateGlow || 0)
    if (G.nearFx > 0 && G.nearPt && G.mode !== 'dying') { view.spark.visible = true; view.spark.position.set(...G.nearPt); const s = 0.25 + G.nearFx; view.spark.scale.set(s, s, 1) }
    else if (G.mode !== 'dying' && !(G.practiceHitT > 0)) view.spark.visible = false
  }
  function afterRender() {
    if (!G.shotWanted) return
    G.shotWanted = false
    try { // 当たった瞬間の画（結果画面に出す）。縦長の画面は真ん中を切り出す
      const w = canvas.width, h = canvas.height, sw = Math.min(w, Math.round(h * 0.75)), sh = Math.min(h, Math.round(sw * 1.0))
      const c = document.createElement('canvas'), k = Math.min(1, 480 / sw); c.width = Math.round(sw * k); c.height = Math.round(sh * k)
      const k2 = w / canvas.clientWidth, hp = G.hit && o.toScreen ? o.toScreen(new THREE.Vector3(...G.hit.pt)) : null // 当たった所を真ん中に
      const cx = hp ? hp.x * k2 : w / 2, cy = hp ? hp.y * k2 : h * 0.45
      c.getContext('2d').drawImage(canvas, Math.min(w - sw, Math.max(0, cx - sw / 2)), Math.min(h - sh, Math.max(0, cy - sh / 2)), sw, sh, 0, 0, c.width, c.height)
      G.shot = c.toDataURL('image/jpeg', 0.82)
    } catch (e) { G.shot = '' }
    if (G.mode === 'result') renderResult()
  }
  function applyText() { renderBest(); if (G.mode === 'how') renderHow(); if (G.mode === 'result') renderResult() }

  toTitle()
  return {
    G, view, step, frame, draw, afterRender, applyText, toTitle, startRun, startPractice, setPause, openHow,
    get mode() { return G.mode }, holdBody: () => G.holdBody || G.paused, inputOn: () => G.mode === 'play' || G.mode === 'intro' || G.mode === 'practice',
    spawn: (id, mirror = false, practice = false) => spawnGroup(PATTERNS.find(p => p.id === id), mirror, practice),
    spawnPattern: (p, mirror = false, practice = true) => spawnGroup(p, mirror, practice),
    planNow,
    caps: () => capsNow,
  }
}
