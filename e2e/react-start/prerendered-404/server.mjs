import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'

const port = Number(process.env.PORT ?? 3000)
const distDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'dist/client',
)
const app = express()

app.use(express.static(distDir))
app.use((_req, res) => {
  res.status(404).sendFile('404.html', { root: distDir })
})

const server = app.listen(port, () => {
  const address = server.address()
  console.info(`E2E app: http://localhost:${address.port}`)
})
