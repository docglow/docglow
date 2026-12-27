// Intent: only the app's own source decides what the shipped stylesheet holds,
// so editing a test never changes src/docglow/static. A browser test that
// mentioned `h-96` once put that unused rule in the bundle.
import { statSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { build } from 'vite'
import { describe, expect, it } from 'vitest'

const frontend = resolve(import.meta.dirname, '../..')

async function filesReadForStylesheet(): Promise<string[]> {
  let watched: string[] = []
  await build({
    root: frontend,
    configFile: resolve(frontend, 'vite.config.ts'),
    logLevel: 'silent',
    build: { write: false, rollupOptions: { input: resolve(frontend, 'src/index.css') } },
    plugins: [
      {
        name: 'record-watched-files',
        // Tailwind registers every file it scans as a watch file, along with
        // the glob patterns it found them by; the patterns are not files.
        buildEnd() {
          watched = this.getWatchFiles()
        },
      },
    ],
  })
  return watched
    .filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile())
    .map((file) => relative(frontend, file))
    .filter((file) => !file.startsWith('node_modules/'))
}

describe('shipped stylesheet', () => {
  it('is built from the app source and nothing else', async () => {
    const files = await filesReadForStylesheet()

    expect(files).toContain('src/App.tsx')
    expect(files).toContain('index.html')
    expect(
      files.filter(
        (file) =>
          file !== 'index.html' && (!file.startsWith('src/') || file.startsWith('src/__tests__/')),
      ),
    ).toEqual([])
  })
})
