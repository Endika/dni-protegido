// Needs native review
import type { MessageKey } from './es';

export const gl: Record<MessageKey, string> = {
  'brand.name': 'DNI protegido',
  'lang.label': 'Idioma',
  'home.title': 'Protexe a copia do teu DNI antes de enviala',
  'home.photo': 'Facer foto',
  'home.gallery': 'Escoller da galería',
  'home.airplane': 'A túa foto non sae do móbil — compróbao en modo avión',
  'step.progress': 'Paso {n} de {total}',
  'capture.front.title': 'Foto do anverso',
  'capture.back.title': 'Foto do reverso',
  'capture.front.hint':
    'Pon o DNI sobre unha superficie lisa e con boa luz. Que se vexa enteiro.',
  'capture.back.hint': 'Agora, a outra cara do DNI. Que tamén se vexa enteira.',
  'capture.opening': 'Abrindo a imaxe…',
  'capture.unreadable':
    'Non podemos abrir esta imaxe. Proba a facer unha foto ou unha captura de pantalla.',
  'capture.detecting': 'Buscando o DNI…',
  'capture.same': 'A outra cara está na mesma foto',
  'frame.other': 'Usar tamén a outra tarxeta',
  'capture.other.title': 'Foto da outra cara',
  'capture.dni.title': 'Foto do DNI',
  'review.continue.single': 'Continuar con esta cara',
  'review.add.front': 'Engadir o anverso',
  'review.add.back': 'Engadir o reverso',
  'review.add.other': 'Engadir a outra cara',
  'review.face.front': 'É o anverso do DNI, coa foto.',
  'review.face.back': 'É o reverso do DNI.',
  'review.faces.single.intro':
    'Non puidemos saber que cara é esta foto. Míraa e escolle:',
  'review.faces.single.reversed':
    'Parece que esta foto é a outra cara. Míraa e escolle:',
  'review.faces.single.photo': 'A túa foto',
  'review.faces.single.front': 'É o anverso',
  'review.faces.single.back': 'É o reverso',
  'review.faces.single.done': 'Cara comprobada.',
  'frame.rotate': 'Xirar',
  'frame.rotate.label': 'Xirar o DNI un cuarto de volta',
  'review.turned': 'Xirámola para que quede dereita',
  'review.model.choose': 'Escolle o tipo de DNI',
  'review.swapped': 'Puxemos cada cara no seu sitio',
  'review.auto.working': 'Buscando os teus datos…',
  'review.faces.reversed':
    'Parece que as caras están ao revés. Míraas e escolle:',
  'review.continue.waiting': 'Comprobando as caras…',
  'review.faces.done': 'Caras comprobadas.',
  'review.faces.swap': 'Intercambiar caras',
  'review.faces.ok': 'Si, están ben',
  'review.faces.back': 'É o reverso?',
  'review.faces.front': 'É o anverso?',
  'review.faces.intro': 'Non puidemos comprobar que foto é cada cara. Míraas:',
  'review.auto.slow':
    'Seguimos lendo, pero vai amodo. Mentres, comproba ti as caras.',
  'review.continue.anyway': 'Continuar con estas esquinas',
  'review.doubt.front':
    'Pode que as esquinas do anverso non estean sobre o DNI, e entón as caixas non tapan os teus datos. Mira a vista previa ou axusta as esquinas.',
  'review.doubt.back':
    'Pode que as esquinas do reverso non estean sobre o DNI, e entón as caixas non tapan os teus datos. Mira a vista previa ou axusta as esquinas.',
  'review.unread.front':
    'Non recoñecemos o texto do anverso. Comproba na vista previa que as caixas tapan os teus datos, ou axusta as esquinas.',
  'review.unread.back':
    'Non recoñecemos o texto do reverso. Comproba na vista previa que as caixas tapan os teus datos, ou axusta as esquinas.',
  'review.adjust.front': 'Axustar as esquinas do anverso',
  'review.adjust.back': 'Axustar as esquinas do reverso',
  'frame.title': 'Axusta as esquinas',
  'frame.hint.found':
    'Atopamos o DNI. Comproba que as catro esquinas están sobre os seus bordos.',
  'frame.hint.choose': 'Hai varios DNI na foto. Toca o que queres usar.',
  'frame.hint.edges':
    'A foto xa está recortada ao DNI. Axusta as esquinas se fai falta.',
  'frame.hint.manual': 'Pon as catro esquinas sobre o DNI.',
  'frame.image': 'Foto do DNI coas catro esquinas marcadas',
  'frame.corner.tl': 'Esquina superior esquerda',
  'frame.corner.tr': 'Esquina superior dereita',
  'frame.corner.br': 'Esquina inferior dereita',
  'frame.corner.bl': 'Esquina inferior esquerda',
  'frame.invalid': 'Axusta as catro esquinas ao bordo do DNI.',
  'frame.continue': 'Continuar',
  'frame.retake': 'Repetir a foto',
  'frame.candidate.use': 'Usar este',
  'frame.candidate.chosen': 'Elixido',
  'frame.candidate.label': 'DNI {n} de {total}',
  'frame.straight': 'Así queda o teu DNI endereitado',
  'frame.straight.alt': 'Vista previa do DNI endereitado',
  'frame.confirm.question':
    'Non atopamos o DNI na foto. Se as esquinas non están sobre os seus bordos, as caixas non taparán os teus datos.',
  'frame.confirm.question.rough':
    'Non estamos seguros de que as esquinas estean sobre os bordos da páxina. Compróbaas: se non o están, as caixas non taparán os teus datos.',
  'frame.confirm.yes': 'Continuar con estas esquinas',
  'frame.confirm.adjust': 'Axustar as esquinas',
  'bw.label': 'Cor da copia',
  'bw.bw': 'B/N',
  'bw.color': 'Cor',
  'bw.warning':
    'Algúns bancos e entidades non aceptan copias en branco e negro',
  'review.title': 'Revisa que imos tapar',
  'review.side.label': 'Cara do DNI',
  'review.side.front': 'Anverso',
  'review.side.back': 'Reverso',
  'review.preview': 'Vista previa da copia coas zonas tapadas',
  'review.zones.label': 'Zonas que se tapan',
  'review.add': 'Engadir zona',
  'review.model.label': 'Tipo de DNI',
  'review.model.change': 'Cambiar o tipo de documento',
  'review.model.dni4': 'DNI 4.0',
  'review.model.dni3': 'DNI 3.0',
  'review.model.dnie2': 'DNI 2.0',
  'review.model.auto': 'Detectado automaticamente',
  'review.model.hint':
    'O 4.0 é de 2021 en diante; o 3.0, de 2015 a 2020; o 2.0, de 2006 a 2015. Se cambias, as túas eleccións por zona mantéñense e as caixas pasan aos sitios do modelo novo e quítanse as que non ten.',
  'review.box.move': 'Mover a zona. Arrastra ou usa as frechas.',
  'review.box.resize': 'Cambiar o tamaño da zona',
  'review.box.hint':
    'Arrastra a zona para movela e a esquina para cambiar o seu tamaño.',
  'zone.dates': 'Datas',
  'zone.can': 'CAN',
  'zone.signature': 'Sinatura',
  'zone.birthDate': 'Data de nacemento',
  'zone.photo': 'Foto',
  'zone.idesp': 'IDESP',
  'zone.mrz': 'Zona de lectura',
  'zone.parents': 'Pais',
  'zone.address': 'Enderezo',
  'zone.birthplace': 'Lugar de nacemento',
  'zone.custom': 'Zona {n}',
  'zone.added': 'Zona engadida',
  'fields.title': 'Para que e para quen',
  'fields.purpose': 'Para que',
  'fields.purpose.example': 'Aluguer de piso',
  'fields.recipient': 'Para quen',
  'fields.recipient.example': 'Inmobiliaria Sol',
  'fields.date': 'Data',
  'fields.opacity': 'Intensidade da marca',
  'fields.opacity.hint': 'Máis intensa protexe máis; máis suave le mellor.',
  'fields.qr.label': 'Selo QR',
  'fields.qr.more': 'Máis opcións do selo',
  'fields.qr.on': 'Con selo',
  'fields.qr.off': 'Sen selo',
  'fields.qr.corner.label': 'Esquina do selo',
  'fields.qr.corner.tl': 'Arriba á esquerda',
  'fields.qr.corner.tr': 'Arriba á dereita',
  'fields.qr.corner.bl': 'Abaixo á esquerda',
  'fields.qr.corner.br': 'Abaixo á dereita',
  'fields.qr.cover': 'O selo tapa o que haxa debaixo.',
  'fields.qr.off.note':
    'Sen selo a copia segue levando a túa marca oculta e o seu código, así saberás a quen llela deches, pero Comprobar non poderá dicir se a alteraron.',
  'fields.left': 'Quedan {n}',
  'fields.left.hint': 'Os acentos e o ñ ocupan máis sitio no selo.',
  'fields.tooLong': 'Acurta o texto para que caiba no selo',
  'fields.date.invalid': 'Escolle unha data válida.',
  'fields.empty': 'Escribe para que e para quen é a copia.',
  'fields.max': 'Escribe 40 letras como máximo en cada campo.',
  'fields.symbols':
    'Quita os emojis ou símbolos raros para que caiban no selo.',
  'fields.preview': 'Vista previa co teu texto sobre o DNI',
  'summary.title': 'Comproba antes de enviar',
  'summary.row.purpose': 'Para que',
  'summary.row.recipient': 'Para quen',
  'summary.row.date': 'Data',
  'summary.row.covered': 'Tapado',
  'summary.row.share': 'Envías',
  'summary.change': 'Cambiar {label}: {value}',
  'summary.nothing': 'Nada',
  'summary.seal.title': 'Selo desta copia',
  'summary.seal.title.off': 'Código desta copia',
  'summary.seal.hint': 'Dirache a quen llela deches se aparece onde non debe.',
  'summary.airplane':
    'Pon o móbil en modo avión e verás que funciona igual: o teu DNI non sae de aquí.',
  'summary.sides.legend': 'Que envías?',
  'summary.layout.legend': 'Como as envías?',
  'share.front': 'Só o anverso',
  'share.back': 'Só o reverso',
  'share.both': 'As dúas',
  'share.combined': 'Nunha imaxe',
  'share.separate': 'En dúas imaxes',
  'summary.go': 'Protexer e compartir',
  'summary.working': 'Protexendo a túa copia…',
  'summary.error.fields': 'Falta algún dato. Revisa «Para que» e «Para quen».',
  'summary.error.seal': 'O texto non cabe no selo. Acúrtao.',
  'summary.error.taken':
    'Ese código xa estaba en uso. Creamos outro, que xa ves no selo. Volve premer «Protexer e compartir».',
  'summary.error.generic': 'Non puidemos protexer a copia. Téntao outra vez.',
  'nav.back': 'Volver',
  'done.title': 'A túa copia está lista',
  'done.hint':
    'Envíaa pola aplicación que prefiras. Apunta o código se queres saber a quen llela deches.',
  'done.unsealed':
    'Non puidemos selar a copia neste navegador (pode pasar en modo privado). Leva a túa marca oculta e o seu código, pero Comprobar non poderá dicir se a alteraron.',
  'done.code': 'Código da copia',
  'done.image': 'Copia protexida {n} de {total}',
  'done.share': 'Compartir',
  'done.save': 'Gardar no móbil',
  'done.preparing': 'Preparando a imaxe…',
  'done.shared': 'Feito. Se non a ves, mira na aplicación que escolliches.',
  'done.saved': 'Gardada. Búscaa nas descargas do móbil.',
  'done.failed':
    'Non puidemos preparar a imaxe. Volve atrás e proba outra vez.',
  'done.confirm':
    'Aínda non gardaches nin compartiches a copia. Se comezas de novo, bórrase.',
  'done.confirm.yes': 'Si, comezar de novo',
  'done.confirm.no': 'Non, volver',
  'summary.share.hint': 'Envía só a cara que che pidan.',
  'done.restart': 'Comezar de novo',
  'done.restart.hint': 'Borra as fotos da memoria do móbil.',
  'footer.notice':
    'Ferramenta non oficial. Non está vinculada á Policía Nacional nin á AEPD.',
  'footer.sources': 'Fontes',
  'footer.source': 'Código aberto',
  'home.check': 'Comprobar unha copia',
  'home.registry': 'As miñas copias',
  'footer.why': 'Por que estes pasos',
  'nav.home': 'Volver ao inicio',
  'check.title': 'Comprobar unha copia',
  'check.lead':
    'Escolle unha imaxe que fixeses con esta ferramenta e diremos se segue como a deixaches. Non sae do teu móbil.',
  'check.pick': 'Escoller imaxe',
  'check.again': 'Comprobar outra',
  'check.working': 'Comprobando… pode tardar uns segundos',
  'check.unreadable': 'Non puidemos abrir esa imaxe. Proba con outra.',
  'check.failed': 'Non puidemos comprobala. Téntao de novo.',
  'verdict.intact.title': 'Intacta e túa',
  'verdict.intact.body':
    'Leva o teu selo e non atopamos cambios desde que a fixeches.',
  'verdict.altered.title': 'Asinada por ti, pero alterada',
  'verdict.altered.body':
    'Fíxoa este móbil, pero a imaxe xa non é igual: cambiouse, cortouse ou xirouse. Tamén pode estragarse ao reenviala.',
  'verdict.invalid.title': 'Este selo non o fixo este móbil',
  'verdict.invalid.body':
    'O selo non coincide coa clave deste móbil. Pode ser doutro teléfono, de antes de borrar os datos do navegador, ou estar falsificado. Non podemos saber máis.',
  'verdict.noseal.title': 'Sen selo',
  'verdict.noseal.body':
    'Non atopamos selo. Pode que non a fixeses aquí, ou que ao reenviala se reducise de tamaño e o selo xa non se lea.',
  'verdict.hidden': 'Atopamos un código oculto na imaxe.',
  'verdict.recipient':
    'Esta copia déstea a {recipient} para {purpose} o {date}',
  'verdict.unknown':
    'Ese código non está no teu rexistro, así que non sabemos a quen llo deches.',
  'verdict.code': 'Código {code}',
  'registry.title': 'As miñas copias',
  'registry.empty':
    'Aínda non protexeches ningunha copia. Cando o fagas, aparecerá aquí.',
  'registry.delete': 'Borrar',
  'registry.delete.label': 'Borrar a copia {code}',
  'registry.clear': 'Borrar todas',
  'registry.confirm':
    'Borraranse as {n} copias do rexistro e non poderemos dicirche a quen llas deches. Non se pode desfacer.',
  'registry.confirm.yes': 'Si, borrar todas',
  'registry.confirm.no': 'Non, volver',
  'registry.failed': 'Non puidemos ler as túas copias. Téntao de novo.',
  'registry.count': '{n} no rexistro',
  'keyloss.warning':
    'Se borras os datos do navegador, non poderemos comprobar copias antigas.',
  'help.title': 'Por que estes pasos',
  'help.lead':
    'Cada paso responde a unha recomendación pública e a un risco real. Contámosche cal, e tamén o que non podemos garantir.',
  'help.steps.title': 'Os pasos',
  'help.step.frame.title': 'Encadrar as esquinas',
  'help.step.frame.body':
    'Endereitamos a foto para que o documento quede recto e ao seu tamaño real. Así a marca cobre toda a páxina e despois pódese comprobar.',
  'help.step.cover.title': 'Tapar datos',
  'help.step.cover.body':
    'Tapamos con cadros opacos a sinatura, as datas e o que case nunca fai falta: no DNI, o CAN e o MRZ; no pasaporte, o lugar de nacemento, o número persoal, a autoridade e o MRZ. A foto, ti decides. Non pixelamos: o pixelado ás veces recupérase e o tapado de todo, non. Ti decides que se tapa.',
  'help.step.mark.title': 'Para que, para quen e cando',
  'help.step.mark.body':
    'Escribimos enriba, por todo o documento, para que é a copia, para quen e que día. Se alguén a usa para outra cousa, nótase a simple vista.',
  'help.step.bw.title': 'Branco e negro',
  'help.step.bw.body':
    'Unha copia en branco e negro serve menos para enganar a ninguén. Algúns bancos e entidades non a aceptan, por iso podes pasar a cor cun toque.',
  'help.step.sides.title': 'Mandar só a cara que che pidan',
  'help.step.sides.body':
    'Case sempre abonda cunha cara. Canto menos envías, menos pode saír mal.',
  'help.layers.title': 'As catro capas e os seus límites',
  'help.layers.lead':
    'Ningunha capa é maxia. Xuntas dificultan o mal uso e axúdanche a saber que pasou, pero non o impiden de todo.',
  'help.layer.does': 'Que fai',
  'help.layer.doesnt': 'Que non fai',
  'help.layer.watermark.title': 'Marca de auga visible',
  'help.layer.watermark.does':
    'Deixa claro para que é a copia e para quen, e estorba a quen a queira reutilizar.',
  'help.layer.watermark.doesnt':
    'Unha intelixencia artificial pode quitala, aínda que dá máis traballo que cunha marca simple.',
  'help.layer.code.title': 'Código de copia',
  'help.layer.code.does':
    'Cada copia leva un código único (DP-XXXXXX) e o teu móbil apunta a quen llela deches. Se unha copia aparece onde non debe, sabes por onde saíu.',
  'help.layer.code.doesnt':
    'Só o sabes ti, neste móbil. Non impide que alguén a reenvíe.',
  'help.layer.hidden.title': 'Código oculto',
  'help.layer.hidden.does':
    'O mesmo código vai agochado por toda a imaxe. Aguanta o WhatsApp, que se volva comprimir e que se corte un pouco.',
  'help.layer.hidden.doesnt':
    'A miúdo non aguanta que se xire a imaxe, nin que unha IA a rexenere.',
  'help.layer.seal.title': 'Selo',
  'help.layer.seal.does':
    'O cadrado de puntos é un selo asinado cunha clave que só ten o teu móbil. Demostra que a copia é túa e que non se lle ven cambios desde que a fixeches.',
  'help.layer.seal.doesnt':
    'Só o teu móbil o pode comprobar; ninguén máis. Un retoque moi pequeno sobre unha zona escura ou lisa pode pasar desapercibido. Se reduces moito a imaxe, o selo deixa de lerse, e se borras os datos do navegador, a clave pérdese.',
  'help.more.title': 'Máis cousas que convén saber',
  'help.hotel.title': 'Poden pedirtello?',
  'help.hotel.body':
    'Os hoteis e outros aloxamentos non che poden pedir unha copia do DNI, segundo a AEPD (17/06/2025).',
  'help.airplane.title': 'Comproba que non sae nada do móbil',
  'help.airplane.body':
    'Activa o modo avión e fai todo o proceso: funciona igual. A foto só vive na memoria mentres a usas e non se envía a ningún sitio. A primeira vez precisas conexión para abrir a páxina.',
  'help.keyloss.title': 'A túa clave e o teu rexistro',
  'help.keyloss.body':
    'Viven só neste navegador e non se copian a ningún sitio.',
  'help.unofficial.title': 'Ferramenta non oficial',
  'help.unofficial.body':
    'Non é da Policía Nacional, da OCU nin da AEPD. Aplica as súas recomendacións públicas, pero non é un servizo oficial.',
  'help.sources.title': 'Fontes',
  'help.sources.intro':
    'As recomendacións que aplicamos, coa data en que se publicaron.',
  'help.sources.newtab': '(ábrese noutra pestana)',
  'registry.count.one': '1 no rexistro',
  'registry.delete.confirm':
    'Borrar {code}? Deixaremos de saber a quen llela deches.',
  'registry.delete.yes': 'Si, borrar',
  'help.sources.published': 'Publicado o {date}',
  'home.doc.label': 'Documento',
  'home.doc.dni': 'DNI',
  'home.doc.passport': 'Pasaporte',
  'capture.passport.title': 'Foto da páxina de datos',
  'capture.passport.hint':
    'Abre o pasaporte pola páxina da túa foto e os teus datos. Ponio sobre unha superficie lisa e con boa luz. Que se vexa enteira.',
  'capture.detecting.passport': 'Buscando a páxina de datos…',
  'frame.hint.found.passport':
    'Atopamos a páxina de datos. Comproba que as catro esquinas están sobre os seus bordos.',
  'frame.hint.choose.passport':
    'Hai varias páxinas na foto. Toca a da túa foto e os teus datos.',
  'frame.hint.edges.passport':
    'A foto xa está recortada á páxina de datos. Axusta as esquinas se fai falta.',
  'frame.hint.manual.passport':
    'Pon as catro esquinas sobre a páxina de datos.',
  'frame.image.passport':
    'Foto da páxina de datos coas catro esquinas marcadas',
  'frame.rotate.label.passport': 'Xirar a páxina de datos un cuarto de volta',
  'review.doubt.passport':
    'Pode que as esquinas non estean sobre a páxina de datos, e entón as caixas non tapan os teus datos. Mira a vista previa ou axusta as esquinas.',
  'review.unread.passport':
    'Non recoñecemos o texto da páxina. Comproba na vista previa que as caixas tapan os teus datos, ou axusta as esquinas.',
  'review.adjust.passport': 'Axustar as esquinas da páxina',
  'review.doc.passport': 'Pasaporte: páxina de datos',
  'review.passport.note':
    'Deixamos á vista o número de pasaporte. A foto non se tapa, pero podes tapala.',
  'zone.personalNumber': 'Número persoal',
  'zone.authority': 'Autoridade',
  'summary.passport.page': 'Páxina de datos',
  'help.passport.title': 'Se é un pasaporte',
  'help.passport.body':
    'Só se usa a páxina dos datos, a da túa foto. Deixamos á vista o número de pasaporte, que é o que adoitan pedir, e tapamos a sinatura, as datas, o lugar de nacemento, o número persoal, a autoridade co seu número e as dúas liñas de abaixo, que repiten os teus datos. Esas dúas liñas inclúen tamén o número de pasaporte: quedan tapadas. Envíase unha soa imaxe.',
  'frame.invalid.passport': 'Axusta as catro esquinas ao bordo da páxina.',
  'frame.candidate.label.passport': 'Páxina {n} de {total}',
  'frame.straight.passport': 'Así queda a túa páxina endereitada',
  'frame.straight.alt.passport': 'Vista previa da páxina endereitada',
  'frame.confirm.question.passport':
    'Non atopamos a páxina de datos na foto. Se as esquinas non están sobre os seus bordos, as caixas non taparán os teus datos.',
  'fields.preview.passport':
    'Vista previa co teu texto sobre a páxina de datos',
  'home.title.passport': 'Protexe a copia do teu pasaporte antes de enviala',
  'summary.airplane.passport':
    'Pon o móbil en modo avión e verás que funciona igual: o teu pasaporte non sae de aquí.',
  'review.auto.slow.passport':
    'Seguimos lendo, pero vai amodo. Mentres, comproba ti que as esquinas están sobre a páxina.',
};
