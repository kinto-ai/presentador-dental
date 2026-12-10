import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { contrasteConBlanco } from '../../documento/color'
import { FORMATOS_FOTOS, INTERRUPTORES, MAX_CASILLAS, PALETA, TITULO_FOTOS, TIPOS_FOTO, esHex, formatoDe, type FormatoFotos, type IdInterruptor, type ReporteDocumento } from '../../documento/reporte'
import type { DatosPresupuesto } from '../../documento/tipos'
import { campo, Chip, Interruptor, tarjeta, botonSecundario } from '../../ui'

type Anexos = DatosPresupuesto['anexos']

const AYUDA: Record<string, string> = { 'consentimiento-ortodoncia': 'Se marca solo si el plan tiene ortodoncia.', 'opciones-pago': 'Contado y, si hay ortodoncia en cuotas, cómo se paga. Lleva montos: sale solo con los precios y el total prendidos.',
  'consentimiento-endodoncia': 'Para tratamientos de conducto.', 'consentimiento-implantes': 'Para implantes dentales.', 'aviso-informativo': 'Cómo se preparó el plan y qué se hace con los datos.',
  'garantias': 'Qué cubre la garantía de los tratamientos.', 'programa-mantenimiento': 'Los controles para cuidar el tratamiento.' }

const PASOS = [{ n: 1, titulo: 'Diagnóstico' }, { n: 2, titulo: 'Plan y precios' }, { n: 3, titulo: 'Anexos y fotos' }, { n: 4, titulo: 'Estilo' }] as const

export type AccionesContenido = {
  onOpcion: (id: IdInterruptor, valor: boolean) => void
  onAnexo: (id: string, elegido: boolean) => void
  onColor: (hex: string | null) => void
  onFormato: (id: FormatoFotos | null) => void
  onTitulo: (titulo: string) => void
  onFoto: (casilla: number, archivo: File) => void
  onLeyenda: (casilla: number, texto: string) => void
  onQuitar: (casilla: number) => void
}

/** Los cuatro pasos de lo que lleva el documento (diagnóstico, plan y precios, anexos y fotos, estilo). Cada cambio se guarda en el plan y la vista previa se rearma sola. */
export function ContenidoDocumento({ rep, anexos, colorClinica, montosEscritos, subiendo, acciones }: {
  rep: ReporteDocumento
  anexos: Anexos
  /** El color de la clínica: es donde parte un plan que no eligió otro. */
  colorClinica: string
  /** Dónde hay un monto escrito a mano (anexo, nota de una línea, descripción de una etapa): con los precios apagados seguiría saliendo. */
  montosEscritos: string[]
  subiendo: number | null
  acciones: AccionesContenido
}) {
  const [abierto, setAbierto] = useState<number>(1)
  const o = rep.opciones
  const fila = (id: IdInterruptor, sangria = false) => {
    const d = INTERRUPTORES.find((x) => x.id === id)!
    return <Interruptor key={id} titulo={d.titulo} ayuda={d.ayuda || undefined} activo={o[id]} sangria={sangria} onCambio={(v) => acciones.onOpcion(id, v)} />
  }
  return (
    <aside aria-label="Contenido del documento" className={`${tarjeta} flex flex-col p-2 sm:p-3`}>
      <h2 className="px-3 pb-1 pt-2 text-lg font-semibold">Contenido del documento</h2>
      {PASOS.map((p) => (
        <Paso key={p.n} n={p.n} titulo={p.titulo} abierto={abierto === p.n} onAbrir={() => setAbierto(abierto === p.n ? 0 : p.n)}>
          {p.n === 1 && <>{fila('rueda')}{fila('tres_dentaduras')}{fila('diagnostico')}</>}
          {p.n === 2 && (
            <>
              {fila('descripciones')}{fila('fechas')}{fila('precios')}
              {o.precios && <>{fila('precios_items', true)}{fila('precios_fases', true)}{fila('precio_total', true)}</>}
              {!o.precios && <p className="px-1 text-sm text-secundario">El documento sale sin ningún monto: ni los tratamientos, ni los subtotales, ni el total, ni las cuotas.</p>}
              {montosEscritos.length > 0 && (
                <p role="status" className="rounded-[10px] bg-aviso-fondo px-3 py-2 text-sm text-aviso">
                  Hay montos escritos a mano en {montosEscritos.join(', ')}. Con los montos apagados seguirían saliendo en el documento: corríjalos donde están.
                </p>
              )}
            </>
          )}
          {p.n === 3 && (
            <>
              <h3 className="px-1 pt-1 text-sm font-semibold text-secundario">Anexos</h3>
              {anexos.length === 0 && <p className="px-1 text-sm text-secundario">La clínica no tiene anexos activos. Se suman en Documentos.</p>}
              {anexos.map((a) => (
                <label key={a.id} className="flex min-h-11 items-start gap-3 px-1 py-1.5">
                  <input type="checkbox" className="mt-1 size-5 shrink-0 accent-accion" checked={a.elegido} onChange={(e) => acciones.onAnexo(a.id, e.target.checked)} />
                  <span><span className="block font-medium">{a.titulo}</span>{AYUDA[a.clave ?? ''] && <span className="block text-sm text-secundario">{AYUDA[a.clave ?? '']}</span>}</span>
                </label>
              ))}
              <Fotos rep={rep} subiendo={subiendo} acciones={acciones} />
            </>
          )}
          {p.n === 4 && <Estilo color={rep.color} colorClinica={colorClinica} onColor={acciones.onColor} />}
        </Paso>
      ))}
    </aside>
  )
}

