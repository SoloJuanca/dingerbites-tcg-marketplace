# Activar Openpay

El código ya está listo. Falta la cuenta y estas variables de entorno (en Vercel: **Settings → Environment Variables**).

| Variable | Valor |
| --- | --- |
| `OPENPAY_MERCHANT_ID` | Id del comercio, en el panel de Openpay |
| `OPENPAY_PRIVATE_KEY` | Llave privada (`sk_...`) |
| `OPENPAY_PRODUCTION` | `false` con las llaves de prueba, `true` con las reales |
| `OPENPAY_WEBHOOK_USER` y `OPENPAY_WEBHOOK_PASSWORD` | Un usuario y una contraseña que tú inventas |
| `PAYOUT_PROVIDER` | `openpay` para que los pagos salgan solos; `manual` para enviarlos tú |
| `NEXT_PUBLIC_APP_URL` | Dirección pública del sitio, sin diagonal al final |
| `CRON_SECRET` | Ya lo usa el catálogo. También protege la tarea diaria de pagos |

Antes de publicar el código, aplica la migración con `npm run db:migrate`.

## 1. Probar sin dinero real

1. Crea la cuenta de pruebas en <https://sandbox-dashboard.openpay.mx> y copia sus llaves.
2. En el panel agrega un webhook con la dirección `https://TU-SITIO/api/webhooks/openpay` y el usuario y la contraseña que inventaste. Marca los eventos de cargos, contracargos y pagos (payouts).
3. Openpay manda un código de verificación. Aparece en los registros del sitio (en Vercel: **Logs**) como `Openpay webhook verification code`. Escríbelo en el panel.
4. Haz una compra con tarjeta y otra por SPEI, márcalas como enviadas y confirma la entrega.
5. En `/admin/payouts`, antes de confirmar la entrega, pon los días de espera en 0. Después usa **Pagar ahora** y revisa que el pago aparezca en Openpay. Al final regresa los días de espera a 3.

## 2. Preguntar a Openpay antes de usar dinero real

- Si tu cuenta puede enviar pagos a CLABEs de terceros (payouts) y cuánto cuesta cada uno.
- Cuántos días tarda en estar disponible lo cobrado con tarjeta. Si no hay saldo, el pago espera y se intenta cada día.
- Si permiten cobrar por cuenta de otros vendedores.

Si no habilitan los payouts, deja `PAYOUT_PROVIDER=manual`: lo demás funciona igual.

## Casos que necesitan a una persona

Aparecen en `/admin/payouts` y llegan como notificación.

- **Reembolso de una compra pagada por SPEI.** Se transfiere a mano.
- **Pago o reembolso sin confirmar.** Openpay no respondió con claridad. Búscalo en su panel antes de reintentar.
- **Contracargo.** El pago al vendedor se detiene. Si ya se le había pagado, cancela el paquete desde el pedido y quedará con saldo negativo, que se descuenta de sus próximas ventas.
