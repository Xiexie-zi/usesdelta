'use strict'
const { runAction } = require('./dist/usesdelta.cjs')
runAction().catch((err) => {
  const message = String(err.message)
    .replace(/[\r\n]/g, ' ')
    .replace(/::/g, '∶∶')
  process.stderr.write('UsesDelta: ' + message + '\n')
  process.exitCode = 2
})
