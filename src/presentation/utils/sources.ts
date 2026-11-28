export interface Source {
  readonly name: string;
  /** yyyy-mm-dd of publication. */
  readonly date: string;
  readonly url: string;
}

export const SOURCES: readonly Source[] = [
  {
    name: 'Genbeta · Policía Nacional: tres consejos',
    date: '2023-11-30',
    url: 'https://www.genbeta.com/paso-a-paso/policia-da-3-consejos-muy-sencillos-puedas-compartir-tu-dni-forma-totalmente-segura',
  },
  {
    name: 'Genbeta · Policía Nacional: cómo compartir la imagen',
    date: '2024-03-10',
    url: 'https://www.genbeta.com/seguridad/policia-explica-como-compartir-imagen-tu-dni-internet-para-evitar-ser-victima-estafas',
  },
  {
    name: 'OCU',
    date: '2025-08-14',
    url: 'https://www.ocu.org/consumo-familia/derechos-consumidor/noticias/compartir-dni-con-seguridad/',
  },
  {
    name: 'Maldita',
    date: '2024-07-09',
    url: 'https://maldita.es/malditatecnologia/20240709/compartir-forma-segura-foto-dni-recop/',
  },
  {
    name: 'AEPD',
    date: '2025-06-17',
    url: 'https://www.aepd.es/prensa-y-comunicacion/notas-de-prensa/aepd-informa-de-que-no-esta-permitido-solicitar-copia-dni-o-pasaporte-en-hospedajes',
  },
];
