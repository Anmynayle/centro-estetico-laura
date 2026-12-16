const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const bodyParser = require('body-parser');
const session = require('express-session');
const PDFDocument = require('pdfkit');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const PASSWORD = process.env.APP_PASSWORD || 'laura2026';

app.use(cors());
app.use(bodyParser.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: 'centro-estetico-laura-secret-2026',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
}));

function requireAuth(req, res, next) {
  if (req.session.loggedIn || req.session.therapistId) return next();
  res.status(401).json({ error: 'No autorizado' });
}

function requireAdmin(req, res, next) {
  if (req.session.loggedIn) return next();
  res.status(401).json({ error: 'Solo administradora' });
}

const fs = require('fs');

const dbPath = process.env.DATABASE_PATH || path.join(__dirname, 'database.db');
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  // Productos / Inventario
  db.run(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    precio_venta REAL DEFAULT 0,
    cantidad INTEGER DEFAULT 0,
    descripcion TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS product_incomes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER,
    cantidad INTEGER,
    fecha TEXT,
    notas TEXT,
    FOREIGN KEY(product_id) REFERENCES products(id)
  )`);

  // Tratamientos (agregamos ganancia)
  db.run(`CREATE TABLE IF NOT EXISTS treatments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    precio REAL DEFAULT 0,
    sesiones INTEGER DEFAULT 10,
    ganancia_por_sesion REAL DEFAULT 0,
    pago_masajista REAL DEFAULT 0,
    activo INTEGER DEFAULT 1,
    descripcion TEXT
  )`);

  db.run(`ALTER TABLE treatments ADD COLUMN pago_masajista REAL DEFAULT 0`, () => {});
  db.run(`ALTER TABLE treatments ADD COLUMN activo INTEGER DEFAULT 1`, () => {});

  // Pacientes
  db.run(`CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    apellido TEXT,
    fecha TEXT,
    direccion TEXT,
    cedula TEXT,
    sexo TEXT,
    telefono TEXT,
    estatura TEXT,
    peso TEXT,
    tipo_sangre TEXT,
    edad INTEGER,
    operaciones INTEGER DEFAULT 0,
    cardiacas INTEGER DEFAULT 0, hematologicas INTEGER DEFAULT 0, tabaco INTEGER DEFAULT 0,
    renales INTEGER DEFAULT 0, neurologicas INTEGER DEFAULT 0, alcohol INTEGER DEFAULT 0,
    circulacion INTEGER DEFAULT 0, presion INTEGER DEFAULT 0, drogas INTEGER DEFAULT 0,
    pulmonares INTEGER DEFAULT 0, piel INTEGER DEFAULT 0, biopolimeros INTEGER DEFAULT 0,
    digestivas INTEGER DEFAULT 0, convulsiones INTEGER DEFAULT 0, hepatitis INTEGER DEFAULT 0,
    endocrinas INTEGER DEFAULT 0, marcapaso INTEGER DEFAULT 0,
    quemadores INTEGER DEFAULT 0, fuma INTEGER DEFAULT 0,
    medidas TEXT,
    diagnostico TEXT,
    consentimiento INTEGER DEFAULT 0,
    nombre_firma TEXT,
    foto TEXT,
    proxima_cita TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`ALTER TABLE patients ADD COLUMN quemadores INTEGER DEFAULT 0`, () => {});
  db.run(`ALTER TABLE patients ADD COLUMN fuma INTEGER DEFAULT 0`, () => {});
  db.run(`ALTER TABLE patients ADD COLUMN nombre_firma TEXT`, () => {});

  // Múltiples tratamientos por paciente
  db.run(`CREATE TABLE IF NOT EXISTS patient_treatments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER,
    treatment_id INTEGER,
    nombre TEXT,
    precio REAL,
    sesiones INTEGER,
    ganancia_por_sesion REAL,
    FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
  )`);

  // Sesiones (ahora ligadas a patient_treatment o generales)
  db.run(`CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER,
    patient_treatment_id INTEGER,
    numero INTEGER,
    fecha TEXT,
    notas TEXT,
    es_extra INTEGER DEFAULT 0,
    monto_extra REAL DEFAULT 0,
    FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
  )`);

  // Productos vendidos al paciente
  db.run(`CREATE TABLE IF NOT EXISTS patient_products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER,
    product_id INTEGER,
    nombre TEXT,
    cantidad INTEGER,
    precio_unitario REAL,
    fecha TEXT,
    FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
  )`);

  // Terapeutas
  db.run(`CREATE TABLE IF NOT EXISTS therapists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    usuario TEXT UNIQUE,
    pin TEXT,
    activo INTEGER DEFAULT 1
  )`);

  db.run(`ALTER TABLE therapists ADD COLUMN usuario TEXT`, () => {});

  // Atenciones diarias
  db.run(`CREATE TABLE IF NOT EXISTS daily_attentions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha TEXT,
    therapist_id INTEGER,
    patient_id INTEGER,
    treatment_id INTEGER,
    monto REAL,
    paciente_nombre TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`ALTER TABLE daily_attentions ADD COLUMN paciente_nombre TEXT`, () => {});

  // Pagos
  db.run(`CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER,
    monto REAL NOT NULL,
    fecha TEXT,
    notas TEXT,
    FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
  )`);
});

// Auth
app.post('/api/login', (req, res) => {
  if (req.body.password === PASSWORD) {
    req.session.loggedIn = true;
    res.json({ ok: true });
  } else res.status(401).json({ error: 'Contraseña incorrecta' });
});
app.post('/api/logout', (req, res) => { req.session.destroy(); res.json({ ok: true }); });
app.post('/api/login-therapist', (req, res) => {
  const { usuario, pin } = req.body;
  db.get(`SELECT * FROM therapists WHERE usuario = ? AND pin = ? AND activo = 1`, [usuario, pin], (err, therapist) => {
    if (err || !therapist) return res.status(401).json({ error: 'Usuario o PIN incorrecto' });
    req.session.therapistId = therapist.id;
    req.session.therapistName = therapist.nombre;
    req.session.loggedIn = false;
    res.json({ ok: true, name: therapist.nombre, id: therapist.id });
  });
});

app.get('/api/me', (req, res) => {
  if (req.session.loggedIn) return res.json({ role: 'admin' });
  if (req.session.therapistId) return res.json({ role: 'therapist', id: req.session.therapistId, name: req.session.therapistName });
  res.json({ role: null });
});

// ========== PRODUCTOS ==========
app.get('/api/products', requireAuth, (req, res) => {
  db.all(`SELECT * FROM products ORDER BY nombre`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/products', requireAuth, (req, res) => {
  const { nombre, precio_venta, cantidad, descripcion } = req.body;
  db.run(`INSERT INTO products (nombre, precio_venta, cantidad, descripcion) VALUES (?,?,?,?)`,
    [nombre, precio_venta || 0, cantidad || 0, descripcion || ''],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});

app.post('/api/products/:id/income', requireAuth, (req, res) => {
  const { cantidad, fecha, notas } = req.body;
  db.run(`INSERT INTO product_incomes (product_id, cantidad, fecha, notas) VALUES (?,?,?,?)`,
    [req.params.id, cantidad, fecha, notas || ''],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      db.run(`UPDATE products SET cantidad = cantidad + ? WHERE id = ?`, [cantidad, req.params.id]);
      res.json({ id: this.lastID });
    });
});

app.delete('/api/products/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM products WHERE id=?`, [req.params.id], err => res.json({ ok: true }));
});

