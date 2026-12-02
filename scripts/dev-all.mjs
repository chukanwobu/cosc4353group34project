import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const serverDir = path.join(rootDir, 'server')

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'

console.log('⚡ Starting QueueSmart Backend (:5001) & Frontend (:5173)...\n')

const backend = spawn(npmCmd, ['start'], {
  cwd: serverDir,
  stdio: 'inherit',
  env: process.env
})

const frontend = spawn(npmCmd, ['run', 'dev'], {
  cwd: rootDir,
  stdio: 'inherit',
  env: process.env
})

function shutdown(signal) {
  console.log(`\nStopping QueueSmart servers (${signal})...`)
  backend.kill('SIGTERM')
  frontend.kill('SIGTERM')
  process.exit(0)
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

backend.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`Backend server exited with code ${code}`)
    frontend.kill('SIGTERM')
    process.exit(code)
  }
})

frontend.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`Frontend dev server exited with code ${code}`)
    backend.kill('SIGTERM')
    process.exit(code)
  }
})
