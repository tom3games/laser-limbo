// node tools/auto-bot.mjs [runs=6] [chromium|webkit] : 姿勢で決めるレーザー（2026-12-21）の bot 検査
// 本物の画面で通常モード（もう一回 = startRun(false)）を流し、3つの bot で何本目まで生き残るかを数える。
//  idle  : 何もしない（立ったまま）
//  multi : 予告が出たら 0.35 秒後に、その組の逃げ道（代表姿勢）の1つへ、腰・胸・両手を同時に 1.2m/s で動かす（指4本）。足が違えば先に1本ずつ動かす
//  pc    : multi と同じ姿勢を、1か所ずつ順に（つかみ直し 0.35 秒）作る（マウス1つ）
// 予告の瞬間に「逃げ道が0」の組が出たか（G.stats.plans の esc）と、決め直しの回数（noPlan）も数える
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8876
const RUNS = +(process.argv[2] || 6), ENG = process.argv[3] === 'webkit' ? webkit : chromium
const KINDS = (process.env.KINDS || 'idle,multi,pc').split(',')
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 600))
const br = await ENG.launch({ ...MUTE_LAUNCH, args: ENG === chromium ? [...MUTE_LAUNCH.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] })
const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' }); await muteContext(ctx)
await ctx.addInitScript(() => { try { localStorage.clear() } catch (e) {} })
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message))
await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady, null, { timeout: 60000 })
await p.evaluate(() => LL.pause(true))

