// Interface text in Brazilian Portuguese (the default) and English.
// Data from the wanted list itself (names, charges, history) is shown as published, in Portuguese.

import { createContext, useContext, type ReactNode } from "react";
import { ApiError } from "./api";

export type Lang = "pt" | "en";

/** Renders a link around ``text``; lets translated sentences place links where they fit. */
type Link = (text: string) => ReactNode;

const en = {
  htmlLang: "en",
  pageTitle: "FaceMatch: match a face against Rio’s wanted list",
  pageDescription:
    "Face recognition demo against Rio de Janeiro’s public wanted-persons list. Python, FastAPI, DeepFace and React.",
  number: (n: number) => n.toFixed(2),

  language: { switchTo: "Ver em português" },
  nav: { label: "Sections", list: "Wanted list", how: "How it works", source: "Source code" },

  hero: {
    title: "Match a face against Rio’s wanted list",
    lede: (persons: number | undefined, link: Link) => (
      <>
        Upload a photo or use your camera. FaceMatch finds every face in it and compares each one
        with the {persons ? `${persons} people` : "people"} that {link("Disque Denúncia")}{" "}
        currently lists as wanted in Rio de Janeiro.
      </>
    ),
  },
  offline: {
    title: "The recognition service is offline",
    body: (link: Link) => (
      <>
        This demo runs on a Python backend with a TensorFlow face model, and it isn’t running right
        now. The {link("source code")} explains how to run the whole thing locally in a few
        commands.
      </>
    ),
    list: "The list loads from the same service, so it’s unavailable too.",
  },

  scanner: {
    trySample: "Try a photo from the list",
    upload: "Upload a photo",
    useCamera: "Use camera",
    takePhoto: "Take photo",
    cancel: "Cancel",
    dropHere: "Drop a photo here, or pick one of the options below.",
    dropHint: "JPEG or PNG, up to 10 MB. Front-facing, well-lit faces work best.",
    sampleCaption: (name: string) => `Mirrored copy of ${name}'s listed photo`,
    cameraCaption: "Camera photo",
    sampleFailed: "Couldn't load a photo from the list. Try again.",
    notImage: (name: string) => `${name} isn't an image. Choose a JPEG or PNG.`,
    cameraBlocked:
      "Camera access is blocked. Allow it in your browser's site settings, or upload a photo.",
    noCamera: "No camera is available. Upload a photo instead.",
    analyzing: (indexed: number | undefined) =>
      `Looking for faces and comparing them with ${indexed ? `${indexed} people` : "everyone"} on the list…`,
    resultsTitle: "Results show up here",
    resultsIntro:
      "For each face in your photo, you'll see the three people on the list who look most alike, with how close each one is.",
    noFace: "No face found in this photo. Try one where the face is front-on and well lit.",
    facesFound: "Faces found",
    face: (label: string) => `Face ${label}`,
    faceBox: (label: string, match: string | null) =>
      `Face ${label}: ${match ? `possible match, ${match}` : "no match"}`,
    matchTag: "Match",
    finePrint:
      "Photos are analysed in memory and never stored. A match means two faces look alike to the model, not that they belong to the same person.",
    live: {
      start: "Live camera",
      stop: "Stop live camera",
      starting: "Starting the camera and loading the face detector…",
      looking: "Looking for a face. Face the camera in good light.",
      checking: "Checking…",
      unclear: "Face unclear",
      noMatch: "No match",
      detectorFailed: "The face detector couldn't start in this browser. Upload a photo instead.",
      note: "Live mode follows faces in your browser and sends a crop of each face to the server every few seconds. Nothing is stored. This is a demonstration on your own camera, not a surveillance tool.",
    },
  },

  lineup: {
    label: "Closest people on the list",
    match: (name: string) => `Possible match: ${name}`,
    noMatch: "No one on the list is close enough to count as a match.",
    tape: "Possible match",
    viewDetails: (name: string) => `View details for ${name}`,
    meter: (distance: string, threshold: string, under: boolean) =>
      `Distance ${distance}, ${under ? "under" : "over"} the ${threshold} match threshold`,
    legend: (threshold: string) =>
      `Distance compares two faces: lower means more alike. Under ${threshold} counts as a possible match.`,
  },

  list: {
    title: "The wanted list",
    intro: "Everyone FaceMatch compares against, refreshed from Disque Denúncia’s public listing.",
    search: "Search by name or nickname",
    placeholder: "e.g. Silva",
    noResults: (query: string) => `No one on the list matches “${query}”.`,
    tryAgain: "Try again",
    loading: "Loading…",
    showMore: (remaining: number) => `Show more (${remaining} left)`,
  },

  person: {
    close: "Close",
    loading: "Loading…",
    fields: {
      nickname: "Nickname",
      status: "Status",
      faction: "Faction",
      role: "Role",
      area: "Area of activity",
      birth_date: "Born",
      birthplace: "Birthplace",
      crimes: "Charges",
    },
    history: "Background",
    note: "Details as published, in Portuguese, by Disque Denúncia.",
    official: "View official listing",
    report: "Report information anonymously",
  },

  how: {
    title: "How it works",
    collect: {
      title: "Collect",
      body: "A scraper reads Disque Denúncia’s public wanted list and stores each person’s details and photo in SQLite. People who are no longer listed are removed.",
    },
    index: {
      title: "Index",
      body: (model: string) =>
        `The ${model} model turns each listed photo into 512 numbers that describe the face. This runs once per photo, ahead of time.`,
    },
    compare: {
      title: "Compare",
      body: (threshold: string) =>
        `Faces in your photo get the same treatment and are compared with every stored face at once by cosine distance. Under ${threshold} counts as a possible match.`,
    },
    stack:
      "Built with Python, FastAPI, DeepFace and SQLite on the backend, and React with TypeScript on the frontend.",
  },

  footer: {
    authors: (leonan: ReactNode, joao: ReactNode) => (
      <>
        An undergraduate thesis (TCC) project by {leonan} and {joao}.
      </>
    ),
    data: (link: Link) => (
      <>
        Data from {link("Disque Denúncia’s public wanted list")}. Face recognition makes mistakes:
        if you recognise someone, report it to Disque Denúncia rather than acting on a match.
      </>
    ),
  },

  errors: {
    generic: "Something went wrong. Try again.",
    offline: "Couldn't reach the recognition service. It may be waking up: try again in a minute.",
    // English keeps the API's own messages.
    byStatus: {} as Partial<Record<number, string>>,
  },
};

