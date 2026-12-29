# StudyHub

🌐 [English](README.md) | [Português (BR)](README.pt-BR.md) | **Español**

**Tu fuente única de verdad para estudiar.**

StudyHub es un espacio de estudio autoalojado y libre de distracciones que reúne tus **notas en Markdown + LaTeX**, **lienzos de escritura a mano (Canvas)**, **PDFs**, **grabaciones de audio**, **clases de YouTube**, **fotos de pizarra** y **enlaces web** — respaldado en **tu propio Google Drive** y asistido por **Gemini**.

> **Nota:** Este repositorio es una **versión lista para descargar y desplegar**. Siéntete libre de descargarlo, hacer fork o clonarlo para alojar tu propia instancia privada — no se aceptan ediciones directas ni pull requests en este repositorio.

---

## Capturas de Pantalla

| Espacio de Trabajo y Barra Lateral Redimensionable | Subsecciones Anidadas y Breadcrumbs |
| :---: | :---: |
| ![Workspace](docs/screenshots/workspace.png) | ![Subsecciones](docs/screenshots/subsections.png) |

| Editor Dividido de Notas y LaTeX | Panel del Asistente Gemini |
| :---: | :---: |
| ![Editor LaTeX](docs/screenshots/latex-editor.png) | ![Panel Gemini](docs/screenshots/gemini-assistant.png) |

| Reproductor de YouTube + Notas con Timestamp | Reproductor de Audio + Transcripción Literal |
| :---: | :---: |
| ![YouTube](docs/screenshots/youtube-notes.png) | ![Transcripción de Audio](docs/screenshots/audio-transcription.png) |

---

## Características Principales

- **Organización Estructurada y Personalizable:**
  - Crea, renombra, cambia el color/ícono y elimina categorías principales (**Classes**, **Topics**, **Projects** o categorías personalizadas), con **Subsecciones** anidadas ilimitadas (`parentId`), breadcrumbs clicables, contadores acumulados, **Fijados (Pinned)** y **Borradores (Sketch)**.
  - **Reorganización arrastrando y soltando (Drag & Drop)** para categorías principales y secciones/subsecciones hermanas (manteniendo su jerarquía raíz), con orden personalizado (`order`) guardado localmente y sincronizado con Google Drive.
  - **Eliminación segura de secciones/subsecciones:** elige entre eliminar solo la sección (subiendo los archivos a la sección padre o Borradores) o eliminar la sección junto con todas sus subsecciones, elementos y archivos en Drive.
  - **Búsqueda Global (`Ctrl+K`):** busca tanto **Secciones/Subsecciones** (sin distinguir acentos ni mayúsculas, con clic directo para abrir) como todos los elementos de estudio.
- **Notas + LaTeX en Vivo:**
  - Editor Markdown con vista dividida redimensionable (`Editar` / `Dividir` / `Vista previa`), ecuaciones **KaTeX** en línea (`$...$`) y en bloque (`$$...$$`), **tablas GFM con bordes completos**, barra de fragmentos matemáticos, `[[Wiki-links]]` clicables y sangría de primera línea + `Tab` / `Shift+Tab`.
  - **Abrir Pestaña (`Open Tab`):** abre una vista previa ampliada y actualizada en tiempo real en otra pestaña del navegador (refleja ediciones y cambios de tema al instante).
  - **Exportación a PDF vectorial** conservando ecuaciones, sangrías y bordes de tablas.
- **Grafo de Conocimiento Interactivo y Organización con Doble Dirección (Temas, Profundidad y Puentes):**
  - Accesible desde el icono de grafo entre la búsqueda y el Calendario (al cerrarlo vuelves exactamente a la sección/archivo abierto), con modos **Conceptos y Profundidad** (rutas orgánicas flexibles de 2 a 4 niveles con cobertura **Base / Intermedio / Avanzado**) y **Secciones y Puentes**.
  - **Barra Lateral Dual (`Secciones` | `Grafo`):** alterna en la parte superior de la barra izquierda entre tu árbol manual de Secciones y el árbol temático del Grafo (contraído por defecto, arrastrar y soltar entre hermanos en cualquier nivel sincronizado en Drive, orden alfabético para nuevas ramas, breadcrumbs y tarjetas interactivas de subtemas) — cada archivo conserva ambas direcciones de forma independiente.
  - **Mapeo incremental con IA (bajo consumo de tokens):** analiza solo archivos nuevos/editados con resúmenes compactos + tu vocabulario de rutas y conceptos existente, guardando `aiContext` en cada ítem y sincronizando automáticamente vía `index.json` en Google Drive.
  - Conecta archivos relacionados de distintas secciones mediante conceptos de IA, etiquetas, `[[Wiki-links]]` y similitud local — además de **sugerencias de prerrequisitos y profundización con IA** con creación en 1 clic de **`+ Nota en Sketch`** (pre-mapeada) o subsección.
