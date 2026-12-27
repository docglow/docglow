/**
 * Lane assignment for ERD relationship edges.
 *
 * `ErdEdge` draws each relationship as an orthogonal H-V-H path, unless it has a
 * detour (`erdEdgeDetours.ts`): out of the child's FK column, along a vertical
 * segment, into the parent's PK column.
 * Turning every edge at the midpoint of its gap stacked all of a channel's
 * vertical segments on the same x, so edges merged into shared trunks and
 * you could not tell which column went to which table.
 *
 * This module gives every edge in a channel its own vertical lane. A channel
 * starts as the set of edges spanning the same horizontal gap (same left and
 * right anchor x, e.g. one dagre rank to the next). A dragged table gets a gap
 * of its own, so channels whose verticals would land on each other are then
 * merged, and their lanes are laid out inside the part of the gap that all
 * their edges cross. Within a channel, lanes are ordered so no edge's horizontal run crosses another edge's vertical run
 * whenever such an order exists:
 *
 *   - Edge `a`'s left run sits at `a.leftY` and spans [left, laneX(a)]. It
 *     crosses edge `b`'s vertical when `b` turns left of `a` and `a.leftY`
 *     lies strictly inside `b`'s vertical span, so `a` must turn before `b`.
 *   - Edge `a`'s right run sits at `a.rightY` and spans [laneX(a), right].
 *     It crosses `b`'s vertical when `b` turns right of `a` and `a.rightY`
 *     lies strictly inside `b`'s span, so `b` must turn before `a`.
 *
 * Those constraints are topologically sorted, so a channel gets a
 * crossing-free order whenever one exists. When the constraints form a
 * cycle, a crossing is unavoidable; a local search then trims the count.
 * Ties break on geometry then edge id, so the output depends only on the
 * input coordinates, never on input order.
 *
 * Where the shared part is too narrow to hold a merged channel, the channel
 * with fewer edges slides sideways inside its own gap instead. When neither
 * way reaches `MIN_SEPARATION`, both are tried again for less, one px at a
 * time. Lines can still coincide where not even 1 px can be had.
 *
 * Verticals that only meet end to end on one x also read as one line. A merge
 * counts them only at `MIN_SEPARATION`; what is left, a last round of slides
 * parts, down to `END_TO_END_FLOOR`.
 *
 * Edges whose two ends sit at the same y take no lane; `assignEdgeEnds` may
 * give them a step. Endpoints shared by two edges (several FKs into one PK
 * column) are not crossings: those runs meet at the shared anchor. Unless
 * `ui.erd.line_ends` is `shared`, `assignEdgeEnds` then spreads them in an
 * order that keeps them from crossing.
 */

/** Preferred distance between neighbouring lanes, in px. */
export const LANE_SPACING = 14
/**
 * Lanes stay this far inside the gap so they clear the crow's-foot glyphs,
 * which reach `2 * GLYPH_OFFSET` (20 px) plus a 3 px circle past the anchor.
 */
export const LANE_MARGIN = 26
/** Verticals of two channels closer than this (px) read as one line. */
export const MIN_SEPARATION = 8
/**
 * Least distance (px) asked between lines meeting end to end. A slide clears
 * every line by the distance tried, so this also bounds what it can cost an
 * overlapping pair.
 */
const END_TO_END_FLOOR = 5

/** Ends closer than this (px) in y count as a straight edge. */
const STRAIGHT_EPSILON = 1
/** Overlap tolerance (px) when testing whether a y sits inside a span. */
const SPAN_EPSILON = 0.5

export interface LaneEdgeInput {
  readonly id: string
  readonly fromX: number
  readonly fromY: number
  readonly toX: number
  readonly toY: number
}

