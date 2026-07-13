import { canonicalCompetencyTag } from './learning-resource.constants';

describe('canonicalCompetencyTag', () => {
  it.each([
    ['Partnership Strategy and Planning', 'partnership-strategy-and-planning'],
    ['Strategic Alignment', 'partnership-strategy-and-planning'],
    ['Sustainability and Next Steps', 'partnership-strategy-and-planning'],
    ['Communication Quality', 'communication-and-collaboration'],
    [
      'Stakeholder Engagement and Relationships',
      'stakeholder-engagement-and-relationship-management',
    ],
    ['Relationship Management', 'stakeholder-engagement-and-relationship-management'],
    ['Equity and Partnership Practice', 'stakeholder-engagement-and-relationship-management'],
    ['Delivery Accountability and Impact', 'delivery-accountability-and-impact'],
    ['Execution and Accountability', 'delivery-accountability-and-impact'],
    ['Risk and Safeguarding', 'delivery-accountability-and-impact'],
    ['Learning Integrity and Growth', 'learning-adaptation-and-professional-growth'],
    ['Adaptability and Learning', 'learning-adaptation-and-professional-growth'],
    ['Impact and Development', 'learning-adaptation-and-professional-growth'],
  ])('maps %s to %s', (title, expected) => {
    expect(canonicalCompetencyTag(title)).toBe(expected);
  });
});