// ========== TRATAMIENTOS ==========
app.get('/api/treatments', requireAuth, (req, res) => {
  db.all(`SELECT * FROM treatments ORDER BY nombre`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/treatments', requireAuth, (req, res) => {
  const { nombre, precio, sesiones, ganancia_por_sesion, pago_masajista, descripcion } = req.body;
  db.run(`INSERT INTO treatments (nombre, precio, sesiones, ganancia_por_sesion, pago_masajista, descripcion) VALUES (?,?,?,?,?,?)`,
    [nombre, precio || 0, sesiones || 10, ganancia_por_sesion || 0, pago_masajista || 0, descripcion || ''],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});

app.put('/api/treatments/:id', requireAuth, (req, res) => {
  const { nombre, precio, sesiones, ganancia_por_sesion, pago_masajista, descripcion } = req.body;
  db.run(`UPDATE treatments SET nombre=?, precio=?, sesiones=?, ganancia_por_sesion=?, pago_masajista=?, descripcion=? WHERE id=?`,
    [nombre, precio, sesiones, ganancia_por_sesion, pago_masajista, descripcion, req.params.id],
    err => res.json({ ok: true }));
});

app.get('/api/treatments/:id/check', requireAuth, (req, res) => {
  db.get(`SELECT COUNT(*) as count FROM patient_treatments WHERE treatment_id = ?`, [req.params.id], (err, row) => {
    res.json({ assigned: row ? row.count : 0 });
  });
});

app.delete('/api/treatments/:id', requireAuth, (req, res) => {
  db.get(`SELECT COUNT(*) as count FROM patient_treatments WHERE treatment_id = ?`, [req.params.id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (row && row.count > 0) {
      return res.status(400).json({ 
        error: 'No se puede eliminar: este tratamiento ya está asignado a uno o más clientes. Puedes inactivarlo.' 
      });
    }
    db.run(`DELETE FROM treatments WHERE id=?`, [req.params.id], err2 => {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ ok: true });
    });
  });
});

