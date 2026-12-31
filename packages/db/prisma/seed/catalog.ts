export type Family = 'engineering' | 'physical' | 'finance' | 'care' | 'people' | 'commercial' | 'operations' | 'creative' | 'knowledge' | 'leadership';

/** [industry, domain, specialisation, role, family, skills, supportsCoding] */
type Row = readonly [string, string, string, string, Family, readonly string[], boolean?];

export const roles: readonly Row[] = [
  ['Information Technology', 'Infrastructure', 'Systems Administration', 'System Administrator', 'engineering', ['Linux', 'Windows Server', 'Networking', 'Shell Scripting'], true],
  ['Information Technology', 'Support', 'Service Desk', 'IT Support Engineer', 'operations', ['Troubleshooting', 'Networking', 'ITIL', 'Customer Communication']],
  ['Software Development', 'Web Engineering', 'Backend', 'Backend Developer', 'engineering', ['API Design', 'SQL', 'System Design', 'Testing'], true],
  ['Software Development', 'Web Engineering', 'Frontend', 'Frontend Developer', 'engineering', ['JavaScript', 'React', 'CSS', 'Web Accessibility'], true],
  ['Software Development', 'Quality Engineering', 'Test Automation', 'QA Automation Engineer', 'engineering', ['Test Design', 'Test Automation', 'API Testing', 'SQL'], true],
  ['Artificial Intelligence and Machine Learning', 'Applied Machine Learning', 'Model Development', 'Machine Learning Engineer', 'engineering', ['Python', 'Model Evaluation', 'Feature Engineering', 'Model Deployment'], true],
  ['Data Science and Analytics', 'Analytics', 'Business Intelligence', 'Data Analyst', 'engineering', ['SQL', 'Statistics', 'Data Visualisation', 'Spreadsheets'], true],
  ['Data Science and Analytics', 'Data Science', 'Predictive Modelling', 'Data Scientist', 'engineering', ['Python', 'Statistics', 'Experiment Design', 'Machine Learning'], true],
  ['Cybersecurity', 'Security Operations', 'Threat Detection', 'Security Analyst', 'engineering', ['Incident Response', 'SIEM', 'Network Security', 'Threat Modelling']],
  ['Cloud Computing and DevOps', 'Platform Engineering', 'Reliability', 'DevOps Engineer', 'engineering', ['CI/CD', 'Containers', 'Infrastructure as Code', 'Observability'], true],
  ['Banking and Finance', 'Retail Banking', 'Lending', 'Credit Analyst', 'finance', ['Credit Risk', 'Financial Statement Analysis', 'Regulatory Awareness', 'Spreadsheets']],
  ['Banking and Finance', 'Corporate Finance', 'Financial Planning', 'Financial Analyst', 'finance', ['Financial Modelling', 'Budgeting', 'Variance Analysis', 'Spreadsheets']],
  ['Accounting and Taxation', 'Accounting', 'Financial Accounting', 'Accountant', 'finance', ['Bookkeeping', 'Reconciliation', 'GST', 'Accounting Standards']],
  ['Accounting and Taxation', 'Taxation', 'Direct Tax', 'Tax Consultant', 'finance', ['Income Tax', 'Tax Compliance', 'GST', 'Client Advisory']],
  ['Healthcare', 'Hospital Services', 'Administration', 'Hospital Administrator', 'operations', ['Patient Flow', 'Healthcare Compliance', 'Budgeting', 'Vendor Management']],
  ['Healthcare', 'Allied Health', 'Physiotherapy', 'Physiotherapist', 'care', ['Patient Assessment', 'Treatment Planning', 'Clinical Documentation', 'Patient Education']],
  ['Nursing', 'Clinical Nursing', 'Acute Care', 'Staff Nurse', 'care', ['Patient Assessment', 'Medication Safety', 'Infection Control', 'Clinical Documentation']],
  ['Pharmaceuticals', 'Quality', 'Quality Assurance', 'Pharmaceutical QA Officer', 'physical', ['GMP', 'Deviation Management', 'Documentation Control', 'Audit Readiness']],
  ['Human Resources', 'Talent', 'Recruitment', 'Talent Acquisition Specialist', 'people', ['Sourcing', 'Structured Interviewing', 'Stakeholder Management', 'Employment Law']],
  ['Human Resources', 'People Operations', 'Business Partnering', 'HR Business Partner', 'people', ['Employee Relations', 'Performance Management', 'Employment Law', 'Workforce Planning']],
  ['Sales and Marketing', 'Sales', 'Business Development', 'Business Development Executive', 'commercial', ['Prospecting', 'Negotiation', 'Pipeline Management', 'CRM']],
  ['Digital Marketing', 'Performance Marketing', 'Paid Media', 'Performance Marketing Specialist', 'commercial', ['Campaign Planning', 'Attribution', 'Paid Search', 'Landing Page Optimisation']],
  ['Digital Marketing', 'Organic Growth', 'Search', 'SEO Specialist', 'commercial', ['Technical SEO', 'Keyword Research', 'Content Strategy', 'Web Analytics']],
  ['Civil Engineering', 'Construction', 'Site Execution', 'Site Engineer', 'physical', ['Quantity Estimation', 'Concrete Technology', 'Site Safety', 'Drawing Interpretation']],
  ['Mechanical Engineering', 'Design', 'Product Design', 'Mechanical Design Engineer', 'physical', ['CAD', 'Tolerancing', 'Material Selection', 'Failure Analysis']],
  ['Electrical Engineering', 'Power Systems', 'Maintenance', 'Electrical Maintenance Engineer', 'physical', ['Power Distribution', 'Protection Systems', 'Electrical Safety', 'Preventive Maintenance']],
  ['Manufacturing', 'Production', 'Shop Floor', 'Production Supervisor', 'physical', ['Lean Manufacturing', 'Production Planning', 'Root Cause Analysis', 'Workplace Safety']],
  ['Automobile', 'Service', 'Vehicle Diagnostics', 'Automobile Service Engineer', 'physical', ['Vehicle Diagnostics', 'Electric Vehicle Safety', 'Service Planning', 'Customer Communication']],
  ['Architecture', 'Building Design', 'Residential', 'Architect', 'creative', ['Space Planning', 'Building Codes', 'BIM', 'Client Presentation']],
  ['Education and Teaching', 'School Education', 'Secondary', 'Secondary School Teacher', 'knowledge', ['Lesson Planning', 'Classroom Management', 'Assessment Design', 'Inclusive Teaching']],
  ['Legal', 'Corporate Law', 'Contracts', 'Legal Associate', 'knowledge', ['Contract Drafting', 'Legal Research', 'Due Diligence', 'Regulatory Awareness']],
  ['Retail', 'Store Operations', 'Store Management', 'Store Manager', 'operations', ['Inventory Management', 'Merchandising', 'Sales Targets', 'Team Scheduling']],
  ['Hospitality', 'Hotels', 'Guest Services', 'Front Office Executive', 'commercial', ['Guest Relations', 'Reservations', 'Complaint Handling', 'Upselling']],
  ['Aviation', 'Cabin Services', 'Passenger Safety', 'Cabin Crew', 'care', ['Safety Procedures', 'Emergency Response', 'Passenger Service', 'Conflict De-escalation']],
  ['Supply Chain and Logistics', 'Planning', 'Demand Planning', 'Supply Chain Analyst', 'operations', ['Demand Forecasting', 'Inventory Management', 'Transport Planning', 'Spreadsheets']],
  ['Operations Management', 'Business Operations', 'Process Improvement', 'Operations Manager', 'leadership', ['Process Improvement', 'Capacity Planning', 'Budgeting', 'Performance Metrics']],
  ['Business Analysis', 'Requirements', 'Digital Products', 'Business Analyst', 'knowledge', ['Requirements Elicitation', 'Process Mapping', 'SQL', 'Stakeholder Management']],
  ['Product Management', 'Digital Products', 'Growth', 'Product Manager', 'knowledge', ['Product Discovery', 'Prioritisation', 'Product Metrics', 'Stakeholder Management']],
  ['Project Management', 'Delivery', 'Technology Projects', 'Project Manager', 'leadership', ['Project Planning', 'Risk Management', 'Budgeting', 'Agile Delivery']],
  ['Customer Support', 'Contact Centre', 'Customer Experience', 'Customer Support Executive', 'commercial', ['Customer Communication', 'Complaint Handling', 'CRM', 'Troubleshooting']],
  ['Administration', 'Office Administration', 'Executive Support', 'Executive Assistant', 'operations', ['Calendar Management', 'Business Writing', 'Vendor Management', 'Confidentiality']],
  ['Government Job Preparation', 'Civil Services', 'Personality Test', 'Civil Services Aspirant', 'knowledge', ['Public Administration', 'Current Affairs', 'Ethical Reasoning', 'Policy Analysis']],
  ['Government Job Preparation', 'Public Sector Banking', 'Officer Cadre', 'Bank Probationary Officer', 'finance', ['Banking Awareness', 'Current Affairs', 'Customer Communication', 'Regulatory Awareness']],
  ['Management and Leadership', 'General Management', 'Business Leadership', 'General Manager', 'leadership', ['Business Strategy', 'Budgeting', 'Change Management', 'Stakeholder Management']],
  ['Graphic Design', 'Visual Communication', 'Brand Design', 'Graphic Designer', 'creative', ['Typography', 'Brand Identity', 'Layout', 'Print Production']],
  ['UI/UX Design', 'Product Design', 'Interaction Design', 'Product Designer', 'creative', ['User Research', 'Interaction Design', 'Prototyping', 'Web Accessibility']],
  ['Fashion and Textile', 'Apparel', 'Design', 'Fashion Designer', 'creative', ['Pattern Making', 'Fabric Knowledge', 'Trend Research', 'Production Costing']],
  ['Entrepreneurship', 'Early Stage', 'Founding Team', 'Startup Founder', 'leadership', ['Business Strategy', 'Fundraising', 'Product Discovery', 'Unit Economics']],
];

