// 004: cursos y escuelitas (inscripciones, cuotas mensuales, asistencia) y
// carnet digital del socio. Todos los cambios son ADITIVOS.

module.exports = {
  name: "004_cursos_carnet",

  async up(db, h) {
    await db.query(`
      CREATE TABLE IF NOT EXISTS courses (
        id INT NOT NULL AUTO_INCREMENT,
        name VARCHAR(120) NOT NULL,
        discipline VARCHAR(60) NOT NULL,
        coach_name VARCHAR(120) DEFAULT NULL,
        description VARCHAR(500) DEFAULT NULL,
        schedule VARCHAR(150) DEFAULT NULL,
        age_range VARCHAR(60) DEFAULT NULL,
        capacity INT NOT NULL DEFAULT 20,
        monthly_fee DECIMAL(12,2) NOT NULL DEFAULT 0,
        member_monthly_fee DECIMAL(12,2) NOT NULL DEFAULT 0,
        is_public TINYINT(1) NOT NULL DEFAULT 1,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    await db.query(`
      CREATE TABLE IF NOT EXISTS course_enrollments (
        id INT NOT NULL AUTO_INCREMENT,
        course_id INT NOT NULL,
        student_name VARCHAR(150) NOT NULL,
        student_dni VARCHAR(20) NOT NULL,
        birth_date DATE DEFAULT NULL,
        guardian_name VARCHAR(150) DEFAULT NULL,
        phone VARCHAR(50) NOT NULL,
        email VARCHAR(150) DEFAULT NULL,
        medical_notes VARCHAR(255) DEFAULT NULL,
        member_id INT DEFAULT NULL,
        status ENUM('activo','lista_espera','baja') NOT NULL DEFAULT 'activo',
        source VARCHAR(10) NOT NULL DEFAULT 'panel',
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_course_student (course_id, student_dni),
        KEY idx_enrollments_dni (student_dni),
        CONSTRAINT fk_enrollments_course FOREIGN KEY (course_id)
          REFERENCES courses (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    // Una cuota por inscripción y por mes ("2027-03").
    await db.query(`
      CREATE TABLE IF NOT EXISTS course_fees (
        id INT NOT NULL AUTO_INCREMENT,
        enrollment_id INT NOT NULL,
        period CHAR(7) NOT NULL,
        amount DECIMAL(12,2) NOT NULL,
        status ENUM('pendiente','pagado','anulado') NOT NULL DEFAULT 'pendiente',
        payment_source VARCHAR(30) DEFAULT NULL,
        charge_id INT DEFAULT NULL,
        paid_at DATETIME DEFAULT NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_fee_period (enrollment_id, period),
        KEY idx_fees_status (status, period),
        CONSTRAINT fk_fees_enrollment FOREIGN KEY (enrollment_id)
          REFERENCES course_enrollments (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    await db.query(`
      CREATE TABLE IF NOT EXISTS course_attendance (
        id INT NOT NULL AUTO_INCREMENT,
        enrollment_id INT NOT NULL,
        class_date DATE NOT NULL,
        present TINYINT(1) NOT NULL DEFAULT 1,
        created_by INT DEFAULT NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_attendance (enrollment_id, class_date),
        CONSTRAINT fk_attendance_enrollment FOREIGN KEY (enrollment_id)
          REFERENCES course_enrollments (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    // Profesor/a: ve y gestiona solo los cursos (inscriptos, asistencia, cobros).
    await db.query(
      `INSERT INTO roles (name, description)
       SELECT 'cursos', 'Cursos y escuelitas: inscriptos, asistencia y cuotas'
       FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'cursos')`,
    );

    // Carnet digital: enlace privado por socio (se puede regenerar).
    if (!(await h.columnExists("members", "card_token"))) {
      await db.query(
        "ALTER TABLE members ADD COLUMN card_token VARCHAR(40) DEFAULT NULL",
      );
    }
    if (!(await h.indexExists("members", "uq_members_card_token"))) {
      await db.query(
        "CREATE UNIQUE INDEX uq_members_card_token ON members (card_token)",
      );
    }
  },
};
