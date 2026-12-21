import '../mute-auto.mjs'
// 横丁の説明ページ用の写真2枚（430x932・webp）: 1=のけぞってレーザーをよける最中 2=当たった後の結果。node tools/portal-shots.mjs
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8884, OUT = ROOT + '../portal/assets/shots/'
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const b = await chromium.launch({ ...MUTE_LAUNCH, args: [...(MUTE_LAUNCH.args || []), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 1, hasTouch: true }); await muteContext(ctx)
const p = await ctx.newPage(); await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady)
const webp = async (png, name) => { const d = await p.evaluate(async src => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); return c.toDataURL('image/webp', 0.8) }, 'data:image/png;base64,' + png.toString('base64')); writeFileSync(OUT + name, Buffer.from(d.split(',')[1], 'base64')); return d.length }
await p.tap('#bStart'); for (let i = 0; i < 3; i++) await p.tap('#bHowNext')
const info = await p.evaluate(async () => {
  const b = LL.body, V = LL.THREE.Vector3, g = LL.game, G = g.G; LL.pause(true)
  const { PATTERNS } = await import('./js/laser-core.js?v=4')
  G.run = [{ p: PATTERNS.find(x => x.id === 'head-high'), mirror: false }, ...G.run.slice(1)]
  LL.sim(60 * 3.6)
  const pos = id => b.wp[LL.HANDLES.find(h => h.id === id).node].clone()
  for (const [id, d] of Object.entries({ hips: [0, -0.1, -0.14], head: [0, -0.3, 0.28], handR: [0.3, 0.1, 0.1], handL: [-0.3, 0.15, 0.05] })) { b.grab(id); b.drag(id, pos(id).add(new V(...d))) }
  for (let i = 0; i < 60 * 8; i++) { LL.sim(1); const L = G.lasers[0]; if (L && L.phase === 'move' && L.z < 0.5) break }
  LL.step(0); return { mode: g.mode, z: G.lasers[0] && G.lasers[0].z, hits: G.stats.hits }
})
await p.waitForTimeout(300); const n1 = await webp(await p.screenshot(), 'laser-limbo-1.webp')
const info2 = await p.evaluate(() => { const b = LL.body; for (const h of LL.HANDLES) b.release(h.id); for (let i = 0; i < 60 * 20 && LL.game.mode !== 'result'; i++) { LL.sim(1); if (LL.game.G.shotWanted) LL.step(0) } LL.step(0); return LL.game.mode })
await p.waitForTimeout(400); const n2 = await webp(await p.screenshot(), 'laser-limbo-2.webp')
console.log(JSON.stringify({ info, info2, n1, n2 })); await b.close(); srv.kill()
