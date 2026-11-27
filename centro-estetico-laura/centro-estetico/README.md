# Centro Estético Laura Nuñez — Sistema de Historias Clínicas

Sistema completo para gestionar pacientes, historias clínicas y control de sesiones.

## Características
- Buscar paciente por nombre, apellido, cédula o teléfono
- Ver cuántas sesiones le quedan de un vistazo
- Formulario completo (datos personales + clínicos + medidas inicio/medio/final)
- Marcar sesiones realizadas con fecha
- Editar y eliminar pacientes

## Cómo usarlo en GitHub Codespaces

1. Sube esta carpeta a un repositorio de GitHub (o crea el repo y arrastra los archivos).
2. Abre el repositorio en Codespaces.
3. En la terminal ejecuta:

```bash
npm install
node server.js
```

4. Ve a la pestaña **Ports**, busca el puerto 3000 y ábrelo.

## Desplegar en Render.com (gratis)

1. Sube el código a GitHub.
2. En [render.com](https://render.com) → New Web Service → conecta el repo.
3. Build Command: `npm install`
4. Start Command: `node server.js`
5. Crear servicio.

> **Nota importante**: En el plan gratuito de Render el disco es efímero. Si reinicias el servicio se pierden los datos. Para uso real te recomiendo más adelante pasar a Supabase (Postgres) o Turso.

## Estructura
- `server.js` → Backend + base de datos SQLite
- `public/` → Interfaz web
- `database.db` → Se crea automáticamente al iniciar
