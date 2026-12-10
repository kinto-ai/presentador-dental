// Lo que comparten la rueda del PDF y la de la pantalla: sus dos estados y la forma de cada gajo. Así las dos se ven igual.

// "Sin hallazgos" va en gris neutro, no en verde: el verde diría que esa parte de la boca está sana, y eso nadie lo revisó.
export const BIEN = { fondo: '#EEF0F2', borde: '#8A9199', tinta: '#4B525A' }
export const ATENCION = { fondo: '#D9480F', borde: '#9C3208', tinta: '#FFFFFF' }

export const punto = (cx: number, cy: number, r: number, grados: number) => `${(cx + r * Math.sin((grados * Math.PI) / 180)).toFixed(2)} ${(cy - r * Math.cos((grados * Math.PI) / 180)).toFixed(2)}`
/** Un gajo de anillo entre dos ángulos (0 = arriba, en el sentido del reloj). */
export const gajo = (cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) =>
  `M ${punto(cx, cy, r1, a0)} A ${r1} ${r1} 0 0 1 ${punto(cx, cy, r1, a1)} L ${punto(cx, cy, r0, a1)} A ${r0} ${r0} 0 0 0 ${punto(cx, cy, r0, a0)} Z`
