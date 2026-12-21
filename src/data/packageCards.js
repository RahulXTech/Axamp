// ─── Packages page: cards, comparison tables, FAQs ──────────────────────
// Names and prices come from ./packages.js (matched by `id`).
//
// `services` → the buttons under "Choose a service". Each has one or more
//   sections, and each section is a row of three cards plus the table that
//   compares them.
// Card:
//   `goal`    the small line on top        `text`   one line under the price
//   `measure` "How we measure it"          `points` the ticks on the card
//   `details` what "View details" opens: [group title, [[item, text], …]] (text can be '')
//   `adSpend` / `whatsapp` → the client pays that platform directly
// Table (`rows`): [service, card 1, card 2, card 3]
//   1 = included, 0 = not included, '?' = "Confirm" (agreed before we start).
//   "View details" also lists a card's 0 and '?' rows, so they never disagree.

export const services = [
  {
    id: 'faceless',
    label: 'Faceless',
    text: 'No presenter needed. Use existing footage, B-roll, AI visuals or motion graphics depending on the plan.',
    sections: [
      {
        id: 'social',
        compare: 'Social media',
        cards: [
          {
            id: 'faceless-company',
            goal: 'Make my company easier to discover',
            text: 'Maintain your digital presence locally.',
            measure: 'Views, reach, followers and profile visits',
            points: ['15 motion graphics & animation reels', 'Realistic humanized voice', 'AXAMP video editing', 'Creative stories'],
            details: [
              ['What you get', [
                ['Company branding', 'One consistent look and message for your company.'],
                ['15 motion graphics & animation reels', 'Made for you every month, with nobody on camera.'],
                ['Realistic humanized voice', 'Natural-sounding narration for your reels.'],
                ['AXAMP video editing', 'Every video is edited by our team.'],
                ['Creative stories', 'Designed stories that keep your profile active.'],
              ]],
            ],
          },
          {
            id: 'faceless-meta',
            goal: 'Get more buyer enquiries',
            text: 'Promote the company through Meta ads using motion graphics videos only.',
            measure: 'Qualified enquiries and cost per enquiry',
            points: ['1 Meta Ads campaign', 'Motion / animation reels', 'Instagram + FB + YT Shorts', 'AXAMP video editing'],
            adSpend: true,
            details: [
              ['What you get', [
                ['Company branding', 'One consistent look and message for your company.'],
                ['Instagram + FB + YT Shorts', 'Reels made for Instagram, Facebook and YouTube Shorts.'],
                ['Motion / animation reels', 'No shoot and no presenter: made with motion graphics and animation.'],
                ['Humanized voice', 'Natural-sounding narration for your reels.'],
                ['Daily stories', 'Stories that keep your profile active every day.'],
                ['1 Meta Ads campaign', 'Your videos promoted to buyers on Facebook and Instagram.'],
                ['AXAMP video editing', 'Every video is edited by our team.'],
              ]],
            ],
          },
          {
            id: 'faceless-personal',
            goal: 'Build trust in my advice',
            text: 'Share your expertise through real property footage and narration.',
            measure: 'Saves and direct enquiries',
            points: ['Real videos (B-roll)', 'Human voice / real voice clone', 'Instagram + FB + YT Shorts'],
            details: [
              ['What you get', [
                ['Personal branding', 'Your knowledge and advice, without you on camera.'],
                ['Instagram + FB + YT Shorts', 'Reels made for Instagram, Facebook and YouTube Shorts.'],
                ['Faceless reels', 'Short videos with nobody on camera.'],
                ['Real videos (B-roll)', 'Real property footage, not AI visuals.'],
                ['Human voice / real voice clone', 'Natural, human-sounding narration, or a clone of your own voice once you approve it.'],
                ['Daily stories', 'Stories that keep your profile active every day.'],
                ['Monthly report', 'A clear summary of your results every month.'],
                ['AXAMP editing', 'Every video is edited by our team.'],
              ]],
            ],
          },
        ],
        rows: [
          // Services in the most packages come first
          ['Meta (FB + Instagram)', 1, 1, 1],
          ['Faceless reels', 1, 1, 1],
          ['Humanized voice', 1, 1, 1],
          ['Company branding', 1, 1, 0],
          ['YouTube', 0, 1, 1],
          ['Daily stories', 0, 1, 1],
          ['Real video', 0, 0, 1],
          ['Voice clone', 0, 0, 1],
          ['Meta Ads', 0, 1, 0],
          ['Monthly report', 0, 0, 1],
        ],
      },
    ],
  },

  {
    id: 'with-face',
    label: 'With Face · UGC',
    text: 'Real people on camera: you, your team or our models, shot and edited by AXAMP.',
    sections: [
      {
        id: 'lead-generation',
        title: ['Lead', 'Generation'],
        compare: 'Lead generation',
        cards: [
          {
            id: 'meta-ads',
            goal: 'Get enquiries from social ads',
            text: 'Reach buyers with presenter-led Meta ads.',
            measure: 'Verified enquiries and bookings',
            points: ['3 campaigns, 6 ad sets', '3 ad videos + 3 carousels', 'Two-factor lead verification', 'WhatsApp reply in seconds, 24×7'],
            adSpend: true,
            whatsapp: true,
            details: [
              ['Meta Ads: Facebook & Instagram', [
                ['3 lead-generation campaigns', 'Each tests a different angle: location, price advantage, lifestyle.'],
                ['6 ad sets', 'Two per campaign, so we learn fast what works.'],
                ['Instant lead forms', 'Qualifying questions filter out casual enquiries.'],
                ['Weekly optimisation', 'We pause weak ads and scale strong ones.'],
              ]],
              ['Lead verification', [
                ['Two-factor verification', 'A second confirmation step filters out wrong and fake numbers.'],
                ['Real-profile verification', 'Leads are checked against real profiles before they reach you.'],
              ]],
              ['Ad creatives', [
                ['3 ad videos', 'Scripted, shot and edited by our team.'],
                ['3 carousels / graphics', 'Swipeable ads or designed posters.'],
                ['The shoot', 'Planned and executed by AXAMP.'],
              ]],
              ['WhatsApp lead flow', [
                ['WhatsApp Business API', 'Your verified number, connected to your ads.'],
                ['Instant reply, 24×7', 'Buyers hear from you within seconds of filling the form.'],
                ['Site-visit and call booking', 'Buyers pick their own slot.'],
              ]],
              ['Reporting', [['Monthly report', 'Spend, leads, cost per lead and site visits booked.']]],
            ],
          },
          {
            id: 'google-ads',
            goal: 'Be found on Google Search',
            text: 'Show up when buyers search for property in your area, using short-form videos.',
            measure: 'Profile growth and lead generation',
            points: ['2 Google Ads campaigns', '1 3D animated landing page', 'Two-factor lead verification', 'WhatsApp API'],
            adSpend: true,
            whatsapp: true,
            details: [
              ['What you get', [
                ['2 Google Ads campaigns', 'Campaigns that reach buyers actively looking for property.'],
                ['1 3D animated landing page', 'Where buyers land after they click your ad.'],
                ['WhatsApp API', 'Your verified number, connected to your leads.'],
                ['Two-factor lead verification', 'A second confirmation step filters out wrong and fake numbers.'],
                ['Site visit coordination', 'We help line up visits with your sales team.'],
                ['AXAMP editing', 'Every creative is edited by our team.'],
              ]],
            ],
          },
          {
            id: 'full-ads',
            goal: 'Reach buyers already searching',
            text: 'Capture demand across Google Search and social ads.',
            measure: 'Qualified leads by channel',
            points: ['4 Meta + 2 Google campaigns', '4 ad videos + 1 project video', '3D landing page', 'WhatsApp API'],
            adSpend: true,
            whatsapp: true,
            details: [
              ['Meta Ads: Facebook & Instagram', [
                ['4 lead-generation campaigns', 'Location, price, lifestyle and investment, tested side by side.'],
                ['Ad set testing', 'Multiple ad sets per campaign so winners are found fast.'],
                ['Instant lead forms + tracking', 'A clear record of which ad brought which lead.'],
              ]],
              ['Google Ads', [
                ['2 Google Ads campaigns', 'A Search campaign for buyers already looking, plus one chosen for your goal.'],
              ]],
              ['Ad creatives', [
                ['4 ad videos', 'Scripted, shot and edited, one for each Meta campaign.'],
                ['Carousels / graphics', 'For every campaign.'],
                ['1 long-format project video', 'A podcast-style explainer that answers buyers’ real questions.'],
              ]],
              ['3D landing page', [
                ['1 3D landing page', 'Built only for your project: highlights, lead form and a WhatsApp button.'],
              ]],
              ['Leads & site visits', [
                ['Verified leads', 'Leads are checked before they reach you.'],
                ['Site visit coordination', 'We help line up visits with your sales team.'],
              ]],
              ['WhatsApp API, AI Agent & CRM', [
                ['WhatsApp API', 'Your verified number, connected to your ads and landing page.'],
                ['AI Agent for every lead', 'Answers price, location, amenities and possession questions 24×7.'],
                ['WhatsApp CRM', 'Every lead, chat and follow-up in one place.'],
              ]],
              ['Reporting', [['Monthly report', 'Spend, leads, cost per site visit and channel-wise results.']]],
            ],
          },
        ],
        rows: [
          // Services in the most packages come first
          ['WhatsApp API', 1, 1, 1],
          ['Verified leads', 1, 1, 1],
          ['Site visit coordination', 1, 1, 1],
          ['Meta Ads', 1, 0, 1],
          ['Google Ads', 0, 1, 1],
          ['Model video', 1, 0, 1],
          ['3D landing page', 0, 1, 1],
          ['AI Agent reply', 0, 0, 1],
        ],
      },
      {
        id: 'branding',
        title: ['', 'Branding'],
        compare: 'Branding',
        cards: [
          {
            id: 'cp-branding',
            goal: 'Be known for my expertise',
            text: 'Answer buyer questions on camera.',
            measure: 'Profile visits and consultation requests',
            points: ['Social media management: Instagram + FB + YT + LinkedIn', 'UGC videos featuring you', '3 shoots a month, with script'],
            details: [
              ['Social media management', [
                ['Instagram + FB + YT + LinkedIn', 'Posting, captions, hashtags and a consistent look.'],
                ['Omnichannel', 'One consistent message across all your channels.'],
                ['Profile optimisation', 'Bio, profile picture guidance, LinkedIn headline and About.'],
                ['Stories & highlights', 'Regular stories and organised highlights.'],
              ]],
              ['Content', [
                ['UGC videos featuring you', 'Scripted, shot and edited by our team.'],
                ['Podcast', 'An in-depth conversation that shows your knowledge.'],
                ['Content strategy & scripts', 'Planned from real buyer questions. You approve before we shoot.'],
              ]],
              ['Shoots', [['3 shoots a month, with script', 'We bring the plan, scripts and crew. You just speak.']]],
              ['Reporting', [['Monthly report', 'Reach, followers, profile visits and DM enquiries.']]],
            ],
          },
          {
            id: 'developer-branding',
            goal: 'Build trust in my company',
            text: 'Show the people and projects behind your brand.',
            measure: 'Brand searches and project enquiries',
            points: ['UGC videos with professional models', 'Project & construction updates', 'Shoots planned by AXAMP', 'Instagram + Facebook managed'],
            details: [
              ['Profiles: Instagram + Facebook', [
                ['Brand profiles fully managed', 'Posting, captions, hashtags and a consistent premium look.'],
                ['Omnichannel', 'One consistent message across all your channels.'],
                ['Profile optimisation', 'Buyers find project details in seconds.'],
                ['Stories & highlights', 'Project, location, progress, happy buyers and FAQs.'],
              ]],
              ['Content', [
                ['UGC-style videos with professional models', 'Show buyers the lifestyle your project offers.'],
                ['Drone shoot', 'Aerial shots of your project and its location.'],
                ['Project & construction updates', 'Progress and milestones that prove you deliver.'],
                ['Your developer story', 'Your vision, track record and people.'],
                ['Content strategy & scripts', 'You approve before we shoot.'],
              ]],
              ['Shoots', [['Planned and executed by AXAMP', 'Scripts, crew, models and locations arranged by us.']]],
              ['Reporting', [['Monthly report', 'Reach, engagement, profile visits and enquiries.']]],
            ],
          },
          {
            id: 'super-premium',
            goal: 'Turn enquiries into visits',
            text: 'Connect project marketing with lead follow‑up.',
            measure: 'Completed visits and lead-to-visit rate',
            points: ['Meta Ads + Google Ads + AI ads', 'Landing page + website + CRM', 'Instagram + FB + YT + LinkedIn + website + AI + CRM, with full automation', 'Personal + company + faceless branding'],
            adSpend: true,
            whatsapp: true,
            footnote: '*Site-visit guarantee terms are agreed in writing with our founder before kick-off.',
            details: [
              ['What you get', [
                ['15 + 15 real videos with model', ''],
                ['15 faceless videos', ''],
                ['3 different profiles on each platform', ''],
                ['4 Meta Ads campaigns', ''],
                ['2 Google Ads campaigns', ''],
                ['2 landing pages', ''],
                ['1 website', ''],
                ['1 CRM automation', ''],
              ]],
              ['Brand & trust', [
                ['Personal + company + faceless branding', 'You, your company and your project, all built as one brand.'],
                ['Premium project positioning', 'The story, the audience and the value, set above the competition.'],
              ]],
              ['Content', [
                ['Cinematic project videos', 'Film-quality project videos and launch content.'],
                ['Drone shoot', 'Aerial shots of your project and its location.'],
                ['Podcast', 'An in-depth conversation that shows your knowledge.'],
                ['5 shoots in your first month', 'Enough footage to launch on every channel.'],
              ]],
              ['Leads', [
                ['Meta Ads + Google Ads + AI ads', 'Campaigns planned, run and optimised by AXAMP.'],
                ['Omnichannel', 'One consistent message across all your channels.'],
                ['AI-powered lead management', 'Every lead answered, qualified and tracked.'],
                ['Dedicated conversion funnel', 'A buyer journey built only for your project.'],
              ]],
              ['Website, CRM & automation', [
                ['Landing page + website', 'Built for your company and your project.'],
                ['CRM', 'Every lead and follow-up in one place.'],
                ['WhatsApp API', 'Your verified number, connected to your leads.'],
                ['AI Agent', 'Answers buyers’ questions for you.'],
                ['AI calling', 'Automated calls to your leads.'],
                ['Full automation', 'Instagram, FB, YT, LinkedIn, website, AI and CRM working together as one system.'],
              ]],
              ['Strategy & site visits', [
                ['Campaign strategy', 'Planned and reviewed with our founder.'],
                ['Priority site-visit coordination', 'We follow up and line up visits with your sales team.'],
                ['Sales support', 'Help for your sales team with every lead.'],
                ['100% Site Visits Guaranteed*', 'We commit to site visits, not just leads.'],
              ]],
              ['Reporting', [['Monthly report & review', 'Spend, leads, site visits and next month’s plan.']]],
            ],
          },
        ],
        rows: [
          // Services in the most packages come first
          ['Omnichannel', 1, 1, 1],
          ['Personal branding', 1, 0, 1],
          ['Model UGC video', 0, 1, 1],
          ['Drone shoot', 0, 1, 1],
          ['Podcast', 1, 0, 1],
          ['Faceless page', 0, 0, 1],
          ['Meta Ads', 0, 0, 1],
          ['Google Ads', 0, 0, 1],
          ['Landing page', 0, 0, 1],
          ['WhatsApp API', 0, 0, 1],
          ['CRM', 0, 0, 1],
          ['Website', 0, 0, 1],
          ['AI Agent', 0, 0, 1],
          ['AI ads', 0, 0, 1],
          ['Site visit guaranteed', 0, 0, 1],
          ['AI calling', 0, 0, 1],
          ['Sales support', 0, 0, 1],
        ],
      },
    ],
  },
]

