import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Position, type EdgeProps } from '@xyflow/react'
import { ErdEdge } from '../components/erd/ErdEdge'
import type { ErdRelationship } from '../types'
import type { EdgeDetour } from '../utils/erdEdgeDetours'
import type { EdgeEnds } from '../utils/erdEdgeEnds'

// Intent, from the follow-up agreed on #192: lines into one key column can be
// told apart all the way to the table. A click on a line's last stretch has to
// select that line, although the next one runs 3.26 px beside it. Sites that
// turn separate ends off (asked for on #194) keep the lines they had before.
//
// From the defect found while checking #192: a line that a dragged table would
// hide is drawn around the table, and takes clicks there.

// dim_class.studio_id → dim_studio.studio_id in the generated Flowstate site,
// where eight lines end at that key.
const REL: ErdRelationship = {
  id: '3efee70770a2',
  from_unique_id: 'model.flowstate.dim_class',
  from_column: 'studio_id',
  to_unique_id: 'model.flowstate.dim_studio',
  to_column: 'studio_id',
  to_model_name: 'dim_studio',
  kind: 'inferred',
  child_endpoint: 'zero_or_one',
  parent_endpoint: 'one_or_many',
  inference_source: 'test',
  severity: 'error',
  status: 'pass',
  label: null,
  test_unique_id: null,
  meta_file_path: null,
  is_synthetic: false,
  parent_column_exists: true,
}
const SPACING = 3.26

/** The line as drawn between two columns, `at` where they are on the canvas. */
function render(
  data: { ends?: EdgeEnds; detour?: EdgeDetour },
  at: Partial<EdgeProps> = {},
): string {
  const props = {
    id: REL.id,
    source: REL.from_unique_id,
    target: REL.to_unique_id,
    sourceX: 261.5,
    sourceY: 88,
    targetX: 378.5,
    targetY: 746,
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    ...at,
    data: { rel: REL, ...data },
  } as unknown as EdgeProps
  return renderToStaticMarkup(<ErdEdge {...props} />)
}

/** Width of the click area over each stretch of the drawn line. */
function clickAreas(html: string): Map<string, number> {
  return new Map(
    [...html.matchAll(/<path d="([^"]+)" stroke="transparent" stroke-width="([^"]+)"/g)].map(
      ([, d, width]) => [d, Number(width)],
    ),
  )
}

describe('ErdEdge', () => {
  it('takes clicks up to halfway to the line beside its last stretch', () => {
    const areas = clickAreas(
      render({
        ends: { from: { offset: 0 }, to: { offset: -14, spacing: SPACING } },
      }),
    )
    expect(areas.get('M 320 732 H 378.5')).toBe(SPACING)
    // Where the line runs alone, the area stays wide enough to hit easily.
    expect(areas.get('M 261.5 88 H 320')).toBe(14)
    expect(areas.get('M 320 88 V 732')).toBe(14)
  })

  it('takes clicks along the whole line when its ends are not spread', () => {
    expect([...clickAreas(render({}))]).toEqual([
      ['M 261.5 88 H 320 V 746 H 378.5', 14],
    ])
  })

  it('draws a line around a dragged table and takes clicks all along it', () => {
    // dim_class dropped on dim_studio, over the key its line runs to.
    const html = render(
      {
        ends: { from: { offset: 0 }, to: { offset: -4, spacing: SPACING } },
        detour: {
          fromSide: 'right',
          toSide: 'left',
          fromX: 717.5,
          crossY: 764,
          toX: 273,
        },
      },
      { sourceX: 691.5, sourceY: 738 },
    )
    expect(html).toContain('d="M 691.5 738 H 717.5 V 764 H 273 V 742 H 378.5"')
    expect([...clickAreas(html)]).toEqual([
      ['M 691.5 738 H 717.5', 14],
      ['M 717.5 738 V 764', 14],
      ['M 717.5 764 H 273', 14],
      ['M 273 764 V 742', 14],
      ['M 273 742 H 378.5', SPACING],
    ])
  })
})
