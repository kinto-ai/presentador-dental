#!/usr/bin/env node
// Lee el contenido aprobado (carpeta `contenido/` del cliente) y genera supabase/catalogo.sql, que carga el catálogo de
// "Clínica Dental Demo": hallazgos, tratamientos (con precio de ejemplo), tarifas del Colegio y la equivalencia
// tratamiento-tarifa. También copia a src/contenido/ los textos que imprime la app (consentimientos y opciones de pago).
//   node scripts/cargar-catalogo.mjs [carpeta-del-contenido]
// El catálogo vive en una función de la base, public.cargar_catalogo_base(clinica) (la usan catalogo.sql para Clínica Dental Demo y el alta de clínicas nuevas, Bloque G).
// La 0024 ya está aplicada en la nube y NO se vuelve a escribir: desde la tanda 6 el script genera supabase/migrations/0029_diagnostico_por_pestanas.sql, que trae
// la versión nueva de esa función (con pestaña, opción y clave de dibujo) y la de public.cargar_valores_base (con clave de dibujo). Si el catálogo cambia DESPUÉS de
// aplicar la 0029 en la nube, no regenerar sobre ese archivo: copiar el resultado a una migración nueva (create or replace).
// Desde las tandas 5 y 11 el script genera además supabase/migrations/0030_textos_y_documentos.sql: el texto original de cada hallazgo y tratamiento (para «Volver al texto
// original») y los 7 documentos de fábrica de la biblioteca (los 5 nuevos de contenido/). La 0029 NO cambia: la 0030 envuelve sus funciones en lugar de reescribirlas.
// El SQL es SOLO para una clínica nueva: no se corre dos veces ni sobre una clínica que ya tiene catálogo (si renombró algo, crea duplicados).
// Las clínicas existentes se actualizan con public.actualizar_catalogo_existente, que no pisa lo que la clínica editó ni revive lo que borró.
//   local:   supabase db reset            (catalogo.sql está en [db.seed].sql_paths)
//   remoto:  supabase db query --linked -f supabase/catalogo.sql   (solo para una clínica nueva; a una existente se le aplica actualizar_catalogo_existente)
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { CLAVES_DIBUJO, PESTANAS, TEXTO_OPCION } from '../src/lib/pestanas.ts'
import { filasDeFabrica } from '../src/lib/valores.ts'
import { revisarAnexo } from '../src/documento/anexos.ts'

const APP = fileURLToPath(new URL('..', import.meta.url))
const CONTENIDO = resolve(process.argv[2] ?? resolve(APP, 'contenido'))
const CLINICA = 'Clínica Dental Demo'
const UNIDADES = ['unidad', 'diente', 'arcada', 'cuotas']

const falla = (m) => { console.error(`Error: ${m}`); process.exit(1) }
const leer = (archivo) => readFileSync(resolve(CONTENIDO, archivo), 'utf8')

/** Bloques `### Nombre` + líneas `- clave: valor` (formato descrito al inicio de hallazgos.md y tratamientos.md). La clave `estado` no es para el paciente y se ignora. */
function bloques(md, claves) {
  const lista = []
  let actual = null
  for (const linea of md.split('\n')) {
    if (linea.startsWith('### ')) { actual = { nombre: linea.slice(4).trim() }; lista.push(actual); continue }
    const m = actual && /^- (\w+): (.*)$/.exec(linea)
    if (m && m[1] !== 'estado') actual[m[1]] = m[2].trim()
  }
  for (const b of lista) for (const c of claves) if (!b[c]) falla(`"${b.nombre}" no trae "${c}"`)
  return lista
}

/** CSV simple con comillas dobles (hay descripciones con comas). */
function csv(texto) {
  const filas = []
  for (const linea of texto.split('\n').filter((l) => l.trim())) {
    const celdas = []
    let celda = '', comillas = false
    for (let i = 0; i < linea.length; i++) {
      const c = linea[i]
      if (c === '"') { if (comillas && linea[i + 1] === '"') { celda += '"'; i++ } else comillas = !comillas }
      else if (c === ',' && !comillas) { celdas.push(celda); celda = '' }
      else celda += c
    }
    celdas.push(celda)
    filas.push(celdas)
  }
  const [cab, ...datos] = filas
  return datos.map((f) => Object.fromEntries(cab.map((c, i) => [c, f[i] ?? ''])))
}

const q = (v) => `'${String(v).replace(/'/g, "''")}'`
const si = (v, nombre) => { if (v !== 'sí' && v !== 'no') falla(`${nombre}: se esperaba sí o no y llegó "${v}"`); return v === 'sí' ? 'true' : 'false' }

const hallazgos = bloques(leer('hallazgos.md'), ['grupo', 'usa_dientes', 'usa_caras', 'pestana', 'texto'])
const tratamientos = bloques(leer('tratamientos.md'), ['grupo', 'unidad', 'texto'])
const tarifas = csv(leer('tarifas-colegio.csv'))
const mapeo = csv(leer('mapeo-tarifas.csv'))

