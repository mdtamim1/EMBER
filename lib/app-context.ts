export const EMBER_ANDROID_UA_TOKEN = 'EMBERAndroidApp';

export function isAndroidAppUserAgent(userAgent: string | null | undefined): boolean {
  return typeof userAgent === 'string' && userAgent.includes(EMBER_ANDROID_UA_TOKEN);
}
