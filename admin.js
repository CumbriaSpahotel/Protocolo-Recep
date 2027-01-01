let adminProtocols = [];
if (typeof channels_config === 'undefined') {
    window.channels_config = [];
}
let editingIndex = -1;
let quill;
let isHtmlMode = false;

let currentProtocolMedia = [];
let currentChannelMedia = [];

// --- Detección de Servidor Local ---
const IS_LOCAL_SERVER = window.location.protocol !== 'file:' && (
    window.location.hostname === 'localhost' || 
    window.location.hostname === '127.0.0.1' || 
    window.location.port === '3001'
);

// --- HTML Quick Link Editor logic ---
window.scanHtmlLinks = function() {
    const editor = document.getElementById('html-editor');
    const htmlText = editor.value;
    const list = document.getElementById('html-links-list');
    if (!list) return;
    list.innerHTML = '';
    
    const parser = new DOMParser();
    const elements = [];
    
    // Usamos Rexex ultra-avanzados para encontrar los fragmentos EXACTOS de texto en el editor.
    // Esta versión maneja incluso comillas escapadas dentro de los atributos (ej: onerror="...\'...")
    
    // 1. Buscamos Imágenes: <img ... >
    const imgRegex = /<img\s+(?:[^"'>]|"(?:\\.|[^"])*"|'(?:\\.|[^'])*')*>/gi;
    let match;
    while ((match = imgRegex.exec(htmlText)) !== null) {
        const fullTag = match[0];
        const tagDoc = parser.parseFromString(fullTag, 'text/html');
        const el = tagDoc.querySelector('img');
        if (el) {
            elements.push({
                type: 'img',
                src: el.getAttribute('src') || '',
                alt: el.getAttribute('alt') || '',
                original: fullTag
            });
        }
    }
    
    // 2. Buscamos Enlaces: <a ...>...</a>
    const linkRegex = /<a\s+(?:[^"'>]|"(?:\\.|[^"])*"|'(?:\\.|[^'])*')*>([\s\S]*?)<\/a>/gi;
    while ((match = linkRegex.exec(htmlText)) !== null) {
        const fullTag_link = match[0];
        const tagDoc_link = parser.parseFromString(fullTag_link, 'text/html');
        const el_link = tagDoc_link.querySelector('a');
        if (el_link && el_link.getAttribute('href')) {
            elements.push({
                type: 'link',
                href: el_link.getAttribute('href') || '',
                text: el_link.innerText.trim(),
                original: fullTag_link
            });
        }
    }

    // 3. Buscamos Videos (<video> e <iframe>)
    const videoTagsRegex = /<(video|iframe)\s+(?:[^"'>]|"(?:\\.|[^"])*"|'(?:\\.|[^'])*')*>(?:[\s\S]*?<\/\1>)?/gi;
    while ((match = videoTagsRegex.exec(htmlText)) !== null) {
            const fullTag_vid = match[0];
            const tagDoc_vid = parser.parseFromString(fullTag_vid, 'text/html');
            const el_vid = tagDoc_vid.querySelector('video, iframe');
        if (el_vid) {
            const isIframe = el_vid.tagName.toLowerCase() === 'iframe';
            let src = el_vid.getAttribute('src');
            
            // Si es un <video> sin src pero con <source>, lo buscamos
            if (!src && !isIframe) {
                const source = el_vid.querySelector('source');
                if (source) src = source.getAttribute('src');
            }

        if (src) {
                // Try to find the enclosing wrapper block (.video-wrapper or .video-container) in the full HTML
                // so we can extract the caption and replace the entire block correctly
                const escapedTag = fullTag_vid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const wrapperRegex = new RegExp(
                    '(<div[^>]*class=["\'][^"\']*video-wrapper[^"\']*["\'][^>]*>\\s*' +
                    '<div[^>]*class=["\'][^"\']*video-container[^"\']*["\'][^>]*>\\s*' +
                    escapedTag + '\\s*' +
                    '<\\/div>\\s*' +
                    '(?:<p[^>]*class=["\'][^"\']*video-caption[^"\']*["\'][^>]*>[\\s\\S]*?<\\/p>)?\\s*' +
                    '<\\/div>)',
                    'i'
                );
                const wrapperMatch = wrapperRegex.exec(htmlText);
                const originalBlock = wrapperMatch ? wrapperMatch[1] : fullTag_vid;
                
                // Extract caption from the wrapper block
                let caption = '';
                if (wrapperMatch) {
                    const wrapperDoc = parser.parseFromString(wrapperMatch[1], 'text/html');
                    caption = wrapperDoc.querySelector('.video-caption')?.textContent.trim() || '';
                }
                
                elements.push({
                    type: 'video',
                    src: src,
                    tagName: el_vid.tagName.toLowerCase(),
                    caption: caption,
                    original: originalBlock
                });
            }
        }
    }

    
    if (elements.length === 0) {
        list.innerHTML = '<div style="font-size: 0.85rem; color: #999; font-style: italic; text-align: center; padding: 10px;">No se han detectado elementos editables en el código.</div>';
        return;
    }
    
    elements.forEach((m, idx) => {
        const item = document.createElement('div');
        item.style.display = 'grid';
        item.style.gridTemplateColumns = '85px 1fr 1fr 100px 40px';
        item.style.gap = '8px';
        item.style.background = '#fff';
        item.style.padding = '10px 15px';
        item.style.borderRadius = '8px';
        item.style.border = '1px solid #e1e8ed';
        item.style.alignItems = 'center';
        item.style.marginBottom = '5px';
        item.style.boxShadow = '0 2px 4px rgba(0,0,0,0.02)';
        
        const isImg = m.type === 'img';
        const isVideo = m.type === 'video';
        
        let badge = '';
        if (isImg) badge = `<span style="background: #dcfce7; color: #166534; padding: 3px 8px; border-radius: 6px; font-size: 0.7rem; font-weight: 800; display: flex; align-items: center; gap: 4px;"><i class="fas fa-image"></i> FOTO</span>`;
        else if (isVideo) badge = `<span style="background: #f3e8ff; color: #7e22ce; padding: 3px 8px; border-radius: 6px; font-size: 0.7rem; font-weight: 800; display: flex; align-items: center; gap: 4px;"><i class="fas fa-video"></i> VIDEO</span>`;
        else badge = `<span style="background: #e0e7ff; color: #3730a3; padding: 3px 8px; border-radius: 6px; font-size: 0.7rem; font-weight: 800; display: flex; align-items: center; gap: 4px;"><i class="fas fa-link"></i> LINK</span>`;

            
        const input1Id = `html-item-url-${idx}`;
        const input2Id = `html-item-text-${idx}`;
        
        item.innerHTML = `
            <div>${badge}</div>
            <div style="display:flex; flex-direction:column; gap:2px;">
                <label style="font-size:0.65rem; color:#999; font-weight:bold; margin-left:2px;">${isImg ? 'RUTA / URL' : (isVideo ? 'URL VIDEO' : 'ENLACE')}</label>
                <input type="text" id="${input1Id}" value="${(isImg || isVideo ? m.src : m.href).replace(/"/g, '&quot;')}" style="width: 100%; padding: 6px 10px; border: 1px solid #d1d9e0; border-radius: 10px; font-size: 0.8rem; font-family: monospace;">
            </div>
            <div style="display:flex; flex-direction:column; gap:2px;">
                <label style="font-size:0.65rem; color:#999; font-weight:bold; margin-left:2px;">${isImg ? 'TEXTO PIE/ALT' : (isVideo ? 'TÍTULO / PIE DE VÍDEO' : 'TEXTO VISIBLE')}</label>
                <input type="text" id="${input2Id}" value="${(isImg ? m.alt : (isVideo ? (m.caption || '') : m.text)).replace(/"/g, '&quot;')}" placeholder="${isVideo ? 'Escribe un título o descripción del vídeo...' : ''}" style="width: 100%; padding: 6px 10px; border: 1px solid ${isVideo ? '#a78bfa' : '#d1d9e0'}; border-radius: 10px; font-size: 0.8rem; background: ${isVideo ? '#faf5ff' : 'white'};">
            </div>
            <div style="display: flex; align-items: flex-end; height: 100%;">
                <button type="button" class="btn-apply-item" 
                    data-idx="${idx}" 
                    style="background: #27ae60; color: white; border: none; width: 100%; height:34px; border-radius: 10px; font-size: 0.8rem; cursor: pointer; font-weight: 600; display:flex; align-items:center; justify-content:center; gap:5px; transition: all 0.2s;">
                    <i class="fas fa-check"></i> Aplicar
                </button>
            </div>
            <div style="display: flex; align-items: flex-end; height: 100%;">
                <button type="button" class="btn-delete-item" 
                    data-idx="${idx}" 
                    title="Eliminar elemento del código"
                    style="background: #fff; color: #e74c3c; border: 1px solid #ffcfca; width: 100%; height:34px; border-radius: 10px; cursor: pointer; display:flex; align-items:center; justify-content:center; transition: all 0.2s;">
                    <i class="fas fa-trash-alt"></i>
                </button>
            </div>
        `;
        list.appendChild(item);
        
        item.dataset.originalHtml = m.original;
        item.dataset.isImg = isImg;
        item.dataset.isVideo = isVideo;

        // Si es un link pero apunta a un video (Drive/YT), añadimos botón de conversión rápida
        if (!isImg && !isVideo) {
            const isVideoUrl = m.href.includes('drive.google.com') || m.href.includes('youtube.com') || m.href.includes('youtu.be') || m.href.endsWith('.mp4');
            if (isVideoUrl) {
                const convertBtn = document.createElement('button');
                convertBtn.type = 'button';
                convertBtn.className = 'btn-convert-to-video';
                convertBtn.innerHTML = '<i class="fas fa-magic"></i> Convertir a Video';
                convertBtn.style.cssText = 'grid-column: 1 / -1; margin-top: 5px; background: #6c5ce7; color: white; border: none; padding: 8px; border-radius: 10px; font-size: 0.75rem; cursor: pointer; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 8px;';
                convertBtn.onclick = () => window.convertLinkToVideo(m.original, m.href);
                item.appendChild(convertBtn);
            }
        }
    });

    // Función global para convertir un link <a> en un bloque <div class="video-container">
    window.convertLinkToVideo = function(originalHtml, url) {
        if (!confirm('¿Quieres convertir este enlace en un video embebido (reproductor)?')) return;

        let finalHtml = '';
        const driveMatch = url.match(/(?:drive\.google\.com\/(?:file\/d\/|open\?id=))([^\/\?&]+)/);
        
        if (driveMatch && driveMatch[1]) {
            const embedUrl = `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
            finalHtml = `\n<div class="video-wrapper"><div class="video-container"><iframe src="${embedUrl}" allow="autoplay" allowfullscreen></iframe></div></div>\n`;
        } else if (url.includes('youtube.com') || url.includes('youtu.be')) {
            const ytMatch = url.match(/(?:youtube\.com\/(?:[^\/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]+)/);
            if (ytMatch && ytMatch[1].length === 11) {
                finalHtml = `\n<div class="video-wrapper"><div class="video-container"><iframe src="https://www.youtube.com/embed/${ytMatch[1]}" allowfullscreen></iframe></div></div>\n`;
            }
        } else if (url.endsWith('.mp4') || url.includes('/documentos/')) {
            finalHtml = `\n<div class="video-wrapper"><div class="video-container"><video controls><source src="${url}" type="video/mp4"></video></div></div>\n`;
        }

        if (finalHtml) {
            const editor = document.getElementById('html-editor');
            if (editor.value.includes(originalHtml)) {
                editor.value = editor.value.replace(originalHtml, finalHtml);
                showToast('🎬 Enlace convertido a Video');
                window.scanHtmlLinks();
            }
        }
    };

    // Eventos Aplicar
    document.querySelectorAll('.btn-apply-item').forEach(btn => {
        btn.onclick = function() {
            const idx = this.dataset.idx;
            const parent = this.closest('div[data-original-html]');
            const originalHtml = parent.dataset.originalHtml;
            const isImg = parent.dataset.isImg === 'true';
            const isVideo = parent.dataset.isVideo === 'true';
            
            const val1 = document.getElementById(`html-item-url-${idx}`).value;
            const val2 = document.getElementById(`html-item-text-${idx}`).value;
            
            const parser = new DOMParser();
            const tagDoc = parser.parseFromString(originalHtml, 'text/html');
            
            let el;
            if (isImg) el = tagDoc.querySelector('img');
            else if (isVideo) el = tagDoc.querySelector('video, iframe');
            else el = tagDoc.querySelector('a');
            
            if (!el) return;
            
            let oldVisibleText = "";
            if (isImg) {
                oldVisibleText = el.getAttribute('alt') || "";
                el.setAttribute('src', val1);
                el.setAttribute('alt', val2);
            } else if (isVideo) {
                // Conversión de Drive si es necesario
                let finalUrl = val1;
                const driveMatch = val1.match(/(?:drive\.google\.com\/(?:file\/d\/|open\?id=))([^\/\?&]+)/);
                if (driveMatch && driveMatch[1]) {
                    finalUrl = `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
                }
                // Actualizar src del iframe o video
                if (el.tagName.toLowerCase() === 'video') {
                    if (el.getAttribute('src')) {
                        el.setAttribute('src', finalUrl);
                    } else {
                        const source = el.querySelector('source');
                        if (source) source.setAttribute('src', finalUrl);
                    }
                } else {
                    el.setAttribute('src', finalUrl);
                }
                const captionText = val2.trim();
                
                // NUEVA LÓGICA: Si es el video principal (o queremos que lo sea), actualizamos los campos específicos
                const videoUrlInput = document.getElementById('edit-video-url');
                const videoCaptionInput = document.getElementById('edit-video-caption');
                
                if (videoUrlInput && videoCaptionInput) {
                    videoUrlInput.value = finalUrl;
                    videoCaptionInput.value = captionText;
                    
                    // Si el video original estaba en el editor HTML, lo quitamos para limpiar el código
                    const editor2 = document.getElementById('html-editor');
                    if (editor2.value.includes(originalHtml)) {
                        editor2.value = editor2.value.replace(originalHtml, '');
                        showToast('✅ Vídeo y título guardados en la sección de Vídeo');
                        // Re-scan but preserve the caption we just saved
                        window.scanHtmlLinks();
                        // After scan re-renders the list, restore caption in any matching video input
                        setTimeout(() => {
                            document.querySelectorAll('[id^="html-item-url-"]').forEach(urlInput => {
                                if (urlInput.value === finalUrl || urlInput.value === val1) {
                                    const textId = urlInput.id.replace('html-item-url-', 'html-item-text-');
                                    const textInput = document.getElementById(textId);
                                    if (textInput && !textInput.value) textInput.value = captionText;
                                }
                            });
                        }, 50);
                    } else {
                        showToast('🎬 Título de vídeo guardado');
                    }
                } else {
                    // Fallback antiguo: Construir bloque con wrapper + caption opcional e insertar en HTML
                    const newContainerHtml = `<div class="video-container">${el.outerHTML}</div>`;
                    const videoBlock = captionText
                        ? `<div class="video-wrapper">${newContainerHtml}<p class="video-caption">${captionText}</p></div>`
                        : `<div class="video-wrapper">${newContainerHtml}</div>`;

                    const editor2 = document.getElementById('html-editor');
                    if (editor2.value.includes(originalHtml)) {
                        editor2.value = editor2.value.replace(originalHtml, videoBlock);
                        showToast('✅ Vídeo actualizado en el HTML');
                        window.scanHtmlLinks();
                    } else {
                        alert('No se pudo encontrar el fragmento original. Pulsa "Refrescar Lista".');
                    }
                }
                return;
            } else {
                oldVisibleText = el.innerText.trim();
                el.setAttribute('href', val1);
                el.innerText = val2;
            }

            
            const newHtml = el.outerHTML;
            const editor = document.getElementById('html-editor');
            
            if (editor.value.includes(originalHtml)) {
                // 1. Reemplazamos el tag original
                editor.value = editor.value.replace(originalHtml, newHtml);
                
                // 2. SINCRONIZACIÓN INTELIGENTE: Si el texto antiguo también estaba visible en el manual, lo actualizamos
                if (oldVisibleText && oldVisibleText.length > 2) {
                    // Escapamos para regex
                    const escapedOld = oldVisibleText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    // Buscamos el texto entre etiquetas >Texto< (ignorando espacios laterales)
                    const syncRegex = new RegExp('>([\\s\\n\\t]*)' + escapedOld + '([\\s\\n\\t]*)<', 'g');
                    
                    // Solo reemplazamos si el texto realmente existe en el editor
                    if (syncRegex.test(editor.value)) {
                        editor.value = editor.value.replace(syncRegex, `>$1${val2}$2<`);
                        showToast('🔄 Texto sincronizado en el manual');
                    }
                }

                showToast('✅ Cambios aplicados');
                window.scanHtmlLinks(); 
            } else {
                alert('No se pudo encontrar el fragmento de código original. Por favor, pulsa "Refrescar Lista" e inténtalo de nuevo.');
            }
        };
    });

    // Eventos Borrar
    document.querySelectorAll('.btn-delete-item').forEach(btn => {
        btn.onclick = function() {
            const parent = this.closest('div[data-original-html]');
            const originalHtml = parent.dataset.originalHtml;
            
            if (!confirm('¿Seguro que quieres borrar este elemento permanentemente?')) return;
            
            const editor = document.getElementById('html-editor');
            let searchStr = originalHtml;
            const parser = new DOMParser();
            const doc = parser.parseFromString(editor.value, 'text/html');
            
            // Intento de borrar el figure o video-container completo si existe
            let containerFound = false;
            doc.querySelectorAll('figure, .video-container').forEach(cont => {
                if (cont.outerHTML.includes(originalHtml)) {
                    if(confirm('He detectado que este elemento está dentro de un contenedor (figure/video-container). ¿Quieres borrar todo el bloque?')) {
                        searchStr = cont.outerHTML;
                        containerFound = true;
                    }
                }
            });

            // Si el figureFound es falso pero queremos ser precisos con el string replacement:
            if (editor.value.includes(searchStr)) {
                editor.value = editor.value.replace(searchStr, '');
            } else {
                // Fallback a borrar solo el tag si por alguna razón el figure outerHTML varió
                editor.value = editor.value.replace(originalHtml, '');
            }

            showToast('🗑️ Elemento eliminado');
            window.scanHtmlLinks();
        };
    });
};

window.applyHtmlLink = function(idx, originalMatchString) {
    // Esta función queda depreciada por el nuevo sistema agrupado btn-apply-item
    // Pero la mantenemos vacía por compatibilidad de llamadas antiguas si las hubiera
};

// Listener para escaneo automático en tiempo real
document.addEventListener('DOMContentLoaded', () => {
    const htmlArea = document.getElementById('html-editor');
    if (htmlArea) {
        htmlArea.addEventListener('input', () => {
            if (isHtmlMode) {
                clearTimeout(window._scanTimeout);
                window._scanTimeout = setTimeout(window.scanHtmlLinks, 500);
            }
        });
    }
});

// Cloud gateway URL (A)
let CLOUD_GATEWAY_URL = 'https://script.google.com/macros/s/AKfycbytVnxql5WPL3eGZLjbLeE-ik2Ia6EAJP6O4DThs-A_H_pp4kad_oiv1NnEdwdoj-Oi/exec';
// Cloud Spreadsheet ID (B)
let CLOUD_SPREADSHEET_ID = '1bJF6nCVDKnsS6fTUdGNQ3bGncvP_6WKCudtP1lH2XIw'; 

// --- Comment module state ---
let _allComments = [];
let _commentFilter = 'all';
let _commentPage = 1;
const _commentsPerPage = 20;
let _replyTargetId = null;

// --- Environment detection (Already defined above) ---


// Protección por contraseña
(function() {
    const isLocalhost = IS_LOCAL_SERVER;
    
    // Si es local, saltamos directamente la validación para mayor comodidad y evitar errores de CORS/Storage
    if (isLocalhost) {
        console.log("Acceso local detectado: Saltando validación de auth.");
        return;
    }

    const reject = () => { window.location.href = 'index.html'; };
    const keyId = window.getAdminPanelKeyId();
    try {
        if (sessionStorage.getItem('adminAuth') === keyId) return;
    } catch (e) {
        console.warn("Storage bloqueado por política de seguridad del navegador.");
    }

    // El panel queda oculto hasta comprobar la clave
    document.documentElement.style.visibility = 'hidden';
    const pass = prompt('Introduce la clave de administrador:');
    if (pass === null) return reject();
    window.verifyAdminPanelKey(pass).then(ok => {
        if (!ok) {
            alert('Acceso denegado');
            return reject();
        }
        try { sessionStorage.setItem('adminAuth', keyId); } catch (e) {}
        document.documentElement.style.visibility = '';
    }).catch(err => {
        console.error(err);
        alert('No se pudo comprobar la clave en este navegador.');
        reject();
    });
})();

// Sorting state
let currentSortColumn = 'section';
let currentSortDirection = 'asc';

let currentIconInput = null;
const iconBank = [
    // --- Hotel & Front Desk ---
    'fa-hotel', 'fa-concierge-bell', 'fa-bed', 'fa-key', 'fa-door-open', 'fa-door-closed', 'fa-bell', 
    'fa-suitcase', 'fa-suitcase-rolling', 'fa-passport', 'fa-id-card', 'fa-credit-card', 'fa-money-bill-wave', 
    'fa-receipt', 'fa-file-invoice', 'fa-file-invoice-dollar', 'fa-calendar-check', 'fa-calendar-alt', 
    'fa-clock', 'fa-phone', 'fa-headset', 'fa-comments', 'fa-wheelchair', 'fa-baby-carriage', 'fa-paw',
    // --- Amenities & Facilities ---
    'fa-swimming-pool', 'fa-spa', 'fa-hot-tub', 'fa-dumbbell', 'fa-utensils', 'fa-coffee', 'fa-glass-martini', 
    'fa-wine-glass', 'fa-parking', 'fa-car', 'fa-shuttle-van', 'fa-wifi', 'fa-tv', 'fa-snowflake', 'fa-fire', 
    'fa-fan', 'fa-smoking-ban', 'fa-map-signs', 'fa-map-marker-alt',
    // --- Housekeeping & Maintenance ---
    'fa-broom', 'fa-spray-can', 'fa-pump-soap', 'fa-soap', 'fa-bath', 'fa-shower', 'fa-sink', 'fa-toilet', 
    'fa-tools', 'fa-wrench', 'fa-cogs', 'fa-cog', 'fa-paint-roller',
    // --- Training, Manuals & HR ---
    'fa-book', 'fa-book-open', 'fa-book-reader', 'fa-chalkboard-teacher', 'fa-user-graduate', 'fa-graduation-cap', 
    'fa-laptop', 'fa-file-alt', 'fa-file-pdf', 'fa-folder-open', 'fa-folder', 'fa-clipboard-list', 'fa-clipboard-check', 
    'fa-tasks', 'fa-list-ol', 'fa-list-ul', 'fa-sitemap', 'fa-network-wired', 'fa-project-diagram', 
    'fa-users', 'fa-user', 'fa-users-cog', 'fa-user-tie', 'fa-user-shield', 'fa-desktop', 'fa-laptop-code',
    // --- Safety & Health ---
    'fa-shield-alt', 'fa-hard-hat', 'fa-exclamation-triangle', 'fa-fire-extinguisher', 'fa-first-aid', 'fa-medkit', 
    'fa-heartbeat', 'fa-thermometer-half', 'fa-ambulance',
    // --- Business & Strategy ---
    'fa-lightbulb', 'fa-brain', 'fa-bullseye', 'fa-chart-line', 'fa-chart-pie', 'fa-chart-bar', 'fa-sync-alt', 
    'fa-handshake', 'fa-chart-area', 'fa-bullhorn', 'fa-newspaper',
    // --- Misc UI / Common ---
    'fa-star', 'fa-check', 'fa-times', 'fa-info-circle', 'fa-plus', 'fa-minus', 'fa-envelope', 'fa-camera', 
    'fa-video', 'fa-globe', 'fa-heart', 'fa-thumbs-up', 'fa-smile', 'fa-walking'
];

// --- Custom Quill Blots for HTML Safety ---
// Allows DIV, ARTICLE and SECTION tags and preserves their classes/styles
if (typeof Quill !== 'undefined') {
    const Block = Quill.import('blots/block');
    const Inline = Quill.import('blots/inline');

    class DivBlot extends Block {
        static create(value) {
            let node = super.create();
            if (value && typeof value === 'string') node.setAttribute('class', value);
            return node;
        }
        static formats(node) {
            return node.getAttribute('class');
        }
    }
    DivBlot.blotName = 'div';
    DivBlot.tagName = 'div';
    Quill.register(DivBlot);

    class ArticleBlot extends Block {}
    ArticleBlot.blotName = 'article';
    ArticleBlot.tagName = 'article';
    Quill.register(ArticleBlot);

    class SectionBlot extends Block {}
    SectionBlot.blotName = 'section';
    SectionBlot.tagName = 'section';
    Quill.register(SectionBlot);

    // Register Attributors to preserve styles and classes
    const StyleAttributor = Quill.import('attributors/style/size');
    const ClassAttributor = Quill.import('attributors/class/color');
    const DirectionAttributor = Quill.import('attributors/style/direction');
    
    // We register generic attributors for style/class on blocks
    const BlockAttribute = Quill.import('attributors/style/align'); // example base
}

function initQuill() {

    if (!quill) {
        // Register custom icons
        const Icons = Quill.import('ui/icons');
        Icons['attachment'] = '<i class="fas fa-paperclip" style="font-size: 15px;"></i>';

        quill = new Quill('#quill-editor', {
            theme: 'snow',
            modules: {
                toolbar: {
                    container: [
                        [{ 'font': [] }, { 'size': [] }],
                        [{ 'header': [1, 2, 3, 4, 5, 6, false] }],
                        ['bold', 'italic', 'underline', 'strike'],
                        [{ 'color': [] }, { 'background': [] }],
                        [{ 'script': 'sub'}, { 'script': 'super' }],
                        [{ 'header': 1 }, { 'header': 2 }],
                        [{ 'list': 'ordered'}, { 'list': 'bullet' }, { 'indent': '-1'}, { 'indent': '+1' }],
                        [{ 'direction': 'rtl' }, { 'align': [] }],
                        ['link', 'image', 'video', 'attachment'],
                        ['blockquote', 'code-block'],
                        ['clean']
                    ],
                    handlers: {
                        'attachment': function() {
                            selectFileAndUpload();
                        }
                    }
                }
            }
        });
    }
}

function selectFileAndUpload() {
    const input = document.createElement('input');
    input.setAttribute('type', 'file');
    input.setAttribute('accept', '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar');
    
    input.onchange = async () => {
        const file = input.files[0];
        if (!file) return;

        // Show a temporary tooltip or loading indicator if possible
        const range = quill.getSelection(true);
        const fileName = file.name;
        
        const formData = new FormData();
        formData.append('file', file);

        try {
            // Determine API URL based on environment
            const uploadUrl = window.location.protocol === 'file:' ? 'http://localhost:3001/api/upload' : '/api/upload';
            
            const response = await fetch(uploadUrl, {
                method: 'POST',
                body: formData
            });

            const result = await response.json();

            if (result.success) {
                const fileUrl = result.url;
                
                if (!isHtmlMode) {
                    // Visual/Quill mode
                    const range = quill.getSelection(true) || { index: 0 };
                    quill.insertText(range.index, fileName, 'link', fileUrl);
                    quill.setSelection(range.index + fileName.length);
                } else {
                    // Pure HTML mode
                    const htmlArea = document.getElementById('html-editor');
                    if (htmlArea) {
                        const linkHtml = `<a href="${fileUrl}">${fileName}</a>`;
                        const start = htmlArea.selectionStart;
                        const end = htmlArea.selectionEnd;
                        const text = htmlArea.value;
                        htmlArea.value = text.slice(0, start) + linkHtml + text.slice(end);
                        htmlArea.focus();
                        htmlArea.selectionStart = start + linkHtml.length;
                        htmlArea.selectionEnd = start + linkHtml.length;
                    }
                }
                showToast('📎 Documento adjuntado!');
                refreshAttachmentsSummary();
            } else {
                alert('Error al subir archivo: ' + result.message);
            }
        } catch (error) {
            console.error('Error subiendo archivo:', error);
            alert('Error conectando con el servidor para la subida.');
        }
    };

    input.click();
}

/**
 * Módulo para vincular apartados internos
 */
function openLinkModal() {
    const modal = document.getElementById('modal-links');
    modal.style.display = 'flex';
    document.getElementById('internal-link-search').value = '';
    renderLinkList('');
    document.getElementById('internal-link-search').focus();
}

function renderLinkList(filter = '') {
    const container = document.getElementById('internal-link-list');
    container.innerHTML = '';
    
    const filtered = adminProtocols.filter(p => 
        p.title.toLowerCase().includes(filter.toLowerCase()) || 
        (p.section && p.section.includes(filter))
    );

    if (filtered.length === 0) {
        container.innerHTML = '<div style="padding: 20px; text-align: center; color: #999;">No se encontraron resultados.</div>';
        return;
    }

    filtered.forEach(p => {
        const item = document.createElement('div');
        item.style.padding = '12px 15px';
        item.style.borderBottom = '1px solid #eee';
        item.style.cursor = 'pointer';
        item.style.display = 'flex';
        item.style.justifyContent = 'space-between';
        item.style.alignItems = 'center';
        item.className = 'link-item-selectable';
        
        const cleanTitle = p.title.replace(/\{.*?\}/, '').trim();
        item.innerHTML = `
            <div>
                <div style="font-weight: 600;">${cleanTitle}</div>
                <div style="font-size: 0.8rem; color: #777;">Sección: ${p.section || 's/s'}</div>
            </div>
            <button class="btn-primary" style="padding: 5px 10px; font-size: 0.75rem;">Vincular</button>
        `;
        
        item.onclick = () => insertInternalLink(p);
        container.appendChild(item);
    });
}

function insertInternalLink(p) {
    const cleanTitle = p.title.replace(/\{.*?\}/, '').trim();
    const linkText = `Ver más información: ${cleanTitle}`;
    const sectionId = p.section;
    
    if (!isHtmlMode) {
        // En Quill, los atributos data- se pierden a veces si no hay un blot personalizado,
        // así que usaremos un formato de link reconocible para el app.js del frontal.
        // Formato: #section/1.1
        const range = quill.getSelection(true) || { index: 0 };
        quill.insertText(range.index, linkText, 'link', `#section/${sectionId}`);
        quill.setSelection(range.index + linkText.length);
    } else {
        const htmlArea = document.getElementById('html-editor');
        const linkHtml = `<a href="#section/${sectionId}" class="internal-link">📊 ${linkText}</a>`;
        const start = htmlArea.selectionStart;
        const end = htmlArea.selectionEnd;
        const text = htmlArea.value;
        htmlArea.value = text.slice(0, start) + linkHtml + text.slice(end);
    }
    
    document.getElementById('modal-links').style.display = 'none';
    showToast('🔗 Vínculo a apartado insertado');
    refreshAttachmentsSummary();
}

/**
 * Escanea el editor y muestra un resumen de archivos y vínculos internos
 */
function refreshAttachmentsSummary() {
    const summaryPanel = document.getElementById('attachments-management');
    if (!summaryPanel) return;
    
    const container = document.getElementById('attachments-list');
    container.innerHTML = '';
    
    const content = !isHtmlMode 
        ? quill.root.innerHTML 
        : document.getElementById('html-editor').value;
        
    const parser = new DOMParser();
    const doc = parser.parseFromString(content, 'text/html');
    const allLinks = doc.querySelectorAll('a');
    
    const docsFound = [];
    const internalFound = [];
    
    allLinks.forEach(a => {
        const href = a.getAttribute('href') || '';
        const text = a.innerText.trim() || 'Sin texto';
        
        if (href.includes('documentos/')) {
            docsFound.push({ href, text });
        } else if (href.startsWith('#section/')) {
            internalFound.push({ href, text });
        }
    });
    
    if (docsFound.length === 0 && internalFound.length === 0) {
        summaryPanel.style.display = 'none';
        return;
    }
    
    summaryPanel.style.display = 'block';
    
    // Render
    docsFound.forEach(d => renderSummaryItem(d, 'fa-file-pdf', '#c62828', container));
    internalFound.forEach(i => renderSummaryItem(i, 'fa-link', '#6c5ce7', container));
}

function renderSummaryItem(item, icon, color, parent) {
    const div = document.createElement('div');
    div.style.background = '#fff';
    div.style.border = `1px solid ${color}33`; // low opacity border
    div.style.borderRadius = '6px';
    div.style.padding = '8px 12px';
    div.style.fontSize = '0.8rem';
    div.style.display = 'flex';
    div.style.alignItems = 'center';
    div.style.gap = '8px';
    
    div.innerHTML = `
        <i class="fas ${icon}" style="color:${color}"></i>
        <span style="font-weight:600; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${item.text}</span>
        <i class="fas fa-times" style="color: #999; cursor: pointer; padding: 2px 5px;" title="Eliminar del contenido"></i>
    `;
    
    // Deletion support (EXPERIMENTAL: simplistic regex remove - USE WITH CAUTION)
    div.querySelector('.fa-times').onclick = () => {
        if (!confirm('¿Seguro que quieres quitar este elemento del contenido?')) return;
        
        if (!isHtmlMode) {
              const links = quill.root.querySelectorAll('a');
              links.forEach(l => {
                  if (l.getAttribute('href') === item.href) {
                      l.remove();
                  }
              });
        } else {
            const htmlArea = document.getElementById('html-editor');
            const currentHtml = htmlArea.value;
            // find exact <a href="...">text</a>? Hard to find perfectly with regex if same text exists
            // Since we know the href, we can try to find the full tag
            const parser = new DOMParser();
            const doc = parser.parseFromString(currentHtml, 'text/html');
            const links = doc.querySelectorAll('a');
            links.forEach(l => {
                if (l.getAttribute('href') === item.href) l.remove();
            });
            htmlArea.value = doc.body.innerHTML; 
        }
        refreshAttachmentsSummary();
    };
    
    parent.appendChild(div);
}

function initAdmin() {

    // Initialize Data
    if (typeof protocols_data !== 'undefined') {
        adminProtocols = Array.isArray(protocols_data) ? protocols_data : [];
        renderAdminTable(adminProtocols);
        updateCounters();
    } else {
        console.error("No protocols found in data.js");
        document.getElementById('protocol-table-body').innerHTML = '<tr><td colspan="5" class="text-center">Error: No se ha podido cargar data.js. Consulta la consola.</td></tr>';
    }

    // Tab Navigation
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');
            switchTab(tabId);
        });
    });

    // Search and Sort
    const applySearchAndSort = () => {
        const query = document.getElementById('admin-search').value.toLowerCase();
        let filtered = adminProtocols;
        if (query) {
            filtered = adminProtocols.filter(p => 
                (p.title && p.title.toLowerCase().includes(query)) || 
                (p.section && p.section.toLowerCase().includes(query))
            );
        }
        renderAdminTable(filtered);
    };

    document.getElementById('admin-search').addEventListener('input', applySearchAndSort);
    
    const showAnnulledCheckbox = document.getElementById('show-annulled');
    if (showAnnulledCheckbox) {
        showAnnulledCheckbox.addEventListener('change', applySearchAndSort);
    }

    // Sorting Headers
    document.querySelectorAll('.sort-header').forEach(th => {
        th.addEventListener('click', () => {
            const column = th.getAttribute('data-sort');
            if (currentSortColumn === column) {
                currentSortDirection = currentSortDirection === 'asc' ? 'desc' : 'asc';
            } else {
                currentSortColumn = column;
                currentSortDirection = 'asc';
            }
            applySearchAndSort();
        });
    });

    // New Protocol
    document.getElementById('btn-nuevo').addEventListener('click', () => {
        openEditor();
    });

    // Back to List
    document.getElementById('btn-back-to-list').addEventListener('click', () => {
        switchTab('listado');
    });

    // Comment Moderation Buttons
    const btnRefreshComments = document.getElementById('btn-refresh-comments');
    if (btnRefreshComments) {
        btnRefreshComments.addEventListener('click', loadAdminComments);
    }
    
    const btnSyncCloud = document.getElementById('btn-sync-cloud-comments');
    if (btnSyncCloud) {
        btnSyncCloud.addEventListener('click', syncCloudComments);
    }
    
    const btnAddManualComment = document.getElementById('btn-add-manual-comment');
    if (btnAddManualComment) {
        btnAddManualComment.addEventListener('click', openManualCommentModal);
    }

    // Periodically check for new comments to update badge (only in local server mode)
    if (IS_LOCAL_SERVER) {
        setInterval(updatePendingBadge, 30000);
        setTimeout(updatePendingBadge, 2000);
    } else {
        // On GitHub Pages: hide comments tab badge and disable server-only buttons
        const commentsTab = document.querySelector('.tab-btn[data-tab="comentarios"]');
        if (commentsTab) {
            commentsTab.title = 'Los comentarios están disponibles solo en el administrador local';
            commentsTab.style.opacity = '0.5';
        }
        // Disable sync/manual comment buttons
        ['btn-sync-cloud-comments','btn-add-manual-comment','btn-refresh-comments'].forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.disabled = true; el.style.opacity = '0.4'; el.style.cursor = 'not-allowed'; }
        });
        // Show informational message in comments table
        const tbody = document.getElementById('comments-table-body');
        if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding:40px; color:#999;"><i class="fas fa-server" style="font-size:2rem; display:block; margin-bottom:10px;"></i>Los comentarios solo se gestionan desde el <strong>administrador local</strong> (Abrir_Administrador.bat).</td></tr>';
    }

    // Save
    document.getElementById('btn-save').addEventListener('click', saveProtocol);

    // Export to Word from Editor (Takes active unsaved screen contents)
    const btnExportWord = document.getElementById('btn-export-word');
    if (btnExportWord) {
        btnExportWord.addEventListener('click', () => {
            const title = document.getElementById('edit-title').value || 'Sin Título';
            const section = document.getElementById('edit-section').value || '';
            const source = document.getElementById('edit-source').value || 'Ambos hoteles';
            
            let content = '';
            if (isHtmlMode) {
                content = document.getElementById('html-editor').value;
            } else {
                content = quill.root.innerHTML;
            }
            
            downloadHtmlAsWord(title, section, source, content);
        });
    }

    // Delete in Editor
    const btnDeleteEditor = document.getElementById('btn-delete-editor');
    if (btnDeleteEditor) {
        btnDeleteEditor.addEventListener('click', () => {
            if (editingIndex >= 0) {
                deleteProtocol(editingIndex);
                switchTab('listado');
            }
        });
    }

    // Location/Section ID auto-generation listeners
    const editCategory = document.getElementById('edit-category');
    const editParent = document.getElementById('edit-parent-section');
    
    if (editCategory) {
        editCategory.addEventListener('change', () => {
            updateParentSections();
            generateNextId(true);
        });
    }
    
    if (editParent) {
        editParent.addEventListener('change', () => {
            generateNextId(true);
        });
    }
    // Sync
    document.getElementById('btn-sync').addEventListener('click', () => {
        location.reload();
    });

    // General Attach Button (Works in both modes)
    const btnAttachGeneral = document.getElementById('btn-attach-general');
    if (btnAttachGeneral) {
        btnAttachGeneral.addEventListener('click', selectFileAndUpload);
    }

    // Modal Link Events
    const btnLinkInternal = document.getElementById('btn-link-internal');
    if (btnLinkInternal) {
        btnLinkInternal.addEventListener('click', openLinkModal);
    }

    // Insert Image Event
    const btnInsertImage = document.getElementById('btn-insert-image');
    if (btnInsertImage) {
        btnInsertImage.addEventListener('click', () => {
            const imgUrl = prompt('🖼️ Introduce la ruta de la foto (ej: Imagenes/mifoto.jpg) o enlace:');
            if (!imgUrl) return;
            
            const altText = prompt('📝 Introduce la explicación o pie de foto (opcional):', '');
            if (altText === null) return;
            
            const figureHtml = `
<figure style="margin: 20px 0; padding: 15px; background: #f8f9fa; border: 1px solid #e9ecef; border-radius: 12px; text-align: center; box-shadow: 0 4px 6px rgba(0,0,0,0.02);">
    <img src="${imgUrl}" alt="${altText}" style="max-width: 100%; height: auto; border-radius: 8px;">
    ${altText ? `<figcaption style="margin-top: 10px; font-size: 0.85rem; color: #666; font-style: italic;"><i class="fas fa-info-circle" style="color: #0a6aa1; margin-right: 5px;"></i> ${altText}</figcaption>` : ''}
</figure>
`;
            
            if (isHtmlMode) {
                const htmlEditor = document.getElementById('html-editor');
                const startPos = htmlEditor.selectionStart;
                const endPos = htmlEditor.selectionEnd;
                htmlEditor.value = htmlEditor.value.substring(0, startPos) + figureHtml + htmlEditor.value.substring(endPos, htmlEditor.value.length);
                htmlEditor.focus();
                htmlEditor.selectionStart = startPos + figureHtml.length;
                htmlEditor.selectionEnd = startPos + figureHtml.length;
            } else {
                const range = quill.getSelection(true);
                quill.clipboard.dangerouslyPasteHTML(range.index, figureHtml);
                quill.setSelection(range.index + 1);
                
                // Alert if using visual editor
                alert("✅ Foto insertada en modo visual. Si notas que tras guardar se desconfigura, te recomendamos insertarla siempre estado en modo 'Editar en HTML puro' para proteger sus estilos avanzados.");
            }
        });
    }

    // Insert Video Event
    const btnInsertVideo = document.getElementById('btn-insert-video');
    if (btnInsertVideo) {
        btnInsertVideo.addEventListener('click', () => {
            const videoUrl = prompt('🎬 Introduce la URL del video (Google Drive, YouTube o MP4):');
            if (!videoUrl) return;
            
            let finalHtml = '';
            
            // 1. Detección de Google Drive
            const driveMatch = videoUrl.match(/(?:drive\.google\.com\/(?:file\/d\/|open\?id=))([^\/\?&]+)/);
            if (driveMatch && driveMatch[1]) {
                const driveId = driveMatch[1];
                alert('ℹ️ Recordatorio de permisos para Google Drive:\n\nPara evitar que se solicite inicio de sesión (acreditación) al visualizar el vídeo, asegúrate en la configuración de compartir de Google Drive de que el Acceso General esté configurado en "Cualquier persona con el enlace" con el rol de "Lector" (Viewer) y NO de "Editor".');
                const embedUrl = `https://drive.google.com/file/d/${driveId}/preview`;
                finalHtml = `
<div class="video-container" style="margin: 20px 0; position: relative; padding-bottom: 56.25%; height: 0; overflow: hidden; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #eee; background: #000;">
    <iframe src="${embedUrl}" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: 0;" allow="autoplay" allowfullscreen></iframe>
</div>`;
            }
            // 2. Detección de YouTube
            else if (videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be')) {
                const ytMatch = videoUrl.match(/(?:youtube\.com\/(?:[^\/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]+)/);
                if (ytMatch && ytMatch[1] && ytMatch[1].length === 11) {
                    const ytId = ytMatch[1];
                    const embedUrl = `https://www.youtube.com/embed/${ytId}`;
                    finalHtml = `
<div class="video-container" style="margin: 20px 0; position: relative; padding-bottom: 56.25%; height: 0; overflow: hidden; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.1); border: 1px solid #eee; background: #000;">
    <iframe src="${embedUrl}" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: 0;" allowfullscreen></iframe>
</div>`;
                }
            }
            // 3. Direct MP4 (o similar)
            else if (videoUrl.endsWith('.mp4') || videoUrl.endsWith('.webm') || videoUrl.includes('/documentos/')) {
                finalHtml = `
<div class="video-container" style="margin: 20px 0; text-align: center;">
    <video controls style="max-width: 100%; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.1);">
        <source src="${videoUrl}" type="video/mp4">
        Tu navegador no soporta video.
    </video>
</div>`;
            }
            else {
                alert('⚠️ No hemos podido reconocer el formato. Se insertará como un enlace normal o intenta usar una URL directa.');
                finalHtml = `<div style="margin:10px 0;"><a href="${videoUrl}" target="_blank">📺 Ver Video Externo</a></div>`;
            }
            
            if (isHtmlMode) {
                const htmlEditor = document.getElementById('html-editor');
                const startPos = htmlEditor.selectionStart;
                const endPos = htmlEditor.selectionEnd;
                htmlEditor.value = htmlEditor.value.substring(0, startPos) + finalHtml + htmlEditor.value.substring(endPos, htmlEditor.value.length);
                htmlEditor.focus();
                htmlEditor.selectionStart = startPos + finalHtml.length;
                htmlEditor.selectionEnd = startPos + finalHtml.length;
            } else {
                const range = quill.getSelection(true);
                quill.clipboard.dangerouslyPasteHTML(range.index, finalHtml);
                quill.setSelection(range.index + 1);
            }
            
            showToast('🎬 Video insertado correctamente');
            if (!isHtmlMode) {
                alert("✅ Video insertado. Si no lo ves correctamente en el editor, usa el botón 'Vista Previa' para confirmar cómo quedará en la web.");
            }
        });
    }

    // Insert Note/Alert Event
    const btnInsertNote = document.getElementById('btn-insert-note');
    if (btnInsertNote) {
        btnInsertNote.addEventListener('click', () => {
            const noteText = prompt('📝 Introduce el texto de la nota o aviso:');
            if (!noteText) return;
            
            const type = prompt('🎨 Elige el tipo (1: Info Azul, 2: Aviso Amarillo, 3: Alerta Roja):', '1');
            
            let bg = '#e3f2fd';
            let border = '#2196f3';
            let icon = 'fa-info-circle';
            let label = 'AVISO';
            
            if (type === '2') {
                bg = '#fff3e0';
                border = '#ff9800';
                icon = 'fa-exclamation-triangle';
                label = 'IMPORTANTE';
            } else if (type === '3') {
                bg = '#ffebee';
                border = '#f44336';
                icon = 'fa-times-circle';
                label = 'ALERTA';
            }
            
            const noteHtml = `
<div class="custom-note" style="background: ${bg}; border-left: 6px solid ${border}; padding: 18px; border-radius: 8px; margin: 25px 0; box-shadow: 0 4px 10px rgba(0,0,0,0.05); border-top: 1px solid rgba(0,0,0,0.02); border-right: 1px solid rgba(0,0,0,0.02); border-bottom: 1px solid rgba(0,0,0,0.02);">
    <div style="display: flex; align-items: flex-start; gap: 15px;">
        <i class="fas ${icon}" style="color: ${border}; font-size: 1.4rem; margin-top: 2px;"></i>
        <div style="flex: 1;">
            <strong style="display: block; color: ${border}; margin-bottom: 5px; font-size: 0.85rem; letter-spacing: 1px; font-weight: 800;">${label}</strong>
            <p style="margin: 0; color: #333; line-height: 1.6; font-size: 1rem; font-weight: 500;">${noteText}</p>
        </div>
    </div>
</div>
`;
            
            if (isHtmlMode) {
                const htmlEditor = document.getElementById('html-editor');
                const startPos = htmlEditor.selectionStart;
                const endPos = htmlEditor.selectionEnd;
                htmlEditor.value = htmlEditor.value.substring(0, startPos) + noteHtml + htmlEditor.value.substring(endPos, htmlEditor.value.length);
                htmlEditor.focus();
                htmlEditor.selectionStart = startPos + noteHtml.length;
                htmlEditor.selectionEnd = startPos + noteHtml.length;
            } else {
                const range = quill.getSelection(true);
                quill.clipboard.dangerouslyPasteHTML(range.index, noteHtml);
                quill.setSelection(range.index + 1);
            }
            showToast('📝 Nota insertada');
        });
    }

    const btnCloseLinks = document.getElementById('btn-close-links-modal');
    if (btnCloseLinks) {
        btnCloseLinks.addEventListener('click', () => {
            document.getElementById('modal-links').style.display = 'none';
        });
    }

    const searchLinks = document.getElementById('internal-link-search');
    if (searchLinks) {
        searchLinks.addEventListener('input', (e) => {
            renderLinkList(e.target.value);
        });
    }

    // Toggle HTML Mode
    document.getElementById('btn-toggle-html').addEventListener('click', () => {
        const htmlEditor = document.getElementById('html-editor');
        const btn = document.getElementById('btn-toggle-html');

        if (!isHtmlMode) {
            // Switch to HTML mode
            // Only overwrite HTML editor if it's currently empty or we want to sync from visual
            let content = quill.root.innerHTML;
            content = content.replace(/></g, '>\n<');
            htmlEditor.value = content;
            
            isHtmlMode = true;
            document.querySelector('.ql-toolbar').style.display = 'none';
            document.getElementById('quill-editor').style.display = 'none';
            htmlEditor.style.display = 'block';
            
            document.getElementById('html-links-manager').style.display = 'block';
            setTimeout(() => window.scanHtmlLinks(), 50);

            btn.innerHTML = '<i class="fas fa-eye"></i> Editor Visual';
            btn.style.background = '#1dbc60'; // Verde premium
            btn.style.color = 'white';
        } else {
            // Switch to Visual mode
            const currentHtml = htmlEditor.value;
            // Check if there is advanced HTML that Quill might strip
            if (currentHtml.includes('class=') || currentHtml.includes('style=') || currentHtml.includes('<div')) {
                if (!confirm('⚠️ PRECAUCIÓN: Este protocolo contiene código HTML avanzado (clases, bloques, estilos). Si cambias al editor visual, Quill eliminará estos formatos y romperá el diseño. ¿Estás absolutamente seguro de continuar y perder el formato avanzado?')) {
                    return; // user cancelled
                }
            }
            
            quill.clipboard.dangerouslyPasteHTML(currentHtml);
            
            isHtmlMode = false;
            htmlEditor.style.display = 'none';
            document.getElementById('html-links-manager').style.display = 'none';
            document.querySelector('.ql-toolbar').style.display = 'block';
            document.getElementById('quill-editor').style.display = 'block';

            btn.innerHTML = '<i class="fas fa-code"></i> Editar en HTML puro';
            btn.style.background = '#6c757d'; // Gris/Secondary
            btn.style.color = 'white';
        }
    });

    // Preview
    document.getElementById('btn-preview').addEventListener('click', () => {
        const title = document.getElementById('edit-title').value || 'Sin Título';
        let originalTitle = title;
        let cleanTitle = originalTitle;
        let estadoHtml = '';
        const emojiRegex = /\{([\u0000-\uFFFF\uD800-\uDBFF\uDC00-\uDFFF]+?)\}/;
        const emojiMatch = originalTitle.match(emojiRegex);

        if (emojiMatch) {
            const emoji = emojiMatch[1];
            let statusText = 'Desconocido';
            if (emoji === '🟢') statusText = 'Activo';
            else if (emoji === '🟠' || emoji === '🟡') statusText = 'En redacción';
            else if (emoji === '🔴') statusText = 'En proceso';
            else statusText = emoji;
           
            estadoHtml = `${emoji} <span style="color: var(--text-muted); font-weight: normal;">${statusText}</span>`;
            cleanTitle = originalTitle.replace(emojiMatch[0], '').trim();
        }

        const selectedStatus = document.getElementById('edit-status').value;
        let statusDisplay = selectedStatus || '⚪ Sin definir';
        if (selectedStatus === 'Activo') statusDisplay = '🟢 Activo';
        if (selectedStatus === 'En redacción') statusDisplay = '🟠 En redacción';
        if (selectedStatus === 'En proceso') statusDisplay = '🔴 En proceso';
        
        if (!selectedStatus && estadoHtml) statusDisplay = estadoHtml;

        let content = '';
        if (isHtmlMode) {
            content = document.getElementById('html-editor').value;
        } else {
            content = quill.root.innerHTML;
        }

        const section = document.getElementById('edit-section').value;
        const source = document.getElementById('edit-source').value || 'Ambos hoteles';
        const displaySource = source === 'Ambos hoteles' ? 'Sercotel Guadiana y Cumbria Spa & Hotel' : source;
        const dateStr = document.getElementById('edit-date').value === 'Automática' ? new Date().toISOString() : document.getElementById('edit-date').value;

        document.getElementById('preview-title').innerHTML = cleanTitle;
        document.getElementById('preview-status').innerHTML = statusDisplay;
        document.getElementById('preview-source').textContent = displaySource;

        // format date properly for preview if possible, using standard formatAdminDate or similar
        document.getElementById('preview-date').textContent = new Date().toLocaleDateString('es-ES', { year: 'numeric', month: 'short', day: 'numeric' });

        if (section) {
            document.getElementById('preview-section').textContent = section;
            document.getElementById('preview-section').style.display = 'inline';
            document.getElementById('preview-section-sep').style.display = 'inline';
        } else {
            document.getElementById('preview-section').style.display = 'none';
            document.getElementById('preview-section-sep').style.display = 'none';
        }

        document.getElementById('preview-content').innerHTML = content;
        document.getElementById('preview-modal').style.display = 'flex';
    });

    document.getElementById('btn-close-preview').addEventListener('click', () => {
        document.getElementById('preview-modal').style.display = 'none';
    });

    // Theme Toggle Logic
    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
        // Init theme
        const isDark = localStorage.getItem('darkMode') === 'true';
        if (isDark) {
            document.body.classList.add('dark-mode');
            const icon = themeBtn.querySelector('i');
            if (icon) {
                icon.classList.remove('fa-moon');
                icon.classList.add('fa-sun');
            }
        }

        themeBtn.addEventListener('click', () => {
            document.body.classList.toggle('dark-mode');
            const isDark = document.body.classList.contains('dark-mode');
            localStorage.setItem('darkMode', isDark);
            
            const icon = themeBtn.querySelector('i');
            if (isDark) {
                icon.classList.remove('fa-moon');
                icon.classList.add('fa-sun');
            } else {
                icon.classList.remove('fa-sun');
                icon.classList.add('fa-moon');
            }
        });
    }

    // Admin Access Protection / Redirection (for consistency)
    const adminBtn = document.getElementById('admin-access');
    if (adminBtn) {
        adminBtn.addEventListener('click', () => {
            // Already in admin, maybe just scroll to top or alert
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    // GitHub Publish Logic
    const btnPublish = document.getElementById('btn-publish');
    if (btnPublish) {
        if (!IS_LOCAL_SERVER) {
            // On GitHub Pages: show info instead of trying to call missing API
            btnPublish.title = 'Solo disponible desde el administrador local';
            btnPublish.style.opacity = '0.4';
            btnPublish.style.cursor = 'not-allowed';
            btnPublish.addEventListener('click', (e) => {
                e.preventDefault();
                alert('⚠️ La función "Publicar en GitHub" solo está disponible cuando abres el administrador desde tu PC con el servidor local en marcha (Abrir_Administrador.bat).');
            });
        } else {
            btnPublish.addEventListener('click', () => {
                if (!confirm('Esto subirá todos los cambios guardados a la web pública de GitHub. ¿Continuar?')) return;
                
                btnPublish.disabled = true;
                btnPublish.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Publicando...';
                
                const publishUrl = window.location.protocol === 'file:'
                    ? 'http://localhost:3001/api/publish'
                    : `${window.location.origin}/api/publish`;
                
                fetch(publishUrl, { method: 'POST' })
                    .then(res => res.json())
                    .then(data => {
                        if (data.success) {
                            showToast('✅ ¡Enviado a GitHub!');
                            alert('Los cambios se han enviado. GitHub tardará unos 2-3 minutos en actualizar la web pública. Por favor, espera un poco antes de refrescar la página pública.');
                        } else {
                            alert('Error al publicar: ' + data.message);
                        }
                    })
                    .catch(err => {
                        console.error(err);
                        alert('Error conectando al servidor para publicar. Asegúrate de que el servidor local está en marcha.');
                    })
                    .finally(() => {
                        btnPublish.disabled = false;
                        btnPublish.innerHTML = '<i class="fab fa-github"></i> Publicar en GitHub';
                    });
            });
        }
    }

    // --- Unified Settings & UI Initializers ---
    if (typeof initSettingsEditors === 'function') initSettingsEditors();
    if (typeof setupDragAndDrop === 'function') setupDragAndDrop();
    
    // UI add buttons
    const btnAddMenu = document.getElementById('btn-add-menu');
    if (btnAddMenu) {
        btnAddMenu.addEventListener('click', () => {
            if (window.__currentMenusScope === 'spa') {
                if (typeof window.__spaMenuAdd === 'function') window.__spaMenuAdd();
                return;
            }
            const currentRows = document.querySelectorAll('#menus-container .menu-row').length;
            if (typeof addMenuRow === 'function') addMenuRow(currentRows + 1, '', 'fa-folder', {}, '');
        });
    }
    const btnAddNews = document.getElementById('btn-add-news');
    if (btnAddNews) {
        btnAddNews.addEventListener('click', () => {
            if (typeof addNewsRow === 'function') addNewsRow(document.getElementById('featured-news-container'), '', '');
        });
    }
    const btnAddGraphic = document.getElementById('btn-add-graphic-line');
    if (btnAddGraphic) {
        btnAddGraphic.addEventListener('click', () => {
            if (typeof addGraphicLineRow === 'function') addGraphicLineRow(document.getElementById('graphic-lines-container'), '');
        });
    }
    
    // Save Menus Config (Hoteles + Spa unificado)
    const btnSaveMenus = document.getElementById('btn-save-menus');
    if (btnSaveMenus) {
        btnSaveMenus.addEventListener('click', () => {
            try {
                const { newNav, idMap } = collectMenus();
                let renumbered = false;

                // --- Safety check: warn if protocols would be renumbered ---
                if (Object.keys(idMap).length > 0) {
                    const affectedProtocols = adminProtocols.filter(p => {
                        if (!p.section) return false;
                        const parts = p.section.split('.');
                        return idMap[p.section] || idMap[parts[0]];
                    });

                    const changesList = Object.entries(idMap)
                        .map(([old, nw]) => `Sección ${old} → ${nw}`)
                        .join('\n');

                    const confirmed = confirm(
                        `⚠️ ATENCIÓN: Este cambio de orden renumeraría ${affectedProtocols.length} protocolo(s).\n\n` +
                        `Cambios detectados:\n${changesList}\n\n` +
                        `❓ ¿Deseas aplicar la renumeración de protocolos?\n\n` +
                        `Pulsa ACEPTAR para renumerar. Pulsa CANCELAR para guardar solo los nombres/iconos/descripciones sin cambiar los números de sección.`
                    );

                    if (confirmed) {
                        syncProtocolsWithNewIds(idMap);
                        renumbered = true;
                    }
                }

                if (typeof navigation_config !== 'undefined') {
                    Object.keys(navigation_config).forEach(key => delete navigation_config[key]);
                    Object.assign(navigation_config, newNav);
                }
                saveToServer(renumbered ? adminProtocols : undefined, newNav, typeof home_config !== 'undefined' ? home_config : undefined);
                showToast('Configuración de menús (Hoteles y Spa) guardada');
                populateCategories();
            } catch(e) {
                alert('Error al guardar menús: ' + e.message);
            }
        });
    }

    // Save Home Config
    const btnSaveInicio = document.getElementById('btn-save-inicio');
    if (btnSaveInicio) {
        btnSaveInicio.addEventListener('click', () => {
            try {
                const parsedHome = collectInicio();
                saveToServer(undefined, typeof navigation_config !== 'undefined' ? navigation_config : undefined, parsedHome);
                showToast('Configuración de inicio guardada');
            } catch(e) {
                alert('Error al guardar inicio: ' + e.message);
            }
        });
    }

    // Icon Bank Listeners
    const btnCloseIconBank = document.getElementById('btn-close-icon-bank');
    if (btnCloseIconBank) {
        btnCloseIconBank.addEventListener('click', () => {
            document.getElementById('icon-bank-modal').style.display = 'none';
        });
    }

    // Errores Comunes
    const cbHasErrors = document.getElementById('edit-has-common-errors');
    const errorsContainer = document.getElementById('common-errors-list-container');
    if (cbHasErrors && errorsContainer) {
        cbHasErrors.addEventListener('change', () => {
            errorsContainer.style.display = cbHasErrors.checked ? 'block' : 'none';
        });
    }
    const btnAddError = document.getElementById('btn-add-common-error');
    if (btnAddError) {
        btnAddError.addEventListener('click', () => {
            renderCommonErrorItem();
        });
    }

    const btnAddMedia = document.getElementById('btn-add-media');
    if (btnAddMedia) {
        btnAddMedia.addEventListener('click', () => {
            renderMediaItem({ type: 'image', url: '', caption: '' }, 'media-list-container');
        });
    }

    const btnAddChannelMedia = document.getElementById('btn-add-channel-media');
    if (btnAddChannelMedia) {
        btnAddChannelMedia.addEventListener('click', () => {
            renderMediaItem({ type: 'image', url: '', caption: '' }, 'channel-media-list-container');
        });
    }

    const iconSearch = document.getElementById('icon-search');
    if (iconSearch) {
        iconSearch.addEventListener('input', (e) => {
            if (typeof renderIconBank === 'function') renderIconBank(e.target.value);
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAdmin);
} else {
    initAdmin();
}

function switchTab(tabId) {
    document.querySelectorAll('.tab-page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    
    if (tabId === 'editor') {
        document.getElementById('tab-editor').classList.add('active');
    } else {
        const page = document.getElementById(`tab-${tabId}`);
        if (page) page.classList.add('active');
        
        const activeBtn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
        if (activeBtn) activeBtn.classList.add('active');

        if (tabId === 'canales') {
            initCanalesTab();
        }
        
        if (tabId === 'comentarios') {
            if (IS_LOCAL_SERVER) {
                loadAdminComments();
            }
        }

        if (tabId === 'seguridad' && typeof window.renderSecurityAdminTab === 'function') {
            window.renderSecurityAdminTab();
        }

        if (tabId === 'spa') {
            renderSpaAdminTab();
        }
    }
}

function renderAdminTable(data) {
    const tbody = document.getElementById('protocol-table-body');
    tbody.innerHTML = '';

    const safeData = Array.isArray(data) ? [...data] : [];

    if (safeData.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center">No se encontraron protocolos.</td></tr>';
        return;
    }

    // Sort dynamically based on state
    safeData.sort((a, b) => {
        let valA, valB;
        
        switch (currentSortColumn) {
            case 'id':
                // Section like "1.10" -> ID is "1", sub is "10"
                valA = parseInt((a.section || '0').split('.')[0]) || 0;
                valB = parseInt((b.section || '0').split('.')[0]) || 0;
                break;
            case 'section':
                valA = a.section || '';
                valB = b.section || '';
                break;
            case 'title':
                valA = a.title || '';
                valB = b.title || '';
                break;
            case 'date':
                valA = new Date(a.published || 0).getTime();
                valB = new Date(b.published || 0).getTime();
                break;
            case 'source':
                valA = a.source || 'Ambos';
                valB = b.source || 'Ambos';
                break;
            case 'category':
                const navC = typeof navigation_config !== 'undefined' ? navigation_config : {};
                const cIdA = (a.section || '0').split('.')[0];
                const cIdB = (b.section || '0').split('.')[0];
                valA = navC[cIdA] ? navC[cIdA].name : '';
                valB = navC[cIdB] ? navC[cIdB].name : '';
                break;
            default:
                valA = a.section || '';
                valB = b.section || '';
        }

        let comparison = 0;
        
        // Special natural string sort for section
        if (currentSortColumn === 'section') {
            const partsA = valA.split('.').map(n => parseInt(n) || 0);
            const partsB = valB.split('.').map(n => parseInt(n) || 0);
            for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
                const numA = partsA[i] || 0;
                const numB = partsB[i] || 0;
                if (numA !== numB) {
                    comparison = numA - numB;
                    break;
                }
            }
        } 
        // Number/Date compare
        else if (typeof valA === 'number' && typeof valB === 'number') {
            comparison = valA - valB;
        } 
        // String compare
        else {
            comparison = valA.toString().localeCompare(valB.toString());
        }

        // Apply direction
        return currentSortDirection === 'asc' ? comparison : -comparison;
    });

    // Update Header Icons
    document.querySelectorAll('.sort-header').forEach(th => {
        const icon = th.querySelector('i');
        if (th.getAttribute('data-sort') === currentSortColumn) {
            icon.className = currentSortDirection === 'asc' ? 'fas fa-sort-up' : 'fas fa-sort-down';
        } else {
            icon.className = 'fas fa-sort';
        }
    });

    safeData.forEach((p) => {
        // Find actual index in adminProtocols for editing/deleting since we sorted safeData
        const actualIndex = adminProtocols.indexOf(p);
        
        const tr = document.createElement('tr');
        const isHidden = p.hidden === true;
        
        // Skip rendering annulled protocols unless "Show Annulled" is checked
        const showAnnulled = document.getElementById('show-annulled')?.checked;
        if (p.anulado && !showAnnulled) return;
        
        const secVal = p.section || 'N/A';
        const dateVal = formatAdminDate(p.updated || p.published);
        const sourceVal = p.source || 'Ambos';

        // Resolve category name from navigation_config
        const navConf = typeof navigation_config !== 'undefined' ? navigation_config : {};
        const catId = p.section ? String(p.section).split('.')[0] : null;
        let catName = catId && navConf[catId] ? navConf[catId].name : null;

        // Check alerts status for extra labels
        let extraLabels = [];
        
        // 1. Agregar etiquetas basadas en propiedades directas del protocolo (Prioridad)
        if (p.isCritical) {
            extraLabels.push('<span class="category-pill alert-critical"><i class="fas fa-exclamation-circle"></i> Error Crítico</span>');
        }
        if (p.isAnnouncement) {
            extraLabels.push('<span class="category-pill alert-announce"><i class="fas fa-bullhorn"></i> Comunicado</span>');
        }

        // 2. Si no tiene marcas directas, intentar buscar por sección en home_config (compatibilidad)
        if (extraLabels.length === 0 && typeof home_config !== 'undefined' && home_config.alerts) {
            if (home_config.alerts.critical_errors?.items?.some(i => i.id === p.section)) {
                extraLabels.push('<span class="category-pill alert-critical"><i class="fas fa-exclamation-circle"></i> Error Crítico</span>');
            }
            if (home_config.alerts.announcements?.items?.some(i => i.id === p.section)) {
                extraLabels.push('<span class="category-pill alert-announce"><i class="fas fa-bullhorn"></i> Comunicado</span>');
            }
        }

        // 3. Agregar etiquetas basadas en categorías del protocolo
        if (p.categories && p.categories.length > 0) {
            p.categories.forEach(c => {
                const isError = c.toLowerCase().includes('error');
                const isAnnounce = c.toLowerCase().includes('comunicado');
                
                // Evitar duplicar si ya lo pusimos arriba
                const hasCritical = extraLabels.some(l => l.includes('alert-critical'));
                const hasAnnounce = extraLabels.some(l => l.includes('alert-announce'));
                
                if (isError && !hasCritical) {
                    extraLabels.push('<span class="category-pill alert-critical"><i class="fas fa-exclamation-circle"></i> ' + c + '</span>');
                } else if (isAnnounce && !hasAnnounce) {
                    extraLabels.push('<span class="category-pill alert-announce"><i class="fas fa-bullhorn"></i> ' + c + '</span>');
                } else if (!isError && !isAnnounce) {
                    // Solo categorías normales (ej: "1ª Sección") si no es "General" cuando ya hay alertas
                    if (c !== 'General' || extraLabels.length === 0) {
                        extraLabels.push(`<span class="category-pill"><i class="fas fa-folder-open"></i> ${c}</span>`);
                    }
                }
            });
        }

        const categoryHtml = (catName || extraLabels.length > 0) ? `
            <div style="display: flex; flex-wrap: wrap; gap: 4px;">
                ${catName ? `
                    <span class="category-pill">
                        <i class="fas fa-folder-open" style="color: #0a6aa1; margin-right: 4px;"></i> ${catName}
                    </span>
                ` : ''}
                ${extraLabels.join('')}
            </div>
        ` : '<span style="color:#ccc; font-size:0.8rem;">Sin categoría</span>';

        let statusIcon = '';
        if (p.status === 'Activo') statusIcon = '<span style="color: #28a745; margin-right: 5px;" title="Activo"><i class="fas fa-check-circle"></i></span>';
        else if (p.status === 'En redacción') statusIcon = '<span style="color: #fd7e14; margin-right: 5px;" title="En redacción"><i class="fas fa-edit"></i></span>';
        else if (p.status === 'En proceso') statusIcon = '<span style="color: #dc3545; margin-right: 5px;" title="En proceso"><i class="fas fa-spinner fa-spin"></i></span>';
        else if (p.title && p.title.includes('🟢')) statusIcon = '<span style="color: #28a745; margin-right: 5px;" title="Activo"><i class="fas fa-check-circle"></i></span>';

        // Visibility and Annulled badges
        let badges = [];
        if (isHidden) badges.push('<span style="display:inline-flex;align-items:center;gap:4px;background:#ffecec;color:#c0392b;border:1px solid #f5c6cb;border-radius:12px;font-size:0.7rem;font-weight:700;padding:2px 8px;margin-left:8px;"><i class="fas fa-eye-slash"></i> OCULTO</span>');
        if (p.anulado) badges.push('<span style="display:inline-flex;align-items:center;gap:4px;background:#fff3cd;color:#856404;border:1px solid #ffeeba;border-radius:12px;font-size:0.7rem;font-weight:700;padding:2px 8px;margin-left:8px;"><i class="fas fa-ban"></i> ANULADO</span>');
        
        const visibilityBadge = badges.join('');

        const titleStyle = (isHidden || p.anulado) ? 'text-decoration: line-through; color: #aaa;' : 'color: #333;';
        const rowOpacity = p.anulado ? '0.45' : (isHidden ? '0.6' : '1');
        const rowBackground = p.anulado ? '#fff9f9' : (isHidden ? '#f8f8f8' : 'transparent');
        const rowBorder = p.anulado ? 'border-left: 4px solid #e67e22;' : '';
        
        tr.style.opacity = rowOpacity;
        tr.style.background = rowBackground;
        tr.style.cssText += rowBorder;

        tr.innerHTML = `
            <td>
                <div style="display: flex; align-items: center; gap: 12px;">
                    <span class="section-number">${secVal}</span>
                    <strong style="font-size: 1rem; ${titleStyle} display: flex; align-items: center; flex-wrap:wrap; gap:4px;">${statusIcon} ${p.title || 'Sin Título'}${visibilityBadge}</strong>
                </div>
            </td>
            <td>
                ${categoryHtml}
            </td>
            <td>
                <span class="hotel-badge">
                    <i class="fas fa-hotel" style="color: #0a6aa1; font-size: 0.8rem;"></i> ${sourceVal}
                </span>
            </td>
            <td style="color: #6c757d; font-size: 0.85rem; font-weight: 500;">${dateVal}</td>
            <td class="actions-cell">
                <button class="btn-icon" onclick="toggleVisibility(${actualIndex})" title="${isHidden ? 'Hacer visible' : 'Ocultar de la web'}" style="color: ${isHidden ? '#c0392b' : '#27ae60'};"><i class="fas ${isHidden ? 'fa-eye-slash' : 'fa-eye'}"></i></button>
                <button class="btn-icon" onclick="exportProtocolToWord(${actualIndex})" title="Descargar Word" style="color: #2980b9;"><i class="fas fa-file-word"></i></button>
                ${p.anulado 
                    ? `<button class="btn-icon btn-reactivate" onclick="anularProtocol(${actualIndex})" title="Reactivar protocolo" style="color: #27ae60;"><i class="fas fa-undo"></i></button>`
                    : `<button class="btn-icon" onclick="openEditor(${actualIndex})" title="Editar"><i class="fas fa-edit"></i></button>
                       <button class="btn-icon btn-delete" onclick="anularProtocol(${actualIndex})" title="Anular" style="color: #e67e22;"><i class="fas fa-ban"></i></button>`
                }
            </td>
        `;
        tbody.appendChild(tr);
    });

}

function toggleVisibility(index) {
    const p = adminProtocols[index];
    if (!p) return;
    
    const newState = !p.hidden;
    p.hidden = newState;
    
    // Save to server immediately
    saveToServer(adminProtocols);
    
    // Re-render the table
    const searchVal = document.getElementById('admin-search')?.value || '';
    if (searchVal) {
        const filtered = adminProtocols.filter(pr =>
            (pr.title || '').toLowerCase().includes(searchVal.toLowerCase()) ||
            (pr.section || '').toLowerCase().includes(searchVal.toLowerCase())
        );
        renderAdminTable(filtered);
    } else {
        renderAdminTable(adminProtocols);
    }
    
    showToast(newState ? '🙈 Protocolo ocultado de la web pública' : '👁️ Protocolo visible en la web pública');
}

function findSpaCategoryValueForSection(sec) {
    const s = String(sec || '').trim();
    const menus = typeof ensureSpaMenusConfig === 'function' ? ensureSpaMenusConfig() : [];
    for (const m of menus) {
        for (const sf of (m.subfolders || [])) {
            if ((sf.sections || []).map(String).includes(s)) {
                return `spa-sub:${m.id}:${sf.id}`;
            }
        }
        if ((m.sections || []).map(String).includes(s)) {
            return `spa-menu:${m.id}`;
        }
    }
    return menus[0] ? `spa-menu:${menus[0].id}` : '5.2';
}

function populateCategories() {
    const select = document.getElementById('edit-category');
    const prevVal = select.value;
    const sourceVal = (document.getElementById('edit-source') ? document.getElementById('edit-source').value : '') || 'Ambos hoteles';
    const isSpaOnly = sourceVal === 'Cumbria Bienestar';

    select.innerHTML = isSpaOnly ? '' : '<option value="">Sin Sección</option>';

    if (isSpaOnly && typeof ensureSpaMenusConfig === 'function') {
        const spaMenus = ensureSpaMenusConfig();
        const iconEmoji = (ic) => ic === 'fa-ticket-alt' ? '🎟️' : (ic === 'fa-book' ? '📖' : '🪷');
        spaMenus.forEach(m => {
            const opt = document.createElement('option');
            opt.value = `spa-menu:${m.id}`;
            opt.textContent = `${iconEmoji(m.icon)} ${m.name}`;
            opt.style.fontWeight = '700';
            select.appendChild(opt);

            (m.subfolders || []).forEach(sf => {
                const subOpt = document.createElement('option');
                subOpt.value = `spa-sub:${m.id}:${sf.id}`;
                subOpt.textContent = `\u00A0\u00A0\u2514 📁 ${m.name} › ${sf.name}`;
                subOpt.style.color = '#0a6aa1';
                select.appendChild(subOpt);
            });
        });

        if (prevVal && Array.from(select.options).some(o => o.value === prevVal)) {
            select.value = prevVal;
        } else if (select.options.length > 0) {
            select.value = select.options[0].value;
        }
        return;
    }
    
    let navConf = typeof navigation_config !== 'undefined' ? navigation_config : {};
    try {
        if (document.getElementById('edit-menus-json').value) {
            navConf = JSON.parse(document.getElementById('edit-menus-json').value);
        }
    } catch(e) {}
    
    if (navConf) {
        Object.entries(navConf).sort((a,b) => parseInt(a[0]) - parseInt(b[0])).forEach(([id, cat]) => {
            // Parent category option (solo para hoteles/recepción, no para solo Spa)
            if (!isSpaOnly) {
                const option = document.createElement('option');
                option.value = id;
                option.textContent = `${id}. ${cat.name}`;
                select.appendChild(option);
            }

            // Subsection options (indented) — only numeric-style IDs like "8.1"
            if (cat.subsections && typeof cat.subsections === 'object') {
                const numericSubs = Object.entries(cat.subsections)
                    .filter(([subId]) => /^\d+\.\d/.test(subId))
                    .filter(([subId]) => {
                        const isSpaSub = subId === '5.2' || subId.startsWith('5.2.');
                        return isSpaOnly ? isSpaSub : !isSpaSub;
                    })
                    .sort((a, b) => {
                        const nA = parseFloat(a[0].split('.').slice(1).join('.'));
                        const nB = parseFloat(b[0].split('.').slice(1).join('.'));
                        return nA - nB;
                    });

                numericSubs.forEach(([subId, subName]) => {
                    const subOption = document.createElement('option');
                    subOption.value = subId;
                    subOption.textContent = isSpaOnly ? `${subId}. ${subName}` : `\u00A0\u00A0\u2514 ${subId}. ${subName}`;
                    subOption.style.color = '#0a6aa1';
                    select.appendChild(subOption);
                });
            }
        });
    }

    if (prevVal && Array.from(select.options).some(o => o.value === prevVal)) {
        select.value = prevVal;
    }
}

function updateParentSections(selectedParent = '') {
    const rawCat = document.getElementById('edit-category').value;
    const categoryId = (rawCat && (rawCat.startsWith('spa-menu:') || rawCat.startsWith('spa-sub:'))) ? '5.2' : rawCat;
    const parentSelect = document.getElementById('edit-parent-section');
    parentSelect.innerHTML = '<option value="">-- Es apartado principal --</option>';
    
    if (!categoryId) return;

    const isSubsection = categoryId.includes('.');

    let parents;
    if (isSubsection) {
        // categoryId is e.g. "8.1" — find protocols at depth 3 (8.1.X)
        const subParts = categoryId.split('.');
        parents = adminProtocols.filter(p => {
            if (!p.section) return false;
            const parts = p.section.split('.');
            return parts.length === 3 && parts[0] === subParts[0] && parts[1] === subParts[1];
        });
    } else {
        // categoryId is e.g. "8" — find protocols at depth 2 (8.Y)
        parents = adminProtocols.filter(p => {
            if (!p.section) return false;
            const parts = p.section.split('.');
            return parts.length === 2 && parts[0] === categoryId;
        });
    }
    
    // Natural Sort
    parents.sort((a, b) => a.section.localeCompare(b.section, undefined, { numeric: true }));
    
    parents.forEach(p => {
        const option = document.createElement('option');
        option.value = p.section;
        const cleanTitle = p.title.replace(/\{.*?\}/, '').trim();
        option.textContent = `${p.section} ${cleanTitle}`;
        parentSelect.appendChild(option);
    });
    
    if (selectedParent) parentSelect.value = selectedParent;
}

function generateNextId(force = false) {
    const rawCat = document.getElementById('edit-category').value.trim();
    const categoryId = (rawCat.startsWith('spa-menu:') || rawCat.startsWith('spa-sub:')) ? '5.2' : rawCat;
    const parentSection = document.getElementById('edit-parent-section').value.trim();
    const sectionInput = document.getElementById('edit-section');
    
    if (!categoryId) {
        sectionInput.value = '';
        return;
    }
    
    // Only auto-generate if it's a NEW protocol OR if the field is empty OR if forced
    if (editingIndex !== -1 && sectionInput.value && !force) return;

    let highest = 0;
    const isSubsectionCategory = categoryId.includes('.');

    if (parentSection) {
        // Creating a SUB-PROTOCOL under an existing parent (X.Y.Z or X.Y.Z.W)
        const parentParts = parentSection.split('.');
        adminProtocols.forEach(p => {
            if (!p.section) return;
            const parts = p.section.split('.');
            // Must be exactly one level deeper than parent
            if (parts.length === parentParts.length + 1) {
                const matchesParent = parentParts.every((seg, i) => parts[i] === seg);
                if (matchesParent) {
                    const num = parseInt(parts[parentParts.length]);
                    if (!isNaN(num) && num > highest) highest = num;
                }
            }
        });
        sectionInput.value = `${parentSection}.${highest + 1}`;
    } else if (isSubsectionCategory) {
        // categoryId is e.g. "8.1" — next protocol is 8.1.Y
        const subParts = categoryId.split('.');
        adminProtocols.forEach(p => {
            if (!p.section) return;
            const parts = p.section.split('.');
            if (parts.length === subParts.length + 1) {
                const matchesParent = subParts.every((seg, i) => parts[i] === seg);
                if (matchesParent) {
                    const num = parseInt(parts[subParts.length]);
                    if (!isNaN(num) && num > highest) highest = num;
                }
            }
        });
        sectionInput.value = `${categoryId}.${highest + 1}`;
    } else {
        // Creating a MAIN-PROTOCOL (X.Y) under top-level category X
        adminProtocols.forEach(p => {
            if (!p.section) return;
            const parts = p.section.split('.');
            if (parts.length === 2 && parts[0] === categoryId) {
                const num = parseInt(parts[1]);
                if (!isNaN(num) && num > highest) highest = num;
            }
        });
        sectionInput.value = `${categoryId}.${highest + 1}`;
    }
}

function renderCommonErrorItem(errorData = { error: '', solution: '' }) {
    const container = document.getElementById('common-errors-items');
    if (!container) return;
    
    const item = document.createElement('div');
    item.className = 'common-error-item';
    item.style = "display: grid; grid-template-columns: 1fr 1fr 40px; gap: 10px; background: #fdf2f2; padding: 12px; border: 1px solid #ffcfca; border-radius: 8px; align-items: start; margin-bottom: 8px;";
    
    item.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 4px;">
            <label style="font-size: 0.65rem; font-weight: 800; color: #dc3545; text-transform: uppercase;">A) EL ERROR FRECUENTE</label>
            <textarea class="error-text" placeholder="Ej: No pedir tarjeta al reservar" style="width: 100%; border: 1px solid #ffcfca; border-radius: 6px; padding: 8px; height: 60px; font-size: 0.85rem; resize: vertical; background: white;">${errorData.error || ''}</textarea>
        </div>
        <div style="display: flex; flex-direction: column; gap: 4px;">
            <label style="font-size: 0.65rem; font-weight: 800; color: #157347; text-transform: uppercase;">B) LA SOLUCIÓN CORRECTA</label>
            <textarea class="solution-text" placeholder="Ej: Siempre tokenizar tarjeta o pedir link REDSYS" style="width: 100%; border: 1px solid #c3e6cb; border-radius: 6px; padding: 8px; height: 60px; font-size: 0.85rem; resize: vertical; color: #157347; font-weight: 600; background: #f9fffb;">${errorData.solution || ''}</textarea>
        </div>
        <div style="display: flex; align-items: center; justify-content: center; height: 100%; padding-top: 15px;">
            <button type="button" onclick="this.closest('.common-error-item').remove()" style="background: none; border: none; color: #dc3545; cursor: pointer; font-size: 1.1rem; padding: 5px;" title="Eliminar entrada"><i class="fas fa-trash-alt"></i></button>
        </div>
    `;
    container.appendChild(item);
}

function renderMediaItem(mediaData = { type: 'image', url: '', caption: '' }, containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    const item = document.createElement('div');
    item.className = 'media-list-item';
    item.style = "display: flex; flex-direction: column; gap: 10px; background: #f9f0fd; padding: 12px; border: 1px solid #e1bee7; border-radius: 8px; margin-bottom: 8px;";
    
    const safeUrl = (mediaData.url || '').replace(/"/g, '&quot;');
    const safeCaption = (mediaData.caption || '').replace(/"/g, '&quot;');
    
    item.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center;">
            <select class="media-type" style="padding: 6px; border-radius: 6px; border: 1px solid #ce93d8; font-weight: 600; color: #6a1b9a; background: #f3e5f5; outline: none;">
                <option value="image" ${mediaData.type === 'image' ? 'selected' : ''}>🖼️ Imagen</option>
                <option value="video" ${mediaData.type === 'video' ? 'selected' : ''}>🎥 Vídeo (MP4/Youtube/Drive)</option>
            </select>
            <button type="button" onclick="this.closest('.media-list-item').remove()" style="background: none; border: none; color: #dc3545; cursor: pointer; font-size: 1.1rem; padding: 5px;" title="Eliminar multimedia"><i class="fas fa-trash-alt"></i></button>
        </div>
        <input type="text" class="media-url" placeholder="URL (ej: https://...)" value="${safeUrl}" style="width: 100%; border: 1px solid #ce93d8; border-radius: 6px; padding: 8px; font-size: 0.85rem;">
        <input type="text" class="media-caption" placeholder="Título o Pie de foto..." value="${safeCaption}" style="width: 100%; border: 1px solid #ce93d8; border-radius: 6px; padding: 8px; font-size: 0.85rem;">
    `;
    container.appendChild(item);
}

function openEditor(index = -1, options = null) {
    editingIndex = index;
    const form = document.getElementById('protocol-form');
    const title = document.getElementById('editor-title');
    const btnDelete = document.getElementById('btn-delete-editor');
    const htmlEditor = document.getElementById('html-editor');
    const btnHtml = document.getElementById('btn-toggle-html');
    
    switchTab('editor');
    initQuill();

    const sourceSelect = document.getElementById('edit-source');
    if (sourceSelect && !sourceSelect.dataset.spaFilterBound) {
        sourceSelect.dataset.spaFilterBound = '1';
        sourceSelect.addEventListener('change', () => {
            populateCategories();
            updateParentSections('');
            if (typeof generateNextId === 'function') generateNextId();
        });
    }

    if (index === -1) {
        // NEW PROTOCOL
        isHtmlMode = false;
        title.textContent = 'Nuevo Protocolo';
        if (btnDelete) btnDelete.style.display = 'none';
        form.reset();
        if (options && options.defaultSource && sourceSelect) {
            sourceSelect.value = options.defaultSource;
        }
        populateCategories();
        
        quill.root.innerHTML = '';
        htmlEditor.value = '';
        
        document.getElementById('edit-date').value = 'Automática';
        document.getElementById('edit-category').value = '';
        document.getElementById('edit-parent-section').value = '';
        document.getElementById('edit-section').value = '';
        updateParentSections();
        
        document.getElementById('edit-is-critical').checked = false;
        document.getElementById('edit-is-announcement').checked = false;

        // Reset Errores Comunes
        document.getElementById('edit-has-common-errors').checked = false;
        document.getElementById('common-errors-list-container').style.display = 'none';
        document.getElementById('common-errors-items').innerHTML = '';
        
        // Ensure visual mode UI
        htmlEditor.style.display = 'none';
        document.querySelector('.ql-toolbar').style.display = 'block';
        document.getElementById('quill-editor').style.display = 'block';
        btnHtml.innerHTML = '<i class="fas fa-code"></i> Editar en HTML puro';
        btnHtml.classList.add('btn-secondary');
        btnHtml.classList.remove('btn-primary');
        
        // Final check to see if we can suggest an ID immediately if a category is selected
        if (options && options.defaultCategory) {
            const catEl = document.getElementById('edit-category');
            if (catEl && Array.from(catEl.options).some(o => o.value === options.defaultCategory)) {
                catEl.value = options.defaultCategory;
            }
            updateParentSections();
        }
        generateNextId();
        if (options && options.defaultSection) {
            document.getElementById('edit-section').value = options.defaultSection;
        }
    } else {
        // EDIT EXISTING PROTOCOL
        title.textContent = 'Editar Protocolo';
        if (btnDelete) btnDelete.style.display = 'block';
        const p = adminProtocols[index];
        document.getElementById('edit-source').value = p.source || 'Ambos hoteles';
        populateCategories();
        document.getElementById('edit-title').value = p.title || '';
        document.getElementById('edit-section').value = p.section || '';
        
        // Try to set category and parent from section
        if (p.section) {
            const parts = p.section.split('.');
            let catId = '';
            let parentId = '';
            
            const categorySelect = document.getElementById('edit-category');
            const isSpaProto = (p.source === 'Cumbria Bienestar') || String(p.section).startsWith('5.2.');
            
            if (isSpaProto && Array.from(categorySelect.options).some(o => o.value.startsWith('spa-'))) {
                catId = findSpaCategoryValueForSection(p.section);
                if (parts.length > 3) {
                    parentId = parts.slice(0, -1).join('.');
                }
            } else if (parts.length >= 2) {
                const possibleSubCat = `${parts[0]}.${parts[1]}`;
                const hasSubCat = Array.from(categorySelect.options).some(opt => opt.value === possibleSubCat);
                
                if (hasSubCat) {
                    catId = possibleSubCat;
                    if (parts.length > 2) {
                        if (parts.length > 3) {
                            parentId = parts.slice(0, -1).join('.');
                        } else {
                            parentId = '';
                        }
                    }
                } else {
                    catId = parts[0];
                    if (parts.length > 1) {
                        if (parts.length > 2) {
                            parentId = parts.slice(0, -1).join('.');
                        } else {
                            parentId = '';
                        }
                    }
                }
            } else {
                catId = parts[0];
            }

            document.getElementById('edit-category').value = catId;
            updateParentSections(parentId);
        } else {
            document.getElementById('edit-category').value = '';
            updateParentSections('');
        }
        
        document.getElementById('edit-source').value = p.source || 'Ambos hoteles';
        document.getElementById('edit-status').value = p.status || '';
        document.getElementById('edit-date').value = 'Automática';

        // Check isCritical and isAnnouncement from protocol or fallback to home_config
        let isCritical = p.isCritical === true;
        let isAnnouncement = p.isAnnouncement === true;
        
        // Fallback to searching in global home_config if not set on object
        if (!p.isCritical && !p.isAnnouncement && typeof home_config !== 'undefined' && home_config.alerts) {
            if (home_config.alerts.critical_errors?.items) {
                isCritical = home_config.alerts.critical_errors.items.some(i => i.id === p.section);
            }
            if (home_config.alerts.announcements?.items) {
                isAnnouncement = home_config.alerts.announcements.items.some(i => i.id === p.section);
            }
        }
        
        document.getElementById('edit-is-critical').checked = isCritical;
        document.getElementById('edit-is-announcement').checked = isAnnouncement;

        // Media Load
        currentProtocolMedia = p.media || [];
        const mediaContainer = document.getElementById('media-list-container');
        if (mediaContainer) mediaContainer.innerHTML = '';
        
        if (currentProtocolMedia.length === 0) {
            if (p.image_url) currentProtocolMedia.push({ type: 'image', url: p.image_url, caption: p.image_caption || '' });
            if (p.video_url) currentProtocolMedia.push({ type: 'video', url: p.video_url, caption: p.video_caption || '' });
        }
        
        currentProtocolMedia.forEach(m => renderMediaItem(m, 'media-list-container'));

        // Errores Comunes Load
        const commonErrors = p.commonErrors || [];
        const cbHasErrors = document.getElementById('edit-has-common-errors');
        const errorsItemsContainer = document.getElementById('common-errors-items');
        errorsItemsContainer.innerHTML = '';
        
        if (commonErrors.length > 0) {
            cbHasErrors.checked = true;
            document.getElementById('common-errors-list-container').style.display = 'block';
            commonErrors.forEach(err => renderCommonErrorItem(err));
        } else {
            cbHasErrors.checked = false;
            document.getElementById('common-errors-list-container').style.display = 'none';
        }

        // Elementos de video principal eliminados, usamos media list en su lugar
        
        // Preserve raw HTML to avoid stripping
        const rawContent = p.content || '';
        htmlEditor.value = rawContent;
        
        // Smart mode selection: if it contains complex HTML, default to HTML Mode
        const hasComplexHtml = rawContent.includes('class=') || rawContent.includes('style=') || rawContent.includes('<div') || rawContent.includes('<article');
        
        if (hasComplexHtml) {
            isHtmlMode = true;
            document.querySelector('.ql-toolbar').style.display = 'none';
            document.getElementById('quill-editor').style.display = 'none';
            htmlEditor.style.display = 'block';
            
            document.getElementById('html-links-manager').style.display = 'block';
            setTimeout(() => window.scanHtmlLinks(), 50);
            
            btnHtml.innerHTML = '<i class="fas fa-eye"></i> Editor Visual';
            btnHtml.classList.add('btn-primary');
            btnHtml.classList.remove('btn-secondary');
            
            // Only set innerHTML for quill secretly (might be discarded on switch), but do NOT dangerouslyPaste as it strips
            quill.root.innerHTML = rawContent;
            
        } else {
            isHtmlMode = false;
            htmlEditor.style.display = 'none';
            document.getElementById('html-links-manager').style.display = 'none';
            document.querySelector('.ql-toolbar').style.display = 'block';
            document.getElementById('quill-editor').style.display = 'block';
            
            btnHtml.innerHTML = '<i class="fas fa-code"></i> Editar en HTML puro';
            btnHtml.classList.add('btn-secondary');
            btnHtml.classList.remove('btn-primary');
            
            quill.clipboard.dangerouslyPasteHTML(rawContent);
        }
    }
    
    // Refresh attachments list if panel exists
    if (typeof refreshAttachmentsSummary === 'function') refreshAttachmentsSummary();
}

function initSettingsEditors() {
    const defaultNav = {
        '1': {
            name: 'Turnos y Personal',
            description: 'Operativa diaria y turnos',
            icon: 'fa-calendar-check',
            subsections: {
                '1.1': '📅 Operativa Diaria',
                '1.2': '🌅 Turno de Mañana',
                '1.3': '🌇 Turno de Tarde',
                '1.4': '🌙 Turno de Noche',
                '1.5': '👋 Bienvenida y Adaptación',
                '1.6': '🕗 Gestión de Personal',
                '1.7': '📅 Cuadrante de Turnos'
            },
            links: [
                { icon: 'fa-cloud', text: 'Cuadrante Online', url: 'https://cumbriaspahotel.github.io/Turnos-new/' },
                { icon: 'fa-umbrella-beach', text: 'Vacaciones del Personal', url: 'https://1drv.ms/x/c/7cdc5f6b199a606e/EWBW8z40KJtLlTyY-y6rLzUBLMk2FZGVYBhZlDpC04lFCQ?e=dZ7txS' },
                { icon: 'fa-lock', text: 'Selección de Personal', url: 'https://docs.google.com/spreadsheets/d/1J9bnXU3iw-vHemsgWOhOnpGhAPtsutbt6Y1UYRpAe74/edit?usp=sharing' }
            ]
        },
        '2': {
            name: 'Flujo de Recepción',
            description: 'Estancias, caja y calidad',
            icon: 'fa-walking',
            subsections: {
                '2.1': '🔑 El Ciclo del Huésped',
                '2.2': '💵 Finanzas y Caja',
                '2.3': '⭐ Calidad e Incidencias'
            },
            links: []
        },
        '3': {
            name: 'Reservas y Sistemas',
            description: 'PMS, channel y conectividad',
            icon: 'fa-desktop',
            subsections: {
                '3.1': '🏷️ Tarifas y Políticas',
                '3.2': '📋 Auditoría y Control',
                '3.3': '🔄 Conectividad',
                '3.4': '🖥️ Software PMS',
                '3.5': '📡 Canales Online',
                '3.6': '👤 Gestión Individual'
            },
            links: []
        },
        '4': {
            name: 'Eventos y Grupos',
            description: 'Operativa de eventos y F&B',
            icon: 'fa-users-cog',
            subsections: {
                '4.1': '👥 Operativa de Grupos',
                '4.2': '🍽️ Coordinación y Menús'
            },
            links: [
                { icon: 'fa-download', text: 'Descarga Menús', url: 'https://1drv.ms/f/c/7cdc5f6b199a606e/EspwQwoBy05Fu9q4XbKzGUsBNVdzDdnFam7JpqtDB7h1dg?e=we0DeU' },
                { icon: 'fa-file-invoice', text: 'Presupuesto Menú Eventos', url: 'https://nataliogc.github.io/menus-eventos/l' }
            ]
        },
        '5': {
            name: 'Seguridad y Bienestar',
            description: 'Emergencias, Spa y wellness',
            icon: 'fa-shield-alt',
            subsections: {
                '5.1': '🚨 Autoprotección y Emergencias',
                '5.2': '💧 Cumbria Bienestar (Spa)'
            },
            links: []
        },
        '6': {
            name: 'Biblioteca y Enlaces',
            description: 'Comunicados, manuales y nubes',
            icon: 'fa-book-reader',
            subsections: {
                '6.1': '📢 Comunicados y Noticias',
                '6.2': '📖 Manuales Oficiales',
                '6.3': '🏆 Reportes de Calidad',
                '6.4': '☁️ Enlaces Útiles (Nubes)'
            },
            links: [
                { icon: 'fa-link', text: '🗂️Archivos Guadiana →☁️', url: 'https://onedrive.live.com/?cid=7cdc5f6b199a606e&id=7CDC5F6B199A606E!s480cac55494b445d8cb4f87bff2b2c16&resid=7CDC5F6B199A606E!s480cac55494b445d8cb4f87bff2b2c16&ithint=folder&e=edtxgO&migratedtospo=true&redeem=aHR0cHM6Ly8xZHJ2Lm1zL2YvYy83Y2RjNWY2YjE5OWE2MDZlL0VsV3NERWhMU1YxRWpMVDRlXzhyTEJZQkdheERuNmNuRVZWRXM1QWdRSUZTdXc_ZT1lZHR4Z08=' },
                { icon: 'fa-link', text: '🗂️Archivos Cumbria →☁️', url: 'https://1drv.ms/f/c/7cdc5f6b199a606e/IgC2zNimWu27R5bEXKYkEjr1ARJwRIHuHL7FFZQO-EpPXBw?e=i9MRJB' },
                { icon: 'fa-link', text: '🗂️Procedimientos Sercotel →☁️', url: 'https://drive.google.com/drive/folders/1KETvtJnPCuXuguPc6EP3WGNl5MYhJZn5' },
                { icon: 'fa-link', text: '📷 Guadiana →☁️', url: 'https://onedrive.live.com/?cid=7cdc5f6b199a606e&id=7CDC5F6B199A606E!s0b80276d82dc46bfb9a7b4fd04ab7358&resid=7CDC5F6B199A606E!s0b80276d82dc46bfb9a7b4fd04ab7358&ithint=folder&e=HHXrIF&migratedtospo=true&redeem=aHR0cHM6Ly8xZHJ2Lm1zL2YvYy83Y2RjNWY2YjE5OWE2MDZlL0VtMG5nQXZjZ3I5R3VhZTBfUVNyYzFnQkFJQ2dXZnM4UVYyR0RmdTYzNzBDTWc_ZT1ISFhySUY=' },
                { icon: 'fa-link', text: '📷 Cumbria →☁️', url: 'https://onedrive.live.com/?cid=7cdc5f6b199a606e&id=7CDC5F6B199A606E%21s33321a5fa9ef4c26bccc1511d85168ad&resid=7CDC5F6B199A606E%21s33321a5fa9ef4c26bccc1511d85168ad&ithint=folder&e=9yGzl6&migratedtospo=true&redeem=aHR0cHM6Ly8xZHJ2Lm1zL2YvYy83Y2RjNWY2YjE5OWE2MDZlL0VsOGFNalB2cVNaTXZNd1ZFZGhSYUswQlhQRXBPZ1ZmWmpZMV9oQk1YSFlRRHc_ZT05eUd6bDY&v=validatepermission' },
                { icon: 'fa-link', text: '🎥 Video manuales y tutoriales→☁️', url: 'https://onedrive.live.com/?redeem=aHR0cHM6Ly8xZHJ2Lm1zL2YvYy83Y2RjNWY2YjE5OWE2MDZlL0VoYlBLUm5XXzlSUHZCSDMyY3ZUZXRrQkgyYmpmYWZseTVaUXcyY2x2R3Z6WkE%5FZT1DTWdyYm4&id=7CDC5F6B199A606E%21s1929cf16ffd64fd4bc11f7d9cbd37ad9&cid=7CDC5F6B199A606E' }
            ]
        }
    };

    const defaultHome = {
        alerts: {
            critical_errors: {
                title: 'Errores Críticos',
                icon: '<i class="fas fa-exclamation-triangle"></i>',
                items: [
                   { title: 'Registro de No shows obligatorio', date: 'Hoy' }
                ]
            },
            announcements: {
                title: 'Avisos Importantes',
                icon: '<i class="fas fa-bullhorn"></i>',
                items: [
                   { title: 'Revisar cuadrante de turnos', date: 'Ayer' }
                ]
            }
        }
    };

    const currentNav = typeof navigation_config !== 'undefined' ? navigation_config : defaultNav;
    const currentHome = typeof home_config !== 'undefined' ? home_config : defaultHome;

    document.getElementById('edit-menus-json').value = JSON.stringify(currentNav, null, 2);
    document.getElementById('edit-home-json').value = JSON.stringify(currentHome, null, 2);

    renderMenuUI(currentNav);
    renderInicioUI(currentHome);
}

function renderMenuUI(navObj) {
    const container = document.getElementById('menus-container');
    container.innerHTML = '';
    
    // Convert currentNav to array to handle sort/indices
    const sortedEntries = Object.entries(navObj).sort((a,b) => parseInt(a[0]) - parseInt(b[0]));
    
    sortedEntries.forEach(([id, cat], index) => {
        addMenuRow(id, cat.name, cat.icon, cat.subsections || {}, cat.description || '');
    });
}

function updateMenuOrder() {
    const rows = document.querySelectorAll('#menus-container .menu-row');
    rows.forEach((row, index) => {
        const idInput = row.querySelector('.menu-id');
        const oldId = idInput?.value;
        const newId = (index + 1).toString();
        
        if (idInput) idInput.value = newId;
        
        // Update sub-ids if they changed
        if (oldId && oldId !== newId) {
            const subInputs = row.querySelectorAll('.sub-id');
            subInputs.forEach(subIn => {
                const subPart = subIn.value.split('.')[1] || '1';
                subIn.value = `${newId}.${subPart}`;
            });
        }
    });
}

function addMenuRow(id, name, icon, subsections = {}, description = '') {
    const container = document.getElementById('menus-container');
    const row = document.createElement('div');
    row.className = 'menu-row';
    row.draggable = true;
    row.style = 'display:flex; flex-direction:column; gap: 10px; background: #fff; padding: 15px; border-radius: 8px; border: 1px solid #ddd; box-shadow: 0 2px 8px rgba(0,0,0,0.05); cursor: grab; position: relative; margin-bottom: 15px;';
    
    row.innerHTML = `
        <div class="menu-row-main" style="display:grid; grid-template-columns: 30px 80px 1fr 200px 100px 40px; gap: 12px; align-items: end; width: 100%;">
            <div style="display: flex; align-items: center; justify-content: center; height: 38px; color: #ccc;">
                <i class="fas fa-grip-lines"></i>
            </div>
            <div style="display: flex; flex-direction: column; gap: 4px;">
                <label style="font-size: 0.75rem; font-weight: 700; color: #666; text-transform:uppercase;">Sección</label>
                <input type="text" class="menu-id" value="${id}" data-original-id="${id}" readonly style="width:100%; padding:8px; border:1px solid #eee; border-radius:4px; background:#f9f9f9; text-align:center; font-weight:bold; cursor: default;">
            </div>
            <div style="display: flex; flex-direction: column; gap: 4px;">
                <label style="font-size: 0.75rem; font-weight: 700; color: #666; text-transform:uppercase;">Nombre de la Categoría</label>
                <input type="text" class="menu-name" value="${name}" placeholder="Ej: Operativa Diaria" style="width:100%; padding:8px; border:1px solid #ccc; border-radius:4px;">
            </div>
            <div style="display: flex; flex-direction: column; gap: 4px;">
                <label style="font-size: 0.75rem; font-weight: 700; color: #666; text-transform:uppercase;">Icono</label>
                <div style="display:flex; gap:8px; align-items:center;">
                    <span class="icon-preview-box" style="width: 38px; height: 38px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: #f8f9fa; border: 1px solid #ddd; border-radius: 4px; font-size: 1.1rem; color: #0a6aa1;">${icon.startsWith('fa-') ? `<i class="fas ${icon}"></i>` : icon}</span>
                    <input type="text" class="menu-icon" value="${icon}" style="flex:1; width:0; padding:8px; border:1px solid #ccc; border-radius:4px;" oninput="this.previousElementSibling.innerHTML = this.value.startsWith('fa-') ? '<i class=\\'fas ' + this.value + '\\'></i>' : this.value">
                    <button type="button" class="btn-icon-picker" style="background:#f0f4f7; color:#0a6aa1; border:1px solid #0a6aa1; border-radius:4px; height:38px; width:38px; cursor:pointer; flex-shrink: 0;" onclick="openIconBank(this.previousElementSibling)" title="Buscar Icono"><i class="fas fa-icons"></i></button>
                </div>
            </div>
            <div style="display: flex; align-items: flex-end;">
                <button type="button" class="btn-delete-row" style="background:#fff2f2; color:#e74c3c; border:1px solid #ffcfca; border-radius:4px; height:38px; width:38px; cursor:pointer;" onclick="if(confirm('¿Eliminar toda la categoría y sus subsecciones?')) { this.closest('.menu-row').remove(); updateMenuOrder(); }" title="Eliminar Sección"><i class="fas fa-trash"></i></button>
            </div>
        </div>

        <div style="margin-left: 42px; margin-top: 6px;">
            <label style="font-size: 0.75rem; font-weight: 700; color: #888; text-transform:uppercase; margin-bottom: 5px; display: block;"><i class="fas fa-align-left" style="margin-right:4px;"></i>Descripción (Guía Operativa)</label>
            <textarea class="menu-description" rows="2" placeholder="Texto descriptivo que aparece bajo el título de la sección en la Guía Operativa..." style="width:100%; padding:8px 10px; border:1px solid #ccc; border-radius:6px; font-size:0.88rem; resize:vertical; font-family:inherit; color:#444;">${description}</textarea>
        </div>
        
        <div style="margin-left: 42px; margin-top: 15px;">
            <div style="margin-bottom: 20px;">
                <label style="font-size: 0.75rem; font-weight: 800; color: #27ae60; text-transform:uppercase; margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">
                    <i class="fas fa-external-link-alt"></i> Enlaces Externos de la Categoría
                </label>
                <div class="links-container" style="border-left: 2px solid #eef2f5; padding-left: 15px; display: flex; flex-direction: column; gap: 8px;">
                    <!-- Link rows go here -->
                </div>
                <button type="button" class="btn-add-external" style="background:none; border:none; color:#27ae60; cursor:pointer; font-size:0.8rem; margin-top:10px; display:flex; align-items:center; gap:5px; font-weight: 600;">
                    <i class="fas fa-plus-circle"></i> Añadir Enlace Externo a la Categoría
                </button>
            </div>

            <div style="border-top: 1px solid #f0f0f0; padding-top: 15px;">
                <label style="font-size: 0.75rem; font-weight: 800; color: #0a6aa1; text-transform:uppercase; margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">
                    <i class="fas fa-sitemap"></i> Subsecciones Internas (Estructura de Protocolos)
                </label>
                <div class="subsections-container" style="border-left: 2px dashed #eee; padding-left: 15px; display: flex; flex-direction: column; gap: 10px;">
                    <!-- Subrows go here -->
                </div>
                <button type="button" class="btn-add-sub" style="background:none; border:none; color:#0a6aa1; cursor:pointer; font-size:0.8rem; margin-top:12px; display:flex; align-items:center; gap:5px; font-weight: 600;">
                    <i class="fas fa-plus-circle"></i> Añadir Nueva Subsección Interna
                </button>
            </div>
        </div>
    `;

    const subContainer = row.querySelector('.subsections-container');
    const linksContainer = row.querySelector('.links-container');
    const btnAddSub = row.querySelector('.btn-add-sub');
    const btnAddExternal = row.querySelector('.btn-add-external');

    // Render existing subsections
    Object.entries(subsections).sort((a,b) => {
        const pA = parseInt(a[0].split('.')[1] || '0');
        const pB = parseInt(b[0].split('.')[1] || '0');
        return pA - pB;
    }).forEach(([subId, subData]) => {
        addSubRow(subContainer, subId, '', subData);
    });

    // Render existing external links if any
    const existingLinks = (typeof navigation_config !== 'undefined' && navigation_config[id]) ? navigation_config[id].links : [];
    if (existingLinks && Array.isArray(existingLinks)) {
        existingLinks.forEach(link => {
            addExternalLinkRow(linksContainer, link.icon, link.text, link.url);
        });
    }

    if (btnAddSub) {
        btnAddSub.onclick = (e) => {
            e.preventDefault();
            const parentId = row.querySelector('.menu-id').value;
            const count = subContainer.querySelectorAll('.sub-row').length + 1;
            addSubRow(subContainer, `${parentId}.${count}`, '');
        };
    }

    if (btnAddExternal) {
        btnAddExternal.onclick = (e) => {
            e.preventDefault();
            addExternalLinkRow(linksContainer, 'fa-link', '', '');
        };
    }


    // Drag and Drop Events
    row.addEventListener('dragstart', () => {
        row.style.opacity = '0.5';
        row.classList.add('dragging');
    });

    row.addEventListener('dragend', () => {
        row.style.opacity = '1';
        row.classList.remove('dragging');
        updateMenuOrder();
    });

    container.appendChild(row);
}

function addSubRow(container, id, name, subsectionData = null) {
    const row = document.createElement('div');
    row.className = 'sub-row';
    row.style = 'display: flex; flex-direction: column; gap: 8px; background: #fdfdfd; padding: 10px; border: 1px solid #f0f0f0; border-radius: 6px; margin-bottom: 5px;';
    
    // Extract name and links from subsectionData if it's an object
    const finalName = (subsectionData && typeof subsectionData === 'object') ? subsectionData.name : (subsectionData || name);
    const links = (subsectionData && typeof subsectionData === 'object' && subsectionData.links) ? subsectionData.links : [];

    const isSpaSub = String(id) === '5.2' || String(id).startsWith('5.2.');
    row.dataset.scope = isSpaSub ? 'spa' : 'hotels';
    const scopeBadgeHtml = isSpaSub
        ? '<span style="background:#e0f2fe; color:#0369a1; padding:3px 9px; border-radius:999px; font-size:0.72rem; font-weight:800; text-align:center; white-space:nowrap;">💧 Solo Spa</span>'
        : '<span style="background:#f1f5f9; color:#475569; padding:3px 9px; border-radius:999px; font-size:0.72rem; font-weight:700; text-align:center; white-space:nowrap;">🏨 Hoteles</span>';

    row.innerHTML = `
        <div style="display: grid; grid-template-columns: 80px 1fr 115px 38px 38px; gap: 10px; align-items: center;">
            <input type="text" class="sub-id" value="${id}" data-original-id="${id}" readonly style="width:100%; padding:5px; border:1px solid #eee; border-radius:4px; background:#f9f9f9; text-align:center; font-size:0.85rem; font-weight:bold; color:#888;">
            <input type="text" class="sub-name" value="${finalName}" placeholder="Nombre de la subsección (ej: Registro, Check-out...)" style="width:100%; padding:6px 10px; border:1px solid #ddd; border-radius:4px; font-size: 0.9rem;">
            ${scopeBadgeHtml}
            <button type="button" class="btn-toggle-sub-links" style="background:${links.length > 0 ? '#e3f2fd' : 'none'}; border:1px solid ${links.length > 0 ? '#90caf9' : 'transparent'}; color:#1976d2; border-radius:4px; height:34px; cursor:pointer;" title="Gestionar Enlaces de esta Subsección">
                <i class="fas fa-link"></i> ${links.length > 0 ? `<span style="font-size:0.7rem; font-weight:bold; margin-left:3px;">${links.length}</span>` : ''}
            </button>
            <button type="button" style="background:none; border:none; color:#bbb; cursor:pointer; font-size:1rem;" onclick="if(confirm('¿Eliminar esta subsección?')) { this.closest('.sub-row').remove(); }" onmouseover="this.style.color='#e74c3c'" onmouseout="this.style.color='#bbb'"><i class="fas fa-times-circle"></i></button>
        </div>
        <div class="sub-links-area" style="display:${links.length > 0 ? 'block' : 'none'}; border-top:1px dashed #eee; padding-top:10px; margin-left:20px;">
            <h5 style="margin:0 0 8px 0; color:#666; font-size:0.75rem; text-transform:uppercase;">Enlaces de la Subsección:</h5>
            <div class="sub-links-container" style="display:flex; flex-direction:column; gap:5px;"></div>
            <button type="button" class="btn-add-sub-link" style="background:none; border:none; color:#27ae60; cursor:pointer; font-size:0.75rem; margin-top:5px; display:flex; align-items:center; gap:5px;"><i class="fas fa-plus"></i> Añadir Enlace</button>
        </div>
    `;

    const subLinksContainer = row.querySelector('.sub-links-container');
    const btnToggleLinks = row.querySelector('.btn-toggle-sub-links');
    const btnAddSubLink = row.querySelector('.btn-add-sub-link');
    const linksArea = row.querySelector('.sub-links-area');

    // Render existing links for this subsection
    links.forEach(l => {
        addExternalLinkRow(subLinksContainer, l.icon, l.text, l.url);
    });

    btnToggleLinks.onclick = () => {
        const isVisible = linksArea.style.display === 'block';
        linksArea.style.display = isVisible ? 'none' : 'block';
    };

    btnAddSubLink.onclick = () => {
        addExternalLinkRow(subLinksContainer, 'fa-link', '', '');
    };

    container.appendChild(row);
}

function addExternalLinkRow(container, icon, text, url) {
    const row = document.createElement('div');
    row.className = 'external-link-row';
    row.style = 'display: grid; grid-template-columns: 80px 1fr 1fr 30px; gap: 5px; align-items: center; background: #fff; padding: 5px; border: 1px solid #eef2f5; border-radius: 4px; margin-bottom: 5px;';
    
    row.innerHTML = `
        <div style="display:flex; gap:3px;">
            <span class="icon-preview-box" style="width: 28px; height: 28px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: #f8f9fa; border: 1px solid #ddd; border-radius: 4px; font-size: 0.85rem; color: #27ae60;">${icon.startsWith('fa-') ? `<i class="fas ${icon}"></i>` : icon}</span>
            <input type="text" class="link-icon" value="${icon}" title="Icono FontAwesome" style="width:0; flex:1; padding:3px; border:1px solid #ccc; border-radius:4px; font-size: 0.75rem;" oninput="this.previousElementSibling.innerHTML = this.value.startsWith('fa-') ? '<i class=\\'fas ' + this.value + '\\'></i>' : this.value">
        </div>
        <input type="text" class="link-text" value="${text}" placeholder="Texto del enlace" style="width:100%; padding:5px 8px; border:1px solid #ddd; border-radius:4px; font-size: 0.85rem;">
        <input type="text" class="link-url" value="${url}" placeholder="URL (http...)" style="width:100%; padding:5px 8px; border:1px solid #ddd; border-radius:4px; font-size: 0.85rem;">
        <button type="button" style="background:none; border:none; color:#bbb; cursor:pointer;" onclick="this.parentElement.remove()"><i class="fas fa-times"></i></button>
    `;
    container.appendChild(row);
}


// Add global dragover listener to container
// Add global dragover listener to container
function setupDragAndDrop() {
    const container = document.getElementById('menus-container');
    if (container) {
        container.addEventListener('dragover', e => {
            e.preventDefault();
            const afterElement = getDragAfterElement(container, e.clientY);
            const dragging = document.querySelector('.dragging');
            if (dragging) {
                if (afterElement == null) {
                    container.appendChild(dragging);
                } else {
                    container.insertBefore(dragging, afterElement);
                }
            }
        });
    }
}

function getDragAfterElement(container, y) {
    const draggableElements = [...container.querySelectorAll('.menu-row:not(.dragging)')];
    return draggableElements.reduce((closest, child) => {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
            return { offset: offset, element: child };
        } else {
            return closest;
        }
    }, { offset: Number.NEGATIVE_INFINITY }).element;
}

function renderInicioUI(homeObj) {
    // 1. Panel de Bienvenida
    if (homeObj?.welcome) {
        document.getElementById('home-welcome-title').value = homeObj.welcome.title || '';
        document.getElementById('home-welcome-text').value = homeObj.welcome.text || '';
        const heroVideoInput = document.getElementById('home-hero-video');
        if (heroVideoInput) heroVideoInput.value = homeObj.welcome.hero_video || '';
    }

    // 2. Errores y Avisos (Managed only via protocols now)
    // Removed population logic as it is handled automatically and hidden from UI


    // 3. Noticias Destacadas
    const newsContainer = document.getElementById('featured-news-container');
    if (newsContainer) {
        newsContainer.innerHTML = '';
        if (homeObj?.featured_news) {
            homeObj.featured_news.forEach(item => {
                addNewsRow(newsContainer, item.text, item.link || '');
            });
        }
    }

    // 4. Caja Gráfica
    if (homeObj?.graphic_box) {
        const homeGraphicTitle = document.getElementById('home-graphic-title');
        if (homeGraphicTitle) homeGraphicTitle.value = homeObj.graphic_box.title || '';
        
        const homeGraphicCustomHtml = document.getElementById('home-graphic-custom-html');
        if (homeGraphicCustomHtml) homeGraphicCustomHtml.value = homeObj.graphic_box.custom_html || '';
    }
    const graphicLinesContainer = document.getElementById('graphic-lines-container');
    if (graphicLinesContainer) {
        graphicLinesContainer.innerHTML = '';
        if (homeObj?.graphic_box?.lines) {
            homeObj.graphic_box.lines.forEach(line => {
                if (typeof line === 'string') {
                    addGraphicLineRow(graphicLinesContainer, line);
                } else {
                    addGraphicLineRow(graphicLinesContainer, line.text || '', line.highlight || false);
                }
            });
        }
    }
}



function addNewsRow(container, text, link) {
    const row = document.createElement('div');
    row.className = 'news-row';
    row.style = 'display:flex; gap:10px; align-items:center; background:#fff; padding:10px; border-radius:4px; border:1px solid #ddd;';
    row.innerHTML = `
        <input type="text" class="news-text" value="${text}" placeholder="Texto de la noticia" style="flex:1; padding:5px; border:1px solid #ccc; border-radius:4px;">
        <input type="text" class="news-link" value="${link}" placeholder="Enlace URL (Opcional)" style="flex:1; padding:5px; border:1px solid #ccc; border-radius:4px;">
        <button type="button" class="btn-delete-row" style="background:#e74c3c; color:white; border:none; border-radius:4px; padding:5px 10px; cursor:pointer;" onclick="this.parentElement.remove()"><i class="fas fa-trash"></i></button>
    `;
    container.appendChild(row);
}

function addGraphicLineRow(container, text, highlight = false) {
    const row = document.createElement('div');
    row.className = 'graphic-line-row';
    row.style = 'display:flex; gap:10px; align-items:center; background:#fff; padding:10px; border-radius:4px; border:1px solid #ddd; margin-bottom:5px;';
    row.innerHTML = `
        <input type="text" class="graphic-line-text" value="${text}" placeholder="Línea de texto para la caja gráfica" style="flex:1; padding:5px; border:1px solid #ccc; border-radius:4px;">
        <label style="font-size: 0.8rem; display:flex; align-items:center; gap:5px; white-space:nowrap;">
            <input type="checkbox" class="graphic-line-highlight" ${highlight ? 'checked' : ''}> Resaltar
        </label>
        <button type="button" class="btn-delete-row" style="background:#e74c3c; color:white; border:none; border-radius:4px; padding:5px 10px; cursor:pointer;" onclick="this.parentElement.remove()"><i class="fas fa-trash"></i></button>
    `;
    container.appendChild(row);
}

function collectMenus() {
    const rows = document.querySelectorAll('#menus-container .menu-row');
    const newNav = {};
    const idMap = {}; // Tracks Old ID -> New ID

    rows.forEach(row => {
        const idInput = row.querySelector('.menu-id');
        const id = idInput.value.trim();
        const originalId = idInput.getAttribute('data-original-id');
        const name = row.querySelector('.menu-name').value.trim();
        const icon = row.querySelector('.menu-icon').value.trim();
        
        if (originalId && id !== originalId) {
            idMap[originalId] = id;
        }

        if (id && name) {
            const subsectionsObj = {};
            const subRows = row.querySelectorAll('.sub-row');
            subRows.forEach(sub => {
                const subIdInput = sub.querySelector('.sub-id');
                const sId = subIdInput.value.trim();
                const sOriginalId = subIdInput.getAttribute('data-original-id');
                const sName = sub.querySelector('.sub-name').value.trim();
                
                if (sOriginalId && sId !== sOriginalId) {
                    idMap[sOriginalId] = sId;
                }

                if (sId && sName) {
                    // Check for subsection links
                    const subLinksArr = [];
                    const subLinkRows = sub.querySelectorAll('.sub-links-container .external-link-row');
                    subLinkRows.forEach(slrow => {
                        const slIcon = slrow.querySelector('.link-icon').value.trim();
                        const slText = slrow.querySelector('.link-text').value.trim();
                        const slUrl = slrow.querySelector('.link-url').value.trim();
                        if (slText && slUrl) {
                            subLinksArr.push({ icon: slIcon, text: slText, url: slUrl });
                        }
                    });

                    if (subLinksArr.length > 0) {
                        subsectionsObj[sId] = { name: sName, links: subLinksArr };
                    } else {
                        subsectionsObj[sId] = sName;
                    }
                }
            });

            const linksArr = [];
            const mainLinksContainer = row.querySelector('.links-container');
            const linkRows = mainLinksContainer ? mainLinksContainer.querySelectorAll('.external-link-row') : [];
            linkRows.forEach(lrow => {
                const lIcon = lrow.querySelector('.link-icon').value.trim();
                const lText = lrow.querySelector('.link-text').value.trim();
                const lUrl = lrow.querySelector('.link-url').value.trim();
                if (lText && lUrl) {
                    linksArr.push({ icon: lIcon, text: lText, url: lUrl });
                }
            });
            
            const descInput = row.querySelector('.menu-description');
            const description = descInput ? descInput.value.trim() : '';

            newNav[id] = { 
                name, 
                icon,
                description: description || undefined,
                subsections: subsectionsObj,
                links: linksArr
            };
        }
    });

    document.getElementById('edit-menus-json').value = JSON.stringify(newNav, null, 2);
    // Update global config if present
    if (typeof navigation_config !== 'undefined') {
        Object.keys(navigation_config).forEach(k => delete navigation_config[k]);
        Object.assign(navigation_config, newNav);
    }
    return { newNav, idMap };
}

/**
 * Recalcula las secciones de los protocolos basándose en un mapa de traducción
 */
function syncProtocolsWithNewIds(idMap) {
    console.log("Sincronizando protocolos. Mapa de cambios:", idMap);
    let changesMade = 0;

    adminProtocols.forEach(p => {
        const oldSection = p.section;
        if (!oldSection) return;
        markSectionRemoved(oldSection); // saveToServer descarta las que sigan en uso

        // 1. Verificar si la sección exacta ha cambiado (ej: 5.3 -> 4.3)
        if (idMap[oldSection]) {
            p.section = idMap[oldSection];
            changesMade++;
        } 
        // 2. Verificar si el prefijo ha cambiado (ej: categoría 5 -> categoría 4)
        // Esto cubre casos donde el sub-id no cambió explícitamente pero el padre sí
        else {
            const parts = oldSection.split('.');
            const parentId = parts[0];
            if (idMap[parentId]) {
                const newParentId = idMap[parentId];
                const rest = parts.slice(1).join('.');
                p.section = `${newParentId}${rest ? '.' + rest : ''}`;
                changesMade++;
            }
        }

        // 3. Actualizar etiquetas de categorías ("1ª Sección" -> "2ª Sección")
        if (p.section && p.categories) {
            const mainSectionNum = p.section.split('.')[0];
            const newCategoryLabel = `${mainSectionNum}ª Sección`;
            
            // Reemplazar etiqueta de sección antigua por la nueva
            p.categories = p.categories.map(cat => {
                if (cat.includes('ª Sección')) return newCategoryLabel;
                return cat;
            });
        }
        
        // 4. Actualizar enlaces internos en el contenido
        // Formato: #section/X.Y
        if (p.content && Object.keys(idMap).length > 0) {
            Object.entries(idMap).forEach(([oldId, newId]) => {
                const escapedOldId = oldId.replace(/\./g, '\\.');
                const regex = new RegExp(`#section/${escapedOldId}(?=["'\\s]|$)`, 'g');
                if (p.content.includes(`#section/${oldId}`)) {
                    p.content = p.content.replace(regex, `#section/${newId}`);
                }
            });
        }
    });

    if (changesMade > 0) {
        console.log(`Se han actualizado ${changesMade} protocolos por reordenación.`);
        renderAdminTable(adminProtocols);
        updateCounters();
    }
}


function collectInicio() {
    const currHome = JSON.parse(document.getElementById('edit-home-json').value || '{}');

    // 1. Bienvenida
    const heroVideoEl = document.getElementById('home-hero-video');
    currHome.welcome = {
        title: document.getElementById('home-welcome-title').value.trim(),
        text: document.getElementById('home-welcome-text').value.trim(),
        hero_video: heroVideoEl ? heroVideoEl.value.trim() : ''
    };

    // 2. Errores y Avisos (PRESERVE existing from config, managed via Protocols editor)
    if (!currHome.alerts) {
        currHome.alerts = { 
            critical_errors: { title: 'Errores Críticos', icon: '<i class="fas fa-exclamation-triangle"></i>', items: [] }, 
            announcements: { title: 'Avisos Importantes', icon: '<i class="fas fa-bullhorn"></i>', items: [] } 
        };
    }
    // We do not collect from DOM anymore to avoid overwriting automatic alerts

    
    // 3. Noticias Destacadas
    const newsRows = document.querySelectorAll('#featured-news-container .news-row');
    const newsItems = [];
    newsRows.forEach(row => {
        const text = row.querySelector('.news-text').value.trim();
        const link = row.querySelector('.news-link').value.trim();
        if (text) newsItems.push({ text, link });
    });
    currHome.featured_news = newsItems;

    // 4. Caja Gráfica
    currHome.graphic_box = {
        title: document.getElementById('home-graphic-title').value.trim(),
        custom_html: document.getElementById('home-graphic-custom-html').value.trim(),
        lines: []
    };
    const graphicRows = document.querySelectorAll('#graphic-lines-container .graphic-line-row');
    graphicRows.forEach(row => {
        const text = row.querySelector('.graphic-line-text').value.trim();
        const highlight = row.querySelector('.graphic-line-highlight').checked;
        if (text) currHome.graphic_box.lines.push({ text, highlight });
    });

    document.getElementById('edit-home-json').value = JSON.stringify(currHome, null, 2);
    return currHome;
}



function anularProtocol(index) {
    const p = adminProtocols[index];
    if (!p) return;
    
    const accion = p.anulado ? 'reactivar' : 'anular';
    const mensaje = p.anulado 
        ? '¿Estás seguro de que deseas reactivar este protocolo?' 
        : '¿Estás seguro de que deseas anular este protocolo?\n\nEl protocolo dejará de ser visible en la web, pero se conservará en la base de datos de forma permanente.';
        
    if (confirm(mensaje)) {
        const protocolId = p.section;
        
        // Remove from alerts in home_config if present (when anulling)
        if (!p.anulado && typeof home_config !== 'undefined' && home_config.alerts) {
            if (home_config.alerts.critical_errors?.items) {
                home_config.alerts.critical_errors.items = home_config.alerts.critical_errors.items.filter(i => i.id !== protocolId);
            }
            if (home_config.alerts.announcements?.items) {
                home_config.alerts.announcements.items = home_config.alerts.announcements.items.filter(i => i.id !== protocolId);
            }
            // Update hidden JSON for persistence
            document.getElementById('edit-home-json').value = JSON.stringify(home_config, null, 2);
        }

        // Toggle anular state
        p.anulado = !p.anulado;
        if (p.anulado) {
            p.anulado_fecha = new Date().toISOString();
        } else {
            delete p.anulado_fecha;
        }

        renderAdminTable(adminProtocols);
        updateCounters();
        showToast(p.anulado ? '⛔ Protocolo anulado (permanece en la BD).' : '✅ Protocolo reactivado.');
        // Save to server
        saveToServer(adminProtocols, undefined, typeof home_config !== 'undefined' ? home_config : undefined);
    }
}

function saveProtocol() {
    const title = document.getElementById('edit-title').value;
    const section = document.getElementById('edit-section').value;
    const source = document.getElementById('edit-source').value;
    const status = document.getElementById('edit-status').value;
    
    let content = '';
    let hasContent = false;
    
    if (isHtmlMode) {
        content = document.getElementById('html-editor').value;
        hasContent = content.trim().length > 0;
    } else {
        content = quill.root.innerHTML;
        // Check if there is actual content (text, image, or anything other than empty paragraphs)
        const plainText = quill.getText().trim();
        hasContent = plainText.length > 0 || content.includes('<img') || content.includes('<iframe') || content.includes('<video');
    }

    if (!title || !hasContent) {
        alert('El título y el contenido son obligatorios.');
        return;
    }

    const previousSection = editingIndex !== -1 ? adminProtocols[editingIndex].section : null;
    const duplicate = section && section !== previousSection && adminProtocols.find((item, i) => i !== editingIndex && item.section === section);
    if (duplicate && !confirm(`La sección ${section} ya la usa "${duplicate.title}".\n\n¿Guardar de todas formas con el número repetido?`)) return;

    const now = new Date().toISOString();
    let publishedDate = now;
    let updatedDate = now;

    if (editingIndex !== -1) {
        // preserve original published date, overwrite only updated
        publishedDate = adminProtocols[editingIndex].published || now;
    }

    const isCritical = document.getElementById('edit-is-critical').checked;
    const isAnnouncement = document.getElementById('edit-is-announcement').checked;

    const hasCommonErrors = document.getElementById('edit-has-common-errors').checked;
    const currentCommonErrors = [];
    if (hasCommonErrors) {
        document.querySelectorAll('.common-error-item').forEach(item => {
            const err = item.querySelector('.error-text').value.trim();
            const sol = item.querySelector('.solution-text').value.trim();
            if (err || sol) currentCommonErrors.push({ error: err, solution: sol });
        });
    }

    const currentMedia = [];
    document.querySelectorAll('#media-list-container .media-list-item').forEach(item => {
        const type = item.querySelector('.media-type').value;
        const url = item.querySelector('.media-url').value.trim();
        const caption = item.querySelector('.media-caption').value.trim();
        if (url) currentMedia.push({ type, url, caption });
    });

    const p = {
        title: title,
        section: section,
        source: source,
        status: status || undefined,
        published: publishedDate,
        updated: updatedDate,
        content: content,
        media: currentMedia.length > 0 ? currentMedia : undefined,
        isCritical: isCritical,
        isAnnouncement: isAnnouncement,
        commonErrors: currentCommonErrors.length > 0 ? currentCommonErrors : undefined,
        categories: [section ? `${section.split('.')[0]}ª Sección` : 'General']
    };

    if (editingIndex === -1) {
        adminProtocols.unshift(p);
    } else {
        // Conservar los campos que el editor no muestra (oculto, anulado, info_html, id...).
        // La imagen y el vídeo antiguos ya están incluidos en la lista "media".
        const { image_url, image_caption, video_url, video_caption, ...previous } = adminProtocols[editingIndex];
        adminProtocols[editingIndex] = { ...previous, ...p };
        if (previous.section !== section) markSectionRemoved(previous.section);
    }

    // Si es un protocolo del Spa y se ha elegido un menú/subcarpeta de Spa en #edit-category, asignarlo en spa_navigation_config
    const rawCatVal = document.getElementById('edit-category') ? document.getElementById('edit-category').value : '';
    if (section && (rawCatVal.startsWith('spa-menu:') || rawCatVal.startsWith('spa-sub:')) && typeof ensureSpaMenusConfig === 'function') {
        const spaCfg = ensureSpaMenusConfig();
        const secStr = String(section).trim();
        spaCfg.forEach(m => {
            m.sections = (m.sections || []).map(String).filter(s => s !== secStr);
            (m.subfolders || []).forEach(sf => {
                sf.sections = (sf.sections || []).map(String).filter(s => s !== secStr);
            });
        });
        if (rawCatVal.startsWith('spa-menu:')) {
            const mId = rawCatVal.slice('spa-menu:'.length);
            const targetMenu = spaCfg.find(m => m.id === mId);
            if (targetMenu) {
                if (!Array.isArray(targetMenu.sections)) targetMenu.sections = [];
                targetMenu.sections.push(secStr);
            }
        } else if (rawCatVal.startsWith('spa-sub:')) {
            const [, mId, sfId] = rawCatVal.split(':');
            const targetMenu = spaCfg.find(m => m.id === mId);
            const targetSub = targetMenu && (targetMenu.subfolders || []).find(sf => sf.id === sfId);
            if (targetSub) {
                if (!Array.isArray(targetSub.sections)) targetSub.sections = [];
                targetSub.sections.push(secStr);
            }
        }
    }

    // Process alerts sync to home_config
    if (typeof home_config !== 'undefined') {
        const protocolId = section || ('new-' + Date.now()); 
        
        if (!home_config.alerts) home_config.alerts = {};
        if (!home_config.alerts.critical_errors) home_config.alerts.critical_errors = { title: 'Errores Críticos', icon: '<i class="fas fa-exclamation-triangle"></i>', items: [] };
        if (!home_config.alerts.critical_errors.items) home_config.alerts.critical_errors.items = [];
        if (!home_config.alerts.announcements) home_config.alerts.announcements = { title: 'Avisos Importantes', icon: '<i class="fas fa-bullhorn"></i>', items: [] };
        if (!home_config.alerts.announcements.items) home_config.alerts.announcements.items = [];
        
        // Remove existing references
        home_config.alerts.critical_errors.items = home_config.alerts.critical_errors.items.filter(i => i.id !== protocolId);
        home_config.alerts.announcements.items = home_config.alerts.announcements.items.filter(i => i.id !== protocolId);
        
        const friendlyDate = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'short' }).replace('.', '');
        
        if (isCritical) {
            home_config.alerts.critical_errors.items.unshift({ title: title, date: friendlyDate, id: protocolId });
        }
        if (isAnnouncement) {
            home_config.alerts.announcements.items.unshift({ title: title, date: friendlyDate, id: protocolId });
        }
        
        // Update DOM visual editors for UI consistency
        document.getElementById('edit-home-json').value = JSON.stringify(home_config, null, 2);
        renderInicioUI(home_config);
    }

    renderAdminTable(adminProtocols);
    updateCounters();
    switchTab('listado');
    // Ensure all configs are passed so we don't accidentally lose menus if we don't have them yet 
    saveToServer(adminProtocols, undefined, typeof home_config !== 'undefined' ? home_config : undefined);
}

