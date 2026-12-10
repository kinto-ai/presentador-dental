// Trae de la base lo que lleva el PDF del presupuesto y lo entrega ya armado (armar.ts).
import { supabase } from '../lib/supabase'
import { COLUMNAS_ETAPA, COLUMNAS_ITEM, type EtapaFila, type ItemFila } from '../pages/plan/tipos'
import { armarDatos, type Filas } from './armar'
import { fotoComoDato } from './fotos'
import { logoComoDato } from './logo'
import type { DatosPresupuesto } from './tipos'

export async function cargarDatos(planId: string, clinicaId: string): Promise<DatosPresupuesto> {
  const vivo = <T,>(r: { data: T | null; error: unknown }): T => {
    if (r.error || r.data === null) throw new Error('No se pudo leer el plan')
    return r.data
  }
  const vivoOpcional = <T,>(r: { data: T | null; error: unknown }): T | null => {
    if (r.error) throw new Error('No se pudo leer el plan')
    return r.data
  }
  const [p, c, m, e, i, d, h, o, a, f, r] = await Promise.all([
    supabase.from('planes').select('nombre, numero, enviado_en, vigencia_dias, aprobado_por, descuento_nombre, descuento_tipo, descuento_valor, texto_total, anexos_elegidos, reporte, color_documento, fotos_formato, fotos_titulo, pacientes(nombre, cedula, encargado_nombre, encargado_cedula)').eq('id', planId).is('borrado_en', null).single(),
    supabase.from('clinicas').select('id, nombre, direccion, contacto, correo, color, texto_impuestos, logo_path, hoja, nomenclatura, moneda').eq('id', clinicaId).is('borrado_en', null).single(),
    supabase.from('miembros').select('user_id, nombre, codigo_colegio').eq('clinica_id', clinicaId).eq('rol', 'doctor').is('borrado_en', null).order('nombre'),
    supabase.from('etapas').select(COLUMNAS_ETAPA).eq('plan_id', planId).is('borrado_en', null).order('orden'),
    supabase.from('items').select(`${COLUMNAS_ITEM}, etapas!inner(plan_id)`).eq('etapas.plan_id', planId).is('borrado_en', null).order('orden'),
    supabase.from('diagnosticos').select('hallazgo_id, dientes, caras, opcion, opciones, nombre_libre, orden, observaciones, creado_en').eq('plan_id', planId).is('borrado_en', null).order('orden').order('creado_en'),
    supabase.from('hallazgos').select('id, nombre, texto_paciente, dibujo, opcion_tipo'), // también los borrados del catálogo: el diagnóstico de un plan no desaparece del documento
    supabase.from('ortodoncia').select('clase, problemas, perfil, atm, cara_inferior, observaciones').eq('plan_id', planId).is('borrado_en', null).maybeSingle(),
    supabase.from('anexos').select('id, clave, titulo, texto').eq('clinica_id', clinicaId).is('borrado_en', null).order('creado_en'), // el texto vigente de hoy: un plan enviado conserva su PDF
    supabase.from('plan_fotos').select('id, casilla, ruta, descripcion').eq('plan_id', planId).is('borrado_en', null),
    supabase.from('rueda_manual').select('ausentes, caries, encias, esmalte, tratamientos, oclusion, posicion, oscuras').eq('plan_id', planId).is('borrado_en', null).maybeSingle(), // la rueda 360 a mano (0037)
  ])
  const items = (vivo(i) as unknown as (ItemFila & { etapas?: unknown })[]).map(({ etapas: _unida, ...fila }) => fila)
  const ids = [...new Set(items.flatMap((x) => x.tratamiento_id ?? []))] // las líneas libres no tienen tratamiento
  const trat = ids.length === 0 ? [] : vivo(await supabase.from('tratamientos').select('id, grupo, texto_paciente').in('id', ids))
  const clinica = vivo(c) as Filas['clinica'] & { logo_path: string | null }
  // Cada foto elegida tiene que llegar: si una no se puede abrir, el documento no se arma (nunca sale una página de fotos a medias sin avisar).
  const fotos = await Promise.all(vivo(f).map(async (x) => ({ ...x, dato: await fotoComoDato(x.ruta) })))
  return armarDatos({
    plan: vivo(p) as unknown as Filas['plan'], clinica, logo: await logoComoDato(clinica.logo_path), doctores: vivo(m), etapas: vivo(e) as EtapaFila[], items,
    tratamientos: trat, diagnosticos: vivo(d), hallazgos: vivo(h), ortodoncia: vivoOpcional(o) as Filas['ortodoncia'], anexos: vivo(a), fotos, rueda_manual: vivoOpcional(r),
  })
}
