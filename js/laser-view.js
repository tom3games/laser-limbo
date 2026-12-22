// レーザーの見た目（芯・光・予告の線・壁と床の照り返し・門と扉）。当たり判定は laser-core.js（見た目の光は判定にしない）
import * as THREE from 'three'
import { CW, CH, ZS, COLLIDERS } from './laser-core.js?v=5'

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,170,150,.9)'); g.addColorStop(0.5, 'rgba(255,40,20,.35)'); g.addColorStop(1, 'rgba(255,0,0,0)')
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}
function stripeTex() { // 床の照り返し（中心が明るく両側へ消える帯）
  const c = document.createElement('canvas'); c.width = 8; c.height = 64; const x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,30,10,0)'); g.addColorStop(0.5, 'rgba(255,60,40,1)'); g.addColorStop(1, 'rgba(255,30,10,0)')
  x.fillStyle = g; x.fillRect(0, 0, 8, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}

export function buildLaserView(scene) {
  const GT = glowTex(), ST = stripeTex()
  const add = (o) => { scene.add(o); return o }
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true)
  const coreM = new THREE.MeshBasicMaterial({ color: 0xfff0ec, fog: false, toneMapped: false })
  const glowM = new THREE.MeshBasicMaterial({ color: 0xff2a14, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })
  const haloM = new THREE.MeshBasicMaterial({ color: 0xff1a0a, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })
  const dash=document.createElement('canvas')
  dash.width=512; dash.height=4
  const pen=dash.getContext('2d')
  pen.fillStyle='#ff3028'
  for (let i=0;i<512;i+=32) pen.fillRect(i,0,20,4)
  const dashes=new THREE.CanvasTexture(dash)
  dashes.colorSpace=THREE.SRGBColorSpace
  const POOL = 6, lasers = []
  for (let i = 0; i < POOL; i++) {
    const g = new THREE.Group(); g.visible = false; add(g)
    const core = new THREE.Mesh(cyl, coreM), glow = new THREE.Mesh(cyl, glowM.clone()), halo = new THREE.Mesh(cyl, haloM.clone())
    core.renderOrder = glow.renderOrder = halo.renderOrder = 6; g.add(halo, glow, core)
    const ends = [0, 1].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GT, color: 0xff5a40, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })); s.renderOrder = 7; g.add(s); return s })
    // 予告: 門の位置に細く点滅する線＋壁・床に体まで続く赤い筋（どの高さ・位置を通るか）
    const warnG = new THREE.BufferGeometry(); warnG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 3), 3))
    warnG.setAttribute('lineDistance', new THREE.BufferAttribute(new Float32Array(6),1))
    const warn = new THREE.LineSegments(warnG, new THREE.LineDashedMaterial({ dashSize:.16, gapSize:.09, color: 0xff3b2a, transparent: true, opacity: 0.5, depthWrite: false, fog: false, toneMapped: false })); warn.frustumCulled=false; warn.renderOrder = 5; warn.visible = false; add(warn)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ST, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
    floor.rotation.x = -Math.PI / 2; floor.renderOrder = 4; floor.visible = false; add(floor)
    // 体の面の予告は約2pxの点線。手前の部位で隠さず、芯が来る直前に消す。
    const guide = new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({
      map:dashes,transparent:true,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false,fog:false,
    }))
    guide.renderOrder=8; guide.frustumCulled=false; add(guide)
    const preview = guide.clone()
    preview.material = guide.material.clone()
    preview.material.depthTest = true
    add(preview)
    lasers.push({ preview, guide, g, core, glow, halo, ends, warn, floor })
  }
  // 照り返しの光は1つだけ（数を変えるとシェーダの作り直しで止まるので、常に置いて強さだけ変える）
  const light = add(new THREE.PointLight(0xff2a14, 0, 3.2, 1.6))

  // 門（レーザー照射装置）: 通路の断面の枠と、四辺の発光する帯
  const gate = new THREE.Group(); add(gate)
  const frameM = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.5, metalness: 0.6 })
  const stripM = new THREE.MeshBasicMaterial({ color: 0x5a1410, toneMapped: false })
  const T = 0.14
  for (const [w, h, x, y] of [[T, CH, -CW + T / 2, CH / 2], [T, CH, CW - T / 2, CH / 2], [CW * 2, T, 0, CH - T / 2], [CW * 2, 0.06, 0, 0.03]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.3), frameM); m.position.set(x, y, ZS); gate.add(m)
  }
  for (const [w, h, x, y] of [[0.025, CH - 0.3, -CW + T + 0.003, CH / 2], [0.025, CH - 0.3, CW - T - 0.003, CH / 2], [CW * 2 - 0.3, 0.025, 0, CH - T - 0.003]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.32), stripM); m.position.set(x, y, ZS); gate.add(m)
  }
  // 扉（門の奥。始まる時に閉まる）
  const doorM = new THREE.MeshStandardMaterial({ color: 0x4a525c, roughness: 0.45, metalness: 0.55 })
  const doors = [-1, 1].map(s => { const d = new THREE.Mesh(new THREE.BoxGeometry(CW, CH - T, 0.08), doorM); d.position.set(s * CW * 1.5, (CH - T) / 2, ZS + 1.2); add(d); return d })
  const hazard = new THREE.Mesh(new THREE.PlaneGeometry(0.05, CH - T - 0.2), new THREE.MeshBasicMaterial({ color: 0xffb547 }))
  hazard.position.set(0, (CH - T) / 2, ZS + 1.15); hazard.rotation.y = Math.PI; hazard.visible = false; add(hazard)

  // 当たった部位の印（赤いカプセル）
  const hitM = new THREE.MeshBasicMaterial({ color: 0xff2a14, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false })
  const hitMarks = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(1, 1, 4, 12), hitM); m.visible = false; m.renderOrder = 9; add(m); return m })
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: GT, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false })); spark.visible = false; spark.renderOrder = 10; add(spark)

  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0)
  function place(mesh, a, b, r) { _m.subVectors(b, a); const L = _m.length(); mesh.position.copy(a).addScaledVector(_m, 0.5); mesh.quaternion.setFromUnitVectors(Y, _m.normalize()); mesh.scale.set(r, L, r) }

  let t = 0
  // L: [{ line:[x1,y1,x2,y2], z, phase:'warn'|'form'|'move'|'stop', u(0..1 形成), warnLine }]
  function update(dt, list, gateGlow, run) {
    const gateZ = run ? run.gateZ ?? 16 : ZS
    gate.position.z = gateZ - ZS
    // 発射後は枠を壁と天井に格納。通過時に体を隠さない。
    const retract = Math.max(0, Math.min(1, (6 - gateZ) / 3))
    gate.scale.set(1 + .24 * retract, 1 + .45 * retract, 1)
    gate.visible = gateZ > 3 && (!run || !!run.wave || !run.clock)
    for (const door of doors) door.visible = !run
    if (run) hazard.visible = false
    t += dt
    let nearZ = 1e9, li = null
    for (let i = 0; i < POOL; i++) {
      const v = lasers[i], L = list[i]
      v.preview.visible = !!run && L?.phase === 'warn'
      v.guide.visible=!!L && !L.decorative && (L.phase==='warn'||L.phase==='form'||(L.phase==='move' && L.z>1))
      if (v.guide.visible) {
        const [x,y,u,v2]=L.line
        v.guide.position.set((x+u)/2,(y+v2)/2,run ? Math.min(1.45,L.z-.28) : 0)
        v.guide.rotation.z=Math.atan2(v2-y,u-x)
        v.guide.scale.set(Math.hypot(u-x,v2-y),run ? .024 : .018,1)
        if (v.preview.visible) {
          v.preview.position.set((x+u)/2,(y+v2)/2,L.z-.18)
          v.preview.rotation.z = v.guide.rotation.z
          v.preview.scale.set(v.guide.scale.x,.054,1)
        }
      }
      if (!L) { v.g.visible = v.warn.visible = v.floor.visible = false; continue }
      const [x1, y1, x2, y2] = L.line
      // 予告の筋: 門→体（z=-0.6）まで、線の両端を壁・床・天井に沿って
      v.warn.visible = L.phase === 'warn' || L.phase === 'form'
      if (v.warn.visible) {
        const a = v.warn.geometry.attributes.position, z0 = L.z, z1 = run ? .25 : -.6
        // 壁や床と同一平面に置くと模様の下に消えるので少し内側へ。
        for (let j=0; j<2; j++) {
          const x = Math.max(-CW+.012,Math.min(CW-.012,L.line[2*j]))
          const y = Math.max(.012,Math.min(CH-.012,L.line[2*j+1]))
          a.setXYZ(2*j,x,y,z0)
          a.setXYZ(2*j+1,x,y,z1)
          a.setXYZ(4+j,x,y,z0)
        }
        a.needsUpdate = true
        const d = v.warn.geometry.attributes.lineDistance
        d.setX(1,z0-z1); d.setX(3,z0-z1); d.setX(5,Math.hypot(x1-x2,y1-y2))
        d.needsUpdate = true
        v.warn.material.opacity = run ? .9 : L.phase === 'warn' ? 0.25 + 0.35 * (Math.sin(t * 18) > 0 ? 1 : 0.3) : 0.5
      }
      const shown = L.phase !== 'warn'
      v.g.visible = shown
      if (!shown) { v.floor.visible = false; continue }
      const u = L.phase === 'form' ? L.u : 1, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2
      _a.set(cx + (x1 - cx) * u, cy + (y1 - cy) * u, L.z); _b.set(cx + (x2 - cx) * u, cy + (y2 - cy) * u, L.z)
      const flick = 1 + 0.08 * Math.sin(t * 61 + i * 2)
      place(v.core, _a, _b, 0.008); place(v.glow, _a, _b, 0.024 * flick); place(v.halo, _a, _b, 0.065 * flick)
      v.ends[0].position.copy(_a); v.ends[1].position.copy(_b); const es = 0.32 * flick; v.ends[0].scale.set(es, es, 1); v.ends[1].scale.set(es, es, 1)
      // 床の照り返し: 線の床への投影。低いほど明るい
      const minY = Math.min(y1, y2), fl = Math.max(0, 1 - minY / 2.0)
      v.floor.visible = fl > 0.02
      if (v.floor.visible) {
        const fx1 = Math.max(-CW, Math.min(CW, x1)), fx2 = Math.max(-CW, Math.min(CW, x2))
        v.floor.position.set((fx1 + fx2) / 2, 0.004, L.z); v.floor.scale.set(Math.max(0.18, Math.abs(fx2 - fx1)), 0.5, 1); v.floor.material.opacity = 0.12 + 0.3 * fl
      }
      if (L.phase === 'move' && Math.abs(L.z) < Math.abs(nearZ)) { nearZ = L.z; li = L }
    }
    if (li) { const [x1, y1, x2, y2] = li.line; light.position.set((x1 + x2) / 2, Math.max(0.3, (y1 + y2) / 2), li.z); light.intensity = 2.2 } else light.intensity = 0
    stripM.color.setRGB(0.35 + 0.65 * gateGlow, 0.08 + 0.1 * gateGlow, 0.06)
  }
  function setDoors(u) { // 0=開いている 1=閉まった
    const e = u * u * (3 - 2 * u)
    doors[0].position.x = -CW * 1.5 + CW * e; doors[1].position.x = CW * 1.5 - CW * e; hazard.visible = u > 0.98
  }
  function showHit(caps, idxs, p) {
    hitMarks.forEach((m, j) => {
      const i = idxs[j]; m.visible = i != null; if (i == null) return
      const k = i * 6; _a.set(caps[k], caps[k + 1], caps[k + 2]); _b.set(caps[k + 3], caps[k + 4], caps[k + 5])
      const r = COLLIDERS[i].r * 1.12; _m.subVectors(_b, _a); const L = _m.length()
      m.position.copy(_a).addScaledVector(_m, 0.5); if (L > 1e-5) m.quaternion.setFromUnitVectors(Y, _m.normalize())
      // 半径1・長さ1のカプセル（全長3）を、半径 r・全長 L+2r に合わせる（両端の半球が少しつぶれるのは許す）
      m.scale.set(r, (L + 2 * r) / 3, r)
    })
    spark.visible = !!p; if (p) { spark.position.copy(p); spark.scale.set(0.5, 0.5, 1) }
  }
  function hideHit() { hitMarks.forEach(m => { m.visible = false }); spark.visible = false }
  // 手首・足首が実際に通った直近8コマの軌跡だけを細い帯で描く。
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const ends=COLLIDERS.flatMap(({part},i)=>/^(hand|foot)/.test(part)?[i*6+3]:[])
  const geo=new THREE.BufferGeometry()
  const points=new THREE.BufferAttribute(new Float32Array(ends.length*9*6),3)
  geo.setAttribute('position',points)
  const ix=[]
  for (let i=0;i<ends.length;i++) for(let j=0;j<8;j++) {
    const p=i*18+j*2
    ix.push(p,p+1,p+2,p+1,p+3,p+2)
  }
  geo.setIndex(ix)
  const ribbons=add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0x66deff,transparent:true,opacity:.46,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending})))
  ribbons.frustumCulled=false
  function trails(track,frame,speed) {
    ribbons.visible=!!track && !reduced.matches && frame>=5 && frame<64
    if (!ribbons.visible) return
    ends.forEach((k,i)=>{
      for (let j=0;j<=8;j++) {
        const c=track[Math.max(0,frame-j)].caps
        const a=track[Math.max(0,frame-j-1)].caps
        const dx=c[k]-a[k], dy=c[k+1]-a[k+1], d=Math.hypot(dx,dy)
        const w=Math.min(.027,d*.4)*(1-j/8)/(d||1)
        points.setXYZ(i*18+j*2,c[k]+dy*w,c[k+1]-dx*w,c[k+2]-speed*j/60)
        points.setXYZ(i*18+j*2+1,c[k]-dy*w,c[k+1]+dx*w,c[k+2]-speed*j/60)
      }
    })
    points.needsUpdate=true
  }
  const shards = new THREE.BufferGeometry()
  const streak = new THREE.BufferAttribute(new Float32Array(36*6),3)
  shards.setAttribute('position',streak)
  const burst = add(new THREE.LineSegments(shards,new THREE.LineBasicMaterial({
    color:0xffc761,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
  })))
  burst.frustumCulled=false
  function sparks(pt, age) {
    burst.visible=!!pt && age < .58 && !reduced.matches
    if (!burst.visible) return
    burst.material.opacity=1-age/.58
    for(let i=0;i<36;i++) {
      const a=i*2.4, v=1.6+i%7*.5
      for (let k=0;k<2;k++) {
        const dt=Math.max(0,age-.05*k)
        streak.setXYZ(i*2+k,pt[0]+Math.cos(a)*v*dt,Math.max(.01,pt[1]+(Math.sin(a)*v+1)*dt-4.9*dt*dt),pt[2]-(1+i%5)*dt)
      }
    }
    streak.needsUpdate=true
  }
  return { sparks, trails, update, setDoors, showHit, hideHit, gate, spark }
}
