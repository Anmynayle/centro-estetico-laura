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
  if (req.session.loggedIn) return next();
  res.status(401).json({ error: 'No autorizado' });
}
const dbPath = process.env.DATABASE_PATH || path.join(__dirname, 'database.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS treatments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    precio REAL NOT NULL,
    sesiones INTEGER DEFAULT 10,
    descripcion TEXT
  )`);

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
    cardiacas INTEGER DEFAULT 0,
    hematologicas INTEGER DEFAULT 0,
    tabaco INTEGER DEFAULT 0,
    renales INTEGER DEFAULT 0,
    neurologicas INTEGER DEFAULT 0,
    alcohol INTEGER DEFAULT 0,
    circulacion INTEGER DEFAULT 0,
    presion INTEGER DEFAULT 0,
    drogas INTEGER DEFAULT 0,
    pulmonares INTEGER DEFAULT 0,
    piel INTEGER DEFAULT 0,
    biopolimeros INTEGER DEFAULT 0,
    digestivas INTEGER DEFAULT 0,
    convulsiones INTEGER DEFAULT 0,
    hepatitis INTEGER DEFAULT 0,
    endocrinas INTEGER DEFAULT 0,
    marcapaso INTEGER DEFAULT 0,
    medidas TEXT,
    diagnostico TEXT,
    tratamiento TEXT,
    treatment_id INTEGER,
    precio_total REAL DEFAULT 0,
    paquete_sesiones INTEGER DEFAULT 10,
    consentimiento INTEGER DEFAULT 0,
    foto TEXT,
    proxima_cita TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER,
    numero INTEGER,
    fecha TEXT,
    notas TEXT,
    FOREIGN KEY(patient_id) REFERENCES patients(id) ON DELETE CASCADE
  )`);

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
app.get('/api/me', (req, res) => res.json({ loggedIn: !!req.session.loggedIn }));

// ========== TRATAMIENTOS ==========
app.get('/api/treatments', requireAuth, (req, res) => {
  db.all(`SELECT * FROM treatments ORDER BY nombre`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/treatments', requireAuth, (req, res) => {
  const { nombre, precio, sesiones, descripcion } = req.body;
  db.run(`INSERT INTO treatments (nombre, precio, sesiones, descripcion) VALUES (?,?,?,?)`,
    [nombre, precio || 0, sesiones || 10, descripcion || ''],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});

app.put('/api/treatments/:id', requireAuth, (req, res) => {
  const { nombre, precio, sesiones, descripcion } = req.body;
  db.run(`UPDATE treatments SET nombre=?, precio=?, sesiones=?, descripcion=? WHERE id=?`,
    [nombre, precio, sesiones, descripcion, req.params.id],
    err => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ ok: true });
    });
});

app.delete('/api/treatments/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM treatments WHERE id=?`, [req.params.id], err => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true });
  });
});

