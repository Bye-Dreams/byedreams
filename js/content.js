// ─────────────────────────────────────────────────────────────────────────────
//  Everything the site says lives here. Edit freely — the 3D scene and the
//  list view both render from these objects. `null` links are hidden.
// ─────────────────────────────────────────────────────────────────────────────

export const site = {
  name: 'Jester Yang',
  shortName: 'Jester',
  monogram: 'JY',
  tagline: 'Quant research · Software · Painting',
  role: 'CFM at the University of Waterloo',   // owner 2026-11-23: "put CFM at University of Waterloo"
  intro: 'I build research infrastructure for markets, and I paint quiet places.',
  showDraftNotes: true, // false hides every note marked draft (see notes below)
  back: 'Back to the cove', // v11: the shared way home, lower left in Contact, Experience and Notes (js/ui/world-back.js)
  defaultTimeOfDay: 'golden', // 'golden' | 'blue' | 'dawn' | 'auto' (auto follows the visitor's local clock)
  // v11: which main cove the desktop site shows: 'painted' (the new cove after the owner's reference 36,
  // js/world/painted/) or 'classic' (the v1–v10 limestone cove, kept whole as the backup). ?cove=classic |
  // ?cove=painted overrides it for one visit. No visible toggle. (index.html's boot script mirrors this
  // default as COVE_DEFAULT for the loading poster: keep the two the same.)
  // owner 2026-12-03 ("This Way Home", docs/BRIEF_SHORE.md): the shore under the bridge is home; the classic 3D
  // cove stays whole as the backup (?cove=classic, also ?cove=painted|plate)
  cove: 'shore',
  links: {
    email: 'j683yang@uwaterloo.ca',
    github: 'https://github.com/Bye-Dreams',              // owner 2026-12-03
    linkedin: 'https://www.linkedin.com/in/jester-yang/',  // owner 2026-12-03
    instagram: 'https://www.instagram.com/bye_dreams/',
    resume: 'assets/resume/Jester_Yang_Resume_Software.pdf', // primary résumé (note: the PDFs include your phone number)
    resumes: [
      // desktop: false = the phone page only (owner 2026-11-22, Part O: the desktop site gives out only the Quant
      // research résumé; the header's Résumé opens it directly in a new tab). The phone page is unchanged.
      { label: 'Résumé — Software', href: 'assets/resume/Jester_Yang_Resume_Software.pdf', desktop: false },
      { label: 'Résumé — Quant research', href: 'assets/resume/Jester_Yang_Resume.pdf' },   // (2026-12-02: the Quant PDF, titled Jester_Yang_Resume)
    ],
  },
};

// Order = navigation order. (Things in the scene also open a section: the telescope → Experience, the
// sketchbook → Notes (js/world/props.js), and the middle of the sea horizon → Contact
// (js/interaction/interaction.js). Art opens from the header. The campfire opens nothing:
// there is no About section since v10.)
// `desktop: 'notes'` (owner 2026-11-22: "no more project section, that will be just our Notes section"): on
// the desktop site the section is not a section of its own; its projects are read as notes in Notes
// (projectNotes below) and #projects… addresses land there. The phone page keeps it as it was.
export const sections = [
  { id: 'experience', title: 'Experience', blurb: 'Where I’ve worked' },
  { id: 'projects', title: 'Projects', blurb: 'Things I’ve built', desktop: 'notes' },
  { id: 'art', title: 'Art', blurb: 'Paintings, as Bye Dreams' },
  { id: 'notes', title: 'Notes', blurb: 'Writing & notes' },
  { id: 'contact', title: 'Contact', blurb: 'Say hello' },
  // (2026-12-03, owner's Music brief: a rooftop balcony with a record player; the desktop only: "we do not consider
  //  mobile version of any of these for now". page: false keeps it out of the phone page and the Overview)
  { id: 'music', title: 'Music', blurb: 'What I’m listening to', page: false },
];

