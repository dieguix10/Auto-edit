import * as SplashScreen from 'expo-splash-screen';

/** Retira la pantalla de arranque del sistema. */
export function hideSplash() {
  void SplashScreen.hideAsync();
}
