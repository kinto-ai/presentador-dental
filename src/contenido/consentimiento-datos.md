# Consentimiento informado para el tratamiento de datos personales

> **BORRADOR, FALTA REVISIÓN DEL DR.** No usar con pacientes hasta que el Dr. (y, de preferencia, un abogado) lo revise.

**Notas para el Dr. (borrar este recuadro antes de usar):**
- Se redactó siguiendo la Ley N.° 8968 de Protección de la Persona frente al Tratamiento de sus Datos Personales y su reglamento. Los datos de salud son "datos sensibles", por lo que se pide consentimiento expreso. Un abogado debería confirmar el texto, sobre todo el apartado de servidores en el extranjero, porque la ley no trae un criterio claro sobre almacenar datos fuera del país.
- Falta confirmar: el plazo de conservación del expediente (se puso "al menos 5 años" por el Código de Ética), quién es el responsable de la base de datos (se puso la clínica) y si la clínica ya inscribió su base de datos ante la Agencia de Protección de Datos de los Habitantes (Prodhab).
- Los textos entre llaves dobles, como `{{paciente_nombre}}`, los llena el sistema solos. Las líneas con guiones bajos se llenan a mano en la firma.

---

## {{clinica_nombre}}

{{clinica_direccion}}
Teléfonos: {{clinica_telefonos}}
Correo: {{clinica_correo}}

# Consentimiento para el tratamiento de sus datos personales

Fecha: {{fecha}}
Paciente: {{paciente_nombre}}
Cédula: {{paciente_cedula}}

Este documento le explica qué hacemos con sus datos personales y le pide su autorización, según la Ley N.° 8968. Léalo con calma. Si algo no le queda claro, pregúntenos antes de firmar.

## 1. Quién es el responsable

El responsable de sus datos es {{clinica_nombre}}, en la dirección y con los contactos indicados arriba.

## 2. Qué datos recogemos

- Datos de identificación y contacto: nombre, cédula, fecha de nacimiento, teléfono, correo electrónico y dirección.
- Datos de salud, que son datos sensibles: hallazgos de su boca (odontograma), diagnósticos, planes de tratamiento, radiografías, fotografías clínicas y observaciones del profesional.
- Datos del presupuesto: tratamientos propuestos, precios, descuentos y su aceptación.

## 3. Para qué los usamos

- Evaluar su salud bucal y llevar su expediente clínico.
- Preparar su plan de tratamiento y su presupuesto, y enviárselos por correo o por un enlace privado.
- Comunicarnos con usted sobre sus citas, su plan y su seguimiento.
- Cumplir las obligaciones legales y de salud que se aplican a la clínica.

No usamos sus datos para publicidad de terceros, no los vendemos y no los compartimos con otras empresas para sus propios fines. Si alguna vez quisiéramos usar sus fotografías o su caso para mostrarlos públicamente, le pediremos una autorización aparte.

## 4. Dónde se guardan y quién interviene

Sus datos se guardan en servidores de **Estados Unidos**, lo que significa que salen de Costa Rica. Para ello usamos estos proveedores tecnológicos:

- **Supabase**: guarda la base de datos y los archivos (Estados Unidos).
- **Resend**: envía el presupuesto por correo electrónico (Estados Unidos).
- **Cloudflare**: sirve la aplicación web por la que la clínica trabaja y por la que usted ve su presupuesto.

Esos proveedores deben proteger los datos y solo pueden usarlos para prestarnos el servicio.

Para protegerlos, el acceso al sistema es con usuario y contraseña, solo el personal de la clínica tiene acceso y el sistema anota quién cambió qué y cuándo. Los enlaces que le enviamos con su presupuesto son privados y vencen.

## 5. Sus derechos

Usted tiene derecho a:

- **Acceder** a los datos que tenemos sobre usted.
- **Rectificarlos** si están incompletos o son incorrectos.
- **Pedir que los suprimamos**, salvo los datos del expediente clínico que debemos conservar por obligación legal.
- **Retirar este consentimiento** cuando quiera, sin que eso afecte lo ya realizado.
- **Negarse** a dar sus datos. Tenga en cuenta que algunos datos de salud son necesarios para poder atenderle de forma segura, y que sin ellos podríamos no poder brindarle el servicio.

Para ejercer cualquiera de estos derechos, escríbanos o llámenos a los contactos indicados arriba. Le responderemos en el plazo que fija la ley. Si considera que sus derechos no fueron respetados, también puede acudir a la Agencia de Protección de Datos de los Habitantes (Prodhab).

## 6. Cuánto tiempo los conservamos

Su expediente clínico se conserva al menos 5 años, como lo exigen las normas del ejercicio profesional. Pasado ese tiempo, o cuando usted lo pida si la ley lo permite, los datos se eliminan o se dejan de usar.

## 7. Su autorización

Declaro que leí este documento y que me explicaron lo que no entendí. Autorizo de forma libre y expresa a {{clinica_nombre}} a tratar mis datos personales, incluidos mis datos de salud, para los fines descritos, y a almacenarlos en servidores ubicados en Estados Unidos.

Nombre: {{paciente_nombre}}
Cédula: {{paciente_cedula}}

Firma: ____________________________

Fecha: ____________________________

---

# Versión para el encargado de una persona menor de edad

*(Se usa cuando el paciente es menor de 18 años, o cuando una persona no puede decidir por sí misma. El sistema usa los datos del encargado registrados en la ficha.)*

Fecha: {{fecha}}
Paciente (menor): {{paciente_nombre}}
Cédula o identificación del menor: {{paciente_cedula}}
Persona encargada: {{encargado_nombre}}
Cédula del encargado: {{encargado_cedula}}
Relación con el menor (madre, padre, tutor u otra): ____________________________

Todo lo explicado en los apartados 1 al 6 de este documento aplica a los datos del menor: quién es el responsable, qué datos se recogen, para qué se usan, que se guardan en servidores de Supabase en Estados Unidos, los derechos de acceso, rectificación y supresión, y el plazo de conservación. Los derechos del menor los ejerce su encargado, y los contactos de la clínica son los mismos.

Declaro que soy la persona legalmente responsable del menor, que leí este documento y que me explicaron lo que no entendí. Autorizo de forma libre y expresa a {{clinica_nombre}} a tratar los datos personales del menor, incluidos sus datos de salud, para los fines descritos, y a almacenarlos en servidores ubicados en Estados Unidos. También entiendo que, mientras sea menor, el presupuesto y las comunicaciones de la clínica se enviarán a mí.

Nombre del encargado: {{encargado_nombre}}
Cédula: {{encargado_cedula}}

Firma: ____________________________

Fecha: ____________________________