// Secciones que han dejado de existir al renumerar. El servidor recupera los protocolos que
// faltan en la petición como medida de seguridad; sin este aviso, duplicaría los renumerados.
const removedSections = new Set();
function markSectionRemoved(section) {
    if (section) removedSections.add(String(section));
}

function saveToServer(protocolsData, navData, homeData) {
    // Collect all configs, falling back to editor values if not previously saved globally
    let finalNav = navData || (typeof navigation_config !== 'undefined' ? navigation_config : undefined);
    if (!finalNav) {
        try { finalNav = JSON.parse(document.getElementById('edit-menus-json').value); } catch(e) {}
    }

    let finalHome = homeData || (typeof home_config !== 'undefined' ? home_config : undefined);
    if (!finalHome) {
        try { finalHome = JSON.parse(document.getElementById('edit-home-json').value); } catch(e) {}
    }

    const currentSections = new Set(adminProtocols.map(p => String(p.section)));
    const payload = {
        protocols: protocolsData !== undefined ? protocolsData : undefined,
        removedSections: [...removedSections].filter(s => !currentSections.has(s)),
        navConfig: finalNav,
        homeConfig: finalHome,
        channelsConfig: (typeof window.channels_config !== 'undefined') ? window.channels_config : undefined,
        securityConfig: (typeof window.security_config !== 'undefined') ? window.security_config : undefined,
        spaNavConfig: (typeof window.spa_navigation_config !== 'undefined' && Array.isArray(window.spa_navigation_config) && window.spa_navigation_config.length > 0) ? window.spa_navigation_config : ensureSpaMenusConfig()
    };

    // On GitHub Pages there is no server: offer direct download instead
    if (!IS_LOCAL_SERVER) {
        const proceed = confirm('⚠️ Estás en la versión pública (GitHub Pages). Los cambios no se pueden guardar aquí.\n\n¿Deseas descargar el archivo "data.js" actualizado para guardarlo manualmente en tu PC?');
        if (proceed) showDownloadPrompt(payload);
        return;
    }

    const saveUrl = window.location.protocol === 'file:' 
        ? 'http://localhost:3001/api/save'
        : `${window.location.origin}/api/save`;

    fetch(saveUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            if (payload.protocols) payload.removedSections.forEach(s => removedSections.delete(s));
            showToast('✅ Cambios y fecha de revisión guardados');
        } else {
            alert('Error guardando en el servidor: ' + data.message);
        }
    })
    .catch(err => {
        console.error(err);
        const proceed = confirm('Error conectando al servidor. ¿Deseas descargar el archivo "data.js" manualmente para guardar los cambios?');
        if (proceed) {
            showDownloadPrompt(payload);
        }
    });
}