async function run(kind, seed) {
  return p.evaluate(async ([kind, seed, ALWAYS]) => {
    const { REF_POSES } = await import('./js/ref-poses.js?v=1')
    const REF = Object.fromEntries(REF_POSES.map(q => [q.id, q])), C = await import('./js/laser-core.js?v=3')
    let s = seed; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647
    const g = LL.game, G = g.G, b = LL.body, V = LL.THREE.Vector3, dt = 1 / 60
    g.startRun(false)
    const log = []; let plan = null, target = null, falls = 0, hitCaps = null, hitAx = 0, hitTarget = null, hitPhase = ''
    const arrival = gr => gr.t0 + gr.p.warn + 0.18 + gr.p.app
    // 逃げ道の姿勢を、代表姿勢を作った時と同じ指の動き（立った姿勢からの相対）で作る。立った姿勢から外れていれば先に姿勢リセット
    function makePlan(pose, needReset) {
      let stages = pose.stages
      if (kind === 'pc') stages = stages.flatMap(st => st.map(x => [x]))
      return { stages, si: 0, f: 0, start: null, wait: 0, reset: needReset }
    }
    function drive() {
      if (!plan) return
      if (plan.reset) { b.getUp(); plan.reset = false; plan.resetting = 0; return }
      if (plan.resetting != null) { plan.resetting += dt; if (plan.resetting < 2 && (b.resetT > 0 || (b.resetSteps && b.resetSteps.length) || b.feet.some(q => q.step))) return; plan.resetting = null } // リセットが終わるまで待つ
      if (plan.wait > 0) { plan.wait -= dt; return }
      const st = plan.stages[plan.si]; if (!st) { plan = null; return }
      if (!plan.start) {
        plan.start = st.map(([id]) => { b.grab(id); return b.tasks.get(id).target.clone() })
        plan.goal = st.map(([, dx, dy, dz], j) => plan.start[j].clone().add(new V(dx, dy, dz)))
        plan.far = Math.max(...plan.goal.map((g, j) => g.distanceTo(plan.start[j]))); plan.f = 0
      }
      plan.f++
      const u = Math.min(1, plan.f * dt * 1.2 / Math.max(plan.far, 1e-3))
      st.forEach(([id], j) => b.drag(id, plan.start[j].clone().lerp(plan.goal[j], u)))
      if (u >= 1 && plan.f * dt >= plan.far / 1.2 + 0.6) { for (const [id] of st) b.release(id); plan.si++; plan.start = null; plan.wait = kind === 'pc' ? 0.35 : 0.1 }
    }
    for (let i = 0; i < 60 * 200 && G.mode !== 'result'; i++) {
      if (kind !== 'idle' && G.mode === 'play') {
        if (b.state === 'down') { b.getUp(); falls++ }
        const live = G.groups.filter(gr => !gr.passed && !gr.practice && gr.p.escapes).sort((a, c) => arrival(a) - arrival(c))
        const cur = live[0]
        if (cur && b.state === 'stand' && (!target || target.g !== cur) && G.t - cur.t0 >= 0.35) {
          const nxt = live[1], both = nxt ? cur.p.escapes.filter(e => nxt.p.escapes.includes(e)) : []
          // 逃げ道は隙間の広い順に並んでいる。間に合う物（作る秒 1.6 以内）の先頭
          const pool = (both.length ? both : cur.p.escapes).map(id => REF[id])
          const pose = pool.find(q => q.move <= 1.6) || pool.slice().sort((a, c) => a.move - c.move)[0]
          target = { id: pose.id, g: cur }
          log.push(`t${G.t.toFixed(1)} 組${G.groups.indexOf(cur)} 線${cur.p.lasers.map(x => x.k + (x.y ?? x.x).toFixed(2) + (x.deg ? '/' + x.deg : '')).join(',')} 逃げ道${cur.p.escapes.length} → ${pose.id} reset=${ALWAYS || C.standDev(LL.game.caps(), b.footMid(0)) > C.STAND_TOL} 到達まで${(arrival(cur) - G.t).toFixed(2)}s`)
          for (const [id, t] of b.tasks) if (t.kind === 'drag') b.release(id)
          plan = makePlan(pose, ALWAYS || C.standDev(LL.game.caps(), b.footMid(0)) > C.STAND_TOL)
        }
        drive()
      }
      LL.sim(1)
      for (const gr of G.groups) if (!gr.logged && gr.p.escapes && G.t >= arrival(gr) - 0.05) { gr.logged = true; const c = g.caps(); log.push(`  到達 組 実際の隙間 ${(C.groupGap(c, gr.p.lasers) * 100).toFixed(1)}cm 狙い${target && target.id} plan=${plan ? plan.si + '/' + plan.stages.length + (plan.reset ? 'R' : '') : 'done'} 足${b.footMid(0).toFixed(2)} anchor${gr.p.anchorX.toFixed(2)}`) }
      if (G.hit && !hitCaps) { hitCaps = Float64Array.from(g.caps()); hitAx = b.footMid(0); hitTarget = target && target.id; hitPhase = plan ? 'moving' + (plan.reset ? '-reset' : '') + ':' + plan.si + '/' + plan.stages.length : 'done' }
    }
    const h = G.hit
    // 当たった瞬間の体と、狙っていた逃げ道の姿勢（全部の形）とのずれ（足の真ん中を合わせて）・その姿勢を作り終えていたか
    let diff = null
    if (hitCaps && hitTarget) { diff = 9; for (const v of C.REF.find(q => q.id === hitTarget).caps) { let m = 0; for (let i = 0; i < hitCaps.length; i++) { const j = i % 6; if (j === 2 || j === 5) continue; m = Math.max(m, Math.abs(hitCaps[i] - v[i] - (j === 0 || j === 3 ? hitAx : 0))) } diff = Math.min(diff, m) } diff = +diff.toFixed(3) }
    return { log, diff, phase: hitPhase, kind, mode: G.mode, clear: !!(G.result && G.result.clear), dodged: G.dodged, total: G.total, t: +G.t.toFixed(1), hitPart: h && h.part, target: target && target.id, plans: G.stats.plans.length, esc0: G.stats.plans.filter(q => q.esc === 0).length, minEsc: Math.min(...G.stats.plans.map(q => q.esc)), relaxed: G.stats.plans.filter(q => q.relaxed > 0).length, noPlan: G.stats.noPlan, slowed: G.stats.plans.filter(q => q.slow > 0).length, falls, lastPlan: G.stats.plans[G.stats.plans.length - 1] }
  }, [kind, seed, !!process.env.ALWAYS_RESET])
}
const all = {}
for (const kind of KINDS) {
  all[kind] = []
  for (let r = 0; r < RUNS; r++) all[kind].push(await run(kind, 1000 + r * 7919))
  const a = all[kind], avg = f => (a.reduce((s, x) => s + f(x), 0) / a.length)
  console.log(kind.padEnd(6), `回避 平均 ${avg(x => x.dodged).toFixed(1)}/${a[0].total}本`, `生存 平均 ${avg(x => x.t).toFixed(1)}秒`, `クリア ${a.filter(x => x.clear).length}/${a.length}`,
    `逃げ道0の組 ${a.reduce((s, x) => s + x.esc0, 0)}`, `逃げ道の最小 ${Math.min(...a.map(x => x.minEsc))}`, `ゆるめた組 ${a.reduce((s, x) => s + x.relaxed, 0)}/${a.reduce((s, x) => s + x.plans, 0)}`, `決め直し ${a.reduce((s, x) => s + x.noPlan, 0)}`, `遅くした組 ${a.reduce((s, x) => s + x.slowed, 0)}`, `転倒 ${a.reduce((s, x) => s + x.falls, 0)}`)
  if (process.env.V) for (const x of a) { const { log, ...rest } = x; console.log('   ', JSON.stringify(rest).slice(0, 220)); if (process.env.V === '2') console.log(log.map(l => '      ' + l).join('\n')) }
}
console.log('ページのエラー', errs.length, errs[0] || '')
await br.close(); server.kill()
