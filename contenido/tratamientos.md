# Catálogo de tratamientos (borrador, falta revisión del Dr.)

Textos que el paciente lee en la sección "Qué es cada tratamiento" de su plan. Redactados para una persona sin formación médica, de usted, en español de Costa Rica. Cada párrafo es editable por la clínica dentro del sistema. Los precios no están aquí: el catálogo de precios lo carga la clínica.

## Formato (para cargar la semilla con un script)

Cada tratamiento es un bloque que empieza con `### Nombre` y siguen líneas `- clave: valor`, en este orden:

- `grupo`: agrupación para mostrar la lista.
- `unidad`: cómo se cobra el precio. Uno de estos cuatro valores: `unidad` (una vez por servicio, o un par de arcadas en los retenedores), `diente` (por cada diente), `arcada` (por cada arcada, la de arriba o la de abajo) o `cuotas` (tratamiento largo que se paga con prima y mensualidades).
- `dibujo` (opcional): clave corta y fija con la que el dibujo del documento reconoce el tratamiento aunque la clínica lo renombre. Las claves válidas están en `app/src/lib/pestanas.ts`.
- `texto`: el párrafo completo, en una sola línea.

Un bloque termina donde empieza el siguiente `###`. Las líneas que empiezan con `#` o `##` son títulos y no son datos. La relación de cada tratamiento con la tarifa mínima del Colegio está en `mapeo-tarifas.csv`, usando el mismo nombre del `###`.

## Diagnóstico

### Consulta diagnóstica
- grupo: Diagnóstico
- unidad: unidad
- texto: Es la primera cita completa, en la que el dentista revisa su boca con detalle y conversa con usted sobre lo que le molesta y lo que desea lograr. Normalmente incluye radiografías, modelos de sus dientes y el registro de cada diente en el odontograma, aunque según el caso las radiografías y los modelos pueden cobrarse aparte. Con esa información se hace el diagnóstico y se arma su plan de tratamiento.

### Radiografía
- grupo: Diagnóstico
- unidad: unidad
- texto: Es una imagen que permite ver lo que no se alcanza a ver con los ojos, como el interior de los dientes, la raíz, el hueso que los sostiene y las caries que se esconden entre dientes. Se toma en pocos segundos y es indolora. Se usa dosis baja de radiación y el dentista la indica solo cuando aporta información necesaria para el diagnóstico o para vigilar un tratamiento. Se siguen las medidas de protección que corresponden.

### Radiografía panorámica
- grupo: Diagnóstico
- unidad: unidad
- texto: Es una sola imagen que muestra todos los dientes, ambas mandíbulas y las articulaciones de la mandíbula. Para tomarla, usted se queda de pie, sin moverse, unos segundos mientras el equipo gira alrededor de su cabeza, sin ningún dolor. Sirve para ver dientes que no han salido, muelas del juicio, pérdida de hueso y otras situaciones, y es muy útil para planear tratamientos como ortodoncia, cirugías o implantes.

### Estudio de ortodoncia
- grupo: Diagnóstico
- unidad: unidad
- texto: Es el conjunto de registros que el ortodoncista necesita para planear su tratamiento. Incluye radiografías, fotografías de la cara y de los dientes, y modelos o escaneos de la boca. Con eso se analizan la posición de los dientes, el tamaño y la relación de los huesos y el perfil de la cara, y se define qué tipo de aparato conviene, cuánto puede durar y qué se espera lograr. También sirve de punto de partida para comparar el avance.

### Fotografías clínicas
- grupo: Diagnóstico
- unidad: unidad
- texto: Son fotos de la cara, la sonrisa y el interior de la boca que se toman en el consultorio con luz y ángulos controlados. Quedan guardadas en su expediente y permiten estudiar con calma cada detalle, explicarle lo que se observa y comparar la situación antes, durante y después del tratamiento. Son parte del diagnóstico en ortodoncia y en tratamientos estéticos, y no se usan para otro fin sin su autorización.

## Prevención y encías

