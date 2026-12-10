# Catálogo de hallazgos (borrador, falta revisión del Dr.)

Textos que el paciente lee en la sección "Qué tiene, explicado" de su plan. Redactados para una persona sin formación médica, de usted, en español de Costa Rica. Cada párrafo es editable por la clínica dentro del sistema.

## Formato (para cargar la semilla con un script)

Cada hallazgo es un bloque que empieza con `### Nombre` y siguen líneas `- clave: valor`, en este orden:

- `grupo`: agrupación para mostrar la lista en Catálogo.
- `usa_dientes`: `sí` o `no` (si se marca en uno o varios dientes del odontograma).
- `usa_caras`: `sí` o `no` (si además se marcan las caras del diente).
- `pestana`: la pestaña del diagnóstico donde aparece. Una de: `caries_fracturas`, `encias_hueso`, `endodoncia`, `ausentes_implantes`, `operatoria_color`, `rehabilitacion`, `ortodoncia_rostro_atm`, `otro`.
- `opcion` (opcional): lo que se elige al marcar el hallazgo, con la forma `tipo: valor, valor`. El tipo es `grado`, `estado` o `ubicacion`. Si falta, el hallazgo no pide opción.
- `dientes_opcionales` (opcional): `sí` si el hallazgo se puede marcar en dientes pero también sin ninguno (periodontitis, gingivitis, placa y sarro). Solo con `usa_dientes: sí`.
- `caras_opcionales` (opcional): `sí` si el hallazgo usa caras pero no se exige elegir una (desgaste, fractura). Solo con `usa_caras: sí`.
- `libre` (opcional): `sí` si el diagnóstico lleva un nombre que escribe quien diagnostica (solo "Otro diagnóstico"); sus dientes son opcionales.
- `dibujo` (opcional): clave corta y fija con la que el dibujo del documento reconoce el hallazgo aunque la clínica lo renombre. Las claves válidas están en `app/src/lib/pestanas.ts`.
- `texto`: el párrafo completo, en una sola línea.

Un bloque termina donde empieza el siguiente `###`. Las líneas que empiezan con `#` o `##` son títulos y no son datos.

## Dientes

### Caries
- grupo: Dientes
- usa_dientes: sí
- usa_caras: sí
- pestana: caries_fracturas
- dibujo: caries
- texto: La caries es una zona del diente que se ha ido debilitando por las bacterias de la boca y los azúcares de la comida. Empieza en la capa externa y, si no se atiende, puede avanzar hacia el interior del diente y llegar al nervio. En sus etapas iniciales muchas veces no duele, por eso se detecta en la revisión. Entre más temprano se trate, más sencillo suele ser el tratamiento y más del diente natural se conserva.

### Mancha blanca (caries incipiente)
- grupo: Dientes
- usa_dientes: sí
- usa_caras: sí
- pestana: caries_fracturas
- texto: Una mancha blanca y opaca sobre el diente indica que el esmalte perdió minerales, y es el primer aviso de una posible caries. En esta etapa el diente todavía no tiene hueco, y en algunos casos se puede reforzar con una buena higiene, flúor y cambios en la alimentación, siempre con seguimiento del dentista. Si se ignora, la zona puede seguir debilitándose hasta formar una caries que requiera arreglo. Es común verla alrededor de los brackets.

### Restauración filtrada o en mal estado
- grupo: Dientes
- usa_dientes: sí
- usa_caras: sí
- pestana: operatoria_color
- dibujo: restauracion_mala
- texto: Una restauración es el material con el que se arregló un diente antes, como una resina o una amalgama. Con los años puede desgastarse, quebrarse o despegarse en los bordes. Por esos espacios pueden entrar bacterias y producir una nueva caries debajo, aunque desde afuera no se note. Por eso el dentista revisa su estado en cada control. Según lo que se encuentre, puede bastar con pulirla o arreglarla, o puede ser mejor cambiarla por una nueva.

### Diente fracturado o fisurado
- grupo: Dientes
- usa_dientes: sí
- usa_caras: sí
- pestana: caries_fracturas
- opcion: ubicacion: corona, raiz
- dibujo: fractura
- caras_opcionales: sí
- texto: Un diente puede quebrarse por un golpe, por morder algo duro o por el desgaste de muchos años. A veces se pierde un pedazo visible y otras veces solo hay una fisura fina que casi no se ve, pero que molesta al masticar o con el frío y el calor. Lo que corresponde hacer depende de qué tan profunda sea la fractura y de si llegó al nervio. Conviene revisarlo pronto para evitar que se agrande.

