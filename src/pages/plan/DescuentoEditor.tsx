import { useState, type FocusEvent } from 'react'
import { MENSAJE_CENTAVOS, MENSAJE_FALLO, MENSAJE_NEGATIVO, limpiarMonto, problemaDeMonto } from '../../lib/guardado'
import { formatearMonto } from '../../lib/montos'
import { nombreParaEtiqueta } from '../../../supabase/functions/_shared/moneda.ts'
import { escritoSinGuardar, igualAlGuardado, validarDescuento } from './descuento'
import type { Descuento } from '../../lib/totales'
import { campo, useAvisoSiHayPendiente } from '../../ui'
import { Icono } from '../../iconos'

/**
 * Descuento con nombre (el que se ve en el documento), por porcentaje o monto. Se guarda solo al salir del grupo de campos, cuando está
 * completo; "Quitar descuento" lo borra. Mientras falte algo o falle el guardado, la pantalla avisa antes de cerrarse.
 */
export function DescuentoEditor({ etiqueta, descuento, onGuardar, tope }: { etiqueta: string; descuento: Descuento; onGuardar: (d: Descuento) => Promise<boolean>; /** Lo máximo que puede descontar un descuento por monto. */ tope?: number }) {
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState(descuento?.nombre ?? '')
  const [tipo, setTipo] = useState<'porcentaje' | 'monto'>(descuento?.tipo ?? 'porcentaje')
  const [valor, setValor] = useState(descuento ? String(descuento.valor) : '')
  const [error, setError] = useState('')
  const [fallo, setPendiente] = useState(false) // el último intento no se pudo guardar o no pasó la validación
  const [guardadoFallo, setGuardadoFallo] = useState(false) // un guardado (incluso quitar el descuento) falló: eso SIEMPRE avisa al salir
  const [negativo, setNegativo] = useState(false) // el valor traía un "-": no se guarda hasta corregirlo
  // Solo avisa al salir si de verdad hay algo escrito sin guardar: un editor abierto y vacío no asusta a nadie.
  useAvisoSiHayPendiente(guardadoFallo || (fallo && escritoSinGuardar(nombre, tipo, valor, descuento)))

  async function intentar(t = tipo) {
    if (negativo) { setError(problemaDeMonto(valor) ?? MENSAJE_NEGATIVO); setPendiente(true); return }
    if (!nombre.trim() && !valor.trim()) { setError(''); setPendiente(false); return }
    if (igualAlGuardado(nombre, t, valor, descuento)) { setError(''); setPendiente(false); return } // nada cambió: no se valida (un 0 % de antes sigue abriendo)
    const problema = validarDescuento(nombre, t, valor, tope)
    if (problema) { setError(problema); setPendiente(true); return }
    const nuevo = { nombre: nombre.trim(), tipo: t, valor: Number(valor) }
    const ok = await onGuardar(nuevo)
    setGuardadoFallo(!ok)
    setError(ok ? '' : MENSAJE_FALLO)
    setPendiente(!ok)
  }

  async function quitar() {
    if (!(await onGuardar(null))) { setGuardadoFallo(true); return setError(MENSAJE_FALLO) }
    setGuardadoFallo(false)
    setNombre(''); setValor(''); setNegativo(false); setTipo('porcentaje'); setError(''); setPendiente(false); setAbierto(false)
  }

  if (!descuento && !abierto && !nombre && !valor) {
    return <button type="button" aria-label={`Agregar ${etiqueta.toLowerCase()}`} className="accion-texto inline-flex h-11 items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors" onClick={() => setAbierto(true)}><Icono nombre="crear" className="size-[18px]" />{etiqueta}</button>
  }
  const alSalirDelGrupo = (e: FocusEvent<HTMLDivElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) void intentar() }
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={etiqueta} onBlur={alSalirDelGrupo}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-40 flex-1 flex-col gap-1"><span className="text-sm text-secundario">Nombre que verá el paciente</span>
          <input className={`${campo} h-10`} value={nombre} placeholder="Pago de contado" onChange={(e) => { setNombre(e.target.value); setError('') }} />
        </label>
        <label className="flex flex-col gap-1"><span className="text-sm text-secundario">Tipo</span>
          <select className={`${campo} h-10 w-32`} value={tipo} onChange={(e) => { const t = e.target.value as 'porcentaje' | 'monto'; setTipo(t); setError(''); void intentar(t) }}>
            <option value="porcentaje">Porcentaje</option>
            <option value="monto">Monto</option>
          </select>
        </label>
        <label className="flex flex-col gap-1"><span className="text-sm text-secundario">{tipo === 'porcentaje' ? 'Porcentaje (1 a 100)' : `Monto en ${nombreParaEtiqueta()}`}</span>
          <input className={`${campo} num h-10 w-28 text-right`} inputMode="numeric" value={valor} aria-invalid={error ? true : undefined}
            onChange={(e) => { const r = limpiarMonto(e.target.value); setValor(r.texto); setNegativo(r.negativo); const p = problemaDeMonto(r.texto); setError(p === MENSAJE_CENTAVOS && tipo === 'porcentaje' ? 'Escriba el porcentaje sin decimales.' : p ?? ''); if (r.negativo) setPendiente(true) }} />
        </label>
        {descuento && <button type="button" className="quitar inline-flex h-10 items-center rounded-full px-3 text-sm font-semibold text-secundario transition-colors" onClick={quitar}>Quitar descuento</button>}
      </div>
      {error && <p role="alert" className="text-sm text-alerta">{error}</p>}
      {descuento && !error && <p className="num text-sm text-secundario">{descuento.nombre}: {descuento.tipo === 'porcentaje' ? `${descuento.valor}%` : formatearMonto(descuento.valor)}</p>}
    </div>
  )
}
