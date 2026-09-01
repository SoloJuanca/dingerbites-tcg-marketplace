# Dingerbites TCG Marketplace

Marketplace multivendor TCG-only para Dingerbites. Repo separado del e-commerce principal.

## Stack

- Next.js 15 (App Router, JavaScript)
- PostgreSQL (fuente de verdad: cartas, ofertas, órdenes, usuarios)
- Stripe + Connect Express (direct charges, comisión 10%)
- tcgcsv.com (catálogo TCG, mismo que el e-commerce)
- envia.com (cotización y guías; mock si no hay API key)
- Sync HMAC bidireccional con el e-commerce (Firebase)

## Setup

1. Copia credenciales base a `.env` (Stripe, JWT) o usa las del e-commerce
2. Ejecuta `npm run setup:dev` o crea `.env.local` con las variables del template
3. Postgres local (requiere Docker):

```bash
docker compose up -d
npm run db:migrate
npm run db:seed
npm run dev -- -p 3001
```

`DATABASE_URL` por defecto: `postgres://dingerbites:dingerbites@localhost:5433/dingerbites_marketplace`

Alternativa: usa Neon/Supabase y pon la URL en `DATABASE_URL`.

4. En el **e-commerce**, agrega a `.env.local` la misma `INTERNAL_SYNC_SECRET` y `MARKETPLACE_SYNC_URL=http://localhost:3001/api/internal/sync/stock`

## Roles

- **Comprador** (`user`): catálogo, carrito, checkout
- **Vendedor** (`vendor`): `/vendor` — Stripe Connect, dirección origen, publicar ofertas TCG
- **Admin** (`admin`/`superadmin`): `/admin` — vendedores, pedidos, sync, disputas

## Pagos

- Stock **Dingerbites**: PaymentIntent en cuenta plataforma (sin comisión 10%)
- Stock **vendedores**: direct charge Connect + `application_fee` 10%
- Captura manual al marcar enviado (ventana ~7 días)
- Payout al vendedor 48h después de entrega sin disputa

## Sync e-commerce

El e-commerce expone `POST /api/internal/sync/stock` (HMAC). El marketplace expone la misma ruta para upsert/reserve/commit/release de stock Dingerbites por `tcg_product_id`.

Variables compartidas: `INTERNAL_SYNC_SECRET`, `ECOMMERCE_SYNC_URL`, `MARKETPLACE_SYNC_URL`.

## GitHub

Crea el remoto `dingerbites-tcg-marketplace` y enlázalo:

```bash
git remote add origin https://github.com/SoloJuanca/dingerbites-tcg-marketplace.git
git push -u origin main
```
