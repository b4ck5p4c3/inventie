import 'reflect-metadata'

import type { NestExpressApplication } from '@nestjs/platform-express'
import type { Express } from 'express'

import { Logger, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { type OpenAPIObject, SwaggerModule } from '@nestjs/swagger'
import { OpenAPIGenerator } from '@orpc/openapi'
import { OpenAPIHandler } from '@orpc/openapi/node'
import { implement } from '@orpc/server'
import { ZodToJsonSchemaConverter } from '@orpc/zod/zod4'

import type { ItemReader } from './items.service.js'

import { inventoryContract } from './items.contract.js'
import { ItemsService } from './items.service.js'

const title = 'Inventie Inventory API'
const specPath = '/api/v1/openapi.json'
const documentationPath = '/api/v1/docs'

@Module({})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- Nest requires a module class.
class AppModule {}

export async function createApp (
  reader: ItemReader,
  corsOrigins: string[],
  logger?: false
): Promise<NestExpressApplication> {
  const generator = new OpenAPIGenerator({ schemaConverters: [new ZodToJsonSchemaConverter()] })
  const spec = await generator.generate(inventoryContract, {
    info: {
      description: 'Read-only access to the B4CKSP4CE hardware inventory.',
      title,
      version: '1.0.0',
    },
    servers: [{ description: 'Current API host', url: '/' }],
    tags: [{ description: 'Browse, search, and sort tracked hardware.', name: 'Inventory' }],
  })

  const app = await NestFactory.create<NestExpressApplication>({
    module: AppModule,
    providers: [{ provide: ItemsService, useFactory: () => new ItemsService(reader) }],
  }, { logger })
  app.enableCors({ methods: ['GET', 'HEAD'], origin: corsOrigins })

  const items = app.get(ItemsService)
  const log = new Logger('Inventory')
  const api = implement(inventoryContract)
  const router = api.router({
    listItems: api.listItems.handler(async ({ errors, input }) => {
      try {
        return await items.list(input)
      } catch {
        // Prisma errors may contain connection details; never emit the raw error.
        if (logger !== false) log.error('Inventory read failed')
        throw errors.INTERNAL_SERVER_ERROR()
      }
    }),
  })
  const handler = new OpenAPIHandler(router)
  const http: Express = app.getHttpAdapter().getInstance()
  SwaggerModule.setup(documentationPath, app, spec as OpenAPIObject, {
    customSiteTitle: title,
    jsonDocumentUrl: specPath,
    raw: ['json'],
    swaggerOptions: { validatorUrl: null },
  })
  http.use(async (request, response, next) => {
    if (request.method !== 'GET') {
      next()
      return
    }
    try {
      const { matched } = await handler.handle(request, response)
      if (!matched) next()
    } catch {
      if (logger !== false) log.error('OpenAPI request handling failed')
      if (response.headersSent) response.end()
      else response.status(500).json({ code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' })
    }
  })

  return app
}
