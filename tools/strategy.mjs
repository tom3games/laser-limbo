// node tools/strategy.mjs [chromium|webkit] : 作戦ごとの「抜けられる割合」（2026-12-20 本人「ずっと寝転がってるだけでいい」）
// iPhone の大きさ 390x844・指（pointerType touch の PointerEvent）で画面の上の部位をつかんで姿勢を作り、そのまま全パターン（左右反転も）を練習モードで流す。
// 作戦: 立ったまま／しゃがんだまま（腰を指で下げて持ち続ける）／頭を下げたまま／寝たまま（頭を横へ大きく引いて転ばせ、離す）
// 通常の1回（makeRun の順）で何本目まで生き残るかも、パターンごとの結果から 200 回の並びで出す
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { PATTERNS, makeRun } from '../js/laser-core.js'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8874
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 500))
const eng = process.argv[2] === 'webkit' ? webkit : chromium
const b = await eng.launch({ ...MUTE_LAUNCH, args: eng === chromium ? [...MUTE_LAUNCH.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] })
const STRATS = {
  stand: [],
  crouch: [['hips', 0, 160, true]],          // 腰を 160px 下へ（持ったまま）
  chestDown: [['chest', 0, 120, true]],      // 胸を 120px 下へ（持ったまま。頭はつかめない）
  lie: 'fall',                               // 転んで横たわったまま（本人が見た「寝転がっているだけ」の状態。転び方は横）
}
const out = {}
for (const [name, moves] of Object.entries(STRATS)) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'ja-JP' }); await muteContext(ctx)
  await ctx.addInitScript(() => { try { localStorage.clear() } catch (e) {} })
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady, null, { timeout: 60000 })
  await p.evaluate(() => { LL.pause(true); LL.game.startPractice(); LL.setCam('play'); LL.sim(30) })
  if (moves === 'fall') await p.evaluate(() => { LL.body.startFall(1, 0.3); for (let i = 0; i < 400 && LL.body.state !== 'down'; i++) LL.sim(1); LL.sim(90) })
  else for (const [id, dx, dy, hold] of moves) {
    await p.evaluate(([id, dx, dy, hold]) => {
      const c = document.getElementById('c'), s = LL.handleXY(id), ev = (t, x, y) => c.dispatchEvent(new PointerEvent(t, { pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true }))
      ev('pointerdown', s.x, s.y); for (let i = 1; i <= 24; i++) { ev('pointermove', s.x + dx * i / 24, s.y + dy * i / 24); LL.sim(1) }
      LL.sim(60); if (!hold) { ev('pointerup', s.x + dx, s.y + dy); LL.sim(150) }
    }, [id, dx, dy, hold])
  }
  const st0 = await p.evaluate(() => ({ state: LL.body.state, hipsY: +LL.body.T.y.toFixed(2), held: LL.ptrs.size }))
  const res = {}
  for (const pat of PATTERNS) for (const m of pat.mirror ? [false, true] : [false]) {
    res[pat.id + (m ? '~' : '')] = await p.evaluate(([id, m]) => {
      const G = LL.game.G, h0 = G.stats.hits; G.practiceLaser = true; LL.game.spawn(id, m, true)
      let n = 0; while ((G.groups.length || G.practiceHitT > 0) && n++ < 900) LL.sim(1)
      G.practiceLaser = false; return G.stats.hits > h0 ? 'hit' : 'pass'
    }, [pat.id, m])
  }
  const passIds = new Set(Object.entries(res).filter(([, v]) => v === 'pass').map(([k]) => k))
  let surv = 0, clears = 0; const N = 200; let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let k = 0; k < N; k++) { const run = makeRun(rnd); let i = 0; while (i < run.length && passIds.has(run[i].p.id + (run[i].mirror ? '~' : ''))) i++; surv += i; if (i === run.length) clears++ }
  const runLen = makeRun().length
  out[name] = { start: st0, pass: passIds.size, total: Object.keys(res).length, avgSurvive: +(surv / N).toFixed(1), runLen, clears, errs: errs.length, failed: Object.entries(res).filter(([, v]) => v === 'hit').map(([k]) => k).join(' ') }
  console.log(name.padEnd(9), JSON.stringify(st0), `抜けた ${passIds.size}/${Object.keys(res).length} (${Math.round(passIds.size / Object.keys(res).length * 100)}%)`, `通常の1回で平均 ${(surv / N).toFixed(1)}/${runLen} パターン目まで・全クリア ${clears}/${N}`, errs.length ? 'ERR ' + errs[0] : '')
  if (process.env.V) console.log('  当たった:', out[name].failed)
  await ctx.close()
}
await b.close(); server.kill()
