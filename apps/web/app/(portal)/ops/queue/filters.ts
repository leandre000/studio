/** What the queue can be narrowed to (FR-REV-002). An empty value leaves it out. */
export interface Filters {
  whose: 'mine' | 'all';
  state: string;
  course: string;
  module: string;
  standing: string;
  student: string;
  sort: string;
}

export const NO_FILTERS: Filters = {
  whose: 'all',
  state: 'open',
  course: '',
  module: '',
  standing: '',
  student: '',
  sort: 'oldest',
};