### Limpieza con flúor
- grupo: Prevención y encías
- unidad: unidad
- texto: La limpieza profesional retira la placa y el sarro que no se quitan con el cepillado, y pule los dientes para que las bacterias se adhieran con menos facilidad. Luego se aplica flúor, un mineral que fortalece el esmalte. No es dolorosa, aunque si las encías están inflamadas puede haber algo de molestia o sangrado. Se recomienda repetirla periódicamente, con la frecuencia que indique el dentista según su riesgo de caries y de enfermedad de encías.

### Limpieza con raspado
- grupo: Prevención y encías
- unidad: unidad
- texto: Cuando hay mucho sarro acumulado, sobre todo cerca o debajo de la encía, se hace una limpieza más profunda con un aparato de ultrasonido y con instrumentos manuales. Se retira el sarro de la superficie de los dientes y se pulen, para que la encía pueda desinflamarse. Puede aplicarse anestesia local si hay sensibilidad. Después, el dentista le indica cómo cuidar la zona en casa y cada cuánto debe volver a controles.

### Sellante de fosas y fisuras
- grupo: Prevención y encías
- unidad: diente
- texto: Las muelas tienen surcos profundos donde se acumulan restos de comida y donde el cepillo no llega bien. El sellante es una capa fina de material líquido que se aplica sobre esos surcos y se endurece con una luz especial. No requiere anestesia ni se corta el diente. Ayuda a reducir el riesgo de caries en esa zona, aunque no sustituye el cepillado. Se revisa en los controles y se repara si se desgasta.

### Raspado y alisado radicular
- grupo: Prevención y encías
- unidad: unidad
- texto: Es un tratamiento para la enfermedad de las encías que ya llegó por debajo de ellas. Con anestesia local, se limpian las raíces de los dientes para retirar sarro y bacterias de las bolsas que se formaron, y se alisa la superficie para que la encía vuelva a adherirse mejor. Suele hacerse por sectores, en una o varias citas. Después se necesita un buen cuidado en casa y controles periódicos para mantener el resultado.

### Cirugía periodontal
- grupo: Prevención y encías
- unidad: unidad
- texto: Es un procedimiento que se realiza con anestesia local cuando la limpieza profunda no es suficiente para controlar la enfermedad de las encías. El dentista separa la encía para llegar a la raíz, limpiar con mayor precisión y, si se requiere, reacomodar los tejidos. Puede haber algo de inflamación y molestia los primeros días, que se controlan con indicaciones y medicamentos. Después necesita cuidados especiales y controles para vigilar la cicatrización.

## Restauraciones

### Resina simple
- grupo: Restauraciones
- unidad: diente
- dibujo: restauracion
- texto: Es el arreglo de una caries pequeña o de un desgaste que afecta una sola cara del diente. Se quita la parte dañada y se rellena con resina, un material del color del diente que se endurece con una luz. Normalmente se hace con anestesia local en una sola cita. Al terminar se pule y se revisa la mordida. Es una forma de conservar el diente y devolverle su forma y función.

### Resina compleja
- grupo: Restauraciones
- unidad: diente
- dibujo: restauracion
- texto: Es la reconstrucción con resina de un diente que perdió más estructura, como cuando la caries o la fractura afectan dos o más caras. Se limpia la zona dañada y se va reconstruyendo el diente por capas, que se endurecen con luz, hasta recuperar su forma y su contacto con los dientes vecinos. Se realiza con anestesia local y suele terminarse en una cita. Se ajusta la mordida al final para que se sienta cómoda.

### Resina cervical
- grupo: Restauraciones
- unidad: diente
- dibujo: restauracion
- texto: Es una resina que se coloca en la zona del diente cercana a la encía, donde a veces se forman muescas o caries. Se limpia el área y se rellena con material del color del diente, lo que protege la raíz, reduce la sensibilidad y mejora la apariencia. Muchas veces se hace con anestesia local en una sola cita. También es importante corregir la causa, como un cepillado muy fuerte o una mordida que carga de más al diente.

