import { describe, it, expect } from 'vitest'
import {
  assignEdgeEnds,
  type EndEdgeInput,
  type EndTable,
} from '../utils/erdEdgeEnds'
import { assignEdgeLanes, laneX } from '../utils/erdEdgeLanes'

// Intent, from the follow-up agreed on #192: lines into one key column each
// reach the table at their own point, so no two share their last stretch.
// Ends may sit a few px off the key's row and crowd past about eight lines.
//
// All coordinates were read from generated sites in a browser.

type Row = readonly [id: string, table: EndTable, y: number]

const table = (id: string, top: number, height: number): EndTable => ({
  id,
  top,
  bottom: top + height,
})

/** Lines from `rows` on the left into one key column on the right. */
const into = (
  toTable: EndTable,
  toY: number,
  rows: readonly Row[],
  [fromX, toX] = [261.5, 378.5],
): readonly EndEdgeInput[] =>
  rows.map(([id, fromTable, fromY]) => ({
    id,
    fromTable,
    fromX,
    fromY,
    toTable,
    toX,
    toY,
  }))

// Eight Flowstate tables pointing at dim_studio.studio_id.
const STUDIO = into(
  table('dim_studio', 698, 60),
  746,
  (
    [
      ['dim_class', 40],
      ['dim_instructor', 228],
      ['dim_member', 416],
      ['dim_membership_plan', 604],
      ['fact_booking', 792],
      ['fact_checkin', 980],
      ['fact_membership', 1168],
      ['fact_payment', 1356],
    ] as const
  ).map(([id, top]) => [id, table(id, top, 60), top + 48]),
)

// A date dimension with two busy key columns, one row apart. fact_visits_2
// lines up with it, so both of its lines run straight across.
const DIM_DATE = table('dim_date', 792, 82)
const ORDERS = table('fact_orders', 980, 126)
const visits = (n: number, top: number) => table(`fact_visits_${n}`, top, 82)
const DATE_DAY = into(DIM_DATE, 840, [
  ['orders.order', ORDERS, 1028],
  ['orders.ship', ORDERS, 1050.5],
  ['orders.due', ORDERS, 1072.5],
  ['visits_1.day', visits(1, 604), 652],
  ['visits_2.day', visits(2, 792), 840],
  ['visits_3.day', visits(3, 1220), 1268],
  ['visits_4.day', visits(4, 1408), 1456],
  ['visits_5.day', visits(5, 1596), 1644],
])
const MONTH = into(DIM_DATE, 862.5, [
  ['budget_1', table('budget_1', 40, 60), 88],
  ['budget_2', table('budget_2', 228, 60), 276],
  ['budget_3', table('budget_3', 416, 60), 464],
  ['visits_1.month', visits(1, 604), 674.5],
  ['visits_2.month', visits(2, 792), 862.5],
  ['visits_3.month', visits(3, 1220), 1290.5],
  ['visits_4.month', visits(4, 1408), 1478.5],
  ['visits_5.month', visits(5, 1596), 1666.5],
])
const SOLD_BY = into(table('dim_employee', 1200, 82), 1248, [
  ['orders.sold_by', ORDERS, 1094.5],
])
const DATES = [...DATE_DAY, ...MONTH, ...SOLD_BY]

// The same dates in Compact, where every line of a table shares one anchor.
const DATES_COMPACT = into(
  table('dim_date', 792, 38),
  811,
  [...DATE_DAY, ...MONTH].map(({ id, fromTable: { id: name, top } }) => [
    id,
    table(name, top, 38),
    top + 19,
  ]),
  [262.5, 377.5],
)

/** The dates after fact_visits_1 was dragged to the other side of dim_date. */
const VISITS_1_AWAY = DATES.filter((e) => !e.id.startsWith('visits_1'))

interface DrawnLine {
  readonly fromY: number
  readonly turnX: number
  readonly toY: number
}

/** Lines as ErdEdge draws them. */
function draw(edges: readonly EndEdgeInput[]): Map<string, DrawnLine> {
  const lanes = assignEdgeLanes(edges)
  const ends = assignEdgeEnds(edges, lanes)
  return new Map(
    edges.map((e) => {
      const own = ends.get(e.id)
      return [
        e.id,
        {
          fromY: e.fromY + (own?.from.offset ?? 0),
          turnX: own?.stepX ?? laneX(lanes.get(e.id), e.fromX, e.toX),
          toY: e.toY + (own?.to.offset ?? 0),
        },
      ]
    }),
  )
}