### Desgaste dental
- grupo: Dientes
- usa_dientes: sí
- usa_caras: sí
- pestana: caries_fracturas
- opcion: grado: leve, moderado, severo
- dibujo: desgaste
- caras_opcionales: sí
- texto: El desgaste dental es la pérdida lenta del esmalte, la capa dura que protege el diente. Puede deberse a apretar o rechinar los dientes, a una mordida que no encaja bien, a cepillarse con mucha fuerza o a bebidas y alimentos ácidos. Al adelgazarse el esmalte, los dientes pueden verse más cortos, más amarillos o volverse sensibles. El dentista identifica la causa, porque tratar solo el desgaste sin atender el motivo hace que vuelva a ocurrir.

### Desgaste en el cuello del diente
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: caries_fracturas
- texto: Es una pequeña muesca o ranura cerca de la encía, justo donde el diente se une con ella. Suele aparecer por cepillarse con demasiada fuerza, por tensión al morder o por la acidez de ciertos alimentos. Muchas personas la notan porque el diente se pone sensible al aire frío o a las bebidas heladas. Si es pequeña, puede cubrirse con un material del color del diente, y siempre se revisa la causa para que no avance.

### Sensibilidad dental
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: caries_fracturas
- texto: La sensibilidad es un dolor corto y agudo al tomar algo frío, caliente o dulce, o al respirar aire frío. Ocurre cuando la dentina, la capa que está debajo del esmalte, queda expuesta y deja pasar el estímulo hacia el nervio. Sus causas son varias, como el desgaste, una encía retraída, una caries o una fisura. Por eso el dentista busca primero el origen, y según el caso recomienda pastas especiales, flúor u otro tratamiento.

### Cambio de color del diente
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: operatoria_color
- dibujo: color
- texto: Los dientes pueden oscurecerse o mancharse por el café, el té, el tabaco, ciertos medicamentos, un golpe antiguo o un nervio que dejó de estar sano. Cuando una mancha afecta a todos los dientes, el origen suele ser externo o de la edad. Cuando cambia un solo diente, conviene revisarlo, porque puede indicar un problema por dentro. Según la causa existen distintas opciones para devolver un color más parejo.

### Nervio inflamado (pulpitis)
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: endodoncia
- texto: En el centro de cada diente está la pulpa, donde viven el nervio y los vasos sanguíneos. Cuando una caries profunda, una fractura o un golpe llegan hasta ella, se inflama y puede doler mucho, sobre todo con lo caliente o lo frío, o por la noche. Si la inflamación es leve, a veces el diente se recupera al retirar la causa. Si es más avanzada, suele necesitar un tratamiento de conductos para salvar el diente.

### Nervio sin vida (necrosis pulpar)
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: endodoncia
- dibujo: necrosis
- texto: Ocurre cuando el nervio del diente deja de estar vivo, por una caries muy profunda o por un golpe. A veces avisa con un dolor fuerte que luego desaparece, y otras veces no duele nada, pero el diente puede oscurecerse. Aunque no moleste, las bacterias que quedan dentro pueden causar una infección. Por eso se recomienda tratarlo, normalmente con una endodoncia, que limpia el interior y permite conservar el diente en la boca.

### Infección en la raíz (absceso)
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: endodoncia
- dibujo: lesion_apical
- texto: Un absceso es una acumulación de pus que se forma en la punta de la raíz de un diente cuando las bacterias del interior llegan al hueso que lo rodea. Puede causar dolor al masticar, hinchazón, un granito en la encía o mal sabor de boca, y a veces no da ninguna señal. Es una infección que no se quita sola, por lo que necesita atención del dentista, quien indicará el tratamiento adecuado para su caso.

### Diente con tratamiento de nervio previo
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: endodoncia
- opcion: estado: aceptable, no_aceptable
- dibujo: conductos
- texto: Es un diente al que ya se le hizo una endodoncia, es decir, se le limpió el interior y se rellenó. Estos dientes pueden durar muchos años, pero quedan más frágiles porque pierden parte de su estructura, y con el tiempo pueden quebrarse. Por eso el dentista revisa con radiografías que el tratamiento siga en buen estado y, en muchos casos, recomienda protegerlos con una restauración fuerte o una corona.

