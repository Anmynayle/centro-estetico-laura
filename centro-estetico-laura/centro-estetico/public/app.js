const searchInput = document.getElementById('search');
const listSection = document.getElementById('list-section');
const detailSection = document.getElementById('detail-section');
const formSection = document.getElementById('form-section');
const patientsList = document.getElementById('patients-list');

let currentPatientId = null;

searchInput.addEventListener('input', () => loadPatients(searchInput.value));

async function loadPatients(q = '') {
  const res = await fetch(`/api/patients?q=${encodeURIComponent(q)}`);
  const data = await res.json();
  patientsList.innerHTML = data.length === 0
    ? '<p style="color:#666;padding:1rem;">No se encontraron pacientes.</p>'
    : data.map(p => `
      <div class="card" onclick="showDetail(${p.id})">
        <div class="info">
          <strong>${p.nombre} ${p.apellido || ''}</strong>
          <div class="meta">
            ${p.telefono ? 'Tel: ' + p.telefono + ' · ' : ''}
            ${p.tratamiento || 'Sin tratamiento'}
          </div>
        </div>
        <div class="badge ${p.sesiones_restantes <= 2 ? 'warn' : ''}">
          ${p.sesiones_realizadas}/${p.paquete_sesiones} · Quedan ${p.sesiones_restantes}
        </div>
      </div>
    `).join('');
}

async function showDetail(id) {
  currentPatientId = id;
  const res = await fetch(`/api/patients/${id}`);
  const p = await res.json();

  const clinicos = [
    ['Cardiacas', p.cardiacas], ['Hematológicas', p.hematologicas], ['Tabaco', p.tabaco],
    ['Renales', p.renales], ['Neurológicas', p.neurologicas], ['Alcohol', p.alcohol],
    ['Circulación', p.circulacion], ['Presión', p.presion], ['Drogas', p.drogas],
    ['Pulmonares', p.pulmonares], ['Problemas de piel', p.piel], ['Biopolímeros', p.biopolimeros],
    ['Digestivas', p.digestivas], ['Convulsiones', p.convulsiones], ['Hepatitis', p.hepatitis],
    ['Endocrinas', p.endocrinas], ['Marcapaso', p.marcapaso]
  ].filter(c => c[1]).map(c => c[0]).join(', ') || 'Ninguno';

  const zonas = [
    'Busto', 'Cadera', 'Cintura', 'Brazo D', 'Brazo I',
    'Abdomen', 'Muslo De', 'Muslo Iz', 'Pantorrilla De', 'Pantorrilla Iz'
  ];

  const medidasHtml = zonas.map(z => {
    const key = z.toLowerCase().replace(/ /g, '_');
    const m = p.medidas[key] || {};
    return `<tr>
      <td>${z}</td>
      <td>${m.inicio || '-'}</td>
      <td>${m.medio || '-'}</td>
      <td>${m.final || '-'}</td>
    </tr>`;
  }).join('');

  detailSection.innerHTML = `
    <div class="detail-header">
      <div>
        <button class="secondary" onclick="hideDetail()">← Volver a la lista</button>
        <h2 style="margin:0.8rem 0 0.3rem;">${p.nombre} ${p.apellido || ''}</h2>
        <div class="remaining-big">Sesiones: <span>${p.sesiones_realizadas}</span> de ${p.paquete_sesiones} · Quedan <span>${p.sesiones_restantes}</span></div>
      </div>
      <div>
        <button onclick="editPatient(${p.id})">Editar</button>
        <button class="danger" onclick="deletePatient(${p.id})">Eliminar</button>
      </div>
    </div>

    <div class="form-section">
      <h3>Datos del paciente</h3>
      <div class="form-grid">
        <div><strong>Cédula:</strong> ${p.cedula || '-'}</div>
        <div><strong>Teléfono:</strong> ${p.telefono || '-'}</div>
        <div><strong>Sexo:</strong> ${p.sexo || '-'}</div>
        <div><strong>Edad:</strong> ${p.edad || '-'}</div>
        <div><strong>Estatura:</strong> ${p.estatura || '-'}</div>
        <div><strong>Peso:</strong> ${p.peso || '-'}</div>
        <div><strong>Tipo sangre:</strong> ${p.tipo_sangre || '-'}</div>
        <div><strong>Operaciones:</strong> ${p.operaciones ? 'Sí' : 'No'}</div>
        <div style="grid-column:1/-1"><strong>Dirección:</strong> ${p.direccion || '-'}</div>
      </div>
    </div>

    <div class="form-section">
      <h3>Datos clínicos positivos</h3>
      <p>${clinicos}</p>
    </div>

    <div class="form-section">
      <h3>Medidas</h3>
      <table class="medidas-table">
        <thead><tr><th>Zona</th><th>Inicio</th><th>Medio</th><th>Final</th></tr></thead>
        <tbody>${medidasHtml}</tbody>
      </table>
    </div>

    <div class="form-section">
      <h3>Diagnóstico y Tratamiento</h3>
      <p><strong>Diagnóstico:</strong> ${p.diagnostico || '-'}</p>
      <p><strong>Tratamiento:</strong> ${p.tratamiento || '-'}</p>
      <p><strong>Consentimiento firmado:</strong> ${p.consentimiento ? 'Sí' : 'No'}</p>
    </div>

    <div class="form-section sessions-box">
      <h3>Sesiones realizadas</h3>
      <div id="sessions-container">
        ${p.sessions.length === 0 ? '<p>No hay sesiones registradas.</p>' :
          p.sessions.map(s => `
            <div class="session-row">
              <span>Sesión ${s.numero} — ${s.fecha} ${s.notas ? '(' + s.notas + ')' : ''}</span>
              <button class="small danger" onclick="deleteSession(${s.id})">Quitar</button>
            </div>
          `).join('')}
      </div>
      <button style="margin-top:1rem;" onclick="addSession(${p.id})">+ Marcar nueva sesión</button>
    </div>
  `;

  listSection.classList.add('hidden');
  formSection.classList.add('hidden');
  detailSection.classList.remove('hidden');
}