// ========== PACIENTES ==========
app.get('/api/patients', requireAuth, (req, res) => {
  const q = (req.query.q || '').trim();
  const sql = q
    ? `SELECT id, nombre, apellido, telefono, tratamiento, paquete_sesiones, precio_total, proxima_cita, foto FROM patients 
       WHERE nombre LIKE ? OR apellido LIKE ? OR cedula LIKE ? OR telefono LIKE ? ORDER BY nombre`
    : `SELECT id, nombre, apellido, telefono, tratamiento, paquete_sesiones, precio_total, proxima_cita, foto FROM patients ORDER BY nombre`;
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`] : [];

  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const promises = rows.map(p => new Promise(resolve => {
      db.get(`SELECT COUNT(*) as count FROM sessions WHERE patient_id = ?`, [p.id], (e, s) => {
        db.get(`SELECT COALESCE(SUM(monto),0) as pagado FROM payments WHERE patient_id = ?`, [p.id], (e2, pay) => {
          p.sesiones_realizadas = s ? s.count : 0;
          p.sesiones_restantes = (p.paquete_sesiones || 10) - p.sesiones_realizadas;
          p.pagado = pay ? pay.pagado : 0;
          p.falta_pagar = (p.precio_total || 0) - p.pagado;
          resolve(p);
        });
      });
    }));
    Promise.all(promises).then(() => res.json(rows));
  });
});

app.get('/api/patients/:id', requireAuth, (req, res) => {
  db.get(`SELECT * FROM patients WHERE id = ?`, [req.params.id], (err, patient) => {
    if (err || !patient) return res.status(404).json({ error: 'No encontrado' });
    db.all(`SELECT * FROM sessions WHERE patient_id = ? ORDER BY numero`, [req.params.id], (err, sessions) => {
      db.all(`SELECT * FROM payments WHERE patient_id = ? ORDER BY fecha DESC`, [req.params.id], (err2, payments) => {
        patient.sessions = sessions || [];
        patient.payments = payments || [];
        patient.medidas = patient.medidas ? JSON.parse(patient.medidas) : {};
        patient.sesiones_realizadas = patient.sessions.length;
        patient.sesiones_restantes = (patient.paquete_sesiones || 10) - patient.sesiones_realizadas;
        patient.pagado = patient.payments.reduce((sum, p) => sum + p.monto, 0);
        patient.falta_pagar = (patient.precio_total || 0) - patient.pagado;
        res.json(patient);
      });
    });
  });
});

app.post('/api/patients', requireAuth, (req, res) => {
  const p = req.body;
  const medidas = JSON.stringify(p.medidas || {});
  const sql = `INSERT INTO patients (
    nombre, apellido, fecha, direccion, cedula, sexo, telefono, estatura, peso, tipo_sangre, edad, operaciones,
    cardiacas, hematologicas, tabaco, renales, neurologicas, alcohol, circulacion, presion, drogas,
    pulmonares, piel, biopolimeros, digestivas, convulsiones, hepatitis, endocrinas, marcapaso,
    medidas, diagnostico, tratamiento, treatment_id, precio_total, paquete_sesiones, consentimiento, foto, proxima_cita
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

  const values = [
    p.nombre||'', p.apellido||'', p.fecha||'', p.direccion||'', p.cedula||'', p.sexo||'',
    p.telefono||'', p.estatura||'', p.peso||'', p.tipo_sangre||'', p.edad||null, p.operaciones?1:0,
    p.cardiacas?1:0, p.hematologicas?1:0, p.tabaco?1:0, p.renales?1:0, p.neurologicas?1:0,
    p.alcohol?1:0, p.circulacion?1:0, p.presion?1:0, p.drogas?1:0, p.pulmonares?1:0,
    p.piel?1:0, p.biopolimeros?1:0, p.digestivas?1:0, p.convulsiones?1:0, p.hepatitis?1:0,
    p.endocrinas?1:0, p.marcapaso?1:0,
    medidas, p.diagnostico||'', p.tratamiento||'', p.treatment_id||null, p.precio_total||0,
    p.paquete_sesiones||10, p.consentimiento?1:0, p.foto||null, p.proxima_cita||null
  ];

  db.run(sql, values, function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID });
  });
});

app.put('/api/patients/:id', requireAuth, (req, res) => {
  const p = req.body;
  const medidas = JSON.stringify(p.medidas || {});
  const sql = `UPDATE patients SET
    nombre=?, apellido=?, fecha=?, direccion=?, cedula=?, sexo=?, telefono=?, estatura=?, peso=?, tipo_sangre=?, edad=?, operaciones=?,
    cardiacas=?, hematologicas=?, tabaco=?, renales=?, neurologicas=?, alcohol=?, circulacion=?, presion=?, drogas=?,
    pulmonares=?, piel=?, biopolimeros=?, digestivas=?, convulsiones=?, hepatitis=?, endocrinas=?, marcapaso=?,
    medidas=?, diagnostico=?, tratamiento=?, treatment_id=?, precio_total=?, paquete_sesiones=?, consentimiento=?, foto=?, proxima_cita=?
    WHERE id=?`;

  const values = [
    p.nombre, p.apellido, p.fecha, p.direccion, p.cedula, p.sexo, p.telefono, p.estatura, p.peso, p.tipo_sangre, p.edad, p.operaciones?1:0,
    p.cardiacas?1:0, p.hematologicas?1:0, p.tabaco?1:0, p.renales?1:0, p.neurologicas?1:0,
    p.alcohol?1:0, p.circulacion?1:0, p.presion?1:0, p.drogas?1:0, p.pulmonares?1:0,
    p.piel?1:0, p.biopolimeros?1:0, p.digestivas?1:0, p.convulsiones?1:0, p.hepatitis?1:0,
    p.endocrinas?1:0, p.marcapaso?1:0,
    medidas, p.diagnostico, p.tratamiento, p.treatment_id||null, p.precio_total||0,
    p.paquete_sesiones||10, p.consentimiento?1:0, p.foto||null, p.proxima_cita||null,
    req.params.id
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
    res.json({ ok: true });
  });
});

