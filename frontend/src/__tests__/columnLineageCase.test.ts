import { describe, it, expect } from 'vitest'
import type { ColumnLineageData } from '../types'
import {
  buildDownstreamMap,
  buildReverseIndex,
  getByColumnName,
  getColumnTraceResult,
  resolveColumnAnchorId,
  traceColumnUpstream,
} from '../utils/columnLineageGraph'

/**
 * Snowflake-shaped payload: catalog column names are upper-case (ORDER_ID)
 * while column lineage keys follow the SQL text (order_id). The Columns tab
 * joins catalog names against those keys (issues #186 and #187).
 */
const lineage = {
  'model.shop.stg_orders': {
    order_id: [{ source_model: 'source.shop.raw.orders', source_column: 'id', transformation: 'rename' }],
  },
  'model.shop.orders': {
    order_id: [{ source_model: 'model.shop.stg_orders', source_column: 'order_id', transformation: 'direct' }],
  },
  'model.shop.order_facts': {
    order_key: [{ source_model: 'model.shop.orders', source_column: 'ORDER_ID', transformation: 'rename' }],
  },
} as unknown as ColumnLineageData

describe('column lineage joins with upper-case catalog column names', () => {
  it('finds upstream lineage for an upper-case catalog column (#186)', () => {
    const upstream = getByColumnName(lineage['model.shop.orders'], 'ORDER_ID')
    expect(upstream?.map(d => d.source_model)).toEqual(['model.shop.stg_orders'])
  })

  it('finds downstream consumers for an upper-case catalog column (#187)', () => {
    const downstream = buildDownstreamMap('model.shop.orders', lineage)
    const consumers = getByColumnName(downstream, 'ORDER_ID')
    expect(consumers?.map(d => `${d.target_model}.${d.target_column}`)).toEqual([
      'model.shop.order_facts.order_key',
    ])
  })

  it('traces upstream across hops when the starting column is upper-case', () => {
    const edges = traceColumnUpstream('model.shop.orders', 'ORDER_ID', lineage)
    expect(edges.map(e => `${e.sourceModel}.${e.sourceColumn}`)).toEqual([
      'model.shop.stg_orders.order_id',
      'source.shop.raw.orders.id',
    ])
  })

  it('traces upstream through a hop whose source column case differs from the key', () => {
    const edges = traceColumnUpstream('model.shop.order_facts', 'order_key', lineage)
    expect(edges.map(e => `${e.sourceModel}.${e.sourceColumn}`)).toEqual([
      'model.shop.orders.ORDER_ID',
      'model.shop.stg_orders.order_id',
      'source.shop.raw.orders.id',
    ])
  })

  it('full trace from an upper-case column has both directions', () => {
    const result = getColumnTraceResult(
      'model.shop.orders', 'ORDER_ID', lineage, buildReverseIndex(lineage),
    )
    const models = new Set(result.edges.flatMap(e => [e.sourceModel, e.targetModel]))
    expect(models).toEqual(new Set([
      'source.shop.raw.orders', 'model.shop.stg_orders', 'model.shop.orders', 'model.shop.order_facts',
    ]))
  })

  it('resolves a lower-cased chip anchor to an upper-case column row', () => {
    expect(resolveColumnAnchorId('col-order_id', ['col-ORDER_ID', 'col-STATUS'])).toBe('col-ORDER_ID')
  })
})

describe('exact-case behaviour is unchanged', () => {
  it('prefers an exact key over a case-insensitive one', () => {
    const record = { Amount: 'exact', amount: 'lower' }
    expect(getByColumnName(record, 'Amount')).toBe('exact')
    expect(getByColumnName(record, 'amount')).toBe('lower')
  })

  it('returns undefined when no key matches in any case', () => {
    expect(getByColumnName({ order_id: 1 }, 'customer_id')).toBeUndefined()
    expect(getByColumnName(undefined, 'order_id')).toBeUndefined()
  })

  it('does not match inherited object properties', () => {
    expect(getByColumnName({}, 'constructor')).toBeUndefined()
  })

  it('prefers an exact anchor id', () => {
    expect(resolveColumnAnchorId('col-id', ['col-ID', 'col-id'])).toBe('col-id')
    expect(resolveColumnAnchorId('col-missing', ['col-id'])).toBeUndefined()
  })
})
