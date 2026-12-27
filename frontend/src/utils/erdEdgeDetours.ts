/**
 * Detours for ERD relationship edges that would run behind a table.
 *
 * An edge leaves its child on the side facing the parent and turns once in the
 * gap between the two. When the user drags one table over the other there is
 * no gap, and the edge is drawn behind both. Dragged further, a third table
 * can end up in its way.
 *
 * `routeEdges` gives such an edge a path of its own: a single turn beside the
 * tables where that keeps it in sight and off other lines, or else a loop
 * around them. It looks only at the edges of tables the user has moved, so the
 * automatic layout keeps the lanes `assignEdgeLanes` gives it.
 *
 * Paths are placed one at a time, shortest first, each kept off the lines
 * already there where it has room. If neither shape has a path in sight, as
 * when tables cover a key row on both sides, the edge takes the single turn
 * that shows most of it. Part of it stays hidden then, even where a loop or a
 * path with more turns would show more.
 */

import {
  assignEdgeLanes,
  LANE_MARGIN,
  LANE_SPACING,
  laneX,
  MIN_SEPARATION,
  type EdgeLane,
  type LaneEdgeInput,
} from './erdEdgeLanes'

/** A line nearer than this (px) to a table's edge reads as its border. */
const TABLE_CLEARANCE = 4
/** Less than this (px) is rounding, not an overlap. */
const ROUNDING = 0.5

/** px of extra line a path may take to keep 1 px of it in sight, … */
const HIDDEN_COST = 1000
/** … to keep a stretch from reading as one with another line, … */
const CROWDED_COST = 300
/** … to run a full `LANE_SPACING` from another line, … */
const NEAR_COST = 30
/** … or to save a crossing. */
const CROSSING_COST = 30

/**
 * Furthest (px) a part of a loop slides to get off other lines. That is room
 * for 20 lines around one table; with more, some run closer than a lane.
 */
const MAX_SLIDE = 20 * LANE_SPACING

export type TableSide = 'left' | 'right'

const SIDES: readonly TableSide[] = ['left', 'right']
/** The sides an edge can leave its child and its parent on. */
const SIDE_PAIRS = SIDES.flatMap((from) => SIDES.map((to) => [from, to] as const))

