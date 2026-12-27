# Contributing

Open an issue before a large change: what you need, and why it belongs here.

- **Any archive.** Nothing about one show or one deployment goes in the code: the
  name and the tagline come from the workspace, the rest from settings, and what is not set is not shown.
- **What the site knows comes from
  [promythium](https://github.com/fuscoantonio/promythium)'s public API.** It
  keeps no data of its own.
- `npm run build && npm test` before a pull request
  ([what they need](README.md#tests)). See a new check fail against the bug it
  describes before you trust it.
- A pull request is squashed into one commit, `(#n) section: description`,
  where `n` is its issue.

This repository starts in December 2026. Until then the code lived in one that is
not public, and an issue number in a comment (#824, #1318) refers to it.
