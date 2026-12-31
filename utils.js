/**
 * Utilidades compartidas por el Visor (index.html), el Portal Spa (spa.html)
 * y el Panel de Administración (admin.html). Se carga antes que el resto de módulos.
 */
(function () {
    const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    // Convierte texto escrito por usuarios en texto seguro para insertarlo con innerHTML
    function escapeHtml(value) {
        return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, c => HTML_ENTITIES[c]);
    }

    // Minúsculas y sin tildes: "Facturación" -> "facturacion"
    function normalizeText(value) {
        return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    // Texto visible de un HTML. DOMParser no descarga imágenes ni ejecuta código, y
    // se guarda el resultado porque la búsqueda recorre todos los protocolos cada vez.
    const textCache = new Map();
    function htmlToText(html) {
        if (!html) return '';
        const key = String(html);
        if (textCache.has(key)) return textCache.get(key);
        const doc = new DOMParser().parseFromString(key, 'text/html');
        doc.querySelectorAll('style, script').forEach(el => el.remove());
        const text = (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
        textCache.set(key, text);
        return text;
    }

    const ACCENTS = { a: 'aáàäâ', e: 'eéèëê', i: 'iíìïî', o: 'oóòöô', u: 'uúùüû', n: 'nñ', c: 'cç' };

    function termToPattern(term) {
        return normalizeText(term)
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/[aeiounc]/g, c => `[${ACCENTS[c]}]`)
            .replace(/\s+/g, '\\s+');
    }

    function getSearchWords(query) {
        return normalizeText(query).split(/\s+/).filter(w => w.length > 2);
    }

    // Coincide si aparece la frase completa o, en su defecto, todas las palabras
    function matchesSearch(text, query) {
        const haystack = normalizeText(text);
        const phrase = normalizeText(query).trim().replace(/\s+/g, ' ');
        if (!phrase) return false;
        if (haystack.includes(phrase)) return true;
        const words = getSearchWords(query);
        return words.length > 1 && words.every(w => haystack.includes(w));
    }

    // Expresión para resaltar la frase o sus palabras, ignorando tildes
    function buildSearchRegex(query) {
        const phrase = String(query || '').trim();
        if (!phrase) return null;
        return new RegExp([phrase, ...getSearchWords(phrase)].map(termToPattern).join('|'), 'gi');
    }

    // Resalta sobre texto plano y devuelve HTML seguro
    function highlightText(text, query) {
        const source = String(text || '');
        const regex = buildSearchRegex(query);
        if (!regex) return escapeHtml(source);
        let out = '';
        let last = 0;
        for (const m of source.matchAll(regex)) {
            out += escapeHtml(source.slice(last, m.index)) + `<span class="highlight">${escapeHtml(m[0])}</span>`;
            last = m.index + m[0].length;
        }
        return out + escapeHtml(source.slice(last));
    }

    // Resalta dentro de un HTML tocando solo el texto visible, nunca etiquetas ni atributos
    function highlightHtml(html, query) {
        const regex = buildSearchRegex(query);
        if (!html || !regex) return html;
        const template = document.createElement('template');
        template.innerHTML = html;
        const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) {
            const parent = walker.currentNode.parentElement;
            if (!parent || !parent.closest('style, script, textarea, option, svg')) nodes.push(walker.currentNode);
        }
        nodes.forEach(node => {
            regex.lastIndex = 0;
            if (!regex.test(node.nodeValue)) return;
            const holder = document.createElement('template');
            holder.innerHTML = highlightText(node.nodeValue, query);
            node.replaceWith(holder.content);
        });
        return template.innerHTML;
    }

    Object.assign(window, { escapeHtml, normalizeText, htmlToText, matchesSearch, buildSearchRegex, highlightText, highlightHtml });
})();
