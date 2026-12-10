-- Bloque E (v1.1.0): anexos del documento que la clínica edita y suma (brecha "Anexos que la clínica edita y suma").
-- Hasta ahora el consentimiento de ortodoncia y las opciones de pago eran archivos del código: cambiarlos (p. ej. quitar el aviso de borrador) lo hacía un programador.
-- Ahora son filas de cada clínica: el doctor las edita en Ajustes > Anexos, puede volver al texto de fábrica, sumar los suyos y archivarlos (nunca se borran).
-- Misma receta de siempre: RLS por clínica, borrado_en, bitácora y borrado suave. Ver es de todo miembro; sumar y editar, solo del doctor (como el resto de Ajustes, 0020).
create table public.anexos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  -- Los de fábrica llevan clave (el código sabe cómo armarlos: el de pago tiene piezas que dependen del plan); los propios, null.
  clave text check (clave in ('consentimiento-ortodoncia', 'opciones-pago')),
  titulo text not null check (btrim(titulo) <> '' and length(titulo) <= 120),
  texto text not null check (btrim(texto) <> '' and length(texto) <= 50000),
  -- clock_timestamp y no now(): los dos de fábrica se insertan en la misma transacción y el orden del documento sale de esta columna.
  creado_en timestamptz not null default clock_timestamp(),
  borrado_en timestamptz
);
create unique index anexos_clave_unica on public.anexos (clinica_id, clave) where clave is not null and borrado_en is null;
create unique index anexos_titulo_unico on public.anexos (clinica_id, lower(btrim(titulo))) where borrado_en is null;
create index on public.anexos (clinica_id);

create trigger anexos_bitacora after insert or update on public.anexos for each row execute function public.registrar_bitacora();
create trigger anexos_borrar_suave before delete on public.anexos for each row execute function public.borrar_suave();
alter table public.anexos enable row level security;
create policy anexos_ver on public.anexos for select to authenticated using (public.es_miembro(clinica_id));
create policy anexos_sumar on public.anexos for insert to authenticated with check (public.es_doctor(clinica_id));
create policy anexos_editar on public.anexos for update to authenticated using (public.es_doctor(clinica_id)) with check (public.es_doctor(clinica_id));
revoke all on public.anexos from anon, authenticated;
grant select, insert, update on public.anexos to authenticated;