// Experience. Whether a role is upcoming, current or past is derived from start / end and today's
// date by the UI — never typed in here. Role titles and organisations follow the Quant Research
// résumé (assets/resume/Jester_Yang_Resume_Quant.pdf), the owner's source of truth for the names (v9);
// its 'Incoming' before the Link Logistics title is a status, which the UI derives from the dates.
export const experience = [
  {
    org: 'Link Logistics (Blackstone)',
    role: 'Product Engineering Intern',
    location: 'New York City, USA',
    start: 'Jan 2027', end: 'Apr 2027',
    bullets: [
      'Joining a real-estate investment firm to build its AI investment-intelligence platform and ML predictive models.',
    ],
    tags: ['AI platform', 'ML'],
  },
  {
    org: 'BMO Capital Markets',
    role: 'Global Markets Quantitative Research Intern',   // the QR résumé's title (v9; the SWE résumé: '… Developer and Research Intern')
    location: 'Toronto, Canada',
    start: 'Jan 2026', end: 'Apr 2026',
    // v11 detail fields (Experience's preview / details), from the Quant résumé's wording:
    // summary = the one-line description; contributions = the role's résumé bullets; tech = only what the résumé names
    summary: 'A four-month internship researching equities and ETFs and building quantitative research infrastructure.',
    contributions: [
      'Implemented alternative academic trade-classification algorithms and benchmarked them against Lee–Ready on ETF tick data to improve buy/sell flow inference for microstructure research.',
      'Contributed to research on the tactical role of commodities in multi-asset portfolios, building dynamic correlation frameworks (DCC-GARCH) across asset types to inform ETF-based factor tilts and allocation strategies.',
      'Centralized broker-vote results with Python and LLM structured extraction, cutting manual review time by 80%+.',
    ],
    tech: ['Python', 'Cython', 'OneTick', 'kdb+'],
    bullets: [
      'Researched equities and ETFs and built quantitative research infrastructure over a four-month internship.',
      'Implemented alternative academic trade-classification algorithms and benchmarked them against Lee–Ready on ETF tick data to improve buy/sell flow inference for microstructure research.',
      'Contributed to research on the tactical role of commodities in multi-asset portfolios, building dynamic correlation frameworks (DCC-GARCH) across asset types to inform ETF-based factor tilts and allocation strategies.',
      'Centralized broker-vote results with Python and LLM structured extraction, cutting manual review time by 80%+.',
    ],
    highlights: [
      {
        title: 'ETF-of-ETFs flows & microstructure',
        bullets: [
          'Built a Python ETF-of-ETFs DAG resolver that removes duplicated constituent flows, improving accuracy by ~35%.',
          'Built an ETF rebalance-detection pipeline from holdings and index data to estimate mechanical flow pressure, with tree-based ML models predicting volume/price impact and post-rebalance reversal signals.',
        ],
      },
      {
        title: 'Institutional ETF trading activity',
        bullets: [
          'Developed tick-level ETF microstructure pipelines in OneTick/kdb+, Python and Cython-accelerated feature computation — trade size, spreads, intraday timing and flow conditions.',
          'Applied regime classification — clustering and variational-autoencoder experiments — to proprietary microstructure feature spaces to identify market states useful for institutional trading.',
        ],
      },
    ],
    tags: ['Python', 'Cython', 'OneTick', 'kdb+', 'DCC-GARCH', 'LLMs'],
  },
  {
    org: 'Region of Waterloo',
    role: 'Treasury Services Summer Analyst',   // the QR résumé's title (v9; the SWE résumé: 'Treasury Data Engineering Intern')
    location: 'Waterloo, Canada',
    start: 'May 2025', end: 'Aug 2025',
    summary: 'A municipal treasury data platform in Python and SQL, with ETL pipelines and daily risk and liquidity reporting.',   // v11, from the résumé's two bullets
    tech: ['Python', 'SQL', 'Oracle ERP', 'Power BI', 'VBA'],
    bullets: [
      'Built a municipal treasury data-platform workflow in Python and SQL, integrating Oracle ERP, bank transaction feeds and AP/AR ledgers into a central warehouse feeding Power BI for real-time reporting.',
      'Engineered Python ETL pipelines and VBA macros for statistical analysis and daily risk and liquidity reporting, saving about five hours a week.',
    ],
    tags: ['Python', 'SQL', 'Oracle ERP', 'Power BI', 'VBA'],
  },
  {
    org: 'Voxtur Capital',
    role: 'Winter Investment Analyst',   // the QR résumé's title (v9; the SWE résumé: 'AI and Investment Intern')
    location: 'Toronto, Canada',
    start: 'Jan 2025', end: 'May 2025',
    // v11: the Quant résumé's three bullets (the deal-room line below is the Software résumé's)
    summary: 'Credit-allocation and factor research for a largely illiquid multi-asset portfolio, and an LLM-assisted real-estate diligence pipeline.',
    contributions: [
      'Applied MSCI’s Multi-Asset Class Factor Model to evaluate credit allocation in a largely illiquid multi-asset portfolio, including vintage-year dispersion and illiquidity premia.',
      'Built rolling correlation and drawdown analytics with ETF proxies to study credit–equity co-movement and the diversification limits of high-yield bonds.',
      'Developed an LLM-assisted real-estate diligence pipeline that extracts rent rolls, T12s, lease abstracts, debt schedules and OM data into underwriting templates.',
    ],
    tech: ['LLMs'],
    bullets: [
      'Developed an LLM-assisted real-estate diligence pipeline that extracts rent rolls, T12s, lease abstracts, debt schedules and OM data into underwriting templates.',
      'Created a deal-room ingestion system that auto-organizes incoming diligence documents and generates AI summaries.',
      'Applied MSCI’s Multi-Asset Class Factor Model to evaluate credit allocation in a largely illiquid multi-asset portfolio, including vintage-year dispersion and illiquidity premia.',
      'Built rolling correlation and drawdown analytics with ETF proxies to study credit–equity co-movement and the diversification limits of high-yield bonds.',
    ],
    tags: ['Python', 'LLMs', 'Factor models'],
  },
];

