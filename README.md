# Inventory Management Backend

Express + TypeScript + Prisma + PostgreSQL backend for inventory management.

## Deploying on Render

### Option 1: Render Blueprint (Recommended)
This repository includes a `render.yaml` Blueprint that provisions both the PostgreSQL database and the Node.js web service.

1. In the Render Dashboard, click **New +** -> **Blueprint**.
2. Connect your GitHub repository (`Inventory-Management-Backend`).
3. Render will detect `render.yaml`, create the `inventory-management-db` PostgreSQL database, and configure the `inventory-management-backend` web service.
4. (Optional) Set `CORS_ORIGIN` to your frontend URL (comma-separated for multiple origins).

### Option 2: Manual Web Service Setup
If creating the Web Service manually on Render:

- **Runtime:** `Node`
- **Build Command:**
  ```bash
  pnpm install --frozen-lockfile --prod=false && pnpm prisma:generate && pnpm build
  ```
- **Start Command:**
  ```bash
  pnpm start:prod
  ```
- **Health Check Path:** `/health`
- **Environment Variables:**
  - `NODE_ENV=production`
  - `DATABASE_URL=<your-render-postgres-internal-url>`
  - `JWT_SECRET=<strong-random-secret>`
  - `JWT_REFRESH_SECRET=<strong-random-secret>`
  - `JWT_EXPIRES_IN=1d`
  - `JWT_REFRESH_EXPIRES_IN=30d`
  - `BCRYPT_SALT_ROUNDS=10`
  - `CORS_ORIGIN=<optional-comma-separated-frontend-urls>`
