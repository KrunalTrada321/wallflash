import type {ImageSourcePropType} from 'react-native';
import type {CatalogVehicleId} from './campaign';
import type {OutfitId} from './outfits';

export const VEHICLE_PREVIEWS: Record<CatalogVehicleId, ImageSourcePropType> = {
  ferrari: require('../../assets/game/open-city/shop/ferrari.png'),
  touring: require('../../assets/game/open-city/shop/touring.png'),
  pickup: require('../../assets/game/open-city/shop/pickup.png'),
  apex: require('../../assets/game/open-city/shop/apex.png'),
  superbike: require('../../assets/game/open-city/shop/superbike.png'),
  apexBike: require('../../assets/game/open-city/shop/apexBike.png'),
  cometBike: require('../../assets/game/open-city/shop/cometBike.png'),
  boat: require('../../assets/game/open-city/shop/boat.png'),
  helicopter: require('../../assets/game/open-city/shop/helicopter.png'),
};

export const OUTFIT_PREVIEWS: Record<OutfitId, ImageSourcePropType> = {
  original: require('../../assets/game/open-city/shop/original.png'),
  track: require('../../assets/game/open-city/shop/track.png'),
  workwear: require('../../assets/game/open-city/shop/workwear.png'),
  street: require('../../assets/game/open-city/shop/street.png'),
  racing: require('../../assets/game/open-city/shop/racing.png'),
};
