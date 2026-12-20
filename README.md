# Inventie

Backend:

1. Nest.js
2. Prisma
3. ORPC-defined contracts
4. Better-auth
  - Logto as an OIDC provider
  - Sync data from Logto:
    - All users every hour
    - Specific user, when they login in to the app
5. Swagger UI with local assets

Frontend:

1. Next.js
2. shadcn
3. Tailwind
4. Frontend-only (w/o BfF)
5. Tanstack Query

## Docker Compose

Deploy from the `inventie` directory with `docker compose up -d --build`.
Set a unique URL-safe `POSTGRES_PASSWORD` in `.env` using `.env.example` as the
reference. Compose applies migrations before starting the backend. PostgreSQL
keeps its data in a named volume, and only the frontend is published to the host
(`http://localhost:3001` by default). Next.js proxies `/api/v1/*` to the backend.

On the deployment host, use the existing external Traefik network. For local
use without Traefik, create the network with `docker network create traefik`
once and leave `TRAEFIK_ENABLE=false`.

To enable routing, set `TRAEFIK_ENABLE=true`, `INVENTIE_HOST`, and the name of
an existing access-control middleware in `TRAEFIK_MIDDLEWARES`. Set
`TRAEFIK_NETWORK` or `TRAEFIK_ENTRYPOINT` if the host uses different names.
The API does not authenticate write requests; do not expose it without access
controls. The router enables TLS and defaults to the `websecure` entrypoint.
Use an HTTPS entrypoint with certificates configured in Traefik. Before exposing
the route, verify that unauthenticated requests to `/api/v1/*` are blocked.
