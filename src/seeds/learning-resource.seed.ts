import { logger } from '../common/logging/logger';
import { prisma } from '../database/prisma';

type ResourceSeed = {
  title: string;
  description?: string;
  provider: string;
  url: string;
  resourceType: string;
  competencyTags: string[];
};

const competency = {
  strategy: 'partnership-strategy-and-planning',
  communication: 'communication-and-collaboration',
  stakeholder: 'stakeholder-engagement-and-relationship-management',
  delivery: 'delivery-accountability-and-impact',
  growth: 'learning-adaptation-and-professional-growth',
} as const;

const baseResources: ResourceSeed[] = [
  {
    title: 'Proverbs 15:1',
    description:
      'A short scripture on tone, restraint, and de-escalating conflict in conversation.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Proverbs+15%3A1&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    title: 'James 1:5',
    description: 'A scripture on seeking wisdom when navigating decisions and uncertainty.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=James+1%3A5&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.strategy, competency.growth],
  },
  {
    title: 'Nehemiah 2:11-18',
    description:
      'A passage that models planning, inspection, and mobilizing people around a rebuilding vision.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Nehemiah+2%3A11-18&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    title: 'Luke 14:28-33',
    description: 'A passage on counting the cost before building and leading.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Luke+14%3A28-33&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    title: 'Proverbs 16:3',
    description: 'A short verse about committing plans and work to God.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Proverbs+16%3A3&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    title: 'Ecclesiastes 4:9-12',
    description: 'A passage on partnership, mutual support, and resilience in shared work.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Ecclesiastes+4%3A9-12&version=KJV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    title: 'Hebrews 10:24-25',
    description: 'A passage on encouraging one another consistently and meeting faithfully.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Hebrews+10%3A24-25&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.communication, competency.stakeholder, competency.growth],
  },
  {
    title: 'Philippians 2:1-14',
    description:
      'A passage on humility, shared purpose, and working together with the right posture.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Philippians+2%3A1-14&version=NKJV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.communication, competency.stakeholder, competency.growth],
  },
  {
    title: '1 Corinthians 12:12-27',
    description:
      'A passage on unity, interdependence, and honoring every contributor in a body of work.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=1+Corinthians+12%3A12-27&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    title: 'Ephesians 4:16',
    description: 'A verse on healthy growth as each part does its work well.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Ephesians+4%3A16&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.communication, competency.delivery, competency.growth],
  },
  {
    title: 'Colossians 3:23',
    description: 'A verse on wholehearted work and disciplined effort.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Colossians+3%3A23&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.delivery],
  },
  {
    title: 'Micah 6:8',
    description: 'A passage on justice, mercy, and humble leadership.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Micah+6%3A8&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.stakeholder, competency.growth],
  },
  {
    title: 'Proverbs 27:17',
    description: 'A proverb on sharpening one another through honest relationships.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Proverbs+27%3A17&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.communication, competency.growth],
  },
  {
    title: 'Romans 12:9-18',
    description: 'A passage on sincere love, honor, zeal, patience, and peace with others.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Romans+12%3A9-18&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.communication, competency.stakeholder, competency.growth],
  },
  {
    title: 'Galatians 6:9',
    description: 'A short encouragement to persevere in good work without losing heart.',
    provider: 'BibleGateway',
    url: 'https://www.biblegateway.com/passage/?search=Galatians+6%3A9&version=NIV',
    resourceType: 'SCRIPTURE',
    competencyTags: [competency.delivery, competency.growth],
  },
  {
    title: 'Book of Philemon Guide',
    description: 'BibleProject guide focused on partnership, reconciliation, and shared identity.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/guides/book-of-philemon/',
    resourceType: 'GUIDE',
    competencyTags: [competency.stakeholder, competency.communication],
  },
  {
    title: 'Book of Numbers Guide',
    description: 'A guide exploring trust, leadership, and faithfulness under pressure.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/guides/book-of-numbers/',
    resourceType: 'GUIDE',
    competencyTags: [competency.delivery, competency.growth],
  },
  {
    title: 'Book of Judges Guide',
    description:
      'A guide exploring bad leadership, moral drift, and the need for faithful direction.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/guides/book-of-judges/',
    resourceType: 'GUIDE',
    competencyTags: [competency.strategy, competency.growth],
  },
  {
    title: 'Book of Mark Guide',
    description:
      'A guide exploring Jesus’ way of leadership through action, service, and sacrifice.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/guides/book-of-mark/',
    resourceType: 'GUIDE',
    competencyTags: [competency.delivery, competency.growth],
  },
  {
    title: 'Book of Amos Guide',
    description: 'A guide focused on justice, integrity, and confronting unhealthy systems.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/guides/book-of-amos/',
    resourceType: 'GUIDE',
    competencyTags: [competency.stakeholder, competency.delivery],
  },
  {
    title: 'Book of Deuteronomy Guide',
    description: 'A guide exploring covenant, memory, obedience, and disciplined planning.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/guides/book-of-deuteronomy/',
    resourceType: 'GUIDE',
    competencyTags: [competency.strategy, competency.growth],
  },
  {
    title: 'Joshua Overview Video',
    description: 'A BibleProject video on covenant faithfulness and courageous execution.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/videos/joshua/',
    resourceType: 'VIDEO',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    title: 'What Is the Sermon on the Mount?',
    description: 'An article exploring right relationships, wisdom, and the good life.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/articles/what-is-the-sermon-on-the-mount/',
    resourceType: 'ARTICLE',
    competencyTags: [competency.communication, competency.stakeholder, competency.growth],
  },
  {
    title: 'Who Wrote the Bible?',
    description: 'A BibleProject podcast episode on divine and human partnership in communication.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/podcasts/who-wrote-bible/',
    resourceType: 'PODCAST',
    competencyTags: [competency.communication, competency.growth],
  },
  {
    title: 'Holy Spirit Guide',
    description: 'A guide on the Spirit’s role in empowering wisdom, change, and growth.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/guides/holy-spirit/',
    resourceType: 'GUIDE',
    competencyTags: [competency.growth],
  },
  {
    title: 'Justice Video',
    description: 'A thematic BibleProject video about justice and active concern for others.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/videos/justice/',
    resourceType: 'VIDEO',
    competencyTags: [competency.stakeholder, competency.delivery],
  },
  {
    title: 'James Overview Video',
    description: 'A video exploring practical wisdom, speech, action, and mature faith.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/videos/james/',
    resourceType: 'VIDEO',
    competencyTags: [competency.communication, competency.delivery, competency.growth],
  },
  {
    title: 'What Is Righteousness? (And How You Do It)',
    description: 'A BibleProject video on doing right in concrete, embodied ways.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/videos/jesus-fulfills-the-law/',
    resourceType: 'VIDEO',
    competencyTags: [competency.delivery, competency.stakeholder],
  },
  {
    title: 'Matthew 7:1-2: Don’t Judge',
    description: 'A short video commentary on judgment, humility, and interpersonal posture.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/videos/matthew-7-1-2-dont-judge/',
    resourceType: 'VIDEO',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    title: 'Song of Songs Overview Video',
    description: 'A video on intimacy, covenant love, and relational wisdom.',
    provider: 'BibleProject',
    url: 'https://bibleproject.com/videos/song-songs/',
    resourceType: 'VIDEO',
    competencyTags: [competency.stakeholder, competency.growth],
  },
  {
    title: 'Foundations of Strategic Communications',
    description: 'A course on audience analysis, message design, and leadership communication.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/foundations-of-strategic-communications',
    resourceType: 'COURSE',
    competencyTags: [competency.communication, competency.strategy],
  },
  {
    title: 'Leadership Communication for Maximum Impact: Storytelling',
    description: 'A course on storytelling, personal branding, and communicating vision.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/leadership-storytelling',
    resourceType: 'COURSE',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    title: 'Stakeholder Management',
    description: 'A course on stakeholder analysis, expectations, and collaboration planning.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/stakeholder-management',
    resourceType: 'COURSE',
    competencyTags: [competency.stakeholder, competency.strategy],
  },
  {
    title: 'Strategic Planning and Execution',
    description: 'A course on analyzing, formulating, and implementing strategy.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/uva-darden-strategic-planning-execution',
    resourceType: 'COURSE',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    title: 'Project Management Communication, Stakeholders & Leadership',
    description: 'A project-focused course on communication, trust, and stakeholder relationships.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/project-management-communication-stakeholders-and-leadership',
    resourceType: 'COURSE',
    competencyTags: [competency.communication, competency.stakeholder, competency.delivery],
  },
  {
    title: 'Leading Through Effective Communication',
    description: 'A course on practical communication and leadership habits.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/leadingthrougheffectivecommunication',
    resourceType: 'COURSE',
    competencyTags: [competency.communication],
  },
  {
    title: 'Effective Stakeholder Engagement: A Strategic Approach',
    description:
      'A course connecting stakeholder analysis, prioritization, and communication planning.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/effective-stakeholder-engagement-a-strategic-approach',
    resourceType: 'COURSE',
    competencyTags: [competency.stakeholder, competency.strategy],
  },
  {
    title: 'Effective Communication for Leaders',
    description:
      'A course on clarity, trust, and alignment through strong workplace communication.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/effective-communication-for-leaders',
    resourceType: 'COURSE',
    competencyTags: [competency.communication],
  },
  {
    title: 'Business Strategy',
    description: 'A course on value creation, positioning, and sustainable strategic choices.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/strategy-business',
    resourceType: 'COURSE',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    title: 'High Performance Collaboration: Leadership, Teamwork, and Negotiation',
    description: 'A course on leadership style, team design, and collaboration.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/leadership-collaboration',
    resourceType: 'COURSE',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    title: 'Connected Leadership',
    description: 'A modern leadership course for alignment, empathy, and shared purpose in teams.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/connected-leadership',
    resourceType: 'COURSE',
    competencyTags: [competency.communication, competency.growth],
  },
  {
    title: 'Improving Communication Skills',
    description: 'A communication course focused on practical workplace influence and clarity.',
    provider: 'Coursera',
    url: 'https://www.coursera.org/learn/wharton-communication-skills',
    resourceType: 'COURSE',
    competencyTags: [competency.communication],
  },
  {
    title: 'Project Communications, Stakeholders & Leadership',
    description:
      'An edX course on leadership, communication, and stakeholder management in projects.',
    provider: 'edX',
    url: 'https://www.edx.org/learn/business-management/skillup-edtech-llc-project-communications-stakeholders-leadership',
    resourceType: 'COURSE',
    competencyTags: [competency.communication, competency.stakeholder, competency.delivery],
  },
  {
    title: 'Effective Communication for Program and Project Stakeholders and Teams',
    description: 'An edX course on communication structure for project stakeholders and teams.',
    provider: 'edX',
    url: 'https://www.edx.org/learn/business-communications/the-university-of-maryland-college-park-effective-communication-for-program-and-project-stakeholders-and-teams',
    resourceType: 'COURSE',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    title: 'Stakeholder Outreach: Effective Communication of Complex Environmental Threats',
    description: 'A course on stakeholder outreach, communication planning, and engagement.',
    provider: 'edX',
    url: 'https://www.edx.org/learn/environmental-science/the-university-of-maryland-college-park-stakeholder-outreach-effective-communication-of-complex-environmental-threats',
    resourceType: 'COURSE',
    competencyTags: [competency.communication, competency.stakeholder, competency.strategy],
  },
  {
    title: 'Project Lifecycle and Risk Management',
    description: 'An edX course on managing risk, lifecycle communication, and project discipline.',
    provider: 'edX',
    url: 'https://www.edx.org/learn/business-management/skillup-edtech-llc-project-lifecycle-and-risk-management',
    resourceType: 'COURSE',
    competencyTags: [competency.delivery, competency.strategy],
  },
  {
    title: 'Leading People Through Change',
    description: 'A course on change leadership, communication plans, and commitment building.',
    provider: 'edX',
    url: 'https://www.edx.org/learn/leadership/university-of-toronto-leading-people-through-change',
    resourceType: 'COURSE',
    competencyTags: [competency.growth, competency.communication, competency.stakeholder],
  },
  {
    title:
      'The Program Manager – Applying Power Skills and Digital Enablers to Create Continual Change',
    description: 'A course on power skills, communication, and leading continual change.',
    provider: 'edX',
    url: 'https://www.edx.org/learn/leadership/the-university-of-maryland-college-park-the-program-manager-applying-power-skills-and-digital-enablers-to-create-continual-change',
    resourceType: 'COURSE',
    competencyTags: [competency.growth, competency.delivery, competency.communication],
  },
  {
    title: 'How to Develop Effective Communication Skills',
    description: 'An edX guide on building a strategic communications leadership approach.',
    provider: 'edX',
    url: 'https://www.edx.org/resources/effective-communication-skills',
    resourceType: 'ARTICLE',
    competencyTags: [competency.communication],
  },
  {
    title: 'Learn International Project Management with Online Courses',
    description:
      'An edX guide with emphasis on strategic communication and stakeholder relationships.',
    provider: 'edX',
    url: 'https://www.edx.org/learn/international-project-management/',
    resourceType: 'ARTICLE',
    competencyTags: [competency.strategy, competency.stakeholder],
  },
  {
    title: 'Church Leadership & Ministry',
    description: 'RightNow Media blog collection on leadership, planning, and ministry health.',
    provider: 'RightNow Media',
    url: 'https://www.rightnowmedia.org/blog-category/church-leadership-ministry',
    resourceType: 'ARTICLE',
    competencyTags: [competency.strategy, competency.stakeholder, competency.growth],
  },
  {
    title: 'Global Reach',
    description:
      'RightNow Media page highlighting global content and leadership training use cases.',
    provider: 'RightNow Media',
    url: 'https://www.rightnowmedia.org/us/global',
    resourceType: 'VIDEO_SERIES',
    competencyTags: [competency.stakeholder, competency.growth],
  },
  {
    title: 'How to Take a Sabbatical',
    description: 'A RightNow Media article on rest, reflection, prayer, and renewal.',
    provider: 'RightNow Media',
    url: 'https://www.rightnowmedia.org/blog/how-to-take-a-sabbatical',
    resourceType: 'ARTICLE',
    competencyTags: [competency.growth],
  },
  {
    title: 'Christian Living & Spiritual Growth',
    description: 'RightNow Media blog collection on spiritual practices and steady formation.',
    provider: 'RightNow Media',
    url: 'https://www.rightnowmedia.org/blog-category/christian-living-spiritual-growth',
    resourceType: 'ARTICLE',
    competencyTags: [competency.growth],
  },
  {
    title: 'Small Groups & Discipleship',
    description:
      'A RightNow Media blog collection on conversation, vulnerability, and group health.',
    provider: 'RightNow Media',
    url: 'https://www.rightnowmedia.org/blog-category/small-groups-discipleship',
    resourceType: 'ARTICLE',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    title: 'Small Group Resources',
    description:
      'RightNow Media resource collection focused on connection, facilitation, and strategy.',
    provider: 'RightNow Media',
    url: 'https://www.rightnowmedia.org/blog-tag/small-group-resources',
    resourceType: 'ARTICLE',
    competencyTags: [competency.communication, competency.stakeholder, competency.strategy],
  },
  {
    title: 'RightNow Media Around the World',
    description:
      'A blog collection highlighting international content and leadership impact stories.',
    provider: 'RightNow Media',
    url: 'https://www.rightnowmedia.org/blog-tag/rightnow-media-around-the-world',
    resourceType: 'ARTICLE',
    competencyTags: [competency.stakeholder, competency.growth],
  },
  {
    title: 'Groups',
    description:
      'RightNow Media groups page with collaboration and communication workflows for leaders.',
    provider: 'RightNow Media',
    url: 'https://www.rightnowmedia.org/us/groups',
    resourceType: 'TOOL',
    competencyTags: [competency.communication, competency.strategy],
  },
  {
    title: 'Your Strategy Needs a Strategy',
    description: 'A TED talk on matching strategy approaches to changing environments.',
    provider: 'TED',
    url: 'https://www.ted.com/talks/martin_reeves_your_strategy_needs_a_strategy',
    resourceType: 'VIDEO',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    title: 'How Adaptability Will Help You Deal With Change',
    description: 'A TEDx talk on adaptability and high performance during change.',
    provider: 'TED',
    url: 'https://www.ted.com/talks/jennifer_jones_how_adaptability_will_help_you_deal_with_change',
    resourceType: 'VIDEO',
    competencyTags: [competency.growth, competency.delivery],
  },
  {
    title: 'The Role of Research in Lifelong Skill Development',
    description: 'A TED talk on lifelong learning, adaptation, and critical thinking.',
    provider: 'TED',
    url: 'https://www.ted.com/talks/alex_kroumov_the_role_of_research_in_lifelong_skill_development',
    resourceType: 'VIDEO',
    competencyTags: [competency.growth],
  },
  {
    title: 'Blurring the Boundaries Between Humans, Technology and Biology',
    description:
      'A TEDx talk that touches adaptability, trust, empathy, and collaborative futures.',
    provider: 'TED',
    url: 'https://www.ted.com/talks/arndt_pechstein_how_to_create_a_future_we_want_blurring_the_boundaries_between_humans_technology_and_biology',
    resourceType: 'VIDEO',
    competencyTags: [competency.growth, competency.communication],
  },
  {
    title: 'Changing Education Paradigms',
    description: 'A TED talk that challenges old assumptions and encourages new learning models.',
    provider: 'TED',
    url: 'https://www.ted.com/talks/sir_ken_robinson_changing_education_paradigms',
    resourceType: 'VIDEO',
    competencyTags: [competency.growth],
  },
];

