/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
/**
 * The grid lion of the 狮子API site (public/lion.js), ported to a module the
 * sign-in panel can start and stop. The lion's nodes gather into place in
 * about two seconds, then it turns and breathes slowly while light pulses run
 * along the mesh, and small sparks drift in from the left edge into the nodes.
 * Colors come from the canvas's CSS variables `--lion-line`, `--lion-dot`,
 * `--lion-gold`, `--lion-pulse`, `--lion-stream` (r,g,b) and the anchor's
 * `--lion-opacity`. With reduced motion only one still frame is drawn.
 */
import { LION_MESH } from './lion-mesh'

interface LionNode {
  x: number
  y: number
  z: number
  sx: number
  sy: number
  delay: number
  flash: number
  phase: number
  gold: boolean
}

interface Projected {
  x: number
  y: number
  depth: number
  k: number
}

interface Spark {
  y0: number
  bend: number
  target: number
  t: number
  life: number
  size: number
}

const rand = (i: number, k: number) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453
  return s - Math.floor(s)
}
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)

/** Starts drawing the lion on `canvas`, placed over `anchor`; returns a stop function. */
export function startLionAnimation(
  canvas: HTMLCanvasElement,
  anchor: HTMLElement
): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => undefined
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const W = LION_MESH.w
  const H = LION_MESH.h
  // Depth: the head as a dome centered behind the eyes, the muzzle pushed
  // forward, so a slight turn gives parallax.
  const cx = W * 0.52
  const cy = H * 0.47
  const rx = W * 0.62
  const ry = H * 0.62
  const nodes: LionNode[] = LION_MESH.nodes.map(([x, y], i) => {
    const u = (x - cx) / rx
    const v = (y - cy) / ry
    let z = Math.sqrt(Math.max(0, 1 - u * u - v * v))
    z += Math.max(0, (W * 0.32 - x) / W) * 1.4
    const angle = rand(i, 1) * Math.PI * 2
    const dist = W * (0.9 + rand(i, 2) * 1.2)
    return {
      x: x - cx,
      y: y - cy,
      z: z * W * 0.35,
      sx: Math.cos(angle) * dist,
      sy: Math.sin(angle) * dist,
      delay: rand(i, 3) * 0.7,
      flash: 0,
      phase: (i * 2.399) % (Math.PI * 2),
      gold: (i * 7) % 9 === 0,
    }
  })
  // Sparks land on the left-facing half (muzzle, face, front mane).
  const targets = nodes
    .map((_, i) => i)
    .filter((i) => LION_MESH.nodes[i][0] < W * 0.55)
  const edges = LION_MESH.edges
  const touching: number[][] = nodes.map(() => [])
  edges.forEach(([a, b], k) => {
    touching[a].push(k)
    touching[b].push(k)
  })
  const pulses = Array.from(
    { length: Math.round(edges.length * 0.08) },
    (_, i) => ({
      e: (i * 37) % edges.length,
      from: edges[(i * 37) % edges.length][0],
      t: (i * 0.137) % 1,
      speed: 0.12 + ((i * 13) % 10) / 60,
    })
  )

  let colors = { line: '', dot: '', gold: '', pulse: '', stream: '' }
  let lionAlpha = 0.8
  const readStyle = () => {
    const css = getComputedStyle(canvas)
    const get = (name: string) =>
      css.getPropertyValue(name).trim() || '22,22,26'
    colors = {
      line: get('--lion-line'),
      dot: get('--lion-dot'),
      gold: get('--lion-gold'),
      pulse: get('--lion-pulse'),
      stream: get('--lion-stream'),
    }
    lionAlpha =
      Number.parseFloat(
        getComputedStyle(anchor).getPropertyValue('--lion-opacity')
      ) || 0.8
  }

  let dpr = 1
  let scale = 1
  let ox = 0
  let oy = 0
  let visible = true
  let streamCount = 36

  const project = (
    n: LionNode,
    k: number,
    yaw: number,
    pitch: number,
    breathe: number
  ): Projected => {
    const bx = n.sx + (n.x - n.sx) * k
    const by = n.sy + (n.y - n.sy) * k
    const bz = n.z * k
    const cyw = Math.cos(yaw)
    const syw = Math.sin(yaw)
    const cp = Math.cos(pitch)
    const sp = Math.sin(pitch)
    const x = bx * cyw + bz * syw
    let z = -bx * syw + bz * cyw
    const y = by * cp - z * sp
    z = by * sp + z * cp
    const s = scale * dpr * breathe * (900 / (900 - z * 0.6))
    return { x: ox + x * s, y: oy + y * s, depth: (z / (W * 0.35) + 1) / 2, k }
  }

  const glow = (
    x: number,
    y: number,
    r: number,
    rgb: string,
    alpha: number
  ) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(${rgb},${alpha.toFixed(3)})`)
    g.addColorStop(1, `rgba(${rgb},0)`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  const stream: Spark[] = []
  let seed = 1
  const rnd = () => rand(seed++, 7)
  const spawn = (): Spark => ({
    y0: (0.2 + rnd() * 0.6) * canvas.height,
    bend: (rnd() - 0.5) * canvas.height * 0.22,
    target: targets[Math.floor(rnd() * targets.length)],
    t: 0,
    life: 4.5 + rnd() * 3,
    size: (0.9 + rnd() * 0.6) * dpr,
  })
  const bezier = (p: Spark, end: Projected, t: number) => {
    const x0 = -10 * dpr
    const mx = (x0 + end.x) / 2
    const my = (p.y0 + end.y) / 2 + p.bend
    const u = 1 - t
    return {
      x: u * u * x0 + 2 * u * t * mx + t * t * end.x,
      y: u * u * p.y0 + 2 * u * t * my + t * t * end.y,
    }
  }

  const INTRO = still ? 0 : 2.2
  const draw = (t: number, dt: number) => {
    const yaw = still ? -0.08 : -0.08 + Math.sin(t * 0.25) * 0.14
    const pitch = still ? 0 : Math.sin(t * 0.18) * 0.035
    const breathe = still ? 1 : 1 + Math.sin(t * 0.9) * 0.012
    const P = nodes.map((n) =>
      project(n, still ? 1 : ease((t - n.delay) / 1.5), yaw, pitch, breathe)
    )
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    if (!still && t > 1.2) {
      while (stream.length < streamCount) {
        const p = spawn()
        p.t = stream.length ? 0 : 0.5
        stream.push(p)
      }
      for (let i = stream.length - 1; i >= 0; i--) {
        const p = stream[i]
        p.t += dt / p.life
        const end = P[p.target]
        if (p.t >= 1) {
          nodes[p.target].flash = 1
          stream[i] = spawn()
          continue
        }
        const e = p.t * p.t * (3 - 2 * p.t)
        const head = bezier(p, end, e)
        const tail = bezier(p, end, Math.max(0, e - 0.055))
        const alpha = Math.min(1, p.t * 4) * (0.25 + 0.35 * e) * lionAlpha
        const g = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y)
        g.addColorStop(0, `rgba(${colors.stream},0)`)
        g.addColorStop(1, `rgba(${colors.stream},${alpha.toFixed(3)})`)
        ctx.strokeStyle = g
        ctx.lineWidth = p.size
        ctx.beginPath()
        ctx.moveTo(tail.x, tail.y)
        ctx.lineTo(head.x, head.y)
        ctx.stroke()
        ctx.fillStyle = `rgba(${colors.stream},${Math.min(1, alpha * 1.4).toFixed(3)})`
        ctx.beginPath()
        ctx.arc(head.x, head.y, p.size * 0.9, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    ctx.globalAlpha = lionAlpha
    ctx.lineWidth = 0.75 * dpr
    for (const [a, b] of edges) {
      const p = P[a]
      const q = P[b]
      const arrive = Math.min(p.k, q.k)
      if (arrive < 0.6) continue
      const alpha =
        (0.1 + (0.32 * (p.depth + q.depth)) / 2) * ((arrive - 0.6) / 0.4)
      ctx.strokeStyle = `rgba(${colors.line},${alpha.toFixed(3)})`
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(q.x, q.y)
      ctx.stroke()
    }
    for (let i = 0; i < nodes.length; i++) {
      const p = P[i]
      const n = nodes[i]
      if (n.flash > 0) {
        glow(p.x, p.y, (3 + 4 * n.flash) * dpr, colors.gold, 0.55 * n.flash)
        n.flash = Math.max(0, n.flash - dt * 1.5)
      }
      if (n.gold) {
        const twinkle = still ? 0.6 : 0.5 + 0.5 * Math.sin(t * 1.6 + n.phase)
        glow(
          p.x,
          p.y,
          (1.4 + twinkle * 1.4) * 3.2 * dpr,
          colors.gold,
          (0.55 * twinkle + 0.2) * Math.max(0.3, p.k)
        )
        ctx.fillStyle = `rgb(${colors.gold})`
        ctx.beginPath()
        ctx.arc(p.x, p.y, 1.8 * dpr, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillStyle = `rgba(${colors.dot},${((0.25 + 0.45 * p.depth) * Math.max(0.4, p.k)).toFixed(3)})`
        ctx.beginPath()
        ctx.arc(p.x, p.y, (0.9 + p.depth * 0.9) * dpr, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    if (!still && t >= INTRO) {
      for (const pl of pulses) {
        pl.t += pl.speed * dt
        if (pl.t >= 1) {
          // At the end of an edge the pulse continues along a connected one.
          const [a, b] = edges[pl.e]
          const at = pl.from === a ? b : a
          const next = touching[at].filter((k) => k !== pl.e)
          if (next.length) pl.e = next[Math.floor(Math.random() * next.length)]
          pl.from = at
          pl.t = 0
        }
        const [a, b] = edges[pl.e]
        const p = P[pl.from]
        const q = P[pl.from === a ? b : a]
        glow(
          p.x + (q.x - p.x) * pl.t,
          p.y + (q.y - p.y) * pl.t,
          4.5 * dpr,
          colors.pulse,
          0.9 * Math.sin(pl.t * Math.PI)
        )
      }
    }
    ctx.globalAlpha = 1
  }

  const layout = () => {
    const c = canvas.getBoundingClientRect()
    const a = anchor.getBoundingClientRect()
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(c.width * dpr)
    canvas.height = Math.round(c.height * dpr)
    scale = Math.min(a.width / W, a.height / H) * 0.9
    ox = (a.left - c.left + a.width / 2) * dpr
    oy = (a.top - c.top + a.height / 2) * dpr
    streamCount = c.width < 700 ? 8 : 18
    readStyle()
    if (still) draw(0, 0)
  }

  const resizeObserver = new ResizeObserver(layout)
  resizeObserver.observe(canvas)
  const intersectionObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
  })
  intersectionObserver.observe(canvas)
  layout()

  let frameId = 0
  if (!still) {
    const start = performance.now()
    let last = start
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (visible && !document.hidden) draw((now - start) / 1000, dt)
      frameId = requestAnimationFrame(frame)
    }
    frameId = requestAnimationFrame(frame)
  }

  return () => {
    cancelAnimationFrame(frameId)
    resizeObserver.disconnect()
    intersectionObserver.disconnect()
  }
}