### Raíz remanente
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: caries_fracturas
- texto: Se llama así a lo que queda de un diente cuando la corona, la parte visible, se destruyó por una caries grande o una fractura y solo permanece la raíz dentro del hueso. Aunque no duela, puede infectarse y afectar el hueso y las encías vecinas. Dependiendo de cuánto diente queda y de su estado, el dentista evaluará si se puede reconstruir o si es mejor retirarla.

### Diente con movilidad
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: encias_hueso
- opcion: grado: leve, moderado, severo
- texto: Los dientes están firmes porque el hueso y las encías los sostienen. Si un diente se mueve, es señal de que ese soporte se ha debilitado. Las causas más comunes son una enfermedad de las encías, un golpe, apretar mucho los dientes o una mordida que lo carga de más. Mientras más temprano se revise, más posibilidades hay de estabilizarlo. El dentista determina la causa y define si el diente puede conservarse.

### Corona o puente en mal estado
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: rehabilitacion
- dibujo: corona_mala
- texto: Las coronas y los puentes son piezas fabricadas que cubren o reemplazan dientes. Con los años pueden aflojarse, quebrarse, desajustarse en el borde o dejar pasar bacterias hacia el diente que cubren. Algunas veces se nota a simple vista y otras solo se ve en una radiografía. Si el diente de abajo sigue sano, a veces se puede reparar o rehacer la pieza. Si está dañado, será necesario atenderlo primero.

### Caries en diente de leche
- grupo: Dientes
- usa_dientes: sí
- usa_caras: sí
- pestana: caries_fracturas
- dibujo: caries
- texto: Los dientes de leche también se dañan con caries, y avanzan más rápido porque su esmalte es más delgado. Es importante atenderlos aunque se vayan a caer, porque guardan el lugar de los dientes permanentes y permiten masticar y hablar bien. Una caries sin tratar puede doler e infectarse, y afectar al diente definitivo que viene debajo. El tratamiento se adapta a la edad del niño o la niña y se hace con calma.

## Ausencias y espacios

### Diente ausente
- grupo: Ausencias y espacios
- usa_dientes: sí
- usa_caras: no
- pestana: ausentes_implantes
- dibujo: ausente
- texto: Cuando falta un diente, los vecinos tienden a inclinarse hacia el espacio y el diente de enfrente puede salirse de su posición. Con el tiempo cambia la forma de morder, se acumula más comida y el hueso de esa zona se va reduciendo. Además puede afectar la masticación, el habla y la apariencia de la sonrisa. Existen distintas formas de reponerlo, como implantes, puentes o prótesis, y el dentista le explicará las que se ajusten a su caso.

### Diente retenido o impactado
- grupo: Ausencias y espacios
- usa_dientes: sí
- usa_caras: no
- pestana: ausentes_implantes
- dibujo: impactado
- texto: Un diente retenido es el que no logró salir a su lugar en la boca y se quedó dentro del hueso o de la encía, a menudo porque no tuvo espacio o creció en mala posición. A veces no da molestias, pero puede empujar a los dientes vecinos, causar quistes o infecciones. Se detecta con radiografías. Según el caso, el dentista puede recomendar vigilarlo, ayudarlo a salir con ortodoncia o retirarlo con una cirugía.

### Tercer molar (muela del juicio)
- grupo: Ausencias y espacios
- usa_dientes: sí
- usa_caras: no
- pestana: ausentes_implantes
- texto: Las muelas del juicio son los últimos dientes en salir, generalmente entre los 17 y los 25 años. Muchas veces no hay suficiente espacio y salen inclinadas, a medias o quedan debajo de la encía. Eso puede causar dolor, infecciones en la encía de alrededor, caries en la muela vecina o apiñamiento. No todas se deben retirar, y la radiografía ayuda al dentista a decidir si conviene hacerlo en su caso.

### Diente de más (supernumerario)
- grupo: Ausencias y espacios
- usa_dientes: sí
- usa_caras: no
- pestana: ausentes_implantes
- texto: Algunas personas tienen uno o más dientes adicionales a los 32 que tiene una boca de adulto. Pueden verse en la boca o estar escondidos dentro del hueso, y se descubren casi siempre con una radiografía. Pueden desordenar los demás dientes, impedir que un diente normal salga o dejar espacios. Según su posición y las molestias que cause, el dentista valorará si es mejor observarlo o retirarlo.

## Encías