### Reconstrucción por fractura
- grupo: Restauraciones
- unidad: diente
- dibujo: restauracion
- texto: Cuando un diente se quiebra por un golpe o por desgaste, se puede reconstruir con resina, un material del color del diente. El dentista elige el tono, da forma al material por capas y lo endurece con luz hasta devolverle su tamaño y su aspecto. El procedimiento puede requerir anestesia. Si la fractura llegó al nervio o dejó muy poco diente, quizá se necesite un tratamiento adicional, como endodoncia o corona, que se le explicará aparte.

### Provisional
- grupo: Restauraciones
- unidad: diente
- texto: Es una restauración temporal que protege el diente mientras se espera un tratamiento definitivo, por ejemplo mientras se fabrica una corona o se completa un tratamiento de nervio. Está hecha de un material que se coloca fácilmente y dura un tiempo limitado, por lo que no está diseñada para quedarse. Conviene masticar con cuidado y evitar alimentos duros o pegajosos. Si se despega o se quiebra, hay que avisar a la clínica para repararla.

## Endodoncia

### Endodoncia en diente anterior
- grupo: Endodoncia
- unidad: diente
- dibujo: conductos
- texto: Es el tratamiento de conductos de los dientes del frente, que suelen tener una raíz. Se realiza con anestesia local: se abre el diente, se retira el nervio dañado o infectado, se limpia y se desinfecta el interior y se rellena para sellarlo. Luego el diente se restaura y, según el caso, se protege con una corona. La meta es conservar el diente natural en lugar de retirarlo. Después puede haber molestia leve unos días.

### Endodoncia en premolar
- grupo: Endodoncia
- unidad: diente
- dibujo: conductos
- texto: Los premolares son los dientes que están entre los colmillos y las muelas, y suelen tener una o dos raíces. La endodoncia consiste en retirar el nervio inflamado o infectado con anestesia local, limpiar y desinfectar los conductos y sellarlos con un material especial. Puede hacerse en una o varias citas. Como el diente queda más frágil, el dentista normalmente recomienda restaurarlo bien y, en muchos casos, protegerlo con una corona.

### Endodoncia en molar
- grupo: Endodoncia
- unidad: diente
- dibujo: conductos
- texto: Las muelas tienen varias raíces y conductos más finos y curvos, por lo que su tratamiento de nervio es el más largo y delicado. Con anestesia local, se retira el nervio dañado, se limpian y desinfectan los conductos y se sellan. Puede requerir más de una cita. La muela queda con menos estructura, así que normalmente se recomienda protegerla con una corona después. Se hace para evitar que se infecte o que sea necesario retirarla.

### Retratamiento de endodoncia
- grupo: Endodoncia
- unidad: diente
- dibujo: conductos
- texto: A veces un diente que ya tuvo tratamiento de nervio vuelve a infectarse o a molestar, porque quedaron bacterias o entró contaminación después. El retratamiento consiste en reabrir el diente, retirar el relleno anterior, limpiar y desinfectar de nuevo los conductos y volver a sellarlos. Es más complejo que el primero y su resultado depende de cada caso. Si no es posible repetirlo, el dentista le explicará otras opciones, como una pequeña cirugía en la punta de la raíz.

### Pulpotomía
- grupo: Endodoncia
- unidad: diente
- texto: Es un tratamiento en el que se retira solo la parte superior del nervio, la que está inflamada, y se deja la parte sana de la raíz protegida con un material especial. Se usa sobre todo en dientes de leche con caries profunda, y a veces en dientes permanentes jóvenes. Se hace con anestesia local, y luego el diente se restaura, muchas veces con una corona. Permite conservar el diente hasta que le llegue su momento natural de caerse.

### Poste y muñón
- grupo: Endodoncia
- unidad: diente
- dibujo: poste
- texto: Cuando a un diente con tratamiento de nervio le queda muy poca estructura, hace falta darle un soporte antes de colocarle una corona. El poste es una pequeña varilla que se fija dentro de la raíz, y el muñón es el material que reconstruye la parte superior del diente. Juntos forman una base firme sobre la cual se cementa la corona. Es una pieza que no se ve, porque queda cubierta por la corona.

## Coronas y prótesis

