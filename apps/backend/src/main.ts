import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { createItemReader } from './items.service.js'
import { createItemWriter } from './items.writer.js'

const { corsOrigins, host, port } = loadConfig()
const { Prisma, prisma } = await import('@bksp/inventie-db')
const app = await createApp(createItemReader(prisma, Prisma.sql), corsOrigins, undefined, createItemWriter(prisma))

app.enableShutdownHooks()
try {
  await app.listen(port, host)
} catch (error) {
  await app.close()
  throw error
}
