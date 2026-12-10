// Qué se le dice a la persona cuando editar un plan lo devuelve a borrador. Dos casos distintos: si ya estaba aprobado, el doctor tiene que aprobarlo
// de nuevo; si solo esperaba su aprobación, tiene que revisarlo de nuevo. Con un texto único, uno de los dos decía algo que no había pasado.
export type EstadoPrevio = 'por_aprobar' | 'aprobado'

/** Si el plan, con este estado, vuelve a borrador al editarlo (lo hace la base; la pantalla solo lo refleja). */
export const volveraABorrador = (estado: string): estado is EstadoPrevio => estado === 'por_aprobar' || estado === 'aprobado'

/** El aviso largo, junto al botón de aprobar y bajo el título del plan. */
export const textoVolvioABorrador = (antes: EstadoPrevio): string =>
  antes === 'aprobado'
    ? 'El plan estaba aprobado y cambió, por eso volvió a borrador. El doctor tiene que aprobarlo de nuevo.'
    : 'El plan cambió después de enviarse a aprobación, por eso volvió a borrador. El doctor tiene que revisarlo de nuevo.'

/** El aviso breve (el que sale flotando): en celular el largo queda dentro de "Ver resumen" y lo único visible sería la insignia. */
export const avisoCortoVolvioABorrador = (antes: EstadoPrevio): string =>
  antes === 'aprobado' ? 'El plan estaba aprobado y cambió: volvió a borrador. Hay que aprobarlo de nuevo.' : 'El plan cambió y volvió a borrador. El doctor debe revisarlo de nuevo.'
