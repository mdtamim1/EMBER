import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ember.attendance',
  appName: 'EMBER',
  webDir: 'capacitor-web',
  server: {
    url: 'https://ember-cyan-one.vercel.app',
    cleartext: false,
    allowNavigation: ['ember-cyan-one.vercel.app', 'ember-tamim-labs.vercel.app', '*.supabase.co'],
  },
  android: {
    backgroundColor: '#0A0706',
    allowMixedContent: false,
  },
};

export default config;
