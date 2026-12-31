/**
 * ErdCanvas — composes ERD nodes + edges with a top-bar segmented control
 * and the editorial right-rail inspector.
 *
 * v1.1 (DOC-218 U1): the canvas internals are now a `@xyflow/react`
 * `<ReactFlow>` viewport with custom node / edge types. Drag, pan, and zoom
 * come native. Crow's-foot edges remain custom-rendered via `ErdEdge`.
 *
 * Behavior preserved from v1 (DOC-213→DOC-216):
 *   - Top-bar segmented control sets the global default node state
 *     (`compact` / `keys` / `full`). Per-node overrides cycle on click via
 *     `useErdStore.cycleNode` (still triggered inside `ErdNode`).
 *   - Selection wiring: click an edge → inspector edge branch; click a node
 *     → inspector node branch + state cycle; click the canvas background →
 *     both clear (mutual exclusion preserved).
 *   - Crow's-foot edge rendering — same four glyphs, same status colors,
 *     same self-loop curve.
 *   - Empty-state branch (`ErdEmptyCanvas`) renders before the React Flow
 *     viewport is mounted when there are zero relationships.
 *
 * Edge precision: when a node is in `keys` or `full` state, edges anchor to
 * the specific column row via per-column handles declared inside each
 * `ColumnRow`. When a node is `compact` (or the FK column isn't rendered —
 * a rare meta-only relationship corner case), edges fall back to the generic
 * side handle on the node midpoint. The picker lives in
 * `utils/erdEdgeMapping.ts` (`pickEdgeHandles` / `pickSelfLoopHandles`).
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Controls,
  MiniMap,
  useUpdateNodeInternals,
  type Dimensions,
  type Edge,
  type EdgeTypes,
  type Node,
  type NodeTypes,
  type EdgeMouseHandler,
  type NodeMouseHandler,
  type OnNodeDrag,
  type OnNodesChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import { ErdEdge } from './ErdEdge'
import { ErdEmptyCanvas } from './ErdEmptyCanvas'
import { ErdInspector } from './ErdInspector'
import { ErdNode } from './ErdNode'
import { useErdStore, type ErdNodeState } from '../../stores/erdStore'
import { useProjectStore } from '../../stores/projectStore'
import {
  computeErdLayout,
  ROW_H_HEAD,
  TABLE_W,
  type ErdNodePosition,
} from '../../utils/erdLayout'
import {
  routeEdges,
  type EdgeDetour,
  type TableBox,
  type TableSide,
} from '../../utils/erdEdgeDetours'
import {
  assignEdgeEnds,
  END_REACH,
  type EdgeEnds,
  type EndEdgeInput,
} from '../../utils/erdEdgeEnds'
import type { EdgeLane } from '../../utils/erdEdgeLanes'
import {
  pickEdgeHandles,
  pickSelfLoopHandles,
  type ErdHandlePair,
  type ErdNodeRenderState,
} from '../../utils/erdEdgeMapping'
import { ROW_H_COL } from '../../utils/erdNodeDimensions'
import { computeKeyColumns } from '../../utils/erdKeys'
import { filterOrphans } from '../../utils/erdOrphanFilter'
import { getProjectKey } from '../../utils/erdProjectKey'

import type { DocglowModel, ErdRelationship } from '../../types'

export type ErdCanvasMode = 'standalone' | 'subgraph'

export interface ErdCanvasProps {
  readonly models: Readonly<Record<string, DocglowModel>>
  readonly relationships: readonly ErdRelationship[]
  /**
   * Render mode. `'standalone'` (default) is the full `/erd` experience:
   * orphan toggle, reset-layout button, persisted drag overrides, and the
   * editorial right-rail inspector.
   *
   * `'subgraph'` is the read-only mini-canvas embedded in `ModelPage`'s ERD
   * tab: drag still works during the session but DOES NOT persist; the
   * orphan toggle, reset button, and inspector are hidden. The segmented
   * control + count remain.
   */
  readonly mode?: ErdCanvasMode
}

const NODE_STATES: readonly ErdNodeState[] = ['compact', 'keys', 'full']
const STATE_LABEL: Record<ErdNodeState, string> = {
  compact: 'Compact',
  keys: 'Keys',
  full: 'Full',
}

const nodeTypes: NodeTypes = {
  erdTable: ErdNode,
}

const edgeTypes: EdgeTypes = {
  erdRelationship: ErdEdge,
}

