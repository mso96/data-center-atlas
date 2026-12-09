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

## No code? Use a form

You don't need Git or a local setup to fix the data. With a free GitHub account, fill in
one of the issue forms and a maintainer will apply the change:

- [**Report a data error**](https://github.com/mso96/data-center-atlas/issues/new?template=report-data-error.yml):
  a wrong name, operator, address, status or map location. The **Report an error** link on
  each facility page opens this form with the site already filled in.
- [**Add a data center**](https://github.com/mso96/data-center-atlas/issues/new?template=add-data-center.yml):
  a missing UK site. Also linked as **Add a data center** at the bottom of the map panel.

Both forms ask for an official source URL. Each report is checked against that source
before anything changes on the map; reports without one are closed.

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
[About page](https://datacenteratlas.sefaoruc.com/about) for how corrections are
checked.