export interface EdgeLane {
  /** 0 = the lane closest to the channel's left side. */
  readonly index: number
  /** Number of lanes in the channel. */
  readonly count: number
  /**
   * Span the lanes are laid out in, when channels with different gaps were
   * merged. Absent → the edge's own gap.
   */
  readonly gap?: { readonly left: number; readonly right: number }
  /** px to move off the lane's x, clear of another channel's vertical. */
  readonly shift?: number
}

interface ChannelEdge {
  readonly id: string
  readonly leftY: number
  readonly rightY: number
  readonly top: number
  readonly bottom: number
}

interface Channel {
  readonly left: number
  readonly right: number
  /** In lane order, left to right. */
  readonly edges: readonly ChannelEdge[]
  readonly merged: boolean
  readonly shift: number
  /** Derived from the fields above; kept because every pair test reads it. */
  readonly verticals: readonly Vertical[]
}

/** One edge's vertical segment as the channel would draw it. */
interface Vertical {
  readonly x: number
  readonly top: number
  readonly bottom: number
}

function toChannelEdge(e: LaneEdgeInput): ChannelEdge {
  const leftIsFrom = e.fromX <= e.toX
  const leftY = leftIsFrom ? e.fromY : e.toY
  const rightY = leftIsFrom ? e.toY : e.fromY
  return {
    id: e.id,
    leftY,
    rightY,
    top: Math.min(leftY, rightY),
    bottom: Math.max(leftY, rightY),
  }
}

function strictlyInside(y: number, e: ChannelEdge): boolean {
  return y > e.top + SPAN_EPSILON && y < e.bottom - SPAN_EPSILON
}