### Placa y sarro
- grupo: Encías
- usa_dientes: sí
- usa_caras: no
- pestana: encias_hueso
- opcion: grado: leve, moderado, severo
- dientes_opcionales: sí
- texto: La placa es una capa pegajosa de bacterias que se forma todo el tiempo sobre los dientes. Si no se retira con el cepillado y el hilo dental, se endurece y se convierte en sarro, que ya no se quita en casa. El sarro irrita las encías, favorece el mal aliento y facilita la caries. Se elimina en el consultorio con una limpieza profesional, y la higiene diaria ayuda a que se acumule más lentamente.

### Gingivitis
- grupo: Encías
- usa_dientes: sí
- usa_caras: no
- pestana: encias_hueso
- opcion: grado: leve, moderado, severo
- dientes_opcionales: sí
- texto: La gingivitis es la inflamación de la encía, causada por la placa bacteriana que se acumula en el borde de los dientes. Se nota porque las encías están rojas, hinchadas o sangran al cepillarse o usar hilo dental. Es la etapa inicial de la enfermedad de las encías y, por lo general, se puede revertir con una limpieza profesional y buenos hábitos de higiene en casa. Si no se atiende, puede avanzar a una forma más seria.

### Periodontitis
- grupo: Encías
- usa_dientes: sí
- usa_caras: no
- pestana: encias_hueso
- opcion: grado: leve, moderado, severo
- dibujo: hueso
- dientes_opcionales: sí
- texto: La periodontitis es una enfermedad de las encías que ya afecta el hueso y los tejidos que sostienen los dientes. Entre la encía y el diente se forman bolsas donde se acumulan bacterias. Puede dar mal aliento, sangrado, encías retraídas y dientes que se mueven, aunque a veces avanza sin dolor. No se cura del todo, pero con tratamiento y control constante se puede detener su avance. Mientras antes se atienda, mejor se conserva el soporte de los dientes.

### Recesión de encía
- grupo: Encías
- usa_dientes: sí
- usa_caras: no
- pestana: encias_hueso
- opcion: grado: leve, moderado, severo
- dibujo: recesion
- texto: Es cuando la encía se retira hacia atrás y deja expuesta una parte de la raíz del diente. Puede verse como si el diente fuera más largo, y muchas veces produce sensibilidad. Se asocia con un cepillado muy fuerte, enfermedad de las encías, apretar los dientes, dientes mal alineados o encías muy delgadas. El tratamiento depende de la causa y de cuánta encía se perdió, y puede incluir cambios de hábitos, cuidado de la zona o cirugía.

### Sonrisa gingival
- grupo: Encías
- usa_dientes: no
- usa_caras: no
- pestana: encias_hueso
- dibujo: sonrisa_gingival
- texto: Se habla de sonrisa gingival cuando al sonreír se ve una cantidad grande de encía sobre los dientes superiores. Puede deberse a que los dientes quedaron cortos por el tipo de erupción, a un labio superior que sube mucho o a la posición de los huesos de la cara. Muchas personas la consideran parte de su sonrisa, y para otras es algo que quisieran cambiar. Existen varias opciones y el dentista le explicará cuál se ajusta a su caso.

## Mordida y alineación

### Apiñamiento dental
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: El apiñamiento ocurre cuando no hay espacio suficiente en los huesos para que todos los dientes queden bien alineados, por lo que se encuentran montados o girados unos sobre otros. Además de la apariencia, dificulta la limpieza, porque la placa se acumula en lugares donde el cepillo no llega, y eso favorece las caries y los problemas de encías. La ortodoncia es la forma habitual de ordenar los dientes, y el tipo de aparato depende de cada caso.

### Espacios entre dientes (diastema)
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: Un diastema es un espacio entre dos dientes, y es más común verlo entre los dos dientes frontales de arriba. Puede deberse a dientes pequeños en relación con el hueso, a un frenillo grueso, a un hábito como empujar con la lengua o a la pérdida de algún diente. En muchos casos no representa un problema de salud, sino de gusto personal. Se puede cerrar con ortodoncia o con restauraciones, según la causa.

### Diente rotado (giroversión)
- grupo: Mordida y alineación
- usa_dientes: sí
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: Se llama giroversión cuando un diente está girado sobre su propio eje, de modo que se ve de lado o torcido en lugar de mirar de frente. Suele ser por falta de espacio, por la salida tardía de un diente o por un hábito. Además de la estética, puede dificultar la limpieza y afectar la mordida. La ortodoncia es el tratamiento que permite girarlo hasta su posición, y en algunos casos requiere sostenerlo después con un retenedor.

