/**
 * Flujo de venta de certificados — una sola decisión por pantalla.
 *
 *   inicio → examen → (fallo) → datos → pedido → listo
 *
 * Cada curso es una página que define `window.CURSO` (precio, preguntas, textos)
 * y carga este archivo. Ver certificado-manipulacion-de-alimentos.html.
 *
 * Opciones del examen:
 *   - `sinInicio`: la página abre directo en el examen, sin la pantalla de bienvenida.
 *   - `botonContinuar`: tras responder, se avanza con el botón "Continuar" en vez de
 *     pasar solo a la siguiente pregunta.
 *   - `sinEtiquetas`: ya no cambia nada. Desde dic 2026 el formulario de datos usa etiquetas
 *     flotantes en todos los cursos: el nombre del campo va dentro de la casilla y sube al escribir.
 *   - `tituloDatos`: título del formulario de datos, en lugar del aviso "¡Aprobaste con X/Y!".
 *   - `botonIrAPagar` (con `nequiUrl`): debajo del resumen van el valor, el botón "Ir a pagar",
 *     "Pago seguro con Wompi" (sin logos de medios de pago), "Prefiero pagar por WhatsApp" y la
 *     nota de entrega (llega al correo en minutos, con los datos tal cual), en lugar de la tarjeta
 *     de Nequi en la barra fija. En ese paso "Ayuda" va discreta.
 *   - `claves` (con `botonIrAPagar`): lista de { t, d } que se ve sin desplegar nada, debajo
 *     del pago (validez, verificación, entrega); el resto de dudas va en `faq`.
 *   - `validez`: vigencia del certificado (p. ej. '1 año'); sale como fila del resumen del pedido.
 *   - `botonVerde`: los botones principales (Continuar, Intentar de nuevo) van en verde, como "Ir a pagar".
 *   - `faq` (con `nequiUrl`): lista de { q, a } que reemplaza el panel "Cómo sigue" de la
 *     pantalla de pago. `a` admite HTML (enlaces).
 *   - `pagoWhatsapp`: apaga la pasarela aunque el curso tenga `nequiUrl` (prueba de cierre por
 *     WhatsApp). Con `botonIrAPagar`, la pantalla de pago queda igual (valor, nota, claves, faq)
 *     pero el botón es "Confirmar por WhatsApp" y no hay "Ir a pagar" ni "Pago seguro con Wompi".
 *     Para volver a la pasarela basta con quitar la opción.
 *   - `certificadoBloqueado`: en la pantalla de pago (arriba del resumen) y en la final se ve
 *     una vista previa del certificado con su nombre y su documento, con el resto borroso,
 *     la marca "VISTA PREVIA" y "Se desbloquea con tu pago". En el pago va además "Aprobaste
 *     con X de Y" y el título `certListo`. Textos: `certTipo` (p. ej. 'Diploma'), `certTexto`
 *     (lo que certifica). No lleva logo ni nombre de la entidad emisora.
 *   - `examenEducativo`: examen sobrio, como una evaluación de capacitación. Una sola barra con
 *     "Pregunta X de N" y el `tema` de la pregunta (sin la barra de pasos, los puntos de colores
 *     ni la racha); al responder no hay rojo: la correcta va en verde, la suya en gris ("Tu
 *     respuesta") y debajo el recuadro "Por qué" con `por` de cada pregunta. Siempre con botón
 *     para avanzar. Al aprobar sale la pantalla "resultado" (aciertos por tema, `resultadoTexto`
 *     y el botón `botonResultado`) antes de los datos; si no aprueba, ve también sus aciertos por tema.
 *
 * Venta cruzada: en la pantalla final ("listo") se muestran otros cursos del catálogo
 * (flujo/catalogo.js, cargado antes de este archivo). El enlace lleva `?origen=<slug>`:
 * el curso de destino llena el formulario con los datos del cliente y envía `origen`
 * en sus avisos a n8n y en las notas del CRM.
 *
 * Integraciones (las mismas de las páginas anteriores):
 *   - n8n (Telegram): trackEvent()
 *   - CRM: createCrmLead() al completar los datos (y de nuevo al confirmar el pedido, si falló)
 *          y markLeadAsProposal() al confirmar el pedido
 *   - Meta: Pixel 'Lead' (con event_id compartido con la CAPI del CRM) e 'InitiateCheckout'
 *   - Pago: si el curso define `nequiUrl`, se paga con Nequi en ese link de Wompi; la
 *           pasarela confirma el pago, sin comprobante. Con `pagoEnLinea` el botón es
 *           "Pagar" (azul, con los logos de los medios) en vez de la tarjeta de Nequi, para links de Wompi que
 *           aceptan todos los medios. Si el link no trae el valor, se copia al portapapeles
 *           (con `valorEnLink` ya viene puesto). Si no hay link, o si el cliente lo prefiere,
 *           "Confirmar pedido" abre el chat con los datos y allí se coordina el pago.
 */