function showDownloadPrompt(payload) {
    let newContent = '';
    if (payload.channelsConfig) newContent += "var channels_config = " + JSON.stringify(payload.channelsConfig, null, 2) + ";\n\n";
    if (typeof cloud_config !== 'undefined') newContent += "var cloud_config = " + JSON.stringify({ ...cloud_config, geminiApiKey: '' }, null, 2) + ";\n\n";
    if (typeof menus_data !== 'undefined') newContent += "const menus_data = " + JSON.stringify(menus_data, null, 2) + ";\n\n";
    if (!payload.protocols) payload.protocols = adminProtocols;
    if (payload.protocols) newContent += "const protocols_data = " + JSON.stringify(payload.protocols, null, 2) + ";\n\n";
    if (payload.navConfig) newContent += "const navigation_config = " + JSON.stringify(payload.navConfig, null, 2) + ";\n\n";
    if (payload.homeConfig) newContent += "const home_config = " + JSON.stringify(payload.homeConfig, null, 2) + ";\n\n";
    if (payload.securityConfig) newContent += "var security_config = " + JSON.stringify(payload.securityConfig, null, 2) + ";\n\n";
    if (payload.spaNavConfig) newContent += "var spa_navigation_config = " + JSON.stringify(payload.spaNavConfig, null, 2) + ";\n\n";
    const blob = new Blob([newContent], { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = 'data.js';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    
    showToast('Archivo data.js generado. Reemplázalo en tu carpeta para guardar los cambios.');
}

function showToast(msg) {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => {
        toast.classList.remove('show');
    }, 4000);
}

function updateCounters() {
    const activeCount = adminProtocols.filter(p => !p.anulado).length;
    const annulledCount = adminProtocols.filter(p => p.anulado).length;
    document.getElementById('protocol-count').textContent = `${activeCount} activos` + (annulledCount > 0 ? ` | ${annulledCount} anulados` : '');
}

function formatAdminDate(dateStr) {
    if (!dateStr) return '--';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

window.openEditor = openEditor;
window.anularProtocol = anularProtocol;

function downloadHtmlAsWord(title, section, source, contentHtml) {
    try {
        if (!contentHtml || contentHtml.trim() === '') {
            showToast('⚠️ El contenido del protocolo está vacío.');
            console.warn('Word Export: Content is empty.');
            return;
        }

        // Sanitizar el HTML para Word usando DOMParser
        const parser = new DOMParser();
        const doc = parser.parseFromString(contentHtml, 'text/html');

        // 1. Eliminar elementos inapropiados
        const tagsToRemove = ['script', 'button', 'input', 'select', 'textarea', 'style'];
        tagsToRemove.forEach(tag => {
            doc.querySelectorAll(tag).forEach(el => el.remove());
        });

        // Eliminar elementos ocultos o controles internos del editor
        doc.querySelectorAll('.ql-tooltip, .ql-clipboard, .ql-hidden, .html-links-manager, #html-links-manager').forEach(el => el.remove());
        doc.querySelectorAll('[hidden]').forEach(el => el.remove());
        doc.querySelectorAll('*').forEach(el => {
            if (el.style.display === 'none') {
                el.remove();
            }
        });

        // 2. Eliminar atributos de eventos (onclick, onchange, etc.) en todos los elementos
        doc.querySelectorAll('*').forEach(el => {
            for (let i = el.attributes.length - 1; i >= 0; i--) {
                const attr = el.attributes[i];
                if (attr.name.startsWith('on')) {
                    el.removeAttribute(attr.name);
                }
            }
        });

        // 3. Convertir rutas relativas de imágenes a absolutas
        const baseUrl = window.location.origin;
        doc.querySelectorAll('img').forEach(img => {
            const src = img.getAttribute('src');
            if (src && !src.startsWith('http://') && !src.startsWith('https://') && !src.startsWith('data:')) {
                img.src = baseUrl + '/' + src.replace(/^\/+/, '');
            }
        });

        const sanitizedContent = doc.body.innerHTML;

        // Limpiar el nombre del archivo: eliminar caracteres inválidos de Windows y limitar longitud
        let safeTitle = title.trim()
            .replace(/[\x00-\x1f\/\\:\*\?"<>\|]/g, '_')
            .replace(/\s+/g, ' ')
            .trim();

        if (safeTitle.length > 80) {
            safeTitle = safeTitle.substring(0, 80).trim();
        }

        const filename = (safeTitle || 'documento') + '.doc';

        // Documento HTML estructurado para Word compatible con A4 y CSS simple
        const htmlString = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" 
      xmlns:w="urn:schemas-microsoft-com:office:word" 
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
    <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
    <title>${title}</title>
    <!--[if gte mso 9]>
    <xml>
        <w:WordDocument>
            <w:View>Print</w:View>
            <w:Zoom>100</w:Zoom>
            <w:DoNotOptimizeForBrowser/>
        </w:WordDocument>
    </xml>
    <![endif]-->
    <style>
        @page {
            size: 21.0cm 29.7cm;
            margin: 2.5cm 2.5cm 2.5cm 2.5cm;
        }
        @page Section1 {
            size: 21.0cm 29.7cm;
            margin: 2.5cm 2.5cm 2.5cm 2.5cm;
        }
        div.WordSection1 {
            page: Section1;
        }
        body {
            font-family: 'Segoe UI', Arial, sans-serif;
            color: #333333;
            line-height: 1.6;
            font-size: 11pt;
        }
        h1 {
            font-size: 20pt;
            color: #0b2740;
            margin-bottom: 5pt;
            margin-top: 0;
            font-family: 'Segoe UI', Arial, sans-serif;
            font-weight: bold;
        }
        h2 {
            font-size: 14pt;
            color: #0a6aa1;
            margin-top: 18pt;
            margin-bottom: 6pt;
            font-family: 'Segoe UI', Arial, sans-serif;
            font-weight: bold;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 2pt;
        }
        h3 {
            font-size: 12pt;
            color: #2c3e50;
            margin-top: 14pt;
            margin-bottom: 4pt;
            font-family: 'Segoe UI', Arial, sans-serif;
            font-weight: bold;
        }
        p, li {
            font-size: 11pt;
            margin-bottom: 6pt;
        }
        .doc-header-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 5pt;
        }
        .doc-header-table td {
            border: none;
            padding: 4px 0;
            vertical-align: middle;
            background-color: transparent;
        }
        .doc-header-title {
            font-size: 22pt;
            font-weight: bold;
            color: #0b2740;
        }
        .doc-metadata {
            font-size: 9.5pt;
            color: #666666;
            text-align: right;
        }
        .doc-metadata span {
            font-weight: bold;
            color: #333;
        }
        ul, ol {
            margin-top: 0;
            margin-bottom: 8pt;
            padding-left: 20pt;
        }
        li {
            margin-bottom: 3pt;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin: 12pt 0;
        }
        th {
            background-color: #f2f7fa;
            color: #0b1220;
            font-weight: bold;
            text-align: left;
            border: 1px solid #d1d5db;
            padding: 6pt 8pt;
            font-size: 10pt;
        }
        td {
            border: 1px solid #e5e7eb;
            padding: 6pt 8pt;
            font-size: 10pt;
        }
        tr:nth-child(even) {
            background-color: #fafbfc;
        }
        
        /* Custom notes / Alerts */
        .custom-note {
            background-color: #f3f8fc;
            border-left: 4px solid #0a6aa1;
            padding: 10px 15px;
            margin: 12pt 0;
        }
        .custom-note strong {
            color: #0a6aa1;
            font-size: 9.5pt;
            font-weight: bold;
        }
        .custom-note-warning {
            background-color: #fffaf0;
            border-left: 4px solid #dd6b20;
            padding: 10px 15px;
            margin: 12pt 0;
        }
        img {
            max-width: 100%;
            height: auto;
        }
        .video-container {
            background-color: #f8fafc;
            border: 1px solid #e2e8f0;
            padding: 8pt;
            text-align: center;
            margin: 12pt 0;
        }
    </style>
</head>
<body>
    <div class="WordSection1">
        <table class="doc-header-table">
            <tr>
                <td>
                    <div class="doc-header-title">${title}</div>
                    <div style="font-size: 11pt; color: #555; margin-top: 3pt;">Sección: ${section || 'Sin definir'}</div>
                </td>
                <td class="doc-metadata">
                    <div>Hotel: <span>${source || 'Ambos hoteles'}</span></div>
                    <div style="margin-top: 3pt;">Exportado el: <span>${new Date().toLocaleDateString('es-ES')}</span></div>
                </td>
            </tr>
        </table>
        
        <hr style="height:2px; color:#0a6aa1; background-color:#0a6aa1; border:none; margin-bottom:20pt;">
        
        <div class="doc-body">
            ${sanitizedContent}
        </div>
    </div>
</body>
</html>
        `;

        // Generar descarga del Blob con prefijo BOM UTF-8
        const bom = new Uint8Array([0xEF, 0xBB, 0xBF]);
        const blob = new Blob([bom, htmlString], { type: 'application/msword;charset=utf-8' });

        if (navigator.msSaveBlob) {
            navigator.msSaveBlob(blob, filename);
        } else {
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        }
        showToast('📝 Word descargado correctamente');
    } catch (error) {
        console.error('Error al exportar a Word:', error);
        alert('❌ Error al exportar a Word: ' + error.message);
    }
}

function exportProtocolToWord(index) {
    if (index === undefined || index === null || index < 0) {
        showToast('❌ Error: Índice de protocolo inválido.');
        return;
    }
    const p = adminProtocols[index];
    if (!p) {
        showToast('❌ Error: Protocolo no encontrado.');
        return;
    }
    downloadHtmlAsWord(p.title || 'Sin Título', p.section || '', p.source || 'Ambos hoteles', p.content || '');
}

window.exportProtocolToWord = exportProtocolToWord;

// Icon Bank Functions
function openIconBank(inputElement) {
    currentIconInput = inputElement;
    document.getElementById('icon-bank-modal').style.display = 'flex';
    renderIconBank('');
    document.getElementById('icon-search').value = '';
    document.getElementById('icon-search').focus();
}

function renderIconBank(filterText) {
    const grid = document.getElementById('icon-grid');
    grid.innerHTML = '';
    const filteredIcons = iconBank.filter(icon => icon.toLowerCase().includes(filterText.toLowerCase()));
    
    filteredIcons.forEach(icon => {
        const div = document.createElement('div');
        div.style = 'display:flex; flex-direction:column; align-items:center; justify-content:center; padding:10px; border:1px solid #eee; border-radius:6px; cursor:pointer; transition:all 0.2s;';
        div.onmouseover = () => div.style.backgroundColor = '#f0f8ff';
        div.onmouseout = () => div.style.backgroundColor = 'transparent';
        div.innerHTML = `<i class="fas ${icon}" style="font-size:1.5rem; color:#0a6aa1; margin-bottom:5px;"></i><span style="font-size:0.7rem; color:#666; text-align:center; word-break:break-all;">${icon.replace('fa-', '')}</span>`;
        div.onclick = () => {
            if (currentIconInput) {
                currentIconInput.value = icon;
                if (currentIconInput.previousElementSibling && currentIconInput.previousElementSibling.classList.contains('icon-preview-box')) {
                    currentIconInput.previousElementSibling.firstElementChild.className = 'fas ' + icon;
                }
                // fire an input/change event just in case
                currentIconInput.dispatchEvent(new Event('input', { bubbles: true }));
                currentIconInput.dispatchEvent(new Event('change', { bubbles: true }));
            }
            document.getElementById('icon-bank-modal').style.display = 'none';
        };
        grid.appendChild(div);
    });
}


// --- COMMENT MODERATION LOGIC ---

// Comment Moderation logic moved or already integrated

async function updatePendingBadge() {
    if (!IS_LOCAL_SERVER) return;
    try {
        const response = await fetch('/api/comments/all');
        if (!response.ok) return;
        const text = await response.text();
        if (!text.trim().startsWith('[') && !text.trim().startsWith('{')) return;
        
        const comments = JSON.parse(text);
        const pendingCount = comments.filter(c => c.status === 'pending').length;
        
        const badge = document.getElementById('pending-comments-badge');
        const tabBtn = document.querySelector('.tab-btn[data-tab="comentarios"]');
        
        if (badge) {
            if (pendingCount > 0) {
                badge.textContent = pendingCount;
                badge.style.display = 'inline-block';
                badge.classList.add('badge-ping');
                if (tabBtn) tabBtn.classList.add('pending-alert');
            } else {
                badge.textContent = '0';
                badge.style.display = 'none';
                badge.classList.remove('badge-ping');
                if (tabBtn) tabBtn.classList.remove('pending-alert');
            }
        }
    } catch (e) {
        console.warn('Could not update pending badge (offline mode).');
    }
}

async function loadAdminComments() {
    const tbody = document.getElementById('comments-table-body');
    if (!tbody) return;
    
    // On GitHub Pages: no server available
    if (!IS_LOCAL_SERVER) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding:40px; color:#999;"><i class="fas fa-server" style="font-size:2rem; display:block; margin-bottom:10px;"></i>Los comentarios solo se gestionan desde el <strong>administrador local</strong> (Abrir_Administrador.bat).</td></tr>';
        return;
    }
    
    tbody.innerHTML = '<tr><td colspan="6" class="text-center"><i class="fas fa-spinner fa-spin"></i> Cargando comentarios...</td></tr>';
    
    try {
        const response = await fetch('/api/comments/all');
        if (!response.ok) {
            tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="color:red;">Error de servidor. Prueba a reiniciar el servidor y recargar.</td></tr>`;
            return;
        }
        const text = await response.text();
        if (!text.trim().startsWith('[') && !text.trim().startsWith('{')) {
            tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="color:red;">Respuesta no válida del servidor.</td></tr>`;
            return;
        }
        _allComments = JSON.parse(text);
        _allComments.sort((a, b) => new Date(b.date) - new Date(a.date));
        
        // Populate datalist for manual comment modal
        const datalist = document.getElementById('protocol-sections-list');
        if (datalist && adminProtocols.length > 0) {
            datalist.innerHTML = adminProtocols.map(p => `<option value="${p.section}">${p.section} - ${(p.title || '').replace(/\{.*?\}/, '').trim()}</option>`).join('');
        }
        
        renderCommentStats(_allComments);
        renderCommentFilter();
    } catch (e) {
        const tbody2 = document.getElementById('comments-table-body');
        if (tbody2) tbody2.innerHTML = `<tr><td colspan="6" class="text-center" style="color:red;">Error cargando comentarios: ${e.message}</td></tr>`;
    }
}

function renderCommentStats(comments) {
    const statsRow = document.getElementById('comments-stats-row');
    if (!statsRow) return;
    
    const total = comments.length;
    const pending = comments.filter(c => c.status === 'pending').length;
    const approved = comments.filter(c => c.status === 'approved').length;
    const rejected = comments.filter(c => c.status === 'rejected').length;
    const replied = comments.filter(c => c.reply && c.reply.trim()).length;
    
    const stat = (icon, label, value, color) => `
        <div style="display:flex; align-items:center; gap:10px; background:white; border-radius:10px; padding:10px 18px; box-shadow:0 2px 8px rgba(0,0,0,0.07); border-left:4px solid ${color};">
            <i class="fas ${icon}" style="color:${color}; font-size:1.2rem;"></i>
            <div>
                <div style="font-size:1.4rem; font-weight:800; color:#333; line-height:1;">${value}</div>
                <div style="font-size:0.72rem; color:#999; font-weight:600; text-transform:uppercase; letter-spacing:0.04em;">${label}</div>
            </div>
        </div>`;
    
    statsRow.innerHTML = 
        stat('fa-comments', 'Total', total, '#607d8b') +
        stat('fa-clock', 'Pendientes', pending, '#ffc107') +
        stat('fa-check-circle', 'Autorizados', approved, '#28a745') +
        stat('fa-times-circle', 'Rechazados', rejected, '#dc3545') +
        stat('fa-reply', 'Respondidos', replied, '#6c5ce7');
}

function setCommentFilter(filter, btn) {
    _commentFilter = filter;
    _commentPage = 1;
    
    // Update button styles
    document.querySelectorAll('.comment-filter-btn').forEach(b => {
        const f = b.getAttribute('data-filter');
        const colors = { all: '#0a6aa1', pending: '#ffc107', approved: '#28a745', rejected: '#dc3545', replied: '#6c5ce7' };
        const textColors = { all: 'white', pending: '#856404', approved: '#155724', rejected: 'white', replied: '#6c5ce7' };
        const col = colors[f] || '#0a6aa1';
        if (b === btn) {
            b.style.background = col;
            b.style.color = 'white';
            b.style.borderColor = col;
        } else {
            b.style.background = 'white';
            b.style.color = textColors[f] || '#333';
            b.style.borderColor = col;
        }
    });
    
    renderCommentFilter();
}

function renderCommentFilter() {
    let filtered = _allComments;
    if (_commentFilter === 'pending') filtered = _allComments.filter(c => c.status === 'pending');
    else if (_commentFilter === 'approved') filtered = _allComments.filter(c => c.status === 'approved');
    else if (_commentFilter === 'rejected') filtered = _allComments.filter(c => c.status === 'rejected');
    else if (_commentFilter === 'replied') filtered = _allComments.filter(c => c.reply && c.reply.trim());
    
    renderCommentPage(filtered);
    renderCommentPagination(filtered);
}

function renderCommentPage(filtered) {
    const tbody = document.getElementById('comments-table-body');
    if (!tbody) return;
    
    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="color:#999; padding:30px;"><i class="fas fa-comment-slash" style="font-size:2rem; margin-bottom:10px; display:block;"></i>No hay comentarios en esta categoría.</td></tr>';
        return;
    }
    
    const start = (_commentPage - 1) * _commentsPerPage;
    const pageItems = filtered.slice(start, start + _commentsPerPage);
    
    tbody.innerHTML = '';
    pageItems.forEach(c => {
        const tr = document.createElement('tr');
        const isPending = c.status === 'pending';
        const isRejected = c.status === 'rejected';
        let statusClass = isPending ? 'badge-warning' : (isRejected ? 'badge-danger' : 'badge-success');
        let statusText = isPending ? '⏳ Pendiente' : (isRejected ? '❌ Rechazado' : '✅ Autorizado');
        
        tr.innerHTML = `
            <td style="font-size: 0.8rem; color: #666; white-space:nowrap;">${new Date(c.date).toLocaleDateString('es-ES', {day:'2-digit',month:'short',year:'numeric'})}<br><span style="font-size:0.72rem; color:#bbb;">${new Date(c.date).toLocaleTimeString('es-ES', {hour:'2-digit',minute:'2-digit'})}</span></td>
            <td><span style="font-size:0.75rem; color:#0a6aa1; font-weight:700; font-family:monospace;">${escapeHtml(c.pId)}</span><br><strong style="font-size:0.85rem;">${escapeHtml(c.pTitle || 'Protocolo')}</strong></td>
            <td><i class="fas fa-user-circle" style="color:#0a6aa1;"></i> <strong>${escapeHtml(c.author)}</strong></td>
            <td style="max-width: 280px;">
                <div style="font-size: 0.88rem; color:#333; white-space:pre-line;">${escapeHtml(c.text)}</div>
                ${c.reply ? `<div style="margin-top: 8px; padding: 7px 10px; background: #eef7ff; border-left: 3px solid #0a6aa1; border-radius:4px; font-size: 0.82rem;"><strong style="color:#0a6aa1;"><i class="fas fa-reply"></i> Admin:</strong> ${escapeHtml(c.reply)}</div>` : ''}
            </td>
            <td><span class="badge ${statusClass}" style="white-space:nowrap;">${statusText}</span></td>
            <td class="actions-cell" style="display: flex; gap: 5px; flex-wrap: wrap; align-items:center;">
                ${(isPending || isRejected) ? `<button class="btn-primary" style="padding: 4px 8px; font-size: 0.75rem; background: #28a745;" onclick="moderateComment(${c.id}, 'approve')"><i class="fas fa-check"></i> Autorizar</button>` : ''}
                ${!isRejected ? `<button class="btn-primary" style="padding: 4px 8px; font-size: 0.75rem; background: #dc3545; border:none; color: white;" onclick="moderateComment(${c.id}, 'reject')" title="Rechazar comentario"><i class="fas fa-times"></i> Rechazar</button>` : ''}
                <button class="btn-secondary" style="padding: 4px 8px; font-size: 0.75rem; background: #0a6aa1; color: white;" onclick="openReplyModal(${c.id})"><i class="fas fa-reply"></i> ${c.reply ? 'Editar Rpta' : 'Contestar'}</button>
                <button class="btn-icon btn-delete" style="padding: 4px 8px;" onclick="moderateComment(${c.id}, 'delete')" title="Eliminar comentario"><i class="fas fa-trash"></i></button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderCommentPagination(filtered) {
    const container = document.getElementById('comments-pagination');
    if (!container) return;
    
    const totalPages = Math.ceil(filtered.length / _commentsPerPage);
    if (totalPages <= 1) { container.innerHTML = ''; return; }
    
    const btnStyle = (active) => `padding:6px 14px; border-radius:6px; border:1px solid ${active ? '#0a6aa1' : '#dee2e6'}; background:${active ? '#0a6aa1' : 'white'}; color:${active ? 'white' : '#333'}; cursor:pointer; font-weight:600; font-size:0.85rem;`;
    
    let html = `<span style="font-size:0.82rem; color:#999; margin-right:4px;">Página ${_commentPage} de ${totalPages}</span>`;
    if (_commentPage > 1) html += `<button style="${btnStyle(false)}" onclick="goCommentPage(${_commentPage - 1})"><i class="fas fa-chevron-left"></i></button>`;
    
    for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(i - _commentPage) <= 1) {
            html += `<button style="${btnStyle(i === _commentPage)}" onclick="goCommentPage(${i})">${i}</button>`;
        } else if (Math.abs(i - _commentPage) === 2) {
            html += `<span style="color:#ccc;">...</span>`;
        }
    }
    if (_commentPage < totalPages) html += `<button style="${btnStyle(false)}" onclick="goCommentPage(${_commentPage + 1})"><i class="fas fa-chevron-right"></i></button>`;
    
    container.innerHTML = html;
}

function goCommentPage(page) {
    _commentPage = page;
    renderCommentFilter();
    document.getElementById('comments-table-body')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// --- Reply Modal ---
function openReplyModal(commentId) {
    _replyTargetId = commentId;
    const c = _allComments.find(x => x.id === commentId);
    if (!c) return;
    
    const modal = document.getElementById('modal-reply-comment');
    const preview = document.getElementById('reply-modal-comment-preview');
    const textarea = document.getElementById('reply-text-input');
    const btnDelete = document.getElementById('btn-delete-reply');
    
    preview.innerHTML = `<strong>${c.author}</strong> sobre <em>${c.pTitle || c.pId}</em>:<br>${c.text}`;
    textarea.value = c.reply || '';
    
    btnDelete.style.display = c.reply ? 'inline-flex' : 'none';
    btnDelete.onclick = () => {
        if (confirm('¿Eliminar la respuesta de este comentario?')) {
            moderateComment(commentId, 'reply', '');
            closeReplyModal();
        }
    };
    
    document.getElementById('btn-submit-reply').onclick = () => {
        const reply = textarea.value.trim();
        if (!reply) { textarea.style.borderColor = '#e74c3c'; return; }
        moderateComment(commentId, 'reply', reply);
        closeReplyModal();
    };
    
    modal.style.display = 'flex';
    setTimeout(() => textarea.focus(), 100);
}

function closeReplyModal() {
    document.getElementById('modal-reply-comment').style.display = 'none';
    _replyTargetId = null;
}

// --- Manual Comment Modal ---
function openManualCommentModal() {
    const modal = document.getElementById('modal-manual-comment');
    document.getElementById('manual-comment-pid').value = '';
    document.getElementById('manual-comment-author').value = '';
    document.getElementById('manual-comment-text').value = '';
    modal.style.display = 'flex';
    setTimeout(() => document.getElementById('manual-comment-pid').focus(), 100);
    
    document.getElementById('btn-submit-manual-comment').onclick = submitManualComment;
}

function closeManualCommentModal() {
    document.getElementById('modal-manual-comment').style.display = 'none';
}

async function submitManualComment() {
    const pId = document.getElementById('manual-comment-pid').value.trim();
    const author = document.getElementById('manual-comment-author').value.trim();
    const text = document.getElementById('manual-comment-text').value.trim();
    
    if (!pId || !author || !text) {
        alert('Por favor rellena todos los campos.');
        return;
    }
    
    const p = adminProtocols.find(item => item.section === pId);
    if (!p && !confirm(`No se ha encontrado el protocolo "${pId}". ¿Continuar de todas formas?`)) return;
    
    const pTitle = p ? p.title.replace(/\{.*?\}/, '').trim() : pId;
    
    const btn = document.getElementById('btn-submit-manual-comment');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Registrando...';
    
    try {
        const response = await fetch('/api/comments/create-manual', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pId, pTitle, author, text })
        });
        const result = await response.json();
        if (result.success) {
            showToast('✅ Comentario registrado correctamente');
            closeManualCommentModal();
            loadAdminComments();
        } else {
            alert('Error: ' + result.message);
        }
    } catch (e) {
        alert('Error conectando con el servidor: ' + e.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-save"></i> Registrar Comentario';
    }
}

async function moderateComment(commentId, action, replyText = null) {
    if (action === 'delete' && !confirm('¿Estás seguro de que deseas eliminar este comentario?')) return;
    
    try {
        const response = await fetch('/api/comments/moderate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ commentId, action, replyText })
        });
        
        const result = await response.json();
        if (result.success) {
            showToast(action === 'delete' ? 'Comentario eliminado' : action === 'reply' ? 'Respuesta guardada' : 'Operación exitosa');
            loadAdminComments();
            updatePendingBadge();
        } else {
            alert('Error: ' + result.message);
        }
    } catch (e) {
        alert('Error conectando con el servidor: ' + e.message);
    }
}

async function createManualComment() {
    openManualCommentModal();
}

function promptReply(commentId) {
    openReplyModal(commentId);
}

// Direct CSV Fallback URL Builder
function getCloudCsvUrl() {
    return `https://docs.google.com/spreadsheets/d/${CLOUD_SPREADSHEET_ID}/export?format=csv&id=${CLOUD_SPREADSHEET_ID}&gid=0`;
}

// GUI for Cloud Config
window.toggleCloudConfig = () => {
    const panel = document.getElementById('cloud-config-panel');
    if (!panel) return;
    const isVisible = panel.style.display === 'block';
    panel.style.display = isVisible ? 'none' : 'block';
    
    if (!isVisible) {
        document.getElementById('config-cloud-url').value = CLOUD_GATEWAY_URL;
        document.getElementById('config-spreadsheet-id').value = CLOUD_SPREADSHEET_ID;
        if (typeof cloud_config !== 'undefined' && cloud_config.geminiApiKey) {
            document.getElementById('config-gemini-key').value = cloud_config.geminiApiKey;
        }
    }
};

window.saveCloudConfig = async () => {
    const newUrl = document.getElementById('config-cloud-url').value.trim();
    const newId = document.getElementById('config-spreadsheet-id').value.trim();
    const newGeminiKey = document.getElementById('config-gemini-key').value.trim();
    
    if (newUrl) CLOUD_GATEWAY_URL = newUrl;
    if (newId) CLOUD_SPREADSHEET_ID = newId;
    
    if (typeof cloud_config === 'undefined') {
        window.cloud_config = {};
    }
    cloud_config.scriptUrl = CLOUD_GATEWAY_URL;
    cloud_config.sheetId = CLOUD_SPREADSHEET_ID;
    cloud_config.geminiApiKey = newGeminiKey;
    
    showToast('💾 Guardando configuración...');
    
    // On GitHub Pages, /api/save is not available — save key to localStorage as fallback
    if (!IS_LOCAL_SERVER) {
        try {
            localStorage.setItem('geminiApiKey_override', newGeminiKey);
            // Also update the in-memory cloud_config so the chatbot can use it immediately
            if (typeof cloud_config !== 'undefined') cloud_config.geminiApiKey = newGeminiKey;
            showToast('✅ Clave API guardada en este navegador (sesión local). Para que persista en el servidor, usa el administrador local.');
            toggleCloudConfig();
        } catch (e) {
            showToast('❌ Error: El navegador bloqueó el almacenamiento local. Desactiva el modo privado o la Protección de Rastreo.');
        }
        return;
    }
    
    try {
        // El servidor conserva todo lo que no se envía
        const payload = { cloudConfig: cloud_config };
        
        const res = await fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (res.ok) {
            showToast('✅ Configuración guardada correctamente');
            toggleCloudConfig();
        } else {
            showToast('❌ El servidor no pudo guardar la configuración');
        }
    } catch (e) {
        showToast('❌ Error guardando configuración');
    }
};

async function syncCloudComments() {
    const btn = document.getElementById('btn-sync-cloud-comments');
    if (!btn) return;
    
    if (!IS_LOCAL_SERVER) {
        alert('⚠️ La sincronización con la nube solo está disponible desde el administrador local.');
        return;
    }
    
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sincronizando...';
    btn.disabled = true;

    try {
        const baseUrl = window.location.protocol === 'file:' ? 'http://localhost:3001' : window.location.origin;
        
        let cloudData = null;
        let methodUsed = 'Proxy JSON';

        // --- Try Stage 1: Proxy JSON (App Script) ---
        try {
            console.log('📡 Intentando sincronización Modo A (Proxy JSON)...');
            const urlToUse = CLOUD_GATEWAY_URL;
            const proxyUrl = `${baseUrl}/api/sync-cloud?url=${encodeURIComponent(urlToUse)}`;
            const proxyRes = await fetch(proxyUrl);
            if (proxyRes.ok) {
                cloudData = await proxyRes.json();
            } else {
                throw new Error(`Proxy error ${proxyRes.status}`);
            }
        } catch (e) {
            console.warn('❌ Fallo Modo A, intentando Modo B (Direct CSV Fallback)...', e.message);
            // --- Try Stage 2: Direct CSV Fallback ---
            const csvUrl = getCloudCsvUrl();
            if (csvUrl) {
                methodUsed = 'CSV Fallback';
                const csvProxyUrl = `${baseUrl}/api/sync-cloud?url=${encodeURIComponent(csvUrl)}`;
                const csvRes = await fetch(csvProxyUrl);
                if (csvRes.ok) {
                    cloudData = await csvRes.json();
                } else {
                    throw new Error(`CSV Error ${csvRes.status}`);
                }
            } else {
                throw e; // No fallback configured
            }
        }
        
        if (cloudData && Array.isArray(cloudData)) {
            // Fetch existing to avoid duplicates
            let existingKeys = new Set();
            try {
                const existing = await fetch(`${baseUrl}/api/comments/all`);
                const existingComments = await existing.json();
                existingComments.forEach(c => existingKeys.add(`${c.author}|${c.text.substring(0,20)}|${c.date}`));
            } catch(e) {}
            
            let importedCount = 0;
            let skippedCount = 0;
            for (const item of cloudData) {
                // Check required fields for a valid comment
                if (!item.author || !item.text) continue;

                const itemKey = `${item.author}|${item.text.substring(0,20)}|${item.date}`;
                if (existingKeys.has(itemKey)) {
                    skippedCount++;
                    continue;
                }

                const res = await fetch(`${baseUrl}/api/comments/submit`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ 
                        pId: item.pId || 's/s', 
                        pTitle: item.pTitle || 'Protocolo Importado', 
                        author: item.author, 
                        text: item.text,
                        date: item.date || new Date().toISOString()
                    })
                });
                if (res.ok) importedCount++;
            }
            
            showToast(`✅ Sincronizado (${methodUsed}): ${importedCount} nuevos, ${skippedCount} duplicados.`);
            loadAdminComments();
            updatePendingBadge();
        } else {
            throw new Error('No se recibieron datos válidos de la nube.');
        }
    } catch (e) {
        console.error('Error Sync:', e);
        alert(`❌ Error en la sincronización.\n\nDetalle: ${e.message}\n\nPosibles causas:\n1. El Script de Google no está publicado como "Anyone".\n2. La URL del Script ha cambiado.\n3. El documento de Google no es público para lectura.`);
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

// Close modals on background click
document.addEventListener('click', (e) => {
    const replyModal = document.getElementById('modal-reply-comment');
    const manualModal = document.getElementById('modal-manual-comment');
    if (replyModal && e.target === replyModal) closeReplyModal();
    if (manualModal && e.target === manualModal) closeManualCommentModal();
});

// Wire comment filter buttons
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.comment-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => setCommentFilter(btn.getAttribute('data-filter'), btn));
    });
});