### Maloclusión Clase I
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: Se llama Clase I a una relación normal entre las muelas de arriba y las de abajo, donde los huesos de las dos mandíbulas están bien proporcionados entre sí. Sin embargo, aunque el encaje de fondo sea normal, los dientes pueden estar apiñados, separados, rotados o inclinados. En estos casos el problema es de posición de los dientes y no de la proporción entre los huesos, y suele resolverse con ortodoncia.

### Maloclusión Clase II
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: En la Clase II la mandíbula de abajo queda más atrás de lo normal respecto a la de arriba, o la de arriba está más adelantada. Por eso los dientes superiores se ven muy salidos y puede haber un mentón que parece pequeño. Puede afectar la masticación, aumentar el riesgo de golpes en los dientes de adelante y condicionar la estética del perfil. El tratamiento depende de la edad y de qué hueso interviene, y lo define el ortodoncista.

### Maloclusión Clase III
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: En la Clase III la mandíbula de abajo queda más adelante de lo normal en relación con la de arriba, por lo que los dientes inferiores quedan por delante de los superiores. Puede deberse a una mandíbula inferior grande, a un maxilar superior pequeño o a una combinación de ambos, y a veces tiene un componente familiar. Puede afectar la masticación y el perfil de la cara. El tratamiento varía según la edad y la causa, y a veces requiere un enfoque combinado.

### Mordida abierta
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: Hay mordida abierta cuando, al cerrar la boca, algunos dientes no se tocan y queda un espacio entre los de arriba y los de abajo. Es más común en la parte de adelante. Puede relacionarse con hábitos como chuparse el dedo, usar chupón por mucho tiempo, empujar los dientes con la lengua o respirar por la boca, y también con el crecimiento de los huesos. Puede afectar el morder, el habla y la estética.

### Mordida profunda
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: En una mordida profunda, los dientes de arriba cubren demasiado a los de abajo cuando se cierra la boca. En casos marcados, los dientes de abajo pueden tocar la encía por detrás de los de arriba, lo que provoca desgaste o molestias. Puede deberse al tamaño de los huesos, a la posición de los dientes o a hábitos. Se valora con un estudio completo, porque el tratamiento depende de la causa.

### Mordida cruzada anterior
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: Es cuando uno o más dientes de arriba, en la parte de adelante, quedan por detrás de los de abajo al cerrar la boca, al revés de lo habitual. Puede desgastar los dientes y dañar la encía por el golpe constante al morder. Se puede deber a la posición de un diente o a la relación entre los huesos. Mientras más temprano se detecta, más opciones de tratamiento hay, y por eso conviene valorarla pronto, sobre todo en niños.

### Mordida cruzada posterior
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: Ocurre cuando los dientes de atrás de arriba encajan por dentro de los de abajo, en uno o ambos lados, en lugar de quedar por fuera como normalmente sucede. Muchas veces se debe a que el maxilar superior es angosto. Puede hacer que la mandíbula se desvíe al cerrar, provocar desgaste desigual y molestias en la articulación. En niños suele tratarse con aparatos que ensanchan el paladar, y en adultos las opciones varían.

### Resalte aumentado
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: El resalte es la distancia entre los dientes de arriba y los de abajo, medida de adelante hacia atrás. Cuando es grande, los dientes frontales superiores se ven más salidos y quedan más expuestos a golpes y fracturas, además de afectar la forma de cerrar los labios. Puede deberse a la posición de los dientes, al tamaño de los huesos o a hábitos infantiles. La ortodoncia es la vía principal para corregirlo.

### Desvío de la línea media
- grupo: Mordida y alineación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: La línea media es la línea imaginaria que pasa entre los dos dientes frontales superiores, y normalmente coincide con la de los dientes de abajo y con el centro de la cara. Si está corrida, se nota en la sonrisa. Puede deberse a un diente que se movió, a la pérdida de un diente, al apiñamiento o a una diferencia entre los lados de la mandíbula. Se valora con un estudio, porque la solución depende de la causa.

## Función y articulación

