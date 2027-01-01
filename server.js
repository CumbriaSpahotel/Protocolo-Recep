const express = require('express');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const multer = require('multer');
const nodemailer = require('nodemailer');
const https = require('https');

const app = express();
const PORT = 3001;

// Configurar almacenamiento de documentos
const uploadDir = path.join(__dirname, 'documentos');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir);
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'documentos/');
    },
    filename: (req, file, cb) => {
        // Limpiar el nombre del archivo para evitar problemas con espacios o tildes
        const safeName = file.originalname.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9.-]/g, '_');
        cb(null, Date.now() + '-' + safeName);
    }
});

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 20 * 1024 * 1024 } // 20MB limit
});

// Seguridad: solo las páginas servidas por este mismo servidor pueden usar la API. Sin esto,
// cualquier web abierta en el navegador podría guardar o publicar cambios.
app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
        let originHost = null;
        try { originHost = new URL(origin).host; } catch (e) {}
        if (originHost !== req.headers.host) {
            return res.status(403).json({ success: false, message: 'Origen no permitido' });
        }
    }
    next();
});
app.use(express.json({limit: '50mb'}));

// Cargar variables de entorno desde .env si existe
function loadEnv() {
    const envPath = path.join(__dirname, '.env');
    if (fs.existsSync(envPath)) {
        const envContent = fs.readFileSync(envPath, 'utf-8');
        envContent.split('\n').forEach(line => {
            const [key, ...valueParts] = line.split('=');
            if (key && valueParts.length > 0) {
                process.env[key.trim()] = valueParts.join('=').trim();
            }
        });
    }
}
loadEnv();

// Define API routes FIRST, then static files to avoid path collisions
const DATA_FILE = path.join(__dirname, 'data.js');
const COMMENTS_FILE = path.join(__dirname, 'comments_internal.json');

// Escribe en un temporal y lo renombra: un corte a mitad no deja el archivo incompleto
function writeFileAtomic(filePath, content) {
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, filePath);
}

// Lee todas las variables de data.js ejecutándolo en un contexto aislado. Lanza un error si está dañado.
function readDataFile() {
    const code = fs.readFileSync(DATA_FILE, 'utf-8').replace(/^\uFEFF/, '');
    const names = ['channels_config', 'protocols_data', 'navigation_config', 'home_config', 'cloud_config', 'menus_data', 'security_config', 'spa_navigation_config'];
    const pick = names.map(n => `${n}: typeof ${n} === 'undefined' ? null : ${n}`).join(', ');
    return JSON.parse(vm.runInNewContext(`${code}\n;JSON.stringify({ ${pick} })`, {}, { timeout: 5000 }));
}

function readComments() {
    return fs.existsSync(COMMENTS_FILE) ? JSON.parse(fs.readFileSync(COMMENTS_FILE, 'utf-8')) : [];
}

function newCommentId(comments) {
    return comments.reduce((max, c) => Math.max(max, Number(c.id) || 0), Date.now() - 1) + 1;
}

