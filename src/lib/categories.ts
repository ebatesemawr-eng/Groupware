import type { ElementCategory, SubjectDomain } from './types.ts';

export interface CategoryOption {
  value: ElementCategory;
  label: string;
  group: 'Universal Deliverables' | 'Science & Analysis' | 'Computing & Technical';
}

export interface SubjectDomainOption {
  value: SubjectDomain;
  label: string;
  defaultCategory: ElementCategory;
  examplePlaceholder: string;
}

export const SUBJECT_DOMAINS: SubjectDomainOption[] = [
  {
    value: 'general',
    label: 'All Subjects / General',
    defaultCategory: 'research',
    examplePlaceholder: 'Community Sustainability Proposal',
  },
  {
    value: 'computing',
    label: 'IT, CS & Engineering',
    defaultCategory: 'architecture',
    examplePlaceholder: 'Distributed Task Scheduler',
  },
  {
    value: 'science',
    label: 'Biology, Chemistry & Physics',
    defaultCategory: 'experiment',
    examplePlaceholder: 'Water Quality Lab Investigation',
  },
  {
    value: 'business',
    label: 'Business, Economics & Finance',
    defaultCategory: 'case_study',
    examplePlaceholder: 'Market Entry Feasibility Study',
  },
  {
    value: 'humanities',
    label: 'Humanities, Law & Literature',
    defaultCategory: 'writing',
    examplePlaceholder: 'Comparative Policy Brief',
  },
  {
    value: 'health',
    label: 'Medicine & Health Sciences',
    defaultCategory: 'methodology',
    examplePlaceholder: 'Clinical Protocol Review',
  },
  {
    value: 'arts',
    label: 'Design, Media & Architecture',
    defaultCategory: 'design',
    examplePlaceholder: 'Urban Plaza Concept Board',
  },
  {
    value: 'engineering',
    label: 'Civil, Mech & Electrical Eng.',
    defaultCategory: 'analysis',
    examplePlaceholder: 'Solar Microgrid Load Study',
  },
];

export const CATEGORY_OPTIONS: CategoryOption[] = [
  { value: 'research', label: 'Research', group: 'Universal Deliverables' },
  { value: 'writing', label: 'Essay / Writing', group: 'Universal Deliverables' },
  { value: 'report', label: 'Report / Brief', group: 'Universal Deliverables' },
  { value: 'presentation', label: 'Presentation / Slides', group: 'Universal Deliverables' },
  { value: 'literature', label: 'Literature Review', group: 'Universal Deliverables' },
  { value: 'case_study', label: 'Case Study', group: 'Universal Deliverables' },
  { value: 'design', label: 'Design / Prototype', group: 'Universal Deliverables' },
  { value: 'media', label: 'Media / Creative', group: 'Universal Deliverables' },
  { value: 'documentation', label: 'Documentation', group: 'Universal Deliverables' },
  { value: 'experiment', label: 'Experiment / Lab', group: 'Science & Analysis' },
  { value: 'methodology', label: 'Methodology', group: 'Science & Analysis' },
  { value: 'analysis', label: 'Data Analysis', group: 'Science & Analysis' },
  { value: 'dataset', label: 'Dataset / Survey', group: 'Science & Analysis' },
  { value: 'architecture', label: 'System Architecture', group: 'Computing & Technical' },
  { value: 'backend', label: 'Backend / API', group: 'Computing & Technical' },
  { value: 'frontend', label: 'Frontend / UI', group: 'Computing & Technical' },
  { value: 'database', label: 'Database Schema', group: 'Computing & Technical' },
  { value: 'security', label: 'Security & Ethics', group: 'Computing & Technical' },
];

export const ALL_ELEMENT_CATEGORIES: ElementCategory[] = CATEGORY_OPTIONS.map((c) => c.value);

export function getCategoryLabel(value: string): string {
  return CATEGORY_OPTIONS.find((c) => c.value === value)?.label ?? value.replace(/_/g, ' ');
}

export function getSubjectLabel(value?: SubjectDomain): string {
  if (!value) return 'All Subjects';
  return SUBJECT_DOMAINS.find((d) => d.value === value)?.label ?? 'All Subjects';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
