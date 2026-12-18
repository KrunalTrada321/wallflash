import {StyleSheet} from 'react-native';

export const HUD_WHITE = '#fff';

export const hudControls = StyleSheet.create({
  button: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderColor: 'rgba(255, 255, 255, 0.45)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: {borderColor: HUD_WHITE, borderWidth: 2},
});
