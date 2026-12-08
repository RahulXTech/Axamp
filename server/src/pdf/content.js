/*
 * The fixed wording of the Lead Leakage Audit PDF, taken word for word
 * from the approved sample (Rise Realty.pdf). Change the copy here — the
 * layout (AuditReport.js) and the numbers (viewModel.js) pick it up.
 *
 * Numbers never live here: every figure comes from the visitor's answers
 * and the website's own maths (src/data/packageBuilder.js).
 */

export const TEMPLATE_ID = 'lead-leakage-audit'
// Bump when the layout or wording changes, so each stored PDF records which version it was made with
export const TEMPLATE_VERSION = 'lead-leakage-audit@1.0.0'

export const header = {
  page1: 'LEAD LEAKAGE AUDIT · FREE REPORT',
  stages: 'STAGE BY STAGE · WHY LEADS LEAK',
  last: 'ROOT CAUSE · YOUR NEXT STEP',
}

export const cover = {
  eyebrow: 'YOUR FUNNEL, IN YOUR OWN NUMBERS',
  title: ['Where your leads go, and', 'why they never reach your site'],
  ringNote: 'Is report ka har number aapke apne answers se aaya hai. Humne sirf aapke project type ka average cost per lead (CPL) lagaya hai.',
  barsNote: 'Each bar = leads still in, out of 100',
}

/*
 * One entry per funnel question, in order (ids match `funnel` in
 * src/data/packageBuilder.js). `bar` / `barLoss` label the funnel bars on
 * page 1; `lost` / `kept` label the answer pills; `reasons` explain the drop.
 */
export const stages = [
  {
    id: 'answered',
    eyebrow: 'STAGE 1 · FIRST CALL',
    question: 'Out of 100 leads, how many didn’t pick up your first call?',
    bar: 'Picked up the call',
    barLoss: 'didn’t pick up',
    lost: 'didn’t pick up',
    kept: 'picked up',
    layout: 'list',
    reasons: [
      {
        title: 'No real response at the moment of interest',
        text: '(Buyer sabse zyada interested usi minute hota hai jab wo form bharta hai, chahe lead Meta se aaye, Google se, comment se ya kahin se bhi. Us waqt use koi asli jawab nahi milta. Sirf ek welcome message bhej dena jawab nahi hota.)',
      },
      {
        title: 'Calls go out 12 to 15 hours late',
        text: '(Form bharne ke 12-15 ghante baad call jaati hai. Tab tak buyer ka mood thanda ho chuka hota hai aur wo apne kaam mein lag jaata hai.)',
        research:
          'Research: jo lead 1 ghante ke andar contact hoti hai, uske qualify hone ke chances ~7 guna zyada hote hain (Harvard Business Review)',
      },
      {
        title: 'Calls happen at random times',
        text: '(Team tab call karti hai jab team free hai, tab nahi jab buyer free hai. ₹50 lakh+ lagane wala buyer meetings aur fixed schedule pe chalta hai, beech mein anjaan call nahi uthata.)',
      },
      {
        title: 'Unknown number, busy buyer',
        text: '(Bada buyer anjaan number kam hi uthata hai. Truecaller pe number ‘unknown’ ya ‘spam’ dikhta hai, aur team 1-2 baar try karke chhod deti hai.)',
      },
      {
        title: 'He filled 3 to 4 forms that day',
        text: '(Buyer ek hi din mein 3-4 projects ke form bharta hai. Jo sabse pehle sahi jaankari ke saath pahunchta hai, site visit usi ko milti hai.)',
      },
    ],
  },
  {
    id: 'interested',
    eyebrow: 'STAGE 2 · NOT INTERESTED',
    question: 'Out of the remaining leads, how many were not interested or clicked by mistake?',
    bar: 'Interested',
    barLoss: 'not interested',
    lost: 'said not interested',
    kept: 'still interested',
    layout: 'columns',
    reasons: [
      {
        title: 'He forgot your ad',
        text: '(Wo roz 100+ reels aur ads dekhta hai. Ghanton baad call aati hai to use yaad hi nahi rehta ki kaunsa ad dekha tha aur form kyun bhara tha.)',
      },
      {
        title: '‘Not interested’ is the easy exit',
        text: '(Jo cheez yaad hi nahi, uske baare mein anjaan call spam jaisi lagti hai. ‘Not interested’ ya ‘galti se click ho gaya’ bolkar wo baar-baar ki calls se bach jaata hai.)',
      },
      {
        title: 'One-tap forms bring low intent',
        text: '(Meta ka instant form naam aur number khud bhar deta hai. Form mein koi filter wala sawaal nahi hota, isliye time-pass karne wale bhi ‘lead’ ban jaate hain.)',
      },
    ],
  },
  {
    id: 'details',
    eyebrow: 'STAGE 3 · REJECTED ON PRICE / LOCATION',
    question: 'Out of the remaining leads, how many rejected the offer due to price, location or budget after hearing the details?',
    bar: 'Asked for details',
    barLoss: 'rejected',
    lost: 'rejected',
    kept: 'still in',
    layout: 'columns',
    reasons: [
      {
        title: 'Selling before creating value',
        text: '(Buyer ko seedha price aur sales pitch suna di, project ko chahne ki wajah nahi batayi. Jab value hi nahi dikhi, to har price mehenga lagta hai aur har location door.)',
      },
      {
        title: 'No hype, so he looks for a polite exit',
        text: '(Use area aur project khud dekhne-samajhne ka mauka hi nahi mila, isliye koi excitement nahi bana. Phir ‘budget nahi hai’ ya ‘location door hai’ mana karne ka izzat wala tareeka ban jaata hai.)',
      },
      {
        title: 'Same pitch for investor and end-user',
        text: '(Investor ko return aur appreciation chahiye, aur khud rehne wale ko lifestyle aur comfort. Dono ko ek hi script sunayi, to dono mein se kisi ko fit nahi baithti.)',
      },
    ],
  },
  {
    id: 'follow-up',
    eyebrow: 'STAGE 4 · WENT QUIET AFTER DETAILS',
    question: 'Out of the remaining leads, how many stopped responding after receiving the details?',
    bar: 'Kept responding',
    barLoss: 'went quiet',
    lost: 'went quiet',
    kept: 'kept responding',
    layout: 'needs',
    headline: ['They didn’t ghost you. ', 'They didn’t get what they asked for.'],
    needed: {
      title: 'WHAT THE BUYER NEEDED BEFORE A VISIT',
      items: [
        { title: 'Area', text: '(Kaunsa sector ya area hai, aur wo kyun grow kar raha hai. Project se pehle area bikta hai.)' },
        { title: 'Connectivity', text: '(Metro, main road, expressway, paas ke market, school, hospital, aur aas-paas kis tarah ke log rehte hain.)' },
        {
          title: 'Project value',
          text: '(5 saal pehle iski value kya thi, aaj kya hai, 5 saal baad kya hogi; appreciation rate; amenities; offers; possession kab milega; RERA ki date; aur baaki projects chhod ke yahi kyun.)',
        },
        {
          title: 'Construction proof',
          text: '(NCR mein sabse bada darr possession late hone ka hai. Use site updates chahiye: kaam kitni tezi se chal raha hai aur kitne log site dekhne aa rahe hain.)',
        },
        {
          title: 'Reviews & feedback',
          text: '(Jo log site dekhne gaye unka feedback, aur jinhone pehle se khareeda unke reviews. Wo isme apni zindagi bhar ki kamai laga raha hai.)',
        },
      ],
    },
    received: {
      title: 'WHAT HE RECEIVED',
      items: ['A brochure', 'A layout plan', 'An AI / rendered video'],
      note: 'Inme se koi bhi uske asli sawaalon ka jawab nahi deta.',
      // [plain, bold, plain]
      callout: ['Ye jawab aksar site visit pe hi milte hain. Par buyer ko ye visit ka faisla karne se ', 'pehle', ' chahiye. Nahi mile to bharosa toot jaata hai aur wo reply karna band kar deta hai.'],
    },
  },
  {
    id: 'site-visit',
    eyebrow: 'STAGE 5 · NO SITE VISIT',
    question: 'Out of the remaining leads, how many weren’t ready for a site visit, made an excuse, or agreed but never showed up?',
    bar: 'Site visits',
    barLoss: 'didn’t come',
    lost: 'didn’t come',
    kept: 'site visits',
    layout: 'columns',
    reasons: [
      {
        title: 'No value delivered before the visit',
        text: '(Ab tak jo bhi mila, usse visit unke time ke layak nahi lagi. Isliye wo visit aage taalta rehta hai.)',
      },
      {
        title: 'His questions are still unanswered',
        text: '(Jo details mili, wo uski zaroorat se match nahi hui. Isliye visit aage ka step nahi, ek risk jaisi lagti hai.)',
      },
      {
        title: 'No curiosity, no urgency',
        text: '(Aaj bade projects hype pe bikte hain. Visit se pehle curiosity hi nahi bani, to ‘agle weekend aaunga’ wala weekend kabhi aata hi nahi.)',
      },
    ],
  },
]