function Paso({ n, titulo, abierto, onAbrir, children }: { n: number; titulo: string; abierto: boolean; onAbrir: () => void; children: ReactNode }) {
  const id = useId()
  return (
    <section className="border-t border-linea first:border-t-0">
      <h3>
        <button type="button" aria-expanded={abierto} aria-controls={`${id}p`} onClick={onAbrir}
          className="flex min-h-12 w-full items-center gap-3 rounded-[12px] px-3 text-left font-semibold outline-none focus-visible:shadow-[0_0_0_3px_rgba(0,87,217,0.35)]">
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-info-fondo text-sm text-info">{n}</span>
          <span className="flex-1">{titulo}</span>
          <svg aria-hidden="true" viewBox="0 0 12 12" className={`size-3 shrink-0 text-secundario transition-transform duration-150 motion-reduce:transition-none ${abierto ? 'rotate-180' : ''}`}><path d="M2 4.5 6 8.5 10 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </h3>
      <div id={`${id}p`} hidden={!abierto} className="flex flex-col gap-1 px-3 pb-3">{children}</div>
    </section>
  )
}

// ── Paso 4: color ────────────────────────────────────────────────────────────────────────────────────────────────────────
function Estilo({ color, colorClinica, onColor }: { color: string | null; colorClinica: string; onColor: (hex: string | null) => void }) {
  const nombre = useId()
  const actual = (color ?? colorClinica).toUpperCase()
  const enPaleta = PALETA.some((c) => c.hex === actual)
  const [borrador, setBorrador] = useState(actual)
  const [error, setError] = useState('')
  useEffect(() => { setBorrador(actual); setError('') }, [actual])
  const selector = useRef<HTMLInputElement>(null)
  // El selector del navegador dispara "input" mientras se arrastra; solo se guarda al soltar (evento nativo "change").
  const guardar = useRef(onColor)
  guardar.current = onColor
  useEffect(() => {
    const el = selector.current
    if (!el) return
    const fin = () => guardar.current(el.value.toUpperCase())
    el.addEventListener('change', fin)
    return () => el.removeEventListener('change', fin)
  }, [])
  /** Aplica el código escrito: al salir del campo y también con Enter. */
  const aplicarBorrador = () => { if (borrador.toUpperCase() === actual) return; if (esHex(borrador)) onColor(borrador.toUpperCase()); else { setError('Use seis dígitos, como #1D5BBF.'); setBorrador(actual) } }
  const casilla = (valor: string | null, etiqueta: string, hex: string) => (
    <label key={etiqueta} className="relative grid size-11 place-items-center">
      <input type="radio" name={nombre} className="peer sr-only" aria-label={etiqueta} checked={valor === null ? color === null : color?.toUpperCase() === valor} onChange={() => onColor(valor)} />
      <span aria-hidden="true" className="size-8 rounded-full border border-black/15 shadow-[inset_0_0_0_2px_#fff] peer-checked:ring-2 peer-checked:ring-offset-2 peer-checked:ring-[#14171A] peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-accion" style={{ backgroundColor: hex }} />
    </label>
  )
  const poco = contrasteConBlanco(actual) < 4.5
  return (
    <>
      <p className="px-1 text-sm text-secundario">Pinta la franja de cada página y los títulos. Sin elegir, usa el color de la clínica.</p>
      <div role="radiogroup" aria-label="Color del documento" className="flex flex-wrap">
        {casilla(null, 'Color de la clínica', colorClinica)}
        {PALETA.map((c) => casilla(c.hex, c.nombre, c.hex))}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-1">
        <label className="flex items-center gap-2 text-sm font-medium">
          <span>Otro color</span>
          <input ref={selector} type="color" value={actual.toLowerCase()} onChange={(e) => setBorrador(e.target.value.toUpperCase())} className="h-11 w-14 cursor-pointer rounded-[10px] border border-campo bg-superficie p-1" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="sr-only">Código del color, como #1D5BBF</span>
          <input className={`${campo} w-28 font-mono`} value={borrador} maxLength={7} spellCheck={false} aria-invalid={!!error} aria-describedby={error ? `${nombre}e` : undefined}
            onChange={(e) => { setBorrador(e.target.value); setError('') }}
            onBlur={aplicarBorrador} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); aplicarBorrador() } }} />
        </label>
      </div>
      {error && <p id={`${nombre}e`} role="alert" className="px-1 text-sm text-alerta">{error}</p>}
      {poco && <p className="px-1 text-sm text-secundario">Es un color claro: la franja sale de este color y los títulos usan una versión más oscura para que se lean.</p>}
      {!enPaleta && color !== null && <p className="px-1 text-sm text-secundario">Color propio de este plan.</p>}
    </>
  )
}

