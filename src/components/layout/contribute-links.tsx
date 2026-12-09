import { Flag, Plus } from "lucide-react";
import { addSiteUrl, reportErrorUrl } from "@/lib/contribute";

/** Subtle link to the "Report a data error" issue form, prefilled for one facility. */
export function ReportErrorLink({ facility }: { facility: { id: string; name: string; detailPath?: string | null } }) {
  return <a className="contribute-link" href={reportErrorUrl(facility)} target="_blank" rel="noopener noreferrer">
    <Flag size={12} aria-hidden="true" />Report an error
  </a>;
}

/** Link to the "Add a data center" issue form. */
export function AddSiteLink() {
  return <a className="contribute-link" href={addSiteUrl} target="_blank" rel="noopener noreferrer">
    <Plus size={12} aria-hidden="true" />Add a data center
  </a>;
}