// --- GESTIÓN DE CANALES ---
function initCanalesTab() {
    console.log('Iniciando pestaña Canales...', typeof window.channels_config);
    
    // Ensure window.channels_config is initialized from global data.js if not already
    if (typeof window.channels_config === 'undefined') {
        window.channels_config = [];
    }

    const filterNameInput = document.getElementById('filter-channel-name');
    const filterHotelInput = document.getElementById('filter-channel-hotel');
    if (filterNameInput) filterNameInput.addEventListener('input', renderCanales);
    if (filterHotelInput) filterHotelInput.addEventListener('change', renderCanales);

    renderCanales();
    
    // Drag and drop setup para canales
    setupCanalesDragAndDrop();
    
    const btnAdd = document.getElementById('btn-add-channel');
    if (btnAdd) {
        btnAdd.onclick = (e) => {
            e.preventDefault();
            openChannelModal(-1); // -1 significa nuevo
        };
    }
    
    const btnSave = document.getElementById('btn-save-canales');
    if (btnSave) btnSave.onclick = saveCanales;
}

function renderCanales() {
    const container = document.getElementById('canales-container');
    if (!container) return;
    
    const filterNameInput = document.getElementById('filter-channel-name');
    const filterHotelInput = document.getElementById('filter-channel-hotel');
    
    const term = filterNameInput ? filterNameInput.value.toLowerCase() : '';
    const hotel = filterHotelInput ? filterHotelInput.value : '';

    container.innerHTML = window.channels_config.map((c, idx) => {
        if (term && !(c.name || '').toLowerCase().includes(term)) return '';
        if (hotel && c.hotel !== hotel && c.hotel !== 'Ambos hoteles' && hotel !== 'Ambos hoteles') {
            // Un hotel específico no debería ver un canal de un hotel específico diferente
            // Pero "Ambos hoteles" en el filtro debería mostrar solo los de ambos? O todos?
            // Si el filtro es un hotel específico (ej: Guadiana), vemos los de Guadiana y los de Ambos.
            if (!(hotel === 'Sercotel Guadiana' && (c.hotel === 'Sercotel Guadiana' || c.hotel === 'Ambos hoteles')) && 
                !(hotel === 'Cumbria Spa & Hotel' && (c.hotel === 'Cumbria Spa & Hotel' || c.hotel === 'Ambos hoteles')) &&
                !(hotel === 'Ambos hoteles' && c.hotel === 'Ambos hoteles')) {
               return ''; 
            }
        }

        return `
        <div class="channel-row" draggable="true" data-index="${idx}" style="display:flex; align-items:center; gap: 15px; background: #fff; padding: 15px; border-radius: 8px; border: 1px solid #ddd; box-shadow: 0 2px 8px rgba(0,0,0,0.05); cursor: grab; margin-bottom: 15px;">
            <div style="color: #ccc; cursor: grab;"><i class="fas fa-grip-lines"></i></div>
            <div style="font-size: 1.5rem; width: 40px; text-align: center;">${c.icon || '🌍'}</div>
            <div style="flex: 1; ${c.isHidden ? 'opacity: 0.7;' : ''}">
                <h4 style="margin: 0 0 5px 0; color:var(--accent); display:flex; align-items:center;">
                    ${c.name || 'Sin nombre'}
                    ${c.isHidden ? '<span style="display:inline-flex;align-items:center;gap:4px;background:#ffecec;color:#c0392b;border:1px solid #f5c6cb;border-radius:12px;font-size:0.65rem;font-weight:700;padding:2px 8px;margin-left:8px;"><i class="fas fa-eye-slash"></i> OCULTO</span>' : ''}
                </h4>
                <div style="font-size: 0.8rem; color: #666;"><i class="fas fa-hotel"></i> ${c.hotel || 'Ambos'} | ${c.summary || ''}</div>
            </div>
            <div style="display:flex; gap: 6px; padding-left: 10px; border-left: 1px solid #eee;">
                <button class="btn-icon" onclick="toggleChannelVisibility(${idx})" title="${c.isHidden ? 'Hacer visible' : 'Ocultar de la web'}" style="color: ${c.isHidden ? '#c0392b' : '#27ae60'};"><i class="fas ${c.isHidden ? 'fa-eye-slash' : 'fa-eye'}"></i></button>
                <button class="btn-icon" onclick="exportChannelToWord(${idx})" title="Descargar Word" style="color: #2980b9;"><i class="fas fa-file-word"></i></button>
                <button class="btn-icon" onclick="openChannelModal(${idx})" title="Editar"><i class="fas fa-edit"></i></button>
                <button class="btn-icon btn-delete" onclick="removeChannel(${idx})" title="Eliminar" style="color: #e67e22;"><i class="fas fa-ban"></i></button>
            </div>
        </div>
        `;
    }).join('');
}

