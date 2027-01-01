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

/** Dates and times are written in the time zone of the person (ADR 0081), which only src/shared/lib/when.ts knows. */
const ownZone = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      zone: 'Write it with dayText, momentText or hourText, and read a date-and-time box with fromBox (src/shared/lib/when.ts), so that it is in the time zone of the person.',
    },
  },
  create: context => ({
    [[
      'CallExpression[callee.property.name=/^toLocale(Date|Time)String$/]',
      "CallExpression[callee.property.name='toLocaleString'][callee.object.type='NewExpression']",
      "CallExpression[callee.property.name='getTimezoneOffset']",
    ].join(',')]: node => context.report({ node, messageId: 'zone' }),
  }),
}

/** A server route that says no does it with refuse (ADR 0014), so every caller finds the reason in the same place. */
const NO_BY_HAND = [
  "CallExpression[callee.property.name='json'][arguments.0.type='ObjectExpression'] > ObjectExpression:first-child > Property[key.name='error']",
  "CallExpression[callee.property.name='json'] > ObjectExpression > Property[key.name='status'][value.value>=400]",
]
const oneRefusal = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { byHand: 'Say no with refuse (src/infra/http/refuse.ts). An exception needs a reason.' },
  },
  create: context =>
    Object.fromEntries(NO_BY_HAND.map(at => [at, node => context.report({ node, messageId: 'byHand' })])),
}

/** A table row that opens something on a click also opens it with the keyboard (WCAG 2.1.1). */
const rowKeys = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { keys: 'Use {...pressRow(...)} (src/shared/ui/press.ts), so the row also opens with the keyboard.' },
  },
  create: context => ({
    "JSXOpeningElement[name.name='tr'] > JSXAttribute[name.name='onClick']": node =>
      context.report({ node, messageId: 'keys' }),
  }),
}

/** A screen that saves something looks at the answer: a refused save that nobody is told about is lost work. */
const FROM_DATA = /(^|\/)data\//
const answerRead = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      lost: 'Look at the answer (whyNot in src/shared/lib/answers.ts) and tell the person. An exception needs a reason.',
    },
  },
  create: context => {
    const saves = new Set()
    return {
      ImportDeclaration: node => {
        if (FROM_DATA.test(node.source.value)) for (const s of node.specifiers) saves.add(s.local.name)
      },
      'ExpressionStatement > AwaitExpression > CallExpression': node => {
        if (saves.has(node.callee.name)) context.report({ node, messageId: 'lost' })
      },
    }
  },
}

/** The page is read from right to left in Arabic: a style says start and end, not left and right (ADR 0018). */
const SIDES = [
  'Property[key.name=/^(margin|padding|border)(Left|Right)(Color|Width|Style)?$/]',
  'Property[key.name=/^border(Top|Bottom)(Left|Right)Radius$/]',
  "Property[key.name='textAlign'] Literal[value=/^(left|right)$/]",
  'Property[key.name=/^(margin|padding)$/] Literal[value=/^(\\S+) (\\S+) \\S+ (?!\\2$)\\S+$/]:not([value=/[(]/])',
  "JSXAttribute[name.name='style'] Property[key.name=/^(left|right)$/][value.type=/^(Literal|UnaryExpression)$/][value.value!='50%']",
]
const startAndEnd = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      side: 'Say start and end instead of left and right (marginInlineStart, insetInlineEnd, textAlign: start, paddingInline), so it turns in Arabic. An exception needs a reason.',
    },
  },
  create: context => Object.fromEntries(SIDES.map(at => [at, node => context.report({ node, messageId: 'side' })])),
}

/** A page is named by its folder, and its address is its place in the side menu (ADR 0120): what Next.js offers knows only folders. */
const ownAddress = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      nav: 'Take Link, useRouter and usePathname from @/shared/lib/nav and redirect from @/infra/http/open: they know the address that a page has in the side menu.',
      plain: 'Use Link from @/shared/lib/nav: it knows the address that the page has in the side menu.',
    },
  },
  create: context => ({
    [[
      "ImportDeclaration[source.value='next/link']",
      "ImportDeclaration[source.value='next/navigation'] > ImportSpecifier[imported.name=/^(useRouter|usePathname|redirect|permanentRedirect)$/]",
    ].join(',')]: node => context.report({ node, messageId: 'nav' }),
    [[
      "JSXOpeningElement[name.name='a'] > JSXAttribute[name.name='href'][value.value=/^\\x2F(?!(login|api)?([\\x2F?#]|$))/]",
      "JSXOpeningElement[name.name='a'] > JSXAttribute[name.name='href'] > JSXExpressionContainer > TemplateLiteral[quasis.0.value.raw=/^\\x2F(?!api)/]",
    ].join(',')]: node => context.report({ node, messageId: 'plain' }),
  }),
}

/** @type {import('eslint').ESLint.Plugin} */
const local = {
  rules: {
    'no-double-assertion': noDoubleAssertion,
    'off-needs-reason': offNeedsReason,
    'checked-input': checkedInput,
    'one-refusal': oneRefusal,
    'row-keys': rowKeys,
    'answer-read': answerRead,
    'start-and-end': startAndEnd,
    'own-zone': ownZone,
    'own-address': ownAddress,
  },
}
export default local