### Corona de porcelana o zirconio
- grupo: Coronas y prótesis
- unidad: diente
- dibujo: corona
- texto: Es una pieza que cubre todo el diente y que se fabrica en laboratorio con un material de color similar al del diente, como porcelana o zirconio. Se desgasta el diente un poco para darle espacio, se toma una medida de la boca o un escaneo y se coloca una corona provisional mientras se fabrica la definitiva. En la segunda cita se prueba y se cementa. Se usa para proteger dientes débiles, quebrados o con tratamiento de nervio.

### Corona de metal y porcelana
- grupo: Coronas y prótesis
- unidad: diente
- dibujo: corona
- texto: Es una corona con una base de metal cubierta por porcelana del color del diente. El metal le da resistencia y la porcelana, la apariencia natural. Se prepara el diente, se toma una medida o escaneo, se coloca una corona provisional y, cuando la definitiva está lista, se prueba y se cementa. Se usa para proteger dientes debilitados o reemplazar coronas viejas. Con los años, en el borde de la encía puede notarse una línea oscura del metal.

### Corona metálica
- grupo: Coronas y prótesis
- unidad: diente
- dibujo: corona
- texto: Es una corona fabricada completamente en metal. Es muy resistente y exige remover menos cantidad de diente, por eso se usa sobre todo en muelas de atrás donde la fuerza al masticar es alta y donde la apariencia importa menos. Se prepara el diente, se toma una medida, se coloca un provisional y luego se cementa la definitiva. Su desventaja principal es el color metálico, que se nota si se ve al sonreír.

### Prótesis parcial removible
- grupo: Coronas y prótesis
- unidad: arcada
- dibujo: protesis
- texto: Es una prótesis que repone varios dientes perdidos y que usted puede quitarse y ponerse. Se apoya en los dientes que quedan y en la encía, con ganchos o cierres que la sostienen. Se fabrica con una medida de su boca y requiere varias citas de prueba y ajuste. Puede ser de acrílico, de un material flexible o con estructura de metal. Necesita limpieza diaria y revisiones, porque la boca cambia con el tiempo y puede ser necesario ajustarla.

### Prótesis total (dentadura completa)
- grupo: Coronas y prótesis
- unidad: arcada
- dibujo: protesis
- texto: Es la dentadura que reemplaza todos los dientes de una arcada, la de arriba o la de abajo. Se apoya sobre la encía y se hace a la medida con varias citas para tomar medidas, probar y ajustar. Al comienzo se necesita un tiempo de adaptación para hablar y masticar con ella, y es normal que requiera algunos ajustes. Se retira para dormir y para la limpieza, y se revisa periódicamente, porque la encía cambia con los años.

## Implantes

### Implante dental
- grupo: Implantes
- unidad: diente
- dibujo: implante
- texto: Un implante es un pequeño tornillo de titanio que se coloca en el hueso, en el lugar de la raíz de un diente que falta. Se hace con anestesia local en una cirugía programada. Luego se espera un tiempo para que el hueso se integre al implante, y después se coloca encima la corona. Para saber si es una opción para usted, el dentista revisa la cantidad de hueso, el estado de las encías y su salud general, y se puede necesitar un estudio de imagen.

### Corona sobre implante
- grupo: Implantes
- unidad: diente
- dibujo: corona
- texto: Es la pieza que se ve sobre un implante y que reemplaza la parte visible del diente que faltaba. Se fabrica en laboratorio con una medida de la boca o un escaneo, en un material como la porcelana o el zirconio, y se une al implante mediante un pequeño conector llamado pilar. Se hace una vez que el hueso se ha integrado al implante. Requiere la misma higiene que un diente natural y controles periódicos.

### Sobredentadura sobre implantes
- grupo: Implantes
- unidad: arcada
- texto: Es una dentadura removible que, en lugar de apoyarse solo sobre la encía, se sujeta a implantes mediante unos pequeños cierres. Eso le da más firmeza que una dentadura convencional, y reduce que se mueva al hablar o masticar. Usted se la quita para limpiarla y para dormir. Requiere colocar los implantes en una cirugía y esperar su integración al hueso. Después necesita controles y cambios periódicos de los cierres.

