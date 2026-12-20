import next from '@bksp/style-guide/eslint/next'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig(
  globalIgnores(['.next/', '.next-dev/', 'next-env.d.ts']),
  next,
  { settings: { next: { rootDir: import.meta.dirname } } }
)