/** Closest two line ends on one side of one table, in px. */
function closestEnds(edges: readonly EndEdgeInput[]): number {
  const drawn = draw(edges)
  const sides = new Map<string, number[]>()
  const add = (side: string, y: number) =>
    sides.set(side, [...(sides.get(side) ?? []), y])
  for (const e of edges) {
    add(`${e.fromTable.id}|${e.fromX}`, drawn.get(e.id)!.fromY)
    add(`${e.toTable.id}|${e.toX}`, drawn.get(e.id)!.toY)
  }
  const gaps = [...sides.values()].flatMap((ys) => {
    const sorted = [...ys].sort((a, b) => a - b)
    return sorted.slice(1).map((y, i) => y - sorted[i])
  })
  return Math.min(...gaps)
}

const topToBottom = (edges: readonly EndEdgeInput[]): string[] =>
  [...draw(edges)].sort(([, a], [, b]) => a.toY - b.toY).map(([id]) => id)

describe('assignEdgeEnds', () => {
  it.each([
    ['eight lines into the last row', STUDIO, 3],
    ['eight lines into each of two neighbouring rows', DATES, 2.5],
    ['sixteen lines into a table in Compact', DATES_COMPACT, 1.8],
  ])('gives each line its own end: %s', (_, edges, px) => {
    expect(closestEnds(edges)).toBeGreaterThan(px)
  })

  it('keeps shared ends a few px off their row and on the table', () => {
    const ends = [...draw(STUDIO).values()].map((line) => line.toY)
    expect(Math.min(...ends)).toBeGreaterThanOrEqual(746 - 14)
    expect(Math.max(...ends)).toBeLessThan(758)
  })

  it('orders ends so no line crosses another on its way into the key', () => {
    // The lines from above turn nearer the table the higher they start, those
    // from below the lower they start.
    expect(topToBottom(STUDIO)).toEqual([
      'dim_class',
      'dim_instructor',
      'dim_member',
      'dim_membership_plan',
      'fact_booking',
      'fact_checkin',
      'fact_membership',
      'fact_payment',
    ])
  })

  it('does not mix the ends of two neighbouring key columns', () => {
    const order = topToBottom([...DATE_DAY, ...MONTH])
    const dayIds = DATE_DAY.map((e) => e.id)
    expect(order.slice(0, 8).sort()).toEqual([...dayIds].sort())
  })

  it('leaves an end alone in its row where it is', () => {
    const drawn = draw(DATES)
    expect(drawn.get('orders.sold_by')).toMatchObject({
      fromY: 1094.5,
      toY: 1248,
    })
    expect(drawn.get('budget_1')!.fromY).toBe(88)
  })

  it('keeps a straight line straight when its other end can move along', () => {
    const line = draw(DATES).get('visits_2.day')!
    expect(line.toY).not.toBe(840)
    expect(line.fromY).toBe(line.toY)
  })

  it('turns a straight line to its crowded end before any other line', () => {
    // Up to its turn a line takes clicks 7 px to either side, after it only
    // halfway to the next line. Turning in the middle of the gap, visits_2.day
    // took the clicks on three lines beside it.
    const drawn = draw(DATES)
    const otherTurns = [...drawn]
      .filter(([id]) => !id.startsWith('visits_2'))
      .map(([, line]) => line.turnX)
    for (const id of ['visits_2.day', 'visits_2.month']) {
      expect(drawn.get(id)!.turnX).toBeLessThan(Math.min(...otherTurns))
    }
  })

  it('steps to a crowded end before any other line turns', () => {
    // With visits_1 away, visits_2.day ends 14 px up, off its own row.
    const drawn = draw(VISITS_1_AWAY)
    const { fromY, turnX, toY } = drawn.get('visits_2.day')!
    expect(fromY).toBe(840)
    expect(toY).toBe(826)
    const otherTurns = [...drawn]
      .filter(([id]) => !id.startsWith('visits_2'))
      .map(([, line]) => line.turnX)
    expect(turnX).toBeLessThan(Math.min(...otherTurns))
    // Clear of the crow's foot and circle, which reach 23 px.
    expect(turnX).toBeGreaterThan(261.5 + 23)
  })

  it('opens a self-referencing line that starts and ends at one point', () => {
    // dim_employee.manager_id into its own employee_id, in Compact.
    const employee = table('dim_employee', 1200, 38)
    const loop: EndEdgeInput = {
      id: 'manager',
      fromTable: employee,
      fromX: 602.5,
      fromY: 1219,
      toTable: employee,
      toX: 602.5,
      toY: 1219,
    }
    const { from, to } = assignEdgeEnds([loop], new Map()).get('manager')!
    expect(from.offset).toBe(-4)
    expect(to.offset).toBe(4)
  })
})
