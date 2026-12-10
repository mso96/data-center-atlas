import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Globe2 } from "lucide-react";
import { GithubLink } from "@/components/layout/github-link";
import { confidenceRule, QuizView, ServiceCard } from "@/components/quiz/quiz-view";
import { loadQuizProviders, quizData, quizOwnershipRetrieved } from "@/data/quiz";
import { NO_CONTROLLER } from "@/domain/ownership";
import { categoryLabels, NO_UK_SITE, NOT_TRACED, parseIncludeLow, parseSelection, quizCategories, quizPath, resultSentence, scoreQuiz } from "@/domain/quiz";
import { ogImages, repoUrl, siteName, siteUrl } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const title = "How foreign is your internet?";
const intro = "Pick the UK online services you use and see who owns the UK data centres of the cloud providers they run on.";

/** A shared ?s= link carries its result in the description; the image is the one generic quiz card. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  const ids = parseSelection(params.s, quizData.services);
  const includeLow = parseIncludeLow(params.low);
  const result = scoreQuiz(quizData, loadQuizProviders(), ids, includeLow);
  const description = result.counted.length ? `${resultSentence(result)} ${intro}` : `${intro} Every link between a service and a provider has a public source.`;
  return {
    title, description, alternates: { canonical: "/quiz" },
    openGraph: { type: "website", siteName, locale: "en_GB", url: quizPath(ids, quizData.services, includeLow), title: `${title} | ${siteName}`, description, images: [ogImages.quiz] },
    twitter: { card: "summary_large_image", title: `${title} | ${siteName}`, description, images: [ogImages.quiz.url] },
  };
}

const formatDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function QuizPage({ searchParams }: Props) {
  const params = await searchParams;
  const providers = loadQuizProviders();
  const selected = parseSelection(params.s, quizData.services);
  const includeLow = parseIncludeLow(params.low);
  return <div className="profile-page">
    <header className="atlas-header">
      <Link className="wordmark" href="/" aria-label="Data Center Atlas home"><Globe2 size={20} strokeWidth={1.4} /><span>Data Center <strong>Atlas</strong></span></Link>
      <nav className="header-nav" aria-label="Site"><Link href="/">Map</Link><Link href="/insights">Insights</Link><Link href="/about">About &amp; sources</Link><GithubLink /></nav>
    </header>
    <main className="profile-main insights-main quiz-main">
      <p className="eyebrow quiz-eyebrow">HOW FOREIGN IS YOUR INTERNET?</p>
      <h1>Who owns the UK data centres behind your apps?</h1>
      <p className="insights-lead">{intro} The claim stops at the provider (“Netflix runs on AWS; AWS has {providers.aws.sites.length} UK sites in the Atlas”), never “your data is in this building”. Ownership uses the same Companies House tracing as <Link href="/insights/who-owns-uk-internet">Who owns the UK’s internet</Link>.</p>

      <QuizView data={quizData} providers={providers} initialSelected={selected} initialIncludeLow={includeLow} origin={siteUrl.origin} />

      <details className="methodology" id="how-it-works">
        <summary>How this works, and every source</summary>
        <div className="methodology-body">
          {quizData.method.map(line => <p key={line}>{line.replace("(sites array below)", "").replace("src/data/insights/snapshots/ownership.json through siteOwnership() in src/domain/ownership.ts", "the Atlas’s Companies House ownership snapshot")}</p>)}
          <h3>Scoring</h3>
          <p>Each service you pick counts once. Its weight is split equally across the providers it is linked to, and each provider’s share goes to the owners of its traced UK sites in the Atlas (equally per site). The percentages are shares of your counted services, so they add up to 100%.</p>
          <p>“Foreign-owned” and “UK-owned” use the ownership story’s rule: the country of the first controller outside the UK, or a UK company listed on a regulated market. The other groups are kept apart, never counted as UK or foreign: “{NO_CONTROLLER}” (the register names no one above a UK company), “Shared control”, “{NOT_TRACED}” (the provider’s Atlas sites have no matched operating company, such as Google’s) and “{NO_UK_SITE}” (Meta, TikTok and Tesco’s data centres are not in the Atlas; for Meta and TikTok the sources place them outside the UK).</p>
          <h3>Confidence</h3>
          <p>{confidenceRule}</p>
          <dl className="methodology-terms">
            {(["high", "medium", "low"] as const).map(level => <div key={level}><dt>{level === "low" ? "Lower confidence" : level === "medium" ? "Medium" : "High"}</dt><dd>{quizData.confidence[level]}</dd></div>)}
          </dl>
          <h3>Limits</h3>
          <p>Thirty popular services, not a complete list. A source that says a service “runs on AWS” does not say which region serves UK users, or whether every part of the service runs there. Several sources are years old; banks run mixed estates whose split is not public. Microsoft’s and Google’s existing UK cloud regions are not mapped in the Atlas, so a service on Azure or Google reaches few or no traced sites.</p>
          <h3>All services and sources</h3>
          {quizCategories.map(category => <div key={category} className="quiz-all">
            <p className="quiz-all-head">{categoryLabels[category]}</p>
            <div className="quiz-service-grid">
              {quizData.services.filter(service => service.category === category).map(service => <ServiceCard key={service.id} service={service} providers={providers} includeLow={false} />)}
            </div>
          </div>)}
          <p className="story-credit">Service research retrieved {formatDate(quizData.retrieved)}; ownership from Companies House (OGL v3.0) and GLEIF, read {formatDate(quizOwnershipRetrieved)}. Spotted a wrong link? <a href={`${repoUrl}/blob/main/research/services.json`} target="_blank" rel="noreferrer">The research file is on GitHub<ArrowUpRight size={11} aria-hidden="true" /></a>.</p>
        </div>
      </details>
    </main>
  </div>;
}
