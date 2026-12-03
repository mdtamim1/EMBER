import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'EMBER Attendance & Shift Command',
    short_name: 'EMBER',
    description:
      'Face-recognition staff attendance, shift handover approval, and duty swap system.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0A0706',
    theme_color: '#FF6A1A',
    categories: ['business', 'productivity'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
