# Registro de cambios

## Fútbol: pases y listas por torneo separados (2026-12-14)

Antes la pestaña "Pases y Listas por Torneo" mezclaba las dos cosas: el tipo
de pase se cambiaba con un desplegable dentro de la lista y se podía anotar
a cualquiera del plantel. Ahora son dos pestañas con una regla clara:
**el pase define si el jugador está disponible, y las listas se arman solo
con jugadores disponibles.**

### Pases (pestaña nueva)
- Cada movimiento queda registrado: fichaje, préstamo desde otro club,
  préstamo a otro club y baja, con club, fechas, estado (en trámite,
  aprobado, rechazado, finalizado) y observaciones.
- Botones Aprobar / Rechazar para los trámites y Finalizar para préstamos
  (cuando un jugador vuelve antes o termina un préstamo).
- Resumen arriba: habilitados, en trámite, prestados, préstamos que vencen
  en 30 días y jugadores sin pase vigente.

### Disponibilidad (la calcula el sistema)
- **Habilitado:** fichaje aprobado, o préstamo desde otro club aprobado y
  vigente.
- **No disponible:** prestado a otro club (hasta que vuelve), baja, préstamo
  vencido, pase en trámite o sin pase.
- El plantel muestra esa columna y se puede filtrar por disponibles.

### Listas por torneo
- El torneo tiene división (Primera, Sub-23 o todas) y fechas.
- **Sumar plantel disponible:** agrega de una vez a todos los habilitados de
  la división que no estén en la lista, hasta el cupo.
- También se puede sumar de a uno; el listado solo ofrece habilitados y
  muestra aparte los que no se pueden anotar y por qué.
- El sistema rechaza: jugadores no habilitados, cupo lleno y camisetas
  repetidas. La camiseta se edita en la misma tabla.
- **Avisos** en cada jugador de la lista: préstamo que vence antes de que
  termine el torneo, seguro social no activo, o si después de anotarlo se
  fue a préstamo o le dieron la baja (no se lo saca solo: decide la
  subcomisión).
- El PDF incluye división, fechas del torneo y el pase de cada jugador.

### Técnico
- Migración `005_futbol_pases` (solo agrega): tabla `football_transfers` y
  columnas `division`, `start_date`, `end_date` en `football_tournaments`.
  A cada jugador existente se le crea el pase que ya tenía en su ficha
  (fichado o a préstamo, aprobado), así nadie pierde la habilitación.
- Validación con Zod en todas las rutas de fútbol; control de DNI repetido.
- Tests: `test/football.test.js` (3 escenarios) y un test unitario de la
  regla de habilitación.


## Pileta como sección única (2026-12-12)

Colonia, cursos de natación y pileta libre son parte de la pileta: ahora
están agrupados así en la web y en el panel.

### Web pública
- Un solo ítem **Pileta** en el menú (antes había Colonia, Pileta y Cursos).
- Página con portada (foto de la pileta, temporada y horario) y tres
  pestañas con dirección propia: `/pileta/colonia`, `/pileta/cursos` y
  `/pileta/libre`. En el celular las tres entran en pantalla.
- Las direcciones viejas (`/colonia`, `/cursos`) redirigen a la nueva
  sección conservando los datos de vuelta de Mercado Pago.
- Las tarjetas de deportes (Inicio y Deportes) ahora llevan a Pileta o a
  Turnos.
- Ajustes visuales: sin línea de temporada repetida y recuadro de colonia
  sin espacio vacío.

### Panel
- Un solo ítem **Pileta** con tres secciones: Colonia de verano, Cursos de
  natación y Pileta libre (antes eran tres ítems separados).
- El rol `pileta` gestiona las tres (incluye inscribir en colonia como
  confirmado y gestionar cursos); el rol `cursos` (profesores) ve solo
  Cursos. Administración y secretaría, todo.
- Corrección: los usuarios `pileta` y `cursos` podían quedar en un bucle de
  redirecciones al entrar a una página sin permiso.
