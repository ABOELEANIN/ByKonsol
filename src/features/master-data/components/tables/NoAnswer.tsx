import { Btn, C, exo } from '@/shared/ui/kit'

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
