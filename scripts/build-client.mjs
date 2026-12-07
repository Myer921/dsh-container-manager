#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ENTRY = join(ROOT, 'src/client/index.js')
const OUTPUT = join(ROOT, 'client.js')

const DSH_REACT_PLUGIN = {
  name: 'dsh-react-external',
  setup(build) {
    build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'dsh-react' }))
    build.onLoad({ filter: /.*/, namespace: 'dsh-react' }, () => ({
      contents: "export default __dshRequire('react');",
      loader: 'js',
    }))
  },
}

export function clientBuildOptions() {
  return {
    entryPoints: [ENTRY],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: '__cmPlugin',
    platform: 'browser',
    target: ['es2022', 'chrome93', 'firefox92', 'safari15.4'],
    charset: 'utf8',
    sourcemap: false,
    minify: false,
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.css': 'text', '.json': 'json' },
    plugins: [DSH_REACT_PLUGIN],
    banner: {
      js: [
        '/* 由 npm run build:client 从 src/client/ 生成，请勿直接编辑。 */',
        'window.__ModuleLoader__.load({',
        "  id: 'dsh-container-manager',",
        '  factory: (__dshRequire) => {',
      ].join('\n'),
    },
    footer: {
      js: [
        '    return __cmPlugin.default || __cmPlugin;',
        '  },',
        '});',
      ].join('\n'),
    },
  }
}

export async function buildClient({ check = false } = {}) {
  const result = await esbuild.build(clientBuildOptions())
  const output = result.outputFiles[0].text
  if (check) {
    if (!existsSync(OUTPUT)) {
      console.error('缺少 client.js，请先运行 npm run build:client')
      process.exit(1)
    }
    const current = readFileSync(OUTPUT, 'utf8')
    if (current !== output) {
      console.error('client.js 与 src/ 不一致，请运行 npm run build:client')
      process.exit(1)
    }
    console.log('client.js 与 src/ 一致')
    return output
  }
  writeFileSync(OUTPUT, output)
  console.log('已生成 client.js（' + Buffer.byteLength(output) + ' 字节）')
  return output
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await buildClient({ check: process.argv.includes('--check') })
}
