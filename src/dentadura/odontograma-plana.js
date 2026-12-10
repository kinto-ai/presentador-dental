// Odontograma propio en capas (versión final, a partir del intento "b").
// ES module puro, sin dependencias. Un solo dibujo para pantalla (SVG en React) y para PDF (@react-pdf/renderer).
// Solo usa: svg, g, path, rect, circle, ellipse, line, polygon, polyline, con atributos en línea
// (sin texto, filtros, máscaras, degradados, clipPath, use ni clases). Los números se dibujan como trazos.

const f = (n) => Math.round(n * 100) / 100;
const el = (t, a, h, meta) => ({ t, a: a || {}, h: h || [], meta });
// Un tratamiento opcional se dibuja más claro y con el trazo punteado (se distingue del firme, también en blanco y negro).
const atenuar = (n) => {
  const a = { ...n.a };
  if (a.fill && a.fill !== 'none') a.fillOpacity = f((a.fillOpacity ?? 1) * 0.35);
  if (a.stroke) { a.strokeDasharray = a.strokeDasharray || '3,2'; a.strokeOpacity = 0.85; }
  return { ...n, a, h: n.h.map(atenuar) };
};

// ---------- Colores (todo el dibujo sale de aquí) ----------
export const AZUL_PLAN = '#2f6df0';
const AZUL_OSC = '#1d4fc4';
export const TEMA = {
  corona: '#fdfaf3', coronaBorde: '#c4b8a2', raiz: '#ecdfc4', raizBorde: '#c9b58f',
  encia: '#f4adb4', enciaBorde: '#d98a94', hueso: '#eadfcf', huesoPerdido: '#a98b93', numero: '#5b6470', numeroSel: '#9a5b00',
  seleccion: '#ffb020', seleccionBorde: '#f08a00',
  caries: '#6f4120', fractura: '#1f1f1f', metal: '#a9b0b7', metalClaro: '#b8bfc6', metalBorde: '#5d646b', conducto: '#6b7075',
  porcelana: '#eef3f8', porcelanaBorde: '#8796a5', acrilico: '#e98c98', dienteProtesis: '#f7f3ea',
  oscuro: '#6e5a43', desgaste: '#d9b46a', problema: '#d4452b', raizExpuesta: '#d8bf8a',
  lesion: '#3d2b25', necrosis: '#4b3a4f', reabsorcion: '#9b3b2e', seno: '#dfe6c8', senoBorde: '#8a9a5b',
  hiperplasia: '#ec8794', hiperplasiaBorde: '#b8475a', ferula: '#5d646b',
  sombra: '#a88a5c', pulpa: '#e0a59a',
};

// ---------- Piezas y medidas ----------
const BASE = {
  central: { w: 34, h: 44, r: 56 }, lateral: { w: 28, h: 40, r: 54 }, canino: { w: 31, h: 46, r: 66 },
  premolar: { w: 28, h: 38, r: 52 }, molar: { w: 40, h: 36, r: 50 },
};
const K_LECHE = 0.78, GAP = 5, MEDIO = 10, MARGEN = 14;
const SUP_PERM = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const INF_PERM = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const SUP_LECHE = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
const INF_LECHE = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];
const TIPO_PERM = ['', 'central', 'lateral', 'canino', 'premolar', 'premolar', 'molar', 'molar', 'molar'];
const TIPO_LECHE = ['', 'central', 'lateral', 'canino', 'molar', 'molar'];

function armar(dent) {
  const perm = dent === 'permanente';
  const out = [];
  [['sup', perm ? SUP_PERM : SUP_LECHE], ['inf', perm ? INF_PERM : INF_LECHE]].forEach(([arcada, lista]) => lista.forEach((fdi, i) => {
    const universal = perm ? String(arcada === 'sup' ? i + 1 : 32 - i) : String.fromCharCode(65 + (arcada === 'sup' ? i : 19 - i));
    out.push({ fdi, universal, dent, arcada, indice: i, cuadrante: Math.floor(fdi / 10), tipo: (perm ? TIPO_PERM : TIPO_LECHE)[fdi % 10] });
  }));
  return out;
}
export const PIEZAS = { permanente: armar('permanente'), temporal: armar('temporal') };

function medidas(dent) {
  const k = dent === 'temporal' ? K_LECHE : 1;
  const t = {};
  Object.keys(BASE).forEach((n) => {
    const b = BASE[n];
    t[n] = { w: (dent === 'temporal' && n === 'molar' ? 44 : b.w) * k, h: b.h * k, r: b.r * k };
  });
  const lista = [...new Set(PIEZAS[dent].map((p) => p.tipo))].map((n) => t[n]);
  return { t, maxH: Math.max(...lista.map((x) => x.h)), maxR: Math.max(...lista.map((x) => x.r)), k };
}

