import type { ElementCategory, SubjectDomain } from './types.ts';

export interface CategoryOption {
  value: ElementCategory;
  label: string;
  group: 'Documents & Writing' | 'Presentations, Design & Data';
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
    defaultCategory: 'documentation',
    examplePlaceholder: 'Project Technical Documentation',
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
  { value: 'research', label: 'Research Paper', group: 'Documents & Writing' },
  { value: 'writing', label: 'Essay / Written Document', group: 'Documents & Writing' },
  { value: 'report', label: 'Report / Policy Brief', group: 'Documents & Writing' },
  { value: 'literature', label: 'Literature Review', group: 'Documents & Writing' },
  { value: 'documentation', label: 'Project Documentation', group: 'Documents & Writing' },
  { value: 'case_study', label: 'Case Study', group: 'Documents & Writing' },
  { value: 'presentation', label: 'Presentation / Slides', group: 'Presentations, Design & Data' },
  { value: 'design', label: 'Design / Visual Prototype', group: 'Presentations, Design & Data' },
  { value: 'media', label: 'Media / Creative Work', group: 'Presentations, Design & Data' },
  { value: 'experiment', label: 'Lab / Field Study', group: 'Presentations, Design & Data' },
  { value: 'methodology', label: 'Methodology & Protocol', group: 'Presentations, Design & Data' },
  { value: 'analysis', label: 'Data Analysis', group: 'Presentations, Design & Data' },
  { value: 'dataset', label: 'Dataset / Survey', group: 'Presentations, Design & Data' },
];

export const ALL_ELEMENT_CATEGORIES: ElementCategory[] = CATEGORY_OPTIONS.map((c) => c.value);

const LEGACY_CATEGORY_LABELS: Record<string, string> = {
  architecture: 'Project Specification',
  backend: 'Technical Report',
  frontend: 'Visual Layout',
  database: 'Data Model Document',
  security: 'Compliance & Ethics Review',
};

export function getCategoryLabel(value: string): string {
  return (
    CATEGORY_OPTIONS.find((c) => c.value === value)?.label ??
    LEGACY_CATEGORY_LABELS[value] ??
    value.replace(/_/g, ' ')
  );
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
