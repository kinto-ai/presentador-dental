import { CampoGuardado, tarjeta } from '../ui'
import { OPCIONES_ORTODONCIA as O, caraInferiorConocida, perfilConocido, type Ortodoncia as Orto } from '../lib/diagnostico'

export type CambiosOrtodoncia = Partial<Pick<Orto, 'clase' | 'problemas' | 'perfil' | 'atm' | 'cara_inferior' | 'observaciones'>>

/** Archivo de la figura (public/figuras) de cada opción. "normal_perfil" y "normal_cara" son el valor vacío, que se ve marcado cuando no hay otro elegido. */
const FIGURA: Record<string, string> = {
  I: 'clase-1', II: 'clase-2', III: 'clase-3',
  apinamiento: 'apinamiento', diastema: 'diastema', desvio_linea_media: 'desvio', mordida_abierta: 'abierta', mordida_profunda: 'profunda',
  mordida_cruzada_anterior: 'cruzada-anterior', mordida_cruzada_posterior: 'cruzada-posterior', resalte: 'resalte', desarmonia_esqueletica: 'desarmonia',
  convexo: 'perfil-convexo', normal_perfil: 'perfil-normal', concavo: 'perfil-concavo',
  corta: 'cara-corta', normal_cara: 'cara-normal', alargada: 'cara-alargada',
  bruxismo: 'bruxismo', chasquido: 'chasquido', dolor: 'dolor', apertura_limitada: 'apertura', dolor_muscular: 'dolor-muscular',
}

/** Tesela con su figura y el nombre debajo; la elegida lleva borde cobalto y palomita. El nombre ya está en el botón, por eso la imagen no lleva texto alternativo. */
function Opcion({ id, activa, onClick, children }: { id: string; activa: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={activa} onClick={onClick}
      className={`relative flex min-w-0 flex-col overflow-hidden rounded-[14px] border bg-superficie pb-3 text-center transition-transform duration-100 active:scale-[0.97] motion-reduce:transition-none ${activa ? 'border-accion shadow-[0_0_0_2px_var(--color-accion)]' : 'border-linea'}`}>
      <img src={`/figuras/${FIGURA[id]}.jpg`} alt="" width={480} height={480} loading="lazy" className="block h-auto w-full" />
      <span className={`mt-2 px-2 text-[0.9rem] leading-snug ${activa ? 'font-semibold text-accion' : 'font-medium'}`}>{children}</span>
      {activa && <span aria-hidden="true" className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-accion text-[0.7rem] text-white">✓</span>}
    </button>
  )
}

/** 3 por fila (2 a 390 px); las cinco de ATM, en 5 cuando hay ancho. */
function Grupo({ titulo, cinco, children }: { titulo: string; cinco?: boolean; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={titulo}>
      <h3 className="text-[0.8rem] font-semibold uppercase tracking-wide text-secundario">{titulo}</h3>
      <div className={`mt-2 grid grid-cols-2 gap-3 min-[480px]:grid-cols-3 ${cinco ? 'lg:grid-cols-5' : ''}`}>{children}</div>
    </div>
  )
}

/**
 * Ortodoncia sin dientes (spec §5, punto 2): clase, problemas de mordida y alineación, perfil facial, señales de bruxismo o ATM y
 * observaciones. Cada toque se guarda solo; quien la usa recibe `onCambio` y la deja guardada (o revierte el toque si falla).
 */
export function Ortodoncia({ valor, onCambio }: { valor: Orto | null; onCambio: (cambios: CambiosOrtodoncia) => Promise<boolean> }) {
  const o: Pick<Orto, 'clase' | 'problemas' | 'perfil' | 'atm' | 'observaciones'> & { cara_inferior: 'corta' | 'alargada' | null } = { cara_inferior: null, ...(valor ?? { clase: null, problemas: [], perfil: null, atm: [], observaciones: null }) }
  // Un valor viejo que ya no existe (el "recto" de antes de la migración 0036) se ve como Normal.
  o.perfil = perfilConocido(o.perfil)
  o.cara_inferior = caraInferiorConocida(o.cara_inferior)
  const alternar = (lista: string[], id: string) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id])
  return (
    <section className={`${tarjeta} flex flex-col gap-6 p-5 sm:p-6`} aria-label="Ortodoncia">
      <div>
        <h2 className="text-xl font-semibold">Ortodoncia, rostro y articulación</h2>
        <p className="mt-1 text-secundario">Se eligen de la lista, sin marcar dientes</p>
      </div>
      <Grupo titulo="Clase">
        {O.clase.map((c) => <Opcion key={c.id} id={c.id} activa={o.clase === c.id} onClick={() => onCambio({ clase: o.clase === c.id ? null : c.id })}>{c.texto}</Opcion>)}
      </Grupo>
      <Grupo titulo="Mordida y alineación">
        {O.problemas.map((p) => <Opcion key={p.id} id={p.id} activa={o.problemas.includes(p.id)} onClick={() => onCambio({ problemas: alternar(o.problemas, p.id) })}>{p.texto}</Opcion>)}
      </Grupo>
      <Grupo titulo="Perfil facial">
        <Opcion id="convexo" activa={o.perfil === 'convexo'} onClick={() => onCambio({ perfil: o.perfil === 'convexo' ? null : 'convexo' })}>Convexo</Opcion>
        <Opcion id="normal_perfil" activa={o.perfil === null} onClick={() => { if (o.perfil !== null) void onCambio({ perfil: null }) }}>Normal</Opcion>
        <Opcion id="concavo" activa={o.perfil === 'concavo'} onClick={() => onCambio({ perfil: o.perfil === 'concavo' ? null : 'concavo' })}>Cóncavo</Opcion>
      </Grupo>
      <Grupo titulo="Parte inferior de la cara">
        <Opcion id="corta" activa={o.cara_inferior === 'corta'} onClick={() => onCambio({ cara_inferior: o.cara_inferior === 'corta' ? null : 'corta' })}>Corta</Opcion>
        <Opcion id="normal_cara" activa={o.cara_inferior === null} onClick={() => { if (o.cara_inferior !== null) void onCambio({ cara_inferior: null }) }}>Normal</Opcion>
        <Opcion id="alargada" activa={o.cara_inferior === 'alargada'} onClick={() => onCambio({ cara_inferior: o.cara_inferior === 'alargada' ? null : 'alargada' })}>Alargada</Opcion>
      </Grupo>
      <Grupo titulo="Bruxismo y articulación (ATM)" cinco>
        {O.atm.map((a) => <Opcion key={a.id} id={a.id} activa={o.atm.includes(a.id)} onClick={() => onCambio({ atm: alternar(o.atm, a.id) })}>{a.texto}</Opcion>)}
      </Grupo>
      <CampoGuardado etiqueta="Observaciones de ortodoncia (se imprimen en el documento del paciente)" multilinea compacto valor={o.observaciones} onGuardar={(v) => onCambio({ observaciones: v })} />
    </section>
  )
}
