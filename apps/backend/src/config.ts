import { loadEnvFile } from 'node:process'

function loadOptionalEnvironment (path: URL): void {
  try {
    loadEnvFile(path)
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
  }
}

export function loadConfig (): { corsOrigins: string[], host: string, port: number } {
  loadOptionalEnvironment(new URL('../.env', import.meta.url))
  if (!process.env.DATABASE_URL) loadOptionalEnvironment(new URL('../../../packages/database/.env', import.meta.url))

  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured')

  const port = Number(process.env.PORT ?? '3002')
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('PORT must be an integer from 1 to 65535')

  const corsOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3001')
    .split(',').map(origin => origin.trim()).filter(Boolean)

  const host = process.env.HOST?.trim() || '127.0.0.1'

  return { corsOrigins, host, port }
}