### Bruxismo
- grupo: Función y articulación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: El bruxismo es apretar o rechinar los dientes, muchas veces de noche y sin darse cuenta. Se relaciona con el estrés, el sueño y la forma de la mordida. Con el tiempo puede desgastar o fracturar los dientes, causar sensibilidad y producir dolor de cabeza o cansancio en la mandíbula al despertar. No se cura del todo, pero se puede controlar, por ejemplo con una placa de descanso que protege los dientes y alivia la tensión.

### Trastorno de la articulación (ATM)
- grupo: Función y articulación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: La articulación temporomandibular, o ATM, es la que une la mandíbula con el cráneo, justo delante de los oídos. Cuando se altera puede dar chasquidos, dolor al abrir la boca o masticar, limitación del movimiento, dolor de cabeza o de oído. Puede relacionarse con bruxismo, estrés, golpes o la forma de morder. El dentista evalúa cada caso y puede recomendar medidas de cuidado, una placa de descanso u otros tratamientos.

### Perfil facial
- grupo: Función y articulación
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: El perfil facial es la forma de la cara vista de lado, y refleja cómo están ubicados la frente, la nariz, los labios y el mentón. La posición de los dientes y de los huesos de las mandíbulas influye en cómo se ve. Se estudia con fotografías y radiografías para planear la ortodoncia, porque mover los dientes también puede cambiar un poco la apariencia del perfil. Cada rostro es distinto y el plan se adapta a usted.

## Estética

### Dientes pequeños o de forma irregular
- grupo: Estética
- usa_dientes: sí
- usa_caras: no
- pestana: operatoria_color
- texto: Algunas personas tienen dientes más pequeños de lo normal, con forma de clavija o con bordes irregulares, ya sea de nacimiento o por desgaste. Esto puede dejar espacios, dar una sonrisa dispareja o hacer que los dientes se vean cortos. No es un problema de salud, sino una decisión estética. Se pueden mejorar con restauraciones, carillas o coronas, y el dentista le muestra qué opciones existen según la condición de sus dientes.

### Pérdida de volumen o líneas de expresión
- grupo: Estética
- usa_dientes: no
- usa_caras: no
- pestana: ortodoncia_rostro_atm
- texto: Con la edad, y también por la genética y los hábitos, la cara pierde volumen y aparecen líneas de expresión alrededor de la boca, la frente o el entrecejo. Los labios y las mejillas pueden verse más delgados. La armonización orofacial reúne procedimientos que buscan equilibrar la apariencia del rostro junto con la sonrisa. Se valora de forma individual en consulta, y se explica qué es posible y qué no antes de decidir.

## Tejidos blandos

### Lesión en tejidos blandos
- grupo: Tejidos blandos
- usa_dientes: no
- usa_caras: no
- pestana: otro
- texto: Se llama así a cualquier cambio en las encías, la lengua, las mejillas, el paladar o el piso de la boca, como una llaga, una mancha, un bulto o una zona que no cicatriza. La mayoría son pasajeras y se deben a roces, mordidas o irritación. Sin embargo, si una lesión dura más de dos semanas, el dentista debe revisarla y, en algunos casos, tomar una pequeña muestra para analizarla. Revisarla a tiempo siempre es lo más seguro.

### Diente muy destruido
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: caries_fracturas
- dibujo: destruido
- texto: Es un diente que perdió una parte tan grande de su estructura, por caries, por golpes o por restauraciones muy extensas, que ya queda poco para sostener un arreglo. A veces todavía se puede reconstruir con un poste y una corona, y otras veces es más seguro retirarlo. El dentista lo decide con una radiografía, viendo cuánta raíz sana queda y si el diente aguantaría las fuerzas de la masticación.

### Agrandamiento de la encía (hiperplasia gingival)
- grupo: Encías
- usa_dientes: sí
- usa_caras: no
- pestana: encias_hueso
- dibujo: hiperplasia
- texto: Es cuando la encía crece más de lo normal y cubre una parte mayor del diente, con una forma abultada o redondeada. Puede deberse a la inflamación por placa, a cambios hormonales o al efecto secundario de algunos medicamentos. Además de afectar la apariencia, dificulta la limpieza y favorece que la inflamación continúe. El dentista busca la causa y, según el caso, indica una limpieza profunda o una pequeña cirugía para recortar el exceso.

