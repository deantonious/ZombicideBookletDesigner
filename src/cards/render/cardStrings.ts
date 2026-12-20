import type { CardLang } from '../../data/cards/types';

export interface CardPrintedStrings {
  spawnThenActivate: string;
  oneExtraActivation: string;
  allPrefix: (zombieType: string) => string;
  noOne: string;
  spawnTitle: string;
  defaultZombieType: string;
  extraActivationTitle: string;
  rushSuffix: string;
  noteTag: string;
}

const STRINGS: Record<CardLang, CardPrintedStrings> = {
  en: {
    spawnThenActivate: 'Spawn, then Activate',
    oneExtraActivation: 'One Extra Activation',
    allPrefix: (zt) => `All ${zt}`,
    noOne: 'No one',
    spawnTitle: 'SPAWN',
    defaultZombieType: 'WALKERS',
    extraActivationTitle: 'EXTRA ACTIVATION',
    rushSuffix: 'RUSH!',
    noteTag: 'NOTE',
  },
  es: {
    spawnThenActivate: 'Aparece y se Activa',
    oneExtraActivation: 'Una Activación Extra',
    allPrefix: (zt) => `Todos: ${zt}`,
    noOne: 'Nadie',
    spawnTitle: 'APARICIÓN',
    defaultZombieType: 'CAMINANTES',
    extraActivationTitle: 'ACTIVACIÓN EXTRA',
    rushSuffix: '¡AVALANCHA!',
    noteTag: 'NOTA',
  },
  fr: {
    spawnThenActivate: 'Apparition, puis Activation',
    oneExtraActivation: 'Une Activation Supplémentaire',
    allPrefix: (zt) => `Tous : ${zt}`,
    noOne: 'Personne',
    spawnTitle: 'INVASION',
    defaultZombieType: 'WALKERS',
    extraActivationTitle: 'ACTIVATION SUPPL.',
    rushSuffix: 'RUSH !',
    noteTag: 'NOTE',
  },
};

export function getCardStrings(lang: CardLang): CardPrintedStrings {
  return STRINGS[lang] ?? STRINGS.en;
}
