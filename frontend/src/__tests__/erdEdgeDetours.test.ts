import { describe, it, expect } from 'vitest'
import {
  routeEdges,
  type EdgeRoutes,
  type TableBox,
} from '../utils/erdEdgeDetours'
import {
  assignEdgeEnds,
  END_REACH,
  type EndEdgeInput,
} from '../utils/erdEdgeEnds'
import { laneX, MIN_SEPARATION } from '../utils/erdEdgeLanes'

// Intent, from the defect found while checking #192: after a table is dragged
// to the other side of the table it references, or partly over it, its line
// stays in sight instead of running behind a table.
//
// Tables and drops were read from the generated Flowstate site in a browser.

const STUDIO = 'dim_studio'
/** Top left corners: eight tables with one key each, and the one they name. */
const FLOWSTATE: Readonly<Record<string, readonly [x: number, y: number]>> = {
  dim_class: [40, 40],
  dim_instructor: [40, 228],
  dim_member: [40, 416],
  dim_membership_plan: [40, 604],
  fact_booking: [40, 792],
  fact_checkin: [40, 980],
  fact_membership: [40, 1168],
  fact_payment: [40, 1356],
  [STUDIO]: [380, 698],
}
const WIDTH = 220
const HEIGHT = 60
const KEY_ROW = 48

type Point = readonly [x: number, y: number]

interface Canvas {
  readonly tables: readonly TableBox[]
  readonly routes: EdgeRoutes
  /** Corners of each line as ErdEdge draws it, by the table it comes from. */
  readonly lines: ReadonlyMap<string, readonly Point[]>
}

/** The canvas after `drops`, given as each dragged table's new corner. */
function after(
  drops: typeof FLOWSTATE,
  moved: readonly string[] = Object.keys(drops),
): Canvas {
  const tables = Object.entries({ ...FLOWSTATE, ...drops }).map(
    ([id, [x, y]]) => ({ id, left: x, right: x + WIDTH, top: y, bottom: y + HEIGHT }),
  )
  const studio = tables.find((t) => t.id === STUDIO)!
  const anchor = (t: TableBox, side: string) =>
    side === 'right' ? t.right + 1.5 : t.left - 1.5
  const edges: EndEdgeInput[] = tables
    .filter((t) => t !== studio)
    .map((t) => ({
      id: t.id,
      fromTable: t,
      fromX: anchor(t, t.left <= studio.left ? 'right' : 'left'),
      fromY: t.top + KEY_ROW,
      toTable: studio,
      toX: anchor(studio, t.left <= studio.left ? 'left' : 'right'),
      toY: studio.top + KEY_ROW,
    }))
  const routes = routeEdges(edges, {
    tables,
    moved: new Set(moved),
    endReach: END_REACH,
  })
  const drawn = edges.map((e) => {
    const detour = routes.detours.get(e.id)
    return detour
      ? {
          ...e,
          fromX: anchor(e.fromTable as TableBox, detour.fromSide),
          toX: anchor(studio, detour.toSide),
        }
      : e
  })
  const ends = assignEdgeEnds(drawn, routes.lanes, routes.detours)
  const lines = drawn.map((e): [string, readonly Point[]] => {
    const turn = laneX(routes.lanes.get(e.id), e.fromX, e.toX)
    const own = ends.get(e.id)
    const fromY = e.fromY + (own?.from.offset ?? 0)
    const toY = e.toY + (own?.to.offset ?? 0)
    const { fromX, crossY, toX } = routes.detours.get(e.id) ?? {
      fromX: own?.stepX ?? turn,
      crossY: toY,
      toX: own?.stepX ?? turn,
    }
    const loop: Point[] = fromX === toX ? [] : [[fromX, crossY], [toX, crossY]]
    return [
      e.id,
      [[e.fromX, fromY], [fromX, fromY], ...loop, [toX, toY], [e.toX, toY]],
    ]
  })
  return { tables, routes, lines: new Map(lines) }
}

/** Every px along a line. */
function along(corners: readonly Point[]): readonly Point[] {
  return corners.slice(1).flatMap(([x2, y2], i) => {
    const [x1, y1] = corners[i]
    const steps = Math.ceil(Math.abs(x2 - x1) + Math.abs(y2 - y1))
    return Array.from({ length: steps }, (_, n): Point => {
      const t = (n + 0.5) / steps
      return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]
    })
  })
}

