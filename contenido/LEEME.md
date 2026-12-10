# Textos de fábrica

Borradores de ejemplo. **Nada de esto se usa con pacientes hasta que un odontólogo lo revise y lo ajuste.** Estos archivos alimentan la semilla del presentador de planes (hallazgos, tratamientos, tarifas, mapeo) y los anexos del documento del paciente (consentimientos, opciones de pago).

## Qué hay en cada archivo

| Archivo | Qué es | Cantidad |
|---|---|---|
| `hallazgos.md` | Catálogo de hallazgos con su párrafo para el paciente (60 a 90 palabras). Trae grupo, si usa dientes y caras, su pestaña del diagnóstico, la opción que pide (grado, estado o ubicación) y la clave de dibujo. | 60 |
| `tratamientos.md` | Catálogo de tratamientos con su párrafo. Trae grupo y unidad (`unidad`, `diente`, `arcada`, `cuotas`). Sin precios. | 52 |
| `consentimiento-datos.md` | Consentimiento de datos personales (Ley 8968), con la versión para el encargado de un menor. | 1 |
| `consentimiento-ortodoncia.md` | Consentimiento propio de ortodoncia. | 1 |
| `opciones-pago.md` | Textos cortos de contado, cuotas de ortodoncia, precio variable, vigencia e impuestos. | 6 |
| `tarifas-colegio.csv` | Tarifas mínimas del Colegio de Cirujanos y Cirujanas Dentistas, pasadas de la tabla oficial. | 147 líneas oficiales + 2 derivadas |
| `mapeo-tarifas.csv` | Cada tratamiento con su línea de la tabla (`tarifa_codigo`); en blanco si no hay equivalente. | 52 (4 en blanco) |

En `opciones-pago.md`, los bloques con una línea `- estado: a confirmar con el Dr.` son notas internas que no se muestran al paciente. Los textos entre llaves dobles (`{{paciente_nombre}}`, `{{monto_total}}`, etc.) los llena el sistema: clinica_nombre, clinica_direccion, clinica_telefonos, clinica_correo, paciente_nombre, paciente_cedula, encargado_nombre, encargado_cedula, fecha, fecha_vencimiento, tratamiento_nombre, profesional_nombre, profesional_codigo, monto_total, monto_prima, monto_cuota y numero_cuotas. Todos los archivos están sin guiones largos y en español de Costa Rica, de usted.

## Fuente de las tarifas

- **Documento:** "Tarifas mínimas de servicios odontológicos", Junta Directiva del Colegio de Cirujanos y Cirujanas Dentistas de Costa Rica. Publicado en La Gaceta N.° 232 del 10-dic-2024 y N.° 19 del 30-ene-2025.
- **Dónde está:** https://www.colegiodentistas.org/nosotros/departamentos/fiscalia/tarifas-minimas/ (página de la Fiscalía del Colegio, que lo presenta como "la versión actualizada y vigente"). PDF: https://www.colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf
- **Cómo se pasó:** se extrajo el texto del PDF y se transcribieron las 147 líneas con su monto. Se comprobó que los 147 montos del PDF coinciden uno a uno con los del CSV. Los montos son en colones enteros.
- **`vigente_desde`** es `2025-01-30` (la segunda publicación en La Gaceta). El documento no dice una fecha de inicio explícita; confirmar con el Colegio.

## Qué debe revisar el Dr.

1. **Todos los párrafos** de hallazgos y tratamientos: que sean correctos para su forma de trabajar y que no prometan de más. Donde se dudó de un dato clínico se escribió en general.
2. **Los dos consentimientos y las opciones de pago.** Cada uno trae al principio una nota con lo que falta confirmar. Los de datos conviene que los vea también un abogado (sobre todo el tema de servidores en Estados Unidos y el registro de la base de datos ante la Prodhab).
3. **El catálogo.** No había lista de la clínica, así que se armó uno general. Falta que el Dr. diga qué sobra, qué falta y cómo llama a cada cosa. En especial: diseño de sonrisa, armonización orofacial (toxina botulínica y relleno; verificar que sean servicios que la clínica ofrece y cómo quiere describirlos), alineadores y brackets.
4. **El mapeo a la tarifa del Colegio** (ver abajo): cuando un tratamiento tiene varias líneas posibles, se eligió la de menor monto para no dar avisos de más. Que el Dr. confirme o cambie.

