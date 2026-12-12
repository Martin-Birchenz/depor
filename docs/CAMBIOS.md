# Registro de cambios

## Bloque 1 — Seguridad, Mercado Pago y errores críticos (2026-12-12)

Cada punto se verificó con pruebas automáticas (`npm test` y `npm run test:db`)
contra una base MySQL/MariaDB local con la estructura de producción.

### Mercado Pago
- **Doble acreditación corregida.** El webhook y el retorno del checkout podían
  procesar el mismo pago a la vez. Reproducido con el código anterior: un pago
  de 1 mes extendió la cuota 2 meses. Ahora la acreditación es atómica
  (transacción + bloqueo de fila) y se acredita una sola vez.
- **Webhook confiable.** Antes respondía 200 antes de procesar: si algo fallaba,
  el pago quedaba sin acreditar para siempre. Ahora responde 500 y Mercado Pago
  reintenta. Valida la firma `x-signature` si se configura
  `MERCADO_PAGO_WEBHOOK_SECRET`.
- **Retorno del checkout.** El parámetro propio `status=success` se pisaba con
  el de Mercado Pago. Ahora se usa `?mp=retorno` y se leen `collection_status`
  y `payment_id`.
- **Validaciones.** Solo se aceptan 1, 3, 6, 12 o 24 meses (antes cualquier
  número, incluso decimales). Se controla moneda y se registra si el importe
  no coincide con el esperado. La preferencia vence a las 48 h.
- **Grupo familiar.** Una fila vacía de integrante ya no suma una cuota extra.
- **Historial de pagos** (`member_payments`): cada cobro (online, secretaría o
  plan adelantado) queda registrado con importe, meses, vencimiento anterior y
  nuevo, y quién lo cargó.
- **Panel:** botón **$ Pagos** en Socios para cobrar en secretaría, ver el
  historial y acreditar un pago de Mercado Pago por número de operación.
- Fechas: 31/01 + 1 mes ahora da 28/02 (antes 03/03).

### Seguridad
- **Alta pública de socios:** se podía enviar estado "al día", categoría
  honoraria, vencimiento 2099 y número de socio. Ahora el formulario público
  solo crea solicitudes "deudor" sin vencimiento. Tampoco se regala un mes.
- **Consulta pública de cuota:** devolvía nombre completo y DNI de cualquier
  socio probando números. Ahora muestra nombre, inicial del apellido y los
  últimos 3 dígitos del DNI, con límite de consultas.
- **Login:** límite de 10 intentos cada 15 minutos por IP; mismo mensaje para
  usuario inactivo o clave incorrecta.
- **Subida de fotos:** solo JPG/PNG/WEBP, límite por IP, sin exponer errores
  internos; se eliminó la ruta duplicada `/api/photo`.
- **Permisos:** el dashboard (con datos personales) ya no lo ve cualquier rol;
  desde un módulo ya no se pueden cancelar reservas de otra disciplina.
- Sin clave JWT por defecto; los errores 500 no exponen detalles internos;
  cabeceras de seguridad; los correos masivos escapan HTML.
- SSL de la base: con `DB_SSL_CA` se verifica el certificado de Aiven.

### Errores que bloqueaban funciones
- El rol **juveniles** recibía "acceso denegado" en su propio módulo.
- **Nadie podía crear usuarios** (se exigía un rol inexistente).
- **Reservas con notas** de más de 45 caracteres fallaban (columna corta).
- **Salón:** el choque de jornadas se detectaba buscando palabras en las notas.
- **Reservas simultáneas** del mismo horario podían duplicarse.
- **Buffet de pelota paleta:** los precios llegaban del navegador.
- **Colonia:** la preinscripción se guardaba "confirmada" aunque la web decía
  "pendiente"; el DNI del menor y el email del tutor se perdían.
- Filtro de instalaciones por deporte que no se aplicaba.
- La conexión de correo ignoraba `EMAIL_SECURE`.

### Web pública
- Turnos: ya no muestra canchas sin precio ni el salón como "por hora"; si la
  API falla avisa en vez de mostrar precios inventados.
- WhatsApp: el número se configura con `VITE_WHATSAPP_NUMBER` (antes había un
  número de relleno en cuatro pantallas). Sin número, los botones se ocultan.
- El panel se carga aparte: el JavaScript inicial de la web pasó de 1.056 KB
  a 458 KB.

### Pasos para desplegar
1. Backup de la base (`mysqldump`).
2. `cd backend && npm run migrate` apuntando a producción (o
   `RUN_MIGRATIONS_ON_START=true` en Render).
3. Variables nuevas en Render: `BACKEND_URL`, `MERCADO_PAGO_WEBHOOK_SECRET`,
   opcionales `DB_SSL_CA`, `ALLOWED_ORIGIN_REGEX`.
4. Variable nueva en Vercel: `VITE_WHATSAPP_NUMBER`.
5. Configurar el webhook en Mercado Pago (ver README).
