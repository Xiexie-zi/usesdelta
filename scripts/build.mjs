import { build } from 'esbuild'
import { readFile, writeFile, mkdir, chmod } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const read = (f) => readFile(f, 'utf8')
const { version } = JSON.parse(await read('package.json'))
await mkdir('dist', { recursive: true })
const mit = await read('LICENSE')
const license = await read('node_modules/yaml/LICENSE')
const notes =
  '# Dependencies included in the standalone builds\n\nThe CLI and browser page bundle yaml (ISC).\n\n' +
  license.trim() +
  '\n'
await writeFile('THIRD_PARTY.md', notes)
const common = {
  bundle: true,
  write: false,
  legalComments: 'none',
  charset: 'utf8',
  define: { __USESDELTA_VERSION__: JSON.stringify(version) },
}
const banner = '/*! UsesDelta ' + version + '\n' + mit.trim() + '\n\nyaml · ISC\n' + license.trim() + '\n*/'
const cli = await build({
  ...common,
  entryPoints: ['src/cli.mjs'],
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  minify: true,
  banner: { js: '#!/usr/bin/env node\n' + banner },
})
await writeFile('dist/usesdelta.cjs', cli.outputFiles[0].text)
await chmod('dist/usesdelta.cjs', 0o755)
if (!process.argv.includes('--cli')) {
  const web = await build({
    ...common,
    entryPoints: ['web/app.mjs'],
    platform: 'browser',
    target: 'es2022',
    minify: true,
    format: 'iife',
  })
  const js = web.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
  const html = (await read('web/index.html')).replaceAll('__VERSION__', version)
  const css = await read('web/style.css')
  const page = html
    .replace('<!--CSS-->', () => '<style>' + css + '</style>')
    .replace('<!--JS-->', () => '<script>' + js + '</script>')
    .replace('<!--NOTICES-->', () => '<!--\n' + mit + '\n' + notes + '-->')
  await writeFile('dist/UsesDelta.html', page)
}