### Seno maxilar bajo (neumatizado)
- grupo: Encías
- usa_dientes: sí
- usa_caras: no
- pestana: encias_hueso
- dibujo: seno
- texto: El seno maxilar es un espacio con aire dentro del hueso de la mejilla, justo encima de las muelas superiores. En algunas personas ese espacio es muy grande o baja hasta quedar muy cerca de las raíces, y deja poco hueso para colocar un implante. Se detecta en radiografías y tomografías. Si falta hueso, existen procedimientos para levantar el piso del seno y ganar espacio, que el dentista le explicará en su caso.

### Lesión en la punta de la raíz (lesión apical)
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: endodoncia
- opcion: grado: leve, moderado, severo
- dibujo: lesion_apical
- texto: Es una zona oscura que se ve en la radiografía alrededor de la punta de la raíz, y que indica que hay una infección o inflamación en el hueso de esa zona, casi siempre porque el nervio del diente se dañó. A veces no duele y se descubre en un control. Puede ser leve, moderada o severa según su tamaño. Suele tratarse con una endodoncia o con un retratamiento, y se vigila con radiografías hasta que el hueso se recupere.

### Instrumento roto en el conducto
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: endodoncia
- dibujo: instrumento
- texto: Durante una endodoncia se usan limas muy finas para limpiar el interior de la raíz. En raras ocasiones una de ellas se quiebra y un pedacito queda dentro del conducto. No siempre causa problemas, pero puede impedir limpiar bien esa zona. El dentista lo ve en la radiografía y valora si se puede retirar, rodear con el tratamiento o dejarlo bajo control, según el estado del diente y de la raíz.

### Reabsorción de la raíz
- grupo: Dientes
- usa_dientes: sí
- usa_caras: no
- pestana: endodoncia
- opcion: ubicacion: externo, interno
- dibujo: reabsorcion
- texto: La reabsorción es una pérdida progresiva de parte de la raíz, como si el propio cuerpo la fuera desgastando desde afuera o desde adentro. Puede producirse por golpes, por una infección, por movimientos de ortodoncia o sin causa clara, y al inicio casi no da síntomas. Se identifica en radiografías. Según su ubicación y su avance, puede ser posible detenerla con tratamiento, o puede ser necesario valorar otras opciones para el diente.

### Implante existente
- grupo: Tratamientos previos
- usa_dientes: sí
- usa_caras: no
- pestana: ausentes_implantes
- opcion: estado: ok, mal_posicionado, con_perdida_osea, con_encia_retraida
- dibujo: implante
- texto: Un implante es un tornillo de titanio que se colocó en el hueso para reemplazar la raíz de un diente. Con buen cuidado puede durar muchos años, pero igual que un diente natural necesita higiene y controles. Aquí se anota cómo se encuentra: si está bien, si quedó en una posición poco favorable o si hay pérdida de hueso o retracción de la encía a su alrededor, que son señales que el dentista debe vigilar o tratar a tiempo.

### Diente impactado con infección
- grupo: Ausencias y espacios
- usa_dientes: sí
- usa_caras: no
- pestana: ausentes_implantes
- dibujo: impactado_infectado
- texto: Un diente impactado es el que no logró salir a su lugar y quedó encerrado en el hueso o en la encía. Cuando además se infecta, es común notar dolor, inflamación, mal sabor o dificultad para abrir la boca, aunque a veces solo se descubre en la radiografía. La infección puede extenderse a los tejidos vecinos, por eso conviene atenderla pronto. Lo habitual es retirar el diente o liberar su zona, y el dentista lo valora en su caso.

### Restauración existente
- grupo: Tratamientos previos
- usa_dientes: sí
- usa_caras: sí
- pestana: operatoria_color
- opcion: estado: ok, con_filtracion, con_desgaste, con_fractura, con_color, poco_estetico
- dibujo: restauracion
- texto: Una restauración es el material con el que se reparó un diente antes, como una resina o una amalgama. Aquí se anota cómo se encuentra hoy, y en qué caras del diente está, para dar seguimiento a las que están bien y programar el cambio de las que presentan algún problema, como filtración, desgaste, fractura, cambio de color o una apariencia que ya no es la ideal.

### Poste dentro de la raíz
- grupo: Tratamientos previos
- usa_dientes: sí
- usa_caras: no
- pestana: operatoria_color
- opcion: estado: ok, deficiente
- dibujo: poste
- texto: Un poste es una pequeña varilla que se coloca dentro de la raíz de un diente con endodoncia para sostener la reconstrucción de la parte que se perdió. Si está bien ajustado, ayuda a que el diente resista la masticación. Si se afloja, se quiebra o queda con filtraciones, el diente puede fracturarse o infectarse. Aquí se anota cuál es su estado, para decidir si basta con vigilarlo o conviene rehacerlo.

