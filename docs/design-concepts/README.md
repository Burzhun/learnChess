# Chess Coach design concepts

Three visual proposals generated with the built-in imagegen tool on 2026-11-25 for the user's choice. These are raster UI mockups; no application implementation was changed.

**Selection:** the user subsequently chose the second option, B / Night Analyst, and requested dark mode. That design now guides the real application layout and theme tokens; the raster mockups remain the original references. Implementation verification is recorded in [the verification log](../verification.md).

| Option            | Preview                           | Direction                                                                                                     |
| ----------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| A — Quiet Studio  | [Open image](a-quiet-studio.png)  | Light, sage and ivory; spacious layout with coaching on the right.                                            |
| B — Night Analyst | [Open image](b-night-analyst.png) | Graphite and cobalt; compact navigation rail, warm board, central continuation/history column.                |
| C — Clubhouse     | [Open image](c-clubhouse.png)     | Warm ivory, navy and amber; notation on the left, central main board, continuation and coaching on the right. |

All proposals retain a dominant main board, a smaller optional continuation board, nearby icon-and-text controls, a vertical scrolling move list and Play from here. Labels and board content illustrate the design rather than reporting a new engine analysis. Detailed spacing, responsive behavior and exact widget states will be implemented and tested after a direction is chosen.

B includes a targeted imagegen edit removing a duplicated continuation board from the first draft. The file linked here is the corrected two-board version.

The complete [prompt set](prompts.md) includes each original brief and the targeted B edit prompt. The images can be combined by choosing, for example, C's layout with B's colors.
