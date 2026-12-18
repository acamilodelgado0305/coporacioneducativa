/**
 * Catálogo de cursos para "Otros diplomados que te pueden interesar".
 *
 * Lo usan la pantalla final del flujo (flujo.js) y gracias.html. Rutas relativas a
 * /servicios. Sin precios a propósito: así no hay que tocar este archivo cuando
 * cambia el valor de un curso.
 *
 *   - storageKey: el mismo de window.CURSO en la página del curso; si el cliente ya
 *     pidió ese curso en este navegador, no se le vuelve a ofrecer.
 *   - afines: orden en que se recomiendan los demás cursos desde este.
 *   - claves: palabras para reconocer el curso por su nombre (gracias.html).
 *
 * Al agregar un curso nuevo al flujo, agrégalo aquí y en los `afines` de los demás.
 */
window.CERTITEC_CATALOGO = [
    {
        slug: 'manipulacion-alimentos',
        url: 'curso-manipulacion-de-alimentos.html',
        storageKey: 'certitec_flujo_manipulacion_v1',
        nombre: 'Manipulación de Alimentos',
        gancho: 'Válido ante la Secretaría de Salud',
        img: 'flujo/img/manipulacion-portada.jpg',
        claves: ['manipulaci', 'alimentos'],
        afines: ['bioseguridad', 'atencion-cliente', 'auxiliar-bodega']
    },
    {
        slug: 'bioseguridad',
        url: 'curso-bioseguridad-aplicada.html',
        storageKey: 'certitec_flujo_bioseguridad_v1',
        nombre: 'Bioseguridad Aplicada',
        gancho: 'Diploma + certificado de 40 horas',
        img: 'flujo/img/bioseguridad-portada.jpg',
        claves: ['bioseguridad'],
        afines: ['manipulacion-alimentos', 'atencion-cliente', 'auxiliar-bodega']
    },
    {
        slug: 'atencion-cliente',
        url: 'curso-atencion-al-cliente.html',
        storageKey: 'certitec_flujo_atencion_v1',
        nombre: 'Atención al Cliente',
        gancho: 'Diploma + certificado de 40 horas',
        img: 'flujo/img/atencion-portada.jpg',
        claves: ['atenci', 'cliente'],
        afines: ['auxiliar-bodega', 'manipulacion-alimentos', 'bioseguridad']
    },
    {
        slug: 'auxiliar-bodega',
        url: 'auxiliar-de-bodega.html',
        storageKey: 'certitec_flujo_bodega_v1',
        nombre: 'Auxiliar de Bodega y Logística',
        gancho: 'Diploma + certificado de 40 horas',
        img: 'flujo/img/bodega-portada.jpg',
        claves: ['bodega', 'log\u00edstica', 'logistica'],
        afines: ['atencion-cliente', 'manipulacion-alimentos', 'bioseguridad']
    }
];

// Datos del cliente compartidos entre cursos: al llegar desde una recomendación,
// el formulario del siguiente curso ya aparece lleno (el cliente lo puede corregir).
window.CERTITEC_CLIENTE_KEY = 'certitec_cliente_v1';

// Cursos para recomendar desde `slugActual` (puede ser null), en orden de afinidad,
// sin los que este navegador ya pidió.
window.certitecRecomendados = function (slugActual, max) {
    const cat = window.CERTITEC_CATALOGO || [];
    const actual = cat.find(c => c.slug === slugActual);
    const orden = (actual && actual.afines) || [];
    const pos = slug => { const i = orden.indexOf(slug); return i < 0 ? 99 : i; };
    const yaPedido = c => {
        try { const s = JSON.parse(localStorage.getItem(c.storageKey)); return !!(s && s.pedido); }
        catch (e) { return false; }
    };
    return cat
        .filter(c => c.slug !== slugActual && !yaPedido(c))
        .sort((a, b) => pos(a.slug) - pos(b.slug))
        .slice(0, max || 3);
};