### Dientes unidos con férula (ferulización)
- grupo: Tratamientos previos
- usa_dientes: sí
- usa_caras: no
- pestana: operatoria_color
- opcion: estado: ok, deficiente
- dibujo: ferulizacion
- texto: La ferulización consiste en unir dos o más dientes entre sí con un alambre fino y un material del color del diente, para que se sostengan unos a otros cuando alguno tiene movilidad, por ejemplo por pérdida de hueso. Con el tiempo puede aflojarse o acumular placa y sarro en los espacios. Aquí se anota si se encuentra en buen estado o si presenta problemas, para decidir si se mantiene, se repara o se cambia.

### Carilla existente
- grupo: Tratamientos previos
- usa_dientes: sí
- usa_caras: no
- pestana: rehabilitacion
- opcion: estado: ok, con_filtracion, con_desgaste, con_fractura, con_color, poco_estetico
- dibujo: carilla
- texto: Una carilla es una lámina delgada de porcelana o resina que se coloca sobre la cara visible de un diente para mejorar su forma, tamaño o color. Con los años puede despegarse, mancharse en los bordes, desgastarse o quebrarse. Aquí se anota cómo se encuentra cada una, para saber si basta con controlarla o si conviene repararla o reemplazarla.

### Corona existente
- grupo: Tratamientos previos
- usa_dientes: sí
- usa_caras: no
- pestana: rehabilitacion
- opcion: estado: ok, con_filtracion, con_desgaste, con_fractura, con_color, poco_estetico
- dibujo: corona
- texto: Una corona es una funda que cubre todo el diente por encima de la encía, para protegerlo y devolverle su forma y su fuerza. Puede ser de metal, de porcelana o de ambos. Con el tiempo pueden aparecer caries en el borde, desgaste, fracturas, oscurecimiento o una apariencia poco estética. Aquí se anota el estado de cada una, para decidir si se deja en control o se reemplaza.

### Onlay existente
- grupo: Tratamientos previos
- usa_dientes: sí
- usa_caras: no
- pestana: rehabilitacion
- opcion: estado: ok, con_filtracion, con_desgaste, con_fractura, con_color, poco_estetico
- dibujo: onlay
- texto: Un onlay es una restauración fuerte, hecha en laboratorio, que cubre una parte importante de la superficie de masticación de una muela sin necesidad de cubrir el diente completo. Con el paso del tiempo puede filtrarse en los bordes, desgastarse, fracturarse o cambiar de color. Aquí se anota cómo está cada uno, para saber si se mantiene en control o si es mejor repararlo o cambiarlo.

### Puente existente
- grupo: Tratamientos previos
- usa_dientes: sí
- usa_caras: no
- pestana: rehabilitacion
- opcion: estado: ok, con_filtracion, con_desgaste, con_fractura, con_color, poco_estetico
- dibujo: puente
- texto: Un puente reemplaza uno o varios dientes ausentes apoyándose en los dientes de los lados, que se tallan para sostenerlo. Con los años puede aparecer caries en los dientes que lo sostienen, desgaste, fracturas o problemas de encía y de color. Aquí se anota cómo se encuentra, para decidir si se deja en control o si conviene rehacerlo.

### Prótesis existente
- grupo: Tratamientos previos
- usa_dientes: sí
- usa_caras: no
- pestana: rehabilitacion
- opcion: estado: ok, con_filtracion, con_desgaste, con_fractura, con_color, poco_estetico
- dibujo: protesis
- texto: Una prótesis es un aparato que repone varios dientes o todos los dientes que faltan, y puede ser removible o fija. Con el uso se desgasta, se fractura, se afloja o deja de ajustar bien, porque la encía y el hueso cambian con los años. Aquí se anota cómo está la que usa hoy, para saber si necesita reparación, un ajuste o un reemplazo.

### Otro diagnóstico
- grupo: Otros
- usa_dientes: sí
- usa_caras: no
- pestana: otro
- libre: sí
- texto: Es un diagnóstico que no aparece en la lista, y que el dentista anotó con un nombre propio. Puede referirse a uno o varios dientes, o a la boca en general, y trae sus observaciones para que usted entienda qué se encontró y por qué importa. Si tiene dudas sobre este punto, el dentista se lo explicará con más detalle durante la consulta.