// ========== PACIENTES ==========
app.get('/api/patients', requireAuth, (req, res) => {
  const q = (req.query.q || '').trim();
  const sql = q
    ? `SELECT id, nombre, apellido, telefono, foto, proxima_cita FROM patients WHERE nombre LIKE ? OR apellido LIKE ? OR cedula LIKE ? OR telefono LIKE ? ORDER BY nombre`
    : `SELECT id, nombre, apellido, telefono, foto, proxima_cita FROM patients ORDER BY nombre`;
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`] : [];

  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const promises = rows.map(p => new Promise(resolve => {
      db.get(`SELECT COUNT(*) as count FROM sessions WHERE patient_id = ? AND es_extra = 0`, [p.id], (e, s) => {
        db.get(`SELECT COALESCE(SUM(precio),0) as total_tratamientos FROM patient_treatments WHERE patient_id = ?`, [p.id], (e2, t) => {
          db.get(`SELECT COALESCE(SUM(cantidad * precio_unitario),0) as total_productos FROM patient_products WHERE patient_id = ?`, [p.id], (e3, pr) => {
            db.get(`SELECT COALESCE(SUM(monto_extra),0) as total_extras FROM sessions WHERE patient_id = ? AND es_extra = 1`, [p.id], (e4, ex) => {
              db.get(`SELECT COALESCE(SUM(monto),0) as pagado FROM payments WHERE patient_id = ?`, [p.id], (e5, pay) => {
                p.sesiones_realizadas = s ? s.count : 0;
                p.total_cuenta = (t?.total_tratamientos || 0) + (pr?.total_productos || 0) + (ex?.total_extras || 0);
                p.pagado = pay ? pay.pagado : 0;
                p.falta_pagar = p.total_cuenta - p.pagado;
                resolve(p);
              });
            });
          });
        });
      });
    }));
    Promise.all(promises).then(() => res.json(rows));
  });
});

app.get('/api/patients/:id', requireAuth, (req, res) => {
  db.get(`SELECT * FROM patients WHERE id = ?`, [req.params.id], (err, patient) => {
    if (err || !patient) return res.status(404).json({ error: 'No encontrado' });
    patient.medidas = patient.medidas ? JSON.parse(patient.medidas) : {};

    db.all(`SELECT * FROM patient_treatments WHERE patient_id = ?`, [req.params.id], (e1, treatments) => {
      db.all(`SELECT s.*, pt.nombre as tratamiento_nombre 
              FROM sessions s 
              LEFT JOIN patient_treatments pt ON s.patient_treatment_id = pt.id 
              WHERE s.patient_id = ? 
              ORDER BY s.fecha`, [req.params.id], (e2, sessions) => {
        db.all(`SELECT * FROM patient_products WHERE patient_id = ?`, [req.params.id], (e3, products) => {
          db.all(`SELECT * FROM payments WHERE patient_id = ? ORDER BY fecha DESC`, [req.params.id], (e4, payments) => {
            patient.treatments = treatments || [];
            patient.sessions = sessions || [];
            patient.products = products || [];
            patient.payments = payments || [];

            const totalTrat = treatments.reduce((s, t) => s + (t.precio || 0), 0);
            const totalProd = products.reduce((s, p) => s + (p.cantidad * p.precio_unitario), 0);
            const totalExtra = sessions.filter(s => s.es_extra).reduce((s, se) => s + (se.monto_extra || 0), 0);
            patient.total_cuenta = totalTrat + totalProd + totalExtra;
            patient.pagado = payments.reduce((s, p) => s + p.monto, 0);
            patient.falta_pagar = patient.total_cuenta - patient.pagado;

            res.json(patient);
          });
        });
      });
    });
  });
});

app.post('/api/patients', requireAuth, (req, res) => {
  const p = req.body;
  const medidas = JSON.stringify(p.medidas || {});
  const sql = `INSERT INTO patients (nombre, apellido, fecha, direccion, cedula, sexo, telefono, estatura, peso, tipo_sangre, edad, operaciones,
    cardiacas, hematologicas, tabaco, renales, neurologicas, alcohol, circulacion, presion, drogas, pulmonares, piel, biopolimeros,
    digestivas, convulsiones, hepatitis, endocrinas, marcapaso, quemadores, fuma, medidas, diagnostico, consentimiento, nombre_firma, foto, proxima_cita)
    VALUES (${Array(37).fill('?').join(',')})`;

  const values = [
    p.nombre||'', p.apellido||'', p.fecha||'', p.direccion||'', p.cedula||'', p.sexo||'', p.telefono||'',
    p.estatura||'', p.peso||'', p.tipo_sangre||'', p.edad||null, p.operaciones?1:0,
    p.cardiacas?1:0, p.hematologicas?1:0, p.tabaco?1:0, p.renales?1:0, p.neurologicas?1:0, p.alcohol?1:0,
    p.circulacion?1:0, p.presion?1:0, p.drogas?1:0, p.pulmonares?1:0, p.piel?1:0, p.biopolimeros?1:0,
    p.digestivas?1:0, p.convulsiones?1:0, p.hepatitis?1:0, p.endocrinas?1:0, p.marcapaso?1:0, p.quemadores?1:0, p.fuma?1:0,
    medidas, p.diagnostico||'', p.consentimiento?1:0, p.nombre_firma||'', p.foto||null, p.proxima_cita||null
  ];

  db.run(sql, values, function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID });
  });
});

app.put('/api/patients/:id', requireAuth, (req, res) => {
  const p = req.body;
  const medidas = JSON.stringify(p.medidas || {});
  const sql = `UPDATE patients SET nombre=?, apellido=?, fecha=?, direccion=?, cedula=?, sexo=?, telefono=?, estatura=?, peso=?, tipo_sangre=?, edad=?, operaciones=?,
    cardiacas=?, hematologicas=?, tabaco=?, renales=?, neurologicas=?, alcohol=?, circulacion=?, presion=?, drogas=?, pulmonares=?, piel=?, biopolimeros=?,
    digestivas=?, convulsiones=?, hepatitis=?, endocrinas=?, marcapaso=?, quemadores=?, fuma=?, medidas=?, diagnostico=?, consentimiento=?, nombre_firma=?, foto=?, proxima_cita=? WHERE id=?`;

  const values = [
    p.nombre, p.apellido, p.fecha, p.direccion, p.cedula, p.sexo, p.telefono, p.estatura, p.peso, p.tipo_sangre, p.edad, p.operaciones?1:0,
    p.cardiacas?1:0, p.hematologicas?1:0, p.tabaco?1:0, p.renales?1:0, p.neurologicas?1:0, p.alcohol?1:0,
    p.circulacion?1:0, p.presion?1:0, p.drogas?1:0, p.pulmonares?1:0, p.piel?1:0, p.biopolimeros?1:0,
    p.digestivas?1:0, p.convulsiones?1:0, p.hepatitis?1:0, p.endocrinas?1:0, p.marcapaso?1:0, p.quemadores?1:0, p.fuma?1:0,
    medidas, p.diagnostico, p.consentimiento?1:0, p.nombre_firma||'', p.foto||null, p.proxima_cita||null, req.params.id
  ];

  db.run(sql, values, err => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

app.delete('/api/patients/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM patients WHERE id=?`, [req.params.id], () => {
    db.run(`DELETE FROM sessions WHERE patient_id=?`, [req.params.id]);
    db.run(`DELETE FROM payments WHERE patient_id=?`, [req.params.id]);
    db.run(`DELETE FROM patient_treatments WHERE patient_id=?`, [req.params.id]);
    db.run(`DELETE FROM patient_products WHERE patient_id=?`, [req.params.id]);
    res.json({ ok: true });
  });
});

