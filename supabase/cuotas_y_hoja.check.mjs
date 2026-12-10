#!/usr/bin/env node
// Pruebas de los ajustes de la 1.2.0 en `clinicas` (migración 0023): prima y meses por defecto de las cuotas de ortodoncia y tamaño de hoja del PDF.
// Por qué importan: de ahí salen el reparto de cada línea de cuotas nueva y el papel del presupuesto, y solo el doctor decide cómo cobra y qué papel usa la clínica.
// Corre contra Supabase LOCAL (Docker): cd app && supabase migration up && npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { sql, lit, api, filasDe, nuevaClinica, sumarUsuario } from './lib-prueba.mjs'

const valores = (id) => sql(`select prima_cuotas_pct || '|' || meses_cuotas || '|' || hoja from public.clinicas where id = ${lit(id)}`)
const patch = (C, token, cuerpo) => api('PATCH', `/rest/v1/clinicas?id=eq.${C.clinicaId}`, { token, cuerpo })

describe('ajustes de cuotas y hoja de la clínica', () => {
  it('una clínica nueva arranca con prima del 20%, 24 meses y hoja carta (lo que se le propone al armar cuotas)', async () => {
    const C = await nuevaClinica('doctor')
    assert.equal(valores(C.clinicaId), '20|24|carta')
  })

  it('el doctor cambia la prima, los meses y la hoja, y la base lo guarda', async () => {
    const C = await nuevaClinica('doctor')
    const r = await patch(C, C.token, { prima_cuotas_pct: 25, meses_cuotas: 18, hoja: 'a4' })
    assert.equal(filasDe(r).length, 1, JSON.stringify(r.cuerpo))
    assert.equal(valores(C.clinicaId), '25|18|a4')
  })

  it('la asistente no puede cambiarlos llamando directo a la API: la base no deja pasar el cambio (cómo se cobra y el papel los decide el doctor)', async () => {
    const C = await nuevaClinica('doctor')
    const asistente = await sumarUsuario(C.clinicaId, 'asistente')
    for (const cambio of [{ prima_cuotas_pct: 50 }, { meses_cuotas: 6 }, { hoja: 'a4' }]) {
      const r = await patch(C, asistente.token, cambio)
      assert.equal(filasDe(r).length, 0, `la asistente cambió ${JSON.stringify(cambio)}`)
    }
    assert.equal(valores(C.clinicaId), '20|24|carta')
  })

  it('valores imposibles se rechazan: prima fuera de 0 a 100, meses fuera de 1 a 60 u hoja que no sea carta ni a4', async () => {
    const C = await nuevaClinica('doctor')
    for (const malo of [{ prima_cuotas_pct: -1 }, { prima_cuotas_pct: 101 }, { meses_cuotas: 0 }, { meses_cuotas: 61 }, { hoja: 'legal' }, { hoja: 'A4' }]) {
      const r = await patch(C, C.token, malo)
      assert.ok(r.status >= 400, `se aceptó ${JSON.stringify(malo)}`)
    }
    for (const bueno of [{ prima_cuotas_pct: 0 }, { prima_cuotas_pct: 100 }, { meses_cuotas: 1 }, { meses_cuotas: 60 }]) {
      assert.equal(filasDe(await patch(C, C.token, bueno)).length, 1, `se rechazó ${JSON.stringify(bueno)}`)
    }
  })

  it('otra clínica no puede cambiar los ajustes de esta', async () => {
    const A = await nuevaClinica('doctor')
    const B = await nuevaClinica('doctor')
    assert.equal(filasDe(await patch(A, B.token, { hoja: 'a4' })).length, 0)
    assert.equal(valores(A.clinicaId), '20|24|carta')
  })
})
