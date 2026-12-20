import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { nanoid } from 'nanoid';
import type { StudioCard } from '../data/cards/types';

interface CardLibraryState {
  cards: StudioCard[];
  loadCards: (cards: StudioCard[]) => void;
  upsertCard: (card: StudioCard) => void;
  deleteCard: (id: string) => void;
  deleteCards: (ids: string[]) => void;
  duplicateCard: (id: string, copySuffix?: string) => StudioCard | null;
  setCardPrintQty: (id: string, qty: number) => void;
  importCards: (cards: StudioCard[]) => void;
}

export const useCardLibraryStore = create<CardLibraryState>()(
  immer((set, get) => ({
    cards: [],

    loadCards: (cards) =>
      set((state) => {
        state.cards = cards;
      }),

    upsertCard: (card) =>
      set((state) => {
        const stamped: StudioCard = { ...card, updatedAt: Date.now() };
        const idx = state.cards.findIndex((c) => c.id === stamped.id);
        if (idx >= 0) {
          state.cards[idx] = stamped;
        } else {
          state.cards.unshift(stamped);
        }
      }),

    deleteCard: (id) =>
      set((state) => {
        state.cards = state.cards.filter((c) => c.id !== id);
      }),

    deleteCards: (ids) =>
      set((state) => {
        const drop = new Set(ids);
        state.cards = state.cards.filter((c) => !drop.has(c.id));
      }),

    duplicateCard: (id, copySuffix = '(copy)') => {
      const original = get().cards.find((c) => c.id === id);
      if (!original) return null;
      const now = Date.now();
      const copy: StudioCard = {
        ...(JSON.parse(JSON.stringify(original)) as StudioCard),
        id: nanoid(),
        name: `${original.name} ${copySuffix}`,
        createdAt: now,
        updatedAt: now,
      };
      set((state) => {
        const idx = state.cards.findIndex((c) => c.id === id);
        if (idx >= 0) state.cards.splice(idx + 1, 0, copy);
        else state.cards.unshift(copy);
      });
      return copy;
    },

    setCardPrintQty: (id, qty) =>
      set((state) => {
        const card = state.cards.find((c) => c.id === id);
        if (!card) return;
        card.printQty = Math.max(1, Math.min(99, Math.round(qty || 1)));
      }),

    importCards: (cards) =>
      set((state) => {
        state.cards = [...cards, ...state.cards];
      }),
  })),
);
