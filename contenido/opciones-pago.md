# Opciones de pago (borrador, falta revisión del Dr.)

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