export const education = {
  school: 'University of Waterloo',
  degree: 'Bachelor of Computing and Financial Management (Computer Science + Finance)',
  location: 'Waterloo, Ontario',
  end: 'Expected April 2029',   // owner 2026-11-23: "put expected graduation 2029 instead" (the résumé PDF still says 2028)
  details: ['Cumulative GPA 3.9 / 4.0 (86.10%)', 'Faculty of Mathematics Global Scholarship'],
  // v11 Experience details only: the Quant résumé's TECHNICAL SKILLS, as written there
  skills: [
    { group: 'Languages', items: ['Python', 'C++', 'C#', 'TypeScript', 'JavaScript', 'R', 'SQL', 'MATLAB', 'VBA'] },
    { group: 'Frameworks', items: ['NumPy', 'pandas', 'scikit-learn', 'TensorFlow', 'PyTorch', 'transformers', 'statsmodels'] },
    { group: 'Technologies', items: ['Git', 'Docker', 'Kubernetes', 'AWS', 'GCP', 'Azure', 'Postgres', 'MySQL'] },
  ],
};

export const skills = [
  { group: 'Languages', items: ['Python', 'C++', 'C#', 'Java', 'TypeScript', 'JavaScript', 'R', 'SQL', 'MATLAB', 'VBA'] },
  { group: 'Data & ML', items: ['NumPy', 'pandas', 'scikit-learn', 'PyTorch', 'TensorFlow', 'transformers', 'statsmodels', 'OneTick', 'kdb+'] },
  { group: 'Infrastructure', items: ['Git', 'Docker', 'Kubernetes', 'AWS', 'GCP', 'Azure', 'PostgreSQL', 'MySQL', 'Redis'] },
];

export const projects = [
  {
    title: 'WLP4 → ARM64 optimizing compiler',
    year: null, // add the year
    metric: '−76.9% executed instructions',
    blurb: 'An optimizing compiler backend for WLP4, a statically typed C-like language, lowering typed syntax trees into ARM64 assembly. It beat the course’s ten-year efficiency record, executing 76.9% fewer instructions than the canonical compiler through constant folding, a direct register-to-register code-generation path and more.',
    tags: ['C++', 'ARM64', 'Compilers'],
    links: [],
    featured: true,
  },
  {
    title: 'Campus Markets — prediction-market engine',
    year: null, // add the year
    metric: 'Price-time CLOB',
    blurb: 'A University of Waterloo prediction market whose contracts resolve automatically from official university APIs. A price-time-priority limit order book with partial fills, cancel/replace and per-price FIFO queues, streaming sequence-numbered WebSocket book updates from an in-memory matching path backed by PostgreSQL.',
    tags: ['C++', 'PostgreSQL', 'Redis', 'Docker', 'WebSockets'],
    links: [],
  },
  {
    title: 'Mosaic — an AI-powered operating system',
    year: null, // add the year
    metric: 'Prompt → live dashboards',
    blurb: 'An AI-native browser workspace that generates desktop-style dashboards, widgets and interactive data apps from natural-language prompts. A React/SSE streaming layer renders generated dashboards incrementally with morphdom DOM patching, and a Python framework introspects backend integrations to emit LiteLLM-compatible tool schemas for autonomous agents.',
    tags: ['Next.js', 'React', 'TypeScript', 'FastAPI', 'Python', 'LiteLLM', 'Docker'],
    links: [],
  },
  {
    title: 'This website',
    year: '2026',
    metric: 'A coastal cove in the browser',
    blurb: 'One fixed view of a tropical cove: limestone carved from a signed distance field and meshed in a Web Worker, Gerstner swell with FFT chop and planar reflections, a twelve-minute day through golden hour, blue hour and dawn, and a soundscape synthesized live — vanilla Three.js, no build step.',
    tags: ['Three.js', 'GLSL', 'Web Audio'],
    links: [],
  },
];