(function () {
    const C = window.CURSO;

    const N8N_WEBHOOK     = 'https://n8n.certitecol.com/webhook/6a03322d-f85e-46df-a0f4-fb27010a6b0c';
    const CRM_LEADS_URL   = 'https://controla-570877385695.northamerica-northeast1.run.app/api/crm/leads/publico';
    const CRM_BUSINESS_ID = 3;

    const PRECIO_TXT = C.precio.toLocaleString('es-CO');   // "25.000", sin el signo $
    const TOTAL      = C.preguntas.length;
    const MIN_OK     = Math.ceil(TOTAL * C.minAprobar);
    const IS_MOBILE  = /Android|iPhone|iPad|iPod|Opera Mini|IEMobile/i.test(navigator.userAgent);
    // El mismo logo del botón "Pagar con Nequi" del checkout anterior.
    // Se carga sin referrer: con el de la página Google a veces lo bloquea (429).
    const NEQUI_LOGO = 'https://yt3.googleusercontent.com/tBl_djxQMQ-IAxboBoNRIeKJ9hDXG8fC-M2ZEWHWCykr-P0umEveM3dbGi4Di04EHFRn7aB7=s900-c-k-c0x00ffffff-no-rj';
    const WOMPI_LOGO = 'https://public-assets.wompi.com/brand_wompi/logos/logo-primary.svg';
    // Link de la pasarela; vacío si no hay o si el curso está en la prueba de pago por WhatsApp
    const PAGO_URL = C.pagoWhatsapp ? '' : (C.nequiUrl || '');
    // Botón azul "Pagar" (Nequi, PSE o tarjeta en Wompi) en lugar de la tarjeta de Nequi
    const EN_LINEA = !!(PAGO_URL && C.pagoEnLinea);
    // Medios que acepta el comercio en Wompi: Nequi, PSE, Transferencia Bancolombia y tarjetas
    const LOGOS_PAGO = `
                    <span class="pay-logos" role="img" aria-label="Nequi, PSE, Bancolombia, Visa y Mastercard">
                        <span class="nequi"><img src="${NEQUI_LOGO}" alt="" width="18" height="18" referrerpolicy="no-referrer" onerror="this.remove()">Nequi</span>
                        <span class="pse">PSE</span>
                        <span class="bancolombia">Bancolombia</span>
                        <span class="visa">VISA</span>
                        <span><svg viewBox="0 0 30 18" width="24" height="15" aria-hidden="true"><circle cx="10" cy="9" r="8" fill="#EB001B"/><circle cx="20" cy="9" r="8" fill="#F79E1B"/><path d="M15 2.8a8 8 0 0 1 0 12.4a8 8 0 0 1 0-12.4z" fill="#FF5F00"/></svg></span>
                    </span>`;
    // Debajo de ese botón: los medios que acepta Wompi y el respaldo de Bancolombia
    const PAGO_SEGURO = `
                <div class="pay-trust">
                    ${LOGOS_PAGO}
                    <span class="pay-secure"><i class="fas fa-shield-halved"></i> Pago seguro con Wompi, de Bancolombia</span>
                </div>`;

    // Examen sobrio con el porqué de cada respuesta y pantalla de resultado
    const EDU = !!C.examenEducativo;
    // Sin el botón, el "Por qué" no alcanzaría a leerse
    const CONTINUAR = !!(C.botonContinuar || EDU);

    // Paso de la barra de progreso y a dónde lleva "Atrás"
    const PASO  = { inicio: 0, examen: 1, fallo: 1, resultado: 1, datos: 2, pedido: 3, listo: 4 };
    const ATRAS = { pedido: 'datos' };
    const NOMBRE_PASO = ['', 'Examen', 'Tus datos', PAGO_URL ? 'Pago' : 'Confirmar', 'Listo'];

    // Etiquetas cortas: el tipo de documento va en la misma fila del número
    const DOCS = {
        CC:  'CC',
        TI:  'TI',
        CE:  'CE',
        PPT: 'PPT',
        PAS: 'Pasaporte'
    };

    // ════════════════ Estado ════════════════
    function initialState() {
        return {
            screen: 'inicio',
            quiz: { idx: 0, score: 0, res: [] },   // res: aciertos por pregunta (true/false)
            user: { type: 'CC', num: '', name: '', phone: '', email: '' },
            consent: null,
            leadCreated: false,
            leadId: null,
            leadProposed: false,
            leadEventId: null,
            pedido: false,     // true al confirmar el pedido o empezar a pagar
            metodo: null,      // 'Nequi' | 'WhatsApp'
            origen: null       // slug del curso que lo recomendó (venta cruzada)
        };
    }

    let S = loadState();

    function loadState() {
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(C.storageKey)); } catch (e) {}
        if (!saved) saved = migrateLegacy();
        const s = Object.assign(initialState(), saved || {});
        s.user = Object.assign(initialState().user, s.user || {});
        // Antes los datos se pedían en dos pantallas (nombre y contacto)
        if (s.screen === 'nombre' || s.screen === 'contacto') s.screen = 'datos';
        // Pedidos confirmados antes de que existiera el pago con Nequi
        if (s.pedido && !s.metodo) s.metodo = 'WhatsApp';
        // Pantallas de pago de versiones anteriores (PSE, transferencia, comprobante)
        if (s.screen === 'comprobante' && PAGO_URL && s.metodo === 'Nequi') s.screen = 'listo';
        if (s.screen === 'pago' || s.screen === 'transferencia' || s.screen === 'comprobante') s.screen = 'pedido';
        if (s.screen === 'resultado' && !EDU) s.screen = 'datos';
        if (!(s.screen in PASO)) s.screen = 'inicio';
        llegaRecomendado(s, !saved);
        return s;
    }

    // Llega desde "Otros diplomados" de otro curso (?origen=slug): ya conocemos sus
    // datos, así que el formulario aparece lleno. Solo si este curso no tenía avance.
    function llegaRecomendado(s, nuevo) {
        const origen = new URLSearchParams(window.location.search).get('origen');
        if (!origen || origen === C.slug) return;
        if (!s.origen) s.origen = origen.slice(0, 40);
        if (!nuevo || !window.CERTITEC_CLIENTE_KEY) return;
        let cli = null;
        try { cli = JSON.parse(localStorage.getItem(window.CERTITEC_CLIENTE_KEY)); } catch (e) {}
        if (!cli || typeof cli !== 'object') return;
        ['type', 'num', 'name', 'phone', 'email'].forEach(k => {
            if (typeof cli[k] === 'string' && cli[k]) s.user[k] = cli[k];
        });
        if (!(s.user.type in DOCS)) s.user.type = 'CC';
    }

    function nombreCurso(slug) {
        const c = (window.CERTITEC_CATALOGO || []).find(x => x.slug === slug);
        return c ? c.nombre : slug;
    }

    // Visitantes que iban a mitad del proceso en la versión anterior de la página:
    // conservamos su avance y su lead (para no duplicarlo en el CRM ni en Meta).
    function migrateLegacy() {
        if (!C.legacyStorageKey) return null;
        let old = null;
        try { old = JSON.parse(localStorage.getItem(C.legacyStorageKey)); } catch (e) {}
        if (!old || typeof old !== 'object') return null;

        const u = old.userData || {};
        const s = initialState();
        s.user = { type: u.type || 'CC', num: u.num || '', name: u.name || '', phone: u.phone || '', email: u.email || '' };
        s.consent = old.consent || null;
        s.leadCreated = !!old.leadCreated;
        s.leadId = old.leadId || null;
        s.leadProposed = !!old.leadProposed;
        s.leadEventId = old.leadEventId || null;
        s.pedido = !!old.psePago;
        s.quiz = { idx: C.preguntas.length, score: (old.quiz && old.quiz.score) || 0 };

        if (old.view === 'view-checkout' && u.name && u.email) {
            s.screen = old.psePago === 'comprobante_enviado' ? 'listo' : 'pedido';
        } else if (old.view === 'view-registration') {
            s.screen = 'datos';
        } else {
            return null;   // examen a medias o no aprobado: empieza de cero
        }
        try {
            localStorage.setItem(C.storageKey, JSON.stringify(s));
            localStorage.removeItem(C.legacyStorageKey);
        } catch (e) {}
        return s;
    }

    function save() {
        try { localStorage.setItem(C.storageKey, JSON.stringify(S)); } catch (e) {}
    }

    // ════════════════ Utilidades ════════════════
    const $ = id => document.getElementById(id);

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    // El nombre va tal cual al certificado: "laura GÓMEZ" → "Laura Gómez"
    function toTitleCase(value) {
        return String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-CO')
            .replace(/(^|[\s-])(\p{L})/gu, (m, sep, ch) => sep + ch.toLocaleUpperCase('es-CO'));
    }

    function firstName() { return (S.user.name || '').split(' ')[0]; }
    function docIsNumeric(type) { return type === 'CC' || type === 'TI'; }

    function fbqSafe() { try { if (window.fbq) window.fbq.apply(null, arguments); } catch (e) {} }

    function legacyCopy(text) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        ta.remove();
        return ok;
    }

    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text).then(() => true, () => legacyCopy(text));
        }
        return Promise.resolve(legacyCopy(text));
    }

    function openWhatsApp(phone, msg) {
        const text = encodeURIComponent(msg);
        // En móvil el deep link abre el chat directo; en escritorio wa.me en otra pestaña
        if (IS_MOBILE) window.location.href = 'whatsapp://send?phone=' + phone + '&text=' + text;
        else window.open('https://wa.me/' + phone + '?text=' + text, '_blank');
    }

    // ════════════════ Tracking (n8n) ════════════════
    function trackEvent(evento, extra) {
        const payload = Object.assign({
            evento: evento,
            pagina: C.pagina,
            version: 'flujo-v2',
            fecha: new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' }),
            usuario: S.user
        }, S.origen ? { origen: S.origen } : {}, extra || {});
        // text/plain evita el preflight de CORS
        fetch(N8N_WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(payload), keepalive: true }).catch(() => {});
    }

    // ════════════════ Meta (Pixel + datos para la CAPI) ════════════════
    function getCookie(name) {
        const m = document.cookie.match('(^|;)\\s*' + name + '\\s*=\\s*([^;]+)');
        return m ? decodeURIComponent(m.pop()) : '';
    }
    function getFbc() {
        const cookie = getCookie('_fbc');
        if (cookie) return cookie;
        const fbclid = new URLSearchParams(window.location.search).get('fbclid');
        return fbclid ? 'fb.1.' + Date.now() + '.' + fbclid : '';
    }
    // event_id compartido entre el Pixel y la CAPI para que Meta deduplique el 'Lead'
    function getLeadEventId() {
        if (!S.leadEventId) {
            S.leadEventId = 'lead-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
            save();
        }
        return S.leadEventId;
    }

    // ════════════════ CRM ════════════════
    let crmLead = null;   // POST en curso

    // Crea el lead una sola vez; si el intento anterior falló, lo reintenta.
    // Devuelve una promesa que se resuelve cuando el CRM responde (bien o mal),
    // para que el pedido por WhatsApp pueda esperarla.
    function createCrmLead() {
        if (S.leadCreated) return Promise.resolve();
        if (crmLead) return crmLead;
        const u = S.user;
        crmLead = fetch(CRM_LEADS_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            keepalive: true,
            body: JSON.stringify({
                business_id: CRM_BUSINESS_ID,
                servicio: C.slug,
                nombre: u.name,
                tipo_documento: u.type,
                numero_documento: u.num,
                empresa: '',
                telefono: u.phone || '',
                email: u.email,
                origen: 'WEB',
                valor_estimado: C.precio,
                notas: C.producto + ' | Examen aprobado | Flujo v2' +
                       (S.consent ? ' | Autorizó tratamiento de datos (Ley 1581) ' + S.consent.fecha : '') +
                       (S.origen ? ' | Venta cruzada desde ' + nombreCurso(S.origen) : ''),
                fbc: getFbc(),
                fbp: getCookie('_fbp'),
                event_id: getLeadEventId()
            })
        })
        .then(res => res.ok ? res.json() : Promise.reject(new Error('HTTP ' + res.status)))
        .then(data => {
            S.leadCreated = true;
            const leadId = data?.id ?? data?.lead_id ?? data?.data?.id ?? data?.lead?.id ?? null;
            if (leadId) S.leadId = leadId;
            save();
            // Si ya confirmó el pedido mientras el CRM respondía, avanzamos el lead ahora
            if (S.pedido) markLeadAsProposal();
        })
        .catch(err => trackEvent('crm_lead_error', { detalle: String((err && err.message) || err) }))
        .finally(() => { crmLead = null; });
        return crmLead;
    }

    function markLeadAsProposal() {
        if (S.leadProposed || !S.leadId) return;
        S.leadProposed = true;
        save();
        fetch(CRM_LEADS_URL + '/' + S.leadId, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ business_id: CRM_BUSINESS_ID, estado: 'PROPUESTA' }),
            keepalive: true
        }).catch(() => { S.leadProposed = false; save(); });
    }

    // ════════════════ Navegación ════════════════
    // Pantallas con "Atrás" crean una entrada en el historial: el botón atrás de
    // Android vuelve al paso anterior en vez de sacar al usuario de la página.
    function go(screen, push) {
        if (S.screen === screen) return render();
        S.screen = screen;
        save();
        if (ATRAS[screen] && push !== false) history.pushState({ screen: screen }, '');
        render();
    }

    function back() {
        const prev = ATRAS[S.screen];
        if (!prev) return;
        if (history.state && history.state.screen === S.screen) history.back();
        else go(prev, false);
    }

    window.addEventListener('popstate', () => {
        const prev = ATRAS[S.screen];
        if (prev) { S.screen = prev; save(); render(); }
    });

    // ════════════════ Vistas ════════════════
    function botonesPago() {
        return `
                ${EN_LINEA ? `
                <button class="btn btn-online" onclick="F.pagarNequi()">Pagar</button>
                ${PAGO_SEGURO}` : `
                <button class="btn-nequi" onclick="F.pagarNequi()">
                    <span class="badge-rec">Recomendado</span>
                    <img src="${NEQUI_LOGO}" alt="Nequi" width="40" height="40" referrerpolicy="no-referrer" onerror="this.remove()">
                    <span class="btn-nequi-txt"><b>Pagar con Nequi en línea — ${PRECIO_TXT}</b><span>Aprobación inmediata</span></span>
                    <i class="fas fa-arrow-right"></i>
                </button>`}
                <button class="btn-link" onclick="F.confirmar()">Prefiero pagar por WhatsApp</button>`;
    }

    // Pantalla de pago con pasarela (`botonIrAPagar` con link de Wompi), dic 2026: un solo
    // resumen y una sola acción, para que nada distraiga del pago. Se conserva lo pedido:
    // el pago justo debajo del resumen, "Pago seguro con Wompi" bajo el botón, "Prefiero
    // pagar por WhatsApp" a la vista y las claves y preguntas debajo. El link de Wompi pide
    // el número de documento (así se asigna el pago): al tocar "Ir a pagar" se copia.
    function pedidoPasarela() {
        return `
            <section class="screen">
                <button class="back" onclick="F.back()"><i class="fas fa-arrow-left"></i> Atrás</button>
                <p class="kicker">Último paso</p>
                <h1 class="h2">Confirma tu pedido</h1>
                <div class="orden">
                    <div class="orden-prod">
                        <span class="orden-ico"><i class="fas fa-award"></i></span>
                        <div><b>${C.producto}</b><span>${C.validez ? 'Vigencia ' + C.validez + ' · ' : ''}Llega a tu correo en PDF</span></div>
                    </div>
                    <dl class="orden-datos">
                        <div><dt>A nombre de</dt><dd>${esc(S.user.name)}</dd></div>
                        <div><dt>Documento</dt><dd>${esc((S.user.type + ' ' + S.user.num).trim())}<small>Wompi te lo pedirá: lo copiamos por ti</small></dd></div>
                        <div><dt>Envío a</dt><dd><span>${esc(S.user.email)}</span><button class="link" onclick="F.back()">Cambiar</button></dd></div>
                    </dl>
                    <div class="orden-total"><span>Total</span><b>${PRECIO_TXT} <small>COP</small></b></div>
                </div>
                <button class="btn btn-pagar" onclick="F.pagarNequi()">Ir a pagar <i class="fas fa-arrow-right"></i></button>
                <p class="pago-wompi"><i class="fas fa-lock"></i> Pago seguro con <img src="${WOMPI_LOGO}" alt="Wompi" width="59" height="14" onerror="this.replaceWith('Wompi')"></p>
                <button class="btn-link pago-wa" onclick="F.confirmar()"><i class="fab fa-whatsapp"></i> Prefiero pagar por WhatsApp</button>
                ${C.claves ? `
                <ul class="garantias">${C.claves.map(k => `
                    <li><i class="fas fa-circle-check"></i><span><b>${k.t}</b>${k.d ? `<span>${k.d}</span>` : ''}</span></li>`).join('')}
                </ul>` : ''}
                ${C.faq ? `
                <div class="how faq">
                    <p class="how-title">Preguntas frecuentes</p>
                    ${C.faq.map(f => `
                    <details><summary>${f.q}</summary><p>${f.a}</p></details>`).join('')}
                </div>` : ''}
                <button class="btn-link reset-link discreto" onclick="F.reset()">Iniciar un nuevo proceso</button>
            </section>`;
    }

    // Pasos del pedido cuando el pago se coordina por WhatsApp
    function comoSigueWhatsApp() {
        return `
                <div class="how">
                    <p class="how-title">Cómo sigue</p>
                    <ol>
                        <li><span class="how-n">1</span><div><b>Confirma tu pedido</b><span>Se abre WhatsApp con tus datos listos para enviar</span></div></li>
                        <li><span class="how-n">2</span><div><b>Realiza el pago</b><span>Por el chat te damos las opciones de pago</span></div></li>
                        <li><span class="how-n">3</span><div><b>Envía tu comprobante</b><span>Y te llega ${C.entrega} en PDF a tu correo</span></div></li>
                    </ol>
                </div>`;
    }

    // Certificado bloqueado (`certificadoBloqueado`): su nombre y su documento se leen
    // tal cual saldrán; el texto del curso y la firma van borrosos, con la marca
    // "VISTA PREVIA" y el candado, para que la captura no sirva como certificado.
    // Sin logo ni nombre de la entidad emisora, a pedido del usuario.
    function certBloqueado() {
        const doc = (S.user.type + ' ' + S.user.num).trim();
        return `
                <div class="cert-bloq" role="img" aria-label="Vista previa de tu ${(C.certTipo || 'Certificado').toLowerCase()} a nombre de ${esc(S.user.name)}, bloqueada hasta el pago">
                    <div class="cb-papel" aria-hidden="true">
                        <p class="cb-tipo">${C.certTipo || 'Certificado'}</p>
                        <p class="cb-kicker">Certifica que</p>
                        <p class="cb-nombre">${esc(S.user.name)}</p>
                        <p class="cb-doc">Documento: ${esc(doc)}</p>
                        <div class="cb-borroso">
                            <p class="cb-texto">${C.certTexto || ''}</p>
                            <div class="cb-firma"><span class="cb-sello"><i class="fas fa-award"></i></span><span class="cb-linea"></span></div>
                        </div>
                        <span class="cb-marca">Vista previa</span>
                    </div>
                    <p class="cb-candado"><i class="fas fa-lock"></i> Se desbloquea con tu pago</p>
                </div>`;
    }

    // Aciertos por tema (`tema` de cada pregunta), en el orden en que aparecen
    function porTema() {
        const res = S.quiz.res || [];
        const temas = [];
        C.preguntas.forEach((q, k) => {
            if (!q.tema) return;
            let t = temas.find(x => x.tema === q.tema);
            if (!t) temas.push(t = { tema: q.tema, ok: 0, total: 0 });
            t.total++;
            if (res[k]) t.ok++;
        });
        if (!temas.length) return '';
        return `
                <ul class="temas">${temas.map(t => `
                    <li><span>${t.tema}</span><b class="${t.ok === t.total ? 'ok' : ''}">${t.ok} de ${t.total}</b></li>`).join('')}
                </ul>`;
    }

    // "Otros diplomados que te pueden interesar" (pantalla final)
    function recomendados() {
        if (!window.certitecRecomendados) return '';
        const lista = window.certitecRecomendados(C.slug, 3);
        if (!lista.length) return '';
        return `
                <div class="recos">
                    <p class="recos-title">Otros diplomados que te pueden interesar</p>
                    <p class="recos-sub">Examen gratis, pagas solo si apruebas. Tus datos ya quedan listos.</p>
                    <div class="reco-list">${lista.map(c => `
                        <a class="reco" href="${c.url}?origen=${encodeURIComponent(C.slug)}">
                            <img src="${c.img}" alt="" width="64" height="64" loading="lazy">
                            <span class="reco-txt"><b>${c.nombre}</b><span>${c.gancho}</span></span>
                            <span class="reco-cta">Ver <i class="fas fa-chevron-right"></i></span>
                        </a>`).join('')}
                    </div>
                </div>`;
    }

    const VIEWS = {
        inicio: () => `
            <section class="screen">
                ${C.portada ? `
                <figure class="hero">
                    <img src="${C.portada.src}" alt="${C.portada.alt}" width="1100" height="619" fetchpriority="high">
                    <figcaption class="hero-tag"><i class="fas fa-shield-halved"></i> ${C.aval}</figcaption>
                </figure>` : `
                <span class="pill"><i class="fas fa-shield-halved"></i> ${C.aval}</span>`}
                <h1 class="h1">Tu certificado de <span>${C.titulo || C.nombre}</span>, hoy mismo</h1>
                <p class="lead">Todo desde tu celular, sin filas ni papeleo.</p>
                <div class="how">
                    <p class="how-title">Así de fácil</p>
                    <ol>
                        <li><span class="how-n">1</span><div><b>Presenta el examen gratis</b><span>${TOTAL} preguntas · ${C.minutos} minutos · sin registrarte</span></div></li>
                        <li><span class="how-n">2</span><div><b>Pagas solo si apruebas</b><span>${PRECIO_TXT} · ${EN_LINEA ? 'pagas en línea con Nequi, PSE o tarjeta' : PAGO_URL ? 'pagas con Nequi en línea' : 'coordinamos el pago por WhatsApp'}</span></div></li>
                        <li><span class="how-n">3</span><div><b>Recibe ${C.entrega}</b><span>En PDF, en tu correo el mismo día</span></div></li>
                    </ol>
                </div>
            </section>
            <div class="actions">
                <button class="btn btn-primary" onclick="F.startExam()">Empezar examen gratis <i class="fas fa-arrow-right"></i></button>
                <p class="fine"><i class="fas fa-shield-halved"></i> Certificado verificable en línea · <a href="../verificacion.html" target="_blank">Verificar uno</a></p>
            </div>`,

        examen: () => {
            const q = C.preguntas[S.quiz.idx];
            const res = S.quiz.res || [];
            let racha = 0;
            for (let k = res.length - 1; k >= 0 && res[k]; k--) racha++;
            return `
            <section class="screen">
                ${EDU ? `
                <div class="q-head">
                    <p class="q-count">Pregunta ${S.quiz.idx + 1} de ${TOTAL}</p>
                    ${q.tema ? `<span class="q-tema">${q.tema}</span>` : ''}
                </div>
                <div class="q-bar" aria-hidden="true"><i id="q-bar" style="width:${Math.max(S.quiz.idx / TOTAL * 100, 3)}%"></i></div>` : `
                <div class="q-head">
                    <p class="q-count">Pregunta ${S.quiz.idx + 1} de ${TOTAL}</p>
                    ${racha >= 2 ? `<span class="q-streak"><i class="fas fa-fire"></i> ${racha} seguidas</span>` : ''}
                </div>
                <div class="q-dots" aria-hidden="true">${C.preguntas.map((_, k) =>
                    `<i class="${k < res.length ? (res[k] ? 'ok' : 'bad') : k === S.quiz.idx ? 'now' : ''}"></i>`).join('')}</div>`}
                <h2 class="q-title">${q.q}</h2>
                ${q.svg ? `<div class="q-figure">${q.svg}</div>` : ''}
                <div class="options" id="options">
                    ${q.options.map((o, i) => `
                        <button class="opt" onclick="F.answer(${i})"><span class="opt-key">${String.fromCharCode(65 + i)}</span><span>${o}</span></button>`).join('')}
                </div>
                <div id="q-feedback" class="q-feedback" role="status" hidden></div>
            </section>
            ${CONTINUAR ? `
            <div class="actions" id="q-next" hidden>
                <button class="btn ${EDU ? 'btn-navy' : 'btn-primary'}" onclick="F.continuar()">${S.quiz.idx + 1 < TOTAL ? (EDU ? 'Siguiente pregunta' : 'Continuar') : 'Ver resultado'} <i class="fas fa-arrow-right"></i></button>
            </div>` : ''}`;
        },

        // Solo con `examenEducativo`: el logro antes de pedir los datos
        resultado: () => `
            <section class="screen center">
                <div class="result-icon edu"><i class="fas fa-award"></i></div>
                <h1 class="h2">Aprobaste la evaluación</h1>
                <p class="lead">${S.quiz.score} de ${TOTAL} respuestas correctas</p>
                ${porTema()}
                <p class="sub">${C.resultadoTexto || 'Solo falta registrar tus datos para emitir ' + C.entrega + '.'}</p>
            </section>
            <div class="actions">
                <button class="btn btn-primary" onclick="F.emitir()">${C.botonResultado || 'Continuar'} <i class="fas fa-arrow-right"></i></button>
            </div>`,

        fallo: () => `
            <section class="screen center">
                <div class="result-icon warn"><i class="fas fa-rotate-right"></i></div>
                <h1 class="h2">¡Casi lo logras!</h1>
                <p class="lead">Obtuviste <b>${S.quiz.score} de ${TOTAL}</b>. Necesitas ${MIN_OK} para aprobar. Puedes intentarlo otra vez, es gratis.</p>
                ${EDU ? porTema() : ''}
            </section>
            <div class="actions">
                <button class="btn btn-primary" onclick="F.retry()"><i class="fas fa-rotate-right"></i> Intentar de nuevo</button>
            </div>`,

        datos: () => `
            <section class="screen">
                ${C.tituloDatos ? `
                <h1 class="h2">${C.tituloDatos}</h1>
                <p class="sub">Los usamos para emitir ${C.entrega}.</p>` : `
                <div class="success-banner">
                    <i class="fas fa-circle-check"></i>
                    <div><b>¡Aprobaste con ${S.quiz.score}/${TOTAL}!</b><span>Completa tus datos para emitir ${C.entrega}</span></div>
                </div>`}
                <form id="f-datos" class="form" novalidate onsubmit="F.submitDatos(event)" onkeydown="F.onFormKey(event)">
                    <div class="grupo" role="group" aria-labelledby="g-cert">
                        <p class="grupo-t" id="g-cert"><i class="fas fa-id-card"></i> Datos del certificado</p>
                        <div class="fl" data-campo="name">
                            <input id="in-name" class="fl-input" placeholder=" " required autocomplete="name" autocapitalize="words"
                                   enterkeyhint="next" aria-describedby="hint-name" value="${esc(S.user.name)}"
                                   oninput="F.onName(this)" onblur="F.onNameBlur(this)">
                            <label class="fl-label" for="in-name">Nombre completo</label>
                        </div>
                        <p class="hint" id="hint-name">${HINT.name()}</p>
                        <div class="doc-row">
                            <div class="fl fl-select${S.user.type === 'PAS' ? ' wide' : ''}">
                                <select id="in-doctype" class="fl-input" onchange="F.onDocType(this)">
                                    ${Object.keys(DOCS).map(k => `<option value="${k}" ${S.user.type === k ? 'selected' : ''}>${DOCS[k]}</option>`).join('')}
                                </select>
                                <label class="fl-label" for="in-doctype">Tipo</label>
                            </div>
                            <div class="fl" data-campo="doc">
                                <input id="in-doc" class="fl-input" placeholder=" " required autocomplete="off" autocorrect="off" maxlength="20"
                                       enterkeyhint="next" aria-describedby="hint-doc" value="${esc(S.user.num)}"
                                       oninput="F.onDoc(this)" onblur="F.validar('doc', true)">
                                <label class="fl-label" for="in-doc">Número de documento</label>
                            </div>
                        </div>
                        <p class="hint" id="hint-doc">${HINT.doc()}</p>
                    </div>
                    <div class="grupo" role="group" aria-labelledby="g-envio">
                        <p class="grupo-t" id="g-envio"><i class="fas fa-paper-plane"></i> Dónde lo recibes</p>
                        <div class="fl" data-campo="email">
                            <input id="in-email" class="fl-input" type="email" placeholder=" " required autocomplete="email" inputmode="email"
                                   autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" aria-describedby="hint-email"
                                   value="${esc(S.user.email)}" oninput="F.onEmailInput()" onblur="F.onEmailBlur()">
                            <label class="fl-label" for="in-email">Correo electrónico</label>
                        </div>
                        <div id="email-dominios" class="dominios" hidden></div>
                        <button type="button" id="email-suggest" class="email-suggest" hidden onclick="F.applyEmail()"></button>
                        <p class="hint" id="hint-email">${HINT.email()}</p>
                        <div class="fl fl-tel" data-campo="phone">
                            <input id="in-phone" class="fl-input" type="tel" placeholder=" " required inputmode="numeric" autocomplete="tel-national"
                                   enterkeyhint="done" aria-describedby="hint-phone" value="${esc(formatoCelular(S.user.phone))}"
                                   oninput="F.onPhone(this)" onblur="F.validar('phone', true)">
                            <label class="fl-label" for="in-phone">Celular con WhatsApp</label>
                            <span class="fl-prefix" aria-hidden="true">+57</span>
                        </div>
                        <p class="hint" id="hint-phone">${HINT.phone()}</p>
                    </div>
                    <label class="consent" id="consent-box">
                        <input id="in-consent" type="checkbox" required ${S.consent ? 'checked' : ''} onchange="F.validar('consent')">
                        <span>Autorizo el tratamiento de mis datos para emitir mi certificado y contactarme sobre este proceso (Ley 1581 de 2012).</span>
                    </label>
                    <p class="hint fl-error-txt" id="hint-consent" hidden></p>
                    <details class="privacy">
                        <summary>Ver aviso de privacidad</summary>
                        <div>
                            <p><b>Responsable:</b> Alianza Capacitarte, a través de la plataforma CertiTec.</p>
                            <p><b>Datos:</b> tipo y número de documento, nombre, celular y correo.</p>
                            <p><b>Para qué:</b> emitir tu certificado y enviarlo a tu correo, permitir verificar su autenticidad con tu documento, gestionar el pago, contactarte sobre este proceso y medir nuestras campañas.</p>
                            <p><b>Tus derechos:</b> conocer, actualizar, rectificar y pedir la supresión de tus datos, y revocar esta autorización, salvo deber legal de conservarlos.</p>
                            <p><b>Canal de atención:</b> WhatsApp 310 794 1580.</p>
                        </div>
                    </details>
                </form>
            </section>
            <div class="actions">
                <button class="btn btn-primary" type="submit" form="f-datos">Continuar <i class="fas fa-arrow-right"></i></button>
                <p class="fine"><i class="fas fa-lock"></i> Tus datos están protegidos</p>
            </div>`,

        // Con `certificadoBloqueado` el nombre y el documento se ven en el certificado,
        // así que el resumen deja solo la validez y el correo
        pedido: () => C.botonIrAPagar && PAGO_URL && !C.certificadoBloqueado ? pedidoPasarela() : `
            <section class="screen">
                <button class="back" onclick="F.back()"><i class="fas fa-arrow-left"></i> Atrás</button>
                ${C.certificadoBloqueado ? `
                ${S.quiz.score >= MIN_OK ? `<p class="aprobado"><i class="fas fa-circle-check"></i> Aprobaste con ${S.quiz.score} de ${TOTAL}</p>` : ''}
                <h1 class="h2">${C.certListo || 'Tu certificado ya está listo'}</h1>
                <p class="sub">Revisa tu nombre y tu documento: así saldrán.</p>
                ${certBloqueado()}` : `
                <h1 class="h2">Confirma tu pedido</h1>
                <p class="sub">Revisa que tus datos estén bien: así saldrán en ${C.entrega}.</p>`}
                <div class="summary">
                    ${C.certificadoBloqueado ? '' : `<div class="row"><span>Producto</span><span class="row-val"><b>${C.producto}</b></span></div>`}
                    ${C.validez ? `<div class="row"><span>Validez</span><span class="row-val"><b>${C.validez}</b></span></div>` : ''}
                    ${C.certificadoBloqueado ? '' : `
                    <div class="row"><span>A nombre de</span><span class="row-val"><b>${esc(S.user.name)}</b></span></div>
                    <div class="row"><span>Documento</span><span class="row-val"><b>${esc(S.user.type + ' ' + S.user.num)}</b></span></div>`}
                    <div class="row">
                        <span>Envío a</span>
                        <span class="row-val"><b>${esc(S.user.email)}</b><button class="link" onclick="F.back()">Cambiar</button></span>
                    </div>
                    ${C.botonIrAPagar ? '' : `<div class="row total"><span>Total</span><span class="price">${PRECIO_TXT} <small>COP</small></span></div>`}
                </div>
                ${PAGO_URL || C.botonIrAPagar ? `
                ${C.botonIrAPagar ? `
                <div class="pago-bajo-precio">${PAGO_URL ? `
                    <div class="barra-pagar">
                        <div class="barra-total"><span>1 producto</span><b>${PRECIO_TXT} <small>COP</small></b></div>
                        <button class="btn-ir-pagar" onclick="F.pagarNequi()">Ir a pagar</button>
                    </div>
                    <p class="pago-wompi">Pago seguro con <img src="${WOMPI_LOGO}" alt="Wompi" width="59" height="14" onerror="this.replaceWith('Wompi')"></p>
                    <button class="btn-link pago-wa" onclick="F.confirmar()"><i class="fab fa-whatsapp"></i> Prefiero pagar por WhatsApp</button>
                    <p class="pago-nota"><i class="fas fa-envelope-circle-check"></i><span>Recibes ${C.entrega} en <b>${esc(S.user.email)}</b> a los pocos minutos de aprobado el pago. Tus datos saldrán tal cual los ves arriba.</span></p>` : `
                    <div class="barra-pagar solo-precio">
                        <span class="barra-label">Total</span>
                        <div class="barra-total"><b>${PRECIO_TXT} <small>COP</small></b></div>
                    </div>
                    <button class="btn btn-wa" onclick="F.confirmar()"><i class="fab fa-whatsapp"></i> Confirmar por WhatsApp</button>
                    <p class="pago-nota"><i class="fas fa-envelope-circle-check"></i><span>Se abre WhatsApp con tus datos listos para enviar. Allí te damos las opciones de pago y, con tu comprobante, te enviamos ${C.entrega} a <b>${esc(S.user.email)}</b>. Tus datos saldrán tal cual los ves arriba.</span></p>`}
                </div>
                ${C.claves ? `
                <ul class="claves">${C.claves.map(k => `
                    <li><i class="fas fa-circle-check"></i><span><b>${k.t}</b>${k.d}</span></li>`).join('')}
                </ul>` : ''}` : ''}
                ${C.faq ? `
                <div class="how faq">
                    <p class="how-title">Preguntas frecuentes</p>
                    ${C.faq.map(f => `
                    <details><summary>${f.q}</summary><p>${f.a}</p></details>`).join('')}
                </div>` : PAGO_URL ? `
                <div class="how">
                    <p class="how-title">Cómo sigue</p>
                    <ol>
                        <li><span class="how-n">1</span><div><b>${EN_LINEA ? 'Paga en línea' : 'Paga con Nequi'}</b><span>${EN_LINEA ? 'Con Nequi, PSE o tarjeta en la página segura de Wompi' : 'Se abre la página de pago segura de Wompi'}</span></div></li>
                        <li><span class="how-n">2</span><div><b>Recibe ${C.entrega}</b><span>En PDF, en tu correo, apenas se apruebe tu pago</span></div></li>
                    </ol>
                </div>` : comoSigueWhatsApp()}
                ${C.valorEnLink || !PAGO_URL ? '' : `
                <p class="note"><i class="fas fa-circle-info"></i><span>Al tocar el botón copiamos el valor <b>${PRECIO_TXT}</b>: pégalo en «¿Cuánto vas a pagar?» y elige ${EN_LINEA ? 'cómo quieres pagar' : '<b>Nequi</b>'}.</span></p>`}
                <button class="btn-link reset-link" onclick="F.reset()">Iniciar un nuevo proceso</button>
            </section>
            ${C.botonIrAPagar ? '' : `<div class="actions">${botonesPago()}</div>`}` : `
                ${comoSigueWhatsApp()}
            </section>
            <div class="actions">
                <button class="btn btn-wa" onclick="F.confirmar()"><i class="fab fa-whatsapp"></i> Confirmar pedido</button>
                <button class="btn-link" onclick="F.reset()">Iniciar un nuevo proceso</button>
            </div>`}`,

        // Con la pasarela apagada (`pagoWhatsapp`), quien había empezado a pagar en Wompi
        // ve la pantalla de WhatsApp
        listo: () => S.metodo === 'Nequi' && PAGO_URL ? `
            <section class="screen center">
                <div class="result-icon ok"><i class="fas fa-check"></i></div>
                <h1 class="h2">¡Ya casi, ${esc(firstName())}!</h1>
                <p class="lead">Completa tu pago ${EN_LINEA ? '' : 'con Nequi '}en la página de Wompi. Apenas se apruebe, te enviamos ${C.entrega} en PDF a <b>${esc(S.user.email)}</b>.</p>
                ${C.certificadoBloqueado ? certBloqueado() : ''}
                <p class="note"><i class="fas fa-circle-info"></i><span>¿Se cerró la página de pago? Ábrela de nuevo con el botón de abajo. El valor a pagar es <b>${PRECIO_TXT}</b>.${C.botonIrAPagar && C.valorEnLink && S.user.num ? ` Donde Wompi pida tu número de identificación escribe <b>${esc(S.user.num)}</b>.` : ''}</span></p>
                ${recomendados()}
            </section>
            <div class="actions">
                <button class="btn btn-outline ${EN_LINEA ? 'online' : 'nequi'}" onclick="F.pagarNequi()"><i class="fas fa-rotate-right"></i> Abrir el pago ${EN_LINEA ? '' : 'con Nequi '}otra vez</button>
                <button class="btn-link" onclick="F.reset()">Hacer otro certificado</button>
            </div>` : `
            <section class="screen center">
                <div class="result-icon ok"><i class="fas fa-check"></i></div>
                <h1 class="h2">¡Pedido confirmado, ${esc(firstName())}!</h1>
                <p class="lead">Envía el mensaje que te dejamos listo en WhatsApp. Allí te damos las opciones de pago y, cuando nos mandes tu comprobante, te enviamos ${C.entrega} en PDF a <b>${esc(S.user.email)}</b>.</p>
                ${C.certificadoBloqueado ? certBloqueado() : ''}
                <div class="info-card">
                    <i class="fab fa-whatsapp"></i>
                    <span>¿No se abrió WhatsApp o no alcanzaste a enviar el mensaje? Toca el botón para abrirlo de nuevo.</span>
                </div>
                ${recomendados()}
            </section>
            <div class="actions">
                <button class="btn btn-outline" onclick="F.abrirWhatsApp()"><i class="fab fa-whatsapp"></i> Abrir WhatsApp de nuevo</button>
                <button class="btn-link" onclick="F.reset()">Hacer otro certificado</button>
            </div>`
    };

    let answerTimer = null;

    function render() {
        clearTimeout(answerTimer);
        if (S.screen === 'inicio' && C.sinInicio) return startExam();
        // Recarga justo después de la última respuesta: el examen ya terminó
        if (S.screen === 'examen' && S.quiz.idx >= TOTAL) return finishQuiz();

        const paso = PASO[S.screen];
        const bar = $('progress');
        // En el examen educativo la única barra es la de las preguntas
        bar.hidden = paso === 0 || (EDU && paso === 1);
        if (paso) {
            let pct = (paso - 1) / 4 * 100;
            if (S.screen === 'examen') pct += (S.quiz.idx / TOTAL) * 25;
            if (paso === 4) pct = 100;
            bar.classList.toggle('done', paso === 4);
            $('progress-step').textContent = 'Paso ' + Math.min(paso, 4) + ' de 4';
            $('progress-name').textContent = NOMBRE_PASO[paso];
            $('progress-fill').style.width = Math.max(pct, 4) + '%';
        }

        // En el paso de pago "Ayuda" va discreta (flujo.css: .en-pago .support)
        document.body.classList.toggle('en-pago', S.screen === 'pedido' && !!C.botonIrAPagar);
        $('main').innerHTML = VIEWS[S.screen]();
        if (S.screen === 'datos') setupDocInput();
        window.scrollTo(0, 0);
    }

    // ════════════════ Examen ════════════════
    function startExam() {
        trackEvent('exam_started');
        S.quiz = { idx: 0, score: 0, res: [] };
        go('examen');
    }

    function answer(i) {
        const q = C.preguntas[S.quiz.idx];
        const buttons = $('options').querySelectorAll('.opt');
        if (buttons[0].disabled) return;
        buttons.forEach(b => { b.disabled = true; });

        const correct = i === q.a;
        const fb = $('q-feedback');
        buttons[q.a].classList.add('ok');
        if (EDU) {
            // Sin rojo: la correcta en verde, la suya en gris y el porqué debajo
            buttons.forEach((b, k) => { if (k !== q.a && k !== i) b.classList.add('off'); });
            buttons[q.a].insertAdjacentHTML('beforeend', '<span class="opt-tag">Correcta</span>');
            if (!correct) {
                buttons[i].classList.add('mia');
                buttons[i].insertAdjacentHTML('beforeend', '<span class="opt-tag">Tu respuesta</span>');
            }
            fb.className = 'q-por';
            fb.innerHTML = q.por
                ? `<p class="q-por-t"><i class="fas fa-book-open"></i> Por qué</p><p>${q.por}</p>`
                : `<p>${correct ? '¡Correcto!' : 'La respuesta correcta es la ' + String.fromCharCode(65 + q.a) + '.'}</p>`;
        } else {
            if (!correct) buttons[i].classList.add('bad');
            fb.className = 'q-feedback ' + (correct ? 'ok' : 'bad');
            fb.innerHTML = correct
                ? '<i class="fas fa-circle-check"></i> ¡Correcto!'
                : '<i class="fas fa-circle-info"></i> La respuesta correcta está marcada en verde';
        }
        fb.hidden = false;

        trackEvent('quiz_answer', { pregunta: S.quiz.idx + 1, result: correct ? 'ok' : 'fail' });

        // El avance se guarda ya; la pausa es solo visual (una recarga no repite la pregunta)
        if (correct) S.quiz.score++;
        (S.quiz.res = S.quiz.res || [])[S.quiz.idx] = correct;
        S.quiz.idx++;
        const dot = document.querySelectorAll('.q-dots i')[S.quiz.idx - 1];
        if (dot) dot.className = correct ? 'ok' : 'bad';
        const qbar = $('q-bar');
        if (qbar) qbar.style.width = (S.quiz.idx / TOTAL * 100) + '%';
        save();
        if (CONTINUAR) {
            $('q-next').hidden = false;
            // Que el "Por qué" no quede tapado por el botón fijo de abajo
            if (EDU) requestAnimationFrame(() => fb.scrollIntoView({
                block: 'nearest',
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
            }));
            return;
        }
        answerTimer = setTimeout(continuar, correct ? 800 : 1700);
    }

    function continuar() {
        if (S.quiz.idx < TOTAL) render();
        else finishQuiz();
    }

    function finishQuiz() {
        if (S.quiz.score >= MIN_OK) {
            trackEvent('quiz_passed', { score: S.quiz.score + '/' + TOTAL });
            fbqSafe('track', 'Lead', {
                content_ids: [C.slug],
                content_name: C.nombre,
                content_category: 'Cursos',
                content_type: 'product',
                value: C.precio, currency: 'COP'
            }, { eventID: getLeadEventId() });
            go(EDU ? 'resultado' : 'datos');
        } else {
            trackEvent('quiz_failed', { score: S.quiz.score + '/' + TOTAL });
            go('fallo');
        }
    }

    function retry() {
        S.quiz = { idx: 0, score: 0, res: [] };
        go('examen');
    }

    // Pantalla "resultado" → formulario de datos
    function emitir() {
        go('datos');
    }

    // ════════════════ Datos ════════════════
    function sanitizeDoc(value, type) {
        return docIsNumeric(type)
            ? value.replace(/\D/g, '')
            : value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    }

    function setupDocInput() {
        const input = $('in-doc');
        if (!input) return;
        input.inputMode = docIsNumeric(S.user.type) ? 'numeric' : 'text';
    }

    // Texto de ayuda debajo de cada campo; cuando hay un error, el error va en su lugar
    const HINT = {
        name:    () => nombreHint(),
        doc:     () => '',   // los puntos y espacios se quitan solos al escribir
        email:   () => 'Aquí te llega ' + C.entrega + ' en PDF',
        phone:   () => '',
        consent: () => ''
    };

    // Mientras escribe ve su nombre tal como saldrá: "laura GÓMEZ" → "Laura Gómez"
    function nombreHint() {
        const n = toTitleCase(S.user.name);
        return n.length > 2 ? 'En tu certificado: <b>' + esc(n) + '</b>' : 'Así aparecerá en tu certificado';
    }

    // Se ve "310 123 4567"; se guarda sin espacios
    function formatoCelular(v) {
        const d = String(v || '').replace(/\D/g, '').slice(0, 10);
        return [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(' ');
    }

    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

    // El error del campo en palabras sencillas, o '' si está bien
    function errorDe(campo) {
        if (campo === 'name') {
            const v = $('in-name').value.trim();
            if (!v) return 'Escribe tu nombre completo';
            return v.split(/\s+/).filter(p => p.length > 1).length < 2 ? 'Escribe tu nombre y tu apellido, como en tu documento' : '';
        }
        if (campo === 'doc') {
            const v = $('in-doc').value;
            if (!v) return 'Escribe tu número de documento';
            if (docIsNumeric(S.user.type)) return v.length < 5 || v.length > 12 ? 'Revisa el número: debe tener entre 5 y 12 dígitos' : '';
            return v.length < 4 ? 'Revisa el número de documento' : '';
        }
        if (campo === 'email') {
            const v = $('in-email').value.trim();
            if (!v) return 'Escribe tu correo: ahí te llega ' + C.entrega;
            return EMAIL_RE.test(v) ? '' : 'Revisa tu correo, parece incompleto (ej.: nombre@gmail.com)';
        }
        if (campo === 'phone') {
            const v = $('in-phone').value.replace(/\D/g, '');
            if (!v) return 'Escribe tu número de celular';
            return /^3\d{9}$/.test(v) ? '' : 'El celular debe tener 10 dígitos y empezar por 3';
        }
        if (campo === 'consent') return $('in-consent').checked ? '' : 'Marca la casilla para poder emitir ' + C.entrega;
        return '';
    }

    // Muestra u oculta el error debajo del campo. `suave` (al salir del campo): si lo
    // dejó vacío no se le regaña todavía; eso se avisa al tocar Continuar.
    function validar(campo, suave) {
        const hint = $('hint-' + campo);
        const input = $('in-' + campo);
        if (!hint || !input) return true;
        const caja = campo === 'consent' ? $('consent-box') : input.closest('.fl');
        const err = errorDe(campo);
        const mostrar = err && !(suave && campo !== 'consent' && !input.value.trim());
        caja.classList.toggle('error', !!mostrar);
        caja.classList.toggle('ok', !err && campo !== 'consent');
        input.setAttribute('aria-invalid', mostrar ? 'true' : 'false');
        hint.classList.toggle('fl-error-txt', !!mostrar);
        hint.innerHTML = mostrar ? '<i class="fas fa-circle-exclamation"></i> ' + esc(err) : HINT[campo]();
        if (campo === 'consent') hint.hidden = !mostrar;
        return !err;
    }

    // Mientras escribe: si el campo tenía un error, se quita apenas lo corrige
    function revalidar(campo) {
        const caja = $('in-' + campo).closest('.fl');
        if (caja.classList.contains('error')) validar(campo);
        else caja.classList.remove('ok');
    }

    function onName(input) {
        S.user.name = input.value;
        save();
        revalidar('name');
        if (!input.closest('.fl').classList.contains('error')) $('hint-name').innerHTML = nombreHint();
    }

    // Al salir del campo el nombre queda como saldrá en el certificado
    function onNameBlur(input) {
        const n = toTitleCase(input.value);
        if (n !== input.value) { input.value = n; S.user.name = n; save(); }
        validar('name', true);
    }

    function onDoc(input) {
        const clean = sanitizeDoc(input.value, S.user.type);
        if (clean !== input.value) input.value = clean;
        S.user.num = clean;
        save();
        revalidar('doc');
    }

    function onDocType(select) {
        S.user.type = select.value;
        select.closest('.fl').classList.toggle('wide', S.user.type === 'PAS');   // "Pasaporte" no cabe en el ancho de "CC"
        setupDocInput();
        onDoc($('in-doc'));
    }

    // "Siguiente" en el teclado del celular pasa al campo que sigue; en el último,
    // "Listo" cierra el teclado y lleva a la autorización o continúa.
    const ORDEN = ['in-name', 'in-doc', 'in-email', 'in-phone'];
    function onFormKey(e) {
        if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox') return;
        e.preventDefault();
        const i = ORDEN.indexOf(e.target.id);
        if (i >= 0 && i < ORDEN.length - 1) { $(ORDEN[i + 1]).focus(); return; }
        e.target.blur();
        if (!$('in-consent').checked && ORDEN.every(id => !errorDe(id.slice(3)))) {
            const box = $('consent-box');
            box.scrollIntoView({ block: 'center', behavior: 'smooth' });
            box.classList.remove('llamar');
            void box.offsetWidth;   // reinicia la animación
            box.classList.add('llamar');
            return;
        }
        submitDatos({ preventDefault() {} });
    }

    // Un correo mal escrito = un certificado que nunca llega. Sugerimos la corrección
    // de los dominios más comunes (gmial.com → gmail.com).
    const EMAIL_DOMAINS = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'live.com', 'yahoo.es', 'hotmail.es', 'outlook.es'];
    let emailSuggestShownFor = null;

    function levenshtein(a, b) {
        const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
        for (let j = 1; j <= b.length; j++) dp[0][j] = j;
        for (let i = 1; i <= a.length; i++) {
            for (let j = 1; j <= b.length; j++) {
                dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            }
        }
        return dp[a.length][b.length];
    }

    function suggestEmail(value) {
        const at = value.lastIndexOf('@');
        if (at < 1) return null;
        const domain = value.slice(at + 1).toLowerCase();
        if (!domain || EMAIL_DOMAINS.includes(domain)) return null;
        let best = null, bestDist = 3;
        EMAIL_DOMAINS.forEach(d => {
            const dist = levenshtein(domain, d);
            if (dist < bestDist) { best = d; bestDist = dist; }
        });
        return best ? value.slice(0, at + 1) + best : null;
    }

    function checkEmail() {
        const value = $('in-email').value.trim();
        const box = $('email-suggest');
        const suggestion = suggestEmail(value);
        if (!suggestion) { box.hidden = true; return false; }
        box.innerHTML = '¿Quisiste decir <b></b>? Toca para corregir';
        box.querySelector('b').textContent = suggestion;
        box.dataset.value = suggestion;
        box.hidden = false;
        $('in-email').closest('.fl').classList.remove('ok');   // sin visto bueno mientras haya duda
        emailSuggestShownFor = value;
        return true;
    }

    function onEmailInput() {
        $('email-suggest').hidden = true;
        S.user.email = $('in-email').value.trim();
        save();
        revalidar('email');
        mostrarDominios();
    }

    // Botones "@gmail.com", "@hotmail.com"... para no escribir el final del correo
    const DOMINIOS_RAPIDOS = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com'];
    function mostrarDominios() {
        const box = $('email-dominios');
        const v = $('in-email').value.trim();
        const at = v.indexOf('@');
        const usuario = at < 0 ? v : v.slice(0, at);
        const parcial = at < 0 ? '' : v.slice(at + 1).toLowerCase();
        const opciones = usuario && !/[\s@]/.test(usuario) && !parcial.includes('.')
            ? DOMINIOS_RAPIDOS.filter(d => d.startsWith(parcial))
            : [];
        box.hidden = !opciones.length;
        box.innerHTML = opciones.map(d =>
            `<button type="button" class="dominio" onmousedown="event.preventDefault()" onclick="F.ponerDominio('${d}')">@${d}</button>`).join('');
    }

    function ponerDominio(dominio) {
        const input = $('in-email');
        const v = input.value.trim();
        const at = v.indexOf('@');
        input.value = (at < 0 ? v : v.slice(0, at)) + '@' + dominio;
        onEmailInput();
        validar('email');
        $('email-dominios').hidden = true;
        // El dominio ya está bien escrito: no hace falta sugerir nada
        emailSuggestShownFor = input.value.trim();
        $('in-phone').focus();
    }

    // Se espera un momento: si tocó "@gmail.com", primero se completa el correo
    let emailBlurTimer = null;
    function onEmailBlur() {
        clearTimeout(emailBlurTimer);
        emailBlurTimer = setTimeout(() => {
            if (!$('in-email') || document.activeElement === $('in-email')) return;
            $('email-dominios').hidden = true;
            validar('email', true);
            checkEmail();
        }, 180);
    }

    function applyEmail() {
        const box = $('email-suggest');
        $('in-email').value = box.dataset.value;
        box.hidden = true;
        onEmailInput();
        $('email-dominios').hidden = true;
        validar('email');
    }

    // Acepta "+57 310 123 4567" pegado desde los contactos y lo deja en 10 dígitos
    function onPhone(input) {
        let v = input.value.replace(/\D/g, '');
        if (v.length > 10 && v.startsWith('57')) v = v.slice(2);
        v = v.slice(0, 10);
        const f = formatoCelular(v);
        if (f !== input.value) {
            const alFinal = input.selectionStart === input.value.length;
            input.value = f;
            if (alFinal) input.setSelectionRange(f.length, f.length);
        }
        S.user.phone = v;
        save();
        revalidar('phone');
    }

    function submitDatos(e) {
        e.preventDefault();
        // Todos los errores a la vista; el cursor va al primero para corregirlo
        const malos = ['name', 'doc', 'email', 'phone', 'consent'].filter(c => !validar(c));
        if (malos.length) {
            const primero = malos[0];
            if (primero === 'consent') $('consent-box').scrollIntoView({ block: 'center', behavior: 'smooth' });
            else $('in-' + primero).focus();
            return;
        }
        const email = $('in-email').value.trim();
        // Si el correo parece mal escrito, lo mostramos una vez antes de seguir
        if (emailSuggestShownFor !== email && checkEmail()) {
            $('email-suggest').scrollIntoView({ block: 'center', behavior: 'smooth' });
            return;
        }
        S.user.name = toTitleCase($('in-name').value);
        S.user.num = sanitizeDoc($('in-doc').value, S.user.type);
        S.user.email = email;
        S.user.phone = $('in-phone').value.replace(/\D/g, '');
        S.consent = {
            aceptado: true,
            fecha: new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' }),
            texto: 'Autorizo el tratamiento de mis datos para emitir mi certificado y contactarme sobre este proceso (Ley 1581 de 2012).'
        };
        save();
        // Para llenar el formulario si después elige otro curso recomendado
        try {
            const u = S.user;
            if (window.CERTITEC_CLIENTE_KEY) localStorage.setItem(window.CERTITEC_CLIENTE_KEY,
                JSON.stringify({ type: u.type, num: u.num, name: u.name, phone: u.phone, email: u.email }));
        } catch (e) {}
        trackEvent('registration_submitted', { consentimiento_datos: S.consent });
        createCrmLead();
        go('pedido');
    }

    // ════════════════ Pedido ════════════════
    // Con Nequi: paga en el link de Wompi y la pasarela confirma el pago.
    // Por WhatsApp: el pedido llega con todos los datos; allí se le dan las
    // opciones de pago y se recibe el comprobante.
    function pedidoMsg() {
        const u = S.user;
        return '¡Hola! Quiero confirmar mi pedido ✅\n\n' +
            '• Producto: ' + C.producto + '\n' +
            '• Valor: ' + PRECIO_TXT + '\n' +
            '• Nombre: ' + (u.name || '') + '\n' +
            '• Documento: ' + ((u.type || '') + ' ' + (u.num || '')).trim() + '\n' +
            '• Correo: ' + (u.email || '') + '\n' +
            '• Celular: ' + (u.phone || '') + '\n\n' +
            '¿Cómo hago el pago?';
    }

    // Un solo InitiateCheckout por pedido, aunque cambie de método
    function iniciarPedido(metodo) {
        if (!S.pedido) {
            fbqSafe('track', 'InitiateCheckout', { content_name: C.producto, value: C.precio, currency: 'COP', num_items: 1 });
            S.pedido = true;
        }
        S.metodo = metodo;
        markLeadAsProposal();
    }

    function pagarNequi() {
        // Si el link de Wompi no trae el valor, lo copiamos para que solo lo pegue. Si lo trae,
        // en la pantalla de "Ir a pagar" copiamos el documento, que Wompi pide para asignar el pago.
        if (!C.valorEnLink) copyText(String(C.precio));
        else if (C.botonIrAPagar && S.user.num) copyText(S.user.num);
        // Aviso de intento de pago a Telegram (n8n) en cada intento, como en el checkout anterior
        // (`boton` distingue la prueba del botón "Pagar en línea")
        trackEvent('payment_initiated', { metodo: 'Nequi', boton: C.botonIrAPagar ? 'Ir a pagar' : EN_LINEA ? 'Pagar en línea' : 'Nequi' });
        iniciarPedido('Nequi');
        createCrmLead();   // reintento si falló al enviar los datos: la confirmación del pago busca el lead
        go('listo');
        // Wompi en otra pestaña: esta queda en "listo" por si necesita abrir el pago otra vez.
        // Si el navegador bloquea la pestaña, abrimos Wompi aquí mismo (el estado ya quedó guardado).
        const win = window.open(PAGO_URL, '_blank');
        if (!win) window.location.href = PAGO_URL;
    }

    let waPendiente = null;   // apertura de WhatsApp que espera al CRM

    function confirmar() {
        // `boton` separa la prueba de cierre por WhatsApp del enlace "Prefiero pagar por WhatsApp"
        if (S.metodo !== 'WhatsApp') trackEvent('pedido_confirmado', { canal: 'WhatsApp', boton: C.botonIrAPagar && !PAGO_URL ? 'Confirmar por WhatsApp' : 'Prefiero pagar por WhatsApp' });
        iniciarPedido('WhatsApp');
        go('listo');
        const lead = createCrmLead();   // reintento si falló al enviar los datos
        if (!IS_MOBILE || S.leadCreated) return abrirWhatsApp();
        // En el celular WhatsApp saca al cliente del navegador y la página queda congelada
        // o se cierra: si el CRM aún no respondía, el lead no se registraba ni pasaba a
        // PROPUESTA. Abrimos el chat cuando el CRM responde, máximo 3 s después.
        const turno = waPendiente = {};
        Promise.race([lead, new Promise(r => setTimeout(r, 3000))])
            .then(() => { if (waPendiente === turno) abrirWhatsApp(); });
    }

    function abrirWhatsApp() {
        waPendiente = null;
        openWhatsApp(C.whatsapp, pedidoMsg());
    }

    function reset() {
        if (!confirm('¿Empezar un certificado nuevo? Se borrarán los datos de este.')) return;
        try { localStorage.removeItem(C.storageKey); } catch (e) {}
        waPendiente = null;
        S = initialState();
        history.replaceState(null, '');
        render();
    }

    // ════════════════ API para los botones ════════════════
    window.F = {
        startExam, answer, continuar, retry, emitir,
        onName, onNameBlur, onDoc, onDocType,
        checkEmail, onEmailInput, onEmailBlur, applyEmail, ponerDominio, onPhone, submitDatos, validar, onFormKey,
        pagarNequi, confirmar, abrirWhatsApp, back, reset
    };

    document.addEventListener('DOMContentLoaded', () => {
        document.body.classList.toggle('boton-verde', !!C.botonVerde);
        document.body.classList.toggle('examen-educativo', EDU);
        // Si la página abre en una pantalla con "Atrás" (p. ej. al volver otro día), se
        // recrea debajo la entrada del paso anterior: si no, "Atrás"/"Cambiar" hacían
        // history.back() y sacaban al usuario de la página.
        history.replaceState(null, '');
        if (ATRAS[S.screen]) history.pushState({ screen: S.screen }, '');
        render();
        trackEvent('page_view');
    });
})();