function toggleChannelVisibility(index) {
    const c = window.channels_config[index];
    if (!c) return;
    
    c.isHidden = !c.isHidden;
    renderCanales();
    showToast(c.isHidden ? 'Canal ocultado (debes guardar)' : 'Canal visible (debes guardar)');
}

function exportChannelToWord(index) {
    const c = window.channels_config[index];
    if (!c) return;
    
    let fullContent = '';
    if (c.summary) fullContent += `<p><strong>Resumen:</strong> ${c.summary}</p>`;
    if (c.content) fullContent += `<div><strong>Contenido:</strong><br>${c.content.replace(/\n/g, '<br>')}</div>`;
    if (c.notes) fullContent += `<br><div style="background:#fffcf0; padding:10px;"><strong>Notas:</strong><br>${c.notes.replace(/\n/g, '<br>')}</div>`;
    if (c.errors) fullContent += `<br><div style="background:#fff2f2; padding:10px;"><strong>Errores Frecuentes:</strong><br>${c.errors.replace(/\n/g, '<br>')}</div>`;
    if (c.htmlContent) fullContent += `<br><div><strong>Multimedia / HTML:</strong><br>${c.htmlContent}</div>`;
    
    downloadHtmlAsWord(`Canal: ${c.name}`, 'Canales Online', c.hotel || 'Ambos hoteles', fullContent);
}

