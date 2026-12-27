import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Position, type EdgeProps } from '@xyflow/react'
import { ErdEdge } from '../components/erd/ErdEdge'
import type { ErdRelationship } from '../types'
import type { EdgeEnds } from '../utils/erdEdgeEnds'

// Intent, from the follow-up agreed on #192: lines into one key column can be
// told apart all the way to the table. A click on a line's last stretch has to
// select that line, although the next one runs 3.26 px beside it. Sites that
// turn separate ends off (asked for on #194) keep the lines they had before.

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

/** Width of the click area over each stretch of the drawn line. */
function clickAreas(ends?: EdgeEnds): Map<string, number> {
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
    data: { rel: REL, ends },
  } as unknown as EdgeProps
  const html = renderToStaticMarkup(<ErdEdge {...props} />)
  return new Map(
    [...html.matchAll(/<path d="([^"]+)" stroke="transparent" stroke-width="([^"]+)"/g)].map(
      ([, d, width]) => [d, Number(width)],
    ),
  )
}

describe('ErdEdge', () => {
  it('takes clicks up to halfway to the line beside its last stretch', () => {
    const areas = clickAreas({
      from: { offset: 0 },
      to: { offset: -14, spacing: SPACING },
    })
    expect(areas.get('M 320 732 H 378.5')).toBe(SPACING)
    // Where the line runs alone, the area stays wide enough to hit easily.
    expect(areas.get('M 261.5 88 H 320')).toBe(14)
    expect(areas.get('M 320 88 V 732')).toBe(14)
  })

  it('takes clicks along the whole line when its ends are not spread', () => {
    expect([...clickAreas()]).toEqual([['M 261.5 88 H 320 V 746 H 378.5', 14]])
  })
})