// The three root causes, each the sum of some stages' losses (by stage index, 0-based)
export const gaps = [
  { key: 'time', title: 'Time gap', legend: 'Time gap (stages 1–2)', stages: [0, 1], text: 'Buyer ka interest jab peak pe hota hai, aap ghanton baad pahunchte ho.' },
  { key: 'detail', title: 'Detail gap', legend: 'Detail gap (stages 3–4)', stages: [2, 3], text: 'Wo jawab maangta hai, use brochure milta hai. Koi hype nahi banta.' },
  { key: 'trust', title: 'Trust gap', legend: 'Trust gap (stage 5)', stages: [4], text: 'Late jawab + adhoori details = bharosa nahi. Bharosa nahi, to visit nahi.' },
]

// "AXAMP closes up to 50% of these gaps" — the sample's claim, used for the "up to" figures
export const GAP_CLOSE_SHARE = 0.5

// The email printed in the PDF's contact box: the business inbox, the same address the email comes from
// (the website's own contact email, site.email, stays info@axamp.com)
export const CONTACT_EMAIL = 'business@axamp.com'

export const nextStep = {
  closes: 'AXAMP CLOSES UP TO 50% OF THESE GAPS',
  eyebrow: 'YOUR NEXT STEP',
  title: 'Get the solution in a 15-minute one-to-one meeting',
  text: 'AXAMP office mein milte hain. Sirf 15 minute mein dikhayenge ki ye gaps kaise band honge.',
  points: ['Aapke funnel ka stage-by-stage fix plan', 'System ka live demo, aapke apne phone pe', 'AXAMP ke saath aapke naye numbers: site visits aur cost per visit'],
}