/** px of a line that lie behind a table. */
const behindTables = (corners: readonly Point[], tables: readonly TableBox[]) =>
  along(corners).filter(([x, y]) =>
    tables.some((t) => x > t.left && x < t.right && y > t.top && y < t.bottom),
  ).length

/** Lines any part of which lies behind a table. */
const hiddenLines = ({ lines, tables }: Canvas): string[] =>
  [...lines].filter(([, l]) => behindTables(l, tables) > 0).map(([id]) => id)

describe('routeEdges', () => {
  it.each([
    ['above it', [440, 568]],
    ['over its top', [450, 658]],
    ['over its key', [470, 704]],
    ['over its bottom left corner', [300, 743]],
    ['on its left edge', [380, 668]],
  ] as const)('keeps the line of a table dropped %s in sight', (_, corner) => {
    const { lines, tables } = after({ dim_class: corner })
    expect(behindTables(lines.get('dim_class')!, tables)).toBe(0)
  })

  it('leads lines around the other tables, each on its own', () => {
    // dim_studio dropped on dim_membership_plan, in the column of tables that
    // all point at it.
    const canvas = after({ [STUDIO]: [130, 674] })
    expect(hiddenLines(canvas)).toEqual([])

    const verticals = [...canvas.lines].flatMap(([id, corners]) =>
      corners.slice(1).flatMap(([x, y2], i) => {
        const [x1, y1] = corners[i]
        return x1 === x && y1 !== y2
          ? [{ id, x, top: Math.min(y1, y2), bottom: Math.max(y1, y2) }]
          : []
      }),
    )
    const tooClose = verticals.flatMap((a) =>
      verticals
        .filter(
          (b) =>
            a.id < b.id &&
            a.top < b.bottom &&
            b.top < a.bottom &&
            Math.abs(a.x - b.x) < MIN_SEPARATION,
        )
        .map((b) => `${a.id}/${b.id}`),
    )
    expect(verticals.length).toBeGreaterThanOrEqual(8)
    expect(tooClose).toEqual([])
  })

  it('keeps lines in sight where they fan out beside a busy key', () => {
    // dim_membership_plan ends 4 px above the key's row, within reach of the
    // topmost of the lines into it.
    expect(hiddenLines(after({ [STUDIO]: [100, 620] }))).toEqual([])
  })

  it('brings lines into a key in an order that keeps them from crossing', () => {
    // dim_studio half over fact_booking, whose key is above dim_studio's but
    // whose line has to go around below.
    const { lines } = after({ [STUDIO]: [220, 812] })
    const topToBottom = [...lines].sort(
      ([, a], [, b]) => a[a.length - 1][1] - b[b.length - 1][1],
    )
    expect(topToBottom.map(([id]) => id)).toEqual([
      'dim_membership_plan',
      'dim_member',
      'dim_instructor',
      'dim_class',
      'fact_payment',
      'fact_membership',
      'fact_checkin',
      'fact_booking',
    ])
  })

  it('takes the side that hides less of a line when tables cover a key on both', () => {
    // dim_class covers the last 58.5 px to the key on the left, dim_member
    // 98.5 px on the right.
    const { lines, tables } = after({
      dim_class: [320, 706],
      dim_member: [480, 720],
    })
    const hidden = behindTables(lines.get('dim_class')!, tables)
    expect(hidden).toBeGreaterThan(57)
    expect(hidden).toBeLessThan(60)
  })

  it('moves no other line for it', () => {
    // Just above dim_instructor, which covers the way out of its key on the right.
    const drop = { dim_class: [20, 200] } as const
    const turns = ({ lines }: Canvas) =>
      [...lines]
        .filter(([id]) => id !== 'dim_class')
        .map(([id, corners]) => [id, corners[1][0]])
    expect(turns(after(drop))).toEqual(turns(after(drop, [])))
  })

  it('leaves the automatic layout as it is', () => {
    // The same tables, had the layout put dim_class there.
    expect(after({ dim_class: [440, 568] }, []).routes.detours.size).toBe(0)
  })
})