let currentEditingChannelIndex = -1;

function openChannelModal(index) {
    currentEditingChannelIndex = index;
    const modal = document.getElementById('modal-channel-editor');
    const title = document.getElementById('modal-channel-title');
    
    if (index === -1) {
        title.innerHTML = '<i class="fas fa-plus-circle" style="color:#0a6aa1;"></i> Añadir Nuevo Canal';
        document.getElementById('modal-channel-name').value = '';
        document.getElementById('modal-channel-is-gift').checked = false;
        document.getElementById('modal-channel-icon').value = '🌍';
        document.getElementById('modal-channel-hotel').value = 'Ambos hoteles';
        document.getElementById('modal-channel-summary').value = '';
        document.getElementById('modal-channel-content').value = '';
        document.getElementById('modal-channel-notes').value = '';
        document.getElementById('modal-channel-errors').value = '';
        document.getElementById('modal-channel-html').value = '';
        
        currentChannelMedia = [];
        const mediaContainer = document.getElementById('channel-media-list-container');
        if (mediaContainer) mediaContainer.innerHTML = '';
    } else {
        const c = window.channels_config[index];
        title.innerHTML = '<i class="fas fa-edit" style="color:#0a6aa1;"></i> Editar Canal: ' + (c.name || '');
        document.getElementById('modal-channel-name').value = c.name || '';
        document.getElementById('modal-channel-is-gift').checked = !!c.isGift;
        document.getElementById('modal-channel-icon').value = c.icon || '🌍';
        document.getElementById('modal-channel-hotel').value = c.hotel || 'Ambos hoteles';
        document.getElementById('modal-channel-summary').value = c.summary || '';
        document.getElementById('modal-channel-content').value = c.content || '';
        document.getElementById('modal-channel-notes').value = c.notes || '';
        document.getElementById('modal-channel-errors').value = c.errors || '';
        document.getElementById('modal-channel-html').value = c.htmlContent || '';
        
        currentChannelMedia = c.media || [];
        const mediaContainer = document.getElementById('channel-media-list-container');
        if (mediaContainer) mediaContainer.innerHTML = '';
        
        if (currentChannelMedia.length === 0) {
            if (c.image_url) currentChannelMedia.push({ type: 'image', url: c.image_url, caption: c.image_caption || '' });
            if (c.video_url) currentChannelMedia.push({ type: 'video', url: c.video_url, caption: c.video_caption || '' });
        }
        
        currentChannelMedia.forEach(m => renderMediaItem(m, 'channel-media-list-container'));
    }
    
    modal.style.display = 'flex';
}