export type Messages = typeof en;

const pt: Messages = {
  htmlLang: "pt-BR",
  pageTitle: "FaceMatch: compare um rosto com a lista de procurados do Rio",
  pageDescription:
    "Demonstração de reconhecimento facial com a lista pública de procurados do Rio de Janeiro. Python, FastAPI, DeepFace e React.",
  number: (n: number) => n.toFixed(2).replace(".", ","),

  language: { switchTo: "View in English" },
  nav: { label: "Seções", list: "Procurados", how: "Como funciona", source: "Código-fonte" },

  hero: {
    title: "Compare um rosto com a lista de procurados do Rio",
    lede: (persons, link) => (
      <>
        Envie uma foto ou use sua câmera. O FaceMatch encontra cada rosto nela e compara com{" "}
        {persons ? `as ${persons} pessoas` : "as pessoas"} que o {link("Disque Denúncia")} lista
        hoje como procuradas no Rio de Janeiro.
      </>
    ),
  },
  offline: {
    title: "O serviço de reconhecimento está fora do ar",
    body: (link) => (
      <>
        Esta demonstração depende de um backend em Python com um modelo facial do TensorFlow, que
        não está no ar agora. O {link("código-fonte")} explica como rodar tudo localmente com poucos
        comandos.
      </>
    ),
    list: "A lista vem do mesmo serviço, então também está indisponível.",
  },

  scanner: {
    trySample: "Testar com uma foto da lista",
    upload: "Enviar uma foto",
    useCamera: "Usar câmera",
    takePhoto: "Tirar foto",
    cancel: "Cancelar",
    dropHere: "Solte uma foto aqui ou escolha uma das opções abaixo.",
    dropHint: "JPEG ou PNG, até 10 MB. Rostos de frente e bem iluminados funcionam melhor.",
    sampleCaption: (name) => `Cópia espelhada da foto de ${name} na lista`,
    cameraCaption: "Foto da câmera",
    sampleFailed: "Não foi possível carregar uma foto da lista. Tente novamente.",
    notImage: (name) => `${name} não é uma imagem. Escolha um JPEG ou PNG.`,
    cameraBlocked:
      "O acesso à câmera está bloqueado. Libere nas configurações do site no navegador ou envie uma foto.",
    noCamera: "Nenhuma câmera disponível. Envie uma foto.",
    analyzing: (indexed) =>
      `Procurando rostos e comparando com ${indexed ? `as ${indexed} pessoas` : "todas as pessoas"} da lista…`,
    resultsTitle: "Os resultados aparecem aqui",
    resultsIntro:
      "Para cada rosto na sua foto, você verá as três pessoas da lista mais parecidas e o quão próxima cada uma está.",
    noFace: "Nenhum rosto encontrado nesta foto. Tente uma com o rosto de frente e bem iluminado.",
    facesFound: "Rostos encontrados",
    face: (label) => `Rosto ${label}`,
    faceBox: (label, match) =>
      `Rosto ${label}: ${match ? `possível correspondência, ${match}` : "sem correspondência"}`,
    matchTag: "Compatível",
    finePrint:
      "As fotos são analisadas em memória e nunca armazenadas. Uma correspondência significa que dois rostos parecem semelhantes para o modelo, não que sejam da mesma pessoa.",
    live: {
      start: "Câmera ao vivo",
      stop: "Parar câmera ao vivo",
      starting: "Iniciando a câmera e carregando o detector de rostos…",
      looking: "Procurando um rosto. Fique de frente para a câmera, em boa luz.",
      checking: "Comparando…",
      unclear: "Rosto pouco nítido",
      noMatch: "Sem correspondência",
      detectorFailed: "O detector de rostos não pôde iniciar neste navegador. Envie uma foto.",
      note: "O modo ao vivo acompanha os rostos no seu navegador e envia um recorte de cada rosto ao servidor a cada poucos segundos. Nada é armazenado. É uma demonstração com a sua própria câmera, não uma ferramenta de vigilância.",
    },
  },

  lineup: {
    label: "Pessoas mais parecidas da lista",
    match: (name) => `Possível correspondência: ${name}`,
    noMatch: "Ninguém da lista está próximo o bastante para contar como correspondência.",
    tape: "Possível correspondência",
    viewDetails: (name) => `Ver detalhes de ${name}`,
    meter: (distance, threshold, under) =>
      `Distância ${distance}, ${under ? "abaixo" : "acima"} do limite de ${threshold} para correspondência`,
    legend: (threshold) =>
      `A distância compara dois rostos: quanto menor, mais parecidos. Abaixo de ${threshold} conta como possível correspondência.`,
  },

  list: {
    title: "A lista de procurados",
    intro:
      "Todas as pessoas com quem o FaceMatch compara, atualizadas a partir da lista pública do Disque Denúncia.",
    search: "Buscar por nome ou apelido",
    placeholder: "ex.: Silva",
    noResults: (query) => `Ninguém na lista corresponde a “${query}”.`,
    tryAgain: "Tentar novamente",
    loading: "Carregando…",
    showMore: (remaining) => `Mostrar mais (faltam ${remaining})`,
  },

  person: {
    close: "Fechar",
    loading: "Carregando…",
    fields: {
      nickname: "Apelido",
      status: "Situação",
      faction: "Facção",
      role: "Função",
      area: "Área de atuação",
      birth_date: "Nascimento",
      birthplace: "Naturalidade",
      crimes: "Crimes",
    },
    history: "Histórico",
    note: "Dados conforme publicados pelo Disque Denúncia.",
    official: "Ver ficha oficial",
    report: "Denunciar anonimamente",
  },

  how: {
    title: "Como funciona",
    collect: {
      title: "Coletar",
      body: "Um scraper lê a lista pública de procurados do Disque Denúncia e guarda os dados e a foto de cada pessoa em SQLite. Quem sai da lista é removido.",
    },
    index: {
      title: "Indexar",
      body: (model) =>
        `O modelo ${model} transforma cada foto da lista em 512 números que descrevem o rosto. Isso é feito uma única vez por foto, com antecedência.`,
    },
    compare: {
      title: "Comparar",
      body: (threshold) =>
        `Os rostos da sua foto passam pelo mesmo processo e são comparados de uma só vez com todos os rostos armazenados, pela distância de cosseno. Abaixo de ${threshold} conta como possível correspondência.`,
    },
    stack:
      "Feito com Python, FastAPI, DeepFace e SQLite no backend, e React com TypeScript no frontend.",
  },

  footer: {
    authors: (leonan, joao) => (
      <>
        Trabalho de Conclusão de Curso (TCC) de {leonan} e {joao}.
      </>
    ),
    data: (link) => (
      <>
        Dados da {link("lista pública de procurados do Disque Denúncia")}. O reconhecimento facial
        comete erros: se você reconhecer alguém, denuncie ao Disque Denúncia em vez de agir com base
        em uma correspondência.
      </>
    ),
  },

  errors: {
    generic: "Algo deu errado. Tente novamente.",
    offline:
      "Não foi possível acessar o serviço de reconhecimento. Ele pode estar iniciando: tente de novo em um minuto.",
    byStatus: {
      400: "Esta imagem não pôde ser lida. Escolha um JPEG ou PNG.",
      413: "Imagem grande demais (máximo de 10 MB).",
      429: "Muitas fotos em pouco tempo. Aguarde um minuto e tente novamente.",
    },
  },
};

export const messages: Record<Lang, Messages> = { pt, en };

export interface LanguageState {
  lang: Lang;
  t: Messages;
  toggle: () => void;
}

// Components rendered on their own (e.g. in unit tests) get English.
export const LanguageContext = createContext<LanguageState>({
  lang: "en",
  t: en,
  toggle: () => {},
});

export function useLanguage(): LanguageState {
  return useContext(LanguageContext);
}

/** A user-facing message for an error, in the current language. */
export function errorMessage(error: unknown, t: Messages): string {
  if (error instanceof ApiError) {
    if (error.status === undefined) return t.errors.offline;
    return t.errors.byStatus[error.status] ?? (t === en ? error.message : t.errors.generic);
  }
  return error instanceof Error ? error.message : t.errors.generic;
}
