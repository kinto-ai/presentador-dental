-- GENERADO por scripts/cargar-catalogo.mjs desde la carpeta contenido/. No editar a mano: se vuelve a generar (mientras no esté aplicada en la nube).
-- Tandas 5 y 11. SOLO aditiva: una columna nueva en hallazgos y tratamientos, una clave más permitida en anexos y funciones que se envuelven o se reemplazan sin quitarles nada.
-- La versión 1.3.0 de la app (que sigue corriendo contra esta base) no lee ni escribe nada de lo nuevo, y los documentos nuevos le aparecen en su lista de anexos sin quedar elegidos.

-- 1. El texto original (de fábrica) de cada hallazgo y tratamiento, para "Volver al texto original". null = lo creó la clínica: no tiene a qué volver.
alter table public.hallazgos add column texto_original text;
alter table public.tratamientos add column texto_original text;

-- Solo la base escribe el original (al cargar el catálogo): una persona con sesión no lo cambia desde la API, porque entonces "volver al original" podría volver a cualquier cosa.
create function public.texto_original_de_fabrica() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.texto_original := case when tg_op = 'INSERT' then null else old.texto_original end;
  end if;
  return new;
end
$$;
create trigger hallazgos_texto_original before insert or update on public.hallazgos for each row execute function public.texto_original_de_fabrica();
create trigger tratamientos_texto_original before insert or update on public.tratamientos for each row execute function public.texto_original_de_fabrica();

