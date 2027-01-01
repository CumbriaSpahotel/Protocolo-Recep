// ============================================================
// CHATBOT DE PROTOCOLOS (IA) — script independiente
// ============================================================
// Va en un proyecto NUEVO de script.google.com. No sustituye al script de
// los comentarios: ese se queda como está.
//
// La clave de Gemini NO se escribe aquí. Se guarda en:
//   Configuración del proyecto > Propiedades del script > GEMINI_API_KEY
//
// Implementar > Nueva implementación > Aplicación web
//   Ejecutar como: Yo   |   Quién tiene acceso: Cualquier usuario
// ============================================================

const MODEL = 'gemini-flash-lite-latest';
const MAX_PER_MINUTE = 10;   // Preguntas por minuto entre todos
const MAX_PER_DAY = 300;     // Preguntas por día entre todos
const MAX_CHARS = 80000;     // Tamaño máximo de una petición
const RULES = 'Eres el asistente de recepción de los hoteles Sercotel Guadiana y Cumbria Spa & Hotel. ' +
  'Responde solo sobre sus protocolos y el trabajo diario del hotel, usando la documentación recibida. ' +
  'Si te piden cualquier otra cosa, di amablemente que solo ayudas con los protocolos del hotel.';

function doGet() {
  return json_({ ok: true, servicio: 'Chatbot de protocolos' });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length > MAX_CHARS) return error_('La pregunta es demasiado larga.');

    const body = JSON.parse(raw);
    if (body.action !== 'gemini_chat' || !Array.isArray(body.contents) || !body.contents.length) {
      return error_('Petición no válida.');
    }

    const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
    if (!key) return error_('Falta la clave GEMINI_API_KEY en las propiedades del script.');
    if (!allowRequest_()) return error_('El asistente ha recibido muchas preguntas. Inténtalo más tarde.');

    const response = UrlFetchApp.fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent',
      {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-goog-api-key': key },
        payload: JSON.stringify({
          systemInstruction: { parts: [{ text: RULES }] },
          contents: body.contents,
          generationConfig: { temperature: 0.35, maxOutputTokens: 1500, topP: 0.9 }
        }),
        muteHttpExceptions: true
      }
    );
    return json_(JSON.parse(response.getContentText()));
  } catch (err) {
    console.error(err);
    return error_('El asistente no está disponible en este momento.');
  }
}

// Evita que alguien de fuera agote el cupo gratuito
function allowRequest_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return false;
  try {
    const now = new Date();
    const cache = CacheService.getScriptCache();
    const minuteKey = 'm' + Math.floor(now.getTime() / 60000);
    const dayKey = Utilities.formatDate(now, 'Europe/Madrid', 'yyyyMMdd');
    const props = PropertiesService.getScriptProperties();
    const saved = (props.getProperty('USO_DIARIO') || '').split(':');

    const minuteCount = Number(cache.get(minuteKey) || 0);
    const dayCount = saved[0] === dayKey ? Number(saved[1]) : 0;
    if (minuteCount >= MAX_PER_MINUTE || dayCount >= MAX_PER_DAY) return false;

    cache.put(minuteKey, String(minuteCount + 1), 120);
    props.setProperty('USO_DIARIO', dayKey + ':' + (dayCount + 1));
    return true;
  } finally {
    lock.releaseLock();
  }
}

// Ejecútala una vez desde el editor: pide el permiso y comprueba la clave
function probar() {
  const res = doPost({ postData: { contents: JSON.stringify({
    action: 'gemini_chat',
    contents: [{ role: 'user', parts: [{ text: 'Responde solo: funciona' }] }]
  }) } });
  const data = JSON.parse(res.getContent());
  console.log(data.error ? 'ERROR: ' + data.error.message : 'Respuesta: ' + data.candidates[0].content.parts[0].text);
}

function error_(message) {
  return json_({ error: { message: message } });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