- **Calendario de Estudios + Planificador de Temario con IA:**
  - Calendario mensual accesible junto a la barra de búsqueda (al cerrarlo vuelves exactamente a la sección/archivo que tenías abierto) con creación/edición manual (`Estudio`, `Examen`, `Tarea`, `Repaso`), marcado de completados, filtro por sección y sincronización con Google Drive.
  - **Plan con IA (Temarios Vinculados y Re-sincronización Inteligente):** sube un nuevo temario (`PDF`, `Imagen`, `.txt`, `.md`) — guardado automáticamente en la sección y sincronizado con Google Drive — o elige un archivo ya guardado en StudyHub. Cada evento queda vinculado al archivo fuente (`sourceItemId`); si editas o reemplazas el temario después, StudyHub lo resalta y permite a Gemini actualizar las actividades pendientes preservando las ya completadas — o eliminar el archivo junto con todas sus tareas vinculadas en un clic.
  - **Temporizador de Estudio:** botón en la barra superior junto al Calendario con modo **Temporizador** (atajos `5/15/25/45/60m` + minutos personalizados) y **Cronómetro**, lectura en vivo y alerta sonora suave opcional.
- **Calculadora Científica Flotante + Graficador de Funciones:**
  - Ventana flotante arrastrable y redimensionable verticalmente con cambio `DEG`/`RAD`, cierre automático de paréntesis en funciones e historial clicable.
  - **Solucionador de Ecuaciones (`f(x) = 0`):** escribe cualquier expresión con `x` (ej.: `x^2 - 4`, `cos(x)`, `2x + 1 = 5`) para encontrar raíces reales y graficar automáticamente la curva con las raíces resaltadas en la pestaña **Gráfico**.
  - **Graficador Interactivo:** grafica hasta 5 funciones `f(x)` simultáneas con arrastre (pan), zoom con rueda del ratón y lectura de coordenadas `(x, y)` al pasar el cursor.
  - **Guardar en la Sección:** exporta todo el historial de cálculos como una nota con tabla Markdown o el gráfico como imagen PNG directamente a la sección activa.
- **Lienzo de Escritura a Mano (Canvas):** Lienzo sensible a la presión para lápiz/stylus (lápiz, resaltador, borrador, colores, tamaño, deshacer/rehacer) con fondos **cuadriculado / rayado / en blanco**. Guarda PNGs en Google Drive y convierte escritura a mano en LaTeX con Gemini Vision.
- **PDF, Audio, YouTube, Imágenes y Enlaces:**
  - Carga arrastrando y soltando para PDFs, audios (`.mp3`, `.wav`, `.ogg`, `.opus`, `.oga`, `.m4a`, `.aac`, `.flac`, `.wma`, `.webm`), imágenes y notas `.md`/`.txt`, además de un **panel lateral de Anotaciones y Notas redimensionable**.
  - **PDFs:** visor integrado con anotaciones por página (`p.12`), botón **Abrir en Ventana** para lectura cómoda en ventana separada y lectura nativa por Gemini.
  - **Audio:** grabación en vivo desde el micrófono, subida, reproducción con timestamps clicables y **transcripción literal** en un clic directo al cuadro buscable de **Transcripción**.
  - **YouTube:** reproductor integrado con la YouTube IFrame API, **seguimiento en vivo del tiempo** (acompaña reproducción y pausa automáticamente), salto instantáneo (`seekTo`), título automático del video y anotaciones `mm:ss` clicables (copia en `.md` dentro de `notes/` en Drive).
  - **Enlaces Web:** título automático desde la URL/página, **resumen conciso con IA** en un clic (refinando el título y reemplazando las notas) y botón **Crear Nota** (también con copia en `.md` dentro de `notes/` en Drive).
  - **Imágenes / Pizarras:** visor a tamaño completo + **Descargar** y **Extraer Texto / LaTeX** en un clic.
- **Temas e Idiomas:**
  - Botón rápido en la barra superior para alternar entre los temas **Oscuro**, **Claro** y **Gris**.
  - Interfaz disponible en **Inglés**, **Portugués** y **Español** (desde Configuración).
- **Asistente Gemini Integrado:**
  - Modos **Este Elemento** (adjunta nativamente PDFs, imágenes o audios abiertos), **Mi Biblioteca** (busca en notas, transcripciones y anotaciones) y **Web** (búsqueda en Google).
  - Acciones rápidas: **Crear Nota**, **Insertar en nota** y **Guardar en Transcripción**.
- **Sandbox `/demo` Integrado:**
  - Visitar `/demo` abre un **sandbox 100% aislado en el navegador** con datos de ejemplo e IA simulada (cero llamadas a tu servidor, Google Drive o clave de Gemini).
  - Los visitantes pueden pegar opcionalmente su propia clave gratuita de Gemini en Configuración del Demo (las llamadas van directamente del navegador a Google).
