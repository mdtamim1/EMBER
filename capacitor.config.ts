import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ember.attendance',
  appName: 'Oida Oiday',
  webDir: 'capacitor-web',
  server: {
    url: 'https://ember-cyan-one.vercel.app/staff',
    cleartext: false,
    errorPath: 'index.html',
    allowNavigation: ['ember-cyan-one.vercel.app', 'ember-tamim-labs.vercel.app', '*.supabase.co'],
  },
  android: {
    backgroundColor: '#0A0706',
    allowMixedContent: false,
    appendUserAgent: 'EMBERAndroidApp/1.0',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      style: 'DARK',
      hidden: false,
      initialViewportFitValueHint: 'cover',
    },
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      launchFadeOutDuration: 280,
      backgroundColor: '#0A0706',
      androidSplashResourceName: 'splash',
      showSpinner: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_ember',
      iconColor: '#FF6A1A',
      sound: 'ember_alarm.wav',
    },
  },
};

export default config;
