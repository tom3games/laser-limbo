import './mute-auto.mjs'
// og.png（1200x630）: のけぞって頭の上ぎりぎりをレーザーが抜ける瞬間＋題名。node og.mjs
import { MUTE_LAUNCH, muteContext } from './mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = import.meta.dirname, PORT = 8881
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const b = await chromium.launch({ ...MUTE_LAUNCH, args: [...(MUTE_LAUNCH.args || []), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 }); await muteContext(ctx)
const p = await ctx.newPage(); await p.goto(`http://localhost:${PORT}/?lang=ja&cam=frontOblique`); await p.waitForFunction(() => window.__llReady)
const info = await p.evaluate(async () => {
  const b = LL.body, V = LL.THREE.Vector3, g = LL.game, G = g.G
  LL.pause(true); g.startPractice(); LL.setCam(new URLSearchParams(location.search).get('cam') || 'frontOblique')
  const pos = id => b.wp[LL.HANDLES.find(h => h.id === id).node].clone()
  // リンボーの形: 腰を前へ、頭を後ろへ倒し、腕は横に広げる。レーザーは体のいちばん高い所の 3cm 上
  const goals = { hips: [0, -0.12, -0.16], head: [0, -0.3, 0.3], handR: [0.32, 0.12, 0.1], handL: [-0.32, 0.18, 0.05] }
  for (const [id, d] of Object.entries(goals)) { b.grab(id); b.drag(id, pos(id).add(new V(...d))) }
  LL.step(160); G.holdBody = true
  const c = g.caps(); let top = 0, zc = 0; const { COLLIDERS } = await import('./js/laser-core.js?v=1')
  for (let i = 0; i < COLLIDERS.length; i++) for (const e of [0, 3]) { const yy = c[i * 6 + e + 1] + COLLIDERS[i].r; if (yy > top) { top = yy; zc = c[i * 6 + e + 2] } }
  const head = pos('head'), y = top + 0.03
  g.spawnPattern({ id: 'og', lv: 1, warn: 0.05, app: 3, gap: 0, lasers: [{ k: 'h', y }] }, false, true)
  for (let i = 0; i < 400; i++) { LL.step(1); const L = G.lasers[0]; if (!L || L.z < zc) break }
  LL.hideHandles(true)
  document.querySelector('.ui').style.display = 'none'; for (const s of ['#vTitle', '#vHow', '#vResult', '#vPause', '#finger', '#toast']) { const e = document.querySelector(s); if (e) e.style.display = 'none' }
  for (const h of LL.handles || []) h.visible = false
  return { y, head: head.toArray(), state: b.state, hits: G.stats.hits, z: G.lasers[0] && G.lasers[0].z }
})
await p.waitForTimeout(400)
const bg = (await p.locator('#c').screenshot({ type: 'jpeg', quality: 92 })).toString('base64')
const q = await (await b.newContext({ viewport: { width: 1200, height: 630 } })).newPage()
await q.setContent(`<!doctype html><meta charset=utf-8><style>
*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;overflow:hidden;position:relative;background:#06070a url(data:image/jpeg;base64,${bg}) center/cover;font-family:"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif}
.dim{position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.82) 0%,rgba(0,0,0,.55) 34%,rgba(0,0,0,0) 58%)}
.k{position:absolute;left:64px;top:150px;color:#ff5a4e;font-weight:800;font-size:34px;letter-spacing:.14em;text-shadow:0 2px 8px #000}
.t{position:absolute;left:60px;top:200px;color:#fff;font-weight:900;font-size:118px;line-height:.98;letter-spacing:.03em;text-shadow:0 0 28px rgba(255,40,30,.55),0 4px 0 #000}
.s{position:absolute;left:66px;top:460px;color:#eef1f4;font-weight:800;font-size:36px;letter-spacing:.06em;text-shadow:0 2px 6px #000}
</style><div class=dim></div><div class=k>レーザー回避シミュレーター</div><div class=t>LASER<br>LIMBO</div><div class=s>体をつかんで、よけろ。</div>`)
await q.waitForTimeout(300); await q.screenshot({ path: ROOT + '/og.png' }); await b.close(); srv.kill(); console.log('og.png', JSON.stringify(info))
