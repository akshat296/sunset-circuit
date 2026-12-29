import type { CapacitorConfig } from '@capacitor/cli'

/** The Android app: it shows what `yarn build` puts into dist/. */
const config: CapacitorConfig = {
  // Free to change until the app is in a store. It is also in android/app/build.gradle, see the README.
  appId: 'app.sunsetcircuit.race',
  appName: 'Sunset Circuit',
  webDir: 'dist',
  backgroundColor: '#1b1230',
  plugins: {
    SystemBars: {
      hidden: true,
      // The page keeps clear of the camera hole by itself, with env(safe-area-inset-left) and so on.
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
    },
  },
}
export default config