- Los cursos se cargan como "Natación" por defecto ("Tipo de curso").

## Funcionamiento sin Mercado Pago (2026-12-12)

Mientras el club no tenga la cuenta de Mercado Pago (sin
`MERCADO_PAGO_ACCESS_TOKEN` en el servidor), el sistema funciona completo y
todo se cobra en el club:
- La web no muestra botones de pago online (cuota, abonos, colonia, cursos).
- La seña de turnos no se pide aunque esté configurada: el turno queda
  confirmado y se paga en el club.
- Configuración muestra un aviso. Al cargar las credenciales, los pagos
  online se activan solos, sin tocar código.

## Bloque 4 — Cursos y escuelitas, carnet digital (2026-12-12)

Verificado con `npm test` (12 pruebas) y `npm run test:db` (30 pruebas) contra
MariaDB local, y recorriendo las pantallas en el navegador.

### Cursos y escuelitas (nuevo: página Cursos y panel Cursos, rol `cursos`)
- Cualquier actividad: natación, tenis, escuelita de fútbol, patín, gimnasia.
  Cada curso tiene profesor, horario, edades, cupo y cuota (socio/no socio).
- Inscripción online o desde el panel. Con el cupo lleno queda en lista de
  espera. Precio de socio verificado por DNI de quien cursa o del adulto.
- **Cuotas mensuales automáticas**: el día 1 de cada mes (también con un
  botón). Nunca se duplican. Al inscribirse se genera la del mes en curso.
- Pago online con Mercado Pago (la primera cuota al inscribirse, y las
  siguientes desde la web con el DNI) o cobro en el club.
- Panel: inscriptos con estado de la cuota del mes y cuotas atrasadas,
  pasar de lista de espera a activo (controla cupo), bajas (anula cuotas
  futuras), asistencia por clase y resumen de cobranza del mes.
- Los grupos de tenis existentes siguen funcionando igual. Se pueden pasar a
  cursos cuando el club lo decida.

### Carnet digital del socio
- En Socios > **Carnet**: un enlace privado por socio para copiar o enviar
  por WhatsApp. Se puede regenerar (el anterior deja de funcionar).
- Muestra foto, número, categoría, grupo familiar y si la cuota está al día
  en ese momento; no muestra DNI ni datos de contacto. Su QR lleva al mismo
  enlace, así en la puerta se verifica el estado real.

### Para desplegar
1. Backup y `npm run migrate` (aplica la 004: tablas `courses`,
   `course_enrollments`, `course_fees`, `course_attendance`; columna
   `members.card_token`; rol `cursos`).
2. Crear usuarios con rol `cursos` para los profesores.

## Bloque 3 — Turnero online (2026-12-12)

Verificado con `npm test` (12 pruebas) y `npm run test:db` (25 pruebas) contra
MariaDB local, y recorriendo la reserva pública y la grilla del panel.

### Reserva desde la web (página Turnos)
- Fútbol 5, tenis, pádel y pelota paleta: se elige disciplina y día, se ven
  los horarios libres de cada cancha y se reserva con DNI, nombre y teléfono.
- **Precio de socio automático** por DNI (titular o familiar al día) usando el
  descuento cargado en cada cancha.
- **Seña opcional** (Configuración > Turnos, 0% por defecto): con seña el
  horario queda retenido unos minutos mientras se paga por Mercado Pago; si
  no se paga, se libera solo. Si alguien paga tarde y el horario ya lo tomó
  otra persona, no se pisa: la reserva queda marcada para devolver o
  reprogramar.
- Sin seña la reserva queda confirmada y se paga en el club.
- La web nunca muestra quién reservó.
- **Apagada por defecto**: se activa en Configuración > Turnos de canchas.

### Grilla en el panel (nuevo: Turnero)
- Una grilla por día con todas las canchas de la disciplina: libre, ocupado,
  esperando seña, jugado, sin cobrar, online o fijo.
