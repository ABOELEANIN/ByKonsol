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

const local = { rules: { 'no-double-assertion': noDoubleAssertion } }
export default local
