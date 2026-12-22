# Open items

## Decisions

- [ ] D1 Keep the shadcn MCP server config (.mcp.json, commits d0a33f5 and e039fcb)? It was added on my reading of the pasted shadcn MCP docs page; it can only be dropped before the squash-merge.
- [ ] D2 Which shadcn component is the routines' exercise picker (select, combobox, command), and is the note field a textarea? Neither was added; each is one `npx shadcn add` away.

## Findings

- [ ] F1 🟡 `src/components/ui/field.tsx:164` FieldSeparator's label uses bg-background, so on a dialog or popover surface it shows a darker patch; pass a bg-popover class at the call site or edit the generated file.
- [ ] F2 🟡 `scripts/tokenRules.mjs:44` `tokens` is optional in violations() only so tests can omit it; production always passes it. Make it required or drop the test.
- [ ] F3 🟡 `scripts/lintTokens.test.ts:4` Three near-identical helpers map violations to rule names (rules, generated, found); fold into one.
- [ ] F4 🟡 `src/components/Metronome.tsx:22` Comment says 'accent border' for the musical accent; ambiguous now that accent is also shadcn's color name. Reword to 'brand border when accented'.
- [ ] F5 🟡 `src/styles/theme.css:60` shadcn's dark: variants follow the .dark class on <html>, not the tokens; a second theme made by overriding tokens must also drop the class.
