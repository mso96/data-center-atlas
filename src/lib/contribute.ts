import { repoUrl, siteUrl } from "@/lib/site";

/** GitHub issue forms in .github/ISSUE_TEMPLATE. Field keys must match each form's `id:` values. */
export const issueForms = {
  reportError: "report-data-error.yml",
  addSite: "add-data-center.yml",
} as const;
export type IssueForm = (typeof issueForms)[keyof typeof issueForms];

/**
 * A "new issue" link that opens an issue form with fields prefilled via query parameters.
 * Empty values are dropped; every key and value is percent-encoded.
 */
export function issueFormUrl(template: IssueForm, fields: Record<string, string | null | undefined> = {}): string {
  const params = [["template", template], ...Object.entries(fields)]
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].trim() !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value.trim())}`);
  return `${repoUrl}/issues/new?${params.join("&")}`;
}

/** "Report an error" link for one facility: prefilled with its id, name and atlas page URL. */
export function reportErrorUrl(facility: { id: string; name: string; detailPath?: string | null }, origin: URL | string = siteUrl): string {
  const name = facility.name.replace(/^Demo — /, "");
  return issueFormUrl(issueForms.reportError, {
    title: `[Data error]: ${name}`,
    site_id: facility.id,
    site_name: name,
    page_url: facility.detailPath ? new URL(facility.detailPath, origin).href : null,
  });
}

/** "Add a data center" link: the blank add-a-site form. */
export const addSiteUrl = issueFormUrl(issueForms.addSite);
