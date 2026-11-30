import { rm } from 'node:fs/promises'
import path from 'node:path'

export async function setup(): Promise<void> {
  await rm(path.resolve(import.meta.dirname, 'tests/temp'), {
    force: true,
    recursive: true,
  })
}
