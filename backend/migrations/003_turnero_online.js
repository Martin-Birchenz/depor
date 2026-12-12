// 003: turnero online. Reservas hechas desde la web (sin usuario del panel),
// con DNI, origen, seña y un estado de "pendiente de pago" mientras se paga la
// seña. Todos los cambios son ADITIVOS (amplían o agregan; no borran datos).

module.exports = {
  name: "003_turnero_online",

  async up(db, h) {
    // Una reserva hecha desde la web no tiene usuario del panel.
    await db.query("ALTER TABLE reservations MODIFY user_id INT NULL");

    await db.query(`
      ALTER TABLE reservations
      MODIFY status ENUM('confirmada','cancelada','completada','pendiente_pago')
      CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT 'confirmada'`);

    const columns = [
      ["client_dni", "VARCHAR(20) DEFAULT NULL"],
      ["source", "VARCHAR(10) NOT NULL DEFAULT 'panel'"],
      ["deposit_amount", "DECIMAL(12,2) DEFAULT NULL"],
      ["charge_id", "INT DEFAULT NULL"],
      ["series_id", "VARCHAR(36) DEFAULT NULL"],
    ];
    for (const [name, definition] of columns) {
      if (!(await h.columnExists("reservations", name))) {
        await db.query(
          `ALTER TABLE reservations ADD COLUMN ${name} ${definition}`,
        );
      }
    }
    if (!(await h.indexExists("reservations", "idx_reservations_series"))) {
      await db.query(
        "CREATE INDEX idx_reservations_series ON reservations (series_id)",
      );
    }
  },
};
