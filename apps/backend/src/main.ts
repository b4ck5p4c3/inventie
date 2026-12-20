import { createApp } from './app.js'
import { loadConfig } from './config.js'

const { corsOrigins, host, port } = loadConfig()
const { prisma } = await import('@bksp/inventie-db')
const app = await createApp({
  disconnect: async () => prisma.$disconnect(),
  readItems: async () => prisma.item.findMany({
    select: { id: true, inventoryCode: true, name: true, rawMetadata: true },
  }),
}, corsOrigins)

app.enableShutdownHooks()
try {
  await app.listen(port, host)
} catch (error) {
  await app.close()
  throw error
}
