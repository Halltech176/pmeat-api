import { NotFoundError } from '../../common/errors/http.errors';
import { CreateAssessmentDto, UpdateAssessmentDto } from './assessment.dto';
import { AssessmentRepository } from './assessment.repository';

export const AssessmentService = {
  getAssessments(params: Record<string, unknown>) {
    return AssessmentRepository.findAll(params);
  },

  async getAssessmentById(id: string) {
    const record = await AssessmentRepository.findById(id);
    if (!record) throw NotFoundError('Assessment not found');
    return record;
  },

  createAssessment(dto: CreateAssessmentDto) {
    return AssessmentRepository.create(dto);
  },

  async updateAssessment(id: string, dto: UpdateAssessmentDto) {
    const record = await AssessmentRepository.update(id, dto);
    if (!record) throw NotFoundError('Assessment not found');
    return record;
  },

  async deleteAssessment(id: string) {
    const record = await AssessmentRepository.softDelete(id);
    if (!record) throw NotFoundError('Assessment not found');
    return record;
  },
};
