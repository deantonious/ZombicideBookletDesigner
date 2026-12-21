import { createContext, useContext } from 'react';

export interface CardDraftImageContextValue {
  draftImageIds: ReadonlySet<string>;
  clearDraftImageId: (imageId: string) => void;
}

export const CardDraftImageContext = createContext<CardDraftImageContextValue | null>(null);

export function useCardDraftImages(): CardDraftImageContextValue | null {
  return useContext(CardDraftImageContext);
}
