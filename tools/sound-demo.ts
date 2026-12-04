/**
 * Builds the sound demo page for the founder's approval (docs/MOBILE-BLUEPRINT.md §5.12, B6): the
 * page in tools/sound-demo.html with src/app/sound.ts copied in, minus its TypeScript types, so the
 * demo plays exactly the sounds the game ships.
 *
 *   node tools/sound-demo.ts <out.html>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import ts from 'typescript'

const [out] = process.argv.slice(2)
if (out === undefined) {
  console.error('usage: node tools/sound-demo.ts <out.html>')
  process.exit(2)
}

const source = readFileSync(new URL('../src/app/sound.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: false },
})
// The page is one module, so sound.ts's exports become plain declarations.
const sound = outputText.replace(/^export /gm, '').replace(/^\/\/# sourceMappingURL=.*$/m, '').trim()
const page = readFileSync(new URL('sound-demo.html', import.meta.url), 'utf8')
if (!page.includes('/*SOUND_TS*/')) throw new Error('the page has lost its /*SOUND_TS*/ marker')
writeFileSync(out, page.replace('/*SOUND_TS*/', () => sound))
console.log(`wrote ${out}`)