function compareEdges(a: ChannelEdge, b: ChannelEdge): number {
  if (a.leftY !== b.leftY) return a.leftY - b.leftY
  if (a.rightY !== b.rightY) return a.rightY - b.rightY
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * Order one channel's edges left-to-right.
 *
 * `cost[i][j]` counts the crossings between edges `i` and `j` when `i` turns
 * left of `j`. A greedy pass (Kahn's algorithm when the constraints are
 * acyclic) places next the edge whose crossings with the still-unplaced
 * edges are fewest, ties going to the smallest by `compareEdges`; that
 * yields a crossing-free order whenever one exists. If crossings remain (a
 * cycle), `reduceCrossings` moves single edges while that strictly lowers
 * the total.
 */
function orderChannel(edges: readonly ChannelEdge[]): readonly ChannelEdge[] {
  const sorted = [...edges].sort(compareEdges)
  const n = sorted.length
  const cost = sorted.map((a) =>
    sorted.map((b) => {
      if (a === b) return 0
      // a's right run spans [laneX(a), right], so it crosses b's vertical.
      const aRight = strictlyInside(a.rightY, b) ? 1 : 0
      // b's left run spans [left, laneX(b)], so it crosses a's vertical.
      const bLeft = strictlyInside(b.leftY, a) ? 1 : 0
      return aRight + bLeft
    }),
  )

  const pending = sorted.map((_, i) =>
    cost[i].reduce((sum, c) => sum + c, 0),
  )
  const placed = new Array<boolean>(n).fill(false)
  const order: number[] = []
  for (let step = 0; step < n; step += 1) {
    let pick = -1
    for (let i = 0; i < n; i += 1) {
      if (placed[i]) continue
      if (pick === -1 || pending[i] < pending[pick]) pick = i
    }
    placed[pick] = true
    order.push(pick)
    for (let i = 0; i < n; i += 1) pending[i] -= cost[i][pick]
  }

  return reduceCrossings(order, cost).map((i) => sorted[i])
}

/**
 * Local search over single-edge moves: take each edge out, reinsert it at
 * the position with the fewest crossings against the others, and keep the
 * move only if it is strictly better. Repeats until no move helps. Every
 * kept move lowers the total, so it terminates, and a crossing-free order
 * is left untouched.
 */
function reduceCrossings(
  initial: readonly number[],
  cost: readonly (readonly number[])[],
): readonly number[] {
  let order = [...initial]
  let improved = true
  while (improved) {
    improved = false
    for (let p = 0; p < order.length; p += 1) {
      const e = order[p]
      const rest = order.filter((_, k) => k !== p)
      // Crossings with the others if `e` is inserted before rest[q].
      let atQ = rest.reduce((sum, o) => sum + cost[e][o], 0)
      let best = atQ
      let bestQ = 0
      let current = p === 0 ? atQ : Number.POSITIVE_INFINITY
      for (let q = 1; q <= rest.length; q += 1) {
        const passed = rest[q - 1]
        atQ += cost[passed][e] - cost[e][passed]
        if (atQ < best) {
          best = atQ
          bestQ = q
        }
        if (q === p) current = atQ
      }
      if (best < current) {
        order = [...rest.slice(0, bestQ), e, ...rest.slice(bestQ)]
        improved = true
      }
    }
  }
  return order
}

function toChannel(c: Omit<Channel, 'verticals'>): Channel {
  const { left, right, shift } = c
  const count = c.edges.length
  const verticals = c.edges.map((e, index) => ({
    x: laneX({ index, count, shift }, left, right),
    top: e.top,
    bottom: e.bottom,
  }))
  return { ...c, verticals }
}

function collides(
  a: readonly Vertical[],
  b: readonly Vertical[],
  separation: number,
  endToEnd = false,
): boolean {
  // How far two spans must overlap to count; negative lets them only touch.
  const least = endToEnd ? -SPAN_EPSILON : SPAN_EPSILON
  return a.some((p) =>
    b.some(
      (q) =>
        p.top < q.bottom - least &&
        q.top < p.bottom - least &&
        Math.abs(p.x - q.x) < separation - 1e-6,
    ),
  )
}

/** The two channels as one, or null when their shared span cannot hold it. */
function mergeChannels(
  a: Channel,
  b: Channel,
  separation: number,
): Channel | null {
  const left = Math.max(a.left, b.left)
  const right = Math.min(a.right, b.right)
  const edges = [...a.edges, ...b.edges]
  const room = (right - left - 2 * LANE_MARGIN) / (edges.length - 1)
  if (room < separation) return null
  return toChannel({
    left,
    right,
    edges: orderChannel(edges),
    merged: true,
    shift: 0,
  })
}

/** Merge the first colliding pair that fits; false when there is none. */
function mergeOnePair(channels: Channel[], separation: number): boolean {
  // Lines meeting end to end on one x read as one. A merge parts them only with
  // full room, since with less it squeezes every line in both groups;
  // assignEdgeLanes slides the rest apart.
  const endToEnd = separation === MIN_SEPARATION
  for (let i = 0; i < channels.length; i += 1) {
    for (let j = i + 1; j < channels.length; j += 1) {
      const a = channels[i]
      const b = channels[j]
      if (!collides(a.verticals, b.verticals, separation, endToEnd)) continue
      const merged = mergeChannels(a, b, separation)
      if (!merged) continue
      // Not within reach of a third channel it could not also take in.
      const strands = channels.some(
        (c) =>
          c !== a &&
          c !== b &&
          collides(merged.verticals, c.verticals, separation) &&
          !mergeChannels(merged, c, separation),
      )
      if (strands) continue
      channels[i] = merged
      channels.splice(j, 1)
      return true
    }
  }
  return false
}

/**
 * Slide channels that still collide to the nearest free x inside their own
 * gap. Smallest channels first, so one stray edge moves rather than a whole
 * fan of them.
 */
function shiftApart(
  channels: Channel[],
  separation: number,
  endToEnd = false,
): void {
  const bySize = channels
    .map((_, i) => i)
    .sort((a, b) => channels[a].edges.length - channels[b].edges.length)
  for (const i of bySize) {
    const own = channels[i].verticals
    const others = channels.flatMap((c, k) => (k === i ? [] : c.verticals))
    if (!collides(own, others, separation, endToEnd)) continue
    const min = channels[i].left + LANE_MARGIN - own[0].x
    const max = channels[i].right - LANE_MARGIN - own[own.length - 1].x
    const shifts = new Set<number>()
    for (const v of own) {
      for (const o of others) {
        for (const s of [o.x - separation - v.x, o.x + separation - v.x]) {
          if (s >= min && s <= max) shifts.add(s)
        }
      }
    }
    const nearestFirst = [...shifts].sort(
      (a, b) => Math.abs(a) - Math.abs(b) || a - b,
    )
    for (const s of nearestFirst) {
      const moved = toChannel({ ...channels[i], shift: channels[i].shift + s })
      if (collides(moved.verticals, others, separation, endToEnd)) continue
      channels[i] = moved
      break
    }
  }
}

/**
 * Assign each non-straight edge a lane within its channel.
 *
 * @param edges - edge anchors in canvas px. Self-loops should be left out.
 * @returns lane per edge id. Straight edges (same y at both ends) and edges
 *   whose ends share an x are absent: `assignEdgeEnds` may give them a step,
 *   and the rest turn at the gap midpoint.
 */
export function assignEdgeLanes(
  edges: readonly LaneEdgeInput[],
): ReadonlyMap<string, EdgeLane> {
  const gaps = new Map<
    string,
    { left: number; right: number; edges: ChannelEdge[] }
  >()
  for (const e of edges) {
    if (Math.abs(e.fromX - e.toX) < 1) continue
    if (Math.abs(e.fromY - e.toY) < STRAIGHT_EPSILON) continue
    const left = Math.min(e.fromX, e.toX)
    const right = Math.max(e.fromX, e.toX)
    const key = `${left}|${right}`
    const gap = gaps.get(key)
    if (gap) gap.edges.push(toChannelEdge(e))
    else gaps.set(key, { left, right, edges: [toChannelEdge(e)] })
  }

  // Sorted so that which pair merges first does not depend on input order.
  const channels: Channel[] = [...gaps.values()]
    .sort((a, b) => a.left - b.left || a.right - b.right)
    .map((g) =>
      toChannel({
        ...g,
        edges: orderChannel(g.edges),
        merged: false,
        shift: 0,
      }),
    )
  // Where MIN_SEPARATION cannot be had, ask for one px less at a time, so a
  // crowded gap still gets close to the most room it can give.
  for (let separation = MIN_SEPARATION; separation >= 1; separation -= 1) {
    while (mergeOnePair(channels, separation));
    shiftApart(channels, separation)
  }
  for (let s = MIN_SEPARATION; s >= END_TO_END_FLOOR; s -= 1) {
    shiftApart(channels, s, true)
  }

  const lanes = new Map<string, EdgeLane>()
  for (const { left, right, edges: order, merged, shift } of channels) {
    order.forEach((e, index) => {
      lanes.set(e.id, {
        index,
        count: order.length,
        ...(merged && { gap: { left, right } }),
        ...(shift !== 0 && { shift }),
      })
    })
  }
  return lanes
}

/**
 * x of an edge's vertical segment. Lanes are spaced `LANE_SPACING` apart and
 * centred on the gap midpoint, shrinking evenly when the gap (less
 * `LANE_MARGIN` on each side) is too narrow to fit them all. A lane's `gap`
 * replaces the edge's ends; its `shift` then moves the resulting x.
 */
export function laneX(
  lane: EdgeLane | undefined,
  fromX: number,
  toX: number,
): number {
  const left = lane?.gap?.left ?? Math.min(fromX, toX)
  const right = lane?.gap?.right ?? Math.max(fromX, toX)
  const mid = (left + right) / 2 + (lane?.shift ?? 0)
  if (!lane || lane.count < 2) return mid
  const usable = Math.max(0, right - left - 2 * LANE_MARGIN)
  const spacing = Math.min(LANE_SPACING, usable / (lane.count - 1))
  return mid + (lane.index - (lane.count - 1) / 2) * spacing
}
