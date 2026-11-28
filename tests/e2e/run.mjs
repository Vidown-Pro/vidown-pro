// `npm run test:e2e`: each end-to-end test in its own empty folder under the temp directory.
// Needs Windows and the bundled tools (npm run fetch-bin); no internet. A test run never touches the
// installed app, but it does open windows and write to the clipboard.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const failed = []
for (const test of ['app.e2e.mjs', 'browser.e2e.mjs']) {
  const work = mkdtempSync(join(tmpdir(), 'vidown-e2e-'))
  console.log(`\n######## ${test}   (screenshots in ${work})`)
  const r = spawnSync(process.execPath, [join(here, test), work], {
    stdio: 'inherit',
    timeout: 600_000
  })
  if (r.status !== 0) failed.push(test)
}
console.log(failed.length ? `\nFAILED: ${failed.join(', ')}` : '\nEnd-to-end tests passed.')
process.exit(failed.length ? 1 : 0)