/** ErdNode's node-midpoint side handles (vs. the per-column ones). */
const GENERIC_HANDLES: ReadonlySet<string> = new Set([
  'source-left',
  'source-right',
  'target-left',
  'target-right',
])

/** A relationship with its chosen handles, its lane or detour, and its ends. */
interface RoutedEdge {
  readonly rel: ErdRelationship
  readonly handles: ErdHandlePair
  readonly lane: EdgeLane | undefined
  readonly detour: EdgeDetour | undefined
  readonly ends: EdgeEnds | undefined
}

/** Column rows a node renders in `state`, in display order (mirrors ErdNode). */
function visibleColumnNames(
  model: DocglowModel,
  state: ErdNodeRenderState,
  keyColumns: ReadonlySet<string> | undefined,
): readonly string[] {
  if (state === 'compact') return []
  const names = model.columns.map((c) => c.name)
  if (state === 'full') return names
  return names.filter((name) => keyColumns?.has(name) ?? false)
}

/**
 * Estimated y of an edge anchor below its node's top: the centre of
 * `column`'s row when the edge attaches to a column handle (`column` set),
 * else the card midpoint where ErdNode's generic side handles sit.
 */
function estimateAnchorOffsetY(
  visibleColumns: readonly string[],
  column: string | null,
): number {
  const row = column === null ? -1 : visibleColumns.indexOf(column)
  if (row !== -1) return ROW_H_HEAD + row * ROW_H_COL + ROW_H_COL / 2
  return estimateHeight(visibleColumns) / 2
}

/** Estimated height of a rendered card. */
function estimateHeight(visibleColumns: readonly string[]): number {
  return ROW_H_HEAD + visibleColumns.length * ROW_H_COL
}

/** px a handle anchor sits outside its table's side: half of React Flow's 5 px
 *  minimum handle, less the node's 1 px border. */
const ANCHOR_OUTSET = 1.5

const anchorX = (table: TableBox, side: TableSide): number =>
  side === 'right' ? table.right + ANCHOR_OUTSET : table.left - ANCHOR_OUTSET

/** Stable empty-object reference for the project-overrides selector — avoids
 *  re-render loops from a fresh `{}` literal on every store read. */
const EMPTY_OVERRIDES: Readonly<Record<string, ErdNodePosition>> = Object.freeze({})

interface SegmentedControlProps {
  readonly value: ErdNodeState
  readonly onChange: (next: ErdNodeState) => void
}

function SegmentedControl({ value, onChange }: SegmentedControlProps) {
  return (
    <div
      className="flex items-center rounded overflow-hidden border border-[var(--border)]"
      role="group"
      aria-label="Node state"
    >
      {NODE_STATES.map((state) => {
        const active = state === value
        return (
          <button
            key={state}
            type="button"
            onClick={() => onChange(state)}
            aria-pressed={active}
            className={`px-3 py-1 text-xs cursor-pointer transition-colors
              ${active
                ? 'bg-primary text-white'
                : 'bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--bg-surface)]'
              }`}
          >
            {STATE_LABEL[state]}
          </button>
        )
      })}
    </div>
  )
}

