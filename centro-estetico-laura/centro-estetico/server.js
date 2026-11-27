const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database(path.join(__dirname, 'database.db'));

db.serialize(() => {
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
    -- Clínicos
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
    -- Medidas (JSON)
    medidas TEXT,
    diagnostico TEXT,
    tratamiento TEXT,
    paquete_sesiones INTEGER DEFAULT 10,
    consentimiento INTEGER DEFAULT 0,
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
});

// Listar / buscar pacientes
app.get('/api/patients', (req, res) => {
  const q = (req.query.q || '').trim();
  const sql = q
    ? `SELECT id, nombre, apellido, telefono, tratamiento, paquete_sesiones FROM patients 
       WHERE nombre LIKE ? OR apellido LIKE ? OR cedula LIKE ? OR telefono LIKE ? 
       ORDER BY nombre`
    : `SELECT id, nombre, apellido, telefono, tratamiento, paquete_sesiones FROM patients ORDER BY nombre`;

  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`] : [];

  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    // Contar sesiones de cada uno
    const promises = rows.map(p => new Promise(resolve => {
      db.get(`SELECT COUNT(*) as count FROM sessions WHERE patient_id = ?`, [p.id], (e, r) => {
        p.sesiones_realizadas = r ? r.count : 0;
        p.sesiones_restantes = (p.paquete_sesiones || 10) - p.sesiones_realizadas;
        resolve(p);
      });
    }));
    Promise.all(promises).then(() => res.json(rows));
  });
});

// Detalle de un paciente
app.get('/api/patients/:id', (req, res) => {
  db.get(`SELECT * FROM patients WHERE id = ?`, [req.params.id], (err, patient) => {
    if (err || !patient) return res.status(404).json({ error: 'Paciente no encontrado' });
    db.all(`SELECT * FROM sessions WHERE patient_id = ? ORDER BY numero`, [req.params.id], (err, sessions) => {
      patient.sessions = sessions || [];
      patient.medidas = patient.medidas ? JSON.parse(patient.medidas) : {};
      patient.sesiones_realizadas = patient.sessions.length;
      patient.sesiones_restantes = (patient.paquete_sesiones || 10) - patient.sesiones_realizadas;
      res.json(patient);
    });
  });
});

// Crear paciente
app.post('/api/patients', (req, res) => {
  const p = req.body;
  const medidas = JSON.stringify(p.medidas || {});

  const sql = `INSERT INTO patients (
    nombre, apellido, fecha, direccion, cedula, sexo, telefono, estatura, peso, tipo_sangre, edad, operaciones,
    cardiacas, hematologicas, tabaco, renales, neurologicas, alcohol, circulacion, presion, drogas,
    pulmonares, piel, biopolimeros, digestivas, convulsiones, hepatitis, endocrinas, marcapaso,
    medidas, diagnostico, tratamiento, paquete_sesiones, consentimiento
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

  const values = [
    p.nombre || '', p.apellido || '', p.fecha || '', p.direccion || '', p.cedula || '', p.sexo || '',
    p.telefono || '', p.estatura || '', p.peso || '', p.tipo_sangre || '', p.edad || null, p.operaciones ? 1 : 0,
    p.cardiacas ? 1 : 0, p.hematologicas ? 1 : 0, p.tabaco ? 1 : 0, p.renales ? 1 : 0, p.neurologicas ? 1 : 0,
    p.alcohol ? 1 : 0, p.circulacion ? 1 : 0, p.presion ? 1 : 0, p.drogas ? 1 : 0, p.pulmonares ? 1 : 0,
    p.piel ? 1 : 0, p.biopolimeros ? 1 : 0, p.digestivas ? 1 : 0, p.convulsiones ? 1 : 0, p.hepatitis ? 1 : 0,
    p.endocrinas ? 1 : 0, p.marcapaso ? 1 : 0,
    medidas, p.diagnostico || '', p.tratamiento || '', p.paquete_sesiones || 10, p.consentimiento ? 1 : 0
  ];

  db.run(sql, values, function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID, message: 'Paciente creada' });
  });
});

// Actualizar paciente
app.put('/api/patients/:id', (req, res) => {
  const p = req.body;
  const medidas = JSON.stringify(p.medidas || {});

  const sql = `UPDATE patients SET
    nombre=?, apellido=?, fecha=?, direccion=?, cedula=?, sexo=?, telefono=?, estatura=?, peso=?, tipo_sangre=?, edad=?, operaciones=?,
    cardiacas=?, hematologicas=?, tabaco=?, renales=?, neurologicas=?, alcohol=?, circulacion=?, presion=?, drogas=?,
    pulmonares=?, piel=?, biopolimeros=?, digestivas=?, convulsiones=?, hepatitis=?, endocrinas=?, marcapaso=?,
    medidas=?, diagnostico=?, tratamiento=?, paquete_sesiones=?, consentimiento=?
    WHERE id=?`;

  const values = [
    p.nombre, p.apellido, p.fecha, p.direccion, p.cedula, p.sexo, p.telefono, p.estatura, p.peso, p.tipo_sangre, p.edad, p.operaciones ? 1 : 0,
    p.cardiacas ? 1 : 0, p.hematologicas ? 1 : 0, p.tabaco ? 1 : 0, p.renales ? 1 : 0, p.neurologicas ? 1 : 0,
    p.alcohol ? 1 : 0, p.circulacion ? 1 : 0, p.presion ? 1 : 0, p.drogas ? 1 : 0, p.pulmonares ? 1 : 0,
    p.piel ? 1 : 0, p.biopolimeros ? 1 : 0, p.digestivas ? 1 : 0, p.convulsiones ? 1 : 0, p.hepatitis ? 1 : 0,
    p.endocrinas ? 1 : 0, p.marcapaso ? 1 : 0,
    medidas, p.diagnostico, p.tratamiento, p.paquete_sesiones || 10, p.consentimiento ? 1 : 0,
    req.params.id
  ];

  db.run(sql, values, function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Paciente actualizada' });
  });
});

// Eliminar paciente
app.delete('/api/patients/:id', (req, res) => {
  db.run(`DELETE FROM patients WHERE id = ?`, [req.params.id], err => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(`DELETE FROM sessions WHERE patient_id = ?`, [req.params.id]);
    res.json({ message: 'Paciente eliminada' });
  });
});

// Agregar sesión
app.post('/api/patients/:id/sessions', (req, res) => {
  const { numero, fecha, notas } = req.body;
  db.run(`INSERT INTO sessions (patient_id, numero, fecha, notas) VALUES (?,?,?,?)`,
    [req.params.id, numero, fecha, notas || ''],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});

// Eliminar sesión
app.delete('/api/sessions/:id', (req, res) => {
  db.run(`DELETE FROM sessions WHERE id = ?`, [req.params.id], err => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Sesión eliminada' });
  });
});

app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
