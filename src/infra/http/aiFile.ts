// A file, or one part of it, that a person gives the AI to read: what a route accepts of it, and how the AI gets it. Nothing here keeps it.
import { numberIn, rawText, text } from './input'
import type { ClaudeBlock } from './aiService'

/** One part of a file: words, or a PDF or picture as it is */
export const FILE_PART = {
  text: rawText,
  file: rawText,
  mediaType: text,
  fileName: text,
  part: numberIn(1, 10_000),
  parts: numberIn(1, 10_000),
}
type FilePart = { [K in keyof typeof FILE_PART]: ReturnType<(typeof FILE_PART)[K]> }

/** The file itself where the AI can look at it, and what is known about it in words. `more`: what else its parts have in common. */
export function fileBlocks({ file, mediaType, fileName, part, parts, text: data }: FilePart, more = ''): ClaudeBlock[] {
  const source = { type: 'base64', media_type: mediaType, data: file }
  const looked: ClaudeBlock[] = []
  if (file && mediaType === 'application/pdf') looked.push({ type: 'document', source })
  else if (file && /^image\/(png|jpeg|gif|webp)$/.test(mediaType)) looked.push({ type: 'image', source })
  const which = parts && parts > 1 ? ` (part ${part} of ${parts}${more})` : ''
  const words = data ? `Data:\n"""\n${data.slice(0, 120000)}\n"""` : 'The data is in the attached file.'
  return [...looked, { type: 'text', text: `File: ${fileName || 'upload'}${which}\n\n${words}` }]
}
