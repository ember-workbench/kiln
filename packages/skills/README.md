# @kiln/skills

Installs the Kiln skill for coding agents.

```bash
node packages/skills/dist/cli.js   # from a Kiln checkout, after `pnpm build`
```

The package is private: Kiln publishes no npm package now. When it publishes, the command is
`npx kiln-skills`.

It writes this file into `.claude/` of the current folder:

| File                   | What it is                                                                                                                                                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `skills/kiln/SKILL.md` | How to review a stack in Kiln, how to name a pull request so that Kiln links it to the plan, the `links.json` contract, the gap marks, and the rules to change Kiln. |

Run the command again after an upgrade to get the new text. `--dry-run` lists what it writes.

Guide: **https://ember-workbench.dev/kiln/guide/** · MIT
