import { IAssessmentCycle } from './assessment-cycles.dto';

export type SerializedAssessmentCycle = Omit<IAssessmentCycle, 'regionId'>;

export function serializeAssessmentCycle(cycle: IAssessmentCycle): SerializedAssessmentCycle;
export function serializeAssessmentCycle(cycle: null): null;
export function serializeAssessmentCycle(cycle: IAssessmentCycle | null): SerializedAssessmentCycle | null;
export function serializeAssessmentCycle(
  cycle: IAssessmentCycle | null,
): SerializedAssessmentCycle | null {
  if (!cycle) return null;
  const rest: Partial<IAssessmentCycle> = { ...cycle };
  delete rest.regionId;
  return rest as SerializedAssessmentCycle;
}

export function serializeAssessmentCycles(cycles: IAssessmentCycle[]): SerializedAssessmentCycle[] {
  return cycles.map((cycle) => serializeAssessmentCycle(cycle));
}
