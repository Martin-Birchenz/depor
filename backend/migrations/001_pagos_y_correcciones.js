// 001: historial de pagos, idempotencia de Mercado Pago y correcciones de columnas.
// Todos los cambios son ADITIVOS: no borran tablas, columnas ni datos.
// Compatible con MySQL 8.x (producción en Aiven) y MariaDB.

// La versión anterior del código ya creaba mp_processed_payments en ejecución.
const MP_PROCESSED_PAYMENTS_SQL = `
  CREATE TABLE IF NOT EXISTS mp_processed_payments (
    payment_id VARCHAR(100) PRIMARY KEY,
    member_id INT NOT NULL,
    months INT NOT NULL DEFAULT 1,
    amount DECIMAL(10,2) DEFAULT 0,
    processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const MEMBER_PAYMENTS_SQL = `
  CREATE TABLE IF NOT EXISTS member_payments (
    id INT NOT NULL AUTO_INCREMENT,
    member_id INT NOT NULL,
    source ENUM('mercadopago','secretaria','plan_adelantado') NOT NULL,
    external_id VARCHAR(100) DEFAULT NULL,
    months INT NOT NULL DEFAULT 1,
    amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    expected_amount DECIMAL(12,2) DEFAULT NULL,
    payment_method VARCHAR(50) DEFAULT NULL,
    paid_until_before DATE DEFAULT NULL,
    paid_until_after DATE NOT NULL,
    notes VARCHAR(255) DEFAULT NULL,
    created_by INT DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_member_payments_external (source, external_id),
    KEY idx_member_payments_member (member_id, created_at),
    CONSTRAINT fk_member_payments_member FOREIGN KEY (member_id)
      REFERENCES members (idmembers) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

module.exports = {
  name: "001_pagos_y_correcciones",
  MP_PROCESSED_PAYMENTS_SQL,
  MEMBER_PAYMENTS_SQL,

  async up(db, h) {
    // Pagos de Mercado Pago ya acreditados (evita acreditar dos veces) e
    // historial de cobros de cuota social (online y en secretaría).
    await db.query(MP_PROCESSED_PAYMENTS_SQL);
    await db.query(MEMBER_PAYMENTS_SQL);

    // reservations.notes era VARCHAR(45) y los formularios permiten 150-255
    // caracteres: cualquier nota larga hacía fallar la reserva.
    if ((await h.columnLength("reservations", "notes")) < 255) {
      await db.query(
        "ALTER TABLE reservations MODIFY notes VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL",
      );
    }

    // La preinscripción a la colonia pedía DNI del menor y email del tutor
    // pero no había dónde guardarlos.
    if (!(await h.columnExists("camp_registrations", "minor_dni"))) {
      await db.query(
        "ALTER TABLE camp_registrations ADD COLUMN minor_dni VARCHAR(20) DEFAULT NULL",
      );
    }
    if (!(await h.columnExists("camp_registrations", "guardian_email"))) {
      await db.query(
        "ALTER TABLE camp_registrations ADD COLUMN guardian_email VARCHAR(150) DEFAULT NULL",
      );
    }

    // Índices para las consultas más frecuentes (cron de morosos y agendas).
    if (!(await h.indexExists("members", "idx_members_status_paid"))) {
      await db.query(
        "CREATE INDEX idx_members_status_paid ON members (status, paid_until)",
      );
    }
    if (!(await h.indexExists("reservations", "idx_reservations_date"))) {
      await db.query(
        "CREATE INDEX idx_reservations_date ON reservations (reservation_date)",
      );
    }
  },
};