// Paintings: images only. The owner wants no titles, captions or descriptions on the works, so each
// piece carries just its files and size (category is kept for ordering only and is never shown).
export const art = {
  alias: 'Bye Dreams',
  handle: '@bye_dreams',
  url: 'https://www.instagram.com/bye_dreams/',
  categories: [],
  pieces: [
    { id: 'bd-a1', category: 'environment', image: 'assets/art/bd-a1.jpg', thumb: 'assets/art/bd-a1-thumb.jpg', size: [7680, 3250], featured: true },
    { id: 'bd-a2', category: 'environment', image: 'assets/art/bd-a2.jpg', thumb: 'assets/art/bd-a2-thumb.jpg', size: [4860, 3240] },
    { id: 'bd-a3', category: 'environment', image: 'assets/art/bd-a3.jpg', thumb: 'assets/art/bd-a3-thumb.jpg', size: [6720, 3780] },
    { id: 'bd-a4', category: 'environment', image: 'assets/art/bd-a4.jpg', thumb: 'assets/art/bd-a4-thumb.jpg', size: [3072, 2049] },
    { id: 'bd-a5', category: 'environment', image: 'assets/art/bd-a5.jpg', thumb: 'assets/art/bd-a5-thumb.jpg', size: [4320, 2872] },
    // ── From Pictures/Artworks
    { id: 'bd-01', category: 'environment', image: 'assets/art/bd-01.jpg', thumb: 'assets/art/bd-01-thumb.jpg', size: [1600, 900] },
    { id: 'bd-02', category: 'environment', image: 'assets/art/bd-02.jpg', thumb: 'assets/art/bd-02-thumb.jpg', size: [1407, 940] },
    { id: 'bd-03', category: 'environment', image: 'assets/art/bd-03.jpg', thumb: 'assets/art/bd-03-thumb.jpg', size: [1599, 899] },
    { id: 'bd-04', category: 'environment', image: 'assets/art/bd-04.jpg', thumb: 'assets/art/bd-04-thumb.jpg', size: [899, 1599] },
    { id: 'bd-05', category: 'environment', image: 'assets/art/bd-05.jpg', thumb: 'assets/art/bd-05-thumb.jpg', size: [1280, 1599] },
    { id: 'bd-06', category: 'environment', image: 'assets/art/bd-06.jpg', thumb: 'assets/art/bd-06-thumb.jpg', size: [1125, 750] },
    { id: 'bd-07', category: 'environment', image: 'assets/art/bd-07.jpg', thumb: 'assets/art/bd-07-thumb.jpg', size: [1600, 1600] },
    { id: 'bd-08', category: 'environment', image: 'assets/art/bd-08.jpg', thumb: 'assets/art/bd-08-thumb.jpg', size: [1600, 1600] },
    { id: 'bd-09', category: 'environment', image: 'assets/art/bd-09.jpg', thumb: 'assets/art/bd-09-thumb.jpg', size: [1915, 807] },
    // (owner 2026-11-22, Part Q: not on display) { id: 'bd-10', category: 'environment', image: 'assets/art/bd-10.jpg', thumb: 'assets/art/bd-10-thumb.jpg', size: [1407, 765] },
    { id: 'bd-11', category: 'environment', image: 'assets/art/bd-11.jpg', thumb: 'assets/art/bd-11-thumb.jpg', size: [1410, 1057] },
    { id: 'bd-12', category: 'environment', image: 'assets/art/bd-12.jpg', thumb: 'assets/art/bd-12-thumb.jpg', size: [1600, 1600] },
    { id: 'bd-13', category: 'environment', image: 'assets/art/bd-13.jpg', thumb: 'assets/art/bd-13-thumb.jpg', size: [1410, 1057] },
    { id: 'bd-14', category: 'environment', image: 'assets/art/bd-14.jpg', thumb: 'assets/art/bd-14-thumb.jpg', size: [1224, 836] },
    { id: 'bd-15', category: 'fantasy', image: 'assets/art/bd-15.jpg', thumb: 'assets/art/bd-15-thumb.jpg', size: [1600, 851] },
    { id: 'bd-16', category: 'fantasy', image: 'assets/art/bd-16.jpg', thumb: 'assets/art/bd-16-thumb.jpg', size: [1600, 953] },
    { id: 'bd-17', category: 'fantasy', image: 'assets/art/bd-17.jpg', thumb: 'assets/art/bd-17-thumb.jpg', size: [1600, 805] },
    { id: 'bd-18', category: 'fantasy', image: 'assets/art/bd-18.jpg', thumb: 'assets/art/bd-18-thumb.jpg', size: [1066, 1599] },
    // (owner 2026-11-22, Part Q: not on display) { id: 'bd-19', category: 'fantasy', image: 'assets/art/bd-19.jpg', thumb: 'assets/art/bd-19-thumb.jpg', size: [940, 1366] },
    { id: 'bd-20', category: 'portrait', image: 'assets/art/bd-20.jpg', thumb: 'assets/art/bd-20-thumb.jpg', size: [1365, 1365] },
    { id: 'bd-21', category: 'portrait', image: 'assets/art/bd-21.jpg', thumb: 'assets/art/bd-21-thumb.jpg', size: [1066, 1600] },
    { id: 'bd-22', category: 'portrait', image: 'assets/art/bd-22.jpg', thumb: 'assets/art/bd-22-thumb.jpg', size: [1056, 1600] },
    { id: 'bd-23', category: 'portrait', image: 'assets/art/bd-23.jpg', thumb: 'assets/art/bd-23-thumb.jpg', size: [1350, 1591] },
    { id: 'bd-24', category: 'portrait', image: 'assets/art/bd-24.jpg', thumb: 'assets/art/bd-24-thumb.jpg', size: [1066, 1600] },
    { id: 'bd-25', category: 'portrait', image: 'assets/art/bd-25.jpg', thumb: 'assets/art/bd-25-thumb.jpg', size: [1312, 1554] },
    // (owner 2026-11-22, Part Q: not on display) { id: 'bd-26', category: 'portrait', image: 'assets/art/bd-26.jpg', thumb: 'assets/art/bd-26-thumb.jpg', size: [1106, 1600] },
    { id: 'bd-27', category: 'portrait', image: 'assets/art/bd-27.jpg', thumb: 'assets/art/bd-27-thumb.jpg', size: [1410, 940] },
    { id: 'bd-28', category: 'portrait', image: 'assets/art/bd-28.jpg', thumb: 'assets/art/bd-28-thumb.jpg', size: [1600, 1066] },
    { id: 'bd-29', category: 'portrait', image: 'assets/art/bd-29.jpg', thumb: 'assets/art/bd-29-thumb.jpg', size: [1599, 899] },
    { id: 'bd-30', category: 'portrait', image: 'assets/art/bd-30.jpg', thumb: 'assets/art/bd-30-thumb.jpg', size: [1080, 1440] },
    { id: 'bd-31', category: 'portrait', image: 'assets/art/bd-31.jpg', thumb: 'assets/art/bd-31-thumb.jpg', size: [987, 1380] },
    { id: 'bd-32', category: 'portrait', image: 'assets/art/bd-32.jpg', thumb: 'assets/art/bd-32-thumb.jpg', size: [1068, 1599] },
    { id: 'bd-33', category: 'portrait', image: 'assets/art/bd-33.jpg', thumb: 'assets/art/bd-33-thumb.jpg', size: [1351, 1057] },
    { id: 'bd-34', category: 'portrait', image: 'assets/art/bd-34.jpg', thumb: 'assets/art/bd-34-thumb.jpg', size: [940, 1418] },
    { id: 'bd-35', category: 'portrait', image: 'assets/art/bd-35.jpg', thumb: 'assets/art/bd-35-thumb.jpg', size: [1080, 1350] },
    { id: 'bd-36', category: 'portrait', image: 'assets/art/bd-36.jpg', thumb: 'assets/art/bd-36-thumb.jpg', size: [1280, 1600] },
    { id: 'bd-37', category: 'portrait', image: 'assets/art/bd-37.jpg', thumb: 'assets/art/bd-37-thumb.jpg', size: [885, 888] },
    { id: 'bd-38', category: 'portrait', image: 'assets/art/bd-38.jpg', thumb: 'assets/art/bd-38-thumb.jpg', size: [1599, 1281] },
    { id: 'bd-39', category: 'portrait', image: 'assets/art/bd-39.jpg', thumb: 'assets/art/bd-39-thumb.jpg', size: [868, 872] },
    { id: 'bd-40', category: 'mono', image: 'assets/art/bd-40.jpg', thumb: 'assets/art/bd-40-thumb.jpg', size: [910, 1600] },
    { id: 'bd-41', category: 'mono', image: 'assets/art/bd-41.jpg', thumb: 'assets/art/bd-41-thumb.jpg', size: [1280, 1600] },
    { id: 'bd-42', category: 'mono', image: 'assets/art/bd-42.jpg', thumb: 'assets/art/bd-42-thumb.jpg', size: [1216, 1600] },
    { id: 'bd-43', category: 'mono', image: 'assets/art/bd-43.jpg', thumb: 'assets/art/bd-43-thumb.jpg', size: [1005, 1600] },
    { id: 'bd-44', category: 'mono', image: 'assets/art/bd-44.jpg', thumb: 'assets/art/bd-44-thumb.jpg', size: [996, 1600] },
    { id: 'bd-45', category: 'mono', image: 'assets/art/bd-45.jpg', thumb: 'assets/art/bd-45-thumb.jpg', size: [1410, 1410] },
    { id: 'bd-46', category: 'mono', image: 'assets/art/bd-46.jpg', thumb: 'assets/art/bd-46-thumb.jpg', size: [1046, 1366] },
    { id: 'bd-47', category: 'mono', image: 'assets/art/bd-47.jpg', thumb: 'assets/art/bd-47-thumb.jpg', size: [920, 1350] },
    { id: 'bd-48', category: 'mono', image: 'assets/art/bd-48.jpg', thumb: 'assets/art/bd-48-thumb.jpg', size: [1066, 1600] },
  ],
};

