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

/** A server route takes what callers send only through src/infra/http/input.ts (ADR 0012). */
const RAW_INPUT = [
  'ImportSpecifier[imported.name=/^(jsonBody|textBody|asSent)$/]',
  "MemberExpression[property.name='searchParams']",
  'CallExpression[callee.object.name=/^(req|request)$/][callee.property.name=/^(json|text|formData|blob|arrayBuffer)$/]',
  "CallExpression[callee.object.property.name='cookies'][callee.property.name='get']:not(CallExpression[callee.name='readCookie'] *)",
]
const checkedInput = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      raw: 'Read input with readBody, readQuery or readCookie (src/infra/http/input.ts), so every field is checked. An exception needs a reason.',
    },
  },
  create: context => Object.fromEntries(RAW_INPUT.map(at => [at, node => context.report({ node, messageId: 'raw' })])),
}

/** @type {import('eslint').ESLint.Plugin} */
const local = {
  rules: {
    'no-double-assertion': noDoubleAssertion,
    'off-needs-reason': offNeedsReason,
    'checked-input': checkedInput,
  },
}
export default local
