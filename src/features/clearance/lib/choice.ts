// Which customs files the list shows.
import { ofExport } from '@/features/customs/names'
import type { Listed } from './files'

export const NO_CHOICE = { way: '', procedure: '', scenario: '' }
export type Choice = typeof NO_CHOICE
const wayOf = (flow: string) => (flow === 'FOU' || flow === 'LOU' ? 'EXPORT' : 'IMPORT')
export const chosen = (files: Listed[], only: Choice) =>
  files.filter(f => (!only.way || only.way === wayOf(f.flow)) && ofExport(f, only))
