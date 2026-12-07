import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLIENT_DIR = fileURLToPath(new URL('../../src/client', import.meta.url))

export function readClientSource() {
  const files = readdirSync(CLIENT_DIR)
    .filter(name => name.endsWith('.js'))
    .sort()
  return files.map(name => readFileSync(join(CLIENT_DIR, name), 'utf8')).join('\n')
}