for (const t of tratamientos) if (!UNIDADES.includes(t.unidad)) falla(`"${t.nombre}": unidad "${t.unidad}" no válida`)
// Pestaña, opción ("tipo: valor, valor") y clave de dibujo de cada hallazgo; la clave de cada tratamiento. La base repite estos límites (migración 0029).
const TIPOS_OPCION = ['grado', 'estado', 'ubicacion']
for (const h of hallazgos) {
  if (!PESTANAS.some((p) => p.id === h.pestana)) falla(`"${h.nombre}": la pestaña "${h.pestana}" no existe`)
  if (h.opcion) {
    const [tipo, lista] = h.opcion.split(':').map((s) => s.trim())
    const ids = (lista ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    if (!TIPOS_OPCION.includes(tipo) || ids.length < 2) falla(`"${h.nombre}": la opción "${h.opcion}" no es "tipo: valor, valor"`)
    for (const id of ids) if (!(id in TEXTO_OPCION)) falla(`"${h.nombre}": la opción "${id}" no existe`)
    h.opcionTipo = tipo
    h.opciones = ids
  }
  if (h.dibujo && !CLAVES_DIBUJO.includes(h.dibujo)) falla(`"${h.nombre}": la clave de dibujo "${h.dibujo}" no existe`)
  if (h.libre !== undefined && h.libre !== 'sí') falla(`"${h.nombre}": libre solo puede ser "sí"`)
  if (h.dientes_opcionales !== undefined && (h.dientes_opcionales !== 'sí' || h.usa_dientes !== 'sí')) falla(`"${h.nombre}": dientes_opcionales solo puede ser "sí" y pide usa_dientes: sí`)
  if (h.caras_opcionales !== undefined && (h.caras_opcionales !== 'sí' || h.usa_caras !== 'sí')) falla(`"${h.nombre}": caras_opcionales solo puede ser "sí" y pide usa_caras: sí`)
}
for (const t of tratamientos) if (t.dibujo && !CLAVES_DIBUJO.includes(t.dibujo)) falla(`"${t.nombre}": la clave de dibujo "${t.dibujo}" no existe`)
const codigos = new Set(tarifas.map((t) => t.codigo))
if (codigos.size !== tarifas.length) falla('hay códigos de tarifa repetidos')
const minimoDe = new Map(tarifas.map((t) => [t.codigo, Number(t.minimo)]))
const nombresT = new Set(tratamientos.map((t) => t.nombre))
const nombresH = new Set(hallazgos.map((h) => h.nombre))
for (const m of mapeo) {
  if (!nombresT.has(m.tratamiento)) falla(`mapeo-tarifas.csv: "${m.tratamiento}" no está en tratamientos.md`)
  if (m.tarifa_codigo && !codigos.has(m.tarifa_codigo)) falla(`mapeo-tarifas.csv: la tarifa "${m.tarifa_codigo}" no existe`)
}
for (const t of tratamientos) if (!mapeo.some((m) => m.tratamiento === t.nombre)) falla(`"${t.nombre}" no está en mapeo-tarifas.csv`)
for (const texto of [...hallazgos, ...tratamientos].flatMap((b) => Object.values(b))) if (texto.includes('—')) falla('hay un guion largo (—) en el contenido: "' + texto.slice(0, 40) + '"')

// Precios de EJEMPLO (la clínica aún no dio los suyos): 20 % sobre el mínimo del Colegio, al múltiplo de ₡5.000 más cercano, para que
// no salten avisos de tarifa mínima en las pruebas. Los que no tienen línea en la tabla llevan un valor fijo.
const SIN_TARIFA = { 'Diseño de sonrisa': 250000, 'Toxina botulínica': 150000, 'Ácido hialurónico (relleno)': 180000 }
const codigoDe = (nombre) => mapeo.find((m) => m.tratamiento === nombre)?.tarifa_codigo
function precioEjemplo(nombre) {
  const codigo = codigoDe(nombre)
  if (codigo) return Math.max(5000, Math.round((minimoDe.get(codigo) * 1.2) / 5000) * 5000)
  if (SIN_TARIFA[nombre]) return SIN_TARIFA[nombre]
  return falla(`"${nombre}" no tiene tarifa ni precio de ejemplo`)
}

// Sugerencias hallazgo -> tratamientos: solo las obvias. El resto lo arma la clínica.
const ENDO = ['Endodoncia en diente anterior', 'Endodoncia en premolar', 'Endodoncia en molar']
const ORTO = ['Ortodoncia con brackets metálicos', 'Ortodoncia con brackets estéticos', 'Alineadores transparentes (hasta 12)', 'Alineadores transparentes (hasta 25)']
const SUGERENCIAS = {
  'Caries': ['Resina simple', 'Resina compleja'],
  'Mancha blanca (caries incipiente)': ['Limpieza con flúor'],
  'Restauración filtrada o en mal estado': ['Resina simple', 'Resina compleja'],
  'Diente fracturado o fisurado': ['Reconstrucción por fractura'],
  'Desgaste en el cuello del diente': ['Resina cervical'],
  'Cambio de color del diente': ['Blanqueamiento en consultorio', 'Blanqueamiento en casa'],
  'Nervio inflamado (pulpitis)': ENDO,
  'Nervio sin vida (necrosis pulpar)': ENDO,
  'Infección en la raíz (absceso)': ENDO,
  'Diente con tratamiento de nervio previo': ['Retratamiento de endodoncia'],
  'Raíz remanente': ['Extracción simple', 'Extracción compleja'],
  'Corona o puente en mal estado': ['Corona de porcelana o zirconio', 'Corona de metal y porcelana', 'Corona metálica'],
  'Caries en diente de leche': ['Resina simple', 'Pulpotomía', 'Corona de acero para diente de leche'],
  'Diente ausente': ['Implante dental', 'Prótesis parcial removible'],
  'Diente retenido o impactado': ['Exposición de diente retenido'],
  'Tercer molar (muela del juicio)': ['Extracción de muela del juicio'],
  'Placa y sarro': ['Limpieza con raspado'],
  'Gingivitis': ['Limpieza con raspado'],
  'Periodontitis': ['Raspado y alisado radicular', 'Cirugía periodontal'],
  'Lesión en la punta de la raíz (lesión apical)': [...ENDO, 'Retratamiento de endodoncia'],
  'Instrumento roto en el conducto': ['Retratamiento de endodoncia'],
  'Agrandamiento de la encía (hiperplasia gingival)': ['Cirugía periodontal', 'Limpieza con raspado'],
  'Diente impactado con infección': ['Extracción compleja', 'Exposición de diente retenido'],
  'Apiñamiento dental': ORTO,
  'Espacios entre dientes (diastema)': ORTO,
  'Diente rotado (giroversión)': ORTO,
  'Maloclusión Clase I': ORTO,
  'Maloclusión Clase II': ORTO,
  'Maloclusión Clase III': ORTO,
  'Mordida abierta': ORTO,
  'Mordida profunda': ORTO,
  'Mordida cruzada anterior': ORTO,
  'Mordida cruzada posterior': ORTO,
  'Resalte aumentado': ORTO,
  'Desvío de la línea media': ORTO,
  'Bruxismo': ['Placa de descanso (miorrelajante)'],
  'Trastorno de la articulación (ATM)': ['Placa de descanso (miorrelajante)'],
  'Dientes pequeños o de forma irregular': ['Carilla de resina directa', 'Carilla de resina indirecta', 'Carilla de porcelana'],
  'Pérdida de volumen o líneas de expresión': ['Toxina botulínica', 'Ácido hialurónico (relleno)'],
}
const pares = Object.entries(SUGERENCIAS).flatMap(([h, ts]) => ts.map((t) => [h, t]))
for (const [h, t] of pares) {
  if (!nombresH.has(h)) falla(`sugerencia: el hallazgo "${h}" no existe`)
  if (!nombresT.has(t)) falla(`sugerencia: el tratamiento "${t}" no existe`)
}

const filasTarifas = tarifas.map((t) => `(${q(t.codigo)}, ${q(t.descripcion)}, ${q(t.unidad)}, ${Number(t.minimo)}, ${q(t.vigente_desde)}, ${q(t.fuente)})`)
// Cada celda lleva su tipo: así una columna que viene vacía en todas las filas no queda sin tipo.
const texto = (v) => (v ? q(v) : 'null::text')
const opcionesSql = (h) => (h.opciones ? `array[${h.opciones.map(q).join(', ')}]::text[]` : "'{}'::text[]")
const metaHallazgo = (h) => `${q(h.pestana)}::text, ${texto(h.opcionTipo)}, ${opcionesSql(h)}, ${texto(h.dibujo)}, ${h.libre ? 'true' : 'false'}, ${h.dientes_opcionales ? 'true' : 'false'}, ${h.caras_opcionales ? 'true' : 'false'}`
const filasHallazgos = hallazgos.map((h) => `(${q(h.grupo)}, ${q(h.nombre)}, ${si(h.usa_dientes, h.nombre)}, ${si(h.usa_caras, h.nombre)}, ${q(h.texto)}, ${metaHallazgo(h)})`)
const filasMetaHallazgos = hallazgos.map((h) => `(${q(h.nombre)}, ${metaHallazgo(h)})`)
// Los 17 hallazgos que la 0029 agrega al catálogo de fábrica (la 0024 trajo los otros 43). Una clínica que ya tenía catálogo recibe SOLO estos.
const NUEVOS_EN_0029 = ['Diente muy destruido', 'Agrandamiento de la encía (hiperplasia gingival)', 'Seno maxilar bajo (neumatizado)', 'Lesión en la punta de la raíz (lesión apical)', 'Instrumento roto en el conducto', 'Reabsorción de la raíz', 'Implante existente', 'Diente impactado con infección', 'Restauración existente', 'Poste dentro de la raíz', 'Dientes unidos con férula (ferulización)', 'Carilla existente', 'Corona existente', 'Onlay existente', 'Puente existente', 'Prótesis existente', 'Otro diagnóstico']
for (const n of NUEVOS_EN_0029) if (!nombresH.has(n)) falla(`NUEVOS_EN_0029: "${n}" no está en hallazgos.md`)
const filasNuevos = hallazgos.filter((h) => NUEVOS_EN_0029.includes(h.nombre)).map((h) => `(${q(h.grupo)}, ${q(h.nombre)}, ${si(h.usa_dientes, h.nombre)}, ${si(h.usa_caras, h.nombre)}, ${q(h.texto)}, ${metaHallazgo(h)})`)
const filasSugerenciasNuevos = pares.filter(([h]) => NUEVOS_EN_0029.includes(h)).map(([h, t]) => `(${q(h)}, ${q(t)})`)
const filasTratamientos = tratamientos.map((t) => `(${q(t.grupo)}, ${q(t.nombre)}, ${q(t.unidad)}, ${precioEjemplo(t.nombre)}, ${q(t.texto)}, ${texto(t.dibujo)})`)
const filasMetaTratamientos = tratamientos.filter((t) => t.dibujo).map((t) => `(${q(t.nombre)}, ${q(t.dibujo)})`)
const filasSugerencias = pares.map(([h, t]) => `(${q(h)}, ${q(t)})`)
const filasEquivalencias = mapeo.filter((m) => m.tarifa_codigo).map((m) => `(${q(m.tratamiento)}, ${q(m.tarifa_codigo)})`)
const lineas = (filas) => filas.map((f) => '    ' + f).join(',\n')

const tarifasSql = (conflicto) => `  insert into public.tarifas_colegio (codigo, descripcion, unidad, minimo, vigente_desde, fuente) values
${lineas(filasTarifas)}
  ${conflicto};
`
const SOBRESCRIBE = `on conflict (codigo) do update set descripcion = excluded.descripcion, unidad = excluded.unidad, minimo = excluded.minimo, vigente_desde = excluded.vigente_desde, fuente = excluded.fuente`
// Dentro de la función las tarifas del Colegio solo se agregan si faltan: una clínica nueva no debe devolver a valores viejos una tabla común que ya se actualizó.
const cuerpo = `  -- Tabla común del Colegio: solo agrega las que faltan (la actualización de valores es de catalogo.sql, que se corre a mano).
${tarifasSql('on conflict (codigo) do nothing')}
  -- "where not exists" por nombre aunque esté borrado: lo que la clínica borró no se vuelve a crear.
  insert into public.hallazgos (clinica_id, grupo, nombre, usa_dientes, usa_caras, texto_paciente, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
  select c, v.grupo, v.nombre, v.usa_dientes, v.usa_caras, v.texto, v.pestana, v.opcion_tipo, v.opciones, v.dibujo, v.libre, v.dientes_opcionales, v.caras_opcionales from (values
${lineas(filasHallazgos)}
  ) as v (grupo, nombre, usa_dientes, usa_caras, texto, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
  where not exists (select 1 from public.hallazgos x where x.clinica_id = c and x.nombre = v.nombre);

  -- Un hallazgo que ya existía se clasifica una sola vez (mientras no tenga pestaña): lo que la clínica ya clasificó no se pisa.
  update public.hallazgos h set pestana = v.pestana, opcion_tipo = v.opcion_tipo, opciones = v.opciones, dibujo = coalesce(h.dibujo, v.dibujo), libre = v.libre,
    usa_dientes = h.usa_dientes or v.dientes_opcionales, dientes_opcionales = v.dientes_opcionales, caras_opcionales = v.caras_opcionales and h.usa_caras -- una clínica con ese hallazgo sin caras no rompe el check: solo se queda sin caras opcionales
  from (values
${lineas(filasMetaHallazgos)}
  ) as v (nombre, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
  where h.clinica_id = c and h.nombre = v.nombre and h.borrado_en is null and h.pestana is null;

  insert into public.tratamientos (clinica_id, grupo, nombre, unidad, precio, texto_paciente, dibujo)
  select c, v.grupo, v.nombre, v.unidad, v.precio, v.texto, v.dibujo from (values
${lineas(filasTratamientos)}
  ) as v (grupo, nombre, unidad, precio, texto, dibujo)
  where not exists (select 1 from public.tratamientos x where x.clinica_id = c and x.nombre = v.nombre);

  update public.tratamientos t set dibujo = v.dibujo
  from (values
${lineas(filasMetaTratamientos)}
  ) as v (nombre, dibujo)
  where t.clinica_id = c and t.nombre = v.nombre and t.borrado_en is null and t.dibujo is null;

  insert into public.hallazgo_tratamiento (clinica_id, hallazgo_id, tratamiento_id)
  select c, h.id, t.id from (values
${lineas(filasSugerencias)}
  ) as v (hallazgo, tratamiento)
  join public.hallazgos h on h.clinica_id = c and h.nombre = v.hallazgo and h.borrado_en is null
  join public.tratamientos t on t.clinica_id = c and t.nombre = v.tratamiento and t.borrado_en is null
  on conflict (hallazgo_id, tratamiento_id) do nothing;

  insert into public.tratamiento_tarifa (clinica_id, tratamiento_id, tarifa_codigo)
  select c, t.id, v.codigo from (values
${lineas(filasEquivalencias)}
  ) as v (tratamiento, codigo)
  join public.tratamientos t on t.clinica_id = c and t.nombre = v.tratamiento and t.borrado_en is null
  on conflict (tratamiento_id, tarifa_codigo) do nothing;
`

const NUEVA_VERSION = String.raw`create or replace function public.nueva_version(plan_id uuid) returns uuid
language plpgsql set search_path = '' as $$
#variable_conflict use_column
declare
  origen uuid := plan_id;
  p public.planes;
  nuevo uuid;
  existente uuid;
  e public.etapas;
  nueva_etapa uuid;
begin
  select * into p from public.planes where id = origen and borrado_en is null for update;
  if not found then raise exception 'No encontramos este plan.'; end if;
  if p.estado not in ('enviado', 'aceptado', 'rechazado', 'vencido') then
    raise exception 'Solo un plan ya enviado se versiona; los demás se editan directamente.';
  end if;
  select id into existente from public.planes where plan_anterior_id = origen and borrado_en is null order by version desc limit 1;
  if found then return existente; end if;

  insert into public.planes (clinica_id, paciente_id, nombre, version, plan_anterior_id, vigencia_dias, descuento_nombre, descuento_tipo, descuento_valor, anexos_elegidos)
  values (p.clinica_id, p.paciente_id, p.nombre, p.version + 1, origen, p.vigencia_dias, p.descuento_nombre, p.descuento_tipo, p.descuento_valor, p.anexos_elegidos)
  returning id into nuevo;

  for e in select * from public.etapas where plan_id = origen and borrado_en is null order by orden loop
    insert into public.etapas (clinica_id, plan_id, orden, nombre, descripcion, descuento_nombre, descuento_tipo, descuento_valor)
    values (e.clinica_id, nuevo, e.orden, e.nombre, e.descripcion, e.descuento_nombre, e.descuento_tipo, e.descuento_valor)
    returning id into nueva_etapa;
    insert into public.items (clinica_id, etapa_id, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota, dibujo)
    select clinica_id, nueva_etapa, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota, dibujo
    from public.items where etapa_id = e.id and borrado_en is null;
  end loop;

  insert into public.diagnosticos (clinica_id, plan_id, hallazgo_id, dientes, caras, observaciones, nota_interna, opcion, nombre_libre, orden, creado_en)
  select clinica_id, nuevo, hallazgo_id, dientes, caras, observaciones, nota_interna, opcion, nombre_libre, orden, creado_en from public.diagnosticos where plan_id = origen and borrado_en is null;
  insert into public.ortodoncia (clinica_id, plan_id, clase, problemas, perfil, atm, cara_inferior, observaciones)
  select clinica_id, nuevo, clase, problemas, perfil, atm, cara_inferior, observaciones from public.ortodoncia where plan_id = origen and borrado_en is null;
  return nuevo;
end
$$;
`
const PEST = PESTANAS.map((p) => q(p.id)).join(', ')
const IDS_OPCION = Object.keys(TEXTO_OPCION).map(q).join(', ')
const cuerpoValores = (() => {
  const celda = (v) => (v == null ? 'null::text' : q(v))
  const filas = filasDeFabrica().map((f) => `(${celda(f.tipo)}, ${celda(f.subtipo)}, ${celda(f.eje)}, ${f.orden}, ${q(f.unidad)}, ${celda(f.enlace)}, ${celda(f.dibujo)})`)
  return `  insert into public.valores (clinica_id, tipo, subtipo, eje, orden, unidad, tratamiento_id, precio, dibujo)
  select clinica, v.tipo, v.subtipo, v.eje, v.orden, coalesce(t.unidad, v.unidad), t.id, null, v.dibujo
  from (values
${lineas(filas)}
  ) as v (tipo, subtipo, eje, orden, unidad, enlace, dibujo)
  left join public.tratamientos t
    on t.clinica_id = clinica and t.borrado_en is null and v.enlace is not null and t.nombre = v.enlace
  where not exists (
    select 1 from public.valores x
    where x.clinica_id = clinica and x.tipo = v.tipo and x.subtipo is not distinct from v.subtipo
  );

  -- Una fila que ya existía recibe su clave de dibujo una sola vez: la que ya la tiene no se pisa.
  update public.valores x set dibujo = v.dibujo
  from (values
${lineas(filas.filter((f) => !f.endsWith('null::text)')))}
  ) as v (tipo, subtipo, eje, orden, unidad, enlace, dibujo)
  where x.clinica_id = clinica and x.tipo = v.tipo and x.subtipo is not distinct from v.subtipo and x.borrado_en is null and x.dibujo is null;
`
})()

const funcion = `-- GENERADO por scripts/cargar-catalogo.mjs desde la carpeta contenido/ y src/lib/valores.ts. No editar a mano: se vuelve a generar (mientras no esté aplicada en la nube).
-- Tanda 6: el diagnóstico por pestañas. SOLO aditiva: columnas y filas nuevas; lo que el código de antes lee sigue igual.

-- 1. Hallazgos: pestaña del diagnóstico, la opción que piden al marcarlos (grado, estado o ubicación, con sus valores) y el diagnóstico libre ("Otro").
--    pestana vacía = nunca se clasificó (la carga base lo clasifica una sola vez). La clave de dibujo es corta y fija: el dibujo no depende del nombre.
alter table public.hallazgos
  add column pestana text check (pestana in (${PEST})),
  add column opcion_tipo text check (opcion_tipo in ('grado', 'estado', 'ubicacion')),
  add column opciones text[] not null default '{}' check (opciones <@ array[${IDS_OPCION}]::text[]),
  add column libre boolean not null default false,
  add column dientes_opcionales boolean not null default false,
  add column caras_opcionales boolean not null default false,
  add constraint hallazgos_opcionales_con_uso check ((not dientes_opcionales or usa_dientes) and (not caras_opcionales or usa_caras)),
  add constraint hallazgos_opcion_completa check ((opcion_tipo is null) = (cardinality(opciones) = 0)),
  add constraint hallazgos_dibujo_corto check (dibujo is null or dibujo ~ '^[a-z][a-z0-9_]{0,23}$');

alter table public.tratamientos add column dibujo text check (dibujo is null or dibujo ~ '^[a-z][a-z0-9_]{0,23}$');
alter table public.valores add column dibujo text check (dibujo is null or dibujo ~ '^[a-z][a-z0-9_]{0,23}$');
-- La línea del plan guarda su propia clave (como guarda su precio y su nombre): lo que cambie el catálogo después no mueve este plan.
alter table public.items add column dibujo text check (dibujo is null or dibujo ~ '^[a-z][a-z0-9_]{0,23}$');

-- 2. Diagnósticos: la opción elegida, el nombre libre y el orden de la lista (se guarda; antes salía por fecha de creación).
alter table public.diagnosticos
  add column opcion text,
  add column nombre_libre text check (nombre_libre is null or (btrim(nombre_libre) <> '' and length(nombre_libre) <= 120)),
  add column orden int;

-- Los diagnósticos que ya existían conservan su orden de antes (por fecha de creación). Sin los disparadores propios de la tabla: tocar estas filas no debe
-- devolver ningún plan aprobado a borrador, subir su versión de contenido, ni chocar con la guardia de un plan ya enviado. Se apagan y se prenden por su
-- nombre dentro de esta misma transacción (solo pide ser dueño de la tabla; si algo falla, la transacción entera se deshace y quedan prendidos).
alter table public.diagnosticos disable trigger diagnosticos_vuelve_a_borrador;
alter table public.diagnosticos disable trigger diagnosticos_plan_cerrado;
alter table public.diagnosticos disable trigger diagnosticos_bitacora;
update public.diagnosticos d set orden = r.n
from (select id, row_number() over (partition by plan_id order by creado_en, id) as n from public.diagnosticos) r
where r.id = d.id;
alter table public.diagnosticos enable trigger diagnosticos_vuelve_a_borrador;
alter table public.diagnosticos enable trigger diagnosticos_plan_cerrado;
alter table public.diagnosticos enable trigger diagnosticos_bitacora;
alter table public.diagnosticos alter column orden set not null, add constraint diagnosticos_orden_positivo check (orden >= 1);

-- Un diagnóstico nuevo va al final de su plan si no trae orden.
create function public.diagnosticos_orden_inicial() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.orden is null then
    select coalesce(max(orden), 0) + 1 into new.orden from public.diagnosticos where plan_id = new.plan_id and borrado_en is null;
  end if;
  return new;
end
$$;
create trigger diagnosticos_orden before insert on public.diagnosticos for each row execute function public.diagnosticos_orden_inicial();

-- La opción guardada es una de las que su hallazgo permite (o ninguna); solo el diagnóstico libre puede llevar un nombre propio.
-- La base NO exige el nombre del libre: la versión 1.3.0 de la app (que sigue corriendo un tiempo contra esta base) inserta "Otro diagnóstico" sin él; la pantalla nueva sí lo pide.
-- Solo se revisa cuando cambia el hallazgo, la opción o el nombre: editar una nota de un plan viejo no se frena por esto.
create function public.diagnosticos_opcion_valida() returns trigger
language plpgsql set search_path = '' as $$
declare h public.hallazgos;
begin
  if tg_op = 'UPDATE' and new.hallazgo_id = old.hallazgo_id and new.opcion is not distinct from old.opcion and new.nombre_libre is not distinct from old.nombre_libre then return new; end if;
  select * into h from public.hallazgos where id = new.hallazgo_id;
  if new.opcion is not null and not (new.opcion = any (h.opciones)) then raise exception 'Esa opción no corresponde a este hallazgo.'; end if;
  if not h.libre and new.nombre_libre is not null then raise exception 'Solo el diagnóstico libre lleva un nombre propio.'; end if;
  return new;
end
$$;
create trigger diagnosticos_opcion_valida before insert or update on public.diagnosticos for each row execute function public.diagnosticos_opcion_valida();

-- Reordenar es una sola operación: la lista tiene que ser exactamente la del plan (ni una de más ni una de menos) o no se guarda nada.
-- Corre con los permisos de quien llama: la asistente y el doctor reordenan; un plan enviado se rechaza por su guardia de siempre.
create function public.reordenar_diagnosticos(plan uuid, ids uuid[]) returns void
language plpgsql set search_path = '' as $$
begin
  if (select array_agg(id order by id) from public.diagnosticos where plan_id = plan and borrado_en is null)
     is distinct from (select array_agg(i order by i) from unnest(ids) as i) then
    raise exception 'La lista no coincide con el diagnóstico de este plan.';
  end if;
  update public.diagnosticos d set orden = p.n::int
  from unnest(ids) with ordinality as p (id, n)
  where d.id = p.id and d.plan_id = plan and d.orden is distinct from p.n::int;
end
$$;
revoke execute on function public.reordenar_diagnosticos(uuid, uuid[]) from public, anon;
grant execute on function public.reordenar_diagnosticos(uuid, uuid[]) to authenticated;

-- 3. Ortodoncia: parte inferior de la cara y dolor de los músculos de la cara (el resto de las listas no cambia).
alter table public.ortodoncia add column cara_inferior text check (cara_inferior in ('corta', 'alargada'));
alter table public.ortodoncia drop constraint ortodoncia_atm_check;
alter table public.ortodoncia add constraint ortodoncia_atm_check check (atm <@ array['bruxismo', 'chasquido', 'dolor', 'apertura_limitada', 'dolor_muscular']);

-- 4. Versionar un plan enviado copia las columnas una por una: sale lo mismo que en 0022, más opción, nombre libre, orden, cara inferior y la clave de dibujo de cada línea.
${NUEVA_VERSION}
-- 5. El catálogo base (versión con pestaña, opción y clave de dibujo). Es SOLO para una clínica nueva: en una que ya tiene catálogo y renombró algo, crearía duplicados. Las clínicas existentes se actualizan con public.actualizar_catalogo_existente.
create or replace function public.cargar_catalogo_base(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $carga$
declare c uuid := clinica;
begin
${cuerpo}end
$carga$;
revoke execute on function public.cargar_catalogo_base(uuid) from public, anon, authenticated;
grant execute on function public.cargar_catalogo_base(uuid) to service_role;

-- Los precios de Valores y las claves de dibujo de fábrica (la lista es la de src/lib/valores.ts).
create or replace function public.cargar_valores_base(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $valores$
begin
${cuerpoValores}end
$valores$;
revoke execute on function public.cargar_valores_base(uuid) from public, anon, authenticated;
grant execute on function public.cargar_valores_base(uuid) to service_role;

-- 6. Las clínicas que YA tienen catálogo. Aquí NO se vuelve a correr la carga base: esa busca por nombre y, si la clínica renombró "Caries" a "Caries dental",
--    crearía otra "Caries" (y otra "Resina simple", con precio de ejemplo) y dejaría la renombrada sin pestaña. Esta función hace solo lo seguro:
--    (a) agrega los hallazgos NUEVOS de esta versión si no existe ya uno con ese nombre (borrado o no: lo que la clínica borró no se revive),
--    (b) clasifica (pestaña, opción, clave de dibujo) SOLO a los que conservan su nombre de fábrica y todavía no tienen pestaña,
--    (c) pone la clave de dibujo a los tratamientos que conservan su nombre de fábrica y no la tienen. Nunca crea tratamientos ni hallazgos viejos de fábrica.
--    Un hallazgo renombrado queda sin clasificar (la pantalla lo muestra en "Otro") y el doctor lo clasifica desde Tratamientos > Hallazgos.
create or replace function public.actualizar_catalogo_existente(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $act$
declare c uuid := clinica;
begin
  with nuevos as (
    insert into public.hallazgos (clinica_id, grupo, nombre, usa_dientes, usa_caras, texto_paciente, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
    select c, v.grupo, v.nombre, v.usa_dientes, v.usa_caras, v.texto, v.pestana, v.opcion_tipo, v.opciones, v.dibujo, v.libre, v.dientes_opcionales, v.caras_opcionales from (values
${lineas(filasNuevos)}
    ) as v (grupo, nombre, usa_dientes, usa_caras, texto, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
    where not exists (select 1 from public.hallazgos x where x.clinica_id = c and x.nombre = v.nombre)
    returning id, nombre
  )
  -- Los tratamientos sugeridos de los hallazgos recién agregados (los que existan con su nombre de fábrica y sigan vivos).
  insert into public.hallazgo_tratamiento (clinica_id, hallazgo_id, tratamiento_id)
  select c, n.id, t.id from (values
${lineas(filasSugerenciasNuevos)}
  ) as v (hallazgo, tratamiento)
  join nuevos n on n.nombre = v.hallazgo
  join public.tratamientos t on t.clinica_id = c and t.nombre = v.tratamiento and t.borrado_en is null
  on conflict (hallazgo_id, tratamiento_id) do nothing;

  update public.hallazgos h set pestana = v.pestana, opcion_tipo = v.opcion_tipo, opciones = v.opciones, dibujo = coalesce(h.dibujo, v.dibujo), libre = v.libre,
    usa_dientes = h.usa_dientes or v.dientes_opcionales, dientes_opcionales = v.dientes_opcionales, caras_opcionales = v.caras_opcionales and h.usa_caras -- una clínica con ese hallazgo sin caras no rompe el check: solo se queda sin caras opcionales
  from (values
${lineas(filasMetaHallazgos)}
  ) as v (nombre, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
  where h.clinica_id = c and h.nombre = v.nombre and h.borrado_en is null and h.pestana is null;

  update public.tratamientos t set dibujo = v.dibujo
  from (values
${lineas(filasMetaTratamientos)}
  ) as v (nombre, dibujo)
  where t.clinica_id = c and t.nombre = v.nombre and t.borrado_en is null and t.dibujo is null;
end
$act$;
revoke execute on function public.actualizar_catalogo_existente(uuid) from public, anon, authenticated;
grant execute on function public.actualizar_catalogo_existente(uuid) to service_role;

do $carga$
declare c uuid;
begin
  for c in select id from public.clinicas where borrado_en is null and exists (select 1 from public.hallazgos h where h.clinica_id = clinicas.id) loop
    perform public.actualizar_catalogo_existente(c);
    perform public.cargar_valores_base(c); -- sus filas ya existen: solo reciben la clave de dibujo que les falta
  end loop;
end
$carga$;
`
const sql = `-- GENERADO por scripts/cargar-catalogo.mjs desde la carpeta contenido/. No editar a mano: se vuelve a generar.
-- Carga el catálogo de ${CLINICA} con public.cargar_catalogo_base (migración 0024). Es SOLO para una clínica nueva: en una que ya tiene catálogo y renombró algo, crearía duplicados. Las clínicas existentes se actualizan con public.actualizar_catalogo_existente.
do $carga$
declare c uuid;
begin
  select id into c from public.clinicas where nombre = ${q(CLINICA)} and borrado_en is null;
  if c is null then raise exception 'No existe la clínica ${CLINICA}'; end if;
  -- Aquí sí se actualizan las tarifas del Colegio con lo del archivo (esto se corre a mano; el alta de clínicas nuevas no toca los valores que ya existen).
${tarifasSql(SOBRESCRIBE)}
  perform public.cargar_catalogo_base(c);
  perform public.cargar_valores_base(c);
end
$carga$;
`

// ── 0030: textos originales y biblioteca de documentos (tandas 5 y 11) ─────────────────────────────────────────────────────
// Los documentos de fábrica, en el orden en que salen en el documento del paciente. El archivo de contenido/ es la fuente: la migración, src/contenido/ y las pruebas salen de él.
const DOCUMENTOS = [
  { clave: 'consentimiento-ortodoncia', titulo: 'Consentimiento de ortodoncia', archivo: 'consentimiento-ortodoncia.md' },
  { clave: 'opciones-pago', titulo: 'Opciones de pago', archivo: 'opciones-pago.md' },
  { clave: 'aviso-informativo', titulo: 'Aviso informativo', archivo: 'aviso-informativo.md' },
  { clave: 'consentimiento-endodoncia', titulo: 'Consentimiento de endodoncia', archivo: 'consentimiento-endodoncia.md' },
  { clave: 'consentimiento-implantes', titulo: 'Consentimiento de implantes', archivo: 'consentimiento-implantes.md' },
  { clave: 'garantias', titulo: 'Garantías', archivo: 'garantias.md' },
  { clave: 'programa-mantenimiento', titulo: 'Programa de mantenimiento', archivo: 'programa-mantenimiento.md' },
]
for (const d of DOCUMENTOS) {
  d.texto = leer(d.archivo).trimEnd()
  if (d.texto.includes('—')) falla(`${d.archivo}: hay un guion largo (—)`)
  if (d.texto.includes('$anexo$')) falla(`${d.archivo}: trae $anexo$ y rompería la migración`)
  const mal = revisarAnexo(d.clave, d.texto)
  if (mal) falla(`${d.archivo}: ${mal}`)
}
const CLAVES_DOCUMENTO = DOCUMENTOS.map((d) => q(d.clave)).join(', ')
const filasDocumentos = DOCUMENTOS.map((d, i) => `    (${i + 1}, ${q(d.clave)}, ${q(d.titulo)}, $anexo$${d.texto}$anexo$)`).join(',\n')
const filasOriginales = (lista) => lista.map((b) => `    (${q(b.nombre)}, ${q(b.texto)})`).join(',\n')

const migracion0030 = `-- GENERADO por scripts/cargar-catalogo.mjs desde la carpeta contenido/. No editar a mano: se vuelve a generar (mientras no esté aplicada en la nube).
-- Tandas 5 y 11. SOLO aditiva: una columna nueva en hallazgos y tratamientos, una clave más permitida en anexos y funciones que se envuelven o se reemplazan sin quitarles nada.
-- La versión 1.3.0 de la app (que sigue corriendo contra esta base) no lee ni escribe nada de lo nuevo, y los documentos nuevos le aparecen en su lista de anexos sin quedar elegidos.

-- 1. El texto original (de fábrica) de cada hallazgo y tratamiento, para "Volver al texto original". null = lo creó la clínica: no tiene a qué volver.
alter table public.hallazgos add column texto_original text;
alter table public.tratamientos add column texto_original text;

-- Solo la base escribe el original (al cargar el catálogo): una persona con sesión no lo cambia desde la API, porque entonces "volver al original" podría volver a cualquier cosa.
create function public.texto_original_de_fabrica() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.texto_original := case when tg_op = 'INSERT' then null else old.texto_original end;
  end if;
  return new;
end
$$;
create trigger hallazgos_texto_original before insert or update on public.hallazgos for each row execute function public.texto_original_de_fabrica();
create trigger tratamientos_texto_original before insert or update on public.tratamientos for each row execute function public.texto_original_de_fabrica();

-- Pone el original SOLO donde el nombre sigue siendo el de fábrica y todavía no lo tiene. Lo que la clínica renombró o creó queda sin original; su texto editado NO se toca.
-- Se puede correr cuantas veces se quiera: la segunda no cambia nada.
create function public.fijar_textos_originales(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $fijar$
begin
  update public.hallazgos h set texto_original = v.texto
  from (values
${filasOriginales(hallazgos)}
  ) as v (nombre, texto)
  where h.clinica_id = clinica and h.nombre = v.nombre and h.texto_original is null;

  update public.tratamientos t set texto_original = v.texto
  from (values
${filasOriginales(tratamientos)}
  ) as v (nombre, texto)
  where t.clinica_id = clinica and t.nombre = v.nombre and t.texto_original is null;
end
$fijar$;
revoke execute on function public.fijar_textos_originales(uuid) from public, anon, authenticated;
grant execute on function public.fijar_textos_originales(uuid) to service_role;

-- La carga de una clínica nueva y la actualización de una existente (0029) quedan como estaban y se les suma este paso al final.
alter function public.cargar_catalogo_base(uuid) rename to cargar_catalogo_base_inicial;
create function public.cargar_catalogo_base(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.cargar_catalogo_base_inicial(clinica);
  perform public.fijar_textos_originales(clinica);
end
$$;
revoke execute on function public.cargar_catalogo_base(uuid) from public, anon, authenticated;
grant execute on function public.cargar_catalogo_base(uuid) to service_role;

alter function public.actualizar_catalogo_existente(uuid) rename to actualizar_catalogo_existente_inicial;
create function public.actualizar_catalogo_existente(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.actualizar_catalogo_existente_inicial(clinica);
  perform public.fijar_textos_originales(clinica);
end
$$;
revoke execute on function public.actualizar_catalogo_existente(uuid) from public, anon, authenticated;
grant execute on function public.actualizar_catalogo_existente(uuid) to service_role;

-- 2. La biblioteca de documentos: cinco documentos de fábrica más. La clave permitida pasa de 2 a 7 (ampliar no rompe lo que ya está).
alter table public.anexos drop constraint anexos_clave_check;
alter table public.anexos add constraint anexos_clave_check check (clave in (${CLAVES_DOCUMENTO}));

-- Los documentos de fábrica, tal cual los archivos de contenido/ (la prueba src/documento/anexos.check.mjs vigila que sigan idénticos).
-- Se llama una vez por clínica. Un documento que la clínica ya tiene (por su clave, archivado o no) NO se vuelve a cargar: ni se pisa lo que editó ni revive lo que archivó.
-- Si la clínica tiene uno propio con el mismo nombre, el de fábrica no entra (dos activos con el mismo nombre confundirían al elegirlos en el plan).
create or replace function public.cargar_anexos_de_fabrica(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $fn$
begin
  insert into public.anexos (clinica_id, clave, titulo, texto)
  select clinica, v.clave, v.titulo, v.texto from (values
${filasDocumentos}
  ) as v (orden, clave, titulo, texto)
  where not exists (select 1 from public.anexos x where x.clinica_id = clinica and x.clave = v.clave)
  order by v.orden -- el orden del documento sale de creado_en: se insertan en el orden de esta lista
  on conflict do nothing;
end
$fn$;
revoke execute on function public.cargar_anexos_de_fabrica(uuid) from public, anon, authenticated;

-- 3. Las clínicas que ya existen reciben los documentos nuevos y los textos originales. Los documentos nuevos nacen como borrador y sin elegir en los planes.
do $carga$
declare c uuid;
begin
  for c in select id from public.clinicas where borrado_en is null loop
    perform public.cargar_anexos_de_fabrica(c);
    perform public.fijar_textos_originales(c);
  end loop;
end
$carga$;
`
writeFileSync(resolve(APP, 'supabase/migrations/0030_textos_y_documentos.sql'), migracion0030)
for (const d of DOCUMENTOS) copyFileSync(resolve(CONTENIDO, d.archivo), resolve(APP, 'src/contenido', d.archivo))


writeFileSync(resolve(APP, 'supabase/migrations/0029_diagnostico_por_pestanas.sql'), funcion)
writeFileSync(resolve(APP, 'supabase/catalogo.sql'), sql)
// Los textos que imprime la app: el consentimiento de datos (pantalla) y, en el PDF del presupuesto, el de ortodoncia y las opciones de pago.
for (const f of ['consentimiento-datos.md', 'consentimiento-ortodoncia.md', 'opciones-pago.md']) copyFileSync(resolve(CONTENIDO, f), resolve(APP, 'src/contenido', f))
console.log(`supabase/catalogo.sql: ${hallazgos.length} hallazgos, ${tratamientos.length} tratamientos, ${tarifas.length} tarifas, ${pares.length} sugerencias, ${filasEquivalencias.length} equivalencias`)
