'use client'
import { FooterPart } from './letterhead/FooterPart'
import { HeaderPart } from './letterhead/HeaderPart'
import { StampPart } from './letterhead/StampPart'
import type { DsModel } from './useDocSettings'

export default function DsLetterhead({ m }: { m: DsModel }) {
  return (
    <>
      <HeaderPart m={m} />
      <FooterPart m={m} />
      <StampPart m={m} />
    </>
  )
}
