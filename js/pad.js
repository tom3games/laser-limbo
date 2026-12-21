// 自作のシルエット。赤い線がレーザー、青い弧が体の軌道。左右は画面基準。
import { MOVES } from './moves.js?v=1'
const wall = [
  18,
  10,
  'M17 17L20 29 9 24 5 32M20 29L28 35 19 42M16 18L7 12 5 19M17 18L27 22 31 14',
  'M39 4V45',
  'M3 6V42M9 39Q20 48 34 39L30 39',
]
const shapes = {
  left: wall,
  right: wall,
  limbo: [
    41,
    26,
    'M34 24Q23 18 17 30L8 29 11 42M17 30L22 33 19 43M31 23L24 16 16 20M31 24L34 34 42 38',
    'M2 11H46',
    'M5 22Q7 16 12 15',
  ],
  slide: [40, 32, 'M33 33L22 38 4 37M22 38L16 32 7 33M32 33L38 41 45 41M31 34L24 29', 'M2 10H46M2 22H46', 'M4 43H27M3 29H11'],
  flip: [
    25,
    32,
    'M30 26Q36 17 24 14L14 23 12 12M24 14L19 8 8 10M31 23L22 26 16 20',
    'M3 42H45M3 6V42M45 6V42',
    'M9 31Q4 2 26 3Q40 4 39 20L35 16',
  ],
  split: [24, 7, 'M24 14V26L4 22M24 26L44 22M9 13L24 16 39 13', 'M2 35H46M2 42H46', 'M4 17L4 7 8 11M44 17V7L40 11'],
}
function icon(id) {
  const [x, y, body, laser, arc] = shapes[id]
  return `<svg viewBox="0 0 48 48" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round" fill="none"><g transform="${
    id === 'right' ? 'translate(48 0) scale(-1 1)' : 'translate(0 0)'
  }"><path d="${laser}" stroke="#ff514b" stroke-width="5" opacity=".23"/><path d="${laser}" stroke="#ff6861" stroke-width="1.8"/><path d="${arc}" stroke="#75deff" stroke-width="2"/><path d="${body}" stroke="currentColor" stroke-width="4"/><circle cx="${x}" cy="${y}" r="4.6" fill="currentColor"/></g></svg>`
}
export const icons = Object.fromEntries(MOVES.map((id) => [id, icon(id)]))
export function buildPad(store, onTap) {
  const root = document.querySelector('#pad'),
    grid = root.querySelector('.moves')
  const marker = root.querySelector('.marker'),
    zone = root.querySelector('.zone')
  let hint = store.get('ll_tapped') !== '1'
  const buttons = MOVES.map((id) => {
    const b = document.createElement('button')
    b.dataset.move = id
    b.innerHTML = icons[id] + '<span></span>'
    grid.appendChild(b)
    const tap = () => {
      if (!onTap(id)) return
      hint = false
      store.set('ll_tapped', '1')
      b.classList.remove('demo')
    }
    b.addEventListener('pointerdown', (e) => {
      if (e.button === 0) {
        e.preventDefault()
        tap()
      }
    })
    b.addEventListener('click', (e) => {
      if (!e.detail) tap()
    })
    return b
  })
  let lastWave = null
  function render(run, active) {
    const w = active && run?.wave
    if (w && w !== lastWave) {
      zone.style.left = (100 * w.open) / w.arrival + '%'
      zone.style.width = (100 * (w.close - w.open)) / w.arrival + '%'
      lastWave = w
    }
    const ready = w && !run.move && run.age < w.arrival
    const go = ready && run.age >= w.open && run.age <= w.close
    root.classList.toggle('go', !!go)
    root.classList.toggle('waiting', !ready)
    marker.style.left = (w ? Math.min(100, (100 * run.age) / w.arrival) : 0) + '%'
    for (const b of buttons) {
      if (b.disabled !== !ready) b.disabled = !ready
      b.classList.toggle('picked', !!w && run.move === b.dataset.move)
      b.classList.toggle('demo', !!go && hint && run.index === 1 && b.dataset.move === 'limbo')
    }
  }
  return {
    render,
    translate: (T) =>
      buttons.forEach((b) => {
        b.querySelector('span').textContent = T.moves[b.dataset.move]
      }),
  }
}