// Sesiones
app.post('/api/patients/:id/sessions', requireAuth, (req, res) => {
  const { numero, fecha, notas } = req.body;
  db.run(`INSERT INTO sessions (patient_id, numero, fecha, notas) VALUES (?,?,?,?)`,
    [req.params.id, numero, fecha, notas||''], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});
app.delete('/api/sessions/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM sessions WHERE id=?`, [req.params.id], err => res.json({ ok: true }));
});

// Pagos
app.post('/api/patients/:id/payments', requireAuth, (req, res) => {
  const { monto, fecha, notas } = req.body;
  db.run(`INSERT INTO payments (patient_id, monto, fecha, notas) VALUES (?,?,?,?)`,
    [req.params.id, monto, fecha, notas||''], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});
app.delete('/api/payments/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM payments WHERE id=?`, [req.params.id], err => res.json({ ok: true }));
});

// PDF (actualizado con pagos)
app.get('/api/patients/:id/pdf', requireAuth, (req, res) => {
  db.get(`SELECT * FROM patients WHERE id=?`, [req.params.id], (err, patient) => {
    if (!patient) return res.status(404).send('No encontrado');
    db.all(`SELECT * FROM sessions WHERE patient_id=? ORDER BY numero`, [req.params.id], (e, sessions) => {
      db.all(`SELECT * FROM payments WHERE patient_id=?`, [req.params.id], (e2, payments) => {
        const pagado = payments.reduce((s, p) => s + p.monto, 0);
        const falta = (patient.precio_total || 0) - pagado;

        const doc = new PDFDocument({ margin: 40 });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="historia-${patient.nombre}.pdf"`);
        doc.pipe(res);

        doc.fontSize(18).text('Laura Nuñez Centro Estético', { align: 'center' });
        doc.fontSize(14).text('Historia Clínica', { align: 'center' });
        doc.moveDown();
        doc.fontSize(12).text(`${patient.nombre} ${patient.apellido || ''}`);
        doc.text(`Tel: ${patient.telefono || '-'}  |  Cédula: ${patient.cedula || '-'}`);
        doc.moveDown();
        doc.fontSize(13).text('Tratamiento y Pagos', { underline: true });
        doc.fontSize(11).text(`Tratamiento: ${patient.tratamiento || '-'}`);
        doc.text(`Precio total: $${patient.precio_total || 0}`);
        doc.text(`Abonado: $${pagado}   |   Falta: $${falta}`);
        doc.text(`Sesiones: ${sessions.length} de ${patient.paquete_sesiones}`);
        doc.moveDown();
        doc.fontSize(13).text('Sesiones', { underline: true });
        sessions.forEach(s => doc.fontSize(11).text(`Sesión ${s.numero} - ${s.fecha}`));
        doc.moveDown();
        doc.fontSize(13).text('Pagos', { underline: true });
        payments.forEach(p => doc.fontSize(11).text(`${p.fecha}: $${p.monto} ${p.notas || ''}`));
        doc.end();
      });
    });
  });
});

app.listen(PORT, () => {
  console.log(`Servidor en puerto ${PORT}`);
  console.log(`Contraseña: ${PASSWORD}`);
});
