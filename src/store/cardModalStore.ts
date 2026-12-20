import { create } from 'zustand';
import type { StudioCard } from '../data/cards/types';

export interface DesignerSession {
  card: StudioCard;
  mode: 'create' | 'edit';
}

interface CardModalState {
  designer: DesignerSession | null;
  printCards: StudioCard[] | null;
  openDesigner: (card: StudioCard, mode: 'create' | 'edit') => void;
  closeDesigner: () => void;
  openPrintDialog: (cards: StudioCard[]) => void;
  closePrintDialog: () => void;
}

export const useCardModalStore = create<CardModalState>()((set) => ({
  designer: null,
  printCards: null,
  openDesigner: (card, mode) =>
    set({
      designer: {
        card: JSON.parse(JSON.stringify(card)) as StudioCard,
        mode,
      },
    }),
  closeDesigner: () => set({ designer: null }),
  openPrintDialog: (cards) => set({ printCards: cards }),
  closePrintDialog: () => set({ printCards: null }),
}));