const supplementalScriptures: Array<{
  reference: string;
  description: string;
  competencyTags: string[];
}> = [
  {
    reference: 'Genesis 41:33-40',
    description: 'Planning, stewardship, and preparing wisely for future constraints.',
    competencyTags: [competency.strategy],
  },
  {
    reference: 'Exodus 18:13-26',
    description: 'Delegation, sustainable leadership structures, and shared responsibility.',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    reference: 'Joshua 1:1-9',
    description: 'Courage, clarity of purpose, and disciplined execution.',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    reference: '1 Chronicles 12:32',
    description: 'Understanding the times and choosing an informed course of action.',
    competencyTags: [competency.strategy],
  },
  {
    reference: 'Nehemiah 4:6-23',
    description: 'Adapting a plan while protecting people and sustaining delivery.',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    reference: 'Proverbs 15:22',
    description: 'Strengthening plans through counsel and multiple perspectives.',
    competencyTags: [competency.strategy, competency.stakeholder],
  },
  {
    reference: 'Proverbs 16:9',
    description: 'Planning responsibly while remaining open to redirection.',
    competencyTags: [competency.strategy, competency.growth],
  },
  {
    reference: 'Proverbs 20:18',
    description: 'Establishing plans through consultation and sound advice.',
    competencyTags: [competency.strategy, competency.stakeholder],
  },
  {
    reference: 'Proverbs 21:5',
    description: 'Diligent planning, patience, and avoiding hurried decisions.',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    reference: 'Habakkuk 2:2-3',
    description: 'Writing a vision clearly enough for others to act on it.',
    competencyTags: [competency.strategy, competency.communication],
  },
  {
    reference: 'Matthew 7:24-27',
    description: 'Building plans and practice on durable foundations.',
    competencyTags: [competency.strategy, competency.delivery],
  },
  {
    reference: 'Acts 15:22-35',
    description: 'Making collaborative decisions and communicating them clearly.',
    competencyTags: [competency.strategy, competency.communication],
  },

  {
    reference: 'Proverbs 12:18',
    description: 'Choosing words that heal rather than wound.',
    competencyTags: [competency.communication],
  },
  {
    reference: 'Proverbs 18:13',
    description: 'Listening fully before responding or reaching a conclusion.',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    reference: 'Proverbs 18:21',
    description: 'Recognizing the constructive and destructive power of speech.',
    competencyTags: [competency.communication],
  },
  {
    reference: 'Proverbs 25:11-12',
    description: 'Timely communication and receiving wise correction.',
    competencyTags: [competency.communication, competency.growth],
  },
  {
    reference: 'Ecclesiastes 3:7',
    description: 'Discernment about when to speak and when to listen.',
    competencyTags: [competency.communication],
  },
  {
    reference: 'Matthew 5:23-24',
    description: 'Taking initiative to repair communication and restore relationships.',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    reference: 'Matthew 18:15-17',
    description: 'A structured approach to difficult and restorative conversations.',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    reference: 'Luke 6:31',
    description: 'Using empathy and reciprocity in everyday interaction.',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    reference: 'John 1:14',
    description: 'Holding truth and grace together in communication.',
    competencyTags: [competency.communication],
  },
  {
    reference: 'Ephesians 4:25-32',
    description: 'Truthful, constructive communication and healthy conflict resolution.',
    competencyTags: [competency.communication, competency.stakeholder],
  },
  {
    reference: 'Colossians 4:6',
    description: 'Communicating graciously and responding appropriately.',
    competencyTags: [competency.communication],
  },
  {
    reference: 'James 1:19-20',
    description: 'Listening quickly, speaking carefully, and managing anger.',
    competencyTags: [competency.communication, competency.growth],
  },

  {
    reference: 'Ruth 1:16-18',
    description: 'Commitment, loyalty, and presence in a trusted relationship.',
    competencyTags: [competency.stakeholder],
  },
  {
    reference: '1 Samuel 18:1-4',
    description: 'Trust, mutual commitment, and covenant friendship.',
    competencyTags: [competency.stakeholder],
  },
  {
    reference: '2 Samuel 9:1-13',
    description: 'Honoring commitments and treating stakeholders with dignity.',
    competencyTags: [competency.stakeholder, competency.delivery],
  },
  {
    reference: 'Proverbs 17:17',
    description: 'Consistency and reliability in relationships during difficulty.',
    competencyTags: [competency.stakeholder],
  },
  {
    reference: 'Proverbs 27:9',
    description: 'The value of sincere counsel within trusted relationships.',
    competencyTags: [competency.stakeholder, competency.communication],
  },
  {
    reference: 'Matthew 20:25-28',
    description: 'Serving others rather than using authority for control.',
    competencyTags: [competency.stakeholder, competency.growth],
  },
  {
    reference: 'Mark 2:1-12',
    description: 'Collaboration, persistence, and removing barriers for others.',
    competencyTags: [competency.stakeholder, competency.delivery],
  },
  {
    reference: 'Luke 10:25-37',
    description: 'Compassionate action across social and organizational boundaries.',
    competencyTags: [competency.stakeholder],
  },
  {
    reference: 'John 13:1-17',
    description: 'Servant leadership expressed through practical care.',
    competencyTags: [competency.stakeholder, competency.growth],
  },
  {
    reference: 'Romans 12:9-18',
    description: 'Respect, empathy, hospitality, and peaceable relationships.',
    competencyTags: [competency.stakeholder, competency.communication],
  },
  {
    reference: 'Galatians 6:1-2',
    description: 'Restoration, shared burdens, and responsible support.',
    competencyTags: [competency.stakeholder, competency.growth],
  },
  {
    reference: '1 Peter 4:8-10',
    description: 'Hospitality, service, and stewarding strengths for others.',
    competencyTags: [competency.stakeholder, competency.delivery],
  },

  {
    reference: 'Genesis 39:2-6',
    description: 'Trustworthy stewardship and consistent execution.',
    competencyTags: [competency.delivery],
  },
  {
    reference: 'Exodus 35:30-35',
    description: 'Applying skill, craftsmanship, and teaching to excellent work.',
    competencyTags: [competency.delivery, competency.growth],
  },
  {
    reference: 'Nehemiah 6:1-16',
    description: 'Maintaining focus and finishing important work despite distraction.',
    competencyTags: [competency.delivery],
  },
  {
    reference: 'Proverbs 6:6-11',
    description: 'Initiative, preparation, and disciplined effort.',
    competencyTags: [competency.delivery],
  },
  {
    reference: 'Proverbs 10:4-5',
    description: 'Diligence, timing, and responsibility for results.',
    competencyTags: [competency.delivery],
  },
  {
    reference: 'Proverbs 22:29',
    description: 'Developing skill and excellence through sustained practice.',
    competencyTags: [competency.delivery, competency.growth],
  },
  {
    reference: 'Daniel 6:1-5',
    description: 'Reliability, integrity, and accountability in public responsibility.',
    competencyTags: [competency.delivery, competency.growth],
  },
  {
    reference: 'Matthew 5:14-16',
    description: 'Making good work visible through its benefit to others.',
    competencyTags: [competency.delivery, competency.stakeholder],
  },
  {
    reference: 'Matthew 25:14-30',
    description: 'Stewardship, initiative, and accountability for entrusted resources.',
    competencyTags: [competency.delivery],
  },
  {
    reference: 'Luke 16:10-12',
    description: 'Faithfulness and accountability in responsibilities of every size.',
    competencyTags: [competency.delivery],
  },
  {
    reference: '1 Corinthians 3:6-9',
    description: 'Understanding contribution, collaboration, and outcomes.',
    competencyTags: [competency.delivery, competency.stakeholder],
  },
  {
    reference: '2 Timothy 2:15',
    description: 'Careful preparation and competent execution.',
    competencyTags: [competency.delivery, competency.growth],
  },

  {
    reference: 'Psalm 139:23-24',
    description: 'Reflective self-examination and openness to correction.',
    competencyTags: [competency.growth],
  },
  {
    reference: 'Proverbs 1:5',
    description: 'Continual learning and increasing wise guidance.',
    competencyTags: [competency.growth],
  },
  {
    reference: 'Proverbs 9:9',
    description: 'How teachability compounds wisdom and capability.',
    competencyTags: [competency.growth],
  },
  {
    reference: 'Proverbs 19:20',
    description: 'Receiving advice and correction for long-term growth.',
    competencyTags: [competency.growth],
  },
  {
    reference: 'Daniel 1:17-20',
    description: 'Learning, disciplined development, and applying knowledge well.',
    competencyTags: [competency.growth, competency.delivery],
  },
  {
    reference: 'Matthew 11:28-30',
    description: 'Learning a sustainable way of working and leading.',
    competencyTags: [competency.growth],
  },
  {
    reference: 'Romans 5:3-5',
    description: 'Developing perseverance and character through difficulty.',
    competencyTags: [competency.growth],
  },
  {
    reference: 'Romans 12:1-2',
    description: 'Renewing thought patterns and discerning better choices.',
    competencyTags: [competency.growth, competency.strategy],
  },
  {
    reference: '1 Corinthians 9:24-27',
    description: 'Purposeful practice, focus, and personal discipline.',
    competencyTags: [competency.growth, competency.delivery],
  },
  {
    reference: 'Philippians 3:12-14',
    description: 'Learning from the past while pressing toward future growth.',
    competencyTags: [competency.growth],
  },
  {
    reference: '1 Thessalonians 5:21',
    description: 'Testing ideas carefully and retaining what is good.',
    competencyTags: [competency.growth, competency.strategy],
  },
  {
    reference: '2 Peter 1:5-8',
    description: 'A practical progression of character and professional maturity.',
    competencyTags: [competency.growth],
  },
];