// comments.js es público: solo lleva los comentarios autorizados
function saveComments(comments) {
    writeFileAtomic(COMMENTS_FILE, JSON.stringify(comments, null, 2));
    const approved = comments.filter(c => c.status === 'approved');
    writeFileAtomic(path.join(__dirname, 'comments.js'), `const comments_data = ${JSON.stringify(approved, null, 2)};\n`);
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

app.get('/api/repo-status', (req, res) => {
    try {
        const { execSync } = require('child_process');
        const dataFilePath = path.join(__dirname, 'data.js');
        const dataJsMtime = fs.existsSync(dataFilePath) ? Math.floor(fs.statSync(dataFilePath).mtimeMs) : 0;
        let uncommittedCount = 0;
        let unpushedCount = 0;
        try {
            const porcelain = execSync('git status --porcelain', { cwd: __dirname, timeout: 4000 }).toString('utf8').trim();
            uncommittedCount = porcelain ? porcelain.split(/\r?\n/).filter(Boolean).length : 0;
        } catch (e) {}
        try {
            const ahead = execSync('git rev-list --count @{u}..HEAD', { cwd: __dirname, timeout: 4000 }).toString('utf8').trim();
            unpushedCount = parseInt(ahead, 10) || 0;
        } catch (e) {}
        res.json({
            success: true,
            dataJsMtime,
            uncommittedCount,
            unpushedCount,
            needsPublish: (uncommittedCount + unpushedCount) > 0
        });
    } catch (e) {
        res.json({ success: false, message: e.message });
    }
});

app.post('/api/save', (req, res) => {
    try {
        const data = req.body;
        
        // ====================================================================
        // CRITICAL: Read EXISTING data.js first to preserve data not being sent.
        // ====================================================================
        let existing = { channels: [], protocols: [], nav: {}, home: {}, cloud: { scriptUrl: '', sheetId: '', geminiApiKey: '' }, menus: [], security: { adminEmails: ['nataliohoteles@gmail.com'], rules: [{ section: '*', label: 'Plataforma General (Recepción)', accessKey: 'Recep2026!', allowedEmails: ['hcumbri@gmail.com', 'hotelguad@gmail.com', 'comunicaciones@hotelguadiana.es'] }, { section: '5.2', label: 'Cumbria Bienestar (Spa)', accessKey: 'Spa2026!', allowedEmails: ['cumbriaspa@gmail.com'] }], googleClientId: '', microsoftClientId: '', guestPasses: [] }, spaNav: [] };
        
        if (fs.existsSync(DATA_FILE)) {
            let stored;
            try {
                stored = readDataFile();
            } catch (parseErr) {
                // No seguir: se sobrescribiría data.js con secciones vacías
                console.error('❌ data.js no se puede leer; guardado cancelado:', parseErr.message);
                return res.status(500).json({ success: false, message: 'data.js está dañado y no se ha modificado para no perder datos. Detalle: ' + parseErr.message });
            }
            existing.channels = stored.channels_config || [];
            existing.protocols = stored.protocols_data || [];
            existing.nav = stored.navigation_config || {};
            existing.home = stored.home_config || {};
            existing.cloud = stored.cloud_config || existing.cloud;
            existing.menus = stored.menus_data || [];
            existing.security = stored.security_config || existing.security;
            existing.spaNav = stored.spa_navigation_config || [];
        }
        
        const defaultSpaNav = [
            { id: "procedimientos", name: "Procedimientos Spa", icon: "fa-spa", sections: ["5.2.1"], subfolders: [], links: [] },
            { id: "bonos", name: "Bonos", icon: "fa-ticket-alt", sections: ["5.2.2"], subfolders: [{ id: "bonos-externos", name: "BONOS EXTERNOS", sections: ["5.2.3", "5.2.11", "5.2.12", "5.2.13"] }], links: [] },
            { id: "manuales", name: "Manuales", icon: "fa-book", sections: ["5.2.4"], subfolders: [{ id: "gest-spa-zenith", name: "GEST-SPA / ZENITH", sections: ["5.2.5", "5.2.6", "5.2.7", "5.2.8", "5.2.9", "5.2.10"] }], links: [] }
        ];

        const isSet = (val) => val !== undefined && val !== null;
        const channels = isSet(data.channelsConfig) ? data.channelsConfig : existing.channels;
        let protocols = isSet(data.protocols) ? data.protocols : existing.protocols;
        if (Array.isArray(existing.protocols) && existing.protocols.length > 0 && Array.isArray(protocols)) {
            const incomingSections = new Set(protocols.map(p => String(p.section)));
            // Las secciones renumeradas a propósito desde el panel no se recuperan
            const removed = new Set((Array.isArray(data.removedSections) ? data.removedSections : []).map(String));
            const missing = existing.protocols.filter(p => !incomingSections.has(String(p.section)) && !removed.has(String(p.section)));
            if (missing.length > 0) {
                console.warn(`🛡️ Preservando ${missing.length} protocolos existentes ausentes en la petición:`, missing.map(m => m.section));
                protocols = [...protocols, ...missing];
            }
        }
        const nav = isSet(data.navConfig) ? data.navConfig : existing.nav;
        const home = isSet(data.homeConfig) ? data.homeConfig : existing.home;
        const menus = isSet(data.menusConfig) ? data.menusConfig : existing.menus;
        const security = isSet(data.securityConfig) ? data.securityConfig : existing.security;
        const spaNav = (isSet(data.spaNavConfig) && Array.isArray(data.spaNavConfig) && data.spaNavConfig.length > 0)
            ? data.spaNavConfig
            : ((Array.isArray(existing.spaNav) && existing.spaNav.length > 0) ? existing.spaNav : defaultSpaNav);
        
        // Cloud config merge
        const cloud = { ...existing.cloud };
        if (data.cloudConfig) {
            if (data.cloudConfig.scriptUrl !== undefined) cloud.scriptUrl = data.cloudConfig.scriptUrl;
            if (data.cloudConfig.sheetId !== undefined) cloud.sheetId = data.cloudConfig.sheetId;
            
            // SECURITY: If geminiApiKey is provided, save it to .env, NOT data.js
            if (data.cloudConfig.geminiApiKey !== undefined && data.cloudConfig.geminiApiKey.trim() !== "") {
                const newKey = data.cloudConfig.geminiApiKey.trim();
                const envPath = path.join(__dirname, '.env');
                let envLines = [];
                if (fs.existsSync(envPath)) {
                    envLines = fs.readFileSync(envPath, 'utf-8').split('\n');
                }
                
                let found = false;
                const newEnvLines = envLines.map(line => {
                    if (line.startsWith('GEMINI_API_KEY=')) {
                        found = true;
                        return `GEMINI_API_KEY=${newKey}`;
                    }
                    return line;
                });
                
                if (!found) {
                    newEnvLines.push(`GEMINI_API_KEY=${newKey}`);
                }
                
                fs.writeFileSync(envPath, newEnvLines.join('\n'), 'utf-8');
                process.env.GEMINI_API_KEY = newKey;
                console.log('🔐 Gemini API Key guardada de forma segura en .env');
            }
        }
        
        // ALWAYS keep geminiApiKey empty in data.js to prevent leaks
        cloud.geminiApiKey = "";

        let jsContent = '';
        jsContent += 'var channels_config = ' + JSON.stringify(channels, null, 2) + ';\n\n';
        jsContent += 'const protocols_data = ' + JSON.stringify(protocols, null, 2) + ';\n\n';
        jsContent += 'const navigation_config = ' + JSON.stringify(nav, null, 2) + ';\n\n';
        jsContent += 'const home_config = ' + JSON.stringify(home, null, 2) + ';\n\n';
        jsContent += 'var cloud_config = ' + JSON.stringify(cloud, null, 2) + ';\n\n';
        jsContent += 'const menus_data = ' + JSON.stringify(menus, null, 2) + ';\n\n';
        jsContent += 'var security_config = ' + JSON.stringify(security, null, 2) + ';\n\n';
        jsContent += 'var spa_navigation_config = ' + JSON.stringify(spaNav, null, 2) + ';\n\n';

        // Write without BOM - always use plain UTF-8
        writeFileAtomic(DATA_FILE, jsContent);

        // Compilar Tailwind CSS en segundo plano tras actualizar data.js
        try {
            const { exec } = require('child_process');
            exec('npx tailwindcss -i input.css -o tailwind.css', { cwd: __dirname }, (err, stdout, stderr) => {
                if (err) {
                    console.error('⚠️ Error al compilar Tailwind CSS:', err);
                } else {
                    console.log('⚡ Tailwind CSS compilado correctamente tras guardado');
                }
            });
        } catch (tailwindErr) {
            console.error('⚠️ Error iniciando compilación de Tailwind:', tailwindErr.message);
        }

        res.json({ success: true, message: 'Datos guardados correctamente (Secrets en .env)' });
    } catch (e) {
        console.error('❌ Error al guardar:', e);
        res.status(500).json({ success: false, message: e.message });
    }
});

app.post('/api/upload', upload.single('file'), (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No se ha seleccionado ningún archivo' });
        }
        
        console.log(`📁 Archivo subido: ${req.file.filename}`);
        res.json({ 
            success: true, 
            url: `documentos/${req.file.filename}`,
            name: req.file.originalname 
        });
    } catch (e) {
        console.error('❌ Error en upload:', e);
        res.status(500).json({ success: false, message: e.message });
    }
});

