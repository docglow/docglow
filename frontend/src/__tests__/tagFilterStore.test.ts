// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { useTagFilterStore, readTagsFromUrl } from '../stores/tagFilterStore'

// DOC-83: the tag filter is kept in the address so a filtered view can be
// shared. e2e/tag-filter.spec.ts owns following and reopening such links.

function setHash(hash: string) {
  window.history.replaceState(null, '', hash)
}

describe('tagFilterStore', () => {
  beforeEach(() => {
    // Reset store to clean state between tests
    useTagFilterStore.setState({ selected: new Set(), mode: 'include' })
    setHash('#/')
  })

  describe('toggle', () => {
    it('adds a tag when not selected', () => {
      useTagFilterStore.getState().toggle('finance')

      const { selected } = useTagFilterStore.getState()
      expect(selected.has('finance')).toBe(true)
      expect(selected.size).toBe(1)
    })

    it('removes a tag when already selected', () => {
      useTagFilterStore.getState().toggle('finance')
      useTagFilterStore.getState().toggle('finance')

      const { selected } = useTagFilterStore.getState()
      expect(selected.has('finance')).toBe(false)
      expect(selected.size).toBe(0)
    })

    it('supports multiple tags', () => {
      useTagFilterStore.getState().toggle('finance')
      useTagFilterStore.getState().toggle('marketing')

      const { selected } = useTagFilterStore.getState()
      expect(selected.has('finance')).toBe(true)
      expect(selected.has('marketing')).toBe(true)
      expect(selected.size).toBe(2)
    })

    it('persists to the URL without adding a history entry', () => {
      const entries = window.history.length
      useTagFilterStore.getState().toggle('finance')

      expect(window.location.hash).toBe('#/?tags=finance')
      expect(window.history.length).toBe(entries)
    })

    it('keeps the other params and puts a column anchor after them', () => {
      setHash('#/model/orders?view=all#col-id')
      useTagFilterStore.getState().toggle('finance')
      expect(window.location.hash).toBe('#/model/orders?view=all&tags=finance#col-id')
    })

    // A quoted column can be named "active?", and the app's column links hold the raw name.
    it('keeps a question mark in a column anchor', () => {
      setHash('#/model/orders#col-active?')
      useTagFilterStore.getState().toggle('finance')
      expect(window.location.hash).toBe('#/model/orders?tags=finance#col-active?')
    })

    // dbt keeps tags='finance,daily' as one tag.
    it('writes a tag with a comma so that it reads back as one tag', () => {
      useTagFilterStore.getState().toggle('finance,daily')
      expect(readTagsFromUrl().tags).toEqual(['finance,daily'])
    })
  })

  describe('setMode', () => {
    it('changes mode to exclude', () => {
      useTagFilterStore.getState().setMode('exclude')
      expect(useTagFilterStore.getState().mode).toBe('exclude')
    })

    it('changes mode back to include', () => {
      useTagFilterStore.getState().setMode('exclude')
      useTagFilterStore.getState().setMode('include')
      expect(useTagFilterStore.getState().mode).toBe('include')
    })

    it('persists mode to URL when tags are selected', () => {
      useTagFilterStore.getState().toggle('finance')
      useTagFilterStore.getState().setMode('exclude')

      expect(window.location.hash).toBe('#/?tags=finance&tagMode=exclude')
    })

    it('omits tagMode from URL when mode is include (default)', () => {
      useTagFilterStore.getState().toggle('finance')
      useTagFilterStore.getState().setMode('include')

      expect(window.location.hash).toBe('#/?tags=finance')
    })
  })

  describe('clear', () => {
    it('resets selected tags and mode', () => {
      useTagFilterStore.getState().toggle('finance')
      useTagFilterStore.getState().toggle('marketing')
      useTagFilterStore.getState().setMode('exclude')
      useTagFilterStore.getState().clear()

      const state = useTagFilterStore.getState()
      expect(state.selected.size).toBe(0)
      expect(state.mode).toBe('include')
    })

    it('clears tags from URL', () => {
      useTagFilterStore.getState().toggle('finance')
      useTagFilterStore.getState().clear()

      expect(window.location.hash).toBe('#/')
    })
  })

  describe('setFromParams', () => {
    it('sets tags and mode from arrays', () => {
      useTagFilterStore.getState().setFromParams(['a', 'b', 'c'], 'exclude')

      const state = useTagFilterStore.getState()
      expect(state.selected.size).toBe(3)
      expect(state.selected.has('a')).toBe(true)
      expect(state.selected.has('b')).toBe(true)
      expect(state.selected.has('c')).toBe(true)
      expect(state.mode).toBe('exclude')
    })
  })
})

describe('readTagsFromUrl', () => {
  it('returns empty state when no hash params', () => {
    setHash('#/')
    const result = readTagsFromUrl()
    expect(result).toEqual({ tags: [], mode: 'include' })
  })

  it('parses tags from URL', () => {
    setHash('#/?tags=finance,marketing')
    const result = readTagsFromUrl()
    expect(result.tags).toEqual(['finance', 'marketing'])
    expect(result.mode).toBe('include')
  })

  it('parses exclude mode from URL', () => {
    setHash('#/?tags=finance&tagMode=exclude')
    const result = readTagsFromUrl()
    expect(result.tags).toEqual(['finance'])
    expect(result.mode).toBe('exclude')
  })

  it('defaults to include for unknown tagMode values', () => {
    setHash('#/?tags=a&tagMode=invalid')
    const result = readTagsFromUrl()
    expect(result.mode).toBe('include')
  })

  it('filters out empty tag strings', () => {
    setHash('#/?tags=a,,b,')
    const result = readTagsFromUrl()
    expect(result.tags).toEqual(['a', 'b'])
  })

  it('handles hash with path and params', () => {
    setHash('#/lineage?tags=staging,production')
    const result = readTagsFromUrl()
    expect(result.tags).toEqual(['staging', 'production'])
  })

  it.each([
    ['after them', '#/model/orders?tags=finance#col-id'],
    ['before them, as in links from older sites', '#/model/orders#col-id?tags=finance'],
  ])('reads tags with a column anchor %s', (_, hash) => {
    setHash(hash)
    expect(readTagsFromUrl().tags).toEqual(['finance'])
  })

  it('reads a percent sign as older sites wrote it', () => {
    setHash('#/?tags=100%25+tested')
    expect(readTagsFromUrl().tags).toEqual(['100% tested'])
  })
})
