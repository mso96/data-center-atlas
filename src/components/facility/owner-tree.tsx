import { ArrowUpRight, Network } from "lucide-react";
import { ownerTreeSummary, topLabel, type OwnerNode, type OwnerTree } from "@/domain/owner-tree";
import { OwnerTreeShare } from "./owner-tree-share";

function NodeCard({ node }: { node: OwnerNode }) {
  const label = topLabel(node);
  const meta = [node.country, node.companyNumber ? `Company no. ${node.companyNumber}` : null].filter(Boolean).join(" · ");
  return <div className={`owner-node owner-node-${node.kind}${node.controllers.length || node.seeAbove ? "" : " owner-node-top"}`}>
    <div className="owner-node-head">
      <strong>{node.url ? <a href={node.url} target="_blank" rel="noreferrer">{node.name}<ArrowUpRight size={12} aria-hidden="true" /></a> : node.name}</strong>
      {label && <span className="owner-badge">{label}</span>}
    </div>
    {meta && <p className="owner-node-meta">{meta}</p>}
    {node.notes.map(note => <p key={note} className="owner-node-note">{note}</p>)}
  </div>;
}

function Controllers({ node }: { node: OwnerNode }) {
  if (!node.controllers.length) return null;
  const shared = node.controllers.length > 1;
  return <>
    {shared && <p className="owner-shared">Shared control · {node.controllers.length} controllers</p>}
    <ol className={shared ? "owner-branches" : "owner-chain"}>
      {node.controllers.map((controller, index) => <li key={`${controller.companyNumber ?? controller.name}-${index}`}>
        <p className="owner-link">Controlled by{controller.control.length ? <span>{controller.control.join(" · ")}</span> : null}</p>
        <NodeCard node={controller} />
        <Controllers node={controller} />
      </li>)}
    </ol>
  </>;
}

/** The ownership tree section on a site page: operating company first, then each controller up to the owner(s). */
export function OwnerTreeSection({ tree, shareUrl, siteName, retrieved, basis }: { tree: OwnerTree | null; shareUrl: string; siteName: string; retrieved: string; basis?: "named" | "name" }) {
  if (!tree) return <section className="owner-tree" id="ownership" aria-labelledby="ownership-heading">
    <div className="owner-tree-head"><h2 id="ownership-heading"><Network size={16} aria-hidden="true" />Ownership</h2></div>
    <p className="profile-note">This site has not been matched to a company on the Companies House register yet, so no ownership tree is shown.</p>
  </section>;
  const summary = ownerTreeSummary(tree);
  return <section className="owner-tree" id="ownership" aria-labelledby="ownership-heading">
    <div className="owner-tree-head">
      <h2 id="ownership-heading"><Network size={16} aria-hidden="true" />Ownership</h2>
      <OwnerTreeShare url={shareUrl} text={`Who owns ${siteName}? ${summary}. Traced through the Companies House register.`} />
    </div>
    <p className="owner-tree-summary">{tree.tops.length > 1 ? "Owners" : "Owner"}: {summary}.</p>
    <p className="profile-note">From the operating company up the Companies House register of persons with significant control (PSC), one controller at a time, to where the register stops.{basis === "name" ? " The operating company was matched to this site by the operator's name." : ""}</p>
    <ol className="owner-chain owner-chain-root"><li><p className="owner-link owner-link-start">Operating company</p><NodeCard node={tree.root} /><Controllers node={tree.root} /></li></ol>
    <p className="profile-note">Companies House PSC register, read {retrieved} (Open Government Licence v3.0); GLEIF where marked. A company registered outside the UK is the last link the UK register shows. Individuals are never named here.</p>
  </section>;
}
