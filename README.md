# Club Deportivo Nogoyá — Plataforma Integral de Gestión

Sistema web moderno y centralizado para la administración integral y presencia digital del **Club Deportivo Nogoyá** (Barrio Lourdes, fundado en 1944).

La plataforma combina un portal público institucional con un centro de control operativo (panel de administración) con roles granulares para la gestión de socios, inscripciones, disciplinas deportivas, cantina y tienda oficial.

---

## Arquitectura y Tecnologías

El proyecto está diseñado bajo una arquitectura desacoplada cliente-servidor:

* **Frontend:** [React](https://react.dev/) + [Vite](https://vitejs.dev/) + [Bootstrap 5](https://getbootstrap.com/)
  * Desplegado en **Vercel**.
  * Totalmente responsivo para dispositivos móviles (menú colapsable, tablas adaptables y grilla optimizada).
  * Enrutamiento protegido por roles con `react-router-dom`.
* **Backend:** [Node.js](https://nodejs.org/) + [Express](https://expressjs.com/)
  * Desplegado en **Render**.
  * Autenticación segura mediante JSON Web Tokens (**JWT**).
  * Control de acceso basado en roles (RBAC) y validación de esquemas con **Zod**.
  * Gestión de políticas de CORS para comunicación en la nube.
* **Base de Datos:** [MySQL](https://www.mysql.com/)
  * Instancia administrada en alta disponibilidad en **Aiven Cloud**.
  * Modelo relacional con soporte para variantes de productos, comandas y registros históricos.

---

## Módulos del Sistema

### 1. Portal Público
* **Portada y Hero:** Presentación institucional con diseño responsivo albinegro.
* **Historia del Club:** Raíces y fotos históricas desde 1944.
* **Disciplinas Deportivas:** Fútbol, Tenis, Pádel, Pelota Paleta, Natación, Colonia y Fútbol 5.
* **Tienda Oficial de Indumentaria:** Catálogo en tiempo real de casacas, chombas, shorts y accesorios con precios para socios y no socios.
* **Solicitud de Asociación:** Formulario directo para nuevos socios.
* **Preguntas Frecuentes:** Información sobre reservas, horarios y secretaría.

### 2. Panel de Administración
* **Centro de Control (Dashboard):** Métricas clave en tiempo real: relación de cobranza de socios, cupos de colonia, facturación de cantina del día y variantes con stock crítico.
* **Padrón de Socios:** Control de estados (al día, deudores, inactivos), altas y datos de contacto.
* **Colonia de Vacaciones y Pileta:** Preinscripciones, fichas médicas entregadas y distribución de cupos (mañana/tarde).
* **Gestión de Canchas y Reservas:** Módulos independientes para Tenis, Pádel, Pelota Paleta y Salón de Eventos / Quinchos.
* **Cantina del Club:** TPV de mostrador, apertura y cierre de caja, comandas por turnos y cobro por Efectivo, Transferencia o Débito.
* **Tienda y Stock:** Gestión de catálogo, variantes por talle y alerta de inventario bajo.
* **Fútbol Infantil / Juveniles:** Padrón de jugadores y categorías formativas.

---

## Roles y Permisos

| Rol | Identificador | Ámbito de Acceso |
| :--- | :---: | :--- |
| **Administración General** | `admin` | Acceso irrestricto a todas las métricas, configuraciones y módulos del club. |
| **Secretaría** | `secretaria` | Supervisión general del club, padrón de socios, colonia y turnos. |
| **Fútbol** | `futbol` | Plantel, seguro, torneos, gastos y cantina. |
| **Juveniles** | `juveniles` | Fútbol infantil: categorías y jugadores. |
| **Pileta** | `pileta` | Pileta libre: venta de abonos y control de ingreso. |
| **Cursos** | `cursos` | Cursos y escuelitas: inscriptos, cuotas y asistencia. |
| **Tienda** | `tienda` | Gestión de indumentaria, talles y stock. |
| **Disciplinas** | `tenis`, `padel`, `pelota_paleta`, `salon` | Control de canchas, turnos y reservas de la disciplina específica. |

---

## Instalación y Entorno Local

### Requisitos previos
* Node.js v18+ instalado.
* MySQL Server (local o remoto).

### 1. Clonar el repositorio
```bash
git clone https://github.com/Martin-Birchenz/depor.git
cd depor
```

### 2. Backend
```bash
cd backend
npm install
cp .env.example .env   # completar los valores (ver comentarios en el archivo)
npm run migrate        # aplica las migraciones pendientes (todas son aditivas)
npm run dev
```

### 3. Frontend
```bash
cd frontend
npm install
# .env.local
# VITE_API_URL=http://localhost:3000/api
# VITE_WHATSAPP_NUMBER=5493435XXXXXX
npm run dev
```

### 4. Pruebas
```bash
cd backend
npm test        # pruebas unitarias (no necesitan base de datos)
npm run test:db # integración: SOLO contra una base de PRUEBA con usuarios t-*@test.local
```

---

## Migraciones de base de datos

Las migraciones están en `backend/migrations/` y se registran en la tabla
`schema_migrations`. Son aditivas (crean tablas, agregan columnas o índices y
amplían columnas); ninguna borra datos.

* `npm run migrate:status` muestra las pendientes.
* `npm run migrate` las aplica.
* Con `RUN_MIGRATIONS_ON_START=true` se aplican solas al iniciar el servidor.

Antes de correrlas en producción conviene hacer un backup (`mysqldump`).

## Mercado Pago

1. En *Tus integraciones* > tu aplicación > **Webhooks**, configurar la URL
   `https://TU-BACKEND/api/payments/webhook` con el evento **Pagos**.
2. Copiar la **clave secreta** a `MERCADO_PAGO_WEBHOOK_SECRET`.
3. `BACKEND_URL` debe ser https para que cada preferencia incluya la URL de aviso.
4. Si un socio pagó y no se acreditó, en *Socios* > **$ Pagos** se puede
   ingresar el número de operación para verificarlo y acreditarlo (nunca dos veces).
