import '../mute-auto.mjs'
// node tools/occl.mjs [cam] : カメラから体の点へ光線を飛ばし、間にある物を数える
import { muteContext } from '../mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8879
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const [W, H] of [[390, 844], [360, 640], [375, 553]]) {
  const ctx = await b.newContext({ viewport: { width: W, height: H } }); await muteContext(ctx)
  const p = await ctx.newPage(); await p.goto(`http://localhost:${PORT}/?lang=ja&t=${Date.now()}`); await p.waitForFunction(() => window.__llReady)
  const r = await p.evaluate((cam) => {
    LL.setCam(cam); const T = LL.THREE, c = LL.camera, rc = new T.Raycaster(), hits = {}; rc.camera = c; rc.params.Line.threshold = 0
    let scene = c.parent; let o = LL.body; scene = null
    LL.camera.updateMatrixWorld(); const sc = LL.scene
    const pts = []; for (const n of [LL.N.head, LL.N.chest, LL.N.pelvis, LL.N.kneeR, LL.N.ankleL, LL.N.handR]) pts.push(LL.body.wp[n].clone())
    for (const z of [2, 5, 8]) pts.push(new T.Vector3(0, 1.4, z))
    let blocked = 0
    for (const pt of pts) { const d = pt.clone().sub(c.position); const L = d.length(); rc.set(c.position, d.normalize()); rc.far = L - 0.25
      const arr = []; sc.traverse(o => { if (o.isMesh && o.visible) { try { o.raycast(rc, arr) } catch (e) {} } }); arr.sort((a, b) => a.distance - b.distance)
      for (const h of arr) { if (!h.object.visible || h.object.isSprite || h.object.isLine || (h.object.material && h.object.material.transparent && h.object.material.opacity < 0.2)) continue; const k = h.object.geometry.type + '@' + h.object.position.toArray().map(v => v.toFixed(2)).join(','); hits[k] = (hits[k] || 0) + 1; blocked++; break } }
    return { cam: c.position.toArray().map(v => +v.toFixed(2)), blocked, hits }
  }, process.argv[2] || 'play')
  console.log(W + 'x' + H, JSON.stringify(r))
  await ctx.close()
}
await b.close(); srv.kill()