## Cirugía

### Extracción simple
- grupo: Cirugía
- unidad: diente
- dibujo: extraccion
- texto: Es el retiro de un diente que está visible en la boca y que puede sacarse sin necesidad de abrir la encía. Se hace con anestesia local, por lo que durante el procedimiento no debería sentir dolor, solo presión. Después de la extracción, el dentista le dará indicaciones para cuidar la herida, controlar el sangrado y la inflamación, y evitar complicaciones como la alveolitis. Es normal sentir molestia los primeros días.

### Extracción compleja
- grupo: Cirugía
- unidad: diente
- dibujo: extraccion
- texto: Se llama así cuando el diente está quebrado, tiene raíces curvas o muy firmes, o se encuentra parcialmente cubierto por hueso o encía. Puede requerir abrir la encía, dividir el diente en partes o retirar un poco de hueso para sacarlo con seguridad. Se hace con anestesia local y, después, se sutura la encía. Puede haber más inflamación y molestia que en una extracción simple, y se entregan indicaciones por escrito para el cuidado en casa.

### Extracción de muela del juicio
- grupo: Cirugía
- unidad: diente
- dibujo: extraccion
- texto: Es la cirugía para retirar una muela del juicio que no ha podido salir bien, que está inclinada o que se encuentra debajo de la encía o del hueso. Se hace con anestesia local, y a veces se acompaña de sedación si el dentista lo recomienda. Se abre la encía, se retira la muela y se sutura. Después es normal tener inflamación y molestia unos días, y se indican medicamentos y cuidados para una buena recuperación.

### Exposición de diente retenido
- grupo: Cirugía
- unidad: diente
- texto: Cuando un diente no sale por sí solo, el ortodoncista puede pedir una pequeña cirugía para dejarlo al descubierto. Con anestesia local, se abre la encía sobre el diente y, en muchos casos, se pega un pequeño botón al que luego se conecta una cadena o un resorte de ortodoncia. Con el tiempo, el diente se va guiando hasta su lugar en la fila. Es un trabajo conjunto entre el cirujano y el ortodoncista.

## Ortodoncia

### Ortodoncia con brackets metálicos
- grupo: Ortodoncia
- unidad: cuotas
- texto: Son pequeñas piezas de metal que se pegan a los dientes y que, unidas por un alambre, los van moviendo poco a poco hacia su lugar. Es la opción más conocida y resistente. Usted viene a controles cada mes para ajustar el aparato, y la duración total depende de cada caso. Requiere una higiene muy cuidadosa y evitar alimentos duros o pegajosos. Al terminar se usa un retenedor para ayudar a mantener la posición de los dientes.

### Ortodoncia con brackets estéticos
- grupo: Ortodoncia
- unidad: cuotas
- texto: Funcionan igual que los brackets metálicos, pero las piezas son de un material transparente o del color del diente, por lo que se notan menos al sonreír. Se pegan a los dientes y, con un alambre, los van moviendo hacia su posición. Requieren controles mensuales y buen cuidado, porque pueden manchar o quebrarse más fácilmente que los metálicos. La duración y la forma de trabajar dependen del diagnóstico. Al terminar se usa un retenedor.

### Alineadores transparentes (hasta 12)
- grupo: Ortodoncia
- unidad: cuotas
- texto: Son láminas plásticas transparentes, hechas a la medida de sus dientes con un escaneo o un molde. Cada juego mueve los dientes un poco, y usted cambia de alineador según indique el ortodoncista. Se retiran para comer y cepillarse, pero hay que llevarlos puestos la mayor parte del día para que funcionen. Esta opción de hasta 12 alineadores es para casos sencillos, y se valora en el diagnóstico si es adecuada para usted.

### Alineadores transparentes (hasta 25)
- grupo: Ortodoncia
- unidad: cuotas
- texto: Es el mismo sistema de láminas plásticas transparentes y removibles, pero con un plan de hasta 25 alineadores, pensado para casos de mayor movimiento. Cada juego se usa por el tiempo que indique el ortodoncista, casi todo el día, y se quita para comer y cepillarse. Requiere constancia, porque si no se usan como se indica, el tratamiento se atrasa. Se valora en el diagnóstico si el caso puede resolverse con esta opción.

