import { parsePath } from 'react-router-dom'
import { create } from 'zustand'
import type { FilterMode } from '../components/ui/FilterDropdown'

interface TagFilterState {
  readonly mode: FilterMode
  readonly selected: ReadonlySet<string>
  readonly toggle: (tag: string) => void
  readonly setMode: (mode: FilterMode) => void
  readonly clear: () => void
  readonly setFromParams: (tags: readonly string[], mode: FilterMode) => void
}

/**
 * Splits the address as the router does: a ? after the anchor belongs to the
 * anchor, such as a column named "active?". Older sites put a tag picked at a
 * column link there too (#/model/x#col-y?tags=a), so those tags are taken out.
 */
function readHash() {
  const { pathname = '/', search, hash = '' } = parsePath(window.location.hash.slice(1))
  const [, anchor = hash, oldQuery] = hash.match(/^(.*)(\?tags=.*)$/) ?? []
  return { path: pathname, params: new URLSearchParams(search ?? oldQuery), anchor }
}

// Tags are joined with commas, and dbt keeps tags='finance,daily' as one tag.
const escapeTag = (tag: string) => tag.replace(/[%,]/g, encodeURIComponent)
const unescapeTag = (tag: string) => tag.replace(/%(?:25|2C)/gi, decodeURIComponent)

function parseTags(params: URLSearchParams): { tags: string[]; mode: FilterMode } {
  const tags = (params.get('tags') ?? '').split(',').filter(Boolean).map(unescapeTag)
  return { tags, mode: params.get('tagMode') === 'exclude' ? 'exclude' : 'include' }
}

function writeToUrl(selected: ReadonlySet<string>, mode: FilterMode) {
  if (typeof window === 'undefined') return

  const { path, params, anchor } = readHash()

  if (selected.size > 0) {
    params.set('tags', [...selected].sort().map(escapeTag).join(','))
    if (mode !== 'include') {
      params.set('tagMode', mode)
    } else {
      params.delete('tagMode')
    }
  } else {
    params.delete('tags')
    params.delete('tagMode')
  }

  const qs = params.toString()
  // The router keeps its own bookkeeping in the entry's state.
  window.history.replaceState(window.history.state, '', `#${path}${qs ? `?${qs}` : ''}${anchor}`)
}

/** Parse tag filter state from URL hash params. Defaults to include mode. */
export function readTagsFromUrl(): { tags: string[]; mode: FilterMode } {
  if (typeof window === 'undefined') return { tags: [], mode: 'include' }

  return parseTags(readHash().params)
}

/**
 * Older sites put a tag picked at the bare address before the # (/?tags=a) and
 * left it there while later picks went after it, so tags after the # win. The
 * old ones are moved, not only read, or a cleared filter would return on reload.
 */
function moveOldTagsIntoHash() {
  if (typeof window === 'undefined') return

  const url = new URL(window.location.href)
  if (!url.searchParams.has('tags')) return

  const old = parseTags(url.searchParams)
  url.searchParams.delete('tags')
  url.searchParams.delete('tagMode')
  window.history.replaceState(window.history.state, '', url)

  if (readTagsFromUrl().tags.length === 0) writeToUrl(new Set(old.tags), old.mode)
}

export const useTagFilterStore = create<TagFilterState>((set, get) => {
  moveOldTagsIntoHash()
  const initial = readTagsFromUrl()

  return {
    mode: initial.mode,
    selected: new Set(initial.tags),

    toggle: (tag) => {
      const state = get()
      const next = new Set(state.selected)
      if (next.has(tag)) {
        next.delete(tag)
      } else {
        next.add(tag)
      }
      set({ selected: next })
      writeToUrl(next, state.mode)
    },

    setMode: (mode) => {
      const { selected } = get()
      set({ mode })
      writeToUrl(selected, mode)
    },

    clear: () => {
      set({ selected: new Set<string>(), mode: 'include' })
      writeToUrl(new Set(), 'include')
    },

    setFromParams: (tags, mode) => {
      set({ selected: new Set(tags), mode })
    },
  }
})

function urlHoldsFilter() {
  const { selected, mode } = useTagFilterStore.getState()
  const url = readTagsFromUrl()
  const tags = new Set(url.tags)
  return tags.size === selected.size
    && url.tags.every(tag => selected.has(tag))
    && (tags.size === 0 || url.mode === mode)
}

/**
 * Puts the filter back into the address after the app itself changed it: the
 * router's own navigation knows nothing about tags and drops them.
 */
export function keepTagsInUrl() {
  if (urlHoldsFilter()) return
  const { selected, mode } = useTagFilterStore.getState()
  writeToUrl(selected, mode)
}

// Browsers fire popstate for Back, Forward and a link followed in this tab, but
// not for the router's own navigation, so here the address decides the filter.
// Setting an equal filter would make the lineage graphs lay out again.
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (urlHoldsFilter()) return
    const { tags, mode } = readTagsFromUrl()
    useTagFilterStore.getState().setFromParams(tags, mode)
  })
}
