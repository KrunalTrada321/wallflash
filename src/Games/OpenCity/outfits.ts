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
    name: 'Original', description: 'Dark jacket, trousers, sunglasses and chain', price: 0, swatch: '#26394a',
    shirt: [1, 1, 1, 1], pants: [0.05, 0.055, 0.051, 1], accessories: true,
  },
  track: {
    name: 'Trackwear', description: 'Scarlet track top and charcoal joggers', price: 100, swatch: '#d74339',
    shirt: [12, 0.65, 0.45, 1], pants: [0.024, 0.026, 0.032, 1], accessories: false,
  },
  workwear: {
    name: 'Dock Workwear', description: 'Amber work jacket and navy trousers', price: 150, swatch: '#e0a538',
    shirt: [14, 4.3, 0.65, 1], pants: [0.02, 0.044, 0.09, 1], accessories: false,
  },
  street: {
    name: 'Coastal Streetwear', description: 'Teal jacket, light trousers and gold accessories', price: 225, swatch: '#2cb9a2',
    shirt: [0.55, 6.6, 3.8, 1], pants: [0.47, 0.40, 0.29, 1], accessories: true,
  },
  racing: {
    name: 'Night Racer', description: 'Violet racing top and silver-gray trousers', price: 300, swatch: '#9254de',
    shirt: [6.8, 1.5, 8.8, 1], pants: [0.30, 0.32, 0.37, 1], accessories: false,
  },
} satisfies Record<string, Outfit>;

export type OutfitId = keyof typeof OUTFITS;
export const OUTFIT_IDS = Object.keys(OUTFITS) as OutfitId[];