/** slug: [name, description] */
export const competencies: Readonly<Record<string, readonly [string, string]>> = {
  'domain-knowledge': ['Domain knowledge', 'Accurate command of the concepts, standards and tools the role depends on.'],
  'problem-solving': ['Problem-solving', 'Frames a problem, weighs alternatives and reasons to a workable answer.'],
  'practical-application': ['Practical application', 'Turns knowledge into realistic steps, checks and outcomes.'],
  'communication': ['Communication clarity', 'Explains ideas in a clear, relevant and well-ordered way, whatever the language or accent.'],
  'learning-ability': ['Learning ability', 'Shows how they acquire new knowledge and respond to feedback.'],
  'collaboration': ['Collaboration', 'Works constructively with others and handles disagreement.'],
  'ownership': ['Ownership and impact', 'Describes their own contribution, decisions and measurable results.'],
  'leadership': ['Leadership', 'Sets direction, develops people and takes accountability for a team.'],
  'strategy': ['Strategic thinking', 'Connects decisions to long-term outcomes, budget and trade-offs.'],
  'risk-quality': ['Risk, quality and safety', 'Anticipates what can go wrong and applies suitable controls.'],
  'technical-design': ['Technical design', 'Designs solutions and justifies trade-offs in reliability, cost and maintainability.'],
  'customer-focus': ['Customer focus', 'Understands the needs of customers, patients, learners or users and responds to them.'],
  'ethics': ['Professional judgement', 'Applies ethical, legal and confidentiality expectations to real decisions.'],
  'craft': ['Creative craft', 'Makes deliberate design choices and explains them against a brief.'],
};