function closeChannelModal() {
    document.getElementById('modal-channel-editor').style.display = 'none';
}

function saveChannelFromModal() {
    const name = document.getElementById('modal-channel-name').value.trim();
    if (!name) {
        alert('El nombre del canal es obligatorio');
        return;
    }
    
    const currentMedia = [];
    document.querySelectorAll('#channel-media-list-container .media-list-item').forEach(item => {
        const type = item.querySelector('.media-type').value;
        const url = item.querySelector('.media-url').value.trim();
        const caption = item.querySelector('.media-caption').value.trim();
        if (url) currentMedia.push({ type, url, caption });
    });
    
    const c = {
        name: name,
        isGift: document.getElementById('modal-channel-is-gift').checked,
        icon: document.getElementById('modal-channel-icon').value,
        hotel: document.getElementById('modal-channel-hotel').value,
        summary: document.getElementById('modal-channel-summary').value,
        content: document.getElementById('modal-channel-content').value,
        notes: document.getElementById('modal-channel-notes').value,
        errors: document.getElementById('modal-channel-errors').value,
        htmlContent: document.getElementById('modal-channel-html').value,
        media: currentMedia.length > 0 ? currentMedia : undefined
    };
    
    if (currentEditingChannelIndex === -1) {
        c.id = 'canal-' + Date.now();
        window.channels_config.push(c);
    } else {
        c.id = window.channels_config[currentEditingChannelIndex].id || ('canal-' + Date.now());
        window.channels_config[currentEditingChannelIndex] = c;
    }
    
    closeChannelModal();
    renderCanales();
    showToast('Canal guardado temporalmente (debes guardar configuración)');
}

function removeChannel(idx) {
    if(confirm('¿Eliminar este canal?')) {
        window.channels_config.splice(idx, 1);
        renderCanales();
    }
}

// Drag & Drop for Canales
function setupCanalesDragAndDrop() {
    const container = document.getElementById('canales-container');
    if (!container) return;
    
    let draggingEl = null;

    container.addEventListener('dragstart', e => {
        if (!e.target.classList.contains('channel-row')) return;
        draggingEl = e.target;
        e.target.style.opacity = '0.5';
        e.target.classList.add('dragging-channel');
    });

    container.addEventListener('dragend', e => {
        if (!e.target.classList.contains('channel-row')) return;
        e.target.style.opacity = '1';
        e.target.classList.remove('dragging-channel');
        draggingEl = null;
        updateCanalesOrder();
    });

    container.addEventListener('dragover', e => {
        e.preventDefault();
        if(!draggingEl) return;
        const afterElement = getDragAfterElementCanales(container, e.clientY);
        if (afterElement == null) {
            container.appendChild(draggingEl);
        } else {
            container.insertBefore(draggingEl, afterElement);
        }
    });
}

function getDragAfterElementCanales(container, y) {
    const draggableElements = [...container.querySelectorAll('.channel-row:not(.dragging-channel)')];
    return draggableElements.reduce((closest, child) => {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
            return { offset: offset, element: child };
        } else {
            return closest;
        }
    }, { offset: Number.NEGATIVE_INFINITY }).element;
}

function updateCanalesOrder() {
    const rows = document.querySelectorAll('#canales-container .channel-row');
    const newConfig = [];
    rows.forEach(row => {
        const oldIndex = parseInt(row.getAttribute('data-index'));
        if (!isNaN(oldIndex) && window.channels_config[oldIndex]) {
            newConfig.push(window.channels_config[oldIndex]);
        }
    });
    
    // Sólo reordenamos si no hay filtro activo para evitar borrar cosas
    const filterTerm = document.getElementById('filter-channel-name')?.value;
    const filterHotel = document.getElementById('filter-channel-hotel')?.value;
    if(!filterTerm && !filterHotel) {
        window.channels_config = newConfig;
        renderCanales(); // Para actualizar los data-index
    } else {
        alert("Atención: Has reordenado mientras hay un filtro activo. Quita el filtro para poder reordenar con seguridad todos los canales.");
        renderCanales(); // Revert visual drag if filtered
    }
}

window.selectChannelMedia = (type) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = type === 'image' ? 'image/*' : 'video/*';
    input.onchange = (e) => {
        const file = e.target.files[0];
        if (file) {
            uploadChannelMedia(file, type);
        }
    };
    input.click();
};

async function uploadChannelMedia(file, type) {
    showToast(`Subiendo ${type}...`);
    
    const formData = new FormData();
    formData.append('file', file);

    try {
        const res = await fetch('/api/upload', {
            method: 'POST',
            body: formData
        });
        const result = await res.json();
        
        if (result.success) {
            // Pedir pie de foto / título
            const caption = prompt(`Introduce un pie de texto para este ${type} (opcional):`, "");
            const captionHtml = caption ? `<p style="font-size:0.85rem; color:#64748b; font-style:italic; margin-top:8px; text-align:center;">${caption}</p>` : '';
            
            let mediaHtml = '';
            if (type === 'image') {
                mediaHtml = `\n<div style="text-align:center; margin:15px 0;"><img src="${result.url}" alt="Información canal" style="max-width:100%; border-radius:12px; box-shadow:0 4px 15px rgba(0,0,0,0.08);">${captionHtml}</div>`;
            } else {
                mediaHtml = `\n<div style="text-align:center; margin:15px 0;"><video controls style="max-width:100%; border-radius:12px; box-shadow:0 4px 15px rgba(0,0,0,0.08);"><source src="${result.url}" type="${file.type}">Tu navegador no soporta video.</video>${captionHtml}</div>`;
            }
            
            const textarea = document.getElementById(`modal-channel-html`);
            if (textarea) {
                const currentVal = textarea.value;
                // If the content is a full HTML document, insert media before </body> so it renders inside the iframe
                if (currentVal.toLowerCase().includes('</body>')) {
                    textarea.value = currentVal.replace(/<\/body>/i, mediaHtml + '\n</body>');
                } else if (currentVal.toLowerCase().includes('</html>')) {
                    textarea.value = currentVal.replace(/<\/html>/i, mediaHtml + '\n</html>');
                } else {
                    textarea.value += mediaHtml;
                }
                showToast('✅ Media insertado correctamente con su texto');
                // Refresh the media manager list
                if (typeof window.scanChannelHtml === 'function') window.scanChannelHtml();
            }
        } else {
            alert('Error al subir: ' + result.message);
        }
    } catch (e) {
        console.error(e);
        alert('Error en la subida al servidor.');
    }
}


window.updateChannelData = (idx, field, value) => {
    window.channels_config[idx][field] = value;
    // Update ID from name if it's default
    if (field === 'name') {
        window.channels_config[idx].id = value.toLowerCase().replace(/[^a-z0-9]/g, '-');
    }
};