// Agregar tratamiento a paciente
app.post('/api/patients/:id/treatments', requireAuth, (req, res) => {
  const { treatment_id, nombre, precio, sesiones, ganancia_por_sesion } = req.body;
  db.run(`INSERT INTO patient_treatments (patient_id, treatment_id, nombre, precio, sesiones, ganancia_por_sesion) VALUES (?,?,?,?,?,?)`,
    [req.params.id, treatment_id, nombre, precio, sesiones, ganancia_por_sesion || 0],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});

app.delete('/api/patient-treatments/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM patient_treatments WHERE id=?`, [req.params.id], err => res.json({ ok: true }));
});

// Sesiones (normales o extras)
app.post('/api/patients/:id/sessions', requireAuth, (req, res) => {
  const { numero, fecha, notas, es_extra, monto_extra, patient_treatment_id } = req.body;
  db.run(`INSERT INTO sessions (patient_id, patient_treatment_id, numero, fecha, notas, es_extra, monto_extra) VALUES (?,?,?,?,?,?,?)`,
    [req.params.id, patient_treatment_id || null, numero || 0, fecha, notas || '', es_extra ? 1 : 0, monto_extra || 0],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});

app.delete('/api/sessions/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM sessions WHERE id=?`, [req.params.id], err => res.json({ ok: true }));
});

// Productos al paciente (descuenta inventario)
app.post('/api/patients/:id/products', requireAuth, (req, res) => {
  const { product_id, cantidad, precio_unitario } = req.body;
  db.get(`SELECT nombre, cantidad FROM products WHERE id=?`, [product_id], (err, prod) => {
    if (err || !prod) return res.status(404).json({ error: 'Producto no encontrado' });
    if (prod.cantidad < cantidad) return res.status(400).json({ error: 'No hay suficiente stock' });

    db.run(`INSERT INTO patient_products (patient_id, product_id, nombre, cantidad, precio_unitario, fecha) VALUES (?,?,?,?,?,?)`,
      [req.params.id, product_id, prod.nombre, cantidad, precio_unitario || 0, new Date().toISOString().slice(0,10)],
      function (err2) {
        if (err2) return res.status(500).json({ error: err2.message });
        db.run(`UPDATE products SET cantidad = cantidad - ? WHERE id = ?`, [cantidad, product_id]);
        res.json({ id: this.lastID });
      });
  });
});

app.delete('/api/patient-products/:id', requireAuth, (req, res) => {
  db.get(`SELECT product_id, cantidad FROM patient_products WHERE id=?`, [req.params.id], (err, row) => {
    if (row) {
      db.run(`UPDATE products SET cantidad = cantidad + ? WHERE id = ?`, [row.cantidad, row.product_id]);
    }
    db.run(`DELETE FROM patient_products WHERE id=?`, [req.params.id], err => res.json({ ok: true }));
  });
});

// Pagos
app.post('/api/patients/:id/payments', requireAuth, (req, res) => {
  const { monto, fecha, notas } = req.body;
  db.run(`INSERT INTO payments (patient_id, monto, fecha, notas) VALUES (?,?,?,?)`,
    [req.params.id, monto, fecha, notas || ''], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});

app.delete('/api/payments/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM payments WHERE id=?`, [req.params.id], err => res.json({ ok: true }));
});

