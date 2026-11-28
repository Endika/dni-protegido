// Needs native review
import type { MessageKey } from './es';

export const ca: Record<MessageKey, string> = {
  'brand.name': 'DNI protegido',
  'lang.label': 'Idioma',
  'home.title': 'Protegeix la còpia del teu DNI abans d’enviar-la',
  'home.photo': 'Fer foto',
  'home.gallery': 'Triar de la galeria',
  'home.airplane': 'La teva foto no surt del mòbil — comprova-ho en mode avió',
  'step.progress': 'Pas {n} de {total}',
  'capture.front.title': 'Foto de l’anvers',
  'capture.back.title': 'Foto del revers',
  'capture.front.hint':
    'Posa el DNI sobre una superfície llisa i amb bona llum. Que es vegi sencer.',
  'capture.back.hint': 'Ara, l’altra cara del DNI. Que també es vegi sencera.',
  'capture.opening': 'Obrint la imatge…',
  'capture.unreadable':
    'No podem obrir aquesta imatge. Prova de fer una foto o una captura de pantalla.',
  'capture.detecting': 'Cercant el DNI…',
  'capture.same': 'L’altra cara és a la mateixa foto',
  'frame.other': 'Fer servir també l’altra targeta',
  'capture.other.title': 'Foto de l’altra cara',
  'capture.dni.title': 'Foto del DNI',
  'review.continue.single': 'Continua amb aquesta cara',
  'review.add.front': 'Afegeix l’anvers',
  'review.add.back': 'Afegeix el revers',
  'review.add.other': 'Afegeix l’altra cara',
  'review.face.front': 'És l’anvers del DNI, amb la foto.',
  'review.face.back': 'És el revers del DNI.',
  'review.faces.single.intro':
    'No hem pogut saber quina cara és aquesta foto. Mira-la i tria:',
  'review.faces.single.reversed':
    'Sembla que aquesta foto és l’altra cara. Mira-la i tria:',
  'review.faces.single.photo': 'La teva foto',
  'review.faces.single.front': 'És l’anvers',
  'review.faces.single.back': 'És el revers',
  'review.faces.single.done': 'Cara comprovada.',
  'frame.rotate': 'Gira',
  'frame.rotate.label': 'Gira el DNI un quart de volta',
  'review.turned': 'L’hem girat perquè quedi dreta',
  'review.model.choose': 'Tria el tipus de DNI',
  'review.swapped': 'Hem posat cada cara al seu lloc',
  'review.auto.working': 'Cercant les teves dades…',
  'review.faces.reversed':
    'Sembla que les cares estan al revés. Mira-les i tria:',
  'review.continue.waiting': 'Comprovant les cares…',
  'review.faces.done': 'Cares comprovades.',
  'review.faces.swap': 'Intercanviar cares',
  'review.faces.ok': 'Sí, estan bé',
  'review.faces.back': 'És el revers?',
  'review.faces.front': 'És l’anvers?',
  'review.faces.intro':
    'No hem pogut comprovar quina foto és cada cara. Mira-les:',
  'review.auto.slow':
    'Continuem llegint, però va a poc a poc. Mentrestant, comprova tu les cares.',
  'review.continue.anyway': 'Continuar amb aquestes cantonades',
  'review.doubt.front':
    'Potser les cantonades de l’anvers no són sobre el DNI, i llavors les caixes no tapen les teves dades. Mira la previsualització o ajusta les cantonades.',
  'review.doubt.back':
    'Potser les cantonades del revers no són sobre el DNI, i llavors les caixes no tapen les teves dades. Mira la previsualització o ajusta les cantonades.',
  'review.unread.front':
    'No hem reconegut el text de l’anvers. Comprova a la previsualització que les caixes tapen les teves dades, o ajusta les cantonades.',
  'review.unread.back':
    'No hem reconegut el text del revers. Comprova a la previsualització que les caixes tapen les teves dades, o ajusta les cantonades.',
  'review.adjust.front': 'Ajustar les cantonades de l’anvers',
  'review.adjust.back': 'Ajustar les cantonades del revers',
  'frame.title': 'Ajusta les cantonades',
  'frame.hint.found':
    'Hem trobat el DNI. Comprova que les quatre cantonades són sobre les seves vores.',
  'frame.hint.choose':
    'Hi ha diversos DNI a la foto. Toca el que vols fer servir.',
  'frame.hint.edges':
    'La foto ja està retallada al DNI. Ajusta les cantonades si cal.',
  'frame.hint.manual': 'Posa les quatre cantonades sobre el DNI.',
  'frame.image': 'Foto del DNI amb les quatre cantonades marcades',
  'frame.corner.tl': 'Cantonada superior esquerra',
  'frame.corner.tr': 'Cantonada superior dreta',
  'frame.corner.br': 'Cantonada inferior dreta',
  'frame.corner.bl': 'Cantonada inferior esquerra',
  'frame.invalid': 'Ajusta les quatre cantonades a la vora del DNI.',
  'frame.continue': 'Continua',
  'frame.retake': 'Repeteix la foto',
  'frame.candidate.use': 'Fes servir aquest',
  'frame.candidate.chosen': 'Triat',
  'frame.candidate.label': 'DNI {n} de {total}',
  'frame.straight': 'Així queda el teu DNI adreçat',
  'frame.straight.alt': 'Vista prèvia del DNI adreçat',
  'frame.confirm.question':
    'No hem trobat el DNI a la foto. Si les cantonades no són sobre les vores, les caixes no taparan les teves dades.',
  'frame.confirm.question.rough':
    'No estem segurs que les cantonades siguin sobre les vores de la pàgina. Comprova-les: si no hi són, les caixes no taparan les teves dades.',
  'frame.confirm.yes': 'Continuar amb aquestes cantonades',
  'frame.confirm.adjust': 'Ajustar les cantonades',
  'bw.label': 'Color de la còpia',
  'bw.bw': 'B/N',
  'bw.color': 'Color',
  'bw.warning': 'Alguns bancs i entitats no accepten còpies en blanc i negre',
  'review.title': 'Revisa què taparem',
  'review.side.label': 'Cara del DNI',
  'review.side.front': 'Anvers',
  'review.side.back': 'Revers',
  'review.preview': 'Vista prèvia de la còpia amb les zones tapades',
  'review.zones.label': 'Zones que es tapen',
  'review.add': 'Afegeix una zona',
  'review.model.label': 'Tipus de DNI',
  'review.model.change': 'Canviar el tipus de document',
  'review.model.dni4': 'DNI 4.0',
  'review.model.dni3': 'DNI 3.0',
  'review.model.dnie2': 'DNI 2.0',
  'review.model.auto': 'Detectat automàticament',
  'review.model.hint':
    'El 4.0 és del 2021 endavant; el 3.0, del 2015 al 2020; el 2.0, del 2006 al 2015. Si canvies, les teves eleccions per zona es mantenen i les caixes passen als llocs del model nou i s’eliminen les que no té.',
  'review.box.move': 'Mou la zona. Arrossega o fes servir les fletxes.',
  'review.box.resize': 'Canvia la mida de la zona',
  'review.box.hint':
    'Arrossega la zona per moure-la i la cantonada per canviar-ne la mida.',
  'zone.dates': 'Dates',
  'zone.can': 'CAN',
  'zone.signature': 'Signatura',
  'zone.birthDate': 'Data de naixement',
  'zone.photo': 'Foto',
  'zone.idesp': 'IDESP',
  'zone.mrz': 'Zona de lectura',
  'zone.parents': 'Pares',
  'zone.address': 'Domicili',
  'zone.birthplace': 'Lloc de naixement',
  'zone.custom': 'Zona {n}',
  'zone.added': 'Zona afegida',
  'fields.title': 'Per a què i per a qui',
  'fields.purpose': 'Per a què',
  'fields.purpose.example': 'Lloguer de pis',
  'fields.recipient': 'Per a qui',
  'fields.recipient.example': 'Immobiliària Sol',
  'fields.date': 'Data',
  'fields.opacity': 'Intensitat de la marca',
  'fields.opacity.hint':
    'Més intensa protegeix més; més suau es llegeix millor.',
  'fields.qr.label': 'Segell QR',
  'fields.qr.more': 'Més opcions del segell',
  'fields.qr.on': 'Amb segell',
  'fields.qr.off': 'Sense segell',
  'fields.qr.corner.label': 'Cantonada del segell',
  'fields.qr.corner.tl': 'A dalt a l’esquerra',
  'fields.qr.corner.tr': 'A dalt a la dreta',
  'fields.qr.corner.bl': 'A baix a l’esquerra',
  'fields.qr.corner.br': 'A baix a la dreta',
  'fields.qr.cover': 'El segell tapa el que hi hagi a sota.',
  'fields.qr.off.note':
    'Sense segell la còpia continua portant la teva marca oculta i el seu codi, així sabràs a qui la vas donar, però Comprovar no podrà dir si l’han alterada.',
  'fields.left': 'Queden {n}',
  'fields.left.hint': 'Els accents i la ñ ocupen més lloc al segell.',
  'fields.tooLong': 'Escurça el text perquè càpiga al segell',
  'fields.date.invalid': 'Tria una data vàlida.',
  'fields.empty': 'Escriu per a què i per a qui és la còpia.',
  'fields.max': 'Escriu 40 lletres com a màxim a cada camp.',
  'fields.symbols':
    'Treu els emojis o símbols estranys perquè càpiguen al segell.',
  'fields.preview': 'Vista prèvia amb el teu text sobre el DNI',
  'summary.title': 'Comprova abans d’enviar',
  'summary.row.purpose': 'Per a què',
  'summary.row.recipient': 'Per a qui',
  'summary.row.date': 'Data',
  'summary.row.covered': 'Tapat',
  'summary.row.share': 'Envies',
  'summary.change': 'Canvia {label}: {value}',
  'summary.nothing': 'Res',
  'summary.seal.title': 'Segell d’aquesta còpia',
  'summary.seal.title.off': 'Codi d’aquesta còpia',
  'summary.seal.hint': 'Et dirà a qui la vas donar si apareix on no toca.',
  'summary.airplane':
    'Posa el mòbil en mode avió i veuràs que funciona igual: el teu DNI no surt d’aquí.',
  'summary.sides.legend': 'Què envies?',
  'summary.layout.legend': 'Com les envies?',
  'share.front': 'Només l’anvers',
  'share.back': 'Només el revers',
  'share.both': 'Les dues',
  'share.combined': 'En una imatge',
  'share.separate': 'En dues imatges',
  'summary.go': 'Protegeix i comparteix',
  'summary.working': 'Protegint la teva còpia…',
  'summary.error.fields':
    'Falta alguna dada. Revisa «Per a què» i «Per a qui».',
  'summary.error.seal': 'El text no cap al segell. Escurça’l.',
  'summary.error.taken':
    'Aquest codi ja estava en ús. N’hem creat un altre, que ja veus al segell. Torna a prémer «Protegeix i comparteix».',
  'summary.error.generic': 'No hem pogut protegir la còpia. Torna-ho a provar.',
  'nav.back': 'Torna',
  'done.title': 'La teva còpia és a punt',
  'done.hint':
    'Envia-la per l’aplicació que prefereixis. Apunta el codi si vols saber a qui la vas donar.',
  'done.unsealed':
    'No hem pogut segellar la còpia en aquest navegador (pot passar en mode privat). Du la teva marca oculta i el seu codi, però Comprovar no podrà dir si l’han alterada.',
  'done.code': 'Codi de la còpia',
  'done.image': 'Còpia protegida {n} de {total}',
  'done.share': 'Comparteix',
  'done.save': 'Desa al mòbil',
  'done.preparing': 'Preparant la imatge…',
  'done.shared': 'Fet. Si no la veus, mira a l’aplicació que has triat.',
  'done.saved': 'Desada. Busca-la a les descàrregues del mòbil.',
  'done.failed':
    'No hem pogut preparar la imatge. Torna enrere i prova-ho de nou.',
  'done.confirm':
    'Encara no has desat ni compartit la còpia. Si tornes a començar, s’esborra.',
  'done.confirm.yes': 'Sí, torna a començar',
  'done.confirm.no': 'No, torna',
  'summary.share.hint': 'Envia només la cara que et demanin.',
  'done.restart': 'Torna a començar',
  'done.restart.hint': 'Esborra les fotos de la memòria del mòbil.',
  'footer.notice':
    'Eina no oficial. No està vinculada a la Policia Nacional ni a l’AEPD.',
  'footer.sources': 'Fonts',
  'footer.source': 'Codi obert',
  'home.check': 'Comprovar una còpia',
  'home.registry': 'Les meves còpies',
  'footer.why': 'Per què aquests passos',
  'nav.home': "Tornar a l'inici",
  'check.title': 'Comprovar una còpia',
  'check.lead':
    'Tria una imatge que hagis fet amb aquesta eina i et direm si continua com la vas deixar. No surt del teu mòbil.',
  'check.pick': 'Triar imatge',
  'check.again': 'Comprovar-ne una altra',
  'check.working': 'Comprovant… pot trigar uns segons',
  'check.unreadable': 'No hem pogut obrir aquesta imatge. Prova amb una altra.',
  'check.failed': 'No hem pogut comprovar-la. Torna-ho a provar.',
  'verdict.intact.title': 'Intacta i teva',
  'verdict.altered.title': 'Signada per tu, però alterada',
  'verdict.altered.body':
    "La va fer aquest mòbil, però la imatge ja no és igual: s'ha canviat, retallat o girat. També pot haver-se espatllat en reenviar-la.",
  'verdict.invalid.title': "Aquest segell no l'ha fet aquest mòbil",
  'verdict.invalid.body':
    "El segell no coincideix amb la clau d'aquest mòbil. Pot ser d'un altre telèfon, d'abans d'esborrar les dades del navegador, o estar falsificat. No podem saber més.",
  'verdict.noseal.title': 'Sense segell',
  'verdict.hidden': 'Hem trobat un codi ocult a la imatge.',
  'verdict.recipient':
    'Aquesta còpia la vas donar a {recipient} per a {purpose} el {date}',
  'verdict.unknown':
    'Aquest codi no és al teu registre, així que no sabem a qui la vas donar.',
  'verdict.code': 'Codi {code}',
  'registry.title': 'Les meves còpies',
  'registry.empty':
    'Encara no has protegit cap còpia. Quan ho facis, apareixerà aquí.',
  'registry.delete': 'Esborrar',
  'registry.delete.label': 'Esborrar la còpia {code}',
  'registry.clear': 'Esborrar-les totes',
  'registry.confirm':
    "S'esborraran les {n} còpies del registre i no et podrem dir a qui les vas donar. No es pot desfer.",
  'registry.confirm.yes': 'Sí, esborrar-les totes',
  'registry.confirm.no': 'No, tornar',
  'registry.failed': 'No hem pogut llegir les teves còpies. Torna-ho a provar.',
  'registry.count': '{n} al registre',
  'keyloss.warning':
    'Si esborres les dades del navegador, no podrem comprovar còpies antigues.',
  'help.title': 'Per què aquests passos',
  'help.lead':
    "Cada pas respon a una recomanació pública i a un risc real. T'expliquem quin, i també el que no podem garantir.",
  'help.steps.title': 'Els passos',
  'help.step.frame.title': 'Enquadrar les cantonades',
  'help.step.frame.body':
    'Redreçem la foto perquè el document quedi recte i a la seva mida real. Així la marca cobreix tota la pàgina i després es pot comprovar.',
  'help.step.cover.title': 'Tapar dades',
  'help.step.cover.body':
    'Tapem amb quadres opacs la signatura, les dates i el que gairebé mai no cal: al DNI, el CAN i l’MRZ; al passaport, el lloc de naixement, el número personal, l’autoritat i l’MRZ. La foto, tu decideixes. No pixelem: el que es pixela a vegades es recupera i el que es tapa del tot, no. Tu decideixes què es tapa.',
  'help.step.mark.title': 'Per a què, per a qui i quan',
  'help.step.mark.body':
    'Escrivim a sobre, per tot el document, per a què és la còpia, per a qui i quin dia. Si algú la fa servir per a una altra cosa, es nota a simple vista.',
  'help.step.bw.title': 'Blanc i negre',
  'help.step.bw.body':
    "Una còpia en blanc i negre serveix menys per enganyar ningú. Alguns bancs i entitats no l'accepten, per això pots passar a color amb un toc.",
  'help.step.sides.title': 'Enviar només la cara que et demanin',
  'help.step.sides.body':
    "Gairebé sempre n'hi ha prou amb una cara. Com menys envies, menys pot sortir malament.",
  'help.layers.title': 'Les quatre capes i els seus límits',
  'help.layers.lead':
    "Cap capa és màgia. Juntes dificulten el mal ús i t'ajuden a saber què ha passat, però no ho eviten del tot.",
  'help.layer.does': 'Què fa',
  'help.layer.doesnt': 'Què no fa',
  'help.layer.watermark.title': "Marca d'aigua visible",
  'help.layer.watermark.does':
    'Deixa clar per a què és la còpia i per a qui, i destorba qui vulgui reutilitzar-la.',
  'help.layer.watermark.doesnt':
    'Una intel·ligència artificial pot treure-la, tot i que dona més feina que amb una marca simple.',
  'help.layer.code.title': 'Codi de còpia',
  'help.layer.code.does':
    'Cada còpia porta un codi únic (DP-XXXXXX) i el teu mòbil apunta a qui la vas donar. Si una còpia apareix on no toca, saps per on va sortir.',
  'help.layer.code.doesnt':
    'Només ho saps tu, en aquest mòbil. No evita que algú la reenviï.',
  'help.layer.hidden.title': 'Codi ocult',
  'help.layer.hidden.does':
    'El mateix codi va amagat per tota la imatge. Aguanta el WhatsApp, que es torni a comprimir i que es retalli una mica.',
  'help.layer.hidden.doesnt':
    'Sovint no aguanta que es giri la imatge, ni que una IA la regeneri.',
  'help.layer.seal.title': 'Segell',
  'help.layer.seal.doesnt':
    'Només el teu mòbil ho pot comprovar; ningú més. Un retoc molt petit sobre una zona fosca o llisa pot passar desapercebut. Si redueixes molt la imatge, el segell deixa de llegir-se, i si esborres les dades del navegador, la clau es perd.',
  'help.more.title': 'Més coses que convé saber',
  'help.hotel.title': "Te'l poden demanar?",
  'help.hotel.body':
    "Els hotels i altres allotjaments no et poden demanar una còpia del DNI, segons l'AEPD (17/06/2025).",
  'help.airplane.title': 'Comprova que no surt res del mòbil',
  'help.airplane.body':
    "Activa el mode avió i fes tot el procés: funciona igual. La foto només viu a la memòria mentre la fas servir i no s'envia enlloc. La primera vegada necessites connexió per obrir la pàgina.",
  'help.keyloss.title': 'La teva clau i el teu registre',
  'help.keyloss.body': 'Viuen només en aquest navegador i no es copien enlloc.',
  'help.unofficial.title': 'Eina no oficial',
  'help.unofficial.body':
    "No és de la Policia Nacional, de l'OCU ni de l'AEPD. Aplica les seves recomanacions públiques, però no és un servei oficial.",
  'help.sources.title': 'Fonts',
  'help.sources.intro':
    'Les recomanacions que apliquem, amb la data en què es van publicar.',
  'help.sources.newtab': "(s'obre en una altra pestanya)",
  'verdict.intact.body':
    'Porta el teu segell i no hi hem trobat canvis des que la vas fer.',
  'verdict.noseal.body':
    "No hem trobat cap segell. Potser no la vas fer aquí, o en reenviar-la s'ha reduït de mida i el segell ja no es llegeix.",
  'help.layer.seal.does':
    'El quadrat de punts és un segell signat amb una clau que només té el teu mòbil. Demostra que la còpia és teva i que no se li veuen canvis des que la vas fer.',
  'registry.count.one': '1 al registre',
  'registry.delete.confirm':
    'Esborrar {code}? Deixarem de saber a qui la vas donar.',
  'registry.delete.yes': 'Sí, esborrar',
  'help.sources.published': 'Publicat el {date}',
  'home.doc.label': 'Document',
  'home.doc.dni': 'DNI',
  'home.doc.passport': 'Passaport',
  'capture.passport.title': 'Foto de la pàgina de dades',
  'capture.passport.hint':
    'Obre el passaport per la pàgina de la teva foto i les teves dades. Posa’l sobre una superfície llisa i amb bona llum. Que es vegi sencera.',
  'capture.detecting.passport': 'Cercant la pàgina de dades…',
  'frame.hint.found.passport':
    'Hem trobat la pàgina de dades. Comprova que les quatre cantonades són sobre les seves vores.',
  'frame.hint.choose.passport':
    'Hi ha diverses pàgines a la foto. Toca la de la teva foto i les teves dades.',
  'frame.hint.edges.passport':
    'La foto ja està retallada a la pàgina de dades. Ajusta les cantonades si cal.',
  'frame.hint.manual.passport':
    'Posa les quatre cantonades sobre la pàgina de dades.',
  'frame.image.passport':
    'Foto de la pàgina de dades amb les quatre cantonades marcades',
  'frame.rotate.label.passport': 'Gira la pàgina de dades un quart de volta',
  'review.doubt.passport':
    'Potser les cantonades no són sobre la pàgina de dades, i llavors les caixes no tapen les teves dades. Mira la previsualització o ajusta les cantonades.',
  'review.unread.passport':
    'No hem reconegut el text de la pàgina. Comprova a la previsualització que les caixes tapen les teves dades, o ajusta les cantonades.',
  'review.adjust.passport': 'Ajustar les cantonades de la pàgina',
  'review.doc.passport': 'Passaport: pàgina de dades',
  'review.passport.note':
    'Deixem a la vista el número de passaport. La foto no es tapa, però pots tapar-la.',
  'zone.personalNumber': 'Número personal',
  'zone.authority': 'Autoritat',
  'summary.passport.page': 'Pàgina de dades',
  'help.passport.title': 'Si és un passaport',
  'help.passport.body':
    'Només s’utilitza la pàgina de les dades, la de la teva foto. Deixem a la vista el número de passaport, que és el que solen demanar, i tapem la signatura, les dates, el lloc de naixement, el número personal, l’autoritat amb el seu número i les dues línies de baix, que repeteixen les teves dades. Aquestes dues línies també inclouen el número de passaport: queden tapades. S’envia una sola imatge.',
  'frame.invalid.passport':
    'Ajusta les quatre cantonades a la vora de la pàgina.',
  'frame.candidate.label.passport': 'Pàgina {n} de {total}',
  'frame.straight.passport': 'Així queda la teva pàgina redreçada',
  'frame.straight.alt.passport': 'Previsualització de la pàgina redreçada',
  'frame.confirm.question.passport':
    'No hem trobat la pàgina de dades a la foto. Si les cantonades no són sobre les seves vores, les caixes no taparan les teves dades.',
  'fields.preview.passport':
    'Previsualització amb el teu text sobre la pàgina de dades',
  'home.title.passport':
    'Protegeix la còpia del teu passaport abans d’enviar-la',
  'summary.airplane.passport':
    'Posa el mòbil en mode avió i veuràs que funciona igual: el teu passaport no surt d’aquí.',
  'review.auto.slow.passport':
    'Seguim llegint, però va a poc a poc. Mentrestant, comprova tu que les cantonades són sobre la pàgina.',
};
