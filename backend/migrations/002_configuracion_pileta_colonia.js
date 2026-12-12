// 002: configuración editable, cobros genéricos (Mercado Pago o caja),
// pileta libre (abonos e ingresos) y colonia con cupos y pago.
// Todos los cambios son ADITIVOS: no borran tablas, columnas ni datos.
// Compatible con MySQL 8.x (producción en Aiven) y MariaDB.

module.exports = {
  name: "002_configuracion_pileta_colonia",

  async up(db, h) {
    // Configuración del club editable desde el panel (precios, cupos, etc.).
    await db.query(`
      CREATE TABLE IF NOT EXISTS club_settings (
        setting_key VARCHAR(60) PRIMARY KEY,
        value JSON NOT NULL,
        updated_by INT DEFAULT NULL,
        updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    // Cobros de cualquier concepto que no sea la cuota social: abonos de
    // pileta, colonia y (más adelante) señas de turnos o cursos.
    await db.query(`
      CREATE TABLE IF NOT EXISTS charges (
        id INT NOT NULL AUTO_INCREMENT,
        kind ENUM('pool_pass','camp','reservation_deposit','course','other') NOT NULL,
        reference_id INT DEFAULT NULL,
        description VARCHAR(200) NOT NULL,
        amount DECIMAL(12,2) NOT NULL,
        status ENUM('pendiente','pagado','cancelado','vencido') NOT NULL DEFAULT 'pendiente',
        payment_source VARCHAR(30) DEFAULT NULL,
        mp_payment_id VARCHAR(100) DEFAULT NULL,
        amount_paid DECIMAL(12,2) DEFAULT NULL,
        payer_name VARCHAR(150) DEFAULT NULL,
        payer_dni VARCHAR(20) DEFAULT NULL,
        payer_phone VARCHAR(50) DEFAULT NULL,
        payer_email VARCHAR(150) DEFAULT NULL,
        notes VARCHAR(255) DEFAULT NULL,
        created_by INT DEFAULT NULL,
        expires_at DATETIME DEFAULT NULL,
        paid_at DATETIME DEFAULT NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_charges_mp_payment (mp_payment_id),
        KEY idx_charges_kind_ref (kind, reference_id),
        KEY idx_charges_status (status, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    // Abonos de pileta libre. Una entrada diaria es un abono de 1 entrada.
    await db.query(`
      CREATE TABLE IF NOT EXISTS pool_passes (
        id INT NOT NULL AUTO_INCREMENT,
        code VARCHAR(16) NOT NULL,
        pass_type VARCHAR(30) NOT NULL,
        pass_name VARCHAR(80) NOT NULL,
        holder_name VARCHAR(150) NOT NULL,
        holder_dni VARCHAR(20) NOT NULL,
        holder_phone VARCHAR(50) DEFAULT NULL,
        holder_email VARCHAR(150) DEFAULT NULL,
        member_id INT DEFAULT NULL,
        is_member TINYINT(1) NOT NULL DEFAULT 0,
        entries_total INT DEFAULT NULL,
        entries_used INT NOT NULL DEFAULT 0,
        valid_from DATE DEFAULT NULL,
        valid_until DATE DEFAULT NULL,
        price DECIMAL(12,2) NOT NULL DEFAULT 0,
        status ENUM('pendiente_pago','activo','anulado') NOT NULL DEFAULT 'pendiente_pago',
        charge_id INT DEFAULT NULL,
        created_by INT DEFAULT NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_pool_passes_code (code),
        KEY idx_pool_passes_dni (holder_dni),
        KEY idx_pool_passes_status (status, valid_until)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    await db.query(`
      CREATE TABLE IF NOT EXISTS pool_entries (
        id INT NOT NULL AUTO_INCREMENT,
        pass_id INT NOT NULL,
        entry_date DATE NOT NULL,
        entered_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        counted TINYINT(1) NOT NULL DEFAULT 1,
        created_by INT DEFAULT NULL,
        PRIMARY KEY (id),
        KEY idx_pool_entries_date (entry_date),
        KEY idx_pool_entries_pass (pass_id, entry_date),
        CONSTRAINT fk_pool_entries_pass FOREIGN KEY (pass_id)
          REFERENCES pool_passes (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    // Colonia: importe y cobro asociado; nuevo estado "lista_espera" cuando
    // el turno está completo.
    if (!(await h.columnExists("camp_registrations", "amount"))) {
      await db.query(
        "ALTER TABLE camp_registrations ADD COLUMN amount DECIMAL(12,2) DEFAULT NULL",
      );
    }
    if (!(await h.columnExists("camp_registrations", "charge_id"))) {
      await db.query(
        "ALTER TABLE camp_registrations ADD COLUMN charge_id INT DEFAULT NULL",
      );
    }
    await db.query(`
      ALTER TABLE camp_registrations
      MODIFY status ENUM('pendiente','confirmado','baja','lista_espera')
      CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT 'pendiente'`);

    // Rol para el personal de pileta (ingresos y venta de abonos).
    await db.query(
      `INSERT INTO roles (name, description)
       SELECT 'pileta', 'Pileta libre: venta de abonos y control de ingreso'
       FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'pileta')`,
    );
  },
};
