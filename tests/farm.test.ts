import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createCompiler, resolveConfig } from '@farmfe/core'
import { test } from 'vitest'
import UnpluginIsolatedDecl from '../src/farm.ts'

// Exercise Farm's JavaScript build API with the real plugin (#41).
test.for([
  { name: 'esm', format: 'esm' as const, extensions: ['ts'] },
  { name: 'cjs', format: 'cjs' as const, extensions: ['cts'] },
  {
    name: 'multiple formats',
    format: ['esm', 'cjs'] as ('esm' | 'cjs')[],
    extensions: ['ts', 'cts'],
    sourceMap: true,
    extraOutdir: 'types',
  },
])(
  'farm $name',
  async ({ name, format, extensions, sourceMap, extraOutdir }, { expect }) => {
    const inputBase = path.resolve(__dirname, 'fixtures/basic')
    const outDir = path.resolve(__dirname, 'temp/farm', name)
    const config = await resolveConfig(
      {
        configFile: false,
        compilation: {
          input: { main: path.join(inputBase, 'main.ts') },
          output: {
            path: outDir,
            targetEnv: 'library',
            format,
            entryFilename: '[entryName].[ext]',
            showFileSize: false,
          },
          external: ['react/jsx-runtime'],
          persistentCache: false,
          progress: false,
          minify: false,
          presetEnv: false,
        },
        plugins: [UnpluginIsolatedDecl({ inputBase, sourceMap, extraOutdir })],
      },
      'build',
      'production',
    )
    const compiler = createCompiler(config)
    await compiler.compile()
    const resources = compiler.resources()
    const declarations = Object.fromEntries(
      Object.entries(resources)
        .filter(([filename]) =>
          extensions.some((ext) => filename.endsWith(`.d.${ext}`)),
        )
        .map(([filename, source]) => [
          filename.replaceAll('\\', '/'),
          source.toString(),
        ]),
    )
    const modules = ['component', 'main', 'types', 'types2']
    expect(new Set(Object.keys(declarations))).toEqual(
      new Set(
        extensions.flatMap((ext) =>
          modules.map((module) =>
            [extraOutdir, `${module}.d.${ext}`].filter(Boolean).join('/'),
          ),
        ),
      ),
    )
    expect(declarations).toMatchSnapshot()

    if (!sourceMap) return
    compiler.writeResourcesToDisk()
    for (const [filename, source] of Object.entries(declarations)) {
      const emittedPath = path.join(outDir, filename)
      expect(await readFile(emittedPath, 'utf8')).toBe(source)
      const map = JSON.parse(await readFile(`${emittedPath}.map`, 'utf8'))
      const module = path.basename(filename).split('.', 1)[0]
      expect(map).toMatchObject({
        version: 3,
        file: path.basename(filename),
        sources: [
          path
            .relative(
              path.dirname(emittedPath),
              path.join(
                inputBase,
                `${module}.${module === 'component' ? 'tsx' : 'ts'}`,
              ),
            )
            .replaceAll('\\', '/'),
        ],
      })
      expect(map.mappings).not.toBe('')
      expect(source).toContain(
        `//# sourceMappingURL=${path.basename(filename)}.map`,
      )
    }
  },
)