- Reservar tocando un horario libre, con precio de socio por DNI.
- **Turnos fijos semanales** (4 a 26 semanas): las fechas ocupadas se
  saltean y se informan; se pueden cancelar "esta y las siguientes".
- Marcar cobrado o jugado, y cancelar.
- Cada encargado ve solo su disciplina (fútbol 5 lo gestiona el rol
  `futbol`); secretaría y administración, todas.
- Las pantallas de cada disciplina siguen funcionando como antes.

### Configuración nueva (Turnos de canchas)
- Reserva online sí/no, seña %, horas para cancelar, días de anticipación,
  anticipación mínima, minutos para pagar la seña, y por disciplina: online
  sí/no, duración del turno, apertura y cierre.

### Para desplegar
1. Backup y `npm run migrate` (aplica la 003: `reservations.user_id` admite
   vacío para reservas web; estado `pendiente_pago`; columnas `client_dni`,
   `source`, `deposit_amount`, `charge_id`, `series_id`).
2. Revisar tarifas de cada cancha (las que tienen $0 no se ofrecen online).
3. Activar la reserva online en Configuración cuando el club esté listo.

## Bloque 2 — Temporada de verano: pileta libre, colonia y configuración (2026-12-12)

Verificado con `npm test` (11 pruebas) y `npm run test:db` (18 pruebas) contra
MariaDB local con la estructura de producción, y recorriendo las pantallas en
el navegador.

### Configuración desde el panel (nuevo: Configuración)
- Cuota social, pileta (temporada, horario, abonos y precios), colonia (fechas,
  edades, precios, cupos por turno) y reglas de turnos (seña %, horas de
  cancelación). Antes la cuota era una variable del servidor.
- Los precios iniciales de pileta y colonia son **de ejemplo**. Hasta que se
  active "Precios confirmados", la web los muestra como "a confirmar" y no se
  vende online. La venta en ventanilla funciona igual.

### Pileta libre (nuevo: Pileta, rol `pileta`)
- Abonos configurables: entrada diaria, pack de 10, mensual y temporada.
- **Precio de socio automático por DNI**: titular o integrante de un grupo
  familiar con la cuota al día. Al socio con cuota vencida se le avisa.
- Compra online con Mercado Pago: el abono se activa al acreditarse el pago y
  la persona recibe un código con QR. Si no paga en 24 h, se anula solo.
- Ventanilla: venta cobrada en el momento (efectivo, transferencia, débito,
  crédito, QR de Mercado Pago).
- Control de ingreso con lector de QR o DNI: descuenta entradas, el reingreso
  del mismo día no descuenta, muestra la foto si es socio.
- Resumen del día: personas que ingresaron y caja por medio de pago.

### Colonia
- Cupo por turno: con el turno completo la inscripción queda en **lista de
  espera**.
- Precio de socio verificado por DNI del chico o del adulto (antes alcanzaba
  con tildar "soy socio"). Control de edad.
- Pago online opcional: al acreditarse, la vacante queda confirmada.
- Panel: ocupación por turno, estado de pago y botón "Registrar pago" (no
  permite cobrar dos veces).
- Las inscripciones hechas desde el panel quedan confirmadas, como antes.

### Cobros genéricos
- Tabla `charges` y un único flujo de Mercado Pago para todo lo que no es
  cuota social (pileta, colonia; preparado para señas y cursos). Idempotente:
  el mismo pago nunca se aplica dos veces.
- Listado para conciliar: `GET /api/payments/charges`.

### Para desplegar
1. Backup de la base.
2. `npm run migrate` (aplica la 002: tablas `club_settings`, `charges`,
   `pool_passes`, `pool_entries`; columnas `amount` y `charge_id` en
   `camp_registrations`; estado `lista_espera`; rol `pileta`).
3. Crear el usuario del personal de pileta con el rol `pileta`.
4. En el panel > Configuración: cargar precios reales y activar
   "Precios confirmados".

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