// Notes / blog. `body` is lightweight Markdown: #/## headings, paragraphs, - lists, **bold**,
// *italic*, `code`, ```fenced code```, > quotes, [links](url).
// The three notes below are DRAFTS written by the build team to show the journal's design (headings,
// maths, code, diagrams). They are marked `draft: true`: the site labels them as drafts and shows no
// date. Replace them with your own writing (set draft: false and a real `date`, YYYY-MM-DD), or set
// site.showDraftNotes = false to hide every draft (Notes then disappears if nothing else is left).
// Reading time is computed from the word count below, never typed in.
const notesRaw = [
  {
    slug: 'trade-classification',
    title: 'Who initiated the trade?',
    subtitle: 'A field guide to trade-classification rules',
    date: null,
    draft: true,
    tags: ['microstructure', 'research'],
    summary: 'Tick test, quote rule, Lee–Ready, EMO, CLNV and bulk volume classification — what each one assumes and where it breaks.',
    body: `Most public market data tells you *that* a trade happened, not *who* was the aggressor. A lot of microstructure research needs the latter — order-flow imbalance, informed-trading measures and many liquidity metrics all start from a buy/sell label. A few classic rules:

## The tick test
Compare the trade price with the last *different* price: an uptick is a buy, a downtick a sell. It needs nothing but trades, which is why it is still everywhere, but it struggles when prices bounce around inside a wide spread.

## The quote rule
Compare the trade with the prevailing midpoint: above the mid is a buy, below it is a sell. Trades exactly at the midpoint are left unclassified.

## Lee–Ready (1991)
The quote rule first, falling back to the tick test for midpoint trades. The original paper also lagged quotes by five seconds to cope with the reporting delays of the time; with modern timestamps that lag is usually dropped or tuned.

## EMO and CLNV
Ellis, Michaely and O’Hara (2000) use the quote rule only for trades exactly at the ask or the bid, and the tick test for everything else. Chakrabarty, Li, Nguyen and Van Ness (2007) slice the spread instead: the quote rule for trades close to the quotes, the tick test for trades in the middle.

## Bulk volume classification
Easley, López de Prado and O’Hara (2012) skip trade-by-trade labels: aggregate volume into bars, then split each bar into buy and sell volume using its standardized price change. It is robust to noisy timestamps and cheap at tick-data scale.

> Which rule wins depends on the venue, the instrument and how good your quote timestamps are — benchmark them against each other on your own data instead of assuming.`,
  },
  {
    slug: 'order-book-anatomy',
    title: 'Anatomy of a price⁠–⁠time order book',
    subtitle: 'Price levels, queues and the edge cases of matching',
    date: null,
    draft: true,
    tags: ['systems', 'C++'],
    summary: 'Levels, FIFO queues, matching, cancel/replace and how to publish a book that clients can trust.',
    body: `A central limit order book is a small amount of data structure wrapped in a large number of edge cases.

## Levels and queues
Each side of the book is an ordered map from price to a FIFO queue of resting orders. The best bid is the highest key on the buy side; the best ask is the lowest key on the sell side. *Price–time priority* means better prices fill first and, at the same price, earlier orders fill first.

## Matching
An incoming order walks the opposite side for as long as it crosses: take the order at the head of the best level, fill \`min(incoming, resting)\`, pop it if it is done, delete the level when it empties, repeat. Whatever is left either rests on its own side or — for immediate-or-cancel orders — is cancelled.

## Cancel / replace
Cancels need O(1) lookup, so keep an index from order id to its node in the level’s queue. Replace is the subtle one: reducing quantity can keep time priority, but changing the price or increasing the quantity should send the order to the back of the queue.

## Publishing the book
Clients need to know they haven’t missed anything. Stamp every book update with a monotonically increasing sequence number, publish deltas, and let clients ask for a fresh snapshot whenever they see a gap.

## Persistence
Keep matching in memory on a single thread per book, and persist accepted orders and fills off the hot path — the database should never slow a match, but must always be able to rebuild the book after a restart.`,
  },
  {
    slug: 'how-this-site-works',
    title: 'How this site works',
    subtitle: 'One view of a cove, built in the browser',
    date: null,
    draft: true,
    tags: ['three.js', 'graphics'],
    summary: 'A fixed camera, a limestone arch meshed from a distance field, a wave model shared by the water, the sand and the sound, and a sky that keeps time.',
    body: `The background of this site is one real-time Three.js scene seen from one place: standing on the sand of a small limestone cove, looking out under a natural arch to the open sea. The camera never moves; everything else does.

## Rock
The arch, the cove walls and the ledges are a signed distance field, meshed ahead of time (or in Web Workers if that bake is missing) and textured with scanned limestone (CC0, from Poly Haven). The far mountains are baked heightfield layers, lit every frame and set back in the haze.

## Water
Swell rolls in from the open sea, slows over the shallows and breaks on the beach; a small FFT ocean adds the wind chop on top. The same wave clock drives the wet band on the sand, the foam and the sound of the swash, so what you hear arrives with what you see.

## Light and air
Sun, moon and stars are computed and follow a twelve-minute cycle — golden hour, blue hour and dawn — or hold one time from the settings. The clouds are photographic sky plates (CC0) that drift, thin and re-form, opening on a different sky each visit; golden hour is a photographed sunset. Distance is handled the way a landscape painter would: things far away lose contrast and take on the colour of the air, applied per pixel from depth after the scene is drawn.

## Wind
One gust field moves the grass, the palms, the vines, the flame, the smoke and the wind in the audio, each with its own stiffness, so a gust travels across the scene instead of everything swaying together.

## Sound
The ambient sound is synthesized live with the Web Audio API — surf, wind, the cave and the fire. Music is a separate recording with its own switch: it is on when you arrive, on phones too, and starts with your first click, tap or key press (sooner if your browser allows it). The ambient sound stays off until you turn it on.

## Content
Three things in the scene open part of the site: the telescope (Experience), the sketchbook (Notes) and the middle of the sea horizon (Contact). The campfire opens nothing; it is just the fire. The header always has every section, and on a phone the site is a still of the cove above a plain scrolling page.`,
  },
];

