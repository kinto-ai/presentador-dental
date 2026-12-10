// Correos de acompañamiento a la CLÍNICA (tanda 13): bienvenida al crearse y "cómo crear el primer plan" al día siguiente. Arma el cuerpo para Resend
// (texto plano + HTML sencillo, sin imágenes remotas); sin dependencias de Deno: se prueba desde Node.
import { remitenteApp, unaLinea } from './correo.ts'

type Datos = { clinica: { nombre: string }; doctor?: string | null; para: string; appUrl: string }

/** Texto que va dentro de HTML: nada de lo que escribe la clínica puede abrir una etiqueta ni cerrar un atributo. */
export const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const sinBarra = (u: string) => u.replace(/\/+$/, '')
const saludo = (doctor?: string | null) => { const n = unaLinea(doctor ?? '', 120); return n ? `Hola, ${n}:` : 'Hola:' }
const PODER = ''
const OPCION = 'Recibir correos de ayuda para empezar'

type Cuerpo = { saludo: string; intro: string; titulo?: string; pasos?: string[]; cierre: string[]; boton: string; enlace: string; pie: string }

/** Una sola plantilla para los dos correos: el texto plano y el HTML salen del mismo contenido, así no se desparejan. */
function armar(c: Cuerpo) {
  const text = [
    c.saludo, '', c.intro, '',
    ...(c.pasos ? [c.titulo ?? '', ...c.pasos.map((p, i) => `${i + 1}. ${p}`), ''] : []),
    ...c.cierre.flatMap((p) => [p, '']),
    `${c.boton}: ${c.enlace}`, '', c.pie, PODER,
  ].join('\n')
  const p = (t: string) => `<p style="margin:0 0 14px">${esc(t)}</p>`
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>`
    + `<body style="margin:0;padding:0;background:#f4f6f8"><div style="max-width:560px;margin:0 auto;padding:24px 16px">`
    + `<div style="background:#ffffff;border-radius:14px;padding:24px;font-family:-apple-system,'Segoe UI',Arial,sans-serif;font-size:16px;line-height:1.5;color:#1d1d1f">`
    + p(c.saludo) + p(c.intro)
    + (c.pasos ? `<p style="margin:0 0 6px;font-weight:600">${esc(c.titulo ?? '')}</p><ol style="margin:0 0 14px;padding-left:22px">${c.pasos.map((x) => `<li style="margin:0 0 6px">${esc(x)}</li>`).join('')}</ol>` : '')
    + c.cierre.map(p).join('')
    + `<p style="margin:20px 0"><a href="${esc(c.enlace)}" style="display:inline-block;background:#0057d9;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${esc(c.boton)}</a></p>`
    + `<p style="margin:0 0 6px;font-size:14px;color:#5a5f66">Si el botón no abre, copie este enlace en el navegador: ${esc(c.enlace)}</p>`
    + `<p style="margin:0 0 6px;font-size:14px;color:#5a5f66">${esc(c.pie)}</p>`
    + `<p style="margin:0;font-size:12px;color:#8a8f96">${PODER}</p>`
    + `</div></div></body></html>`
  return { text, html }
}

/** Día 0: se manda al doctor que creó la clínica, justo después del alta. */
export function armarBienvenida(d: Datos) {
  const clinica = unaLinea(d.clinica.nombre, 120)
  const url = sinBarra(d.appUrl)
  return {
    from: remitenteApp,
    to: [d.para],
    subject: unaLinea(`La clínica ${clinica} ya está creada en Presentador Dental`, 200),
    ...armar({
      saludo: saludo(d.doctor),
      intro: `Le avisamos que la clínica ${clinica} ya quedó creada en Presentador Dental. Este correo le explica cómo entrar por primera vez.`,
      titulo: 'Para entrar:',
      pasos: [
        'Abra el otro correo que le llegó con la invitación y toque el enlace para elegir su contraseña. Si no lo encuentra, revise la carpeta de correo no deseado.',
        'Desde ahí, entre siempre por la dirección de abajo.',
      ],
      cierre: [
        'Adentro encontrará sus pacientes, un catálogo de tratamientos para revisar y ajustar, y la sección Preferencias, donde puede poner el logo y los datos de la clínica que salen en el documento del paciente.',
        `Si en los próximos días todavía no ha creado ningún plan, le mandaremos un correo corto con los pasos para crear el primero. Si prefiere no recibirlo, apague la casilla "${OPCION}" en Preferencias.`,
      ],
      boton: 'Abrir Presentador Dental', enlace: url,
      pie: 'Presentador Dental. Este correo lo recibe el doctor responsable de la clínica.',
    }),
  }
}

/** Día siguiente: solo si la clínica todavía no creó ningún plan. */
export function armarPrimerPlan(d: Datos) {
  const clinica = unaLinea(d.clinica.nombre, 120)
  const url = sinBarra(d.appUrl)
  return {
    from: remitenteApp,
    to: [d.para],
    subject: unaLinea(`Cómo crear el primer plan de ${clinica} en Presentador Dental`, 200),
    ...armar({
      saludo: saludo(d.doctor),
      intro: `Esta es una guía corta para crear el primer plan de tratamiento de ${clinica} en Presentador Dental. Se la mandamos porque la clínica todavía no tiene ningún plan.`,
      titulo: 'Los pasos:',
      pasos: [
        'Crear plan: toque "Crear plan" en la barra de arriba. Busque al paciente o toque "Crear nuevo paciente" y escriba su nombre; el correo del paciente es opcional, pero hace falta para poder enviarle el plan por correo. Toque "Siguiente", póngale nombre al plan y toque "Crear plan de tratamiento".',
        'Diagnóstico: en el dibujo de los dientes, marque lo que encontró en la boca del paciente.',
        'Plan: en "El diagnóstico sugiere" revise los tratamientos con sus precios, toque "Agregar" en los que quiera y ajuste lo que haga falta. Al terminar, una asistente lo manda con "Enviar a aprobación" y el doctor lo aprueba con "Aprobar plan".',
        'Documento: revise el presupuesto que recibirá el paciente y, con el plan aprobado, use "Enviar por correo", "Enviar por WhatsApp" o "Descargar PDF".',
      ],
      cierre: [
        `Si ya no quiere recibir estos correos, apague la casilla "${OPCION}" en Preferencias.`,
      ],
      boton: 'Crear mi primer plan', enlace: url,
      pie: 'Presentador Dental. Este correo lo recibe el doctor responsable de la clínica.',
    }),
  }
}