// ---------- Formas ----------
// Origen en el centro de la línea cervical, corona hacia +y. dy corre la forma hacia el borde (para la carilla).
function coronaPath(tipo, w, h, e = 1, dy = 0) {
  const W = w * e, H = h * e;
  const q = (...n) => n.map((v, i) => f(i % 2 ? v * H + dy : v * W)).join(' ');
  if (tipo === 'canino') return `M ${q(-0.4, 0)} C ${q(-0.5, 0.25, -0.5, 0.6, -0.42, 0.78)} Q ${q(-0.12, 0.96, 0, 1.02)} Q ${q(0.12, 0.96, 0.42, 0.78)} C ${q(0.5, 0.6, 0.5, 0.25, 0.4, 0)} Q ${q(0, -0.08, -0.4, 0)} Z`;
  if (tipo === 'premolar') return `M ${q(-0.4, 0)} C ${q(-0.5, 0.3, -0.5, 0.7, -0.44, 0.86)} Q ${q(-0.3, 1, -0.15, 0.93)} Q ${q(0, 0.84, 0.15, 0.93)} Q ${q(0.3, 1, 0.44, 0.86)} C ${q(0.5, 0.7, 0.5, 0.3, 0.4, 0)} Q ${q(0, -0.08, -0.4, 0)} Z`;
  if (tipo === 'molar') return `M ${q(-0.42, 0)} C ${q(-0.5, 0.3, -0.5, 0.65, -0.46, 0.86)} Q ${q(-0.4, 1, -0.26, 0.95)} Q ${q(-0.16, 0.88, -0.08, 0.95)} Q ${q(0, 1, 0.08, 0.95)} Q ${q(0.16, 0.88, 0.26, 0.95)} Q ${q(0.4, 1, 0.46, 0.86)} C ${q(0.5, 0.65, 0.5, 0.3, 0.42, 0)} Q ${q(0, -0.08, -0.42, 0)} Z`;
  return `M ${q(-0.39, 0)} C ${q(-0.5, 0.2, -0.5, 0.6, -0.46, 0.88)} Q ${q(-0.45, 1, -0.38, 1)} L ${q(0.38, 1)} Q ${q(0.45, 1, 0.46, 0.88)} C ${q(0.5, 0.6, 0.5, 0.2, 0.39, 0)} Q ${q(0, -0.08, -0.39, 0)} Z`;
}
const raizPath = ({ cx, tw, tip, r }) => `M ${f(cx - tw / 2)} 3 C ${f(cx - tw * 0.5)} ${f(-0.45 * r)} ${f(tip - tw * 0.14)} ${f(-0.78 * r)} ${f(tip)} ${f(-r)} C ${f(tip + tw * 0.14)} ${f(-0.78 * r)} ${f(cx + tw * 0.5)} ${f(-0.45 * r)} ${f(cx + tw / 2)} 3 Z`;
// Media raíz del lado distal, más oscura: sombreado de la vista con detalle.
const sombraRaizPath = ({ cx, tw, tip, r }, s) => `M ${f(cx)} 3 L ${f(cx + s * tw / 2)} 3 C ${f(cx + s * tw * 0.5)} ${f(-0.45 * r)} ${f(tip + s * tw * 0.14)} ${f(-0.78 * r)} ${f(tip)} ${f(-r)} Q ${f((cx + tip) / 2 + s * tw * 0.08)} ${f(-0.5 * r)} ${f(cx)} 3 Z`;
const onlayPath = ({ w, h }) => `M ${f(-0.47 * w)} ${f(0.52 * h)} C ${f(-0.51 * w)} ${f(0.72 * h)} ${f(-0.49 * w)} ${f(0.92 * h)} ${f(-0.4 * w)} ${f(h)} Q 0 ${f(1.07 * h)} ${f(0.4 * w)} ${f(h)} C ${f(0.49 * w)} ${f(0.92 * h)} ${f(0.51 * w)} ${f(0.72 * h)} ${f(0.47 * w)} ${f(0.52 * h)} Q 0 ${f(0.6 * h)} ${f(-0.47 * w)} ${f(0.52 * h)} Z`;
const FORMA = {
  corona: (c) => coronaPath(c.tipo, c.w, c.h, 1.05),
  puente: (c) => coronaPath(c.tipo, c.w, c.h, 1.04),
  carilla: (c) => coronaPath(c.tipo, c.w * 0.9, c.h * 0.86, 1, c.h * 0.13),
  onlay: onlayPath,
};

function geometria(p, d) {
  const { w, h, r } = d.t[p.tipo];
  const sup = p.arcada === 'sup';
  let raices;
  if (p.tipo === 'molar') {
    raices = sup
      ? [{ cx: 0, tw: 0.26 * w, tip: 0, r: r * 0.9 }, { cx: -0.27 * w, tw: 0.3 * w, tip: -0.38 * w, r }, { cx: 0.27 * w, tw: 0.3 * w, tip: 0.38 * w, r }]
      : [{ cx: -0.23 * w, tw: 0.38 * w, tip: -0.3 * w, r }, { cx: 0.23 * w, tw: 0.38 * w, tip: 0.3 * w, r }];
  } else if (p.tipo === 'premolar' && sup && p.fdi % 10 === 4) {
    raices = [{ cx: -0.15 * w, tw: 0.3 * w, tip: -0.22 * w, r }, { cx: 0.15 * w, tw: 0.3 * w, tip: 0.22 * w, r }];
  } else {
    raices = [{ cx: 0, tw: 0.62 * w, tip: 0, r }];
  }
  return { w, h, r, raices, sup, ms: [1, 4, 5, 8].includes(p.cuadrante) ? 1 : -1, tipo: p.tipo, cell: w + GAP };
}

// ---------- Piezas de dibujo compartidas ----------
const CARAS = ['vestibular', 'mesial', 'distal', 'oclusal', 'lingual'];
function caras(c, lista, atr) {
  const { w, h, ms } = c;
  return lista.map((cara) => {
    if (cara === 'oclusal') return el('path', { d: `M ${f(-0.34 * w)} ${f(0.8 * h)} L ${f(0.34 * w)} ${f(0.8 * h)} L ${f(0.32 * w)} ${f(0.96 * h)} Q 0 ${f(1.05 * h)} ${f(-0.32 * w)} ${f(0.96 * h)} Z`, ...atr });
    if (cara === 'mesial' || cara === 'distal') return el('ellipse', { cx: f((cara === 'mesial' ? ms : -ms) * 0.35 * w), cy: f(0.45 * h), rx: f(0.11 * w), ry: f(0.26 * h), ...atr });
    if (cara === 'lingual') return el('ellipse', { cx: 0, cy: f(0.16 * h), rx: f(0.17 * w), ry: f(0.08 * h), ...atr, fillOpacity: 0.55, strokeDasharray: '2,1.5' });
    return el('ellipse', { cx: 0, cy: f(0.5 * h), rx: f(0.2 * w), ry: f(0.2 * h), ...atr }); // vestibular
  });
}
const zigzag = (x0, y0, x1, y1, n, amp) => [...Array(n + 1).keys()].map((i) => {
  const t = i / n, s = i === 0 || i === n ? 0 : (i % 2 ? amp : -amp);
  return `${f(x0 + (x1 - x0) * t + s)},${f(y0 + (y1 - y0) * t)}`;
}).join(' ');
const brillo = (c, op) => el('ellipse', { cx: f(-0.2 * c.w), cy: f(0.42 * c.h), rx: f(0.06 * c.w), ry: f(0.2 * c.h), fill: '#ffffff', fillOpacity: op });
// Conducto de una raíz: curva de la cámara al ápice. en(t) da un punto de la curva (0 = cámara, 1 = ápice).
function canal(c, r) {
  const y0 = c.h * 0.18, y1 = -r.r * 0.4, x2 = r.tip * 0.9 + r.cx * 0.1, y2 = -r.r * 0.9;
  return {
    d: `M ${f(r.cx)} ${f(y0)} Q ${f(r.cx)} ${f(y1)} ${f(x2)} ${f(y2)}`,
    en: (t) => [(1 - t * t) * r.cx + t * t * x2, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * y1 + t * t * y2],
  };
}
const canales = (c, atr) => c.raices.map((r) => el('path', { d: canal(c, r).d, fill: 'none', strokeLinecap: 'round', ...atr }));
const linea = ([x1, y1], [x2, y2], atr) => el('line', { x1: f(x1), y1: f(y1), x2: f(x2), y2: f(y2), strokeLinecap: 'round', ...atr });
// Marca de "con problema": borde rojo punteado (además del color, para que se lea en blanco y negro).
const marcaProblema = (c, y) => linea([-0.3 * c.w, y * c.h], [0.3 * c.w, y * c.h], { stroke: TEMA.problema, strokeWidth: 2.4, strokeDasharray: '2.5,2' });