// Configure Email Transporter (Mock or real if credentials provided)
// For now, it will log to console if no credentials, but ready to use.
const transporter = nodemailer.createTransport({
    // Example: Gmail (needs App Password)
    /*
    service: 'gmail',
    auth: {
        user: 'tu-email@gmail.com',
        pass: 'tu-password'
    }
    */
    host: 'localhost', // Placeholder
    port: 1025,
    ignoreTLS: true
});

async function sendCommentNotification(comment, pTitle) {
    const mailOptions = {
        from: '"Protocolo Recep" <no-reply@hotelguadiana.es>',
        to: 'comunicaciones@hotelguadiana.es',
        subject: `Nuevo Comentario en: ${pTitle}`,
        text: `Hola,\n\nSe ha recibido un nuevo comentario para el protocolo "${pTitle}".\n\nAutor: ${comment.author}\nComentario: ${comment.text}\n\nPuedes moderarlo en el panel de administración.\n\nSaludos.`,
        html: `
            <div style="font-family: sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
                <h2 style="color: #0a6aa1;">Nuevo Comentario Recibido</h2>
                <p>Se ha recibido un nuevo comentario para el protocolo: <strong>${escapeHtml(pTitle)}</strong></p>
                <hr style="border: none; border-top: 1px solid #eee;">
                <p><strong>Autor:</strong> ${escapeHtml(comment.author)}</p>
                <p><strong>Comentario:</strong></p>
                <div style="background: #f9f9f9; padding: 15px; border-radius: 5px; font-style: italic;">
                    "${escapeHtml(comment.text)}"
                </div>
                <p style="margin-top: 20px;">
                    <a href="http://localhost:3001/admin.html" style="background: #0a6aa1; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Ir al Panel de Administración</a>
                </p>
            </div>
        `
    };

    try {
        // Since we don't have real SMTP yet, we'll log it but try to send
        console.log(`📧 Intentando enviar correo a comunicaciones@hotelguadiana.es...`);
        // await transporter.sendMail(mailOptions); // Uncomment when credentials are set
        console.log(`✅ Aviso de correo preparado para: ${comment.author}`);
    } catch (error) {
        console.error('❌ Error enviando email:', error);
    }
}

