export interface RecordedJob {
  event: string;
  data: unknown;
}
export const mockEmailService = {
  sent: [] as unknown[],
  send(data: unknown) {
    this.sent.push(data);
    return Promise.resolve();
  },
};
export const mockQueueService = {
  jobs: [] as RecordedJob[],
  dispatch(event: string, data: unknown) {
    this.jobs.push({ event, data });
    return Promise.resolve();
  },
  clear() {
    this.jobs = [];
  },
};
