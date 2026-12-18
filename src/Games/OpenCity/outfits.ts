import type {Float4} from 'react-native-filament';

type Outfit = {
  name: string;
  description: string;
  price: number;
  swatch: string;
  shirt: Float4;
  pants: Float4;
  accessories: boolean;
};

export const OUTFITS = {
  original: {
    name: 'Marina Signature', description: 'Navy jacket, charcoal trousers, charcoal trainers and framed sunglasses', price: 0, swatch: '#26394a',
    shirt: [1, 1, 1, 1], pants: [1, 1, 1, 1], accessories: true,
  },
  track: {
    name: 'Trackwear', description: 'Scarlet track top and charcoal joggers', price: 100, swatch: '#d74339',
    shirt: [5.4, 0.34, 0.22, 1], pants: [0.27, 0.28, 0.36, 1], accessories: false,
  },
  workwear: {
    name: 'Dock Workwear', description: 'Amber work jacket and navy trousers', price: 150, swatch: '#e0a538',
    shirt: [7.2, 2.3, 0.35, 1], pants: [0.23, 0.54, 1.14, 1], accessories: false,
  },
  street: {
    name: 'Coastal Streetwear', description: 'Teal jacket, light trousers and gold accessories', price: 225, swatch: '#2cb9a2',
    shirt: [0.55, 3.1, 1.7, 1], pants: [4.6, 4.3, 3.7, 1], accessories: true,
  },
  racing: {
    name: 'Night Racer', description: 'Violet racing top and silver-gray trousers', price: 300, swatch: '#9254de',
    shirt: [4.4, 0.9, 4.2, 1], pants: [2.8, 3.1, 4.15, 1], accessories: false,
  },
} satisfies Record<string, Outfit>;

export type OutfitId = keyof typeof OUTFITS;
export const OUTFIT_IDS = Object.keys(OUTFITS) as OutfitId[];