app.get('/api/comments/all', (req, res) => {
    try {
        res.json(readComments());
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

app.post('/api/comments/submit', (req, res) => {
    try {
        const { pId, pTitle, author, text } = req.body;
        if (!String(author || '').trim() || !String(text || '').trim()) {
            return res.status(400).json({ success: false, message: 'Faltan el autor o el texto del comentario' });
        }
        const comments = readComments();

        const newComment = {
            id: newCommentId(comments),
            pId,
            pTitle,
            author,
            text,
            date: req.body.date || new Date().toISOString(),
            status: 'pending', // Requires admin approval
            reply: null
        };

        comments.push(newComment);
        saveComments(comments);
        
        // Notify by email
        sendCommentNotification(newComment, pTitle);

        res.json({ success: true, message: 'Comentario enviado y pendiente de revisión' });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

app.post('/api/comments/moderate', (req, res) => {
    try {
        const { commentId, action, replyText } = req.body;
        const comments = readComments();
        const index = comments.findIndex(c => c.id === commentId);

        if (index === -1) {
            return res.status(404).json({ success: false, message: 'Comentario no encontrado' });
        }

        if (action === 'approve') {
            comments[index].status = 'approved';
            if (replyText) comments[index].reply = replyText;
        } else if (action === 'delete') {
            comments.splice(index, 1);
        } else if (action === 'reply') {
            comments[index].reply = replyText;
        } else if (action === 'reject') {
            comments[index].status = 'rejected';
        }

        saveComments(comments);

        res.json({ success: true, message: 'Operación realizada correctamente' });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

// Manual Admin Entry for comments received via email
app.post('/api/comments/create-manual', (req, res) => {
    try {
        const { pId, pTitle, author, text, date } = req.body;
        if (!String(author || '').trim() || !String(text || '').trim()) {
            return res.status(400).json({ success: false, message: 'Faltan el autor o el texto del comentario' });
        }
        const comments = readComments();

        const newComment = {
            id: newCommentId(comments),
            pId,
            pTitle,
            author,
            text,
            date: date || new Date().toISOString(),
            status: 'approved', // Automatically approved because it's from manual admin entry
            reply: null
        };

        comments.push(newComment);
        saveComments(comments);

        res.json({ success: true, message: 'Comentario registrado manualmente y publicado' });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

const { exec } = require('child_process');

app.post('/api/publish', (req, res) => {
    const commitMsg = `Update protocols: ${new Date().toLocaleString()}`;
    // Usamos comandos por separado para gestionar mejor los errores
    const add = 'git add .';
    const commit = `git commit -m "${commitMsg}"`;
    const push = 'git push origin main';
    
    console.log('🚀 Iniciando publicación en GitHub...');
    
    exec(add, { cwd: __dirname }, (addErr) => {
        if (addErr) {
            console.error(`❌ Error en Git Add: ${addErr.message}`);
            return res.status(500).json({ success: false, message: 'Error preparando archivos: ' + addErr.message });
        }

        exec(commit, { cwd: __dirname }, (commitErr, stdout) => {
            // El commit puede fallar si no hay cambios, lo cual es normal
            if (commitErr && !stdout.includes('nothing to commit') && !stdout.includes('nada para hacer')) {
                console.error(`❌ Error en Git Commit: ${commitErr.message}`);
                return res.status(500).json({ success: false, message: 'Error guardando cambios localmente: ' + commitErr.message });
            }
            
            // Intentar el pull primero para evitar conflictos de "fetch first"
            // Usamos --no-rebase o --rebase dependiendo de la preferencia, 
            // pero --rebase es más limpio si no hay conflictos reales.
            const pull = 'git pull origin main --rebase';
            exec(pull, { cwd: __dirname }, (pullErr, pullStdout, pullStderr) => {
                if (pullErr) {
                    console.error(`❌ Error en Git Pull: ${pullStderr || pullErr.message}`);
                    // Deshacer el rebase a medias; si no, bloquearía las siguientes publicaciones
                    return exec('git rebase --abort', { cwd: __dirname }, () => res.status(500).json({ success: false, message: 'Error sincronizando con GitHub (Pull). Prueba de nuevo en unos segundos: ' + (pullStderr || pullErr.message) }));
                }

                // Intentar el push
                exec(push, { cwd: __dirname }, (pushErr, pushStdout, pushStderr) => {
                    if (pushErr) {
                        console.error(`❌ Error en Git Push: ${pushStderr || pushErr.message}`);
                        return res.status(500).json({ success: false, message: 'Error subiendo a GitHub (Push). Revisa tu internet: ' + (pushStderr || pushErr.message) });
                    }
                    console.log(`✅ GitHub actualizado correctamente.`);
                    res.json({ success: true, message: 'Publicado en GitHub correctamente' });
                });
            });
        });
    });
});

// Proxy para sincronización con Google Sheets (evita CORS desde localhost)
const SYNC_START_HOSTS = ['script.google.com', 'docs.google.com'];
const isGoogleHost = (host) => /(^|\.)(google\.com|googleusercontent\.com)$/.test(host);

function fetchGoogle(url, redirectsLeft = 5) {
    return new Promise((resolve, reject) => {
        const target = new URL(url);
        if (target.protocol !== 'https:' || !isGoogleHost(target.hostname)) {
            return reject(new Error('Redirección no permitida'));
        }
        https.get(target, { headers: { 'Accept': 'application/json, text/csv, text/plain' } }, (response) => {
            const { statusCode, headers } = response;
            if (statusCode >= 300 && statusCode < 400 && headers.location) {
                response.resume();
                if (redirectsLeft === 0) return reject(new Error('Demasiadas redirecciones'));
                return resolve(fetchGoogle(new URL(headers.location, target).href, redirectsLeft - 1));
            }
            response.setEncoding('utf8');
            let body = '';
            response.on('data', chunk => body += chunk);
            response.on('end', () => {
                if (statusCode !== 200) return reject(new Error(`Google respondió con el código ${statusCode}`));
                resolve({ body, contentType: headers['content-type'] || '' });
            });
        }).on('error', reject);
    });
}

// CSV completo: admite comas, comillas y saltos de línea dentro de un campo
function parseCSV(csv) {
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < csv.length; i++) {
        const ch = csv[i];
        if (quoted) {
            if (ch === '"' && csv[i + 1] === '"') { field += '"'; i++; }
            else if (ch === '"') quoted = false;
            else field += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') { row.push(field); field = ''; }
        else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
        else if (ch !== '\r') field += ch;
    }
    if (field || row.length) { row.push(field); rows.push(row); }

    const headers = (rows.shift() || []).map(h => h.trim());
    return rows.filter(r => r.some(v => v.trim())).map(r => {
        const obj = {};
        headers.forEach((h, i) => { obj[h === 'timestamp' ? 'date' : h] = (r[i] || '').trim(); });
        return obj;
    });
}

app.get('/api/sync-cloud', async (req, res) => {
    let target;
    try { target = new URL(req.query.url); } catch (e) {
        return res.status(400).json({ success: false, message: 'Falta el parámetro url o no es válido' });
    }
    if (target.protocol !== 'https:' || !SYNC_START_HOSTS.includes(target.hostname)) {
        return res.status(403).json({ success: false, message: 'URL no permitida' });
    }
    try {
        const { body, contentType } = await fetchGoogle(target.href);
        if (contentType.includes('text/csv')) return res.json(parseCSV(body));
        try { return res.json(JSON.parse(body)); } catch (e) { throw new Error('Formato no válido'); }
    } catch (e) {
        res.status(502).json({ success: false, message: e.message });
    }
});

// Chatbot AI Proxy Endpoint (Hides API Key and follows Google's safety rules)
app.post('/api/chat', async (req, res) => {
    console.log(`[${new Date().toLocaleTimeString()}] 🤖 Chatbot Request Received`);
    try {
        const { contents, generationConfig, safetySettings } = req.body;
        
        // 1. Get API Key - Prioritize environment variable, then fallback to data.js
        let apiKey = process.env.GEMINI_API_KEY;
        
        if (!apiKey) {
            const dataFilePath = path.join(__dirname, 'data.js');
            if (fs.existsSync(dataFilePath)) {
                const fileContent = fs.readFileSync(dataFilePath, 'utf-8');
                const keyMatch = fileContent.match(/"geminiApiKey":\s*"([^"]+)"/);
                if (keyMatch) apiKey = keyMatch[1];
            }
        }

        if (!apiKey) {
            console.error('❌ No se encontró geminiApiKey en data.js');
            return res.status(401).json({ error: { message: "No se ha configurado ninguna Gemini API Key en el panel de administración." } });
        }

        // 2. Perform the request from the server side
        const apiUri = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${apiKey}`;
        
        const geminiRes = await fetch(apiUri, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents, generationConfig, safetySettings })
        });

        const data = await geminiRes.json();
        
        if (!geminiRes.ok) {
            console.error('❌ Error de la API de Gemini:', data);
        }

        res.status(geminiRes.status).json(data);

    } catch (e) {
        console.error('❌ Error in AI Proxy:', e);
        res.status(500).json({ error: { message: 'Error interno en el servidor de IA: ' + e.message } });
    }
});

// Explicitly handle other methods for /api/chat to avoid generic 405s from proxy/static
app.all('/api/chat', (req, res) => {
    res.status(405).json({ error: { message: `Método ${req.method} no permitido en esta ruta.` } });
});

// Middleware para archivos estáticos al FINAL
app.use(express.static(__dirname));

const server = app.listen(PORT, () => {
    console.log(`🚀 Servidor de desarrollo iniciado en http://localhost:${PORT}/admin.html`);
    console.log('Mantén esta ventana abierta mientras editas.');
    console.log('----------------------------------------------------------');
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`❌ ERROR: El puerto ${PORT} ya está siendo usado por otro programa.`);
    } else {
        console.error('❌ Error en el servidor:', err);
    }
});

// Manejadores de errores globales para depuración
process.on('uncaughtException', (err) => {
    console.error('❌ EXCEPCIÓN NO CAPTURADA:', err);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('❌ RECHAZO DE PROMESA NO CAPTURADO:', reason);
});