// Reporte semanal de ganancias
// ========== TERAPEUTAS ==========
app.get('/api/therapists', requireAuth, (req, res) => {
  db.all(`SELECT * FROM therapists ORDER BY nombre`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/therapists', requireAuth, (req, res) => {
  const { nombre, usuario, pin, activo } = req.body;
  db.run(`INSERT INTO therapists (nombre, usuario, pin, activo) VALUES (?,?,?,?)`,
    [nombre, usuario || '', pin || '1234', activo !== undefined ? activo : 1],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});

app.put('/api/therapists/:id', requireAuth, (req, res) => {
  const { nombre, usuario, pin, activo } = req.body;
  db.run(`UPDATE therapists SET nombre=?, usuario=?, pin=?, activo=? WHERE id=?`,
    [nombre, usuario, pin, activo, req.params.id],
    err => res.json({ ok: true }));
});

app.delete('/api/therapists/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM therapists WHERE id=?`, [req.params.id], err => res.json({ ok: true }));
});

// ========== ATENCIONES DIARIAS ==========
app.post('/api/attentions', requireAuth, (req, res) => {
  const { fecha, therapist_id, patient_id, treatment_id, monto, paciente_nombre, es_extra } = req.body;
  const isExtra = es_extra === true || es_extra === 'true' || es_extra === 1;

  db.run(`INSERT INTO daily_attentions (fecha, therapist_id, patient_id, treatment_id, monto, paciente_nombre) VALUES (?,?,?,?,?,?)`,
    [fecha, therapist_id, patient_id || null, treatment_id, monto || 0, paciente_nombre || null],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });

      const attentionId = this.lastID;

      if (patient_id && treatment_id) {
        db.get(`SELECT nombre, precio, sesiones, ganancia_por_sesion FROM treatments WHERE id = ?`, [treatment_id], (errT, treatment) => {
          if (!treatment) return res.json({ id: attentionId });

          db.get(`SELECT id FROM patient_treatments WHERE patient_id = ? AND treatment_id = ? LIMIT 1`,
            [patient_id, treatment_id],
            (err2, pt) => {
              const assignAndAddSession = (patientTreatmentId) => {
                const countSql = patientTreatmentId
                  ? `SELECT COUNT(*) as total FROM sessions WHERE patient_id = ? AND patient_treatment_id = ?`
                  : `SELECT COUNT(*) as total FROM sessions WHERE patient_id = ?`;
                const countParams = patientTreatmentId ? [patient_id, patientTreatmentId] : [patient_id];

                db.get(countSql, countParams, (err3, row) => {
                  const numeroSesion = (row?.total || 0) + 1;
                  const notas = isExtra ? 'Sesión extra registrada por masajista' : 'Registrada por masajista';

                  db.run(`INSERT INTO sessions (patient_id, patient_treatment_id, numero, fecha, notas, es_extra, monto_extra) VALUES (?,?,?,?,?,?,?)`,
                    [patient_id, patientTreatmentId, numeroSesion, fecha, notas, isExtra ? 1 : 0, isExtra ? (monto || 0) : 0],
                    () => {
                      res.json({ id: attentionId, session_added: true, es_extra: isExtra });
                    }
                  );
                });
              };

              if (pt) {
                assignAndAddSession(pt.id);
              } else if (!isExtra) {
                // Solo asignar el tratamiento completo si NO es sesión extra
                db.run(`INSERT INTO patient_treatments (patient_id, treatment_id, nombre, precio, sesiones, ganancia_por_sesion) VALUES (?,?,?,?,?,?)`,
                  [patient_id, treatment_id, treatment.nombre, treatment.precio || 0, treatment.sesiones || 1, treatment.ganancia_por_sesion || 0],
                  function (errIns) {
                    if (errIns) return res.json({ id: attentionId });
                    assignAndAddSession(this.lastID);
                  }
                );
              } else {
                // Es extra y no tiene el tratamiento → solo registrar la sesión extra
                assignAndAddSession(null);
              }
            }
          );
        });
      } else {
        res.json({ id: attentionId });
      }
    }
  );
});
  const { fecha, therapist_id, patient_id, treatment_id, monto, paciente_nombre } = req.body;

  db.run(`INSERT INTO daily_attentions (fecha, therapist_id, patient_id, treatment_id, monto, paciente_nombre) VALUES (?,?,?,?,?,?)`,
    [fecha, therapist_id, patient_id || null, treatment_id, monto || 0, paciente_nombre || null],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });

      const attentionId = this.lastID;

      // Si hay paciente y tratamiento, también registrar la sesión en la ficha del paciente
      if (patient_id && treatment_id) {
        // Primero obtener datos del tratamiento
        db.get(`SELECT nombre, precio, sesiones, ganancia_por_sesion FROM treatments WHERE id = ?`, [treatment_id], (errT, treatment) => {
          if (!treatment) {
            return res.json({ id: attentionId });
          }

          // Buscar si el paciente ya tiene este tratamiento asignado
          db.get(`SELECT id FROM patient_treatments WHERE patient_id = ? AND treatment_id = ? LIMIT 1`,
            [patient_id, treatment_id],
            (err2, pt) => {
              const assignAndAddSession = (patientTreatmentId) => {
                // Contar sesiones existentes
                const countSql = patientTreatmentId
                  ? `SELECT COUNT(*) as total FROM sessions WHERE patient_id = ? AND patient_treatment_id = ?`
                  : `SELECT COUNT(*) as total FROM sessions WHERE patient_id = ?`;
                const countParams = patientTreatmentId ? [patient_id, patientTreatmentId] : [patient_id];

                db.get(countSql, countParams, (err3, row) => {
                  const numeroSesion = (row?.total || 0) + 1;

                  db.run(`INSERT INTO sessions (patient_id, patient_treatment_id, numero, fecha, notas, es_extra, monto_extra) VALUES (?,?,?,?,?,?,?)`,
                    [patient_id, patientTreatmentId, numeroSesion, fecha, 'Registrada por masajista', 0, 0],
                    () => {
                      res.json({ id: attentionId, session_added: true, treatment_assigned: !pt });
                    }
                  );
                });
              };

              if (pt) {
                // Ya lo tiene asignado
                assignAndAddSession(pt.id);
              } else {
                // No lo tiene → asignarlo automáticamente
                db.run(`INSERT INTO patient_treatments (patient_id, treatment_id, nombre, precio, sesiones, ganancia_por_sesion) VALUES (?,?,?,?,?,?)`,
                  [patient_id, treatment_id, treatment.nombre, treatment.precio || 0, treatment.sesiones || 1, treatment.ganancia_por_sesion || 0],
                  function (errIns) {
                    if (errIns) return res.json({ id: attentionId, error: 'No se pudo asignar tratamiento' });
                    assignAndAddSession(this.lastID);
                  }
                );
              }
            }
          );
        });
      } else {
        res.json({ id: attentionId });
      }
    }
  );
});

