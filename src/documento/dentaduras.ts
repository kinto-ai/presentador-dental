// De los DatosPresupuesto a lo que dibujan la rueda de la portada y las dentaduras. Lógica pura (la prueba es dentaduras.check.mjs): Presupuesto.tsx solo pinta esto.
// El cálculo vive en src/dentadura/vista.ts, compartido con la pantalla (así el PDF y la pantalla muestran lo mismo).
import { armarVista, type Dentaduras } from '../dentadura/vista'
import type { DatosPresupuesto } from './tipos'

export type { Dentaduras }

export function armarDentaduras(d: DatosPresupuesto): Dentaduras {
  return armarVista(
    d.hallazgos.map((h) => ({ nombre: h.nombre, dientes: h.dientes, caras: h.caras, dibujo: h.dibujo, opcion: h.opcion })),
    d.items.map((i) => ({ nombre: i.nombre, dientes: i.dientes, opcional: i.opcional, dibujo: i.dibujo })),
    d.ortodoncia?.hallazgos.map((h) => h.clave) ?? [],
    d.ruedaManual ?? {},
  )
}
