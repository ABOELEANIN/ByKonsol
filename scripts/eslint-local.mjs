// ESLint rules of this repository.

/** `x as unknown as T` switches the type check off. Database answers get their type in src/shared/lib/answers.ts. */
const noDoubleAssertion = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      double:
        'Use rowsOf or recordOf (src/shared/lib/answers.ts) for a database answer, or correct the type. A real exception needs a reason.',
    },
  },
  create: context => ({
    'TSAsExpression > TSAsExpression.expression[typeAnnotation.type="TSUnknownKeyword"]': node =>
      context.report({ node, messageId: 'double' }),
  }),
}

/** Switching a rule off, in ESLint or in TypeScript, says why: `eslint-disable-line some-rule -- the reason`. */
const offNeedsReason = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { reason: 'Say why this rule is off: `-- the reason` after the name of the rule.' },
  },
  create: context => ({
    Program() {
      for (const comment of context.sourceCode.getAllComments()) {
        const off = /^\s*(eslint-disable|@ts-(ignore|expect-error|nocheck))/.test(comment.value)
        if (off && !/\s--\s+\S/.test(comment.value)) context.report({ loc: comment.loc, messageId: 'reason' })
      }
    },
  }),
}

const local = { rules: { 'no-double-assertion': noDoubleAssertion, 'off-needs-reason': offNeedsReason } }
export default local