/** A rendered table, in canvas px. */
export interface TableBox {
  readonly id: string
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

export interface DetourEdgeInput extends LaneEdgeInput {
  readonly fromTable: { readonly id: string }
  readonly toTable: { readonly id: string }
}

/**
 * An edge's own path: out of the child to `fromX`, up or down to `crossY`,
 * across to `toX`, and up or down to the parent's row. With a single turn
 * `toX` equals `fromX` and `crossY` is the parent's row.
 */
export interface EdgeDetour {
  readonly fromSide: TableSide
  readonly toSide: TableSide
  readonly fromX: number
  readonly crossY: number
  readonly toX: number
}

export interface EdgeRoutes {
  /**
   * As `assignEdgeLanes` returns them for all edges. An edge with a detour does
   * not use its lane.
   */
  readonly lanes: ReadonlyMap<string, EdgeLane>
  readonly detours: ReadonlyMap<string, EdgeDetour>
}

interface RouteOptions {
  readonly tables: readonly TableBox[]
  /** Ids of the tables the user has moved. */
  readonly moved: ReadonlySet<string>
  /** px an end may be drawn above or below its row where edges share it. */
  readonly endReach: number
}

/** One end of an edge. */
interface Port {
  readonly table: TableBox
  readonly y: number
  /** px its anchor sits outside the table's side. */
  readonly outset: number
  /** Distance (px) the stretch along its row keeps from other tables. */
  readonly clearance: number
}

interface Ports {
  readonly from: Port
  readonly to: Port
}

/** A straight stretch of a line. `at` is its y when horizontal, else its x. */
interface Stretch {
  readonly horizontal: boolean
  readonly at: number
  readonly start: number
  readonly end: number
  readonly clearance: number
  /** The key row it runs to: edges into one key may share that stretch. */
  readonly row?: string
}

interface Path {
  readonly detour: EdgeDetour
  readonly length: number
  /** Its length and what it pays for the lines it meets. */
  readonly cost: number
}

/** Where a line may run along one axis. */
interface Span {
  readonly start: number
  readonly end: number
}

/** Places beside the tables where a line can turn or cross. */
interface TableTracks {
  /** Least distance (px) from an anchor to the first turn. */
  readonly firstTurn: number
  /** x of its verticals. */
  readonly xs: readonly number[]
  /** y of its crossing. */
  readonly ys: readonly number[]
}

const outward = (side: TableSide): number => (side === 'right' ? 1 : -1)

const anchorX = ({ table, outset }: Port, side: TableSide): number =>
  side === 'right' ? table.right + outset : table.left - outset

/** px a turn at `x` lies out from the anchor on `side` of the table. */
const turnDistance = (port: Port, side: TableSide, x: number): number =>
  (x - anchorX(port, side)) * outward(side)

function stretch(horizontal: boolean, at: number, a: number, b: number): Stretch {
  return {
    horizontal,
    at,
    start: Math.min(a, b),
    end: Math.max(a, b),
    clearance: TABLE_CLEARANCE,
  }
}

/** From an anchor along its row to the turn at `x`. */
function alongRow(port: Port, side: TableSide, x: number): Stretch {
  return {
    ...stretch(true, port.y, anchorX(port, side), x),
    clearance: port.clearance,
    row: `${port.table.id}|${side}|${port.y}`,
  }
}

function stretchesOf({ from, to }: Ports, d: EdgeDetour): readonly Stretch[] {
  const rows = [
    alongRow(from, d.fromSide, d.fromX),
    alongRow(to, d.toSide, d.toX),
  ]
  if (d.fromX === d.toX) return [...rows, stretch(false, d.fromX, from.y, to.y)]
  return [
    ...rows,
    stretch(false, d.fromX, from.y, d.crossY),
    stretch(true, d.crossY, d.fromX, d.toX),
    stretch(false, d.toX, d.crossY, to.y),
  ]
}

/** The part of `s` behind a table, or within `clearance` beside it. */
function behind(s: Stretch, t: TableBox, clearance: number): Span | null {
  const near = s.horizontal ? t.top : t.left
  const far = s.horizontal ? t.bottom : t.right
  if (s.at <= near - clearance || s.at >= far + clearance) return null
  const start = Math.max(s.start, s.horizontal ? t.left : t.top)
  const end = Math.min(s.end, s.horizontal ? t.right : t.bottom)
  return end - start < ROUNDING ? null : { start, end }
}

const inSight = (s: Stretch, tables: readonly TableBox[]): boolean =>
  tables.every((t) => behind(s, t, s.clearance) === null)

/** px of `s` that tables cover. Tables may overlap each other. */
function coveredPx(s: Stretch, tables: readonly TableBox[]): number {
  const parts = tables
    .map((t) => behind(s, t, 0))
    .filter((part) => part !== null)
    .sort((a, b) => a.start - b.start)
  let sum = 0
  let reached = -Infinity
  for (const { start, end } of parts) {
    sum += Math.max(0, end - Math.max(start, reached))
    reached = Math.max(reached, end)
  }
  return sum
}

/** Index of the first of `count` ascending positions at or past `at`. */
function firstAt(
  at: number,
  count: number,
  position: (index: number) => number,
): number {
  let low = 0
  let high = count
  while (low < high) {
    const mid = (low + high) >> 1
    if (position(mid) < at) low = mid + 1
    else high = mid
  }
  return low
}

const firstLineAt = (lines: readonly Stretch[], at: number): number =>
  firstAt(at, lines.length, (i) => lines[i].at)

const firstTrackAt = (tracks: readonly number[], at: number): number =>
  firstAt(at, tracks.length, (i) => tracks[i])

/** The tracks within `reach()` px of `at`, nearest first. */
function* nearestTracks(
  tracks: readonly number[],
  at: number,
  reach: () => number,
): Generator<number> {
  let after = firstTrackAt(tracks, at)
  let before = after - 1
  for (;;) {
    const up = after < tracks.length ? tracks[after] - at : Infinity
    const down = before >= 0 ? at - tracks[before] : Infinity
    if (Math.min(up, down) >= reach()) return
    if (up < down) yield tracks[after++]
    else yield tracks[before--]
  }
}

/**
 * The lines already placed, each way sorted by `at`. Routing asks for the cost
 * of thousands of stretches, so each one looks only at the lines it can reach.
 */
class PlacedLines {
  readonly horizontal: Stretch[] = []
  readonly vertical: Stretch[] = []
  /** Tracks beside the lines, ascending: x of verticals, y of crossings. */
  readonly xs: number[] = []
  readonly ys: number[] = []

