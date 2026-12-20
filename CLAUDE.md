# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Inventie is a hackerspace inventory management system built as a monorepo using Turbo and pnpm. The system tracks both serialized items (individually tracked, e.g., laptops with serial numbers) and non-serialized items (tracked by quantity, e.g., resistors, screws).

**Technology Stack:**
- Backend: Nest.js with ORPC-defined contracts
- Frontend: Next.js with shadcn, Tailwind, Tanstack Query (frontend-only, without BFF)
- Database: Prisma with PostgreSQL
- Authentication: Better-auth with Logto as OIDC provider
- API Documentation: Swagger UI
- Monorepo: Turborepo + pnpm workspaces
- Linting: @bksp/style-guide ESLint config

**Requirements:**
- Node.js >= 22
- pnpm 10.13.1 (enforced via preinstall hook)

## Authentication

The application uses Better-auth with Logto as the OIDC provider. User synchronization strategy:
- All users are synced from Logto every hour
- Individual users are synced when they log in to the app

## Monorepo Structure

The project uses a pnpm workspace structure with packages in `packages/*` and applications in `apps/*`:

- `apps/backend`: Nest.js API, exported as `@bksp/inventie-backend`
- `apps/frontend`: Next.js user interface
- `packages/database`: Prisma schema and client, exported as `@bksp/inventie-db`

## Common Commands

### Development
```bash
# Install dependencies
pnpm install

# Run development mode (all packages)
pnpm dev

# Run development for specific package
cd packages/database && pnpm dev
```

### Database Operations
```bash
# Generate Prisma client after schema changes
pnpm --filter @bksp/inventie-db db:generate
# Or from database package:
cd packages/database && pnpm db:generate

# Create and apply a migration (development)
pnpm --filter @bksp/inventie-db db:migrate
# Or from database package:
cd packages/database && pnpm db:migrate

# Apply migrations (production)
pnpm --filter @bksp/inventie-db db:deploy
```

**Important:** After modifying the Prisma schema, always run `db:generate` to regenerate the Prisma client.

### Build & Quality Checks
```bash
# Build all packages
pnpm build

# Run linters (using @bksp/style-guide)
pnpm lint

# Type checking
pnpm check-types
```

**Note:** `syncpack` runs automatically on `postinstall` to maintain exact version specifiers across the monorepo.

## Database Architecture

### Prisma Configuration
- Client output: `packages/database/generated/prisma`
- Schema location: `packages/database/prisma/schema.prisma`
- Database: PostgreSQL (connection via `DATABASE_URL` env var)

### Core Domain Models

**Member**: Represents users who can operate with items, synced from Logto (stores `username` and `logtoId`). A reserved Nil UUID (`00000000-0000-0000-0000-000000000000`) represents the hackerspace itself as an owner.

**Item**: Central model representing inventory items. Key characteristics:
- `ItemType`: Either `Serialized` (individually tracked) or `NonSerialized` (quantity-based)
- `ItemInventoryStatus`: `Available`, `InUse`, `Leased`, `Assigned`, or `Decommissioned`
- `ItemOwnershipPolicy`: `FreeUse` (can be destroyed), `Shared` (can be used but not destroyed/taken without permission), or `Private` (owner-only access)
- Inventory code format: `BKSP-000263`
- For serialized items: `qty` is always 1
- For non-serialized items: `qty` can be null (unknown quantity)

**Category**: Hierarchical categorization system supporting parent-child relationships and category-specific attributes.

**Attribute System**: EAV (Entity-Attribute-Value) pattern for flexible metadata:
- `Attribute`: Defines attribute schema (type, units, enum values)
- `AttributeType`: `String`, `Number`, `Enum`, `NumberRange`
- `AttributeKind`: `Default` or `URL` (clickable)
- `ItemAttributeValue`: Links items to attribute values
- `CategoryAttribute`: Links categories to applicable attributes
- `AttributeUnit`: Physical units (Ampere, Volt, Second, etc.)

**Audit Logging**:
- `ItemInventoryStatusChange`: Tracks status changes with member, timestamp, and optional comments
- `ItemQuantityChange`: Tracks quantity deltas for non-serialized items

### Schema Guidelines
- All IDs are UUIDs stored as `@db.Uuid`
- Timestamps: `createdAt` and `updatedAt` where applicable
- `rawMetadata` field allows storing original import data (e.g., from Digikey)

## Turborepo Task Configuration

Task dependencies are defined in `turbo.json`:
- `build`, `lint`, `check-types` depend on dependencies completing first (`^build`, `^lint`, `^check-types`)
- `dev` runs persistently with no cache
- Database tasks (`db:generate`, `db:migrate`, `db:deploy`) have caching disabled
- Build task requires `DATABASE_URL` environment variable