function hideDetail() {
  detailSection.classList.add('hidden');
  listSection.classList.remove('hidden');
  loadPatients(searchInput.value);
}

async function addSession(patientId) {
  const numero = prompt('Número de sesión:');
  if (!numero) return;
  const fecha = prompt('Fecha (AAAA-MM-DD):', new Date().toISOString().slice(0, 10));
  if (!fecha) return;
  const notas = prompt('Notas (opcional):') || '';

  await fetch(`/api/patients/${patientId}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ numero: parseInt(numero), fecha, notas })
  });
  showDetail(patientId);
}

async function deleteSession(sessionId) {
  if (!confirm('¿Quitar esta sesión?')) return;
  await fetch(`/api/sessions/${sessionId}`, { method: 'DELETE' });
  if (currentPatientId) showDetail(currentPatientId);
}

async function deletePatient(id) {
  if (!confirm('¿Eliminar esta paciente y todas sus sesiones? Esta acción no se puede deshacer.')) return;
  await fetch(`/api/patients/${id}`, { method: 'DELETE' });
  hideDetail();
}

function showNewForm() {
  renderForm();
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
}

async function editPatient(id) {
  const res = await fetch(`/api/patients/${id}`);
  const p = await res.json();
  renderForm(p);
  listSection.classList.add('hidden');
  detailSection.classList.add('hidden');
  formSection.classList.remove('hidden');
}

function renderForm(p = null) {
  const isEdit = !!p;
  const zonas = [
    'Busto', 'Cadera', 'Cintura', 'Brazo D', 'Brazo I',
    'Abdomen', 'Muslo De', 'Muslo Iz', 'Pantorrilla De', 'Pantorrilla Iz'
  ];

  const medidasRows = zonas.map(z => {
    const key = z.toLowerCase().replace(/ /g, '_');
    const m = (p && p.medidas && p.medidas[key]) || {};
    return `
      <tr>
        <td>${z}</td>
        <td><input type="text" name="med_${key}_inicio" value="${m.inicio || ''}" placeholder="cm"></td>
        <td><input type="text" name="med_${key}_medio" value="${m.medio || ''}" placeholder="cm"></td>
        <td><input type="text" name="med_${key}_final" value="${m.final || ''}" placeholder="cm"></td>
      </tr>`;
  }).join('');

  const clinicos = [
    ['cardiacas', 'E. Cardiacas'], ['hematologicas', 'E. Hematológicas'], ['tabaco', 'Tabaco'],
    ['renales', 'E. Renales'], ['neurologicas', 'E. Neurológicas'], ['alcohol', 'Alcohol'],
    ['circulacion', 'E. Circulación'], ['presion', 'E. de Presión'], ['drogas', 'Drogas'],
    ['pulmonares', 'E. Pulmonares'], ['piel', 'Problemas de piel'], ['biopolimeros', 'Biopolímeros'],
    ['digestivas', 'E. Digestivas'], ['convulsiones', 'Convulsiones'], ['hepatitis', 'Hepatitis'],
    ['endocrinas', 'E. Endocrinas'], ['marcapaso', 'Marcapaso']
  ];

  formSection.innerHTML = `
    <div class="toolbar">
      <h2>${isEdit ? 'Editar paciente' : 'Nueva paciente'}</h2>
      <button class="secondary" onclick="cancelForm()">Cancelar</button>
    </div>

    <form id="patient-form" onsubmit="savePatient(event, ${isEdit ? p.id : 'null'})">
      <div class="form-section">
        <h3>Datos del paciente</h3>
        <div class="form-grid">
          <div><label>Nombre *</label><input name="nombre" required value="${p?.nombre || ''}"></div>
          <div><label>Apellido</label><input name="apellido" value="${p?.apellido || ''}"></div>
          <div><label>Fecha</label><input name="fecha" type="date" value="${p?.fecha || ''}"></div>
          <div><label>Cédula</label><input name="cedula" value="${p?.cedula || ''}"></div>
          <div><label>Teléfono</label><input name="telefono" value="${p?.telefono || ''}"></div>
          <div><label>Sexo</label>
            <select name="sexo">
              <option value="">-</option>
              <option value="F" ${p?.sexo === 'F' ? 'selected' : ''}>Femenino</option>
              <option value="M" ${p?.sexo === 'M' ? 'selected' : ''}>Masculino</option>
            </select>
          </div>
          <div><label>Estatura</label><input name="estatura" value="${p?.estatura || ''}"></div>
          <div><label>Peso</label><input name="peso" value="${p?.peso || ''}"></div>
          <div><label>Tipo de sangre</label><input name="tipo_sangre" value="${p?.tipo_sangre || ''}"></div>
          <div><label>Edad</label><input name="edad" type="number" value="${p?.edad || ''}"></div>
          <div><label>Operaciones</label>
            <select name="operaciones">
              <option value="0" ${!p?.operaciones ? 'selected' : ''}>No</option>
              <option value="1" ${p?.operaciones ? 'selected' : ''}>Sí</option>
            </select>
          </div>
          <div style="grid-column:1/-1"><label>Dirección</label><input name="direccion" value="${p?.direccion || ''}"></div>
        </div>
      </div>

      <div class="form-section">
        <h3>Datos clínicos (marca los que apliquen)</h3>
        <div class="checkbox-group">
          ${clinicos.map(([key, label]) => `
            <label class="checkbox-item">
              <input type="checkbox" name="${key}" ${p && p[key] ? 'checked' : ''}> ${label}
            </label>
          `).join('')}
        </div>
      </div>

      <div class="form-section">
        <h3>Medidas (cm)</h3>
        <table class="medidas-table">
          <thead><tr><th>Zona</th><th>Inicio</th><th>Medio</th><th>Final</th></tr></thead>
          <tbody>${medidasRows}</tbody>
        </table>
      </div>

      <div class="form-section">
        <h3>Diagnóstico y Tratamiento</h3>
        <div class="form-grid">
          <div style="grid-column:1/-1"><label>Diagnóstico</label><textarea name="diagnostico">${p?.diagnostico || ''}</textarea></div>
          <div style="grid-column:1/-1"><label>Tratamiento</label><input name="tratamiento" value="${p?.tratamiento || ''}"></div>
          <div><label>Paquete de sesiones</label><input name="paquete_sesiones" type="number" value="${p?.paquete_sesiones || 10}"></div>
          <div>
            <label class="checkbox-item" style="margin-top:1.6rem;">
              <input type="checkbox" name="consentimiento" ${p?.consentimiento ? 'checked' : ''}> Consentimiento firmado
            </label>
          </div>
        </div>
      </div>

      <div style="margin-top:1rem;">
        <button type="submit">${isEdit ? 'Guardar cambios' : 'Crear paciente'}</button>
      </div>
    </form>
  `;
}

function cancelForm() {
  formSection.classList.add('hidden');
  listSection.classList.remove('hidden');
}

async function savePatient(e, id) {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const data = {};

  // Campos normales
  for (const [key, value] of fd.entries()) {
    if (key.startsWith('med_')) continue;
    if (form.elements[key]?.type === 'checkbox') {
      data[key] = form.elements[key].checked;
    } else {
      data[key] = value;
    }
  }

  // Medidas
  const medidas = {};
  const zonasKeys = ['busto','cadera','cintura','brazo_d','brazo_i','abdomen','muslo_de','muslo_iz','pantorrilla_de','pantorrilla_iz'];
  zonasKeys.forEach(key => {
    medidas[key] = {
      inicio: fd.get(`med_${key}_inicio`) || '',
      medio: fd.get(`med_${key}_medio`) || '',
      final: fd.get(`med_${key}_final`) || ''
    };
  });
  data.medidas = medidas;

  // Checkboxes clínicos (los que no vinieron en FormData porque no están checked)
  const clinicosKeys = ['cardiacas','hematologicas','tabaco','renales','neurologicas','alcohol','circulacion','presion','drogas','pulmonares','piel','biopolimeros','digestivas','convulsiones','hepatitis','endocrinas','marcapaso','operaciones','consentimiento'];
  clinicosKeys.forEach(k => {
    if (data[k] === undefined) data[k] = false;
  });

  const method = id ? 'PUT' : 'POST';
  const url = id ? `/api/patients/${id}` : '/api/patients';

  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });

  if (res.ok) {
    formSection.classList.add('hidden');
    listSection.classList.remove('hidden');
    loadPatients();
    alert(id ? 'Paciente actualizada' : 'Paciente creada correctamente');
  } else {
    alert('Error al guardar');
  }
}

// Cargar al inicio
loadPatients();
