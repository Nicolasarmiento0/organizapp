# Guía de Configuración — Widgets iPhone para OrganizApp (\$0 USD)

Configuración completa de los **3 widgets** en tu iPhone usando **Scriptable** (gratis en App Store) + **Atajos de iOS** (nativo) conectados directamente a Cloudflare Workers + D1.

---

## Paso previo (1 minuto): Generar tu Widget Token en OrganizApp

1. Abre **OrganizApp** en tu iPhone (`https://organizapp.nsarmiento.workers.dev`).
2. Toca tu perfil/cuenta → **Widgets iPhone (Scriptable & Atajos)**.
3. Escribe un nombre (ej. `iPhone de Nico`) y toca **Generar**.
4. Tu token (`orgw_...`) se inyecta automáticamente en los botones **Copiar script** y **Copiar Header Authorization** dentro de ese mismo panel.

> [!NOTE]
> Este token **no caduca** al cerrar sesión en Safari/PWA y puedes revocarlo en 1 toque cuando quieras.

---

## Widget 1: Vista Mensual Calendario (Scriptable)

1. Instala **Scriptable** (gratis en App Store).
2. En OrganizApp → **Widgets iPhone**, toca **Copiar script Calendario Mensual** (o usa [organiza-calendario-mensual.js](../scriptable/organiza-calendario-mensual.js) pegando tu token).
3. En Scriptable toca **`+`** → pega el código → renombra el script a **`Organiza Calendario`**.
4. Toca **▶** para previsualizar que carga el mes actual con tus turnos, evaluaciones de Universidad y recordatorios.
5. En la Pantalla de Inicio del iPhone:
   - Mantén presionado el fondo → **`+`** → busca **Scriptable**.
   - Elige tamaño **Grande** (grilla mensual completa 6×7 + eventos de hoy abajo) o **Mediano** (grilla compacta + panel lateral Hoy).
   - Mantén presionado el widget → **Editar widget** → en **Script** selecciona **`Organiza Calendario`**.

---

## Widget 2: Insertar Nueva Nota (Atajos de iOS)

Permite escribir o **dictar por voz** una nota rápida sin abrir la app. Al guardarse en D1, aparece automáticamente en OrganizApp.

1. Abre la app **Atajos** en el iPhone → toca **`+`** → nombra el atajo exactamente:
   **`Organiza Nueva Nota`**
2. Agrega estas **4 acciones** en orden:
   1. **Solicitar entrada**:
      - Tipo: `Texto`
      - Mensaje: `¿Qué quieres anotar?`
   2. **Obtener contenido de URL**:
      - URL: `https://organizapp.nsarmiento.workers.dev/api/widgets/notes`
      - Método: `POST`
      - Encabezados (toca *Mostrar más*):
        - `Authorization` → `Bearer orgw_TU_TOKEN`
        - `Content-Type` → `application/json`
      - Cuerpo de la solicitud: `JSON`
        - Clave `text` (Texto) → variable **`Entrada proporcionada`**
        - *(Opcional)* Clave `mode` (Texto) → `note` (o `checklist` si quieres un atajo separado de Checklist)
        - *(Opcional)* Clave `tags` (Texto) → `rápida` (o `universidad`)
   3. **Obtener valor del diccionario**:
      - Clave: `message`
      - en: `Contenido de la URL`
   4. **Mostrar notificación**:
      - Texto: `Valor del diccionario`
      - Título: `OrganizApp`
3. Agrégalo como widget:
   - En la Pantalla de Inicio → **`+`** → **Atajos** → elige tamaño **Pequeño** (1 botón) o **Mediano** (si creas una carpeta `Organiza` con varios atajos: *Nota rápida*, *Checklist*, *Apunte U*).
   - También puedes ponerlo en la **Pantalla de Bloqueo**, **Centro de Control** o el **Botón de Acción** del iPhone.

---

## Widget 3: Marcar Hábito como Realizado (Atajos + Scriptable)

Combina la vista visual de rachas en **Scriptable** con ejecución en 1 toque mediante **Atajos de iOS**.

### Parte A — Crear el Atajo `Organiza Marcar Habito`
1. En la app **Atajos** → toca **`+`** → nómbralo **exactamente**:
   **`Organiza Marcar Habito`**
   *(El nombre debe coincidir exacto para que el toque desde Scriptable funcione).*
2. Agrega la lógica:
   - **Si** `Entrada de atajo` **tiene algún valor** *(cuando tocas un hábito directo desde el widget Scriptable)*:
     1. **Obtener contenido de URL**:
        - URL: `https://organizapp.nsarmiento.workers.dev/api/widgets/habits/toggle`
        - Método: `POST`
        - Encabezados:
          - `Authorization` → `Bearer orgw_TU_TOKEN`
          - `Content-Type` → `application/json`
        - Cuerpo JSON:
          - `habitId` (Texto) → `Entrada de atajo`
     2. **Obtener valor del diccionario**: clave `message` en `Contenido de la URL`.
     3. **Mostrar notificación**: `Valor del diccionario`.
   - **Si no** *(cuando lo tocas como botón/widget standalone para elegir de un menú)*:
     1. **Obtener contenido de URL**:
        - URL: `https://organizapp.nsarmiento.workers.dev/api/widgets/habits/today?tz=America/Santiago`
        - Método: `GET`
        - Encabezado: `Authorization` → `Bearer orgw_TU_TOKEN`
     2. **Obtener valor del diccionario**: clave `allLabels` (o `pendingLabels` si solo quieres ver pendientes) en `Contenido de la URL`.
     3. **Elegir de la lista**: `Valor del diccionario` (Mensaje: `¿Qué hábito completaste?`).
     4. **Obtener contenido de URL**:
        - URL: `https://organizapp.nsarmiento.workers.dev/api/widgets/habits/toggle`
        - Método: `POST`
        - Encabezados:
          - `Authorization` → `Bearer orgw_TU_TOKEN`
          - `Content-Type` → `application/json`
        - Cuerpo JSON:
          - `habitTitle` (Texto) → `Elemento elegido`
     5. **Obtener valor del diccionario**: clave `message` en `Contenido de la URL`.
     6. **Mostrar notificación**: `Valor del diccionario`.
   - **Fin de Si**

### Parte B — Añadir el widget visual en Scriptable
1. En OrganizApp → **Widgets iPhone**, toca **Copiar script Hábitos Hoy** (o usa [organiza-habitos.js](../scriptable/organiza-habitos.js)).
2. En Scriptable → **`+`** → pega el código → renombra a **`Organiza Hábitos`**.
3. Agrega un widget **Scriptable** tamaño **Mediano** (recomendado) o **Grande** en tu Pantalla de Inicio → selecciona **`Organiza Hábitos`**.
4. Al tocar cualquier hábito de la lista, iOS dispara `Organiza Marcar Habito` con el `habitId` correspondiente, actualiza D1, recalcula tu racha y muestra la confirmación al instante.
