/** UK companies whose voting shares are admitted to trading on a UK regulated market (the Main Market of the
 * London Stock Exchange). The PSC rules do not apply to them (Companies Act 2006, s.790B(1)(a)); their large
 * shareholders are disclosed under the FCA's Disclosure Guidance and Transparency Rules, chapter 5, instead.
 * So the PSC register shows no controller for them, and a chain that stops at one of them has reached the top.
 *
 * Keyed by Companies House company number. Only companies at the top of a traced chain are listed, and each
 * entry was checked against a public source on 9 December 2026. Add one only with such a source. */
export interface ListedUkCompany {
  /** Name as the company writes it. */
  name: string;
  /** Market the ordinary shares are admitted to. */
  market: "London Stock Exchange, Main Market";
  ticker: string;
  isin: string;
  /** Public pages that say the shares are admitted to that market, and what they say. */
  sources: { url: string; quote: string }[];
  register: string;
}

/** The statutory exemption, for the methodology note. */
export const PSC_EXEMPTION_URL = "https://www.legislation.gov.uk/ukpga/2006/46/section/790B";

const register = (number: string) => `https://find-and-update.company-information.service.gov.uk/company/${number}`;

export const LISTED_UK_COMPANIES: Readonly<Record<string, ListedUkCompany>> = {
  "00048839": {
    name: "Barclays PLC", market: "London Stock Exchange, Main Market", ticker: "BARC", isin: "GB0031348658",
    sources: [{ url: "https://www.sec.gov/Archives/edgar/data/312069/000165495426010235/a3641f.htm", quote: "Regulated market on which the shares have been admitted to trading: Main Market for listed securities of the London Stock Exchange (Admission to Trading, 2 November 2026)" }],
    register: register("00048839"),
  },
  "01417162": {
    name: "Legal & General Group Plc", market: "London Stock Exchange, Main Market", ticker: "LGEN", isin: "GB0005603997",
    sources: [{ url: "https://6ix.com/news/admission-to-trading-178", quote: "London Stock Exchange – Main Market; Ordinary shares of £0.025 each, with voting rights attached; GB0005603997 (the company's Admission to Trading announcement of 1 December 2026, as republished)" }],
    register: register("01417162"),
  },
  "01833679": {
    name: "Vodafone Group Plc", market: "London Stock Exchange, Main Market", ticker: "VOD", isin: "GB00BH4HKS39",
    sources: [{ url: "https://www.sec.gov/Archives/edgar/data/839923/000119312526235425/d143190dex27.htm", quote: "The Company's ordinary shares … are listed on the premium segment of the main market of the London Stock Exchange plc (Form 20-F exhibit 2.7, as of 31 March 2026)" }],
    register: register("01833679"),
  },
  SC045551: {
    name: "NatWest Group plc", market: "London Stock Exchange, Main Market", ticker: "NWG", isin: "GB00BM8PJY71",
    sources: [
      { url: "https://investors.natwestgroup.com/shareholder-centre/shareholder-faqs", quote: "Our ordinary shares primary listing is on the London Stock Exchange. Our ticker is \"NWG\" and the ISIN identifier is GB00BM8PJY71." },
      { url: "https://www.sec.gov/Archives/edgar/data/844150/000165495421002120/natwestgroupplc-febbatch2.htm", quote: "… for admission to trading on the main market of the London Stock Exchange, respectively (block listing, 24 February 2021)" },
    ],
    register: register("SC045551"),
  },
  SC095000: {
    name: "Lloyds Banking Group plc", market: "London Stock Exchange, Main Market", ticker: "LLOY", isin: "GB0008706128",
    sources: [{ url: "https://www.sec.gov/Archives/edgar/data/1160106/000165495426010273/a4630f.htm", quote: "admission to trading on the Main Market of the London Stock Exchange under the Company's existing block admissions (1 December 2026)" }],
    register: register("SC095000"),
  },
};