- **Seguridad y Propiedad de los Datos:**
  - **Bloqueo con contraseña** opcional (`APP_PASSWORD`) + **2FA con Google Authenticator** (`TOTP_SECRET`, RFC 6238 puro, cero dependencias).
  - Límite de intentos por IP contra fuerza bruta (8 fallos → bloqueo de 5 minutos `429`), `crypto.timingSafeEqual`, cookies `HttpOnly` / `Secure` / `SameSite=Lax`, sanitización XSS con **DOMPurify**, validación CSRF `state` en OAuth y cabeceras de seguridad estándar.
  - Usa el alcance restringido **`drive.file`** de OAuth para que StudyHub solo acceda a su propia carpeta `StudyHub/`.
  - **Bloqueo de pestaña única** evita ediciones conflictivas en pestañas simultáneas del mismo navegador.

---

## Estructura de Almacenamiento en Google Drive

Todo se guarda en archivos estándar y legibles dentro de tu propio Google Drive — **sin dependencia de proveedor (zero vendor lock-in)**:

```text
StudyHub/
├── index.json   # Manifiesto completo (categorías, secciones y orden personalizado, elementos, eventos del calendario, anotaciones, IDs de Drive)
├── files/       # PDFs originales, fotos, audios y PNGs de canvas (carga incremental)
└── notes/       # Copias legibles en .md de notas, enlaces y videos de YouTube (incremental mediante noteSyncedAt)
```

**IndexedDB** local (Dexie) mantiene tu biblioteca en caché para velocidad instantánea sin conexión, mientras las ediciones se sincronizan de forma incremental con Google Drive (solo se suben binarios nuevos y canvas/notas modificados, y las eliminaciones mueven los archivos de forma segura a la **Papelera de Google Drive**).