// Corona, carilla, onlay y puente: una sola función, cambia la forma y el material.
function funda(forma, c, k, modo) {
  const plan = modo === 'plan', mal = k.estado === 'problema', porcelana = forma === 'carilla';
  const atr = plan
    ? { fill: AZUL_PLAN, fillOpacity: porcelana ? 0.45 : 0.85, stroke: AZUL_OSC, strokeWidth: 1.4 }
    : { fill: porcelana ? TEMA.porcelana : TEMA.metalClaro, stroke: mal ? TEMA.problema : porcelana ? TEMA.porcelanaBorde : TEMA.metalBorde, strokeWidth: mal ? 2.2 : 1.3 };
  const ns = [el('path', { d: FORMA[forma](c), strokeLinejoin: 'round', ...atr })];
  if (!plan) ns.push(brillo(c, porcelana ? 0.85 : 0.55));
  if (mal) ns.push(marcaProblema(c, forma === 'onlay' ? 0.56 : 0.1));
  return ns;
}
function implante(c, k, modo) {
  const plan = modo === 'plan', mal = k.estado === 'problema';
  const color = plan ? AZUL_PLAN : TEMA.metal, borde = plan ? AZUL_OSC : mal ? TEMA.problema : TEMA.metalBorde;
  const sw = 0.34 * c.w, rr = c.r * 0.9, ns = [];
  ns.push(el('path', { d: `M ${f(-sw / 2)} 2 L ${f(sw / 2)} 2 L ${f(sw / 2)} ${f(-rr * 0.88)} Q ${f(sw / 2)} ${f(-rr)} 0 ${f(-rr)} Q ${f(-sw / 2)} ${f(-rr)} ${f(-sw / 2)} ${f(-rr * 0.88)} Z`, fill: color, stroke: borde, strokeWidth: mal ? 2 : 1.2, strokeLinejoin: 'round' }));
  for (let y = -rr * 0.8; y < 0; y += rr * 0.17) ns.push(linea([-sw / 2, y], [sw / 2, y + 2], { stroke: plan ? AZUL_OSC : TEMA.metalBorde, strokeWidth: 1 }));
  ns.push(el('path', { d: `M ${f(-sw * 0.38)} 3 L ${f(sw * 0.38)} 3 L ${f(sw * 0.3)} ${f(c.h * 0.22)} L ${f(-sw * 0.3)} ${f(c.h * 0.22)} Z`, fill: color, stroke: borde, strokeWidth: 1.2, strokeLinejoin: 'round' }));
  // con problema: hueso perdido en forma de copa alrededor del cuello del implante
  if (mal) [-1, 1].forEach((s) => ns.push(linea([s * 0.42 * c.w, -2], [s * sw * 0.55, -0.4 * c.r], { stroke: TEMA.problema, strokeWidth: 2, strokeDasharray: '3,2' })));
  if (plan) ns.push(el('path', { d: coronaPath(c.tipo, c.w, c.h), fill: AZUL_PLAN, fillOpacity: 0.18, stroke: AZUL_PLAN, strokeWidth: 1.4, strokeDasharray: '3,2' }));
  return ns;
}
function protesis(c, k, modo) {
  const plan = modo === 'plan', mal = k.estado === 'problema';
  return [
    el('rect', { x: f(-c.cell / 2), y: -10, width: f(c.cell), height: f(10 + 0.14 * c.h), fill: plan ? AZUL_PLAN : TEMA.acrilico, fillOpacity: plan ? 0.35 : 0.95, stroke: mal ? TEMA.problema : 'none', strokeWidth: 2 }),
    el('path', { d: coronaPath(c.tipo, c.w, c.h, 1.02), strokeLinejoin: 'round', ...(plan
      ? { fill: AZUL_PLAN, fillOpacity: 0.3, stroke: AZUL_PLAN, strokeWidth: 1.6, strokeDasharray: '4,2.5' }
      : { fill: TEMA.dienteProtesis, stroke: mal ? TEMA.problema : '#b7ab93', strokeWidth: mal ? 2.2 : 1.3 }) }),
    ...(plan ? [] : [brillo(c, 0.7)]), ...(mal ? [marcaProblema(c, 0.2)] : []),
  ];
}
function poste(c, k, modo) {
  const plan = modo === 'plan', mal = k.estado === 'problema', r = c.raices[0], cn = canal(c, r);
  const [ex, ey] = cn.en(0.62);
  const ns = [el('polygon', {
    points: `${f(r.cx - 0.08 * c.w)},${f(0.14 * c.h)} ${f(r.cx + 0.08 * c.w)},${f(0.14 * c.h)} ${f(ex + 0.045 * c.w)},${f(ey)} ${f(ex - 0.045 * c.w)},${f(ey)}`,
    fill: plan ? AZUL_PLAN : TEMA.metal, stroke: plan ? AZUL_OSC : mal ? TEMA.problema : TEMA.metalBorde, strokeWidth: mal ? 2 : 1.1, strokeLinejoin: 'round',
  })];
  // deficiente: corto o desadaptado, queda conducto sin sellar hasta el ápice
  if (mal) ns.push(linea([ex, ey], cn.en(0.92), { stroke: TEMA.problema, strokeWidth: 2.2, strokeDasharray: '2.5,2' }));
  return ns;
}
// Encía encima de la corona (sonrisa gingival e hiperplasia). lados y centro: hasta dónde baja, en fracción de la corona.
const enciaSobre = (c, lados, centro, bulto, fill, stroke) => {
  const hw = c.cell / 2, yl = lados * c.h, yc = centro * c.h;
  const borde = bulto
    ? `Q ${f(hw * 0.5)} ${f(yl + 0.12 * c.h)} 0 ${f(yc)} Q ${f(-hw * 0.5)} ${f(yl + 0.12 * c.h)} ${f(-hw)} ${f(yl)}`
    : `Q 0 ${f(2 * yc - yl)} ${f(-hw)} ${f(yl)}`;
  // relleno sin borde (se une con el de la pieza vecina) y el borde solo en el margen que baja sobre la corona
  return [el('path', { d: `M ${f(-hw - 0.5)} ${f(c.margen - 14)} L ${f(hw + 0.5)} ${f(c.margen - 14)} L ${f(hw + 0.5)} ${f(yl)} L ${f(hw)} ${f(yl)} ${borde} L ${f(-hw - 0.5)} ${f(yl)} Z`, fill }),
    el('path', { d: `M ${f(hw)} ${f(yl)} ${borde}`, fill: 'none', stroke, strokeWidth: 1.4, strokeLinecap: 'round' })];
};

// ---------- Condiciones ----------
// Cada condición: { etiqueta, capa, dibujar(c, cond), mod(c, cond), y opcionales caras, grado, estado, union, soloSup }.
// capa: 'bajoEncia' (hueso), 'sobreRaiz', 'sobreCorona' o 'sobreEncia' (encía encima de la corona). En el plan todo va encima.
// mod cambia la pieza antes de dibujarla (ausente, implante, impactado, hueso, recesión, reabsorción).
// grado: 1 a 3 (2 si no se dice). estado: 'bien' (por defecto) o 'problema'.
const atrCaries = { fill: TEMA.caries, fillOpacity: 0.88, stroke: '#4a2a12', strokeWidth: 0.8 };
const azul = { fill: AZUL_PLAN, fillOpacity: 0.9, stroke: AZUL_OSC, strokeWidth: 1 };

