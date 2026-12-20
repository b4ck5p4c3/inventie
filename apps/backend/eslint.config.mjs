import node from '@bksp/style-guide/eslint/node'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig(globalIgnores(['dist/']), node)