app.get('/api/reports/my-attentions', requireAuth, (req, res) => {
  if (!req.session.therapistId) return res.status(403).json({ error: 'Solo masajistas' });
  const { start, end } = req.query;
  const sql = `
    SELECT da.fecha, 
           COALESCE(p.nombre || ' ' || COALESCE(p.apellido,''), da.paciente_nombre, 'Sin nombre') as paciente, 
           tr.nombre as tratamiento, da.monto
    FROM daily_attentions da
    LEFT JOIN patients p ON da.patient_id = p.id
    LEFT JOIN treatments tr ON da.treatment_id = tr.id
    WHERE da.therapist_id = ? AND da.fecha BETWEEN ? AND ?
    ORDER BY da.fecha DESC
  `;
  db.all(sql, [req.session.therapistId, start || '2000-01-01', end || '2099-12-31'], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const total = rows.reduce((s, r) => s + (r.monto || 0), 0);
    res.json({ attentions: rows, total });
  });
});

app.get('/api/reports/therapists-weekly', requireAuth, (req, res) => {
  const { start, end } = req.query;
  const sql = `
    SELECT 
      t.nombre as terapeuta,
      COUNT(da.id) as cantidad,
      SUM(da.monto) as total_a_pagar
    FROM daily_attentions da
    JOIN therapists t ON da.therapist_id = t.id
    WHERE da.fecha BETWEEN ? AND ?
    GROUP BY t.id, t.nombre
    ORDER BY total_a_pagar DESC
  `;
  db.all(sql, [start || '2000-01-01', end || '2099-12-31'], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/reports/weekly', requireAuth, (req, res) => {
  const { start, end } = req.query;
  const sql = `
    SELECT 
      da.fecha,
      COALESCE(tr.nombre, 'Sin tratamiento') as tratamiento,
      COALESCE(th.nombre, 'Sin masajista') as masajista,
      COUNT(da.id) as cantidad_sesiones,
      SUM(COALESCE(tr.ganancia_por_sesion, 0)) as ganancia_total
    FROM daily_attentions da
    LEFT JOIN treatments tr ON da.treatment_id = tr.id
    LEFT JOIN therapists th ON da.therapist_id = th.id
    WHERE da.fecha BETWEEN ? AND ?
    GROUP BY da.fecha, COALESCE(tr.nombre, 'Sin tratamiento'), COALESCE(th.nombre, 'Sin masajista')
    ORDER BY da.fecha DESC
  `;
  db.all(sql, [start || '2000-01-01', end || '2099-12-31'], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// PDF mejorado y más ordenado
app.get('/api/patients/:id/pdf', requireAuth, (req, res) => {
  db.get(`SELECT * FROM patients WHERE id=?`, [req.params.id], (err, patient) => {
    if (!patient) return res.status(404).send('No encontrado');

    db.all(`SELECT * FROM patient_treatments WHERE patient_id=?`, [req.params.id], (e1, treatments) => {
      db.all(`SELECT * FROM sessions WHERE patient_id=? ORDER BY fecha`, [req.params.id], (e2, sessions) => {
        db.all(`SELECT * FROM patient_products WHERE patient_id=?`, [req.params.id], (e3, products) => {
          db.all(`SELECT * FROM payments WHERE patient_id=? ORDER BY fecha`, [req.params.id], (e4, payments) => {

            const doc = new PDFDocument({ margin: 35, size: 'A4' });
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="historia-${(patient.nombre || 'paciente').replace(/\s+/g, '_')}.pdf"`);
            doc.pipe(res);

            const L = 40;
            const W = 515;

            // Encabezado
            doc.rect(0, 0, 595, 70).fill('#111111');
            doc.fillColor('#ffffff').fontSize(20).font('Helvetica-Bold')
               .text('LAURA NUÑEZ', 0, 18, { align: 'center', width: 595 });
            doc.fontSize(11).font('Helvetica')
               .text('Centro Estético  ·  Historia Clínica', 0, 42, { align: 'center', width: 595 });
            doc.fillColor('#000000');
            doc.y = 85;

            // Datos paciente
            doc.fontSize(12).font('Helvetica-Bold').text('DATOS DEL PACIENTE');
            doc.moveDown(0.3);
            doc.fontSize(9).font('Helvetica');

            const info = [
              ['Nombre', `${patient.nombre || ''} ${patient.apellido || ''}`],
              ['Cédula', patient.cedula || '-'],
              ['Teléfono', patient.telefono || '-'],
              ['Sexo / Edad', `${patient.sexo || '-'} / ${patient.edad || '-'}`],
              ['Estatura / Peso', `${patient.estatura || '-'} / ${patient.peso || '-'}`],
              ['Tipo de sangre', patient.tipo_sangre || '-'],
              ['Operaciones', patient.operaciones ? 'Sí' : 'No'],
              ['Consentimiento', patient.consentimiento ? 'Firmado' : 'No'],
              ['Próxima cita', patient.proxima_cita || '-'],
              ['Dirección', patient.direccion || '-']
            ];

            info.forEach(([k, v]) => {
              doc.font('Helvetica-Bold').text(k + ':', L, doc.y, { continued: true, width: 110 });
              doc.font('Helvetica').text('  ' + v);
            });
            doc.moveDown();

            // Consentimiento
            doc.fontSize(12).font('Helvetica-Bold').text('CONSENTIMIENTO');
            doc.moveDown(0.3);
            doc.fontSize(8).font('Helvetica');
            doc.text(`YO ${patient.nombre_firma || '______________________________'} certifico que se me ha explicado los cuidados que debo seguir al guía que la guía nutricional proporcionada, para garantizar el éxito del tratamiento, por ello y por que comprendo la información que se me han facilitado y por que he consultado las dudas que me han surgido entorno a este tratamiento DOY MI CONSENTIMIENTO para que se aplique el mismo, teniendo el conocimiento de dicho tratamiento puede generar hematomas y molestias por los primeros días.`, { align: 'justify' });
            doc.moveDown(0.3);
            doc.text('ENTIENDO QUE TODOS LOS PAGOS PARA EL TRATAMIENTO MENCIONADO NO SON REEMBOLSABLES.');
            doc.text('CERTIFICO QUE HE LEÍDO Y ENTENDIDO PERFECTAMENTE EL CONTENIDO DE ESTA AUTORIZACIÓN.');
            doc.moveDown(0.5);
            doc.font('Helvetica-Oblique').text('“el valor del tiempo es el secreto mejor guardado de la gente EXITOSA”', { align: 'center' });
            doc.moveDown();
            doc.font('Helvetica').text('Firma: _______________________________', { align: 'center' });
            doc.moveDown();

            // Clínicos
            doc.fontSize(12).font('Helvetica-Bold').text('DATOS CLÍNICOS');
            doc.moveDown(0.3);
            const clinicos = [];
            const map = {cardiacas:'Cardiacas',hematologicas:'Hematológicas',tabaco:'Tabaco',renales:'Renales',neurologicas:'Neurológicas',alcohol:'Alcohol',circulacion:'Circulación',presion:'Presión',drogas:'Drogas',pulmonares:'Pulmonares',piel:'Piel',biopolimeros:'Biopolímeros',digestivas:'Digestivas',convulsiones:'Convulsiones',hepatitis:'Hepatitis',endocrinas:'Endocrinas',marcapaso:'Marcapaso'};
            Object.keys(map).forEach(k => { if (patient[k]) clinicos.push(map[k]); });
            doc.fontSize(9).font('Helvetica').text(clinicos.length ? clinicos.join('   ·   ') : 'Ninguno');
            doc.moveDown();

            // Tratamientos
            doc.fontSize(12).font('Helvetica-Bold').text('TRATAMIENTOS');
            doc.moveDown(0.3);
            if (!treatments.length) doc.fontSize(9).text('Ninguno');
            else treatments.forEach(t => doc.fontSize(9).text(`• ${t.nombre}   —   $${Number(t.precio||0).toFixed(0)}   (${t.sesiones||0} sesiones)`));
            doc.moveDown();

            function drawTable(headers, rows, colWidths) {
              if (!rows.length) return;
              const totalW = colWidths.reduce((a, b) => a + b, 0);
              const scale = totalW > W ? W / totalW : 1;
              const widths = colWidths.map(w => w * scale);

              const startY = doc.y;
              doc.rect(L, startY, W, 16).fill('#eeeeee');
              doc.fillColor('#000').fontSize(8).font('Helvetica-Bold');
              let x = L + 4;
              headers.forEach((h, i) => {
                doc.text(h, x, startY + 4, { width: widths[i] - 6, ellipsis: true });
                x += widths[i];
              });
              doc.font('Helvetica');
              let y = startY + 18;
              rows.forEach(row => {
                if (y > 750) { doc.addPage(); y = 50; }
                x = L + 4;
                row.forEach((cell, i) => {
                  doc.fontSize(8).text(String(cell ?? ''), x, y, { width: widths[i] - 6, ellipsis: true });
                  x += widths[i];
                });
                y += 14;
              });
              doc.y = y + 8;
            }

            // Sesiones
            doc.fontSize(12).font('Helvetica-Bold').text('SESIONES');
            doc.moveDown(0.4);
            const normales = sessions.filter(s => !s.es_extra);
            const extras = sessions.filter(s => s.es_extra);
            const sesRows = [
              ...normales.map(s => ['Sesión', s.fecha||'-', `#${s.numero||''} ${s.notas||''}`, '-']),
              ...extras.map(s => ['EXTRA', s.fecha||'-', s.notas||'', `$${Number(s.monto_extra||0).toFixed(0)}`])
            ];
            if (sesRows.length) drawTable(['Tipo', 'Fecha', 'Detalle', 'Monto'], sesRows, [70, 90, 270, 80]);
            else doc.fontSize(9).text('Sin sesiones');
            doc.moveDown(0.5);

            // Productos
            doc.fontSize(12).font('Helvetica-Bold').text('PRODUCTOS');
            doc.moveDown(0.4);
            if (products.length) {
              const prodRows = products.map(p => [
                p.nombre||'',
                String(p.cantidad||0),
                `$${Number(p.precio_unitario||0).toFixed(0)}`,
                `$${((p.cantidad||0)*(p.precio_unitario||0)).toFixed(0)}`
              ]);
              drawTable(['Producto', 'Cant.', 'Precio', 'Total'], prodRows, [260, 60, 90, 90]);
            } else doc.fontSize(9).text('Sin productos');
            doc.moveDown(0.5);

            // Pagos
            doc.fontSize(12).font('Helvetica-Bold').text('ABONOS');
            doc.moveDown(0.4);
            const totalPagado = payments.reduce((s,p)=>s+(p.monto||0),0);
            if (payments.length) {
              payments.forEach(p => doc.fontSize(9).text(`${p.fecha}     $${Number(p.monto||0).toFixed(0)}     ${p.notas||''}`));
            } else doc.fontSize(9).text('Sin abonos');
            doc.moveDown(0.3);
            doc.font('Helvetica-Bold').fontSize(10).text(`Total abonado: $${totalPagado.toFixed(0)}`);
            doc.font('Helvetica');

            // Resumen
            const totalTrat = treatments.reduce((s,t)=>s+(t.precio||0),0);
            const totalProd = products.reduce((s,p)=>s+((p.cantidad||0)*(p.precio_unitario||0)),0);
            const totalExtra = extras.reduce((s,e)=>s+(e.monto_extra||0),0);
            const totalCuenta = totalTrat + totalProd + totalExtra;
            const falta = totalCuenta - totalPagado;

            doc.moveDown();
            const boxY = doc.y;
            doc.rect(L, boxY, W, 32).fill('#f0f0f0');
            doc.fillColor('#000').fontSize(10).font('Helvetica-Bold');
            doc.text(`TOTAL CUENTA: $${totalCuenta.toFixed(0)}`, L+10, boxY+6);
            doc.text(`FALTA POR PAGAR: $${falta.toFixed(0)}`, L+10, boxY+18);
            doc.y = boxY + 40;

            // Medidas
            doc.fontSize(12).font('Helvetica-Bold').text('MEDIDAS');
            doc.moveDown(0.4);
            const medidas = patient.medidas ? JSON.parse(patient.medidas) : {};
            const zonas = [['busto','Busto'],['cadera','Cadera'],['cintura','Cintura'],['brazo_d','Brazo D'],['brazo_i','Brazo I'],['abdomen','Abdomen'],['muslo_de','Muslo De'],['muslo_iz','Muslo Iz'],['pantorrilla_de','Pant. De'],['pantorrilla_iz','Pant. Iz']];
            const medRows = zonas.map(([k,n]) => {
              const m = medidas[k]||{};
              const perd = (parseFloat(m.inicio)||0)-(parseFloat(m.final)||0);
              return [n, m.inicio||'-', m.final||'-', perd>0 ? perd.toFixed(1) : '-'];
            }).filter(r => r[1] !== '-' || r[2] !== '-');

            if (medRows.length) drawTable(['Zona', 'Inicio', 'Final', 'Perdió'], medRows, [150, 100, 100, 100]);
            else doc.fontSize(9).text('Sin medidas');

            doc.fontSize(8).fillColor('#666')
               .text(`Generado el ${new Date().toLocaleDateString('es-MX')}  ·  Laura Nuñez Centro Estético`, L, 780, { align: 'center', width: W });

            // Tabla de firmas por sesión
            doc.moveDown(1);
            doc.fontSize(11).font('Helvetica-Bold').text('CONTROL DE SESIONES (Firma de la paciente)');
            doc.moveDown(0.5);

            const tableTop = doc.y;
            const colWidth = 90;
            const rowHeight = 40;

            // Encabezados
            doc.fontSize(8).font('Helvetica-Bold');
            for (let i = 1; i <= 5; i++) {
              doc.rect(L + (i-1)*colWidth, tableTop, colWidth, 18).stroke();
              doc.text(`SESIÓN ${i}`, L + (i-1)*colWidth + 5, tableTop + 5, { width: colWidth - 10, align: 'center' });
            }

            // Filas de firma
            doc.font('Helvetica').fontSize(7);
            for (let row = 0; row < 2; row++) {
              const y = tableTop + 18 + row * rowHeight;
              for (let col = 0; col < 5; col++) {
                const sesionNum = row * 5 + col + 1;
                doc.rect(L + col*colWidth, y, colWidth, rowHeight).stroke();
                doc.text(`Sesión ${sesionNum}`, L + col*colWidth + 5, y + 4, { width: colWidth - 10 });
                doc.text('Fecha: ______', L + col*colWidth + 5, y + 14);
                doc.text('Firma:', L + col*colWidth + 5, y + 26);
              }
            }

            doc.end();
          });
        });
      });
    });
  });
});

app.listen(PORT, () => {
  console.log(`Servidor en puerto ${PORT}`);
  console.log(`Contraseña: ${PASSWORD}`);
  console.log(`DB: ${dbPath}`);
});
