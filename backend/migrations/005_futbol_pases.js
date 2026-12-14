// 005: pases de fútbol como registro propio (separado del plantel) y datos
// de torneo (división y fechas). Todos los cambios son ADITIVOS.

module.exports = {
  name: "005_futbol_pases",

  async up(db, h) {
    await db.query(`
      CREATE TABLE IF NOT EXISTS football_transfers (
        id INT NOT NULL AUTO_INCREMENT,
        player_id INT NOT NULL,
        type ENUM('fichaje','prestamo_entrante','prestamo_saliente','baja') NOT NULL,
        other_club VARCHAR(120) DEFAULT NULL,
        start_date DATE DEFAULT NULL,
        end_date DATE DEFAULT NULL,
        status ENUM('en_tramite','aprobado','rechazado','finalizado') NOT NULL DEFAULT 'en_tramite',
        notes VARCHAR(255) DEFAULT NULL,
        created_by INT DEFAULT NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_transfers_player (player_id, status),
        CONSTRAINT fk_transfers_player FOREIGN KEY (player_id)
          REFERENCES football_players (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    // Torneo: división a la que apunta la lista y fechas (para avisar si un
    // préstamo vence antes de que termine).
    const tournamentColumns = [
      ["division", "VARCHAR(10) NOT NULL DEFAULT 'todas'"],
      ["start_date", "DATE DEFAULT NULL"],
      ["end_date", "DATE DEFAULT NULL"],
    ];
    for (const [name, definition] of tournamentColumns) {
      if (!(await h.columnExists("football_tournaments", name))) {
        await db.query(
          `ALTER TABLE football_tournaments ADD COLUMN ${name} ${definition}`,
        );
      }
    }

    // Jugadores existentes: se les crea el pase que ya tenían cargado en su
    // ficha (fichado o a préstamo), aprobado, para que sigan disponibles.
    await db.query(`
      INSERT INTO football_transfers (player_id, type, other_club, end_date, status, notes)
      SELECT p.id,
             CASE WHEN p.transfer_type = 'prestamo' THEN 'prestamo_entrante' ELSE 'fichaje' END,
             CASE WHEN p.transfer_type = 'prestamo' THEN p.transfer_club ELSE NULL END,
             CASE WHEN p.transfer_type = 'prestamo' THEN p.loan_until ELSE NULL END,
             'aprobado',
             'Pase cargado desde la ficha anterior del jugador'
      FROM football_players p
      WHERE NOT EXISTS (SELECT 1 FROM football_transfers t WHERE t.player_id = p.id)`);
  },
};
