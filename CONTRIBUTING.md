# Contributing to Data Center Atlas

PRs welcome. Data Center Atlas is a map of the United Kingdom's data centres, built from
official sources: every site's name, operator and street address is checked against the
operator's own website or a UK government record (Environment Agency permits, council
planning portals). The site also has short stories and charts about UK data-centre power,
built from published government and network-operator figures.

## Good first contributions

- **Fix a facility's data.** A wrong address, operator, status or name. Include a link to
  the official source that shows the correct value.
- **Add a missing UK site.** It needs a published street address from the operator or a UK
  government record. Sites from industry directories alone are not added.
- **Improve a story or chart.** Clearer wording, a better chart, or a newer edition of a
  published dataset (with its source and licence).
- **Bug fixes.** Layout, accessibility, mobile, map or search issues.

## Every data change needs an official source

The atlas only shows what an official source confirms. In your pull request, link the
operator's page or PDF, the planning application, or the permit record for each change.
Changes without a source can't be merged. Corrections to the UK list go through
[`research/uk-curation.json`](research/uk-curation.json) and are applied with
`npm run curate`; the review log is
[`research/uk-audit-2026-12.csv`](research/uk-audit-2026-12.csv).

## Run it locally

Requires Node 22.13 or newer.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. A clean checkout runs on demo data. Before opening a pull
request, run:

```sh
npm run validate
```

That runs lint, type checking, tests and the production build.

## Open a pull request

Fork the repository, make your change on a branch, and open a pull request against `main`.
Say what you changed and why, and link the sources. Small, focused pull requests are easiest
to review.

Not sure about something? Open an issue first, or see the
[About page](https://data-center-atlas.sefa9620.workers.dev/about) for how corrections are
checked.
