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
  const app = await NestFactory.create<NestExpressApplication>({
    module: AppModule,
    providers: [{ provide: ItemsService, useFactory: () => new ItemsService(reader) }],
  }, { logger })
  app.enableCors({ methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'], origin: corsOrigins })

  await setupSwagger(app)
  registerInventoryRoutes(app, logger, writer)

  return app
}

async function setupSwagger (app: NestExpressApplication): Promise<void> {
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

  SwaggerModule.setup(documentationPath, app, spec as OpenAPIObject, {
    customSiteTitle: title,
    jsonDocumentUrl: specPath,
    raw: ['json'],
    swaggerOptions: { validatorUrl: null },
  })
}

function registerInventoryRoutes (
  app: NestExpressApplication,
  logger?: false,
  writer?: ReturnType<typeof createItemWriter>
): void {
  const items = app.get(ItemsService)
  const log = new Logger('Inventory')
  const api = implement(inventoryContract)
  const router = api.router({
    createItem: api.createItem.handler(createItem),
    deleteItem: api.deleteItem.handler(deleteItem),
    getItem: api.getItem.handler(getItem),
    getItemOptions: api.getItemOptions.handler(getItemOptions),
    listItems: api.listItems.handler(listItems),
    updateItem: api.updateItem.handler(updateItem),
  })
  const handler = new OpenAPIHandler(router, { plugins: [new BodyLimitPlugin({ maxBodySize: 1024 * 1024 })] })
  const http: Express = app.getHttpAdapter().getInstance()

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

  function createItem ({ errors, input }: Parameters<Parameters<typeof api.createItem.handler>[0]>[0]) {
    if (!writer) throw errors.SERVICE_UNAVAILABLE()
    return runInventoryOperation('creation', errors, () => writer.create(input))
  }

  function deleteItem ({ errors, input }: Parameters<Parameters<typeof api.deleteItem.handler>[0]>[0]) {
    if (!writer) throw errors.SERVICE_UNAVAILABLE()
    return runInventoryOperation('deletion', errors, () => writer.remove(input.query.inventoryNumber))
  }

  async function getItem ({ errors, input }: Parameters<Parameters<typeof api.getItem.handler>[0]>[0]) {
    const item = await runInventoryOperation('read', errors, () => items.get(input.query.inventoryNumber))
    if (!item) throw errors.NOT_FOUND()
    return item
  }

  function getItemOptions ({ errors }: Parameters<Parameters<typeof api.getItemOptions.handler>[0]>[0]) {
    return runInventoryOperation('options read', errors, () => items.getOptions())
  }

  function listItems ({ errors, input }: Parameters<Parameters<typeof api.listItems.handler>[0]>[0]) {
    return runInventoryOperation('read', errors, () => items.list(input))
  }

  function updateItem ({ errors, input }: Parameters<Parameters<typeof api.updateItem.handler>[0]>[0]) {
    if (!writer) throw errors.SERVICE_UNAVAILABLE()
    return runInventoryOperation('update', errors, () => writer.update(input))
  }

  async function runInventoryOperation<Result> (
    operation: string,
    errors: { INTERNAL_SERVER_ERROR: () => Error } & Partial<Record<ItemWriteError['code'], (options: { message: string }) => Error>>,
    run: () => Promise<Result>
  ): Promise<Result> {
    try {
      return await run()
    } catch (error) {
      if (error instanceof ItemWriteError) {
        const toHttpError = errors[error.code]
        if (toHttpError) throw toHttpError({ message: error.message })
      }
      if (logger !== false) log.error(`Inventory ${operation} failed`)
      throw errors.INTERNAL_SERVER_ERROR()
    }
  }
}