// --- Professional Media Manager for Channels ---
window.scanChannelHtml = function() {
    const textarea = document.getElementById('modal-channel-html');
    const list = document.getElementById('channel-media-list');
    if (!textarea || !list) return;
    
    const html = textarea.value;
    list.innerHTML = '';
    
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    
    // Find images and videos (with or without wrappers)
    const elements = [];
    
    // Scan for images
    doc.querySelectorAll('img').forEach(img => {
        const wrapper = img.closest('div');
        const caption = wrapper ? wrapper.querySelector('p')?.innerText : '';
        elements.push({
            type: 'image',
            src: img.getAttribute('src'),
            caption: caption || '',
            original: wrapper ? wrapper.outerHTML : img.outerHTML
        });
    });
    
    // Scan for videos
    doc.querySelectorAll('video').forEach(vid => {
        const wrapper = vid.closest('div');
        const caption = wrapper ? wrapper.querySelector('p')?.innerText : '';
        elements.push({
            type: 'video',
            src: vid.querySelector('source')?.getAttribute('src') || vid.getAttribute('src'),
            caption: caption || '',
            original: wrapper ? wrapper.outerHTML : vid.outerHTML
        });
    });

    if (elements.length === 0) {
        list.style.display = 'none';
        return;
    }
    
    list.style.display = 'flex';
    elements.forEach((el, i) => {
        const item = document.createElement('div');
        item.style.cssText = 'display:flex; align-items:center; gap:10px; background:#f8fafc; padding:8px 12px; border-radius:8px; border:1px solid #e2e8f0; font-size:0.8rem;';
        
        const icon = el.type === 'image' ? '<i class="fas fa-image" style="color:#27ae60;"></i>' : '<i class="fas fa-video" style="color:#f39c12;"></i>';
        
        item.innerHTML = `
            <div style="flex-shrink:0;">${icon}</div>
            <div style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:600; color:#475569;">
                ${el.caption || 'Sin texto'}
            </div>
            <div style="display:flex; gap:5px;">
                <button type="button" title="Editar texto" onclick="window.editChannelMediaText(${i})" style="border:none; background:#e2e8f0; color:#64748b; padding:4px 8px; border-radius:4px; cursor:pointer;"><i class="fas fa-edit"></i></button>
                <button type="button" title="Eliminar" onclick="window.deleteChannelMedia(${i})" style="border:none; background:#fee2e2; color:#ef4444; padding:4px 8px; border-radius:4px; cursor:pointer;"><i class="fas fa-trash"></i></button>
            </div>
        `;
        
        // Store metadata for the actions
        item.dataset.original = el.original;
        item.dataset.type = el.type;
        item.dataset.src = el.src;
        item.dataset.caption = el.caption;
        
        list.appendChild(item);
    });
};

window.editChannelMediaText = function(idx) {
    const list = document.getElementById('channel-media-list');
    const item = list.children[idx];
    const originalHtml = item.dataset.original;
    const currentCaption = item.dataset.caption;
    
    const newCaption = prompt('Nuevo texto para el media:', currentCaption);
    if (newCaption === null) return;
    
    const textarea = document.getElementById('modal-channel-html');
    const type = item.dataset.type;
    const src = item.dataset.src;
    
    const captionHtml = newCaption ? `<p style="font-size:0.85rem; color:#64748b; font-style:italic; margin-top:8px; text-align:center;">${newCaption}</p>` : '';
    let newHtml = '';
    
    if (type === 'image') {
        newHtml = `<div style="text-align:center; margin:15px 0;"><img src="${src}" alt="Información canal" style="max-width:100%; border-radius:12px; box-shadow:0 4px 15px rgba(0,0,0,0.08);">${captionHtml}</div>`;
    } else {
        newHtml = `<div style="text-align:center; margin:15px 0;"><video controls style="max-width:100%; border-radius:12px; box-shadow:0 4px 15px rgba(0,0,0,0.08);"><source src="${src}">Tu navegador no soporta video.</video>${captionHtml}</div>`;
    }
    
    textarea.value = textarea.value.replace(originalHtml, newHtml);
    window.scanChannelHtml();
};

window.deleteChannelMedia = function(idx) {
    if (!confirm('¿Seguro que quieres eliminar este elemento multimedia?')) return;
    const list = document.getElementById('channel-media-list');
    const item = list.children[idx];
    const originalHtml = item.dataset.original;
    
    const textarea = document.getElementById('modal-channel-html');
    textarea.value = textarea.value.replace(originalHtml, '').trim();
    window.scanChannelHtml();
};

// Trigger scan when opening modal or changing textarea
const originalOpenChannelModal = window.openChannelModal;
window.openChannelModal = function(index) {
    originalOpenChannelModal(index);
    setTimeout(window.scanChannelHtml, 100);
};

document.addEventListener('DOMContentLoaded', () => {
    const channelHtmlArea = document.getElementById('modal-channel-html');
    if (channelHtmlArea) {
        channelHtmlArea.addEventListener('input', () => {
            clearTimeout(window._channelScanTimeout);
            window._channelScanTimeout = setTimeout(window.scanChannelHtml, 300);
        });
    }
});

window.removeChannel = (idx) => {
    if (confirm('¿Eliminar este canal permanentemente?')) {
        window.channels_config.splice(idx, 1);
        renderCanales();
    }
};

async function saveCanales() {
    const btn = document.getElementById('btn-save-canales');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Guardando...';
    btn.disabled = true;

    try {
        // Use the centralized save function which handles channels_config now
        saveToServer(adminProtocols);
    } catch (e) {
        console.error('Error al guardar canales:', e);
        alert('Configuración guardada en memoria. Para guardado permanente, copia el array channels_config al inicio de data.js');
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

// Load cloud config from global window if it exists (from data.js)
if (typeof cloud_config !== 'undefined') {
    if (cloud_config.scriptUrl) CLOUD_GATEWAY_URL = cloud_config.scriptUrl;
    if (cloud_config.sheetId) CLOUD_SPREADSHEET_ID = cloud_config.sheetId;
}

// --- GESTIÓN DEL PORTAL SPA ---
function renderSpaAdminTab() {
    const container = document.getElementById('spa-admin-container');
    if (!container) return;

    const spaList = adminProtocols
        .map((p, idx) => ({ p, idx }))
        .filter(({ p }) => p.source === 'Cumbria Bienestar' || (p.section && (String(p.section) === '5.2' || String(p.section).startsWith('5.2.'))))
        .sort((a, b) => String(a.p.section).localeCompare(String(b.p.section), undefined, { numeric: true }));

    const activeCount = spaList.filter(({ p }) => p.status !== 'Anulado').length;
    const secCfg = (typeof security_config !== 'undefined' && security_config && Array.isArray(security_config.rules))
        ? security_config.rules.find(r => String(r.section) === '5.2')
        : null;
    const spaKey = (secCfg && secCfg.accessKey) ? secCfg.accessKey : 'Spa2026!';
    const spaEmails = (secCfg && Array.isArray(secCfg.allowedEmails)) ? secCfg.allowedEmails.join(', ') : 'cumbriaspa@gmail.com';
    const spaUrl = 'https://cumbriaspahotel.github.io/Protocolo-Recep/spa.html';

    container.innerHTML = `
        <div class="list-header" style="flex-wrap:wrap; gap:12px;">
            <div style="display:flex; align-items:center; gap:12px;">
                <img src="Imagenes/logo-spa.jpg" alt="Logo Spa" style="height:36px; border-radius:6px; border:1px solid #e2e8f0; background:white; padding:2px;">
                <div>
                    <h2 style="margin:0;"><i class="fas fa-spa" style="color:#0a6aa1;"></i> Gestión Cumbria Bienestar (Spa)</h2>
                    <span style="font-size:0.82rem; color:#64748b;">Administra los procedimientos, accesos y enlaces del portal exclusivo del Spa (${activeCount} activos)</span>
                </div>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
                <a href="spa.html" target="_blank" class="btn-secondary" style="text-decoration:none; display:inline-flex; align-items:center; gap:6px;">
                    <i class="fas fa-external-link-alt"></i> Abrir Portal Spa
                </a>
                <button type="button" class="btn-secondary" onclick="switchTab('seguridad')">
                    <i class="fas fa-shield-alt"></i> Clave y Accesos Spa
                </button>
                <button type="button" class="btn-primary" style="background:#27ae60;" onclick="window.createNewSpaProtocol()">
                    <i class="fas fa-plus"></i> Nuevo Procedimiento Spa
                </button>
            </div>
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:16px; margin-bottom:20px;">
            <div style="background:white; border:1px solid #e2e8f0; border-radius:12px; padding:16px;">
                <div style="font-size:0.75rem; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:6px;">Enlace del Portal Spa</div>
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <code style="font-size:0.8rem; color:#0a6aa1; word-break:break-all;">${spaUrl}</code>
                    <button type="button" class="btn-secondary" style="padding:5px 10px; font-size:0.78rem; flex-shrink:0;" onclick="navigator.clipboard.writeText('${spaUrl}'); showToast('Enlace del Spa copiado');">Copiar</button>
                </div>
            </div>
            <div style="background:white; border:1px solid #e2e8f0; border-radius:12px; padding:16px;">
                <div style="font-size:0.75rem; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:6px;">Acceso Directo (Sección 5.2)</div>
                <div style="font-size:0.86rem; color:#0f172a;">
                    <div><strong>Clave actual:</strong> <code>${spaKey}</code></div>
                    <div style="margin-top:4px; color:#475569;"><strong>Correos:</strong> ${spaEmails}</div>
                </div>
            </div>
        </div>

        <div class="table-container">
            <table class="admin-table" style="width:100%;">
                <thead>
                    <tr>
                        <th>Sección</th>
                        <th>Procedimiento del Spa</th>
                        <th>Estado</th>
                        <th>Última modif.</th>
                        <th>Acciones</th>
                    </tr>
                </thead>
                <tbody>
                    ${spaList.length === 0 ? `
                        <tr><td colspan="5" style="text-align:center; padding:24px; color:#64748b;">No hay procedimientos en la sección 5.2 todavía.</td></tr>
                    ` : spaList.map(({ p, idx }) => {
                        const cleanTitle = (p.title || '').replace(/\{.*?\}/g, '').trim();
                        const isAnulado = p.status === 'Anulado';
                        const statusHtml = isAnulado
                            ? '<span style="background:#fee2e2; color:#991b1b; padding:3px 9px; border-radius:999px; font-size:0.75rem; font-weight:700;">Anulado</span>'
                            : '<span style="background:#dcfce7; color:#166534; padding:3px 9px; border-radius:999px; font-size:0.75rem; font-weight:700;">Activo</span>';
                        const modDate = p.updated || p.published || '—';
                        return `
                            <tr style="${isAnulado ? 'opacity:0.6;' : ''}">
                                <td><span style="background:#0a6aa1; color:white; padding:3px 8px; border-radius:6px; font-size:0.78rem; font-weight:800;">${p.section}</span></td>
                                <td><strong>${cleanTitle}</strong></td>
                                <td>${statusHtml}</td>
                                <td>${modDate}</td>
                                <td style="display:flex; gap:8px; flex-wrap:wrap;">
                                    <a href="spa.html#protocol/${encodeURIComponent(p.section)}" target="_blank" class="btn-icon" title="Ver en Portal Spa" style="text-decoration:none;"><i class="fas fa-eye"></i></a>
                                    <button type="button" class="btn-icon" onclick="openEditor(${idx})" title="Editar procedimiento"><i class="fas fa-edit"></i></button>
                                </td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        </div>
    `;
}

window.createNewSpaProtocol = function () {
    const subNums = adminProtocols
        .map(p => String(p.section || ''))
        .filter(s => /^5\.2\.\d+$/.test(s))
        .map(s => parseInt(s.split('.')[2], 10))
        .filter(n => !isNaN(n));
    const nextNum = subNums.length > 0 ? Math.max(...subNums) + 1 : 1;
    openEditor(-1, {
        defaultSource: 'Cumbria Bienestar',
        defaultCategory: '5.2',
        defaultSection: `5.2.${nextNum}`
    });
};
window.renderSpaAdminTab = renderSpaAdminTab;

function ensureSpaMenusConfig() {
    if (!Array.isArray(window.spa_navigation_config) || window.spa_navigation_config.length === 0) {
        window.spa_navigation_config = [
            { id: 'procedimientos', name: 'Procedimientos Spa', icon: 'fa-spa', sections: ['5.2.1'], subfolders: [], links: [] },
            { id: 'bonos', name: 'Bonos', icon: 'fa-ticket-alt', sections: ['5.2.2'], subfolders: [{ id: 'bonos-externos', name: 'BONOS EXTERNOS', sections: ['5.2.3', '5.2.11', '5.2.12', '5.2.13'] }], links: [] },
            { id: 'manuales', name: 'Manuales', icon: 'fa-book', sections: ['5.2.4'], subfolders: [{ id: 'gest-spa-zenith', name: 'GEST-SPA / ZENITH', sections: ['5.2.5', '5.2.6', '5.2.7', '5.2.8', '5.2.9', '5.2.10'] }], links: [] }
        ];
    }
    return window.spa_navigation_config;
}

function renderSpaMenusManager() {
    const container = document.getElementById('spa-menus-container');
    if (!container) return;
    const cfg = ensureSpaMenusConfig();

    container.innerHTML = `
        <div style="background:#f0f9ff; border:1px solid #bae6fd; padding:10px 16px; border-radius:10px; font-size:0.84rem; color:#0369a1;">
            <strong><i class="fas fa-spa"></i> Menús y Subcarpetas del Portal Spa (spa.html):</strong> Usa los botones superiores <strong>+ Añadir Menú Spa</strong> y <strong>Guardar Menús</strong> para aplicar cambios.
        </div>
        ${cfg.map((menu, mIdx) => {
            const subs = Array.isArray(menu.subfolders) ? menu.subfolders : [];
            const links = Array.isArray(menu.links) ? menu.links : [];
            const secsStr = Array.isArray(menu.sections) ? menu.sections.join(', ') : '';
            return `
                <div style="background:#fff; padding:18px; border-radius:10px; border:1px solid #cbd5e1; box-shadow:0 2px 8px rgba(0,0,0,0.04);">
                    <div style="display:grid; grid-template-columns:1fr 180px 1fr 40px; gap:12px; align-items:end; margin-bottom:14px;">
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; color:#64748b; text-transform:uppercase;">Nombre del Menú</label>
                            <input type="text" value="${menu.name || ''}" onchange="window.__spaMenuUpdateField(${mIdx}, 'name', this.value)" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-weight:700;">
                        </div>
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; color:#64748b; text-transform:uppercase;">Icono (FontAwesome)</label>
                            <input type="text" value="${menu.icon || 'fa-spa'}" onchange="window.__spaMenuUpdateField(${mIdx}, 'icon', this.value)" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-family:monospace;">
                        </div>
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; color:#64748b; text-transform:uppercase;">Protocolos Directos (ej: 5.2.1, 5.2.2)</label>
                            <input type="text" value="${secsStr}" onchange="window.__spaMenuUpdateSections(${mIdx}, this.value)" placeholder="5.2.1, 5.2.2..." style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;">
                        </div>
                        <button type="button" onclick="window.__spaMenuRemove(${mIdx})" style="background:#fee2e2; color:#b91c1c; border:none; border-radius:6px; height:36px; cursor:pointer;" title="Eliminar menú"><i class="fas fa-trash"></i></button>
                    </div>

                    <div style="border-top:1px dashed #e2e8f0; padding-top:12px; margin-bottom:12px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                            <span style="font-size:0.76rem; font-weight:800; color:#0a6aa1; text-transform:uppercase;"><i class="fas fa-folder-open"></i> Subcarpetas dentro de "${menu.name}"</span>
                            <button type="button" onclick="window.__spaMenuAddSubfolder(${mIdx})" style="background:none; border:none; color:#0a6aa1; font-weight:700; font-size:0.8rem; cursor:pointer;">+ Añadir Subcarpeta</button>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:8px; padding-left:14px; border-left:2px dashed #bae6fd;">
                            ${subs.length === 0 ? '<div style="font-size:0.82rem; color:#94a3b8;">Sin subcarpetas (los protocolos directos salen directamente en el desplegable).</div>' : subs.map((sf, sIdx) => `
                                <div style="display:grid; grid-template-columns:1fr 1fr 34px; gap:8px; align-items:center; background:#f8fafc; padding:8px 10px; border-radius:6px; border:1px solid #e2e8f0;">
                                    <input type="text" value="${sf.name || ''}" placeholder="Nombre de subcarpeta..." onchange="window.__spaMenuUpdateSub(${mIdx}, ${sIdx}, 'name', this.value)" style="padding:6px 8px; border:1px solid #cbd5e1; border-radius:5px; font-size:0.85rem;">
                                    <input type="text" value="${Array.isArray(sf.sections) ? sf.sections.join(', ') : ''}" placeholder="Secciones (ej: 5.2.2, 5.2.3)" onchange="window.__spaMenuUpdateSub(${mIdx}, ${sIdx}, 'sections', this.value)" style="padding:6px 8px; border:1px solid #cbd5e1; border-radius:5px; font-size:0.85rem;">
                                    <button type="button" onclick="window.__spaMenuRemoveSub(${mIdx}, ${sIdx})" style="background:none; border:none; color:#ef4444; cursor:pointer; font-weight:800;">×</button>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div style="border-top:1px dashed #e2e8f0; padding-top:10px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                            <span style="font-size:0.76rem; font-weight:800; color:#27ae60; text-transform:uppercase;"><i class="fas fa-external-link-alt"></i> Enlaces Externos</span>
                            <button type="button" onclick="window.__spaMenuAddLink(${mIdx})" style="background:none; border:none; color:#27ae60; font-weight:700; font-size:0.8rem; cursor:pointer;">+ Añadir Enlace</button>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:6px; padding-left:14px; border-left:2px solid #bbf7d0;">
                            ${links.map((lk, lIdx) => `
                                <div style="display:grid; grid-template-columns:1fr 1fr 34px; gap:8px; align-items:center;">
                                    <input type="text" value="${lk.text || ''}" placeholder="Texto del enlace..." onchange="window.__spaMenuUpdateLink(${mIdx}, ${lIdx}, 'text', this.value)" style="padding:6px 8px; border:1px solid #cbd5e1; border-radius:5px; font-size:0.84rem;">
                                    <input type="text" value="${lk.url || ''}" placeholder="https://..." onchange="window.__spaMenuUpdateLink(${mIdx}, ${lIdx}, 'url', this.value)" style="padding:6px 8px; border:1px solid #cbd5e1; border-radius:5px; font-size:0.84rem;">
                                    <button type="button" onclick="window.__spaMenuRemoveLink(${mIdx}, ${lIdx})" style="background:none; border:none; color:#ef4444; cursor:pointer; font-weight:800;">×</button>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            `;
        }).join('')}
    `;
}

window.__spaMenuAdd = () => {
    ensureSpaMenusConfig().push({ id: 'spa-' + Date.now(), name: 'Nuevo Menú Spa', icon: 'fa-spa', sections: [], subfolders: [], links: [] });
    renderSpaMenusManager();
};
window.__spaMenuRemove = (idx) => {
    if (!confirm('¿Eliminar este menú del Spa?')) return;
    ensureSpaMenusConfig().splice(idx, 1);
    renderSpaMenusManager();
};
window.__spaMenuUpdateField = (idx, field, val) => { ensureSpaMenusConfig()[idx][field] = val.trim(); };
window.__spaMenuUpdateSections = (idx, val) => {
    ensureSpaMenusConfig()[idx].sections = val.split(',').map(s => s.trim()).filter(Boolean);
};
window.__spaMenuAddSubfolder = (idx) => {
    const m = ensureSpaMenusConfig()[idx];
    if (!Array.isArray(m.subfolders)) m.subfolders = [];
    m.subfolders.push({ id: 'sub-' + Date.now(), name: 'Nueva Subcarpeta', sections: [] });
    renderSpaMenusManager();
};
window.__spaMenuUpdateSub = (mIdx, sIdx, field, val) => {
    const sf = ensureSpaMenusConfig()[mIdx].subfolders[sIdx];
    if (field === 'sections') sf.sections = val.split(',').map(s => s.trim()).filter(Boolean);
    else sf[field] = val.trim();
};
window.__spaMenuRemoveSub = (mIdx, sIdx) => {
    ensureSpaMenusConfig()[mIdx].subfolders.splice(sIdx, 1);
    renderSpaMenusManager();
};
window.__spaMenuAddLink = (mIdx) => {
    const m = ensureSpaMenusConfig()[mIdx];
    if (!Array.isArray(m.links)) m.links = [];
    m.links.push({ icon: 'fa-link', text: '', url: '' });
    renderSpaMenusManager();
};
window.__spaMenuUpdateLink = (mIdx, lIdx, field, val) => {
    ensureSpaMenusConfig()[mIdx].links[lIdx][field] = val.trim();
};
window.__spaMenuRemoveLink = (mIdx, lIdx) => {
    ensureSpaMenusConfig()[mIdx].links.splice(lIdx, 1);
    renderSpaMenusManager();
};
window.__spaMenuSave = () => {
    saveToServer(undefined);
};

window.__filterMenusScope = function (scope) {
    window.__currentMenusScope = scope;
    const btns = document.querySelectorAll('#menus-scope-filter button');
    btns.forEach(b => {
        const active = b.dataset.scope === scope;
        b.style.background = active ? '#0a6aa1' : 'transparent';
        b.style.color = active ? 'white' : '#334155';
    });

    const addLabel = document.getElementById('btn-add-menu-label');
    if (addLabel) addLabel.textContent = scope === 'spa' ? 'Añadir Menú Spa' : 'Añadir Sección';

    const hotelsCont = document.getElementById('menus-container');
    const spaCont = document.getElementById('spa-menus-container');
    if (scope === 'spa') {
        if (hotelsCont) hotelsCont.style.display = 'none';
        if (spaCont) {
            spaCont.style.display = 'flex';
            renderSpaMenusManager();
        }
        return;
    }

    if (hotelsCont) hotelsCont.style.display = 'flex';
    if (spaCont) spaCont.style.display = 'none';

    document.querySelectorAll('#menus-container .menu-row').forEach(menuRow => {
        const subRows = Array.from(menuRow.querySelectorAll('.sub-row'));
        menuRow.style.display = 'flex';
        subRows.forEach(sr => {
            sr.style.display = sr.dataset.scope === 'spa' ? 'none' : 'flex';
        });
    });
};

// --- Detector en tiempo real de cambios sin sincronizar (data.js) o sin publicar (GitHub) ---
(function initRepoAndSyncStatusWatcher() {
    let baselineDataJsMtime = 0;

    async function checkStatus() {
        const btnSync = document.getElementById('btn-sync');
        const btnPublish = document.getElementById('btn-publish');
        if (!btnSync && !btnPublish) return;

        try {
            const baseUrl = window.location.protocol === 'file:' ? 'http://localhost:3001' : window.location.origin;
            const res = await fetch(`${baseUrl}/api/repo-status?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return;
            const st = await res.json();
            if (!st || !st.success) return;

            if (!baselineDataJsMtime && st.dataJsMtime) {
                baselineDataJsMtime = st.dataJsMtime;
            } else if (st.dataJsMtime && baselineDataJsMtime && st.dataJsMtime > baselineDataJsMtime + 1500) {
                if (btnSync) {
                    btnSync.style.background = '#d97706';
                    btnSync.style.boxShadow = '0 0 0 2px rgba(245,158,11,0.45)';
                    btnSync.innerHTML = '<i class="fas fa-exclamation-triangle"></i> ¡Cambios sin sincronizar!';
                    btnSync.title = 'data.js ha cambiado en disco. Pulsa para recargar antes de guardar o publicar.';
                }
            } else if (btnSync) {
                btnSync.style.background = '#10b981';
                btnSync.style.boxShadow = 'none';
                btnSync.innerHTML = '<i class="fas fa-sync-alt"></i> Sincronizado';
                btnSync.title = 'En sintonía con data.js local';
            }

            if (btnPublish && !btnPublish.disabled) {
                if (st.needsPublish) {
                    const totalPending = (st.uncommittedCount || 0) + (st.unpushedCount || 0);
                    btnPublish.style.background = '#1f2937';
                    btnPublish.style.border = '1.5px solid #f59e0b';
                    btnPublish.innerHTML = `<i class="fab fa-github"></i> Publicar en GitHub <span style="background:#f59e0b; color:#111827; padding:1px 7px; border-radius:999px; font-size:0.72rem; font-weight:800; margin-left:4px;">Pendiente (${totalPending})</span>`;
                    btnPublish.title = `Hay cambios locales o commits pendientes de subir a GitHub (${totalPending})`;
                } else {
                    btnPublish.style.background = '#24292e';
                    btnPublish.style.border = '1px solid rgba(255,255,255,0.2)';
                    btnPublish.innerHTML = '<i class="fab fa-github"></i> Publicado en GitHub ✓';
                    btnPublish.title = 'Todo sincronizado con GitHub';
                }
            }
        } catch (e) {}
    }

    // Actualizar baseline cuando el propio admin guarda cambios
    const origFetch = window.fetch;
    window.fetch = async function (...args) {
        const resp = await origFetch.apply(this, args);
        try {
            const url = String(args[0] || '');
            if (url.includes('/api/save') || url.includes('/api/publish')) {
                setTimeout(async () => {
                    try {
                        const baseUrl = window.location.protocol === 'file:' ? 'http://localhost:3001' : window.location.origin;
                        const r = await origFetch(`${baseUrl}/api/repo-status?t=${Date.now()}`, { cache: 'no-store' });
                        const d = await r.json();
                        if (d && d.dataJsMtime) baselineDataJsMtime = d.dataJsMtime;
                        checkStatus();
                    } catch (e) {}
                }, 400);
            }
        } catch (e) {}
        return resp;
    };

    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(checkStatus, 600);
        setInterval(checkStatus, 6000);
        window.addEventListener('focus', checkStatus);
    });
})();

// --- Inicialización de Advertencias ---
document.addEventListener('DOMContentLoaded', () => {
    // Advertencia si se abre como archivo local para evitar errores de CORS
    if (window.location.protocol === 'file:') {
        console.warn('⚠️ Estás usando el protocolo file://. Las funciones de servidor (comentarios, subidas) fallarán.');
        const warning = document.createElement('div');
        warning.id = 'file-protocol-warning';
        warning.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; background: linear-gradient(to right, #e74c3c, #c0392b); color: white; text-align: center; padding: 12px; z-index: 999999; font-weight: bold; box-shadow: 0 4px 15px rgba(0,0,0,0.3); font-family: sans-serif; font-size: 0.9rem;';
        warning.innerHTML = `
            <i class="fas fa-exclamation-triangle" style="margin-right: 10px;"></i> 
            SISTEMA EN MODO LECTURA (ARCHIVO LOCAL). 
            <span style="font-weight: normal; margin-left: 10px;">
                Para gestionar comentarios y multimedia, usa: 
                <a href="http://localhost:3001/admin.html" style="color: #f1c40f; font-weight: bold; text-decoration: underline;">http://localhost:3001/admin.html</a> 
                (Ejecuta 'Abrir_Administrador.bat').
            </span>
        `;
        document.body.prepend(warning);
        document.body.style.marginTop = '45px';
    }
});
