import { loadBuiltinDict } from './dict'
import { buildDict, setLanguage, translateText } from './lookup'
import { isLocale } from './messages'
import { screenLanguage } from './shown'

const held = new Map<string, ReturnType<typeof buildDict>>()

/** Says the texts of the app in one language, for what does not stand on a screen: files, messages to a phone. */
export async function speaker(language: string | null | undefined): Promise<(text: string) => string> {
  if (!isLocale(language) || language === 'en') return text => text
  const words = held.get(language) ?? buildDict(language, await loadBuiltinDict(language))
  held.set(language, words)
  return text => {
    setLanguage(language)
    return text
      .split('\n')
      .map(line => translateText(words, line))
      .join('\n')
  }
}

/** The same in the language of the screen; English where there is none */
export const screenSpeaker = () => speaker(typeof document === 'undefined' ? 'en' : screenLanguage(document.cookie))