### Control mensual de ortodoncia
- grupo: Ortodoncia
- unidad: unidad
- texto: Es la cita periódica durante el tratamiento de ortodoncia. En ella se revisa cómo van moviéndose los dientes, se cambia o se ajusta el alambre y se revisa que los aparatos estén firmes. También se refuerzan las instrucciones de higiene. Faltar a los controles o espaciarlos demasiado puede alargar el tratamiento. Si un aparato se despega o le molesta entre citas, conviene comunicarse con la clínica para que se lo revisen.

### Retenedor fijo
- grupo: Ortodoncia
- unidad: unidad
- texto: Es un alambre delgado que se pega por detrás de los dientes del frente al terminar la ortodoncia (el precio incluye las dos arcadas), con el fin de ayudar a que se mantengan en su nueva posición. No se ve desde afuera y usted no se lo quita. Requiere limpiar con cuidado, usando hilo especial, y conviene revisarlo en los controles porque puede despegarse. Los dientes pueden volver a moverse con los años, y por eso se recomienda mantener la retención.

### Retenedor removible
- grupo: Ortodoncia
- unidad: unidad
- texto: Es una placa o lámina transparente hecha a la medida (el precio incluye las dos arcadas), que se usa al terminar la ortodoncia para mantener los dientes en su lugar. Se coloca y se retira con facilidad. El dentista le indica cuántas horas al día y por cuánto tiempo debe usarlo, porque al principio se necesita más y luego puede reducirse. Hay que limpiarlo a diario, guardarlo en su estuche y cuidarlo del calor. Si se pierde o se quiebra, conviene reponerlo pronto.

### Remoción de aparatos de ortodoncia
- grupo: Ortodoncia
- unidad: unidad
- texto: Es la cita en la que se terminan los brackets: se retiran con cuidado los aparatos y se limpia el material que quedó pegado en los dientes. Luego se pule y se toman las medidas necesarias para el retenedor, o se coloca el retenedor ese mismo día, según el caso. Normalmente no duele, aunque los dientes pueden sentirse sensibles unos días. Es un momento importante, pues empieza la etapa de retención para mantener el resultado.

## Estética

### Blanqueamiento en consultorio
- grupo: Estética
- unidad: unidad
- dibujo: blanqueamiento
- texto: Es un procedimiento que aclara el color de los dientes con un gel blanqueador que se aplica en el consultorio, protegiendo antes las encías. A veces se usa una luz para activar el producto. Se realiza en una cita y el dentista valora antes que sus dientes y encías estén sanos. Es común sentir algo de sensibilidad unos días. El resultado varía de una persona a otra, y no cambia el color de las restauraciones ni de las coronas.

### Blanqueamiento en casa
- grupo: Estética
- unidad: unidad
- dibujo: blanqueamiento
- texto: Se hacen fundas de plástico a la medida de sus dientes. En ellas se coloca un gel blanqueador de baja concentración y las usa en su casa, durante el tiempo y la frecuencia que le indique el dentista. Es un proceso más gradual que el del consultorio. Antes se revisa que no haya caries ni problemas de encías. Puede producir sensibilidad pasajera. El resultado varía de persona a persona, y el color de las restauraciones no cambia.

### Carilla de resina directa
- grupo: Estética
- unidad: diente
- dibujo: carilla
- texto: Es una capa de resina del color del diente que se construye directamente sobre su superficie para mejorar su forma, tamaño o color. El dentista la va moldeando por capas y las endurece con luz, y se termina en la misma cita. Muchas veces se necesita desgastar muy poco o nada el diente. Es una opción económica, pero puede manchar o desgastarse con los años más rápido que la porcelana, y a veces necesita pulido o reparación.