## Lo que quedó pendiente o con duda

- **Estado legal de las tarifas mínimas.** En 2022 el Ejecutivo intentó derogar las tarifas mínimas de varios colegios (decretos suspendidos por el Tribunal Contencioso Administrativo), y para los dentistas la tarifa está fijada por ley, por lo que se habló de un proyecto de ley. No encontré confirmación de que haya cambiado nada, y el Colegio sigue publicando la tabla de 2025 como vigente. Antes de lanzar, confirmar con el Colegio que la tabla de enero de 2025 sigue vigente y si hay una versión posterior.
- **Error probable en la tabla oficial.** La línea 10.13 (alineadores, hasta 25) se publicó como "1.141 540", con un punto y un espacio. Se leyó como 1.141.540 (₡1141540). Confirmar con el Colegio.
- **Línea sin código.** "Impresión con escáner" (₡32.000) aparece sin código en la tabla, entre las coronas. Se le puso `5.1.1.ESC` solo para poder cargarla.
- **Códigos repetidos.** La tabla trae dos listas de endodoncia: la normal (4.1 a 4.7) y la "con equipo especializado" (4.1 a 4.8). Las especializadas se cargaron con la letra E al final (`4.1E` a `4.8E`). Faltan en la tabla los códigos 5.1.3.2 y 7.2; no se inventaron.
- **Columna `unidad` del CSV de tarifas.** La tabla oficial no tiene una columna de unidad; se dedujo del nombre de cada línea (por diente, por arcada, por sesión o por cita). Es una deducción: un odontólogo debe confirmarla, porque la comparación con el precio de la clínica se hace en la misma unidad.
- **Ortodoncia en cuotas.** La tabla da piezas: prima (10.10 metálica, 10.11 estética) y control mensual (10.1, 10.2, "tratamiento terminado a 24 meses"). El spec pide comparar el total contra el mínimo total, así que se agregaron al final de `tarifas-colegio.csv` **dos filas derivadas, que no son del Colegio**: `10.10+24x10.1` (₡1.084.000, instalación metálica de ₡220.000 más 24 controles de ₡36.000) y `10.11+24x10.2` (₡1.403.000, instalación estética de ₡347.000 más 24 controles de ₡44.000). Su fuente dice "suma de líneas oficiales, a confirmar con el Dr." y suponen un tratamiento de 24 meses. Los brackets metálicos y estéticos se mapean a ellas. Los alineadores sí tienen línea de total (10.12 y 10.13). El Dr. debe confirmar esta suma.
- **Sin equivalente en la tabla (en blanco en el mapeo):** diseño de sonrisa, toxina botulínica y ácido hialurónico. **Retratamiento de endodoncia:** la tabla lo nombra dentro de 4.1 a 4.3 ("Endodoncia ... y retratamiento"); se mapeó a 4.1 (el menor monto, ₡71.000) para no dar avisos de más. El Dr. confirma.
- **Corona sobre implante:** la tabla trae seis líneas según material y poste (de ₡427.000 a ₡507.000). Se mapeó a la menor (6.11).
- **Mapeos a confirmar por el Dr.:** "Exposición de diente retenido" va a 12.15 (exposición con botón de ortodoncia, ₡63.000) y no a 12.17 (ventana quirúrgica, ₡57.000); "Provisional" va a 5.1.3.1 (corona provisional por unidad, ₡48.000), aunque el texto habla de una restauración temporal en general. Los retenedores (10.6 y 10.7) incluyen las dos arcadas, por eso su unidad es `unidad`.
- **Consulta diagnóstica:** el texto dice que las radiografías y los modelos pueden cobrarse aparte según el caso; el Dr. debe confirmar si es así en la clínica o si van incluidos (la tabla 1.1 los incluye).
- **Precios de la clínica:** los textos no llevan precios. El catálogo de precios de la clínica sigue pendiente (pregunta 7 del spec).
- **Preguntas del spec sin responder** que afectan estos textos: 2 (cómo cobran la ortodoncia en cuotas), 3 (códigos del Colegio de los doctores), 4 (vigencia e impuestos) y 5 (si tienen consentimiento de ortodoncia propio).