function ErdCanvasInner({ models, relationships, mode = 'standalone' }: ErdCanvasProps) {
  const isSubgraph = mode === 'subgraph'

  const defaultState = useErdStore((s) => s.defaultState)
  const expandedOverrides = useErdStore((s) => s.expandedOverrides)
  const setDefaultState = useErdStore((s) => s.setDefaultState)
  const setNodePosition = useErdStore((s) => s.setNodePosition)
  const resetLayout = useErdStore((s) => s.resetLayout)
  const showOrphansFromStore = useErdStore((s) => s.showOrphans)
  const setShowOrphans = useErdStore((s) => s.setShowOrphans)

  // Subgraph mode forces orphans-on (orphan filter is meaningless in a 1-hop
  // view of a focal model — every node IS connected by definition).
  const showOrphans = isSubgraph ? true : showOrphansFromStore

  // Project-scoped layout overrides. We resolve the project key from the
  // active payload — `_default_` if no payload (e.g. early-mount or tests).
  const projectData = useProjectStore((s) => s.data)
  const projectKey = useMemo(() => getProjectKey(projectData), [projectData])
  const separateEnds = projectData?.ui?.erd?.line_ends !== 'shared'
  // Standalone mode: subscribe to persisted overrides for THIS project.
  // Subgraph mode: ignore persisted overrides — drag works during the session
  // via `draggedPositions` (local state) and reverts on tab switch.
  const persistedOverrides = useErdStore(
    (s) => s.layoutOverrides[projectKey] ?? EMPTY_OVERRIDES,
  )
  // Where tables have been dragged since this canvas opened, updated on every
  // drag step. The persisted copy is only written on drag-end.
  const [draggedPositions, setDraggedPositions] = useState<
    Readonly<Record<string, ErdNodePosition>>
  >({})
  const savedPositions = isSubgraph ? EMPTY_OVERRIDES : persistedOverrides
  const projectOverrides = useMemo(
    () => ({ ...savedPositions, ...draggedPositions }),
    [savedPositions, draggedPositions],
  )
  // Table sizes as React Flow measured them. The minimap leaves out any node
  // that doesn't carry its size.
  const [measuredSizes, setMeasuredSizes] = useState<
    Readonly<Record<string, Dimensions>>
  >({})

  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)

  const selectEdge = useCallback((id: string) => {
    setSelectedNodeId(null)
    setSelectedEdgeId(id)
  }, [])

  // Pre-filter orphans BEFORE layout so hidden orphans don't reserve grid
  // slots (origin §5.6). `relationships_count` is treated as authoritative —
  // missing/null is interpreted as orphan. See `utils/erdOrphanFilter.ts`.
  const totalModelCount = useMemo(() => Object.keys(models).length, [models])
  const modelUids = useMemo(
    () => filterOrphans(Object.keys(models), models, showOrphans),
    [models, showOrphans],
  )

  const positions = useMemo<Record<string, ErdNodePosition>>(() => {
    // Estimate per-node heights from the default keys-mode rendering: header
    // + visible rows + summary footer. Per-node `expandedOverrides` are
    // intentionally NOT a dep — toggling one node shouldn't relayout the
    // graph and disturb its siblings. User-dragged positions in
    // `layoutOverrides` take precedence in `rfNodes` regardless.
    const layoutNodes = modelUids.map((uid) => {
      const model = models[uid]
      const keyCount = model ? computeKeyColumns(model, relationships).size : 0
      const visibleRows = Math.max(keyCount, 2)
      const height = ROW_H_HEAD + visibleRows * 26 + 40 // header + rows + summary
      const columns = model ? model.columns.map((c) => c.name) : []
      return { uid, height, columns }
    })
    const layoutEdges = relationships.map((r) => ({
      from: r.from_unique_id,
      to: r.to_unique_id,
      fromColumn: r.from_column,
    }))
    return computeErdLayout(layoutNodes, layoutEdges)
  }, [modelUids, models, relationships])

  // Compute effective state per rendered node so edges can pick column-aware
  // handles AND so each ErdNode receives its render-state through `data`
  // rather than reading the store directly. Threading state through `data`
  // is what makes the segmented control re-render every node uniformly:
  // `defaultState` and `expandedOverrides` change → `effectiveStates`
  // regenerates → `rfNodes` array regenerates → React Flow rerenders all
  // node components with their new `data.effectiveState`.
  //
  // `compact` if the model has zero key columns OR if effective state from
  // the store is `compact`. Otherwise mirrors the store value.
  // The `keyColumnSets` map doubles as the lookup for "is column X currently
  // rendered on this node in keys mode" — in `full` mode every column is
  // rendered, so the check is trivially true.
  const effectiveStates = useMemo<Record<string, ErdNodeRenderState>>(() => {
    const result: Record<string, ErdNodeRenderState> = {}
    for (const uid of modelUids) {
      const model = models[uid]
      if (!model) continue
      const keyCount = computeKeyColumns(model, relationships).size
      const stored = expandedOverrides[uid] ?? defaultState
      result[uid] = keyCount === 0 ? 'compact' : stored
    }
    return result
  }, [modelUids, models, relationships, expandedOverrides, defaultState])

  const keyColumnSets = useMemo<Record<string, Set<string>>>(() => {
    const result: Record<string, Set<string>> = {}
    for (const uid of modelUids) {
      const model = models[uid]
      if (!model) continue
      result[uid] = computeKeyColumns(model, relationships)
    }
    return result
  }, [modelUids, models, relationships])

  // Build React Flow node array. Each node carries the model + relationships
  // payload its renderer needs, plus the resolved `effectiveState` (see
  // `effectiveStates` above). Position lives on the wrapping container.
  // U2: a persisted drag-override (if any) takes precedence over the
  // computed default position.
  const restingNodes = useMemo<Node[]>(() => {
    return modelUids
      .map((uid) => {
        const computed = positions[uid]
        if (!computed) return null
        const pos = savedPositions[uid] ?? computed
        const node: Node = {
          id: uid,
          type: 'erdTable',
          position: { x: pos.x, y: pos.y },
          measured: measuredSizes[uid],
          data: {
            model: models[uid],
            relationships,
            selected: selectedNodeId === uid,
            effectiveState: effectiveStates[uid] ?? 'compact',
          },
          // Drag is on by default (R1 — landed in U2 via persistence).
          // Connection UI doesn't apply to the ERD — disable it.
          connectable: false,
          // Built-in selection styling fights our manual selection — turn off.
          selectable: false,
        }
        return node
      })
      .filter((n): n is Node => n !== null)
  }, [
    modelUids,
    models,
    relationships,
    positions,
    savedPositions,
    measuredSizes,
    selectedNodeId,
    effectiveStates,
  ])

  // React Flow redraws every node whose object is new, so a drag step may only
  // replace the tables that were dragged.
  const rfNodes = useMemo<Node[]>(
    () =>
      restingNodes.map((node) => {
        const position = draggedPositions[node.id]
        return position ? { ...node, position } : node
      }),
    [restingNodes, draggedPositions],
  )

  // Line ends come from the measured place of each column's handle. React Flow
  // measures a table again when its size changes, which misses one key column
  // replaced by another (going to another model's ERD tab), so ask for it.
  const updateNodeInternals = useUpdateNodeInternals()
  useEffect(() => {
    updateNodeInternals([...modelUids])
  }, [modelUids, keyColumnSets, effectiveStates, updateNodeInternals])

  // Build React Flow edge array. Skip ghost edges (parent missing) — same as
  // v1's behavior in `resolveErdAnchors` (returned null, canvas filtered).
  // Skip relationships whose endpoints aren't in the rendered set —
  // defensive; shouldn't happen in practice but stay resilient.
  const routedEdges = useMemo<readonly RoutedEdge[]>(() => {
    const visibleColumns = new Map<string, readonly string[]>()
    const boxes = new Map<string, TableBox>()
    for (const uid of modelUids) {
      const pos = projectOverrides[uid] ?? positions[uid]
      if (!models[uid] || !pos) continue
      const columns = visibleColumnNames(
        models[uid],
        effectiveStates[uid] ?? 'compact',
        keyColumnSets[uid],
      )
      visibleColumns.set(uid, columns)
      boxes.set(uid, {
        id: uid,
        left: pos.x,
        right: pos.x + TABLE_W,
        top: pos.y,
        bottom: pos.y + estimateHeight(columns),
      })
    }

    const routed = relationships
      .filter((rel) => {
        if (rel.parent_column_exists === false) return false
        if (rel.to_unique_id === '') return false
        return boxes.has(rel.from_unique_id) && boxes.has(rel.to_unique_id)
      })
      .map((rel) => {
        const isSelfLoop = rel.from_unique_id === rel.to_unique_id
        const fromTable = boxes.get(rel.from_unique_id)!
        const toTable = boxes.get(rel.to_unique_id)!

        const fromState = effectiveStates[rel.from_unique_id] ?? 'compact'
        const toState = effectiveStates[rel.to_unique_id] ?? 'compact'

        // In `full` mode every column is rendered → column always present.
        // In `keys` mode only columns in keyColumnSets[uid] are rendered.
        // In `compact` mode no rows render — the helper falls back to the
        // generic side handle via the `state === 'compact'` branch.
        const fromHasColumn =
          fromState === 'full'
            ? !!models[rel.from_unique_id].columns.find(
                (c) => c.name === rel.from_column,
              )
            : (keyColumnSets[rel.from_unique_id]?.has(rel.from_column) ?? false)
        const toHasColumn =
          toState === 'full'
            ? !!models[rel.to_unique_id].columns.find(
                (c) => c.name === rel.to_column,
              )
            : (keyColumnSets[rel.to_unique_id]?.has(rel.to_column) ?? false)

        // Handles on the sides facing each other at the tables' EFFECTIVE
        // positions (override > computed), unless a detour names other sides.
        const pickHandles = (sides?: EdgeDetour): ErdHandlePair =>
          isSelfLoop
            ? pickSelfLoopHandles({
                state: fromState,
                fromHasColumn,
                toHasColumn,
                fromColumn: rel.from_column,
                toColumn: rel.to_column,
              })
            : pickEdgeHandles({
                fromX: fromTable.left,
                toX: toTable.left,
                fromState,
                toState,
                fromHasColumn,
                toHasColumn,
                fromColumn: rel.from_column,
                toColumn: rel.to_column,
                sides,
              })
        const handles = pickHandles()

        // Estimated anchor points, used only to pick each edge's lane or
        // detour and the offsets of its ends. ErdEdge still draws from React
        // Flow's measured handle positions.
        const fromRight = handles.sourceHandle.startsWith('source-right')
        const toRight = handles.targetHandle.startsWith('target-right')
        const anchors: EndEdgeInput = {
          id: rel.id,
          fromX: anchorX(fromTable, fromRight ? 'right' : 'left'),
          fromY:
            fromTable.top +
            estimateAnchorOffsetY(
              visibleColumns.get(rel.from_unique_id)!,
              GENERIC_HANDLES.has(handles.sourceHandle) ? null : rel.from_column,
            ),
          toX: anchorX(toTable, toRight ? 'right' : 'left'),
          toY:
            toTable.top +
            estimateAnchorOffsetY(
              visibleColumns.get(rel.to_unique_id)!,
              GENERIC_HANDLES.has(handles.targetHandle) ? null : rel.to_column,
            ),
          fromTable,
          toTable,
        }

        return { rel, handles, pickHandles, anchors, isSelfLoop }
      })

    const { lanes, detours } = routeEdges(
      routed.filter((r) => !r.isSelfLoop).map((r) => r.anchors),
      {
        tables: [...boxes.values()],
        moved: new Set(Object.keys(projectOverrides)),
        endReach: separateEnds ? END_REACH : 0,
      },
    )
    const drawn = routed.map((r) => {
      const detour = detours.get(r.rel.id)
      if (!detour) return { ...r, detour }
      const anchors: EndEdgeInput = {
        ...r.anchors,
        fromX: anchorX(boxes.get(r.rel.from_unique_id)!, detour.fromSide),
        toX: anchorX(boxes.get(r.rel.to_unique_id)!, detour.toSide),
      }
      return { ...r, detour, anchors, handles: r.pickHandles(detour) }
    })
    const ends = separateEnds
      ? assignEdgeEnds(
          drawn.map((r) => r.anchors),
          lanes,
          detours,
        )
      : undefined
    return drawn.map(({ rel, handles, detour }) => ({
      rel,
      handles,
      lane: lanes.get(rel.id),
      detour,
      ends: ends?.get(rel.id),
    }))
  }, [
    relationships,
    modelUids,
    models,
    positions,
    projectOverrides,
    effectiveStates,
    keyColumnSets,
    separateEnds,
  ])

  const rfEdges = useMemo<Edge[]>(
    () =>
      routedEdges.map(({ rel, handles, lane, detour, ends }) => ({
        id: rel.id,
        source: rel.from_unique_id,
        target: rel.to_unique_id,
        sourceHandle: handles.sourceHandle,
        targetHandle: handles.targetHandle,
        type: 'erdRelationship',
        data: {
          rel,
          selected: selectedEdgeId === rel.id,
          lane,
          detour,
          ends,
        },
        selectable: false,
      })),
    [routedEdges, selectedEdgeId],
  )

  const handleEdgeClick: EdgeMouseHandler = useCallback((event, edge) => {
    event.stopPropagation()
    setSelectedEdgeId(edge.id)
    setSelectedNodeId(null)
  }, [])

  const handleNodeClick: NodeMouseHandler = useCallback((event, node) => {
    event.stopPropagation()
    setSelectedEdgeId(null)
    setSelectedNodeId(node.id)
    // ErdNode's own click handler still fires `cycleNode` for the per-node
    // state cycle, so the bundled selection-and-cycle UX from DOC-216 is
    // preserved without duplicating the cycle here.
  }, [])

  const handlePaneClick = useCallback(() => {
    setSelectedEdgeId(null)
    setSelectedNodeId(null)
  }, [])

  // `nodes` is controlled, so React Flow shows a drag step or a measured size
  // only once it comes back through that prop.
  const handleNodesChange: OnNodesChange = useCallback((changes) => {
    const moved: Record<string, ErdNodePosition> = {}
    const resized: Record<string, Dimensions> = {}
    for (const change of changes) {
      if (change.type === 'position' && change.position) {
        moved[change.id] = change.position
      } else if (change.type === 'dimensions' && change.dimensions) {
        resized[change.id] = change.dimensions
      }
    }
    if (Object.keys(moved).length > 0) {
      setDraggedPositions((prev) => ({ ...prev, ...moved }))
    }
    if (Object.keys(resized).length > 0) {
      setMeasuredSizes((prev) => ({ ...prev, ...resized }))
    }
  }, [])

  // U2: persist drag-rearranged positions on drag-end. Single update per
  // drag (not per-tick) — keeps localStorage writes cheap.
  // U5: `subgraph` mode never persists, so the embedded mini-canvas doesn't
  // pollute the global `/erd` layout.
  const handleNodeDragStop: OnNodeDrag = useCallback(
    (_event, node) => {
      if (isSubgraph) return
      setNodePosition(projectKey, node.id, {
        x: node.position.x,
        y: node.position.y,
      })
    },
    [isSubgraph, projectKey, setNodePosition],
  )

  const handleResetLayout = useCallback(() => {
    setDraggedPositions({})
    resetLayout(projectKey)
  }, [projectKey, resetLayout])

  const hasOverrides = Object.keys(projectOverrides).length > 0

  const hasRelationships = relationships.length > 0

  return (
    <div className="h-full flex flex-col">
      {/* Top bar */}
      <div className="flex items-center gap-3 px-3 py-2 border-b border-[var(--border)] shrink-0">
        <SegmentedControl value={defaultState} onChange={setDefaultState} />
        {!isSubgraph && (
          <button
            type="button"
            onClick={() => setShowOrphans(!showOrphans)}
            aria-pressed={showOrphans}
            title={
              showOrphans
                ? 'Hide tables with no declared relationships'
                : 'Show tables with no declared relationships'
            }
            className={`px-3 py-1 text-xs rounded border cursor-pointer transition-colors ${
              showOrphans
                ? 'bg-primary text-white border-primary'
                : 'bg-[var(--bg)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text)] hover:bg-[var(--bg-surface)]'
            }`}
          >
            Show isolated tables
          </button>
        )}
        {!isSubgraph && hasOverrides && (
          <button
            type="button"
            onClick={handleResetLayout}
            title="Reset all node positions to default"
            className="px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
          >
            Reset layout
          </button>
        )}
        <span className="text-xs text-[var(--text-muted)] ml-auto">
          {modelUids.length === totalModelCount
            ? `${modelUids.length} tables`
            : `${modelUids.length}/${totalModelCount} tables`}{' '}
          &middot; {relationships.length} relationships
        </span>
      </div>

      {/* Body: canvas + right rail */}
      <div className="flex-1 flex min-h-0">
        {/* Canvas area */}
        <div
          className="flex-1 relative min-h-0"
          style={{
            background:
              'radial-gradient(circle, var(--border, #e2e8f0) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          {!hasRelationships ? (
            <ErdEmptyCanvas />
          ) : (
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={handleNodesChange}
              onNodeClick={handleNodeClick}
              onEdgeClick={handleEdgeClick}
              onPaneClick={handlePaneClick}
              onNodeDragStop={handleNodeDragStop}
              fitView
              fitViewOptions={{ padding: 0.15 }}
              minZoom={0.1}
              maxZoom={2.5}
              nodesDraggable
              nodesConnectable={false}
              elementsSelectable={false}
              selectNodesOnDrag={false}
              proOptions={{ hideAttribution: true }}
            >
              <Controls showInteractive={false} />
              <MiniMap
                nodeColor="#2563eb"
                maskColor="rgba(0,0,0,0.15)"
                pannable
                zoomable
              />
            </ReactFlow>
          )}
        </div>

        {/* Right rail — editorial inspector. Hidden in `subgraph` mode (the
            mini-canvas is purely a visualization on the model-detail page). */}
        {!isSubgraph && (
          <ErdInspector
            models={models}
            relationships={relationships}
            selectedEdgeId={selectedEdgeId}
            selectedNodeId={selectedNodeId}
            onSelectEdge={selectEdge}
          />
        )}
      </div>
    </div>
  )
}

export function ErdCanvas(props: ErdCanvasProps) {
  return (
    <ReactFlowProvider>
      <ErdCanvasInner {...props} />
    </ReactFlowProvider>
  )
}
