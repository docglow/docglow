/**
 * End points for ERD relationship edges that attach to the same place.
 *
 * Every edge into one key column is anchored at the centre of that column's
 * row. Drawn there, their last stretches lie on top of each other and read as
 * one line. This module spreads the ends that share an anchor up and down the
 * table's side, so each edge can be followed all the way to the table.
 *
 * It runs after `routeEdges`, unless `ui.erd.line_ends` is `shared`, and leaves
 * every lane and detour where it is. Ends are ordered by them instead: of the
 * edges that come from above, the one turning nearest the table ends
 * highest, and of those from below, lowest.
 * That way no edge's last stretch crosses the vertical of another edge into
 * the same key.
 *
 * Ends stay within `END_REACH` of the anchor, so the more edges share a key
 * the closer they sit: 8 px apart for up to four, 4 px for eight. They get
 * less where the table ends just past the row, or where the next row has
 * edges of its own.
 *
 * An edge whose anchors sit at the same y stays straight if its other end can
 * move along. If not, it steps up or down beside its less crowded end, before
 * any other edge turns, and crosses the gap at the height of its crowded end.
 */

import type { EdgeDetour } from './erdEdgeDetours'
import {
  LANE_MARGIN,
  laneX,
  MIN_SEPARATION,
  type EdgeLane,
  type LaneEdgeInput,
} from './erdEdgeLanes'
import { ROW_H_COL } from './erdNodeDimensions'

/** Furthest a shared end may sit from its anchor: 3 px past the row's edge. */
export const END_REACH = ROW_H_COL / 2 + 3
/**
 * Share of the distance to the next anchor on the same side that a group of
 * ends may use. Under a half, so two busy rows keep a gap between them. The
 * table's edge counts as if a mirrored anchor lay past it.
 */
const NEIGHBOUR_SHARE = 0.4
/**
 * px from the table at which a straight edge steps to its other end's height:
 * past the crow's-foot glyphs (23 px) and short of the first lane.
 */
const STEP_DISTANCE = LANE_MARGIN - 2

/** Ends closer than this (px) in y count as a straight edge. */
const STRAIGHT_EPSILON = 1

/** The table an edge end attaches to, in canvas px. */
export interface EndTable {
  readonly id: string
  readonly top: number
  readonly bottom: number
}

export interface EndEdgeInput extends LaneEdgeInput {
  readonly fromTable: EndTable
  readonly toTable: EndTable
}

export interface EdgeEnd {
  /** px to draw the end below (or, negative, above) its anchor. */
  readonly offset: number
  /** px to the next end at the same anchor; absent when it has none. */
  readonly spacing?: number
}

export interface EdgeEnds {
  readonly from: EdgeEnd
  readonly to: EdgeEnd
  /**
   * x at which an edge whose anchors sit at the same y, and which so has no
   * lane, turns to its crowded end. A straight edge has one too: past it, the
   * edge runs beside others and may take clicks only halfway to them.
   */
  readonly stepX?: number
}

interface End {
  readonly edgeId: string
  readonly side: 'from' | 'to'
  readonly table: EndTable
  readonly x: number
  readonly y: number
  /** Whether the edge comes from above (-1), straight across (0) or below (1). */
  readonly heading: number
  /** px from the table's side to the edge's vertical. */
  readonly turn: number
}

/** How far ends may sit above and below one anchor, in px. */
interface Room {
  readonly up: number
  readonly down: number
}

interface PlacedEnd extends EdgeEnd {
  readonly room: Room
}

function toEnd(
  edge: EndEdgeInput,
  side: 'from' | 'to',
  lane: EdgeLane | undefined,
  detour: EdgeDetour | undefined,
): End {
  const [table, x, y, otherY] =
    side === 'from'
      ? [edge.fromTable, edge.fromX, edge.fromY, edge.toY]
      : [edge.toTable, edge.toX, edge.toY, edge.fromY]
  // A loop heads for where it crosses, not straight for its other end.
  const farY = detour && detour.fromX !== detour.toX ? detour.crossY : otherY
  const turnX =
    detour?.[side === 'from' ? 'fromX' : 'toX'] ??
    laneX(lane, edge.fromX, edge.toX)
  const end = { edgeId: edge.id, side, table, x, y }
  // ErdEdge draws a self-loop close to the table, leaving upwards and coming
  // back from below.
  if (edge.fromTable.id === edge.toTable.id) {
    return { ...end, heading: side === 'from' ? -1 : 1, turn: 0 }
  }
  return {
    ...end,
    heading: Math.abs(farY - y) < STRAIGHT_EPSILON ? 0 : Math.sign(farY - y),
    turn: Math.abs(turnX - x),
  }
}