### Carilla de resina indirecta
- grupo: Estética
- unidad: diente
- dibujo: carilla
- texto: Es una lámina de resina fabricada fuera de la boca, en el laboratorio, a partir de una medida del diente, y luego pegada sobre su superficie frontal. Requiere dos citas, en las que se prepara el diente, se toma la medida y se pega la carilla definitiva. Mejora la forma, el tamaño o el color de los dientes. Al estar elaborada fuera de la boca, su acabado suele ser más uniforme que el de una carilla hecha directamente.

### Carilla de porcelana
- grupo: Estética
- unidad: diente
- dibujo: carilla
- texto: Es una lámina muy delgada de porcelana, hecha a la medida en laboratorio, que se pega a la cara visible del diente para cambiar su color, forma o tamaño. Se desgasta una capa muy fina del diente, se toma una medida o escaneo, se coloca un provisional y luego se pega la carilla definitiva. La porcelana mantiene bien su color y brillo. Ese desgaste no se puede revertir, así que el diente siempre necesitará una carilla u otra restauración, y el dentista le explica lo que implica antes de decidir.

### Diseño de sonrisa
- grupo: Estética
- unidad: unidad
- texto: Es un plan personalizado para mejorar la apariencia de su sonrisa, tomando en cuenta la forma, el tamaño y el color de los dientes, las encías y las proporciones de su rostro. Se parte de fotografías, escaneos o modelos, y se planea qué tratamientos hacen falta, como blanqueamiento, carillas, coronas o ortodoncia. Usted puede ver y opinar sobre la propuesta antes de empezar. El resultado final depende de la condición de sus dientes y de cada tratamiento.

### Toxina botulínica
- grupo: Estética
- unidad: unidad
- texto: Es una sustancia que se inyecta en pequeñas cantidades en ciertos músculos de la cara para relajarlos. Se usa en armonización orofacial para suavizar líneas de expresión y, en algunos casos, para aliviar la tensión muscular de la mandíbula. Se aplica en consultorio con una aguja muy fina, y el efecto aparece en los días siguientes y es temporal, por lo que se repite si se desea mantenerlo. Se valora en consulta si es adecuada para usted.

### Ácido hialurónico (relleno)
- grupo: Estética
- unidad: unidad
- texto: Es un gel que se inyecta en zonas de la cara, como los labios, las mejillas o alrededor de la boca, para devolver o aportar volumen y suavizar líneas. Es una sustancia que el cuerpo también produce de forma natural y se absorbe con el tiempo, por lo que su efecto no es permanente y puede necesitar repetirse. Puede causar hinchazón o moretones pasajeros. Se evalúa de manera individual qué cantidad y qué zonas son convenientes.

## Odontopediatría

### Corona de acero para diente de leche
- grupo: Odontopediatría
- unidad: diente
- dibujo: corona
- texto: Es una cubierta de metal, hecha de fábrica, que se ajusta sobre un diente de leche muy dañado por caries o por falta de esmalte. Protege el diente, evita que se rompa más y lo mantiene en su lugar hasta que llegue el diente definitivo. Se coloca en una sola cita, con anestesia local, y dura generalmente hasta que el diente se cae solo. Es una solución resistente que se usa mucho en niños.

### Mantenedor de espacio
- grupo: Odontopediatría
- unidad: unidad
- texto: Cuando un diente de leche se pierde antes de tiempo, los dientes vecinos pueden moverse hacia el hueco y quitar espacio al diente definitivo que viene. El mantenedor es un pequeño aparato de metal, hecho a la medida, que se coloca en la boca y conserva ese espacio hasta que el diente permanente salga. Normalmente no requiere anestesia y el niño debe cuidarlo con buena higiene. Se revisa en controles periódicos hasta que ya no se necesite.

## Función

### Placa de descanso (miorrelajante)
- grupo: Función
- unidad: unidad
- texto: Es una placa de plástico duro, hecha a la medida de sus dientes, que se usa generalmente por la noche. Protege los dientes del desgaste cuando se aprietan o se rechinan, y ayuda a relajar los músculos de la mandíbula. No cura el bruxismo, pero reduce sus efectos. Se ajusta en la clínica para que quede cómoda y no cambie la mordida. Debe limpiarse a diario, y se revisa en los controles, porque con el uso se desgasta.