const early = { 'domain-knowledge': 30, 'problem-solving': 20, communication: 20, 'learning-ability': 20, collaboration: 10 };
const mid = { 'domain-knowledge': 25, 'problem-solving': 15, 'practical-application': 25, communication: 10, ownership: 15, collaboration: 10 };
const senior = { 'domain-knowledge': 20, 'problem-solving': 15, 'practical-application': 20, communication: 10, ownership: 20, leadership: 15 };
const leading = { 'domain-knowledge': 10, 'problem-solving': 10, communication: 10, ownership: 15, leadership: 30, strategy: 25 };
const moving = { 'domain-knowledge': 20, 'problem-solving': 20, 'practical-application': 15, communication: 15, 'learning-ability': 20, collaboration: 10 };

export const baseWeights: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  STUDENT: early, FRESHER: early, ENTRY: mid, JUNIOR: mid, MID: mid, SENIOR: senior, LEAD: senior,
  MANAGER: leading, SENIOR_MANAGER: leading, DIRECTOR: leading, EXECUTIVE: leading,
  CAREER_SWITCHER: moving, RETURNING: moving,
};

export const familyFocus: Readonly<Record<Family, string>> = {
  engineering: 'technical-design', physical: 'risk-quality', finance: 'risk-quality', care: 'customer-focus',
  people: 'ethics', commercial: 'customer-focus', operations: 'risk-quality', creative: 'craft',
  knowledge: 'ethics', leadership: 'strategy',
};

/** Weights total 100. The family's focus takes 15 points, spread across the other competencies. */
export function weightsFor(family: Family, level: string): Record<string, number> {
  const base = baseWeights[level];
  if (!base) throw new Error(`No weights for level ${level}`);
  const focus = familyFocus[family];
  const entries = Object.entries(base).map(([slug, weight]) => [slug, Math.floor(weight * 0.85)] as [string, number]);
  const weights = Object.fromEntries(entries);
  const used = entries.reduce((sum, [, weight]) => sum + weight, 0);
  weights[focus] = (weights[focus] ?? 0) + 100 - used;
  return weights;
}