-- Los dos anexos de fábrica, con su texto tal cual (copia de contenido/consentimiento-ortodoncia.md y contenido/opciones-pago.md; la prueba anexos.check.mjs
-- vigila que sigan idénticos). Se llama una vez por clínica: aquí para las que ya existen y, más abajo, al crear una nueva. No pisa lo que ya haya.
create function public.cargar_anexos_de_fabrica(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $fn$
begin
  insert into public.anexos (clinica_id, clave, titulo, texto) values
    (clinica, 'consentimiento-ortodoncia', 'Consentimiento de ortodoncia', $anexo$# Consentimiento informado para tratamiento de ortodoncia

> **BORRADOR, FALTA REVISIÓN DEL DR.** No usar con pacientes hasta que el Dr. lo revise y lo ajuste a su forma de trabajar.

**Notas para el Dr. (borrar este recuadro antes de usar):**
- Es un texto propio, escrito para el sistema; no se copió de otro documento. La clínica no tenía uno propio (pregunta 5 del spec). Si tienen uno, se puede combinar.
- Revisar sobre todo la lista de riesgos, la duración, los controles y lo que pasa si el paciente falta, para que coincidan con lo que la clínica realmente hace y cobra.
- Si el paciente es adulto, el sistema omite las dos líneas de la persona encargada, para que no queden vacías.
- Los textos entre llaves dobles, como `{{paciente_nombre}}`, los llena el sistema solos. Las líneas con guiones bajos se llenan a mano.

---

## {{clinica_nombre}}

{{clinica_direccion}}
Teléfonos: {{clinica_telefonos}}
Correo: {{clinica_correo}}

# Consentimiento informado para tratamiento de ortodoncia

Fecha: {{fecha}}
Paciente: {{paciente_nombre}}
Cédula: {{paciente_cedula}}
Persona encargada (solo si el paciente es menor de edad): {{encargado_nombre}}
Cédula del encargado: {{encargado_cedula}}
Tratamiento propuesto: {{tratamiento_nombre}}

Este documento explica en qué consiste su tratamiento de ortodoncia, qué se espera de usted y qué riesgos existen. Léalo con calma y haga todas las preguntas que quiera antes de firmar. Firmarlo significa que entendió la información y que decide seguir adelante.

## 1. En qué consiste

La ortodoncia mueve los dientes poco a poco, con aparatos como brackets (metálicos o estéticos) o alineadores transparentes, para mejorar su posición y la forma en que cierran los dientes de arriba y de abajo. Antes de empezar se hace un estudio con radiografías, fotografías y modelos o escaneos, y el profesional le explica su diagnóstico y su plan. El plan puede cambiar si durante el tratamiento aparece algo que no se veía al inicio.

## 2. Cuánto dura

La duración se le informa de manera estimada al empezar, y depende de cada caso y de su colaboración. Puede terminar antes o después de lo calculado. Algunos casos pueden alargarse si hay citas perdidas, aparatos despegados, mala higiene o si los dientes responden más lento de lo esperado.

## 3. Qué se espera de usted

- Asistir a los controles, que normalmente son una vez al mes, y avisar con anticipación si no puede ir.
- Cepillarse después de cada comida y usar los aditamentos de limpieza que se le indiquen.
- Evitar alimentos duros o pegajosos y hábitos como morder lápices o uñas, que pueden despegar o quebrar los aparatos.
- Usar los elásticos, alineadores, retenedores u otros aditamentos exactamente como se le indique.
- Avisar a la clínica si un aparato se despega, se rompe o le molesta mucho.
- Seguir visitando a su dentista general para limpiezas y revisión de caries durante el tratamiento.

## 4. Posibles riesgos y molestias

Todo tratamiento tiene riesgos. Los más conocidos en ortodoncia son:

- Dolor o molestia los primeros días y después de cada ajuste, y llagas en labios o mejillas por el roce de los aparatos.
- Manchas blancas o caries en los dientes y gingivitis (encías inflamadas) si no se mantiene una higiene muy cuidadosa.
- Acortamiento de las raíces de algunos dientes, que en la mayoría de los casos es leve pero puede ocurrir.
- Movimiento de los dientes después de terminar, si no se usa el retenedor como se indica.
- Dientes o encías que se vuelven sensibles, y en casos poco frecuentes, un diente que pierde vitalidad.
- Molestias o ruidos en la articulación de la mandíbula, que pueden aparecer o notarse durante el tratamiento.
- Necesidad de retirar algún diente o de hacer procedimientos adicionales, si el diagnóstico lo requiere.
- Reacciones alérgicas a algún material, como el metal o el látex. Avise si sabe que tiene alguna alergia.
- Que el resultado no sea exactamente el esperado, ya que cada persona responde de forma distinta y no se puede garantizar un resultado.

## 5. Alternativas

Usted puede decidir no hacerse el tratamiento, hacerlo con otro tipo de aparato o aplazarlo. El profesional le explicó las alternativas que existen para su caso, con sus ventajas y desventajas, incluido lo que puede pasar si no se trata.

## 6. Retención

Al terminar con los aparatos, se necesita usar un retenedor para ayudar a que los dientes se mantengan en su nueva posición. Los dientes pueden moverse con los años, aun después de un buen tratamiento. Por eso la retención es una parte importante del tratamiento y no debe abandonarse sin consultar.

## 7. Costos y forma de pago

Los costos, la prima y las mensualidades están en su presupuesto. Si el plan cambia, el costo también puede cambiar, y se le avisará antes de aplicarlo. Si falta a los controles o abandona el tratamiento, los aparatos que lleve puestos podrían tener efectos no deseados, y debe volver a la clínica para retirarlos de forma segura.

## 8. Registros y fotografías

Para su expediente se toman radiografías, fotografías y modelos o escaneos. Se guardan según el consentimiento de datos personales que usted firmó y no se muestran públicamente sin su autorización por escrito.

## 9. Su decisión

Declaro que el profesional me explicó en qué consiste el tratamiento, su duración estimada, mis responsabilidades, los riesgos, las alternativas y la retención. Pude hacer preguntas y fueron contestadas. Entiendo que no se puede garantizar un resultado y que puedo retirar mi consentimiento en cualquier momento, y entiendo lo que esto implica. Acepto realizar el tratamiento de ortodoncia propuesto.

Nombre del paciente (o de su encargado, si es menor): ____________________________

Cédula: ____________________________

Firma: ____________________________

Fecha: ____________________________

Profesional que explicó: {{profesional_nombre}}, código del Colegio {{profesional_codigo}}

Firma del profesional: ____________________________
$anexo$),
    (clinica, 'opciones-pago', 'Opciones de pago', $anexo$# Opciones de pago (borrador, falta revisión del Dr.)

Textos cortos que aparecen en el documento del paciente, en la sección de condiciones o como anexo. Los textos entre llaves dobles, como `{{monto_total}}`, los llena el sistema solos con el plan. No hay montos escritos aquí: los precios los define la clínica.

**Pendientes del Dr.:** confirmar si hay descuento por pago de contado y de cuánto, qué medios de pago se aceptan, si el control mensual de ortodoncia va dentro de las mensualidades o aparte, y cómo se indica el impuesto (pregunta 4 del spec).

## Cómo se escribe

Cada opción es un bloque que empieza con `### Nombre` y sigue una línea `- texto: ...` en una sola línea. Algunos bloques traen antes una línea `- estado: a confirmar con el Dr. (...)`: es una nota interna que no se muestra al paciente. Las líneas que empiezan con `#` o `##` son títulos y no son datos.

## Opciones

### Pago de contado
- texto: Puede pagar el total de su tratamiento, {{monto_total}}, en una sola vez, al aceptar el plan o en la fecha acordada con la clínica. Si su plan incluye un descuento por pago de contado, aparece con su nombre en el detalle del presupuesto. Si el tratamiento se hace por etapas, también puede pagar etapa por etapa, antes de iniciar cada una.

### Ortodoncia en cuotas
- estado: a confirmar con el Dr. (la forma de cobro en cuotas y que las mensualidades se paguen con cada control)
- texto: El tratamiento de ortodoncia se paga con una prima, que es el pago inicial para colocar los aparatos, más mensualidades durante el tiempo del tratamiento. Su plan indica la prima de {{monto_prima}} y {{numero_cuotas}} mensualidades de {{monto_cuota}}. La suma de todos los pagos es el total del tratamiento, {{monto_total}}. Las mensualidades se pagan con cada control mensual.

### Qué incluye cada pago
- estado: a confirmar con el Dr. (qué incluyen la prima y las mensualidades). Este bloque solo sale en el PDF si la línea de ortodoncia trae una nota; {{detalle}} es esa nota.
- texto: Su plan indica lo que incluyen la prima y las mensualidades. {{detalle}}.

### Lo que se cobra por aparte
- texto: Los servicios que no estén en el plan, como el retenedor al terminar, una reposición de aparatos o un tratamiento adicional, se informan y se cobran por aparte, previo aviso al paciente.

### El precio puede cambiar
- texto: Este presupuesto se hizo con el diagnóstico de hoy. Si durante el tratamiento cambia el diagnóstico o se necesita un procedimiento que no estaba previsto, el precio puede variar. En ese caso, la clínica le explicará el cambio y le presentará un presupuesto actualizado antes de realizar el trabajo adicional.

### Vigencia del presupuesto
- texto: Este presupuesto es válido hasta el {{fecha_vencimiento}}. Pasada esa fecha, los precios y las condiciones pueden cambiar y habrá que revisar el plan nuevamente en la clínica.

### Impuestos
- texto: Los montos indicados no incluyen el impuesto al valor agregado, que se aplicará por aparte cuando corresponda conforme a la legislación vigente.
$anexo$)
  on conflict do nothing;
end
$fn$;
revoke execute on function public.cargar_anexos_de_fabrica(uuid) from public, anon, authenticated;

select public.cargar_anexos_de_fabrica(id) from public.clinicas where borrado_en is null;

create function public.clinica_nueva_trae_anexos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.cargar_anexos_de_fabrica(new.id);
  return new;
end
$$;
create trigger clinicas_anexos_de_fabrica after insert on public.clinicas for each row execute function public.clinica_nueva_trae_anexos();