const resources: ResourceSeed[] = [
  ...baseResources,
  ...supplementalScriptures.map(({ reference, description, competencyTags }) => ({
    title: reference,
    description,
    provider: 'BibleGateway',
    url: `https://www.biblegateway.com/passage/?search=${encodeURIComponent(reference)}&version=NIV`,
    resourceType: 'SCRIPTURE',
    competencyTags,
  })),
];

export async function seedLearningResources(): Promise<void> {
  let created = 0;
  let updated = 0;

  for (const resource of resources) {
    const existing = await prisma.learningResource.findFirst({
      where: { url: resource.url },
      select: { id: true },
    });

    if (existing) {
      await prisma.learningResource.update({
        where: { id: existing.id },
        data: {
          title: resource.title,
          description: resource.description,
          provider: resource.provider,
          resourceType: resource.resourceType,
          competencyTags: resource.competencyTags,
          isActive: true,
        },
      });
      updated += 1;
      continue;
    }

    await prisma.learningResource.create({
      data: {
        title: resource.title,
        description: resource.description,
        provider: resource.provider,
        url: resource.url,
        resourceType: resource.resourceType,
        competencyTags: resource.competencyTags,
        isActive: true,
      },
    });
    created += 1;
  }

  logger.info(
    { created, updated, totalSeeded: resources.length },
    'Learning resources seeded successfully',
  );
}