  add(stretches: readonly Stretch[]): void {
    for (const s of stretches) {
      const list = s.horizontal ? this.horizontal : this.vertical
      list.splice(firstLineAt(list, s.at), 0, s)
      const tracks = s.horizontal ? this.ys : this.xs
      for (const d of [LANE_SPACING, MIN_SEPARATION]) {
        // Whole px, since lanes are often a fraction of one apart.
        for (const track of [Math.floor(s.at - d), Math.ceil(s.at + d)]) {
          const i = firstTrackAt(tracks, track)
          if (tracks[i] !== track) tracks.splice(i, 0, track)
        }
      }
    }
  }

  /**
   * Cost of running `s` beside and across these lines. Stops counting at
   * `limit`, which a path that is already dearer than another passes.
   */
  cost(s: Stretch, limit: number): number {
    const beside = this.costBeside(s, limit)
    return beside + this.costAcross(s, limit - beside)
  }

  /** Whether `s` runs so close beside one of these lines that they read as one. */
  crowds(s: Stretch): boolean {
    return this.costBeside(s, CROWDED_COST) >= CROWDED_COST
  }

  private costBeside(s: Stretch, limit: number): number {
    const parallel = s.horizontal ? this.horizontal : this.vertical
    const reach = LANE_SPACING - 1e-6
    let cost = 0
    for (let i = firstLineAt(parallel, s.at - reach); i < parallel.length; i += 1) {
      const l = parallel[i]
      if (l.at > s.at + reach || cost >= limit) break
      if (s.row !== undefined && s.row === l.row) continue
      // Stretches that only meet end to end read as one line too.
      if (l.start > s.end + ROUNDING || s.start > l.end + ROUNDING) continue
      const apart = Math.abs(l.at - s.at)
      cost +=
        apart > MIN_SEPARATION - 1e-6
          ? NEAR_COST
          : CROWDED_COST * (2 - apart / MIN_SEPARATION)
    }
    return cost
  }

