import { Btn, C, Empty, exo } from '@/shared/ui/kit'

/** Says why there is no answer and asks again */
export const NoAnswer = ({ why, again }: { why: string; again: () => void }) =>
  why ? (
    <div role="alert" style={{ padding: 16, fontFamily: exo, fontSize: 13, color: C.sec }}>
      {why}{' '}
      <Btn small variant="ghost" onClick={again}>
        TRY AGAIN
      </Btn>
    </div>
  ) : null

/** In the place of something that is not there yet: it is being read, or why it could not be read */
export const Waiting = ({ why, again }: { why: string; again: () => void }) =>
  why ? <NoAnswer why={why} again={again} /> : <Empty>LOADING…</Empty>