export const CONDICIONES = {
  diagnostico: {
    caries: { etiqueta: 'Caries', caras: true, capa: 'sobreCorona', dibujar: (c, k) => caras(c, k.caras || ['vestibular'], atrCaries) },
    // Sin cara marcada no se inventa una: marca genérica sobre la corona (el plan usa la misma, más grande, para taparla).
    caries_general: { etiqueta: 'Caries (sin cara marcada)', capa: 'sobreCorona', dibujar: (c) => [el('ellipse', { cx: 0, cy: f(0.5 * c.h), rx: f(0.14 * c.w), ry: f(0.12 * c.h), fill: TEMA.caries, fillOpacity: 0.92, stroke: '#4a2a12', strokeWidth: 1 })] },
    restauracion_general: { etiqueta: 'Restauración (sin cara marcada)', estado: true, capa: 'sobreCorona', dibujar: (c, k) => [el('rect', { x: f(-0.2 * c.w), y: f(0.35 * c.h), width: f(0.4 * c.w), height: f(0.3 * c.h), rx: 3, fill: TEMA.metal, fillOpacity: 0.85, ...(k.estado === 'problema' ? { stroke: TEMA.problema, strokeWidth: 1.8, strokeDasharray: '2.5,1.5' } : { stroke: TEMA.metalBorde, strokeWidth: 1 }) })] },
    fractura_corona: { etiqueta: 'Fractura de corona', capa: 'sobreCorona', dibujar: (c) => [el('polyline', { points: zigzag(-0.42 * c.w, 0.18 * c.h, 0.1 * c.w, 0.92 * c.h, 6, 2.4), fill: 'none', stroke: TEMA.fractura, strokeWidth: 1.7, strokeLinejoin: 'round', strokeLinecap: 'round' })] },
    fractura_raiz: { etiqueta: 'Fractura de raíz', capa: 'sobreRaiz', dibujar: (c) => [el('polyline', { points: zigzag(-0.3 * c.w, -0.45 * c.r, 0.3 * c.w, -0.58 * c.r, 5, 2), fill: 'none', stroke: TEMA.fractura, strokeWidth: 1.7, strokeLinejoin: 'round', strokeLinecap: 'round' })] },
    ausente: { etiqueta: 'Pieza ausente', mod: (c) => { c.ausente = true; } },
    implante: { etiqueta: 'Implante', estado: true, capa: 'sobreRaiz', mod: (c) => { c.sinRaiz = c.sinCorona = true; }, dibujar: (c, k) => implante(c, k, 'dx') },
    corona: { etiqueta: 'Corona', estado: true, capa: 'sobreCorona', dibujar: (c, k) => funda('corona', c, k, 'dx') },
    carilla: { etiqueta: 'Carilla', estado: true, capa: 'sobreCorona', dibujar: (c, k) => funda('carilla', c, k, 'dx') },
    onlay: { etiqueta: 'Onlay', estado: true, capa: 'sobreCorona', dibujar: (c, k) => funda('onlay', c, k, 'dx') },
    puente: { etiqueta: 'Puente', estado: true, union: 'puente', capa: 'sobreCorona', dibujar: (c, k) => funda('puente', c, k, 'dx') },
    protesis: { etiqueta: 'Prótesis removible', estado: true, capa: 'sobreCorona', dibujar: (c, k) => protesis(c, k, 'dx') },
    // con problema: el conducto va en rojo y punteado (además del color, para que se lea en blanco y negro)
    conductos: { etiqueta: 'Tratamiento de conductos', estado: true, capa: 'sobreRaiz', dibujar: (c, k) => canales(c, k.estado === 'problema' ? { stroke: TEMA.problema, strokeWidth: 2.6, strokeDasharray: '3,2' } : { stroke: TEMA.conducto, strokeWidth: 2.6 }) },
    poste: { etiqueta: 'Poste radicular', estado: true, capa: 'sobreRaiz', dibujar: (c, k) => poste(c, k, 'dx') },
    instrumento: { etiqueta: 'Instrumento fracturado', capa: 'sobreRaiz', dibujar: (c) => {
      const cn = canal(c, c.raices[0]), a = cn.en(0.66), b = cn.en(0.95);
      return [linea(a, b, { stroke: '#2f343a', strokeWidth: 3.4 }), linea(a, b, { stroke: '#e3e7eb', strokeWidth: 1 })];
    } },
    restauracion: { etiqueta: 'Restauración existente', caras: true, estado: true, capa: 'sobreCorona', dibujar: (c, k) => caras(c, k.caras || ['oclusal'], k.estado === 'problema'
      ? { fill: TEMA.metal, stroke: TEMA.problema, strokeWidth: 1.8, strokeDasharray: '2.5,1.5' }
      : { fill: TEMA.metal, stroke: TEMA.metalBorde, strokeWidth: 1 }) },
    hueso: { etiqueta: 'Pérdida de hueso', grado: true, capa: 'bajoEncia', mod: (c, k) => { c.cresta = -(0.2 + 0.18 * k.grado) * c.r; }, dibujar: (c) => {
      const a = -0.2 * c.r, b = c.cresta;
      return [el('rect', { x: f(-c.cell / 2), y: f(b), width: f(c.cell), height: f(a - b), fill: TEMA.huesoPerdido, fillOpacity: 0.85 }),
        linea([-c.cell / 2, b], [c.cell / 2, b], { stroke: '#8b2f2f', strokeWidth: 1.4, strokeDasharray: '3,2', strokeLinecap: 'butt' })];
    } },
    recesion: { etiqueta: 'Recesión de encía', grado: true, capa: 'sobreRaiz', mod: (c, k) => { c.margen = 0.05 * c.h - k.grado * 0.11 * c.h; }, dibujar: (c) => {
      const m = c.margen - 0.05 * c.h;
      return [el('rect', { x: f(-0.31 * c.w), y: f(m), width: f(0.62 * c.w), height: f(3 - m), fill: TEMA.raizExpuesta, fillOpacity: 0.9 }),
        linea([-c.cell / 2, m], [c.cell / 2, m], { stroke: '#a3324a', strokeWidth: 1.4, strokeLinecap: 'butt' })];
    } },
    lesion: { etiqueta: 'Lesión apical', grado: true, capa: 'sobreRaiz', dibujar: (c, k) => c.raices.map((r) => el('circle', { cx: f(r.tip), cy: f(-r.r + 1), r: f((2 + 2.3 * k.grado) * Math.min(1, c.w / 30)), fill: TEMA.lesion, fillOpacity: 0.24, stroke: TEMA.lesion, strokeWidth: 1.1, strokeOpacity: 0.75, strokeDasharray: '2,1.5' })) },
    necrosis: { etiqueta: 'Necrosis pulpar', capa: 'sobreCorona', dibujar: (c) => [el('ellipse', { cx: 0, cy: f(0.24 * c.h), rx: f(0.15 * c.w), ry: f(0.1 * c.h), fill: TEMA.necrosis, fillOpacity: 0.8 }), ...canales(c, { stroke: TEMA.necrosis, strokeWidth: 2.4, strokeOpacity: 0.85 })] },
    reabsorcion: { etiqueta: 'Reabsorción radicular', capa: 'sobreRaiz', mod: (c) => { c.raices = c.raices.map((r) => ({ ...r, r: r.r * 0.7 })); }, dibujar: (c) => c.raices.map((r) => el('polyline', {
      points: [[-0.32, 0.92], [-0.16, 1.02], [0, 0.93], [0.16, 1.02], [0.32, 0.92]].map(([x, y]) => `${f(r.tip + x * r.tw)},${f(-y * r.r)}`).join(' '),
      fill: 'none', stroke: TEMA.reabsorcion, strokeWidth: 1.8, strokeLinejoin: 'round', strokeLinecap: 'round' })) },
    impactado: { etiqueta: 'Diente impactado', mod: (c) => {
      // girado y achicado para que quepa entero en el espacio de su pieza
      c.transform = `translate(0,${f(-0.45 * c.r)}) rotate(${c.ms * 70}) scale(0.46) translate(0,${f((c.r - c.h) / 2)})`;
    } },
    oscurecido: { etiqueta: 'Diente oscurecido', capa: 'sobreCorona', dibujar: (c) => [el('path', { d: coronaPath(c.tipo, c.w, c.h), fill: TEMA.oscuro, fillOpacity: 0.6 })] },
    // desgaste: la corona queda más corta y con el borde plano; la franja amarilla es la dentina expuesta
    desgaste: { etiqueta: 'Desgaste', grado: true, capa: 'sobreCorona', mod: (c, k) => { c.h *= 1 - 0.08 * k.grado; c.tipo = 'central'; }, dibujar: (c, k) => {
      const t = 0.04 + 0.03 * k.grado;
      return [el('rect', { x: f(-0.3 * c.w), y: f((0.97 - t) * c.h), width: f(0.6 * c.w), height: f(t * c.h), rx: 1.5, fill: TEMA.desgaste, fillOpacity: 0.95 })];
    } },
    ferulizacion: { etiqueta: 'Ferulización', estado: true, union: 'ferula', capa: 'sobreCorona', dibujar: (c) => [el('circle', { cx: 0, cy: f(0.55 * c.h), r: 3, fill: TEMA.ferula })] },
    sonrisa_gingival: { etiqueta: 'Sonrisa gingival', capa: 'sobreEncia', dibujar: (c) => enciaSobre(c, 0.36, 0.22, false, TEMA.encia, TEMA.enciaBorde) },
    hiperplasia: { etiqueta: 'Hiperplasia gingival', capa: 'sobreEncia', dibujar: (c) => enciaSobre(c, 0.4, 0.3, true, TEMA.hiperplasia, TEMA.hiperplasiaBorde) },
    seno: { etiqueta: 'Seno maxilar neumatizado', soloSup: true, capa: 'bajoEncia', dibujar: (c) => {
      const hw = c.cell / 2;
      const y = f(-0.98 * c.r), curva = `Q ${f(hw * 0.5)} ${f(-0.66 * c.r)} 0 ${f(-0.74 * c.r)} Q ${f(-hw * 0.5)} ${f(-0.66 * c.r)} ${f(-hw)} ${y}`;
      const piso = `M ${f(hw)} ${y} ${curva}`;
      return [el('path', { d: `M ${f(-hw - 0.5)} ${f(-c.ext)} L ${f(hw + 0.5)} ${f(-c.ext)} L ${f(hw + 0.5)} ${y} L ${f(hw)} ${y} ${curva} L ${f(-hw - 0.5)} ${y} Z`, fill: TEMA.seno }),
        el('path', { d: piso, fill: 'none', stroke: TEMA.senoBorde, strokeWidth: 1.3 })];
    } },
  },
  plan: {
    restauracion: { etiqueta: 'Restauración', caras: true, dibujar: (c, k) => caras(c, k.caras || ['oclusal'], azul) },
    // parche chico centrado (apenas mayor que la caries genérica): una resina sin cara no se ve del tamaño de una corona
    restauracion_general: { etiqueta: 'Restauración (sin cara marcada)', dibujar: (c) => [el('rect', { x: f(-0.2 * c.w), y: f(0.35 * c.h), width: f(0.4 * c.w), height: f(0.3 * c.h), rx: 3, fill: AZUL_PLAN, fillOpacity: 0.95, stroke: AZUL_OSC, strokeWidth: 1 })] },
    corona: { etiqueta: 'Corona', dibujar: (c, k) => funda('corona', c, k, 'plan') },
    carilla: { etiqueta: 'Carilla', dibujar: (c, k) => funda('carilla', c, k, 'plan') },
    onlay: { etiqueta: 'Onlay', dibujar: (c, k) => funda('onlay', c, k, 'plan') },
    puente: { etiqueta: 'Puente', union: 'puente', dibujar: (c, k) => funda('puente', c, k, 'plan') },
    protesis: { etiqueta: 'Prótesis removible', dibujar: (c, k) => protesis(c, k, 'plan') },
    implante: { etiqueta: 'Implante', dibujar: (c, k) => implante(c, k, 'plan') },
    conductos: { etiqueta: 'Tratamiento de conductos', dibujar: (c) => canales(c, { stroke: AZUL_PLAN, strokeWidth: 2.8 }) },
    poste: { etiqueta: 'Poste radicular', dibujar: (c, k) => poste(c, k, 'plan') },
    apicectomia: { etiqueta: 'Apicectomía', dibujar: (c) => c.raices.flatMap((r) => {
      const x = r.cx + (r.tip - r.cx) * 0.8, y = -0.8 * r.r, a = 0.24 * r.tw;
      return [el('polygon', { points: `${f(x - a)},${f(y)} ${f(x + a)},${f(y)} ${f(r.tip)},${f(-r.r)}`, fill: AZUL_PLAN, fillOpacity: 0.45 }),
        linea([x - a - 3, y], [x + a + 3, y], { stroke: AZUL_PLAN, strokeWidth: 2.4, strokeDasharray: '3,2' })];
    }) },
    extraccion: { etiqueta: 'Extracción', dibujar: (c) => [
      linea([-0.5 * c.w, -0.1 * c.h], [0.5 * c.w, 1.05 * c.h], { stroke: AZUL_PLAN, strokeWidth: 3.4 }),
      linea([0.5 * c.w, -0.1 * c.h], [-0.5 * c.w, 1.05 * c.h], { stroke: AZUL_PLAN, strokeWidth: 3.4 })] },
    regeneracion: { etiqueta: 'Regeneración ósea', dibujar: (c) => {
      const a = -0.2 * c.r, b = Math.min(c.cresta, -0.55 * c.r), hw = c.cell / 2 - 1;
      const puntos = [];
      for (let y = a - 6; y > b + 3; y -= 9) for (let x = -hw + 6; x < hw - 3; x += 9) puntos.push(el('circle', { cx: f(x), cy: f(y), r: 1.5, fill: AZUL_PLAN }));
      return [el('rect', { x: f(-hw), y: f(b), width: f(2 * hw), height: f(a - b), rx: 3, fill: AZUL_PLAN, fillOpacity: 0.18, stroke: AZUL_PLAN, strokeWidth: 1.4, strokeDasharray: '3,2' }), ...puntos];
    } },
    blanqueamiento: { etiqueta: 'Blanqueamiento', dibujar: (c) => {
      const y = 0.5 * c.h, s = 0.2 * c.w + 3;
      const pts = [[0, -1.5], [0.4, -0.4], [1.5, 0], [0.4, 0.4], [0, 1.5], [-0.4, 0.4], [-1.5, 0], [-0.4, -0.4]].map(([a, b]) => `${f(a * s)},${f(y + b * s)}`).join(' ');
      return [el('polygon', { points: pts, fill: AZUL_PLAN, fillOpacity: 0.9 }), el('path', { d: coronaPath(c.tipo, c.w, c.h), fill: AZUL_PLAN, fillOpacity: 0.12 })];
    } },
  },
};

