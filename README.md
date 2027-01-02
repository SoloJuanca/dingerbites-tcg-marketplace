# Dingerbites TCG Marketplace

Marketplace multivendor TCG-only para Dingerbites. Repo separado del e-commerce principal.

## Stack

- Next.js 15 (App Router, JavaScript)
- PostgreSQL (fuente de verdad: cartas, ofertas, órdenes, usuarios)
- Firebase Storage (solo imágenes y archivos; no se usa Firestore)
- Búsqueda del catálogo en PostgreSQL (texto completo + trigramas; no se usa Typesense)
- Openpay (cobro con tarjeta y SPEI, y pagos a vendedores por SPEI)
- tcgcsv.com (catálogo TCG, mismo que el e-commerce)
- envia.com (cotización y guías; mock si no hay API key)
- Sync HMAC bidireccional con el e-commerce

## Setup

1. Copia credenciales base a `.env` (Openpay, JWT) o usa las del e-commerce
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

## Claves obligatorias

`JWT_SECRET`, `CRON_SECRET` e `INTERNAL_SYNC_SECRET` no tienen valor de respaldo: si faltan, o si tienen un valor de ejemplo, lo que dependa de ellas responde con error 500. Genera cada una con `openssl rand -hex 32`. `npm run db:seed` exige `SEED_ADMIN_PASSWORD`.

## Base de datos

- El esquema está en `migrations/`, en orden. `npm run db:migrate` aplica lo que falte; cada archivo entra completo o no entra.
- El acceso a datos vive en `src/lib/db/`. Las rutas no escriben SQL propio salvo excepciones puntuales.
- Una **carta** (`cards`) es el producto del catálogo; una **oferta** (`offers`) es esa carta vendida por alguien, con precio, condición y stock. El carrito y los pedidos apuntan a ofertas.
- Si solo vas a trabajar sin subir imágenes, no necesitas credenciales de Firebase.

## Pruebas

```bash
createdb -h localhost -p 5433 -U dingerbites dingerbites_test
TEST_DATABASE_URL=postgres://dingerbites:dingerbites@localhost:5433/dingerbites_test npm test
npm run lint
```

Las pruebas **vacían** la base que indiques, por eso usan `TEST_DATABASE_URL` y exigen que su nombre contenga `test`. En GitHub se ejecutan en cada pull request.

## Roles

- **Comprador** (`user`): catálogo, carrito, checkout
- **Vendedor** (`vendor`): `/vendor` — CLABE, dirección origen, publicar ofertas TCG, pedidos y pagos
- **Admin** (`admin`/`superadmin`): `/admin` — vendedores, pedidos, pagos, sync, reclamos

## Validación de vendedores

1. La persona empieza en `/vender` y completa su solicitud en `/vendor/onboarding`: correo confirmado, datos de la tienda, evidencia, RFC, dirección de origen y CLABE.
2. Al enviarla pasa a `in_review` y los datos quedan bloqueados.
3. Un admin la aprueba o pide cambios en `/admin/vendors`. Nadie se activa solo.
4. Un vendedor nuevo empieza con 50 ofertas activas y $5,000 por carta como tope. El admin puede cambiar los topes o dejarlos vacíos (sin tope).

Los compradores solo ven la vista `sellable_offers`: ofertas de Dingerbites o de vendedores aprobados. Cualquier consulta pública de ofertas debe leer de ahí. Al suspender a un vendedor se ocultan sus ofertas y se detienen sus depósitos.

La confirmación del correo solo se exige para vender. Necesita `BREVO_API_KEY`, y `ADMIN_EMAIL` recibe el aviso de cada solicitud.

## Catálogo y precios

Las cartas y los precios de mercado vienen de TCGplayer a través de [tcgcsv.com](https://tcgcsv.com/docs), que publica una versión nueva al día. Los vendedores eligen cartas de ese catálogo; no las crean.

- `GET /api/cron/sync-catalog` corre cada día en Vercel (`vercel.json`) con `CRON_SECRET`. Importa un set a la vez y, si se acaba el tiempo, sigue donde se quedó en la siguiente corrida.
- En `/admin/catalog` se eligen los juegos y se puede actualizar en el momento. La primera importación conviene hacerla ahí.
- Empiezan activos Magic, Pokémon, One Piece y Riftbound.
- `card_prices` guarda el precio actual de cada versión (`printing`) en dólares. `card_price_history` guarda los cambios de las cartas que alguien ha publicado.
- El tipo de cambio sale de [Frankfurter](https://www.frankfurter.dev/docs/) cada día. Si falla, sigue el último guardado. Los pesos se calculan al leer.

## Pagos

Un solo cobro por compra, en la cuenta de Dingerbites. El sistema lleva lo que se le debe a cada vendedor y se lo paga por SPEI. Para activarlo, sigue [docs/openpay.md](docs/openpay.md).

1. El comprador paga con tarjeta (en la página de Openpay) o por SPEI. Sus cartas se apartan 30 minutos o 24 horas.
2. El vendedor envía. El comprador confirma la entrega; si no dice nada en 15 días desde el envío, se da por entregado. El vendedor no puede confirmarla.
3. Tres días después, sin reclamos, la venta se suma al saldo del vendedor, ya sin comisión ni retenciones.
4. Los días 1 y 16, `GET /api/cron/payouts` (diario en Vercel) paga los saldos de $100 o más.

Comisión, días, mínimos y retenciones se cambian en `/admin/payouts`. Cada venta guarda las reglas del día en que se hizo.

- `ledger_entries` es el registro de dinero: solo se agregan filas y el saldo es su suma.
- El envío se suma al vendedor solo si él lo pagó. Si la guía se generó con la cuenta de envia.com, no.
- Si no queda claro si un pago o reembolso salió, no se vuelve a enviar solo: se consulta Openpay y, si hace falta, lo decide un admin.

## Sync e-commerce

El e-commerce expone `POST /api/internal/sync/stock` (HMAC). El marketplace expone la misma ruta para upsert/reserve/commit/release de stock Dingerbites por `tcg_product_id`.

Variables compartidas: `INTERNAL_SYNC_SECRET`, `ECOMMERCE_SYNC_URL`, `MARKETPLACE_SYNC_URL`.

## GitHub

Crea el remoto `dingerbites-tcg-marketplace` y enlázalo:

```bash
git remote add origin https://github.com/SoloJuanca/dingerbites-tcg-marketplace.git
git push -u origin main
```