// Reading time = words / 230, rounded up.
export const notes = notesRaw.map((n) => ({
  ...n,
  minutes: Math.max(1, Math.ceil(String(n.body || '').split(/\s+/).filter(Boolean).length / 230)),
}));

// Projects as notes (desktop Notes and the desktop Overview; owner 2026-11-22: "notes will also explain
// projects"). DERIVED from `projects` above, which stays the one copy of the facts: the project's title,
// its metric as the subtitle, its year, its blurb as the note, its tags as the technologies, its links.
// Tagged `projectTag` (the reader's filter). The slug is the project's #projects/<slug> address
// (js/ui/sections/shared.js projectSlug: p.slug, else the title slugified), so old links find their note.
export const projectTag = 'project';
const slugOfTitle = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const projectNotes = projects.map((p) => {
  const body = [p.blurb, ...(p.links || []).filter((l) => l && l.href).map((l) => `[${l.label || l.href}](${l.href})`)].filter(Boolean).join('\n\n');
  return {
    slug: p.slug || slugOfTitle(p.title),
    title: p.title,
    subtitle: p.metric || null,
    year: p.year || null,
    date: null,
    draft: false,
    project: true,
    tags: [projectTag],
    tech: p.tags || [],
    summary: null,
    body,
    minutes: Math.max(1, Math.ceil(body.split(/\s+/).filter(Boolean).length / 230)),
  };
});