// ---------- Números como trazos ----------
const O_ = [[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0]];
const P_ = [[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]];
const GLIFOS = {
  0: [O_], 1: [[[1, 1], [2, 0], [2, 6]], [[1, 6], [3, 6]]], 2: [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [0, 6], [4, 6]]],
  3: [[[0, 0], [4, 0], [2, 3], [3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]], 4: [[[3, 6], [3, 0], [0, 4], [4, 4]]],
  5: [[[4, 0], [0, 0], [0, 3], [3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]],
  6: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]]], 7: [[[0, 0], [4, 0], [1, 6]]],
  8: [[[1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [1, 3], [0, 2], [0, 1], [1, 0]], [[1, 3], [3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3]]],
  9: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0], [0, 1], [0, 2], [1, 3], [4, 3]]],
  A: [[[0, 6], [2, 0], [4, 6]], [[1, 4], [3, 4]]], B: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [0, 0]]],
  C: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5]]], D: [[[0, 0], [0, 6], [2, 6], [4, 4], [4, 2], [2, 0], [0, 0]]],
  E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]], F: [[[4, 0], [0, 0], [0, 6]], [[0, 3], [3, 3]]],
  G: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 3], [2, 3]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]], I: [[[1, 0], [3, 0]], [[2, 0], [2, 6]], [[1, 6], [3, 6]]],
  J: [[[4, 0], [4, 5], [3, 6], [1, 6], [0, 5]]], K: [[[0, 0], [0, 6]], [[4, 0], [0, 3], [4, 6]]], L: [[[0, 0], [0, 6], [4, 6]]],
  M: [[[0, 6], [0, 0], [2, 3], [4, 0], [4, 6]]], N: [[[0, 6], [0, 0], [4, 6], [4, 0]]], O: [O_],
  P: [P_], Q: [O_, [[2, 4], [4, 6]]], R: [P_, [[2, 3], [4, 6]]],
  S: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 2], [1, 3], [3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]], T: [[[0, 0], [4, 0]], [[2, 0], [2, 6]]],
};
function glifos(txt, cx, cy, s) {
  const adv = 5.4 * s, ancho = txt.length * adv - 1.4 * s;
  let x0 = cx - ancho / 2, d = '';
  for (const ch of txt) {
    GLIFOS[ch].forEach((pl) => { d += pl.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x0 + x * s)} ${f(cy - 3 * s + y * s)}`).join(' ') + ' '; });
    x0 += adv;
  }
  return { d: d.trim(), ancho };
}

// ---------- Validación: lo desconocido lanza error en vez de ignorarse ----------
const lista = (v) => (v || []).map((c) => (typeof c === 'string' ? { tipo: c } : { ...c }));
function validar(mapa, modo, todas) {
  const out = {};
  Object.entries(mapa || {}).forEach(([pz, v]) => {
    const p = todas.find((x) => String(x.fdi) === String(pz));
    if (!p) throw new Error(`La pieza ${pz} no existe en esta dentición`);
    out[pz] = lista(v).map((k) => {
      const def = CONDICIONES[modo][k.tipo];
      if (!def) throw new Error(`Condición de ${modo} desconocida: ${k.tipo} (pieza ${pz})`);
      if (def.grado) { k.grado = k.grado || 2; if (![1, 2, 3].includes(k.grado)) throw new Error(`Grado inválido en ${k.tipo} de ${pz}: use 1, 2 o 3`); }
      if (k.estado && !(def.estado && ['bien', 'problema'].includes(k.estado))) throw new Error(`Estado inválido en ${k.tipo} de ${pz}`);
      if (k.caras && !(def.caras && k.caras.every((x) => CARAS.includes(x)))) throw new Error(`Caras inválidas en ${k.tipo} de ${pz}: ${k.caras}`);
      if (def.soloSup && p.arcada !== 'sup') throw new Error(`${def.etiqueta} solo va en piezas superiores (pieza ${pz})`);
      return k;
    });
  });
  return out;
}

/**
 * estado = {
 *   denticion: 'permanente' | 'temporal',
 *   nomenclatura: 'FDI' | 'Universal',
 *   diagnostico: { 47: [{ tipo: 'caries', caras: ['oclusal'] }], 16: ['ausente'] },
 *   plan: { 47: [{ tipo: 'restauracion', caras: ['oclusal'] }] },
 *   seleccion: [13, 23],
 *   vista: 'completa' | 'derecha' | 'izquierda',   // derecha = cuadrantes 1 y 4 (lado derecho del paciente)
 *   numeros: true,
 *   detalle: false,   // sombreado de raíz y conducto: solo para la vista grande
 * }
 * Devuelve { ancho, alto, nodos, zonas } donde zonas = [{ pieza, x, y, ancho, alto }] (áreas para tocar con el dedo).
 */
export function construir(estado = {}) {
  const dent = estado.denticion || 'permanente';
  if (!PIEZAS[dent]) throw new Error(`Dentición desconocida: ${dent}`);
  const vista = estado.vista || 'completa';
  if (!['completa', 'derecha', 'izquierda'].includes(vista)) throw new Error(`Vista desconocida: ${vista}`);
  const d = medidas(dent), todas = PIEZAS[dent], n = todas.length / 2;
  const nomen = estado.nomenclatura === 'Universal' ? 'universal' : 'fdi';
  const numeros = estado.numeros !== false, detalle = !!estado.detalle;
  const dx = validar(estado.diagnostico, 'diagnostico', todas), pl = validar(estado.plan, 'plan', todas);
  const sel = new Set((estado.seleccion || []).map(Number));
  const sd = new Set((estado.sinDibujo || []).map(Number)), tenue = new Set((estado.atenuadas || []).map(Number));
  [...sd, ...tenue].forEach((s) => { if (!todas.some((p) => p.fdi === s)) throw new Error(`La pieza ${s} no existe en esta dentición`); });
  sel.forEach((s) => { if (!todas.some((p) => p.fdi === s)) throw new Error(`La pieza elegida ${s} no existe en esta dentición`); });
  const enVista = (i) => vista === 'completa' || (vista === 'derecha' ? i < n / 2 : i >= n / 2);

  // posiciones horizontales (iguales en las dos arcadas)
  const cx = [], izq = [], der = [];
  let x = 0;
  todas.filter((p) => p.arcada === 'sup').forEach((p, i) => {
    const c = d.t[p.tipo].w + GAP;
    izq[i] = x; cx[i] = x + c / 2; der[i] = x + c; x += c;
    if (i === n / 2 - 1) x += MEDIO;
  });
  // sinCordales: en la dentición permanente se quita la columna de la muela del juicio si ninguna de las dos piezas lleva algo
  const lleva = (fdi) => (dx[fdi] || []).length > 0 || (pl[fdi] || []).length > 0 || sel.has(fdi) || sd.has(fdi);
  const quitar = new Set();
  if (estado.sinCordales && dent === 'permanente') {
    if (!lleva(18) && !lleva(48)) quitar.add(0);
    if (!lleva(28) && !lleva(38)) quitar.add(n - 1);
  }
  const idx = [...Array(n).keys()].filter(enVista).filter((i) => !quitar.has(i));
  const x0 = Math.min(...idx.map((i) => izq[i])) - MARGEN;
  const ancho = Math.max(...idx.map((i) => der[i])) + MARGEN - x0;
  // curva suave de la arcada: las piezas suben hacia atrás y se inclinan apenas con la curva, sin encimarse
  const centro = (der[n / 2 - 1] + izq[n / 2]) / 2, mitad = centro - izq[0], A = 8 * d.k;
  const curva = (i) => { const t = (cx[i] - centro) / mitad; return { dy: -A * t * t, ang: Math.atan(-2 * A * t / mitad) * 180 / Math.PI }; };

  // alturas
  const topeHueso = 30, numSup = 15;
  const ocSup = topeHueso + 8 + d.maxR + d.maxH, ocInf = ocSup + 18;
  const finHueso = ocInf + d.maxH + d.maxR + 8, numInf = finHueso + 15;
  const alto = numeros ? finHueso + 30 : finHueso + 12;
  const y0 = numeros ? 0 : -14;

  const nodos = [], zonas = [], uniones = [];
  todas.filter((p) => enVista(p.indice) && !quitar.has(p.indice)).forEach((p) => {
    const sup = p.arcada === 'sup';
    const { dy, ang } = curva(p.indice);
    const X = cx[p.indice] - x0;
    const cej = (sup ? ocSup - d.maxH : ocInf + d.maxH) + dy;
    const k = dx[p.fdi] || [], q = pl[p.fdi] || [];
    const c = Object.assign(geometria(p, d), { ext: sup ? cej - topeHueso : finHueso - cej, ausente: false, sinRaiz: false, sinCorona: false, transform: '' });
    c.cresta = -0.2 * c.r; c.margen = 0.05 * c.h;
    k.forEach((cd) => CONDICIONES.diagnostico[cd.tipo].mod && CONDICIONES.diagnostico[cd.tipo].mod(c, cd));
    const por = (capa) => k.filter((cd) => CONDICIONES.diagnostico[cd.tipo].capa === capa).map((cd) => el('g', {}, CONDICIONES.diagnostico[cd.tipo].dibujar(c, cd), { condicion: cd.tipo }));
    const grupo = (capa, hijos, a) => el('g', a || {}, hijos, { capa });
    const giro = Math.abs(ang) > 0.05 ? { transform: `rotate(${f(sup ? ang : -ang)})` } : {};
    const hw = c.cell / 2, capas = [];

    capas.push(grupo('hueso', [el('path', { d: `M ${f(-hw - 0.5)} ${f(-c.ext)} L ${f(hw + 0.5)} ${f(-c.ext)} L ${f(hw + 0.5)} ${f(c.cresta - 5)} Q 0 ${f(c.cresta + 4)} ${f(-hw - 0.5)} ${f(c.cresta - 5)} Z`, fill: TEMA.hueso })]));
    const bajo = por('bajoEncia');
    if (bajo.length) capas.push(grupo('diagnostico-hueso', bajo));
    // sin corona en su lugar (ausente, impactado, implante sin corona) la encía queda como reborde plano
    const reborde = c.ausente || c.transform || c.sinCorona, ye = reborde ? c.margen + 2 : c.margen + 8, yq = reborde ? c.margen + 2 : c.margen - 9;
    capas.push(grupo('encia', [el('path', { d: `M ${f(-hw - 0.5)} ${f(c.margen - 14)} L ${f(hw + 0.5)} ${f(c.margen - 14)} L ${f(hw + 0.5)} ${f(ye)} Q 0 ${f(yq)} ${f(-hw - 0.5)} ${f(ye)} Z`, fill: TEMA.encia })]));
    if (sel.has(p.fdi)) capas.push(grupo('seleccion', [el('rect', { x: f(-hw + 0.5), y: f(-c.ext), width: f(c.cell - 1), height: f(c.ext + c.h + 7), rx: 7, fill: TEMA.seleccion, fillOpacity: 0.24, stroke: TEMA.seleccionBorde, strokeWidth: 1.8 })]));
    if (sd.has(p.fdi)) capas.push(grupo('sin-dibujo', [el('rect', { x: f(-hw + 1), y: f(-c.ext), width: f(c.cell - 2), height: f(c.ext + c.h + 7), rx: 7, fill: 'none', stroke: '#6b7280', strokeWidth: 1.6, strokeDasharray: '4,3' })]));

    // diente
    const cuerpo = [];
    if (c.ausente) {
      cuerpo.push(el('path', { d: coronaPath(c.tipo, c.w, c.h), fill: 'none', stroke: TEMA.coronaBorde, strokeWidth: 1.2, strokeDasharray: '3,3', strokeOpacity: 0.7 }));
      c.raices.forEach((r) => cuerpo.push(el('path', { d: raizPath(r), fill: 'none', stroke: TEMA.raizBorde, strokeWidth: 1, strokeDasharray: '3,3', strokeOpacity: 0.55 })));
    }
    if (!c.ausente && !c.sinRaiz) {
      c.raices.forEach((r) => cuerpo.push(el('path', { d: raizPath(r), fill: TEMA.raiz, stroke: TEMA.raizBorde, strokeWidth: 1.2, strokeLinejoin: 'round' })));
      if (detalle) {
        c.raices.forEach((r) => cuerpo.push(el('path', { d: sombraRaizPath(r, -c.ms), fill: TEMA.sombra, fillOpacity: 0.28 })));
        cuerpo.push(...canales(c, { stroke: TEMA.pulpa, strokeWidth: 1.6, strokeOpacity: 0.9 }));
      }
    }
    cuerpo.push(...por('sobreRaiz'));
    if (!c.ausente && !c.sinCorona) {
      cuerpo.push(el('path', { d: coronaPath(c.tipo, c.w, c.h), fill: TEMA.corona, stroke: TEMA.coronaBorde, strokeWidth: 1.3, strokeLinejoin: 'round' }), brillo(c, 0.7));
      if (detalle) cuerpo.push(el('ellipse', { cx: f(-c.ms * 0.3 * c.w), cy: f(0.5 * c.h), rx: f(0.12 * c.w), ry: f(0.3 * c.h), fill: TEMA.sombra, fillOpacity: 0.16 }),
        el('ellipse', { cx: 0, cy: f(0.24 * c.h), rx: f(0.13 * c.w), ry: f(0.09 * c.h), fill: TEMA.pulpa, fillOpacity: 0.3 }));
    }
    cuerpo.push(...por('sobreCorona'));
    let diente = grupo('diente', cuerpo);
    if (c.transform) diente = grupo('diente-impactado', [diente], { transform: c.transform });
    capas.push(el('g', giro, [diente]));
    const sobre = por('sobreEncia');
    if (sobre.length) capas.push(grupo('diagnostico-encia', sobre));

    // plan (siempre encima)
    // con la pieza girada (impactado) lo planeado gira con ella: la X de la extracción queda sobre el diente
    const planes = q.map((cd) => { const hijos = CONDICIONES.plan[cd.tipo].dibujar(c, cd); return el('g', c.transform ? { transform: c.transform } : {}, cd.opcional ? hijos.map(atenuar) : hijos, { condicion: cd.tipo }); });
    if (planes.length) capas.push(grupo('plan', planes, giro));
    [['diagnostico', k], ['plan', q]].forEach(([modo, l]) => l.forEach((cd) => {
      const u = CONDICIONES[modo][cd.tipo].union;
      if (u) uniones.push({ clave: `${p.arcada}-${modo}-${u}`, u, modo, mal: cd.estado === 'problema', p, X, Y: cej - y0, c });
    }));

    nodos.push(el('g', { transform: `translate(${f(X)},${f(cej - y0)})${sup ? '' : ' scale(1,-1)'}`, ...(tenue.has(p.fdi) ? { opacity: 0.38 } : {}) }, capas, { pieza: p.fdi }));

    if (numeros) {
      const t = nomen === 'universal' ? p.universal : String(p.fdi);
      const s = Math.min(2.3, (c.cell - 5) / 10.8), yN = (sup ? numSup : numInf) - y0;
      const g = glifos(t, X, yN, s), hay = sel.has(p.fdi), ns = [];
      if (hay) ns.push(el('rect', { x: f(X - g.ancho / 2 - 4), y: f(yN - 11), width: f(g.ancho + 8), height: 22, rx: 11, fill: TEMA.seleccion, fillOpacity: 0.35 }));
      ns.push(el('path', { d: g.d, fill: 'none', stroke: hay ? TEMA.numeroSel : TEMA.numero, strokeWidth: hay ? 1.8 : 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' }));
      nodos.push(el('g', {}, ns, { numero: p.fdi }));
    }
    const zy = sup ? 0 : ocInf - y0 - 4;
    zonas.push({ pieza: p.fdi, x: f(X - hw), y: f(zy), ancho: f(c.cell), alto: f(sup ? ocSup - y0 + 4 : alto - zy) });
  });

  // puentes y ferulizaciones: barras que unen piezas consecutivas de la misma arcada
  const grupos = {};
  uniones.forEach((e) => (grupos[e.clave] = grupos[e.clave] || []).push(e));
  Object.values(grupos).forEach((l) => {
    l.sort((a, b) => a.p.indice - b.p.indice);
    for (let i = 0; i < l.length - 1; i++) {
      const a = l[i], b = l[i + 1];
      if (b.p.indice - a.p.indice !== 1) continue;
      const fr = a.u === 'ferula' ? 0.55 : 0.5, s = a.p.arcada === 'sup' ? 1 : -1;
      const atr = a.u === 'ferula' ? (a.mal || b.mal ? { stroke: TEMA.problema, strokeWidth: 2.4, strokeDasharray: '3,2' } : { stroke: TEMA.ferula, strokeWidth: 2.2 })
        : { stroke: a.modo === 'plan' ? AZUL_OSC : a.mal || b.mal ? TEMA.problema : TEMA.metalBorde, strokeWidth: 4, strokeOpacity: 0.9 };
      nodos.push(el('g', {}, [linea([a.X, a.Y + s * fr * a.c.h], [b.X, b.Y + s * fr * b.c.h], atr)], { capa: `${a.u}-union` }));
    }
  });

  return { ancho: f(ancho), alto: f(alto - (numeros ? 0 : 14)), nodos, zonas };
}

// ---------- Salidas ----------
const kebab = (s) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

/** Árbol -> texto SVG. opciones: { ancho, alto } (por defecto el tamaño propio; acepta '100%'). */
export function aSvg(arbol, opciones = {}) {
  const dat = (m) => (m ? Object.entries(m).map(([k, v]) => ` data-${k}="${v}"`).join('') : '');
  const emit = (n) => {
    const at = Object.entries(n.a).map(([k, v]) => ` ${kebab(k)}="${v}"`).join('');
    const hijos = n.h.map(emit).join('');
    return hijos ? `<${n.t}${at}${dat(n.meta)}>${hijos}</${n.t}>` : `<${n.t}${at}${dat(n.meta)}/>`;
  };
  const w = opciones.ancho || arbol.ancho, h = opciones.alto || arbol.alto;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${arbol.ancho} ${arbol.alto}" width="${w}" height="${h}">${arbol.nodos.map(emit).join('')}</svg>`;
}

/**
 * Árbol -> elementos de cualquier librería. crear(nombre, atributos, hijos) con nombre en
 * 'g' | 'path' | 'rect' | 'circle' | 'ellipse' | 'line' | 'polygon' | 'polyline'.
 * React web:     aElementos(a, (t, p, h) => React.createElement(t, p, ...h))
 * react-pdf:     aElementos(a, (t, p, h) => React.createElement(MAPA_PDF[t], p, ...h))   (MAPA_PDF = { g: G, path: Path, ... })
 */
export function aElementos(arbol, crear) {
  const rec = (n, i) => crear(n.t, Object.assign({ key: i }, n.a), n.h.map(rec));
  return arbol.nodos.map(rec);
}

/** Todas las condiciones disponibles, para armar menús. */
export const listaCondiciones = () => Object.fromEntries(['diagnostico', 'plan'].map((m) => [m,
  Object.entries(CONDICIONES[m]).map(([id, c]) => ({ id, etiqueta: c.etiqueta, caras: !!c.caras, grado: !!c.grado, estado: !!c.estado }))]));
