# Dingerbites TCG Marketplace

Marketplace multivendor TCG-only para Dingerbites. Repo separado del e-commerce principal.

## Stack

- Next.js 15 (App Router, JavaScript)
- PostgreSQL (fuente de verdad: cartas, ofertas, órdenes, usuarios)
- Firebase Storage (solo imágenes y archivos; no se usa Firestore)
- Búsqueda del catálogo en PostgreSQL (texto completo + trigramas; no se usa Typesense)
- Stripe + Connect Express (direct charges, comisión 10%)
- tcgcsv.com (catálogo TCG, mismo que el e-commerce)
- envia.com (cotización y guías; mock si no hay API key)
- Sync HMAC bidireccional con el e-commerce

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

## Juegos

Cada juego tiene su página en `/juegos/<slug>`. Para agregar otro, añade una entrada en `src/lib/games.js`: la página, el menú, el inicio y el sitemap salen de esa lista.

## Roles

- **Comprador** (`user`): catálogo, carrito, checkout
- **Vendedor** (`vendor`): `/vendor` — Stripe Connect, dirección origen, publicar ofertas TCG
- **Admin** (`admin`/`superadmin`): `/admin` — vendedores, pedidos, sync, disputas

## Datos de las cartas e histórico

### Histórico de precios

- `card_price_weeks` guarda un precio por semana de cada versión de todas las cartas. La actualización diaria agrega el de cada jueves.
- Para llenar el pasado, después de la primera importación completa corre una vez `npm run prices:backfill` con `DATABASE_URL`. Descarga de [tcgcsv](https://tcgcsv.com/faq) un archivo por semana desde el 8 de febrero de 2024. Si se corta, vuelve a correrlo: sigue donde se quedó. Córrelo también al activar otro juego.
- La gráfica convierte todas las fechas con el dólar de hoy, para que solo se mueva cuando cambia la carta.

### Datos de cada carta

`cards.attributes` guarda los campos que TCGplayer publica de cada carta (PS, costo, color, texto...). `src/lib/cardDetails.js` define cuáles se muestran en cada juego y cómo se llaman en español. Las condiciones y los idiomas de las ofertas están en `src/lib/offerLabels.js`.

## Validación de vendedores

1. La persona empieza en `/vender` y completa su solicitud en `/vendor/onboarding`: correo confirmado, datos de la tienda, evidencia, RFC, dirección de origen y Stripe.
2. Al enviarla pasa a `in_review` y los datos quedan bloqueados.
3. Un admin la aprueba o pide cambios en `/admin/vendors`. Nadie se activa solo.
4. Un vendedor nuevo empieza con 50 ofertas activas y $5,000 por carta como tope. El admin puede cambiar los topes o dejarlos vacíos (sin tope).

Los compradores solo ven la vista `sellable_offers`: ofertas de Dingerbites o de vendedores aprobados con cobros habilitados. Cualquier consulta pública de ofertas debe leer de ahí. Al suspender a un vendedor se ocultan sus ofertas y se detienen sus depósitos.

La confirmación del correo solo se exige para vender. Necesita `BREVO_API_KEY`, y `ADMIN_EMAIL` recibe el aviso de cada solicitud.

## Catálogo y precios

Las cartas y los precios de mercado vienen de TCGplayer a través de [tcgcsv.com](https://tcgcsv.com/docs), que publica una versión nueva al día. Los vendedores eligen cartas de ese catálogo; no las crean.

- `GET /api/cron/sync-catalog` corre cada día en Vercel (`vercel.json`) con `CRON_SECRET`. Importa un set a la vez y, si se acaba el tiempo, sigue donde se quedó en la siguiente corrida.
- En `/admin/catalog` se eligen los juegos y se puede actualizar en el momento. La primera importación conviene hacerla ahí.
- Empiezan activos Magic, Pokémon, One Piece y Riftbound.
- `card_prices` guarda el precio actual de cada versión (`printing`) en dólares. `card_price_history` guarda los cambios de las cartas que alguien ha publicado.
- El tipo de cambio sale de [Frankfurter](https://www.frankfurter.dev/docs/) cada día. Si falla, sigue el último guardado. Los pesos se calculan al leer.

## Decks

En `/decks` el comprador pega o sube su lista (Riftbound, Pokémon, One Piece o Magic), ve quién vende cada carta y llena su carrito. Los decks que ofrece el sitio se administran en `/admin/decks`.

- **Vista:** `DeckView` dibuja el deck por tipo de carta o como lista, con las imágenes y los tipos de TCGplayer. Los tipos salen de `cards.attributes` (migración 006); sin ella, las cartas quedan en un solo grupo.
- **Decks iniciales:** `npm run db:seed-decks` agrega los de `scripts/starter-decks.mjs`. RiftDecks no permite copiar sus listas sin permiso escrito.
- **Lectura:** `src/lib/decks/parseDeck.js` entiende el texto que exportan los constructores de decks.
- **Qué cuenta como la misma carta:** en Magic y Riftbound, cualquier impresión con ese nombre. En One Piece, cualquier arte con ese número. En Pokémon, nombre y número; en entrenadores y energías basta el nombre.
- **Qué oferta se elige:** la combinación con menor total. Por omisión suma un envío estimado de $89 por vendedor (`ESTIMATED_SHIPPING_MXN`), así que puede preferir menos vendedores. Nunca omite una carta para ahorrar.

## Partners

Influencers y gente de la comunidad con página pública en `/partners/<nombre>`. Publican videos, blogs y decks desde `/partner`.

- **Invitación:** solo un admin las crea, en `/admin/partners`. El enlace sirve una vez, vence en 14 días y es para un solo correo. Si ya hay cuenta, su dueño debe iniciar sesión; si no, la crea al aceptar.
- **No es un rol:** un comprador, vendedor o admin también puede ser partner. `users.is_partner` se calcula desde la tabla `partners` (migración 009).
- **Videos:** se enlazan desde YouTube, TikTok o Instagram (`src/lib/partners/video.js`); no se suben archivos. Las imágenes van a Firebase Storage.
- **Moderación:** se publica al momento. En `/admin/partners` se oculta una publicación o se desactiva al partner, y el partner no puede revertirlo.
- **Decks:** usan la tabla `decks` con `partner_id`. Los del sitio lo tienen vacío.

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