  private costAcross(s: Stretch, limit: number): number {
    const across = s.horizontal ? this.vertical : this.horizontal
    const last = s.end - ROUNDING
    let cost = 0
    for (let i = firstLineAt(across, s.start + ROUNDING); i < across.length; i += 1) {
      const l = across[i]
      if (l.at >= last || cost >= limit) break
      if (s.at > l.start + ROUNDING && s.at < l.end - ROUNDING) {
        cost += CROSSING_COST
      }
    }
    return cost
  }
}

/**
 * Cost of a path, leaving out what tables hide of it: its length and the lines
 * it meets. Exact below `limit`; from there on, any number that is no less.
 */
function pathCost(
  ports: Ports,
  detour: EdgeDetour,
  lines: PlacedLines,
  limit = Infinity,
): number {
  const stretches = stretchesOf(ports, detour)
  let cost = stretches.reduce((sum, s) => sum + s.end - s.start, 0)
  for (const s of stretches) {
    if (cost >= limit) break
    cost += lines.cost(s, limit - cost)
  }
  return cost
}

/** How far a line at `at` can run either way from `from` in sight, if at all. */
function clearSpan(
  horizontal: boolean,
  at: number,
  from: number,
  clearance: number,
  tables: readonly TableBox[],
): Span {
  let start = -Infinity
  let end = Infinity
  for (const t of tables) {
    const near = horizontal ? t.top : t.left
    const far = horizontal ? t.bottom : t.right
    if (at <= near - clearance || at >= far + clearance) continue
    const [low, high] = horizontal ? [t.left, t.right] : [t.top, t.bottom]
    if (high <= from) start = Math.max(start, high)
    else if (low >= from) end = Math.min(end, low)
    else return { start: from, end: from }
  }
  return { start, end }
}

const inSpan = ({ start, end }: Span, v: number): boolean =>
  v >= start && v <= end

/** Where an edge can turn beside a table: past its glyphs, before any table. */
function turnSpan(
  port: Port,
  side: TableSide,
  firstTurn: number,
  tables: readonly TableBox[],
): Span {
  const anchor = anchorX(port, side)
  const clear = clearSpan(true, port.y, anchor, port.clearance, tables)
  return side === 'right'
    ? { start: anchor + firstTurn, end: clear.end }
    : { start: clear.start, end: anchor - firstTurn }
}

/** The positions `distances` px to either side of each of `values`. */
function beside(
  values: readonly number[],
  distances: readonly number[],
): readonly number[] {
  // Tables stand in columns, so most of these fall on each other.
  return [
    ...new Set(values.flatMap((v) => distances.flatMap((d) => [v - d, v + d]))),
  ]
}

/**
 * Tracks beside every table: first with room for the glyphs and for the eye,
 * then for gaps too narrow for that.
 */
function tracksBesideTables(
  tables: readonly TableBox[],
): readonly TableTracks[] {
  const sides = tables.flatMap((t) => [t.left, t.right])
  const edges = tables.flatMap((t) => [t.top, t.bottom])
  const tight = TABLE_CLEARANCE + 1
  return [
    {
      firstTurn: LANE_MARGIN,
      xs: beside(sides, [LANE_MARGIN]),
      ys: beside(edges, [LANE_SPACING]),
    },
    {
      firstTurn: MIN_SEPARATION,
      xs: beside(sides, [LANE_MARGIN, tight]),
      ys: beside(edges, [LANE_SPACING, tight]),
    },
  ]
}

/** The cheapest path in sight with a single turn, or null when there is none. */
function bestSingleTurn(
  ports: Ports,
  { firstTurn, xs }: TableTracks,
  tables: readonly TableBox[],
  lines: PlacedLines,
): Path | null {
  const { from, to } = ports
  const top = Math.min(from.y, to.y)
  const bottom = Math.max(from.y, to.y)
  const between = tables.filter((t) => t.bottom > top && t.top < bottom)
  const pairs = SIDE_PAIRS.map(([fromSide, toSide]) => {
    const beforeTurn = turnSpan(from, fromSide, firstTurn, tables)
    const afterTurn = turnSpan(to, toSide, firstTurn, tables)
    const start = Math.max(beforeTurn.start, afterTurn.start)
    const end = Math.min(beforeTurn.end, afterTurn.end)
    const a = anchorX(from, fromSide)
    const b = anchorX(to, toSide)
    return { fromSide, toSide, start, end, a, b, middle: (a + b) / 2 }
  }).filter((p) => p.start <= p.end)

  let best: Path | null = null
  const tryTurns = (at: (p: (typeof pairs)[number]) => Iterable<number>) => {
    const turns = []
    for (const p of pairs) {
      for (const x of at(p)) {
        if (!Number.isFinite(x) || !inSpan(p, x)) continue
        const length = Math.abs(x - p.a) + Math.abs(x - p.b) + bottom - top
        if (!best || length < best.cost) turns.push({ p, x, length })
      }
    }
    turns.sort(
      (q, r) =>
        q.length - r.length ||
        Math.abs(q.x - q.p.middle) - Math.abs(r.x - r.p.middle),
    )
    for (const { p, x, length } of turns) {
      if (best && best.cost <= length) break
      if (!inSight(stretch(false, x, from.y, to.y), between)) continue
      const { fromSide, toSide } = p
      const detour = { fromSide, toSide, fromX: x, crossY: to.y, toX: x }
      const cost = pathCost(ports, detour, lines, best?.cost)
      if (!best || cost < best.cost) best = { detour, length, cost }
    }
  }
  tryTurns((p) => [p.start, p.end, p.middle, ...xs])
  // Any gap between tables has a track of theirs in it, so without a path by
  // now there is none to move off the lines.
  if (best) tryTurns(() => lines.xs)
  return best
}

/** The shortest loop in sight on each pair of sides, whatever lines it meets. */
function shortestLoops(
  { from, to }: Ports,
  { firstTurn, xs, ys }: TableTracks,
  tables: readonly TableBox[],
): readonly Omit<Path, 'cost'>[] {
  const turns = (port: Port) => (side: TableSide) => {
    const span = turnSpan(port, side, firstTurn, tables)
    return [side === 'right' ? span.start : span.end, ...xs]
      .filter((x) => inSpan(span, x))
      .sort((p, q) => (p - q) * outward(side))
      .map((x) => ({
        x,
        length: Math.abs(x - anchorX(port, side)),
        span: clearSpan(false, x, port.y, TABLE_CLEARANCE, tables),
      }))
  }
  const fromTurns = SIDES.map(turns(from))
  const toTurns = SIDES.map(turns(to))
  const crossings = ys
    .map((y) => ({ y, climb: Math.abs(y - from.y) + Math.abs(y - to.y) }))
    .sort((p, q) => p.climb - q.climb || p.y - q.y)

  return SIDES.flatMap((fromSide, i) =>
    SIDES.flatMap((toSide, j) => {
      let best: Omit<Path, 'cost'> | null = null
      for (const first of fromTurns[i]) {
        for (const { y: crossY, climb } of crossings) {
          const soFar = first.length + climb
          if (best && soFar >= best.length) break
          if (!inSpan(first.span, crossY)) continue
          for (const last of toTurns[j]) {
            if (best && soFar + last.length >= best.length) break
            const length = soFar + Math.abs(last.x - first.x) + last.length
            if (best && length >= best.length) continue
            if (last.x === first.x || !inSpan(last.span, crossY)) continue
            const across = stretch(true, crossY, first.x, last.x)
            if (!inSight(across, tables)) continue
            const detour = { fromSide, toSide, fromX: first.x, crossY, toX: last.x }
            best = { detour, length }
          }
        }
      }
      return best ? [best] : []
    }),
  ).sort((p, q) => p.length - q.length)
}

/** Move each part of a loop off the lines it meets, where that pays. */
function clearOfLines(
  ports: Ports,
  loop: Omit<Path, 'cost'>,
  firstTurn: number,
  tables: readonly TableBox[],
  lines: PlacedLines,
): Path {
  let best = { ...loop, cost: pathCost(ports, loop.detour, lines) }
  const fits = (d: EdgeDetour) =>
    turnDistance(ports.from, d.fromSide, d.fromX) >= firstTurn &&
    turnDistance(ports.to, d.toSide, d.toX) >= firstTurn &&
    stretchesOf(ports, d).every((s) => inSight(s, tables))
  for (const part of ['fromX', 'toX', 'crossY'] as const) {
    const tracks = part === 'crossY' ? lines.ys : lines.xs
    // No further than the lines cost it, so that a small gain never takes the
    // loop a long way round.
    const reach = () => Math.min(MAX_SLIDE, best.cost - loop.length)
    for (const value of nearestTracks(tracks, loop.detour[part], reach)) {
      const detour = { ...best.detour, [part]: value }
      if (detour.fromX === detour.toX) continue
      const cost = pathCost(ports, detour, lines, best.cost)
      if (cost < best.cost && fits(detour)) best = { ...best, detour, cost }
    }
  }
  return best
}

/** The single turn that shows most of an edge with no path in sight. */
function leastHidden(
  ports: Ports,
  direct: EdgeDetour,
  { firstTurn, xs }: TableTracks,
  tables: readonly TableBox[],
  lines: PlacedLines,
): EdgeDetour {
  const { from, to } = ports
  const turns = SIDE_PAIRS.flatMap(([fromSide, toSide]) =>
    [
      anchorX(from, fromSide) + outward(fromSide) * firstTurn,
      anchorX(to, toSide) + outward(toSide) * firstTurn,
      ...xs,
    ]
      .filter(
        (x) =>
          turnDistance(from, fromSide, x) >= firstTurn &&
          turnDistance(to, toSide, x) >= firstTurn,
      )
      .map((x) => ({ fromSide, toSide, fromX: x, crossY: to.y, toX: x })),
  )
  let best = { detour: direct, cost: Infinity }
  for (const detour of [direct, ...turns]) {
    const covered = stretchesOf(ports, detour).reduce(
      (sum, s) => sum + coveredPx(s, tables) * HIDDEN_COST,
      0,
    )
    if (covered >= best.cost) continue
    const cost = covered + pathCost(ports, detour, lines)
    if (cost < best.cost) best = { detour, cost }
  }
  return best.detour
}

/** A path for an edge that a table hides on its `direct` one. */
function findDetour(
  ports: Ports,
  direct: EdgeDetour,
  tableTracks: readonly TableTracks[],
  tables: readonly TableBox[],
  lines: PlacedLines,
): EdgeDetour {
  for (const tracks of tableTracks) {
    let best = bestSingleTurn(ports, tracks, tables, lines)
    // A single turn is easiest to follow, unless it reads as another line.
    const alone =
      best && !stretchesOf(ports, best.detour).some((s) => lines.crowds(s))
    if (best && alone) return best.detour
    for (const loop of shortestLoops(ports, tracks, tables)) {
      if (best && best.cost <= loop.length) break
      const path = clearOfLines(ports, loop, tracks.firstTurn, tables, lines)
      if (!best || path.cost < best.cost) best = path
    }
    if (best) return best.detour
  }
  return leastHidden(ports, direct, tableTracks[0], tables, lines)
}

/**
 * Route all edges, taking those of moved tables around the tables in their way
 * where a single turn or a loop can.
 *
 * @param edges - edge anchors in canvas px. Self-loops should be left out.
 * @returns the lanes `assignEdgeLanes` gives all edges, and a detour to use
 *   instead for each edge of a moved table that a table would hide.
 */
export function routeEdges(
  edges: readonly DetourEdgeInput[],
  { tables, moved, endReach }: RouteOptions,
): EdgeRoutes {
  const detours = new Map<string, EdgeDetour>()
  const movable = edges.filter(
    (e) => moved.has(e.fromTable.id) || moved.has(e.toTable.id),
  )
  if (movable.length === 0) return { lanes: assignEdgeLanes(edges), detours }

  const boxes = new Map(tables.map((t) => [t.id, t]))
  const rowUses = new Map<string, number>()
  const rowKey = (tableId: string, y: number) => `${tableId}|${y}`
  for (const e of edges) {
    for (const row of [rowKey(e.fromTable.id, e.fromY), rowKey(e.toTable.id, e.toY)]) {
      rowUses.set(row, (rowUses.get(row) ?? 0) + 1)
    }
  }
  const sideOf = (tableId: string, x: number): TableSide => {
    const { left, right } = boxes.get(tableId)!
    return x > (left + right) / 2 ? 'right' : 'left'
  }
  const toPort = (tableId: string, x: number, y: number): Port => {
    const table = boxes.get(tableId)!
    const shared = rowUses.get(rowKey(tableId, y))! > 1
    return {
      table,
      y,
      outset: Math.max(x - table.right, table.left - x),
      clearance: shared ? Math.max(TABLE_CLEARANCE, endReach) : TABLE_CLEARANCE,
    }
  }
  const portsOf = (e: DetourEdgeInput): Ports => ({
    from: toPort(e.fromTable.id, e.fromX, e.fromY),
    to: toPort(e.toTable.id, e.toX, e.toY),
  })
  // Edges without a detour keep the lanes they had, so none of them moves
  // when another one is taken out of its lane.
  const lanes = assignEdgeLanes(edges)
  /** The path ErdEdge draws when an edge has no detour. */
  const direct = (e: DetourEdgeInput): EdgeDetour => {
    const x = laneX(lanes.get(e.id), e.fromX, e.toX)
    return {
      fromSide: sideOf(e.fromTable.id, e.fromX),
      toSide: sideOf(e.toTable.id, e.toX),
      fromX: x,
      crossY: e.toY,
      toX: x,
    }
  }

  const hidden = new Map(
    movable
      .filter((e) =>
        stretchesOf(portsOf(e), direct(e)).some((s) => !inSight(s, tables)),
      )
      .map((e) => [e.id, e]),
  )
  if (hidden.size === 0) return { lanes, detours }

  const lines = new PlacedLines()
  for (const e of edges) {
    if (!hidden.has(e.id)) lines.add(stretchesOf(portsOf(e), direct(e)))
  }
  const tableTracks = tracksBesideTables(tables)
  // Shortest first, so that the ones further out go around the ones inside.
  const rise = (e: DetourEdgeInput) => Math.abs(e.fromY - e.toY)
  const inOrder = [...hidden.values()].sort(
    (a, b) => rise(a) - rise(b) || (a.id < b.id ? -1 : 1),
  )
  for (const e of inOrder) {
    const ports = portsOf(e)
    const detour = findDetour(ports, direct(e), tableTracks, tables, lines)
    detours.set(e.id, detour)
    lines.add(stretchesOf(ports, detour))
  }
  return { lanes, detours }
}