/** Top to bottom along the table's side. */
function compareEnds(a: End, b: End): number {
  if (a.heading !== b.heading) return a.heading - b.heading
  if (a.turn !== b.turn) return a.heading < 0 ? a.turn - b.turn : b.turn - a.turn
  return a.edgeId < b.edgeId ? -1 : a.edgeId > b.edgeId ? 1 : 0
}

/** Offsets for `count` ends, centred on the anchor where the room allows. */
function spread(count: number, { up, down }: Room): readonly EdgeEnd[] {
  if (count < 2) return [{ offset: 0 }]
  const spacing = Math.min(MIN_SEPARATION, (up + down) / (count - 1))
  const span = spacing * (count - 1)
  const first = Math.min(Math.max(-span / 2, -up), down - span)
  return Array.from({ length: count }, (_, i) => ({
    offset: first + i * spacing,
    spacing,
  }))
}

/** An end alone at its anchor moves along with a straight edge's other end. */
function follow(end: PlacedEnd, other: PlacedEnd): EdgeEnd {
  const fits =
    other.offset >= -end.room.up && other.offset <= end.room.down
  return end.spacing === undefined && fits ? { offset: other.offset } : end
}

/** Ends of an edge whose anchors sit at the same y. */
function straightEnds(
  { fromX, toX }: EndEdgeInput,
  placedFrom: PlacedEnd,
  placedTo: PlacedEnd,
): EdgeEnds {
  const from = follow(placedFrom, placedTo)
  const to = follow(placedTo, placedFrom)
  const fromIsCrowded = (from.spacing ?? Infinity) < (to.spacing ?? Infinity)
  const [nearX, farX] = fromIsCrowded ? [toX, fromX] : [fromX, toX]
  const distance = Math.min(STEP_DISTANCE, Math.abs(farX - nearX) / 2)
  return { from, to, stepX: nearX + Math.sign(farX - nearX) * distance }
}

/**
 * Give each edge end that shares its anchor a point of its own.
 *
 * @param edges - edge anchors in canvas px, self-loops included.
 * @param lanes - the lanes `routeEdges` gave the same edges.
 * @param detours - the detours it gave some of them, which override their lanes.
 * @returns ends per edge id. Edges alone at both of their anchors are absent.
 */
export function assignEdgeEnds(
  edges: readonly EndEdgeInput[],
  lanes: ReadonlyMap<string, EdgeLane>,
  detours: ReadonlyMap<string, EdgeDetour> = new Map(),
): ReadonlyMap<string, EdgeEnds> {
  // One side of one table → anchor y → the ends there.
  const sides = new Map<string, Map<number, End[]>>()
  for (const edge of edges) {
    const lane = lanes.get(edge.id)
    const detour = detours.get(edge.id)
    for (const end of [
      toEnd(edge, 'from', lane, detour),
      toEnd(edge, 'to', lane, detour),
    ]) {
      const key = `${end.table.id}|${end.x}`
      const anchors = sides.get(key) ?? new Map<number, End[]>()
      sides.set(key, anchors)
      const ends = anchors.get(end.y)
      if (ends) ends.push(end)
      else anchors.set(end.y, [end])
    }
  }

  const placed = {
    from: new Map<string, PlacedEnd>(),
    to: new Map<string, PlacedEnd>(),
  }
  for (const anchors of sides.values()) {
    const ys = [...anchors.keys()].sort((a, b) => a - b)
    ys.forEach((y, i) => {
      const ends = [...anchors.get(y)!].sort(compareEnds)
      const { top, bottom } = ends[0].table
      // A single end moves only to keep its edge straight, and then stays in
      // its own row.
      const limit = ends.length > 1 ? END_REACH : ROW_H_COL / 2
      const reach = (toNextAnchor: number, toTableEdge: number) =>
        Math.min(
          limit,
          NEIGHBOUR_SHARE * Math.min(toNextAnchor, 2 * toTableEdge),
        )
      const room: Room = {
        up: reach(y - (ys[i - 1] ?? -Infinity), y - top),
        down: reach((ys[i + 1] ?? Infinity) - y, bottom - y),
      }
      const spreadEnds = spread(ends.length, room)
      ends.forEach((end, k) => {
        placed[end.side].set(end.edgeId, { ...spreadEnds[k], room })
      })
    })
  }

  const result = new Map<string, EdgeEnds>()
  for (const edge of edges) {
    const from = placed.from.get(edge.id)!
    const to = placed.to.get(edge.id)!
    if (from.spacing === undefined && to.spacing === undefined) continue
    const straight =
      !detours.has(edge.id) &&
      Math.abs(edge.fromY - edge.toY) < STRAIGHT_EPSILON
    result.set(edge.id, straight ? straightEnds(edge, from, to) : { from, to })
  }
  return result
}