export const faqs = [
  ['Faceless or With Face: which one should I pick?', 'Pick Faceless if nobody wants to be on camera: we work with existing footage, B-roll or AI visuals, motion graphics. Pick With Face · UGC if you want real people, you or our models, building trust on screen.'],
  ['Personal Branding or Enterprise Branding: which one is mine?', 'Personal Branding builds you: your face and your knowledge, with UGC videos featuring you, a podcast, 3 scripted shoots a month, and your Instagram, Facebook, YouTube and LinkedIn managed. Enterprise Branding builds trust in your company and project, with UGC-style videos featuring professional models on Instagram & Facebook.'],
  ['What’s the difference between Meta Ads and Meta + Google Ads?', 'Meta Ads runs Facebook & Instagram campaigns with lead verification and a WhatsApp flow, best for residential buildings and plots. Meta + Google Ads adds Google campaigns, a 3D landing page, a WhatsApp AI Agent and CRM, built for commercial and luxury projects.'],
  ['What does “100% site visits guaranteed” mean?', 'It’s part of our Top 1% Realtors package. We commit to site visits, not just leads. The exact terms are agreed in writing with our founder before kick-off.'],
  ['Why are ad spend and WhatsApp charges separate?', 'They go straight from your account to Meta, Google or WhatsApp, so you can see every rupee yourself. Our fee covers only our work.'],
  ['How much ad budget will I need?', 'It depends on your monthly lead target, ticket size and goals. We share an exact recommended budget before launch.'],
  ['Why is GST added?', 'AXAMP is a registered company, so 18% GST applies, and you get a proper GST invoice.'],
]