type Question = { competency: string; levels: 'early' | 'experienced' | 'leading' | 'all'; types: string[]; difficulty: string; employment: boolean; text: string; points: string[] };
const q = (competency: string, levels: Question['levels'], types: string[], difficulty: string, employment: boolean, text: string, points: string[]): Question =>
  ({ competency, levels, types, difficulty, employment, text, points });

export const questions: readonly Question[] = [
  q('communication', 'all', ['HR'], 'BEGINNER', false, 'Please introduce yourself and tell me what draws you to this role.', ['Relevant background', 'Specific motivation', 'Concise structure']),
  q('learning-ability', 'early', ['HR', 'BEHAVIOURAL'], 'BEGINNER', false, 'Tell me about something difficult you taught yourself. How did you know you had understood it?', ['A specific example', 'Learning method', 'A way of checking understanding']),
  q('problem-solving', 'early', ['BEHAVIOURAL', 'TECHNICAL'], 'INTERMEDIATE', false, 'Choose a project from your studies. What was the hardest problem in it, and how did you approach it?', ['Problem framed clearly', 'Options considered', 'Own contribution', 'Result']),
  q('collaboration', 'early', ['BEHAVIOURAL', 'HR'], 'BEGINNER', false, 'Describe a group assignment where people disagreed. What did you do?', ['Context', 'Listening to others', 'Action taken', 'Outcome']),
  q('domain-knowledge', 'early', ['DOMAIN', 'TECHNICAL'], 'BEGINNER', false, 'Which concept from your field do you find most useful, and how would you explain it to someone new to it?', ['Accurate concept', 'Plain explanation', 'Practical example']),
  q('customer-focus', 'all', ['SITUATIONAL'], 'INTERMEDIATE', false, 'Someone you are helping is upset about a delay you did not cause. How would you handle the conversation?', ['Acknowledges concern', 'Finds facts', 'Sets realistic expectations', 'Follows up']),
  q('ethics', 'all', ['SITUATIONAL', 'HR'], 'INTERMEDIATE', false, 'You notice confidential information was shared with the wrong person. What would you do first, and why?', ['Contains the issue', 'Reports promptly', 'Avoids concealment', 'Prevents recurrence']),
  q('risk-quality', 'all', ['SITUATIONAL', 'DOMAIN'], 'INTERMEDIATE', false, 'You are close to a deadline and find a possible quality or safety problem. How would you decide what to do?', ['Assesses severity', 'Escalates appropriately', 'Protects people first', 'Explains the trade-off']),
  q('craft', 'all', ['DOMAIN', 'TECHNICAL'], 'INTERMEDIATE', false, 'Walk me through a design you made. Which choices came directly from the brief?', ['Links choices to the brief', 'Alternatives considered', 'Response to critique']),
  q('technical-design', 'all', ['TECHNICAL'], 'INTERMEDIATE', false, 'How would you design a service that must keep working when one of the systems it depends on fails?', ['Failure modes', 'Timeouts and retries', 'Graceful degradation', 'Monitoring']),
  q('ownership', 'experienced', ['BEHAVIOURAL', 'HR'], 'INTERMEDIATE', true, 'Tell me about a result at work you are proud of. What was your individual contribution, and how was it measured?', ['Specific situation', 'Own actions', 'Measured result']),
  q('practical-application', 'experienced', ['TECHNICAL', 'DOMAIN'], 'ADVANCED', true, 'Describe a time a standard approach did not work in practice. What did you change?', ['Why it failed', 'Adaptation', 'Evidence it worked', 'Lesson']),
  q('collaboration', 'experienced', ['BEHAVIOURAL', 'MANAGERIAL'], 'INTERMEDIATE', true, 'Tell me about a professional disagreement with a colleague. How was it resolved?', ['Both viewpoints', 'Constructive action', 'Outcome', 'Reflection']),
  q('leadership', 'leading', ['LEADERSHIP', 'MANAGERIAL'], 'ADVANCED', true, 'Describe how you helped someone on your team who was struggling. What changed as a result?', ['Diagnosis', 'Support and expectations', 'Outcome', 'Fairness']),
  q('strategy', 'leading', ['LEADERSHIP', 'FINAL'], 'EXPERT', true, 'Tell me about a strategic choice you made with incomplete information. What did you decide not to do?', ['Options and trade-offs', 'Assumptions', 'Business outcome', 'Reflection']),
  q('strategy', 'leading', ['CASE_STUDY', 'LEADERSHIP'], 'EXPERT', false, 'Your budget is cut by 20% halfway through the year. How would you decide what continues?', ['Prioritisation criteria', 'Stakeholders', 'Risk', 'Communication plan']),
];
