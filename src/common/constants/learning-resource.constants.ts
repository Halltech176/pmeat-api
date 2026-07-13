export const competencyTagValues = [
  'partnership-strategy-and-planning',
  'communication-and-collaboration',
  'stakeholder-engagement-and-relationship-management',
  'delivery-accountability-and-impact',
  'learning-adaptation-and-professional-growth',
] as const;

export type CompetencyTag = (typeof competencyTagValues)[number];

export const learningResourceTypeValues = [
  'ARTICLE',
  'AUDIO',
  'COURSE',
  'DOCUMENT',
  'GUIDE',
  'IMAGE',
  'LINK',
  'PODCAST',
  'SCRIPTURE',
  'TOOL',
  'VIDEO',
  'VIDEO_SERIES',
] as const;

export type LearningResourceType = (typeof learningResourceTypeValues)[number];

const aliases: Array<{ tag: CompetencyTag; patterns: RegExp[] }> = [
  {
    tag: 'partnership-strategy-and-planning',
    patterns: [/strateg/i, /planning/i, /alignment/i, /sustainab/i, /next steps/i],
  },
  {
    tag: 'communication-and-collaboration',
    patterns: [/communicat/i, /collaborat/i],
  },
  {
    tag: 'stakeholder-engagement-and-relationship-management',
    patterns: [/stakeholder/i, /relationship/i, /partnership practice/i, /equity/i],
  },
  {
    tag: 'delivery-accountability-and-impact',
    patterns: [/deliver/i, /accountab/i, /execution/i, /outcome/i, /risk/i, /safeguard/i],
  },
  {
    tag: 'learning-adaptation-and-professional-growth',
    patterns: [/learn/i, /adapt/i, /growth/i, /development/i, /integrity/i],
  },
];

const exactAliases: Record<string, CompetencyTag> = {
  'strategic alignment': 'partnership-strategy-and-planning',
  'sustainability and next steps': 'partnership-strategy-and-planning',
  'communication quality': 'communication-and-collaboration',
  'stakeholder engagement and relationships': 'stakeholder-engagement-and-relationship-management',
  'relationship management': 'stakeholder-engagement-and-relationship-management',
  'equity and partnership practice': 'stakeholder-engagement-and-relationship-management',
  'execution and accountability': 'delivery-accountability-and-impact',
  'outcome contribution': 'delivery-accountability-and-impact',
  'risk and safeguarding': 'delivery-accountability-and-impact',
  'learning integrity and growth': 'learning-adaptation-and-professional-growth',
  'impact and development': 'learning-adaptation-and-professional-growth',
  'adaptability and learning': 'learning-adaptation-and-professional-growth',
};

export function canonicalCompetencyTag(value: string): CompetencyTag | null {
  const normalized = value.trim().toLowerCase();
  const exact = competencyTagValues.find((tag) => tag === normalized);
  if (exact) return exact;
  if (exactAliases[normalized]) return exactAliases[normalized];
  return (
    aliases.find(({ patterns }) => patterns.some((pattern) => pattern.test(value)))?.tag ?? null
  );
}