-- Pone el original SOLO donde el nombre sigue siendo el de fábrica y todavía no lo tiene. Lo que la clínica renombró o creó queda sin original; su texto editado NO se toca.
-- Se puede correr cuantas veces se quiera: la segunda no cambia nada.
create function public.fijar_textos_originales(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $fijar$
begin
  update public.hallazgos h set texto_original = v.texto
  from (values
    ('Caries', 'La caries es una zona del diente que se ha ido debilitando por las bacterias de la boca y los azúcares de la comida. Empieza en la capa externa y, si no se atiende, puede avanzar hacia el interior del diente y llegar al nervio. En sus etapas iniciales muchas veces no duele, por eso se detecta en la revisión. Entre más temprano se trate, más sencillo suele ser el tratamiento y más del diente natural se conserva.'),
    ('Mancha blanca (caries incipiente)', 'Una mancha blanca y opaca sobre el diente indica que el esmalte perdió minerales, y es el primer aviso de una posible caries. En esta etapa el diente todavía no tiene hueco, y en algunos casos se puede reforzar con una buena higiene, flúor y cambios en la alimentación, siempre con seguimiento del dentista. Si se ignora, la zona puede seguir debilitándose hasta formar una caries que requiera arreglo. Es común verla alrededor de los brackets.'),
    ('Restauración filtrada o en mal estado', 'Una restauración es el material con el que se arregló un diente antes, como una resina o una amalgama. Con los años puede desgastarse, quebrarse o despegarse en los bordes. Por esos espacios pueden entrar bacterias y producir una nueva caries debajo, aunque desde afuera no se note. Por eso el dentista revisa su estado en cada control. Según lo que se encuentre, puede bastar con pulirla o arreglarla, o puede ser mejor cambiarla por una nueva.'),
    ('Diente fracturado o fisurado', 'Un diente puede quebrarse por un golpe, por morder algo duro o por el desgaste de muchos años. A veces se pierde un pedazo visible y otras veces solo hay una fisura fina que casi no se ve, pero que molesta al masticar o con el frío y el calor. Lo que corresponde hacer depende de qué tan profunda sea la fractura y de si llegó al nervio. Conviene revisarlo pronto para evitar que se agrande.'),
    ('Desgaste dental', 'El desgaste dental es la pérdida lenta del esmalte, la capa dura que protege el diente. Puede deberse a apretar o rechinar los dientes, a una mordida que no encaja bien, a cepillarse con mucha fuerza o a bebidas y alimentos ácidos. Al adelgazarse el esmalte, los dientes pueden verse más cortos, más amarillos o volverse sensibles. El dentista identifica la causa, porque tratar solo el desgaste sin atender el motivo hace que vuelva a ocurrir.'),
    ('Desgaste en el cuello del diente', 'Es una pequeña muesca o ranura cerca de la encía, justo donde el diente se une con ella. Suele aparecer por cepillarse con demasiada fuerza, por tensión al morder o por la acidez de ciertos alimentos. Muchas personas la notan porque el diente se pone sensible al aire frío o a las bebidas heladas. Si es pequeña, puede cubrirse con un material del color del diente, y siempre se revisa la causa para que no avance.'),
    ('Sensibilidad dental', 'La sensibilidad es un dolor corto y agudo al tomar algo frío, caliente o dulce, o al respirar aire frío. Ocurre cuando la dentina, la capa que está debajo del esmalte, queda expuesta y deja pasar el estímulo hacia el nervio. Sus causas son varias, como el desgaste, una encía retraída, una caries o una fisura. Por eso el dentista busca primero el origen, y según el caso recomienda pastas especiales, flúor u otro tratamiento.'),
    ('Cambio de color del diente', 'Los dientes pueden oscurecerse o mancharse por el café, el té, el tabaco, ciertos medicamentos, un golpe antiguo o un nervio que dejó de estar sano. Cuando una mancha afecta a todos los dientes, el origen suele ser externo o de la edad. Cuando cambia un solo diente, conviene revisarlo, porque puede indicar un problema por dentro. Según la causa existen distintas opciones para devolver un color más parejo.'),
    ('Nervio inflamado (pulpitis)', 'En el centro de cada diente está la pulpa, donde viven el nervio y los vasos sanguíneos. Cuando una caries profunda, una fractura o un golpe llegan hasta ella, se inflama y puede doler mucho, sobre todo con lo caliente o lo frío, o por la noche. Si la inflamación es leve, a veces el diente se recupera al retirar la causa. Si es más avanzada, suele necesitar un tratamiento de conductos para salvar el diente.'),
    ('Nervio sin vida (necrosis pulpar)', 'Ocurre cuando el nervio del diente deja de estar vivo, por una caries muy profunda o por un golpe. A veces avisa con un dolor fuerte que luego desaparece, y otras veces no duele nada, pero el diente puede oscurecerse. Aunque no moleste, las bacterias que quedan dentro pueden causar una infección. Por eso se recomienda tratarlo, normalmente con una endodoncia, que limpia el interior y permite conservar el diente en la boca.'),
    ('Infección en la raíz (absceso)', 'Un absceso es una acumulación de pus que se forma en la punta de la raíz de un diente cuando las bacterias del interior llegan al hueso que lo rodea. Puede causar dolor al masticar, hinchazón, un granito en la encía o mal sabor de boca, y a veces no da ninguna señal. Es una infección que no se quita sola, por lo que necesita atención del dentista, quien indicará el tratamiento adecuado para su caso.'),
    ('Diente con tratamiento de nervio previo', 'Es un diente al que ya se le hizo una endodoncia, es decir, se le limpió el interior y se rellenó. Estos dientes pueden durar muchos años, pero quedan más frágiles porque pierden parte de su estructura, y con el tiempo pueden quebrarse. Por eso el dentista revisa con radiografías que el tratamiento siga en buen estado y, en muchos casos, recomienda protegerlos con una restauración fuerte o una corona.'),
    ('Raíz remanente', 'Se llama así a lo que queda de un diente cuando la corona, la parte visible, se destruyó por una caries grande o una fractura y solo permanece la raíz dentro del hueso. Aunque no duela, puede infectarse y afectar el hueso y las encías vecinas. Dependiendo de cuánto diente queda y de su estado, el dentista evaluará si se puede reconstruir o si es mejor retirarla.'),
    ('Diente con movilidad', 'Los dientes están firmes porque el hueso y las encías los sostienen. Si un diente se mueve, es señal de que ese soporte se ha debilitado. Las causas más comunes son una enfermedad de las encías, un golpe, apretar mucho los dientes o una mordida que lo carga de más. Mientras más temprano se revise, más posibilidades hay de estabilizarlo. El dentista determina la causa y define si el diente puede conservarse.'),
    ('Corona o puente en mal estado', 'Las coronas y los puentes son piezas fabricadas que cubren o reemplazan dientes. Con los años pueden aflojarse, quebrarse, desajustarse en el borde o dejar pasar bacterias hacia el diente que cubren. Algunas veces se nota a simple vista y otras solo se ve en una radiografía. Si el diente de abajo sigue sano, a veces se puede reparar o rehacer la pieza. Si está dañado, será necesario atenderlo primero.'),
    ('Caries en diente de leche', 'Los dientes de leche también se dañan con caries, y avanzan más rápido porque su esmalte es más delgado. Es importante atenderlos aunque se vayan a caer, porque guardan el lugar de los dientes permanentes y permiten masticar y hablar bien. Una caries sin tratar puede doler e infectarse, y afectar al diente definitivo que viene debajo. El tratamiento se adapta a la edad del niño o la niña y se hace con calma.'),
    ('Diente ausente', 'Cuando falta un diente, los vecinos tienden a inclinarse hacia el espacio y el diente de enfrente puede salirse de su posición. Con el tiempo cambia la forma de morder, se acumula más comida y el hueso de esa zona se va reduciendo. Además puede afectar la masticación, el habla y la apariencia de la sonrisa. Existen distintas formas de reponerlo, como implantes, puentes o prótesis, y el dentista le explicará las que se ajusten a su caso.'),
    ('Diente retenido o impactado', 'Un diente retenido es el que no logró salir a su lugar en la boca y se quedó dentro del hueso o de la encía, a menudo porque no tuvo espacio o creció en mala posición. A veces no da molestias, pero puede empujar a los dientes vecinos, causar quistes o infecciones. Se detecta con radiografías. Según el caso, el dentista puede recomendar vigilarlo, ayudarlo a salir con ortodoncia o retirarlo con una cirugía.'),
    ('Tercer molar (muela del juicio)', 'Las muelas del juicio son los últimos dientes en salir, generalmente entre los 17 y los 25 años. Muchas veces no hay suficiente espacio y salen inclinadas, a medias o quedan debajo de la encía. Eso puede causar dolor, infecciones en la encía de alrededor, caries en la muela vecina o apiñamiento. No todas se deben retirar, y la radiografía ayuda al dentista a decidir si conviene hacerlo en su caso.'),
    ('Diente de más (supernumerario)', 'Algunas personas tienen uno o más dientes adicionales a los 32 que tiene una boca de adulto. Pueden verse en la boca o estar escondidos dentro del hueso, y se descubren casi siempre con una radiografía. Pueden desordenar los demás dientes, impedir que un diente normal salga o dejar espacios. Según su posición y las molestias que cause, el dentista valorará si es mejor observarlo o retirarlo.'),
    ('Placa y sarro', 'La placa es una capa pegajosa de bacterias que se forma todo el tiempo sobre los dientes. Si no se retira con el cepillado y el hilo dental, se endurece y se convierte en sarro, que ya no se quita en casa. El sarro irrita las encías, favorece el mal aliento y facilita la caries. Se elimina en el consultorio con una limpieza profesional, y la higiene diaria ayuda a que se acumule más lentamente.'),
    ('Gingivitis', 'La gingivitis es la inflamación de la encía, causada por la placa bacteriana que se acumula en el borde de los dientes. Se nota porque las encías están rojas, hinchadas o sangran al cepillarse o usar hilo dental. Es la etapa inicial de la enfermedad de las encías y, por lo general, se puede revertir con una limpieza profesional y buenos hábitos de higiene en casa. Si no se atiende, puede avanzar a una forma más seria.'),
    ('Periodontitis', 'La periodontitis es una enfermedad de las encías que ya afecta el hueso y los tejidos que sostienen los dientes. Entre la encía y el diente se forman bolsas donde se acumulan bacterias. Puede dar mal aliento, sangrado, encías retraídas y dientes que se mueven, aunque a veces avanza sin dolor. No se cura del todo, pero con tratamiento y control constante se puede detener su avance. Mientras antes se atienda, mejor se conserva el soporte de los dientes.'),
    ('Recesión de encía', 'Es cuando la encía se retira hacia atrás y deja expuesta una parte de la raíz del diente. Puede verse como si el diente fuera más largo, y muchas veces produce sensibilidad. Se asocia con un cepillado muy fuerte, enfermedad de las encías, apretar los dientes, dientes mal alineados o encías muy delgadas. El tratamiento depende de la causa y de cuánta encía se perdió, y puede incluir cambios de hábitos, cuidado de la zona o cirugía.'),
    ('Sonrisa gingival', 'Se habla de sonrisa gingival cuando al sonreír se ve una cantidad grande de encía sobre los dientes superiores. Puede deberse a que los dientes quedaron cortos por el tipo de erupción, a un labio superior que sube mucho o a la posición de los huesos de la cara. Muchas personas la consideran parte de su sonrisa, y para otras es algo que quisieran cambiar. Existen varias opciones y el dentista le explicará cuál se ajusta a su caso.'),
    ('Apiñamiento dental', 'El apiñamiento ocurre cuando no hay espacio suficiente en los huesos para que todos los dientes queden bien alineados, por lo que se encuentran montados o girados unos sobre otros. Además de la apariencia, dificulta la limpieza, porque la placa se acumula en lugares donde el cepillo no llega, y eso favorece las caries y los problemas de encías. La ortodoncia es la forma habitual de ordenar los dientes, y el tipo de aparato depende de cada caso.'),
    ('Espacios entre dientes (diastema)', 'Un diastema es un espacio entre dos dientes, y es más común verlo entre los dos dientes frontales de arriba. Puede deberse a dientes pequeños en relación con el hueso, a un frenillo grueso, a un hábito como empujar con la lengua o a la pérdida de algún diente. En muchos casos no representa un problema de salud, sino de gusto personal. Se puede cerrar con ortodoncia o con restauraciones, según la causa.'),
    ('Diente rotado (giroversión)', 'Se llama giroversión cuando un diente está girado sobre su propio eje, de modo que se ve de lado o torcido en lugar de mirar de frente. Suele ser por falta de espacio, por la salida tardía de un diente o por un hábito. Además de la estética, puede dificultar la limpieza y afectar la mordida. La ortodoncia es el tratamiento que permite girarlo hasta su posición, y en algunos casos requiere sostenerlo después con un retenedor.'),
    ('Maloclusión Clase I', 'Se llama Clase I a una relación normal entre las muelas de arriba y las de abajo, donde los huesos de las dos mandíbulas están bien proporcionados entre sí. Sin embargo, aunque el encaje de fondo sea normal, los dientes pueden estar apiñados, separados, rotados o inclinados. En estos casos el problema es de posición de los dientes y no de la proporción entre los huesos, y suele resolverse con ortodoncia.'),
    ('Maloclusión Clase II', 'En la Clase II la mandíbula de abajo queda más atrás de lo normal respecto a la de arriba, o la de arriba está más adelantada. Por eso los dientes superiores se ven muy salidos y puede haber un mentón que parece pequeño. Puede afectar la masticación, aumentar el riesgo de golpes en los dientes de adelante y condicionar la estética del perfil. El tratamiento depende de la edad y de qué hueso interviene, y lo define el ortodoncista.'),
    ('Maloclusión Clase III', 'En la Clase III la mandíbula de abajo queda más adelante de lo normal en relación con la de arriba, por lo que los dientes inferiores quedan por delante de los superiores. Puede deberse a una mandíbula inferior grande, a un maxilar superior pequeño o a una combinación de ambos, y a veces tiene un componente familiar. Puede afectar la masticación y el perfil de la cara. El tratamiento varía según la edad y la causa, y a veces requiere un enfoque combinado.'),
    ('Mordida abierta', 'Hay mordida abierta cuando, al cerrar la boca, algunos dientes no se tocan y queda un espacio entre los de arriba y los de abajo. Es más común en la parte de adelante. Puede relacionarse con hábitos como chuparse el dedo, usar chupón por mucho tiempo, empujar los dientes con la lengua o respirar por la boca, y también con el crecimiento de los huesos. Puede afectar el morder, el habla y la estética.'),
    ('Mordida profunda', 'En una mordida profunda, los dientes de arriba cubren demasiado a los de abajo cuando se cierra la boca. En casos marcados, los dientes de abajo pueden tocar la encía por detrás de los de arriba, lo que provoca desgaste o molestias. Puede deberse al tamaño de los huesos, a la posición de los dientes o a hábitos. Se valora con un estudio completo, porque el tratamiento depende de la causa.'),
    ('Mordida cruzada anterior', 'Es cuando uno o más dientes de arriba, en la parte de adelante, quedan por detrás de los de abajo al cerrar la boca, al revés de lo habitual. Puede desgastar los dientes y dañar la encía por el golpe constante al morder. Se puede deber a la posición de un diente o a la relación entre los huesos. Mientras más temprano se detecta, más opciones de tratamiento hay, y por eso conviene valorarla pronto, sobre todo en niños.'),
    ('Mordida cruzada posterior', 'Ocurre cuando los dientes de atrás de arriba encajan por dentro de los de abajo, en uno o ambos lados, en lugar de quedar por fuera como normalmente sucede. Muchas veces se debe a que el maxilar superior es angosto. Puede hacer que la mandíbula se desvíe al cerrar, provocar desgaste desigual y molestias en la articulación. En niños suele tratarse con aparatos que ensanchan el paladar, y en adultos las opciones varían.'),
    ('Resalte aumentado', 'El resalte es la distancia entre los dientes de arriba y los de abajo, medida de adelante hacia atrás. Cuando es grande, los dientes frontales superiores se ven más salidos y quedan más expuestos a golpes y fracturas, además de afectar la forma de cerrar los labios. Puede deberse a la posición de los dientes, al tamaño de los huesos o a hábitos infantiles. La ortodoncia es la vía principal para corregirlo.'),
    ('Desvío de la línea media', 'La línea media es la línea imaginaria que pasa entre los dos dientes frontales superiores, y normalmente coincide con la de los dientes de abajo y con el centro de la cara. Si está corrida, se nota en la sonrisa. Puede deberse a un diente que se movió, a la pérdida de un diente, al apiñamiento o a una diferencia entre los lados de la mandíbula. Se valora con un estudio, porque la solución depende de la causa.'),
    ('Bruxismo', 'El bruxismo es apretar o rechinar los dientes, muchas veces de noche y sin darse cuenta. Se relaciona con el estrés, el sueño y la forma de la mordida. Con el tiempo puede desgastar o fracturar los dientes, causar sensibilidad y producir dolor de cabeza o cansancio en la mandíbula al despertar. No se cura del todo, pero se puede controlar, por ejemplo con una placa de descanso que protege los dientes y alivia la tensión.'),
    ('Trastorno de la articulación (ATM)', 'La articulación temporomandibular, o ATM, es la que une la mandíbula con el cráneo, justo delante de los oídos. Cuando se altera puede dar chasquidos, dolor al abrir la boca o masticar, limitación del movimiento, dolor de cabeza o de oído. Puede relacionarse con bruxismo, estrés, golpes o la forma de morder. El dentista evalúa cada caso y puede recomendar medidas de cuidado, una placa de descanso u otros tratamientos.'),
    ('Perfil facial', 'El perfil facial es la forma de la cara vista de lado, y refleja cómo están ubicados la frente, la nariz, los labios y el mentón. La posición de los dientes y de los huesos de las mandíbulas influye en cómo se ve. Se estudia con fotografías y radiografías para planear la ortodoncia, porque mover los dientes también puede cambiar un poco la apariencia del perfil. Cada rostro es distinto y el plan se adapta a usted.'),
    ('Dientes pequeños o de forma irregular', 'Algunas personas tienen dientes más pequeños de lo normal, con forma de clavija o con bordes irregulares, ya sea de nacimiento o por desgaste. Esto puede dejar espacios, dar una sonrisa dispareja o hacer que los dientes se vean cortos. No es un problema de salud, sino una decisión estética. Se pueden mejorar con restauraciones, carillas o coronas, y el dentista le muestra qué opciones existen según la condición de sus dientes.'),
    ('Pérdida de volumen o líneas de expresión', 'Con la edad, y también por la genética y los hábitos, la cara pierde volumen y aparecen líneas de expresión alrededor de la boca, la frente o el entrecejo. Los labios y las mejillas pueden verse más delgados. La armonización orofacial reúne procedimientos que buscan equilibrar la apariencia del rostro junto con la sonrisa. Se valora de forma individual en consulta, y se explica qué es posible y qué no antes de decidir.'),
    ('Lesión en tejidos blandos', 'Se llama así a cualquier cambio en las encías, la lengua, las mejillas, el paladar o el piso de la boca, como una llaga, una mancha, un bulto o una zona que no cicatriza. La mayoría son pasajeras y se deben a roces, mordidas o irritación. Sin embargo, si una lesión dura más de dos semanas, el dentista debe revisarla y, en algunos casos, tomar una pequeña muestra para analizarla. Revisarla a tiempo siempre es lo más seguro.'),
    ('Diente muy destruido', 'Es un diente que perdió una parte tan grande de su estructura, por caries, por golpes o por restauraciones muy extensas, que ya queda poco para sostener un arreglo. A veces todavía se puede reconstruir con un poste y una corona, y otras veces es más seguro retirarlo. El dentista lo decide con una radiografía, viendo cuánta raíz sana queda y si el diente aguantaría las fuerzas de la masticación.'),
    ('Agrandamiento de la encía (hiperplasia gingival)', 'Es cuando la encía crece más de lo normal y cubre una parte mayor del diente, con una forma abultada o redondeada. Puede deberse a la inflamación por placa, a cambios hormonales o al efecto secundario de algunos medicamentos. Además de afectar la apariencia, dificulta la limpieza y favorece que la inflamación continúe. El dentista busca la causa y, según el caso, indica una limpieza profunda o una pequeña cirugía para recortar el exceso.'),
    ('Seno maxilar bajo (neumatizado)', 'El seno maxilar es un espacio con aire dentro del hueso de la mejilla, justo encima de las muelas superiores. En algunas personas ese espacio es muy grande o baja hasta quedar muy cerca de las raíces, y deja poco hueso para colocar un implante. Se detecta en radiografías y tomografías. Si falta hueso, existen procedimientos para levantar el piso del seno y ganar espacio, que el dentista le explicará en su caso.'),
    ('Lesión en la punta de la raíz (lesión apical)', 'Es una zona oscura que se ve en la radiografía alrededor de la punta de la raíz, y que indica que hay una infección o inflamación en el hueso de esa zona, casi siempre porque el nervio del diente se dañó. A veces no duele y se descubre en un control. Puede ser leve, moderada o severa según su tamaño. Suele tratarse con una endodoncia o con un retratamiento, y se vigila con radiografías hasta que el hueso se recupere.'),
    ('Instrumento roto en el conducto', 'Durante una endodoncia se usan limas muy finas para limpiar el interior de la raíz. En raras ocasiones una de ellas se quiebra y un pedacito queda dentro del conducto. No siempre causa problemas, pero puede impedir limpiar bien esa zona. El dentista lo ve en la radiografía y valora si se puede retirar, rodear con el tratamiento o dejarlo bajo control, según el estado del diente y de la raíz.'),
    ('Reabsorción de la raíz', 'La reabsorción es una pérdida progresiva de parte de la raíz, como si el propio cuerpo la fuera desgastando desde afuera o desde adentro. Puede producirse por golpes, por una infección, por movimientos de ortodoncia o sin causa clara, y al inicio casi no da síntomas. Se identifica en radiografías. Según su ubicación y su avance, puede ser posible detenerla con tratamiento, o puede ser necesario valorar otras opciones para el diente.'),
    ('Implante existente', 'Un implante es un tornillo de titanio que se colocó en el hueso para reemplazar la raíz de un diente. Con buen cuidado puede durar muchos años, pero igual que un diente natural necesita higiene y controles. Aquí se anota cómo se encuentra: si está bien, si quedó en una posición poco favorable o si hay pérdida de hueso o retracción de la encía a su alrededor, que son señales que el dentista debe vigilar o tratar a tiempo.'),
    ('Diente impactado con infección', 'Un diente impactado es el que no logró salir a su lugar y quedó encerrado en el hueso o en la encía. Cuando además se infecta, es común notar dolor, inflamación, mal sabor o dificultad para abrir la boca, aunque a veces solo se descubre en la radiografía. La infección puede extenderse a los tejidos vecinos, por eso conviene atenderla pronto. Lo habitual es retirar el diente o liberar su zona, y el dentista lo valora en su caso.'),
    ('Restauración existente', 'Una restauración es el material con el que se reparó un diente antes, como una resina o una amalgama. Aquí se anota cómo se encuentra hoy, y en qué caras del diente está, para dar seguimiento a las que están bien y programar el cambio de las que presentan algún problema, como filtración, desgaste, fractura, cambio de color o una apariencia que ya no es la ideal.'),
    ('Poste dentro de la raíz', 'Un poste es una pequeña varilla que se coloca dentro de la raíz de un diente con endodoncia para sostener la reconstrucción de la parte que se perdió. Si está bien ajustado, ayuda a que el diente resista la masticación. Si se afloja, se quiebra o queda con filtraciones, el diente puede fracturarse o infectarse. Aquí se anota cuál es su estado, para decidir si basta con vigilarlo o conviene rehacerlo.'),
    ('Dientes unidos con férula (ferulización)', 'La ferulización consiste en unir dos o más dientes entre sí con un alambre fino y un material del color del diente, para que se sostengan unos a otros cuando alguno tiene movilidad, por ejemplo por pérdida de hueso. Con el tiempo puede aflojarse o acumular placa y sarro en los espacios. Aquí se anota si se encuentra en buen estado o si presenta problemas, para decidir si se mantiene, se repara o se cambia.'),
    ('Carilla existente', 'Una carilla es una lámina delgada de porcelana o resina que se coloca sobre la cara visible de un diente para mejorar su forma, tamaño o color. Con los años puede despegarse, mancharse en los bordes, desgastarse o quebrarse. Aquí se anota cómo se encuentra cada una, para saber si basta con controlarla o si conviene repararla o reemplazarla.'),
    ('Corona existente', 'Una corona es una funda que cubre todo el diente por encima de la encía, para protegerlo y devolverle su forma y su fuerza. Puede ser de metal, de porcelana o de ambos. Con el tiempo pueden aparecer caries en el borde, desgaste, fracturas, oscurecimiento o una apariencia poco estética. Aquí se anota el estado de cada una, para decidir si se deja en control o se reemplaza.'),
    ('Onlay existente', 'Un onlay es una restauración fuerte, hecha en laboratorio, que cubre una parte importante de la superficie de masticación de una muela sin necesidad de cubrir el diente completo. Con el paso del tiempo puede filtrarse en los bordes, desgastarse, fracturarse o cambiar de color. Aquí se anota cómo está cada uno, para saber si se mantiene en control o si es mejor repararlo o cambiarlo.'),
    ('Puente existente', 'Un puente reemplaza uno o varios dientes ausentes apoyándose en los dientes de los lados, que se tallan para sostenerlo. Con los años puede aparecer caries en los dientes que lo sostienen, desgaste, fracturas o problemas de encía y de color. Aquí se anota cómo se encuentra, para decidir si se deja en control o si conviene rehacerlo.'),
    ('Prótesis existente', 'Una prótesis es un aparato que repone varios dientes o todos los dientes que faltan, y puede ser removible o fija. Con el uso se desgasta, se fractura, se afloja o deja de ajustar bien, porque la encía y el hueso cambian con los años. Aquí se anota cómo está la que usa hoy, para saber si necesita reparación, un ajuste o un reemplazo.'),
    ('Otro diagnóstico', 'Es un diagnóstico que no aparece en la lista, y que el dentista anotó con un nombre propio. Puede referirse a uno o varios dientes, o a la boca en general, y trae sus observaciones para que usted entienda qué se encontró y por qué importa. Si tiene dudas sobre este punto, el dentista se lo explicará con más detalle durante la consulta.')
  ) as v (nombre, texto)
  where h.clinica_id = clinica and h.nombre = v.nombre and h.texto_original is null;

  update public.tratamientos t set texto_original = v.texto
  from (values
    ('Consulta diagnóstica', 'Es la primera cita completa, en la que el dentista revisa su boca con detalle y conversa con usted sobre lo que le molesta y lo que desea lograr. Normalmente incluye radiografías, modelos de sus dientes y el registro de cada diente en el odontograma, aunque según el caso las radiografías y los modelos pueden cobrarse aparte. Con esa información se hace el diagnóstico y se arma su plan de tratamiento.'),
    ('Radiografía', 'Es una imagen que permite ver lo que no se alcanza a ver con los ojos, como el interior de los dientes, la raíz, el hueso que los sostiene y las caries que se esconden entre dientes. Se toma en pocos segundos y es indolora. Se usa dosis baja de radiación y el dentista la indica solo cuando aporta información necesaria para el diagnóstico o para vigilar un tratamiento. Se siguen las medidas de protección que corresponden.'),
    ('Radiografía panorámica', 'Es una sola imagen que muestra todos los dientes, ambas mandíbulas y las articulaciones de la mandíbula. Para tomarla, usted se queda de pie, sin moverse, unos segundos mientras el equipo gira alrededor de su cabeza, sin ningún dolor. Sirve para ver dientes que no han salido, muelas del juicio, pérdida de hueso y otras situaciones, y es muy útil para planear tratamientos como ortodoncia, cirugías o implantes.'),
    ('Estudio de ortodoncia', 'Es el conjunto de registros que el ortodoncista necesita para planear su tratamiento. Incluye radiografías, fotografías de la cara y de los dientes, y modelos o escaneos de la boca. Con eso se analizan la posición de los dientes, el tamaño y la relación de los huesos y el perfil de la cara, y se define qué tipo de aparato conviene, cuánto puede durar y qué se espera lograr. También sirve de punto de partida para comparar el avance.'),
    ('Fotografías clínicas', 'Son fotos de la cara, la sonrisa y el interior de la boca que se toman en el consultorio con luz y ángulos controlados. Quedan guardadas en su expediente y permiten estudiar con calma cada detalle, explicarle lo que se observa y comparar la situación antes, durante y después del tratamiento. Son parte del diagnóstico en ortodoncia y en tratamientos estéticos, y no se usan para otro fin sin su autorización.'),
    ('Limpieza con flúor', 'La limpieza profesional retira la placa y el sarro que no se quitan con el cepillado, y pule los dientes para que las bacterias se adhieran con menos facilidad. Luego se aplica flúor, un mineral que fortalece el esmalte. No es dolorosa, aunque si las encías están inflamadas puede haber algo de molestia o sangrado. Se recomienda repetirla periódicamente, con la frecuencia que indique el dentista según su riesgo de caries y de enfermedad de encías.'),
    ('Limpieza con raspado', 'Cuando hay mucho sarro acumulado, sobre todo cerca o debajo de la encía, se hace una limpieza más profunda con un aparato de ultrasonido y con instrumentos manuales. Se retira el sarro de la superficie de los dientes y se pulen, para que la encía pueda desinflamarse. Puede aplicarse anestesia local si hay sensibilidad. Después, el dentista le indica cómo cuidar la zona en casa y cada cuánto debe volver a controles.'),
    ('Sellante de fosas y fisuras', 'Las muelas tienen surcos profundos donde se acumulan restos de comida y donde el cepillo no llega bien. El sellante es una capa fina de material líquido que se aplica sobre esos surcos y se endurece con una luz especial. No requiere anestesia ni se corta el diente. Ayuda a reducir el riesgo de caries en esa zona, aunque no sustituye el cepillado. Se revisa en los controles y se repara si se desgasta.'),
    ('Raspado y alisado radicular', 'Es un tratamiento para la enfermedad de las encías que ya llegó por debajo de ellas. Con anestesia local, se limpian las raíces de los dientes para retirar sarro y bacterias de las bolsas que se formaron, y se alisa la superficie para que la encía vuelva a adherirse mejor. Suele hacerse por sectores, en una o varias citas. Después se necesita un buen cuidado en casa y controles periódicos para mantener el resultado.'),
    ('Cirugía periodontal', 'Es un procedimiento que se realiza con anestesia local cuando la limpieza profunda no es suficiente para controlar la enfermedad de las encías. El dentista separa la encía para llegar a la raíz, limpiar con mayor precisión y, si se requiere, reacomodar los tejidos. Puede haber algo de inflamación y molestia los primeros días, que se controlan con indicaciones y medicamentos. Después necesita cuidados especiales y controles para vigilar la cicatrización.'),
    ('Resina simple', 'Es el arreglo de una caries pequeña o de un desgaste que afecta una sola cara del diente. Se quita la parte dañada y se rellena con resina, un material del color del diente que se endurece con una luz. Normalmente se hace con anestesia local en una sola cita. Al terminar se pule y se revisa la mordida. Es una forma de conservar el diente y devolverle su forma y función.'),
    ('Resina compleja', 'Es la reconstrucción con resina de un diente que perdió más estructura, como cuando la caries o la fractura afectan dos o más caras. Se limpia la zona dañada y se va reconstruyendo el diente por capas, que se endurecen con luz, hasta recuperar su forma y su contacto con los dientes vecinos. Se realiza con anestesia local y suele terminarse en una cita. Se ajusta la mordida al final para que se sienta cómoda.'),
    ('Resina cervical', 'Es una resina que se coloca en la zona del diente cercana a la encía, donde a veces se forman muescas o caries. Se limpia el área y se rellena con material del color del diente, lo que protege la raíz, reduce la sensibilidad y mejora la apariencia. Muchas veces se hace con anestesia local en una sola cita. También es importante corregir la causa, como un cepillado muy fuerte o una mordida que carga de más al diente.'),
    ('Reconstrucción por fractura', 'Cuando un diente se quiebra por un golpe o por desgaste, se puede reconstruir con resina, un material del color del diente. El dentista elige el tono, da forma al material por capas y lo endurece con luz hasta devolverle su tamaño y su aspecto. El procedimiento puede requerir anestesia. Si la fractura llegó al nervio o dejó muy poco diente, quizá se necesite un tratamiento adicional, como endodoncia o corona, que se le explicará aparte.'),
    ('Provisional', 'Es una restauración temporal que protege el diente mientras se espera un tratamiento definitivo, por ejemplo mientras se fabrica una corona o se completa un tratamiento de nervio. Está hecha de un material que se coloca fácilmente y dura un tiempo limitado, por lo que no está diseñada para quedarse. Conviene masticar con cuidado y evitar alimentos duros o pegajosos. Si se despega o se quiebra, hay que avisar a la clínica para repararla.'),
    ('Endodoncia en diente anterior', 'Es el tratamiento de conductos de los dientes del frente, que suelen tener una raíz. Se realiza con anestesia local: se abre el diente, se retira el nervio dañado o infectado, se limpia y se desinfecta el interior y se rellena para sellarlo. Luego el diente se restaura y, según el caso, se protege con una corona. La meta es conservar el diente natural en lugar de retirarlo. Después puede haber molestia leve unos días.'),
    ('Endodoncia en premolar', 'Los premolares son los dientes que están entre los colmillos y las muelas, y suelen tener una o dos raíces. La endodoncia consiste en retirar el nervio inflamado o infectado con anestesia local, limpiar y desinfectar los conductos y sellarlos con un material especial. Puede hacerse en una o varias citas. Como el diente queda más frágil, el dentista normalmente recomienda restaurarlo bien y, en muchos casos, protegerlo con una corona.'),
    ('Endodoncia en molar', 'Las muelas tienen varias raíces y conductos más finos y curvos, por lo que su tratamiento de nervio es el más largo y delicado. Con anestesia local, se retira el nervio dañado, se limpian y desinfectan los conductos y se sellan. Puede requerir más de una cita. La muela queda con menos estructura, así que normalmente se recomienda protegerla con una corona después. Se hace para evitar que se infecte o que sea necesario retirarla.'),
    ('Retratamiento de endodoncia', 'A veces un diente que ya tuvo tratamiento de nervio vuelve a infectarse o a molestar, porque quedaron bacterias o entró contaminación después. El retratamiento consiste en reabrir el diente, retirar el relleno anterior, limpiar y desinfectar de nuevo los conductos y volver a sellarlos. Es más complejo que el primero y su resultado depende de cada caso. Si no es posible repetirlo, el dentista le explicará otras opciones, como una pequeña cirugía en la punta de la raíz.'),
    ('Pulpotomía', 'Es un tratamiento en el que se retira solo la parte superior del nervio, la que está inflamada, y se deja la parte sana de la raíz protegida con un material especial. Se usa sobre todo en dientes de leche con caries profunda, y a veces en dientes permanentes jóvenes. Se hace con anestesia local, y luego el diente se restaura, muchas veces con una corona. Permite conservar el diente hasta que le llegue su momento natural de caerse.'),
    ('Poste y muñón', 'Cuando a un diente con tratamiento de nervio le queda muy poca estructura, hace falta darle un soporte antes de colocarle una corona. El poste es una pequeña varilla que se fija dentro de la raíz, y el muñón es el material que reconstruye la parte superior del diente. Juntos forman una base firme sobre la cual se cementa la corona. Es una pieza que no se ve, porque queda cubierta por la corona.'),
    ('Corona de porcelana o zirconio', 'Es una pieza que cubre todo el diente y que se fabrica en laboratorio con un material de color similar al del diente, como porcelana o zirconio. Se desgasta el diente un poco para darle espacio, se toma una medida de la boca o un escaneo y se coloca una corona provisional mientras se fabrica la definitiva. En la segunda cita se prueba y se cementa. Se usa para proteger dientes débiles, quebrados o con tratamiento de nervio.'),
    ('Corona de metal y porcelana', 'Es una corona con una base de metal cubierta por porcelana del color del diente. El metal le da resistencia y la porcelana, la apariencia natural. Se prepara el diente, se toma una medida o escaneo, se coloca una corona provisional y, cuando la definitiva está lista, se prueba y se cementa. Se usa para proteger dientes debilitados o reemplazar coronas viejas. Con los años, en el borde de la encía puede notarse una línea oscura del metal.'),
    ('Corona metálica', 'Es una corona fabricada completamente en metal. Es muy resistente y exige remover menos cantidad de diente, por eso se usa sobre todo en muelas de atrás donde la fuerza al masticar es alta y donde la apariencia importa menos. Se prepara el diente, se toma una medida, se coloca un provisional y luego se cementa la definitiva. Su desventaja principal es el color metálico, que se nota si se ve al sonreír.'),
    ('Prótesis parcial removible', 'Es una prótesis que repone varios dientes perdidos y que usted puede quitarse y ponerse. Se apoya en los dientes que quedan y en la encía, con ganchos o cierres que la sostienen. Se fabrica con una medida de su boca y requiere varias citas de prueba y ajuste. Puede ser de acrílico, de un material flexible o con estructura de metal. Necesita limpieza diaria y revisiones, porque la boca cambia con el tiempo y puede ser necesario ajustarla.'),
    ('Prótesis total (dentadura completa)', 'Es la dentadura que reemplaza todos los dientes de una arcada, la de arriba o la de abajo. Se apoya sobre la encía y se hace a la medida con varias citas para tomar medidas, probar y ajustar. Al comienzo se necesita un tiempo de adaptación para hablar y masticar con ella, y es normal que requiera algunos ajustes. Se retira para dormir y para la limpieza, y se revisa periódicamente, porque la encía cambia con los años.'),
    ('Implante dental', 'Un implante es un pequeño tornillo de titanio que se coloca en el hueso, en el lugar de la raíz de un diente que falta. Se hace con anestesia local en una cirugía programada. Luego se espera un tiempo para que el hueso se integre al implante, y después se coloca encima la corona. Para saber si es una opción para usted, el dentista revisa la cantidad de hueso, el estado de las encías y su salud general, y se puede necesitar un estudio de imagen.'),
    ('Corona sobre implante', 'Es la pieza que se ve sobre un implante y que reemplaza la parte visible del diente que faltaba. Se fabrica en laboratorio con una medida de la boca o un escaneo, en un material como la porcelana o el zirconio, y se une al implante mediante un pequeño conector llamado pilar. Se hace una vez que el hueso se ha integrado al implante. Requiere la misma higiene que un diente natural y controles periódicos.'),
    ('Sobredentadura sobre implantes', 'Es una dentadura removible que, en lugar de apoyarse solo sobre la encía, se sujeta a implantes mediante unos pequeños cierres. Eso le da más firmeza que una dentadura convencional, y reduce que se mueva al hablar o masticar. Usted se la quita para limpiarla y para dormir. Requiere colocar los implantes en una cirugía y esperar su integración al hueso. Después necesita controles y cambios periódicos de los cierres.'),
    ('Extracción simple', 'Es el retiro de un diente que está visible en la boca y que puede sacarse sin necesidad de abrir la encía. Se hace con anestesia local, por lo que durante el procedimiento no debería sentir dolor, solo presión. Después de la extracción, el dentista le dará indicaciones para cuidar la herida, controlar el sangrado y la inflamación, y evitar complicaciones como la alveolitis. Es normal sentir molestia los primeros días.'),
    ('Extracción compleja', 'Se llama así cuando el diente está quebrado, tiene raíces curvas o muy firmes, o se encuentra parcialmente cubierto por hueso o encía. Puede requerir abrir la encía, dividir el diente en partes o retirar un poco de hueso para sacarlo con seguridad. Se hace con anestesia local y, después, se sutura la encía. Puede haber más inflamación y molestia que en una extracción simple, y se entregan indicaciones por escrito para el cuidado en casa.'),
    ('Extracción de muela del juicio', 'Es la cirugía para retirar una muela del juicio que no ha podido salir bien, que está inclinada o que se encuentra debajo de la encía o del hueso. Se hace con anestesia local, y a veces se acompaña de sedación si el dentista lo recomienda. Se abre la encía, se retira la muela y se sutura. Después es normal tener inflamación y molestia unos días, y se indican medicamentos y cuidados para una buena recuperación.'),
    ('Exposición de diente retenido', 'Cuando un diente no sale por sí solo, el ortodoncista puede pedir una pequeña cirugía para dejarlo al descubierto. Con anestesia local, se abre la encía sobre el diente y, en muchos casos, se pega un pequeño botón al que luego se conecta una cadena o un resorte de ortodoncia. Con el tiempo, el diente se va guiando hasta su lugar en la fila. Es un trabajo conjunto entre el cirujano y el ortodoncista.'),
    ('Ortodoncia con brackets metálicos', 'Son pequeñas piezas de metal que se pegan a los dientes y que, unidas por un alambre, los van moviendo poco a poco hacia su lugar. Es la opción más conocida y resistente. Usted viene a controles cada mes para ajustar el aparato, y la duración total depende de cada caso. Requiere una higiene muy cuidadosa y evitar alimentos duros o pegajosos. Al terminar se usa un retenedor para ayudar a mantener la posición de los dientes.'),
    ('Ortodoncia con brackets estéticos', 'Funcionan igual que los brackets metálicos, pero las piezas son de un material transparente o del color del diente, por lo que se notan menos al sonreír. Se pegan a los dientes y, con un alambre, los van moviendo hacia su posición. Requieren controles mensuales y buen cuidado, porque pueden manchar o quebrarse más fácilmente que los metálicos. La duración y la forma de trabajar dependen del diagnóstico. Al terminar se usa un retenedor.'),
    ('Alineadores transparentes (hasta 12)', 'Son láminas plásticas transparentes, hechas a la medida de sus dientes con un escaneo o un molde. Cada juego mueve los dientes un poco, y usted cambia de alineador según indique el ortodoncista. Se retiran para comer y cepillarse, pero hay que llevarlos puestos la mayor parte del día para que funcionen. Esta opción de hasta 12 alineadores es para casos sencillos, y se valora en el diagnóstico si es adecuada para usted.'),
    ('Alineadores transparentes (hasta 25)', 'Es el mismo sistema de láminas plásticas transparentes y removibles, pero con un plan de hasta 25 alineadores, pensado para casos de mayor movimiento. Cada juego se usa por el tiempo que indique el ortodoncista, casi todo el día, y se quita para comer y cepillarse. Requiere constancia, porque si no se usan como se indica, el tratamiento se atrasa. Se valora en el diagnóstico si el caso puede resolverse con esta opción.'),
    ('Control mensual de ortodoncia', 'Es la cita periódica durante el tratamiento de ortodoncia. En ella se revisa cómo van moviéndose los dientes, se cambia o se ajusta el alambre y se revisa que los aparatos estén firmes. También se refuerzan las instrucciones de higiene. Faltar a los controles o espaciarlos demasiado puede alargar el tratamiento. Si un aparato se despega o le molesta entre citas, conviene comunicarse con la clínica para que se lo revisen.'),
    ('Retenedor fijo', 'Es un alambre delgado que se pega por detrás de los dientes del frente al terminar la ortodoncia (el precio incluye las dos arcadas), con el fin de ayudar a que se mantengan en su nueva posición. No se ve desde afuera y usted no se lo quita. Requiere limpiar con cuidado, usando hilo especial, y conviene revisarlo en los controles porque puede despegarse. Los dientes pueden volver a moverse con los años, y por eso se recomienda mantener la retención.'),
    ('Retenedor removible', 'Es una placa o lámina transparente hecha a la medida (el precio incluye las dos arcadas), que se usa al terminar la ortodoncia para mantener los dientes en su lugar. Se coloca y se retira con facilidad. El dentista le indica cuántas horas al día y por cuánto tiempo debe usarlo, porque al principio se necesita más y luego puede reducirse. Hay que limpiarlo a diario, guardarlo en su estuche y cuidarlo del calor. Si se pierde o se quiebra, conviene reponerlo pronto.'),
    ('Remoción de aparatos de ortodoncia', 'Es la cita en la que se terminan los brackets: se retiran con cuidado los aparatos y se limpia el material que quedó pegado en los dientes. Luego se pule y se toman las medidas necesarias para el retenedor, o se coloca el retenedor ese mismo día, según el caso. Normalmente no duele, aunque los dientes pueden sentirse sensibles unos días. Es un momento importante, pues empieza la etapa de retención para mantener el resultado.'),
    ('Blanqueamiento en consultorio', 'Es un procedimiento que aclara el color de los dientes con un gel blanqueador que se aplica en el consultorio, protegiendo antes las encías. A veces se usa una luz para activar el producto. Se realiza en una cita y el dentista valora antes que sus dientes y encías estén sanos. Es común sentir algo de sensibilidad unos días. El resultado varía de una persona a otra, y no cambia el color de las restauraciones ni de las coronas.'),
    ('Blanqueamiento en casa', 'Se hacen fundas de plástico a la medida de sus dientes. En ellas se coloca un gel blanqueador de baja concentración y las usa en su casa, durante el tiempo y la frecuencia que le indique el dentista. Es un proceso más gradual que el del consultorio. Antes se revisa que no haya caries ni problemas de encías. Puede producir sensibilidad pasajera. El resultado varía de persona a persona, y el color de las restauraciones no cambia.'),
    ('Carilla de resina directa', 'Es una capa de resina del color del diente que se construye directamente sobre su superficie para mejorar su forma, tamaño o color. El dentista la va moldeando por capas y las endurece con luz, y se termina en la misma cita. Muchas veces se necesita desgastar muy poco o nada el diente. Es una opción económica, pero puede manchar o desgastarse con los años más rápido que la porcelana, y a veces necesita pulido o reparación.'),
    ('Carilla de resina indirecta', 'Es una lámina de resina fabricada fuera de la boca, en el laboratorio, a partir de una medida del diente, y luego pegada sobre su superficie frontal. Requiere dos citas, en las que se prepara el diente, se toma la medida y se pega la carilla definitiva. Mejora la forma, el tamaño o el color de los dientes. Al estar elaborada fuera de la boca, su acabado suele ser más uniforme que el de una carilla hecha directamente.'),
    ('Carilla de porcelana', 'Es una lámina muy delgada de porcelana, hecha a la medida en laboratorio, que se pega a la cara visible del diente para cambiar su color, forma o tamaño. Se desgasta una capa muy fina del diente, se toma una medida o escaneo, se coloca un provisional y luego se pega la carilla definitiva. La porcelana mantiene bien su color y brillo. Ese desgaste no se puede revertir, así que el diente siempre necesitará una carilla u otra restauración, y el dentista le explica lo que implica antes de decidir.'),
    ('Diseño de sonrisa', 'Es un plan personalizado para mejorar la apariencia de su sonrisa, tomando en cuenta la forma, el tamaño y el color de los dientes, las encías y las proporciones de su rostro. Se parte de fotografías, escaneos o modelos, y se planea qué tratamientos hacen falta, como blanqueamiento, carillas, coronas o ortodoncia. Usted puede ver y opinar sobre la propuesta antes de empezar. El resultado final depende de la condición de sus dientes y de cada tratamiento.'),
    ('Toxina botulínica', 'Es una sustancia que se inyecta en pequeñas cantidades en ciertos músculos de la cara para relajarlos. Se usa en armonización orofacial para suavizar líneas de expresión y, en algunos casos, para aliviar la tensión muscular de la mandíbula. Se aplica en consultorio con una aguja muy fina, y el efecto aparece en los días siguientes y es temporal, por lo que se repite si se desea mantenerlo. Se valora en consulta si es adecuada para usted.'),
    ('Ácido hialurónico (relleno)', 'Es un gel que se inyecta en zonas de la cara, como los labios, las mejillas o alrededor de la boca, para devolver o aportar volumen y suavizar líneas. Es una sustancia que el cuerpo también produce de forma natural y se absorbe con el tiempo, por lo que su efecto no es permanente y puede necesitar repetirse. Puede causar hinchazón o moretones pasajeros. Se evalúa de manera individual qué cantidad y qué zonas son convenientes.'),
    ('Corona de acero para diente de leche', 'Es una cubierta de metal, hecha de fábrica, que se ajusta sobre un diente de leche muy dañado por caries o por falta de esmalte. Protege el diente, evita que se rompa más y lo mantiene en su lugar hasta que llegue el diente definitivo. Se coloca en una sola cita, con anestesia local, y dura generalmente hasta que el diente se cae solo. Es una solución resistente que se usa mucho en niños.'),
    ('Mantenedor de espacio', 'Cuando un diente de leche se pierde antes de tiempo, los dientes vecinos pueden moverse hacia el hueco y quitar espacio al diente definitivo que viene. El mantenedor es un pequeño aparato de metal, hecho a la medida, que se coloca en la boca y conserva ese espacio hasta que el diente permanente salga. Normalmente no requiere anestesia y el niño debe cuidarlo con buena higiene. Se revisa en controles periódicos hasta que ya no se necesite.'),
    ('Placa de descanso (miorrelajante)', 'Es una placa de plástico duro, hecha a la medida de sus dientes, que se usa generalmente por la noche. Protege los dientes del desgaste cuando se aprietan o se rechinan, y ayuda a relajar los músculos de la mandíbula. No cura el bruxismo, pero reduce sus efectos. Se ajusta en la clínica para que quede cómoda y no cambie la mordida. Debe limpiarse a diario, y se revisa en los controles, porque con el uso se desgasta.')
  ) as v (nombre, texto)
  where t.clinica_id = clinica and t.nombre = v.nombre and t.texto_original is null;
end
$fijar$;
revoke execute on function public.fijar_textos_originales(uuid) from public, anon, authenticated;
grant execute on function public.fijar_textos_originales(uuid) to service_role;

-- La carga de una clínica nueva y la actualización de una existente (0029) quedan como estaban y se les suma este paso al final.
alter function public.cargar_catalogo_base(uuid) rename to cargar_catalogo_base_inicial;
create function public.cargar_catalogo_base(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.cargar_catalogo_base_inicial(clinica);
  perform public.fijar_textos_originales(clinica);
end
$$;
revoke execute on function public.cargar_catalogo_base(uuid) from public, anon, authenticated;
grant execute on function public.cargar_catalogo_base(uuid) to service_role;

alter function public.actualizar_catalogo_existente(uuid) rename to actualizar_catalogo_existente_inicial;
create function public.actualizar_catalogo_existente(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.actualizar_catalogo_existente_inicial(clinica);
  perform public.fijar_textos_originales(clinica);
end
$$;
revoke execute on function public.actualizar_catalogo_existente(uuid) from public, anon, authenticated;
grant execute on function public.actualizar_catalogo_existente(uuid) to service_role;

-- 2. La biblioteca de documentos: cinco documentos de fábrica más. La clave permitida pasa de 2 a 7 (ampliar no rompe lo que ya está).
alter table public.anexos drop constraint anexos_clave_check;
alter table public.anexos add constraint anexos_clave_check check (clave in ('consentimiento-ortodoncia', 'opciones-pago', 'aviso-informativo', 'consentimiento-endodoncia', 'consentimiento-implantes', 'garantias', 'programa-mantenimiento'));

-- Los documentos de fábrica, tal cual los archivos de contenido/ (la prueba src/documento/anexos.check.mjs vigila que sigan idénticos).
-- Se llama una vez por clínica. Un documento que la clínica ya tiene (por su clave, archivado o no) NO se vuelve a cargar: ni se pisa lo que editó ni revive lo que archivó.
-- Si la clínica tiene uno propio con el mismo nombre, el de fábrica no entra (dos activos con el mismo nombre confundirían al elegirlos en el plan).
create or replace function public.cargar_anexos_de_fabrica(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $fn$
begin
  insert into public.anexos (clinica_id, clave, titulo, texto)
  select clinica, v.clave, v.titulo, v.texto from (values
    (1, 'consentimiento-ortodoncia', 'Consentimiento de ortodoncia', $anexo$# Consentimiento informado para tratamiento de ortodoncia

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

Firma del profesional: ____________________________$anexo$),
    (2, 'opciones-pago', 'Opciones de pago', $anexo$# Opciones de pago (borrador, falta revisión del Dr.)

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
- texto: Los montos indicados no incluyen el impuesto al valor agregado, que se aplicará por aparte cuando corresponda conforme a la legislación vigente.$anexo$),
    (3, 'aviso-informativo', 'Aviso informativo', $anexo$# Aviso informativo para pacientes

> **BORRADOR, FALTA REVISIÓN DEL DR.** No usar con pacientes hasta que el Dr. (y, de preferencia, un abogado) lo revise y lo ajuste.

**Notas para el Dr. (borrar este recuadro antes de usar):**
- Es un texto propio, escrito para el sistema. Explica al paciente que su plan se preparó con una plataforma digital y qué pasa con sus datos. Complementa el consentimiento de datos personales; no lo reemplaza.
- Confirmar con un abogado la obligación de avisar incidentes, el plazo de conservación del expediente y si se debe indicar ante quién reclamar.
- Falta decidir con un abogado: si se nombra a la empresa que da el servicio de la plataforma y dónde están sus servidores (el texto lo dice en general); cuánto tiempo se conservan los datos; y si el plan se comparte con terceros (laboratorios u otros especialistas).
- No se puso ningún plazo ni cifra. Las líneas con guiones bajos se llenan a mano o se borran si no aplican.
- Los textos entre llaves dobles, como `{{paciente_nombre}}`, los llena el sistema solos.

---

## {{clinica_nombre}}

{{clinica_direccion}}
Teléfonos: {{clinica_telefonos}}
Correo: {{clinica_correo}}

# Aviso informativo para pacientes

Fecha: {{fecha}}
Paciente: {{paciente_nombre}}
Cédula: {{paciente_cedula}}
Persona encargada (solo si el paciente es menor de edad): {{encargado_nombre}}
Cédula del encargado: {{encargado_cedula}}

Este aviso le cuenta cómo se preparó el plan de tratamiento que recibe y qué se hace con sus datos. Léalo con calma. Si algo no le queda claro, pregunte en la clínica.

## 1. Cómo se preparó su plan

Para explicarle su diagnóstico y las opciones de tratamiento, {{profesional_nombre}} usó una plataforma digital de la clínica. Allí se registran los hallazgos de su revisión, los tratamientos propuestos y sus costos, y con eso se genera el documento que usted recibe. El plan es una propuesta basada en lo que se observó en su consulta. Puede cambiar si el diagnóstico cambia, y no sustituye la conversación con su dentista.

## 2. Quién es responsable de sus datos

El responsable de sus datos personales y de su información de salud es {{clinica_nombre}}. La plataforma es una herramienta que la clínica usa para guardarlos y organizarlos, y los trata solo por encargo de la clínica y para este fin. Usted puede consultar a la clínica en cualquier momento qué datos suyos se guardan. Los detalles de su autorización están en el consentimiento de datos personales que usted firmó o firmará.

## 3. Qué datos se guardan

Se guardan los datos que usted entrega o que se anotan en su atención: nombre, cédula, contacto, hallazgos de la revisión, radiografías o fotografías cuando se toman, el plan de tratamiento y su presupuesto. Los datos de salud son datos sensibles y se tratan con especial cuidado.

## 4. Para qué se usan

- Preparar y entregarle su plan de tratamiento y su presupuesto.
- Llevar su expediente y dar seguimiento a su atención en la clínica.
- Comunicarse con usted sobre su plan.

No se usan para publicidad de otras empresas ni se venden. Si la clínica quisiera usarlos para otro fin, se lo pedirá antes.

## 5. Con quién se comparten

Solo tienen acceso las personas de la clínica que lo necesitan para su atención y la empresa que da soporte técnico a la plataforma, que debe mantener la información en reserva. Sus datos no se comparten con otras personas sin su autorización, salvo que una ley lo exija.

Servidores y lugar de almacenamiento: ______________________________

## 6. Cómo se cuidan

La plataforma pide usuario y contraseña, y la clínica limita quién entra. Aun así, ningún sistema es completamente seguro. Si ocurriera un problema que afecte sus datos, la clínica se lo informará como lo exige la ley.

## 7. Sus derechos

Usted puede pedir a la clínica ver sus datos, corregirlos si están equivocados o pedir que se eliminen cuando la ley lo permita. Tenga presente que el expediente clínico debe conservarse por el tiempo que la normativa indique, por lo que algunos datos no se pueden borrar antes. Para hacer una solicitud, escriba o llame a la clínica a los contactos indicados arriba.

Tiempo de conservación del expediente: ______________________________

## 8. Constancia

Declaro que leí este aviso, que entendí cómo se preparó mi plan y cómo se tratan mis datos, y que pude hacer preguntas.

Nombre del paciente (o de su encargado, si es menor): ____________________________

Cédula: ____________________________

Firma: ____________________________

Fecha: ____________________________$anexo$),
    (4, 'consentimiento-endodoncia', 'Consentimiento de endodoncia', $anexo$# Consentimiento informado para tratamiento de endodoncia

> **BORRADOR, FALTA REVISIÓN DEL DR.** No usar con pacientes hasta que el Dr. lo revise y lo ajuste a su forma de trabajar.

**Notas para el Dr. (borrar este recuadro antes de usar):**
- Es un texto propio, escrito para el sistema, sin cifras de éxito ni plazos. Si la clínica tiene uno propio, se puede combinar.
- Revisar sobre todo la lista de riesgos, si el tratamiento se hace en una o varias citas, qué restauración definitiva se hace después (y si va incluida en el precio), y qué pasa si el diente no se puede salvar.
- Si el paciente es adulto, el sistema omite las dos líneas de la persona encargada.
- Los textos entre llaves dobles, como `{{paciente_nombre}}`, los llena el sistema solos. Las líneas con guiones bajos se llenan a mano.

---

## {{clinica_nombre}}

{{clinica_direccion}}
Teléfonos: {{clinica_telefonos}}
Correo: {{clinica_correo}}

# Consentimiento informado para tratamiento de endodoncia

Fecha: {{fecha}}
Paciente: {{paciente_nombre}}
Cédula: {{paciente_cedula}}
Persona encargada (solo si el paciente es menor de edad): {{encargado_nombre}}
Cédula del encargado: {{encargado_cedula}}
Tratamiento propuesto: {{tratamiento_nombre}}
Diente o dientes: ____________________________

Este documento explica en qué consiste su tratamiento de endodoncia (tratamiento de conducto), qué beneficios tiene, qué riesgos existen y qué alternativas hay. Léalo con calma y haga todas las preguntas que quiera antes de firmar. Firmarlo significa que entendió la información y que decide seguir adelante.

## 1. En qué consiste

Dentro de cada diente hay un tejido blando llamado pulpa, con nervios y vasos. Cuando la pulpa se inflama o se infecta, por una caries profunda, un golpe o una fractura, puede causar dolor o infección. La endodoncia consiste en aplicar anestesia, abrir el diente, retirar la pulpa afectada, limpiar y desinfectar los conductos de las raíces y sellarlos con un material de relleno. Luego el diente necesita una restauración definitiva, que a menudo es una corona. El tratamiento puede hacerse en una o en varias citas, según el caso.

## 2. Beneficios esperados

Se busca eliminar el dolor y la infección y conservar su propio diente en la boca, en lugar de extraerlo. No es posible asegurar cuánto tiempo durará el diente tratado, porque eso depende de su estado inicial y de los cuidados posteriores.

## 3. Riesgos y molestias frecuentes

- Molestia o dolor en el diente y las encías durante unos días después del tratamiento, que normalmente se controla con los medicamentos indicados.
- Sensibilidad al masticar mientras el tejido de alrededor se recupera.
- Inflamación leve de la zona.
- Un diente que queda más frágil, ya que suele haber perdido mucha estructura. Por eso la restauración definitiva es importante.
- Cambio de color del diente con el tiempo.
- Efectos de la anestesia, como adormecimiento temporal de labio o lengua.

## 4. Riesgos poco frecuentes

- Que los conductos sean muy estrechos, curvos o estén calcificados y no se puedan limpiar por completo.
- Que un instrumento se fracture dentro del conducto, o que se perfore la raíz, lo que podría complicar el tratamiento.
- Que la infección no desaparezca o regrese, y haya que repetir el tratamiento, hacer una cirugía menor en la raíz o, en algunos casos, extraer el diente.
- Que el diente se fracture antes o después del tratamiento, incluso con una raíz fracturada que no se vea al inicio.
- Salida de material de relleno más allá de la raíz, o molestias en la sensibilidad de la zona.
- Reacciones alérgicas a medicamentos o materiales. Avise si sabe que tiene alguna alergia.
- Que el resultado no sea el esperado. No se puede garantizar el resultado en ningún tratamiento de salud.

## 5. Alternativas

Usted puede decidir no tratarse, lo que puede dejar el dolor o la infección y llevar a perder el diente, a un absceso o a que la infección se extienda. Otras opciones son extraer el diente y valorar reponerlo con un puente, un implante u otra solución. El profesional le explicó las alternativas que existen para su caso, con sus ventajas y desventajas.

## 6. Cuidados después del tratamiento

- Evite masticar con ese diente hasta que tenga su restauración definitiva, y evite alimentos duros o pegajosos.
- Tome los medicamentos solo como se le indiquen y avise si el dolor aumenta o aparece fiebre, hinchazón o mal sabor.
- Mantenga su higiene normal y vuelva a las citas indicadas, incluida la restauración definitiva y los controles con radiografía.
- Si la restauración definitiva se retrasa, el diente puede volver a contaminarse o fracturarse.

## 7. Costos

Los costos están en su presupuesto. Indique aquí qué incluye: ____________________________ (por ejemplo, si la restauración definitiva o los controles van aparte). Si durante el tratamiento se descubre algo que cambie el plan, se le explicará y se le informará antes de aplicar cualquier cambio de costo.

## 8. Su decisión

Declaro que el profesional me explicó en qué consiste el tratamiento, sus beneficios, los riesgos frecuentes y poco frecuentes, las alternativas y los cuidados que debo seguir. Pude hacer preguntas y fueron contestadas. Entiendo que no se puede garantizar un resultado y que puedo retirar mi consentimiento en cualquier momento, y entiendo lo que esto implica. Acepto realizar el tratamiento de endodoncia propuesto.

Nombre del paciente (o de su encargado, si es menor): ____________________________

Cédula: ____________________________

Firma: ____________________________

Fecha: ____________________________

Profesional que explicó: {{profesional_nombre}}, código del Colegio {{profesional_codigo}}

Firma del profesional: ____________________________$anexo$),
    (5, 'consentimiento-implantes', 'Consentimiento de implantes', $anexo$# Consentimiento informado para implantes dentales

> **BORRADOR, FALTA REVISIÓN DEL DR.** No usar con pacientes hasta que el Dr. lo revise y lo ajuste a su forma de trabajar.

**Notas para el Dr. (borrar este recuadro antes de usar):**
- Es un texto propio, escrito para el sistema, sin cifras de éxito ni plazos. Si la clínica tiene uno propio, se puede combinar.
- Revisar sobre todo: si la clínica hace la cirugía y la corona o las refiere, si se usa injerto de hueso o elevación de seno, cuántas fases tiene el tratamiento y qué incluye el precio, y qué se dice sobre el cigarrillo y las enfermedades como la diabetes.
- Si el paciente es adulto, el sistema omite las dos líneas de la persona encargada.
- Los textos entre llaves dobles, como `{{paciente_nombre}}`, los llena el sistema solos. Las líneas con guiones bajos se llenan a mano.

---

## {{clinica_nombre}}

{{clinica_direccion}}
Teléfonos: {{clinica_telefonos}}
Correo: {{clinica_correo}}

# Consentimiento informado para implantes dentales

Fecha: {{fecha}}
Paciente: {{paciente_nombre}}
Cédula: {{paciente_cedula}}
Persona encargada (solo si el paciente es menor de edad): {{encargado_nombre}}
Cédula del encargado: {{encargado_cedula}}
Tratamiento propuesto: {{tratamiento_nombre}}
Zona o dientes: ____________________________

Este documento explica en qué consiste el tratamiento con implantes dentales, sus beneficios, sus riesgos y sus alternativas. Léalo con calma y haga todas las preguntas que quiera antes de firmar. Firmarlo significa que entendió la información y que decide seguir adelante.

## 1. En qué consiste

Un implante es un tornillo de un material compatible con el cuerpo, normalmente titanio, que se coloca en el hueso del maxilar (arriba) o de la mandíbula (abajo) para reemplazar la raíz de un diente perdido. Sobre el implante se coloca después una corona, un puente o una prótesis. El tratamiento tiene varias fases: estudio con radiografías o tomografía, cirugía con anestesia, un período de cicatrización en el que el hueso se une al implante, y la colocación de la pieza final. Según su caso, puede necesitar antes o durante la cirugía un injerto de hueso o una elevación del seno maxilar, y se le avisará.

## 2. Beneficios esperados

Se busca reponer el diente faltante con una pieza fija y firme que ayude a masticar, hablar y a la apariencia de su sonrisa. No se puede asegurar cuánto tiempo durará el implante, porque depende de su salud, de su higiene y de los controles.

## 3. Riesgos y molestias frecuentes

- Dolor, hinchazón, moretones y pequeños sangrados los primeros días después de la cirugía.
- Molestia al masticar mientras el hueso cicatriza.
- Efectos de la anestesia, como adormecimiento temporal de labio o lengua.
- Inflamación de las encías alrededor del implante si la higiene no es cuidadosa.
- Que el aspecto final no sea exactamente el esperado, sobre todo en la encía o en el color de la pieza.

## 4. Riesgos poco frecuentes

- Que el implante no se una al hueso y haya que retirarlo y, si es posible, volver a colocarlo más adelante.
- Infección en la zona, antes o después de la cirugía.
- Pérdida de hueso alrededor del implante con los años (periimplantitis), que puede hacer que el implante se afloje o se pierda.
- Daño o alteración de la sensibilidad de un nervio de la zona, que puede ser pasajero o, en casos raros, durar más tiempo.
- En el maxilar superior, comunicación con el seno maxilar o inflamación del seno.
- Fractura o aflojamiento de alguna pieza del implante o de la corona.
- Reacciones alérgicas a medicamentos o materiales. Avise si sabe que tiene alguna alergia.
- Que el resultado no sea el esperado. No se puede garantizar el resultado en ningún tratamiento de salud.

## 5. Su salud y su responsabilidad

Algunas condiciones pueden afectar el éxito del implante, como fumar, la diabetes sin controlar, ciertos medicamentos, el rechinar o apretar los dientes y las enfermedades de las encías. Declaro que informé al profesional sobre mi estado de salud, mis medicamentos y mis hábitos, y entiendo que ocultar información puede afectar el resultado.

## 6. Alternativas

Usted puede decidir no reponer el diente, o reponerlo con un puente fijo, una prótesis removible u otra opción. El profesional le explicó las alternativas que existen para su caso, con sus ventajas y desventajas, incluido lo que puede pasar si no se repone el diente. No reponerlo puede hacer que los dientes vecinos se muevan o se inclinen, que el hueso de la zona se reduzca y que cueste más masticar.

## 7. Cuidados

- Siga las indicaciones después de la cirugía sobre alimentación, higiene, medicamentos y reposo.
- Evite fumar, ya que puede dificultar la cicatrización.
- Cepíllese a diario y use los aditamentos de limpieza que se le indiquen.
- Asista a todas las citas de control, incluidas las limpiezas profesionales periódicas. Sin ellas, el implante tiene más riesgo de fallar.
- Avise a la clínica si nota dolor, hinchazón, movimiento de la pieza o pus.

## 8. Costos

Los costos están en su presupuesto. Indique aquí qué incluye: ____________________________ (por ejemplo, el injerto, la corona o los controles, si van aparte). Si durante el tratamiento se necesita un procedimiento que no estaba previsto, se le explicará y se le informará antes de aplicar cualquier cambio de costo.

## 9. Su decisión

Declaro que el profesional me explicó en qué consiste el tratamiento, sus fases, sus beneficios, los riesgos frecuentes y poco frecuentes, las alternativas y los cuidados que debo seguir. Pude hacer preguntas y fueron contestadas. Entiendo que no se puede garantizar un resultado y que puedo retirar mi consentimiento en cualquier momento, y entiendo lo que esto implica. Acepto realizar el tratamiento con implantes propuesto.

Nombre del paciente (o de su encargado, si es menor): ____________________________

Cédula: ____________________________

Firma: ____________________________

Fecha: ____________________________

Profesional que explicó: {{profesional_nombre}}, código del Colegio {{profesional_codigo}}

Firma del profesional: ____________________________$anexo$),
    (6, 'garantias', 'Garantías', $anexo$# Garantías de los tratamientos

> **BORRADOR, FALTA REVISIÓN DEL DR.** No usar con pacientes hasta que el Dr. (y, de preferencia, un abogado) lo revise y complete los plazos.

**Notas para el Dr. (borrar este recuadro antes de usar):**
- Es un texto propio, escrito para el sistema. **No trae ningún plazo de garantía**: la clínica decide si ofrece garantía, para qué tratamientos y por cuánto tiempo. Cada línea con guiones bajos se llena con ese dato, o se borra la línea si el tratamiento no tiene garantía.
- Falta decidir con el Dr. y un abogado: qué cubre exactamente la garantía (reparar, rehacer, devolver dinero), cuáles son las exclusiones, qué condiciones de controles se piden y cómo se reclama.
- Confirmar desde cuándo corre el plazo y si estar al día en los pagos es una condición válida (abogado).
- Una garantía en un documento de salud puede interpretarse como una promesa de resultado; por eso el texto aclara que no lo es y se recomienda que lo revise un abogado.
- Los textos entre llaves dobles, como `{{paciente_nombre}}`, los llena el sistema solos.

---

## {{clinica_nombre}}

{{clinica_direccion}}
Teléfonos: {{clinica_telefonos}}
Correo: {{clinica_correo}}

# Garantías de los tratamientos

Fecha: {{fecha}}
Paciente: {{paciente_nombre}}
Cédula: {{paciente_cedula}}
Persona encargada (solo si el paciente es menor de edad): {{encargado_nombre}}
Cédula del encargado: {{encargado_cedula}}
Tratamiento: {{tratamiento_nombre}}

## 1. Lo que usted debe saber

En odontología, como en toda la salud, nadie puede asegurar que un tratamiento durará para siempre ni que el cuerpo responderá igual en todas las personas. Por eso esta garantía no es una promesa de resultado. Es un compromiso de la clínica de atenderlo, bajo las condiciones de este documento, si un trabajo hecho en la clínica presenta un problema dentro del plazo indicado.

## 2. Plazos de garantía

Los plazos empiezan a contar desde la fecha en que se termina el tratamiento.

- Coronas, carillas, incrustaciones y puentes: ____________________________
- Restauraciones (empastes) de resina: ____________________________
- Tratamientos de endodoncia: ____________________________
- Implantes: ____________________________
- Prótesis removibles: ____________________________
- Otros tratamientos: ____________________________

## 3. Qué cubre

La garantía cubre: ____________________________ (por ejemplo, reparar o rehacer el trabajo, sin costo o con un costo parcial).

## 4. Condiciones para que la garantía se mantenga

- Asistir a los controles y a las limpiezas profesionales que se le indiquen.
- Mantener una higiene oral adecuada y seguir las indicaciones de cuidado que se le dieron.
- Usar la protección que se le indique, como una férula si aprieta los dientes.
- Avisar a la clínica apenas note un problema, sin pedir a otro profesional que intervenga el trabajo antes de que la clínica lo revise, salvo en una urgencia; en ese caso, avise a la clínica lo antes posible.
- Estar al día en los pagos de su tratamiento.

Condiciones adicionales: ____________________________

## 5. Qué no cubre

La garantía no aplica en estos casos:

- Golpes, accidentes o traumas.
- Uso inadecuado, como morder objetos duros o usar los dientes como herramienta.
- Falta de higiene, uso de tabaco u otros hábitos que dañen el tratamiento.
- Cambios en su salud o en otros dientes que no estaban en el tratamiento.
- Tratamientos intervenidos por otro profesional.
- Otros casos: ____________________________

## 6. Cómo reclamar

Si cree que un trabajo tiene un problema, comuníquese con la clínica por los teléfonos o el correo de arriba. Se le dará una cita para revisarlo y se le explicará si la garantía aplica. Forma de reclamo y plazo para avisar: ____________________________

## 7. Constancia

Declaro que leí este documento, que entendí lo que cubre y lo que no cubre la garantía y las condiciones para mantenerla, y que pude hacer preguntas.

Nombre del paciente (o de su encargado, si es menor): ____________________________

Cédula: ____________________________

Firma: ____________________________

Fecha: ____________________________

Profesional: {{profesional_nombre}}, código del Colegio {{profesional_codigo}}$anexo$),
    (7, 'programa-mantenimiento', 'Programa de mantenimiento', $anexo$# Programa de mantenimiento del tratamiento

> **BORRADOR, FALTA REVISIÓN DEL DR.** No usar con pacientes hasta que el Dr. lo revise y complete la frecuencia, los procedimientos y los costos.

**Notas para el Dr. (borrar este recuadro antes de usar):**
- Es un texto propio, escrito para el sistema. **No trae frecuencias ni precios**: el Dr. decide cada cuánto se hacen los controles, qué incluye cada uno y cuánto cuestan. Cada línea con guiones bajos se llena con ese dato.
- Falta decidir con el Dr.: la frecuencia de los controles, la lista de procedimientos (limpieza, radiografías, otros), si el control va incluido en el tratamiento o se cobra aparte, y qué pasa con la garantía si el paciente no asiste (conviene que coincida con el documento de garantías).
- Para el costo, el sistema solo llena el monto total del plan con `{{monto_total}}`. Los precios del programa de mantenimiento se escriben a mano.
- Los textos entre llaves dobles, como `{{paciente_nombre}}`, los llena el sistema solos.

---

## {{clinica_nombre}}

{{clinica_direccion}}
Teléfonos: {{clinica_telefonos}}
Correo: {{clinica_correo}}

# Programa de mantenimiento del tratamiento

Fecha: {{fecha}}
Paciente: {{paciente_nombre}}
Cédula: {{paciente_cedula}}
Persona encargada (solo si el paciente es menor de edad): {{encargado_nombre}}
Cédula del encargado: {{encargado_cedula}}
Tratamiento: {{tratamiento_nombre}}

## 1. Para qué sirve

Terminar un tratamiento no es el final del cuidado. Los dientes, las encías y los materiales con que se trabajaron necesitan revisiones periódicas para detectar a tiempo cualquier problema, que suele ser más fácil y barato de resolver cuando se encuentra pronto. Este programa le propone las visitas que la clínica le recomienda según su caso. Es una recomendación profesional y no puede asegurar que no aparezcan problemas.

## 2. Cada cuánto debe venir

Según su plan y el estado de su boca, se le recomienda asistir a control cada: ____________________________

El profesional puede cambiar esta frecuencia si su situación lo requiere.

## 3. Qué se hace en cada control

- Revisión clínica de dientes, encías y de los trabajos hechos.
- Limpieza profesional para retirar sarro y placa.
- Radiografías, cuando el profesional lo considere necesario.
- Instrucciones de higiene, si hacen falta.
- Otros procedimientos: ____________________________

## 4. Qué le toca a usted en casa

- Cepillarse después de cada comida y usar hilo dental u otros aditamentos según se le indique.
- Usar el retenedor, la férula o los productos que se le hayan recomendado.
- Evitar hábitos que dañen el tratamiento, como el tabaco, morder objetos duros o apretar los dientes.
- Avisar a la clínica si nota dolor, sangrado, movimiento de una pieza, o si algo se rompe o se despega.

## 5. Costos del programa

El costo de su tratamiento aparece en el presupuesto, con un total de {{monto_total}}. El programa de mantenimiento se informa así:

- Costo de cada control (o indique si va incluido en el tratamiento): ____________________________

Los montos de este programa se informan antes de cada visita y pueden cambiar con aviso previo.

## 6. Si no puede asistir

Si no puede ir a una cita, avise con tiempo para reprogramarla. Faltar a los controles aumenta el riesgo de problemas y, según el documento de garantías de la clínica, puede afectar la garantía de su tratamiento.

## 7. Constancia

Declaro que el profesional me explicó este programa y que entendí con qué frecuencia debo asistir, qué se hace en cada control y cómo se cobra. Pude hacer preguntas y fueron contestadas.

Nombre del paciente (o de su encargado, si es menor): ____________________________

Cédula: ____________________________

Firma: ____________________________

Fecha: ____________________________

Profesional: {{profesional_nombre}}, código del Colegio {{profesional_codigo}}$anexo$)
  ) as v (orden, clave, titulo, texto)
  where not exists (select 1 from public.anexos x where x.clinica_id = clinica and x.clave = v.clave)
  order by v.orden -- el orden del documento sale de creado_en: se insertan en el orden de esta lista
  on conflict do nothing;
end
$fn$;
revoke execute on function public.cargar_anexos_de_fabrica(uuid) from public, anon, authenticated;

-- 3. Las clínicas que ya existen reciben los documentos nuevos y los textos originales. Los documentos nuevos nacen como borrador y sin elegir en los planes.
do $carga$
declare c uuid;
begin
  for c in select id from public.clinicas where borrado_en is null loop
    perform public.cargar_anexos_de_fabrica(c);
    perform public.fijar_textos_originales(c);
  end loop;
end
$carga$;