// ── Paso 3: página de fotos ──────────────────────────────────────────────────────────────────────────────────────────────
function Fotos({ rep, subiendo, acciones }: { rep: ReporteDocumento; subiendo: number | null; acciones: AccionesContenido }) {
  const id = useId()
  const f = rep.fotos
  const formato = formatoDe(f.formato)
  const [titulo, setTitulo] = useState(f.titulo)
  useEffect(() => setTitulo(f.titulo), [f.titulo])
  return (
    <div className="mt-2 flex flex-col gap-2 border-t border-linea pt-3">
      <h3 className="px-1 text-sm font-semibold text-secundario">Página de fotos del paciente</h3>
      <div role="radiogroup" aria-label="Formato de la página de fotos" className="flex flex-col gap-1">
        {[{ id: null, nombre: 'Sin página de fotos', ayuda: 'El documento no lleva fotos.' }, ...FORMATOS_FOTOS].map((x) => (
          <label key={String(x.id)} className="flex min-h-11 items-start gap-3 rounded-[12px] px-1 py-1.5">
            <input type="radio" name={`${id}f`} className="mt-1 size-5 shrink-0 accent-accion" checked={f.formato === x.id} onChange={() => acciones.onFormato(x.id as FormatoFotos | null)} />
            <span><span className="block font-medium">{x.nombre}</span><span className="block text-sm text-secundario">{x.ayuda}</span></span>
          </label>
        ))}
      </div>
      {formato && (
        <>
          <label className="flex flex-col gap-1 px-1 text-sm"><span className="text-secundario">Título de la página</span>
            <input className={campo} value={titulo} maxLength={60} placeholder={TITULO_FOTOS} onChange={(e) => setTitulo(e.target.value)} onBlur={() => { if (titulo.trim() !== f.titulo) acciones.onTitulo(titulo.trim()) }} /></label>
          <p className="px-1 text-sm text-secundario">JPG, PNG o WebP. La foto se reduce antes de subirse. Sin ninguna foto, la página no sale.</p>
          <ul className="flex flex-col gap-3">
            {formato.casillas.map((c, n) => <Casilla key={`${formato.id}${n}`} n={n} etiqueta={c.etiqueta} foto={f.casillas[n] ?? null} ocupada={subiendo === n} acciones={acciones} />)}
          </ul>
          {f.casillas.slice(formato.casillas.length, MAX_CASILLAS).some(Boolean) && <p className="px-1 text-sm text-secundario">Hay fotos guardadas en casillas que este formato no tiene: no salen, pero siguen guardadas si vuelve al otro formato.</p>}
        </>
      )}
    </div>
  )
}

function Casilla({ n, etiqueta, foto, ocupada, acciones }: { n: number; etiqueta: string; foto: ReporteDocumento['fotos']['casillas'][number]; ocupada: boolean; acciones: AccionesContenido }) {
  const entrada = useRef<HTMLInputElement>(null)
  const [leyenda, setLeyenda] = useState(foto?.descripcion ?? '')
  useEffect(() => setLeyenda(foto?.descripcion ?? ''), [foto?.id, foto?.descripcion])
  return (
    <li className="flex gap-3 rounded-[14px] bg-black/[0.03] p-2.5">
      <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-[10px] border border-linea bg-superficie">
        {foto ? <img src={foto.dato} alt={`Foto cargada: ${etiqueta}`} className="size-full object-contain" /> : <span aria-hidden="true" className="text-xs text-secundario">{n + 1}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="flex items-center gap-2 text-sm font-medium">{etiqueta}{ocupada && <Chip tono="info">Subiendo…</Chip>}</p>
        {foto && (
          <input className={`${campo} h-10 text-sm`} aria-label={`Descripción de la foto: ${etiqueta}`} placeholder="Descripción (opcional)" maxLength={80} value={leyenda}
            onChange={(e) => setLeyenda(e.target.value)} onBlur={() => { if (leyenda.trim() !== (foto.descripcion ?? '')) acciones.onLeyenda(n, leyenda.trim()) }} />
        )}
        <div className="flex flex-wrap gap-2">
          <input ref={entrada} type="file" accept={TIPOS_FOTO.join(',')} className="sr-only" tabIndex={-1} aria-hidden="true"
            onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ''; if (a) acciones.onFoto(n, a) }} />
          <button type="button" className={`${botonSecundario} h-10 px-4 text-sm`} disabled={ocupada} onClick={() => entrada.current?.click()}>{foto ? 'Cambiar foto' : 'Subir foto'}</button>
          {foto && <button type="button" className={`${botonSecundario} h-10 px-4 text-sm`} disabled={ocupada} onClick={() => acciones.onQuitar(n)}>Quitar</button>}
        </div>
      </div>
    </li>
  )
}
