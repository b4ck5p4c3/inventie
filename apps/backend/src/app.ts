import 'reflect-metadata'

import type { NestExpressApplication } from '@nestjs/platform-express'
import type { Express } from 'express'

import { Logger, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { type OpenAPIObject, SwaggerModule } from '@nestjs/swagger'
import { OpenAPIGenerator } from '@orpc/openapi'
import { OpenAPIHandler } from '@orpc/openapi/node'
import { implement } from '@orpc/server'
import { BodyLimitPlugin } from '@orpc/server/node'
import { ZodToJsonSchemaConverter } from '@orpc/zod/zod4'

import type { ItemReader } from './items.service.js'
import type { createItemWriter } from './items.writer.js'

import { inventoryContract } from './items.contract.js'
import { ItemsService } from './items.service.js'
import { ItemWriteError } from './items.writer.js'

const title = 'Inventie Inventory API'
const specPath = '/api/v1/openapi.json'
const documentationPath = '/api/v1/docs'

@Module({})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- Nest requires a module class.
class AppModule {}

export async function createApp (
  reader: ItemReader,
  corsOrigins: string[],
  logger?: false,
  writer?: ReturnType<typeof createItemWriter>
): Promise<NestExpressApplication> {
  const generator = new OpenAPIGenerator({ schemaConverters: [new ZodToJsonSchemaConverter()] })
  const spec = await generator.generate(inventoryContract, {
    info: {
      description: 'Browse the hardware inventory or import items.',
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
  app.enableCors({ methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'], origin: corsOrigins })

  const items = app.get(ItemsService)
  const log = new Logger('Inventory')
  const api = implement(inventoryContract)
  const router = api.router({
    createItem: api.createItem.handler(async ({ errors, input }) => {
      if (!writer) throw errors.SERVICE_UNAVAILABLE()
      try {
        return await writer.create(input)
      } catch (error) {
        if (error instanceof ItemWriteError && error.code !== 'NOT_FOUND') throw errors[error.code]({ message: error.message })
        if (logger !== false) log.error('Inventory creation failed')
        throw errors.INTERNAL_SERVER_ERROR()
      }
    }),
    deleteItem: api.deleteItem.handler(async ({ errors, input }) => {
      if (!writer) throw errors.SERVICE_UNAVAILABLE()
      try {
        return await writer.remove(input.query.inventoryNumber)
      } catch (error) {
        if (error instanceof ItemWriteError) throw errors[error.code]({ message: error.message })
        if (logger !== false) log.error('Inventory deletion failed')
        throw errors.INTERNAL_SERVER_ERROR()
      }
    }),
    listItems: api.listItems.handler(async ({ errors, input }) => {
      try {
        return await items.list(input)
      } catch (error) {
        if (logger !== false) log.error('Inventory read failed')
        throw errors.INTERNAL_SERVER_ERROR()
      }
    }),
    updateItem: api.updateItem.handler(async ({ errors, input }) => {
      if (!writer) throw errors.SERVICE_UNAVAILABLE()
      try {
        return await writer.update(input)
      } catch (error) {
        if (error instanceof ItemWriteError) throw errors[error.code]({ message: error.message })
        if (logger !== false) log.error('Inventory update failed')
        throw errors.INTERNAL_SERVER_ERROR()
      }
    }),
  })
  const handler = new OpenAPIHandler(router, { plugins: [new BodyLimitPlugin({ maxBodySize: 1024 * 1024 })] })
  const http: Express = app.getHttpAdapter().getInstance()
  SwaggerModule.setup(documentationPath, app, spec as OpenAPIObject, {
    customSiteTitle: title,
    jsonDocumentUrl: specPath,
    raw: ['json'],
    swaggerOptions: { validatorUrl: null },
  })
  http.use(async (request, response, next) => {
    if (!['DELETE', 'GET', 'PATCH', 'POST'].includes(request.method)) {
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