Para un mapa técnico de la arquitectura y las reglas de sincronización, consulta [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Inicio Rápido: Ejecutar Localmente

### Requisitos
- **Node.js 18+** (probado con Node 20+)
- Opcional: una [Clave API gratuita de Gemini](https://aistudio.google.com/apikey)

### Pasos
```bash
git clone <tu-copia-de-este-repositorio>
cd studyhub
npm install
npm run build
npm start
```

Abre **`http://localhost:3005`**.

*(Opcionalmente, pega tu clave de Gemini directamente en **Configuración → Gemini**, o copia `.env.example` a `.env` y define `GEMINI_API_KEY` en el servidor.)*

Para desarrollo con recarga en caliente (dos terminales):
```bash
npm run dev:server   # API Express en http://localhost:3005
npm run dev          # Interfaz Vite en http://localhost:5173
```

---

## Guía Completa: Despliega Tu Propia Instancia Gratis (Render + Google Drive)

Sigue estos pasos para alojar tu propio StudyHub privado accesible desde **cualquier computadora, tablet o teléfono** por **$0/mes**.

### Paso 1 — Sube Tu Copia Privada a GitHub
Descarga o clona este repositorio y súbelo a un **nuevo repositorio privado** en tu cuenta de GitHub:
```bash
git remote set-url origin https://github.com/<tu-usuario>/<tu-repo-privado>.git
git push -u origin main
```

### Paso 2 — Obtén una Clave API Gratuita de Gemini
1. Ve a **[Google AI Studio](https://aistudio.google.com/apikey)**.
2. Haz clic en **Create API key** y copia la clave (`AIza...`).

### Paso 3 — Configura OAuth en Google Cloud (para Sincronización Permanente con Google Drive)
1. Ve a **[Google Cloud Console](https://console.cloud.google.com/)** y crea o selecciona un proyecto.
2. **Habilita la API de Google Drive:**
   *APIs y servicios → Biblioteca → busca **Google Drive API** → **Habilitar**.*
3. **Configura la Pantalla de Consentimiento OAuth:**
   *APIs y servicios → Pantalla de consentimiento OAuth → **Externo** → ingresa el nombre de la app (`StudyHub`) y tu correo → agrega tu Gmail en **Usuarios de prueba**.*
4. **Publica la App** *(importante — evita que el token expire cada 7 días)*:
   En la pantalla de consentimiento OAuth, haz clic en **Publicar aplicación**. *(No necesitas verificación de Google para uso personal — solo harás clic en "Avanzado → Continuar" una vez al iniciar sesión.)*
5. **Crea Credenciales OAuth:**
   *APIs y servicios → Credenciales → **Crear credenciales** → **ID de cliente OAuth** → Tipo: **Aplicación web**.*
   Guarda el **Client ID** (`xxxx.apps.googleusercontent.com`) y el **Client Secret**.

*(Agregarás la URL de Render en Orígenes y URIs de redireccionamiento justo después del Paso 5.)*

### Paso 4 — Genera Tu Secreto 2FA Opcional (`TOTP_SECRET`)
Si deseas **2FA con Google Authenticator** (muy recomendado para URLs públicas), ejecuta este comando **localmente** en tu equipo:

```powershell
node -e "const c=require('crypto'),a='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',b=c.randomBytes(20);let s='';for(let i=0;i<b.length;i+=5){let n=0n;for(let j=0;j<5;j++)n=(n<<8n)|BigInt(b[i+j]||0);for(let k=35;k>=0;k-=5)s+=a[Number((n>>BigInt(k))&31n)];}console.log(s);"
```

1. Abre **Google Authenticator** → **`+`** → **Ingresar una clave de configuración** (`Basada en la hora`).
2. Pega ese secreto de 32 caracteres y nómbralo `StudyHub`.
3. Guarda el mismo secreto para Render en el Paso 5. *(¡Nunca compartas este secreto!)*

### Paso 5 — Despliega en Render (Gratis)
1. Ve a **[dashboard.render.com](https://dashboard.render.com/)** → **New → Web Service**.
2. Conecta tu **repositorio privado de GitHub** (Render detecta `render.yaml` automáticamente).
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
3. Agrega estas **Environment Variables**:

| Variable | Requerida | Valor |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Sí | Tu clave de Google AI Studio (`AIza...`) |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` (predeterminado) |
| `APP_PASSWORD` | Muy recomendada | Una contraseña segura para proteger tu instancia |
| `TOTP_SECRET` | Recomendada | Tu secreto Base32 de 32 caracteres de Google Authenticator |
| `GOOGLE_CLIENT_ID` | Para sync Drive | Client ID OAuth Web de Google Cloud |
| `GOOGLE_CLIENT_SECRET` | Para sync Drive | Client Secret OAuth de Google Cloud |
| `GOOGLE_REFRESH_TOKEN` | Tras el Paso 6 | Refresh token permanente obtenido en el Paso 6 |
| `PUBLIC_URL` | No | URL base explícita si no deseas detección automática |

4. Haz clic en **Create Web Service** y espera ~2 minutos hasta que Render genere tu URL HTTPS (ej.: `https://tu-studyhub.onrender.com`).

### Paso 6 — Vincula Google Drive Permanentemente (Una Sola Vez)
1. Regresa a **Google Cloud Console → Credenciales → tu Client ID OAuth** y agrega:
   - **Orígenes de JavaScript autorizados:** `https://tu-studyhub.onrender.com`
   - **URIs de redireccionamiento autorizados:** `https://tu-studyhub.onrender.com/api/drive/callback`
2. Abre `https://tu-studyhub.onrender.com` e inicia sesión con tu `APP_PASSWORD` (+ código 2FA de 6 dígitos).
3. Ve a **Configuración → Google Drive → Connect Permanently**.
4. Inicia sesión con Google (haz clic en *Avanzado → Continuar* si aparece el aviso de app personal no verificada) y concede el permiso `drive.file`.
5. Copia el **`GOOGLE_REFRESH_TOKEN`** mostrado en pantalla y pégalo en **Render → Environment Variables → `GOOGLE_REFRESH_TOKEN`** → **Save & Deploy**.

¡Listo! A partir de ahora, StudyHub queda conectado permanentemente a tu Google Drive en cualquier dispositivo, navegador y redespliegue — **sin ventanas emergentes**.

---

## Stack Tecnológico

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, KaTeX, Marked, DOMPurify, Dexie (IndexedDB), Lucide Icons
- **Backend:** Node.js + Express (servidor SPA, proxy Gemini, OAuth permanente de Google Drive, contraseña + 2FA TOTP)
- **Almacenamiento:** Google Drive API v3 (alcance `drive.file`) + IndexedDB en el navegador
- **IA:** Gemini REST API (`gemini-3.5-flash-lite` predeterminado)

---

## Preguntas Frecuentes (FAQ)

- **¿El plan gratuito de Render entra en reposo?**
  Sí, tras ~15 minutos de inactividad. La primera carga después de una pausa tarda ~30–50 segundos en despertar; luego funciona rápido.
- **¿Qué pasa si elimino un archivo por error?**
  Las eliminaciones mueven los archivos a la **Papelera de Google Drive**, no los borran definitivamente. Puedes restaurarlos en cualquier momento desde Drive.
- **¿Puedo conservar mis datos si dejo de usar StudyHub?**
  Sí — cada nota (`.md`), PDF, archivo de audio, foto y PNG de canvas se guarda como archivo estándar dentro de tu carpeta `StudyHub/` en Google Drive.

---

## Licencia

Distribuido bajo la [Licencia MIT](LICENSE). Copyright (c) 2026 Rob Oliveira.

*Built by Antigravity, powered by Gemini · Orchestrated by Rob Oliveira*