// v11 desktop Notes (the moonlit canopy, js/ui/sections/notes.js): the reader's interface words only.
// The notes themselves are above; the page version and the phone page do not use these.
export const notesView = {
  prompt: 'Read the notes',
  search: 'Search notes',
  all: 'All',
  filter: 'Filter by tag',
  toc: 'In this note',
  none: 'No notes match.',
  close: 'Close the reader',
  prev: 'Previous',
  next: 'Next',
  draft: 'Draft',
  minRead: 'min read',
};

export const contact = {
  heading: 'Let’s talk.',
  blurb: 'Always happy to talk markets, systems, painting — or whatever you’re building.',
  channels: [
    { id: 'email', label: 'Email', value: 'j683yang@uwaterloo.ca', href: 'mailto:j683yang@uwaterloo.ca', copy: true },
    { id: 'instagram', label: 'Instagram', value: '@bye_dreams', href: 'https://www.instagram.com/bye_dreams/' },
    // phone: false = listed by the desktop Contact only; the phone page stays as it was (BRIEF_V10:
    // its only v10 change is About). Delete the flag to list them on the phone too.
    { id: 'github', label: 'GitHub', value: 'Bye-Dreams', href: 'https://github.com/Bye-Dreams', phone: false },
    { id: 'linkedin', label: 'LinkedIn', value: '/in/jester-yang', href: 'https://www.linkedin.com/in/jester-yang/', phone: false },
    { label: 'Résumé (Software)', value: 'PDF', href: 'assets/resume/Jester_Yang_Resume_Software.pdf' },
    { label: 'Résumé (Quant research)', value: 'PDF', href: 'assets/resume/Jester_Yang_Resume.pdf' },
  ],
  // v10 desktop Contact world (js/worlds/contact.js; the words: js/ui/sections/contact.js). The fields
  // above stay for the phone page and the page version. The cloud view reads these: `title` is the
  // owner's theme line (the view's accessible name), `kicker` and `name` the small caps line and the
  // big word on the cloud, `handles` which channels it lists (by id, in this order), and `form` the
  // message form (docs/BRIEF_V10.md decision 1).
  title: 'Contact me through the clouds',
  kicker: 'Get in touch',
  name: 'Contact',
  handles: ['email', 'linkedin', 'github', 'instagram'],
  form: {
    // A form service URL (Formspree, Web3Forms …) once the owner signs up: Send then POSTs the message
    // there and shows a calm sent / failed state in place. Empty: Send opens the visitor's email app
    // with a message to the address below, prefilled with what they wrote.
    // (2026-12-03, owner: "can you do a backend so the contact stuff sends directly to me … instead of opening
    // email app": FormSubmit (formsubmit.co, free, no account): the message is emailed to the address in the URL.
    // The very first message triggers one activation email to that address; after its link is clicked, every
    // message arrives directly. Swap for another service here if ever needed.)
    // (activated 2026-12-03: FormSubmit's random alias for the address, so the address itself is not in the page's
    // form endpoint; messages still go to j683yang@uwaterloo.ca)
    endpoint: 'https://formsubmit.co/ajax/4862ec6663fe878942ffecae6655776d',
    extra: { _template: 'table', _captcha: 'false' },   // fields the service wants with every message
    to: 'j683yang@uwaterloo.ca',
    subject: 'Message from {name}',          // {name} = what the visitor typed in Name
    labels: { name: 'Name', email: 'Email', message: 'Message', send: 'Send', copy: 'Copy', copied: 'Copied', close: 'Close' },
    states: {
      opening: 'Opening your email app…',
      sending: 'Sending…',
      sent: 'Sent. Thank you.',
      failed: 'That didn’t send. Please try again, or write to j683yang@uwaterloo.ca.',
      invalid: 'Please fill in your name, a valid email and a message.',
    },
  },
};

// The Music room (desktop; js/ui/sections/music.js over the balcony world js/worlds/music.js). The records are the
// site's own soundtrack (js/audio/audio-music.js SCENE_TRACKS, titled from their files); Spotify plays the owner's
// playlist through Spotify's official embed. `notes` holds a few words about a song, keyed by the track's id (as the
// player lists it, e.g. 'geysers-and-gullies') or by a Spotify track id: none are written yet, so none are shown.
export const music = {
  title: 'Music',
  prompt: 'Put on a record',
  stairs: 'Up the stairs',
  down: 'Back down',
  spotify: {
    uri: 'spotify:playlist:77aBcTVM2Mfp2JmaqcxKGp',
    url: 'https://open.spotify.com/playlist/77aBcTVM2Mfp2JmaqcxKGp',
  },
  notes: {},
};

export default { site, sections, experience, education, skills, projects, projectNotes, art, notes, contact, music };
