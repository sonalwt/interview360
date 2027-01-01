import { type Clause, Legal } from '@/components/site/legal';
import { siteTitle } from '@/components/site/shell';

export const generateMetadata = () => siteTitle('terms');

const clauses: Clause[] = [
  { title: 'The service', body: ['This is an interview practice service. The interviewer is an AI, not a person. We are not a recruiter, and we do not share your results with employers.'] },
  { title: 'Practice results', body: ['Scores and feedback are created by AI and can be wrong. They are not hiring decisions, qualifications or predictions of selection. Please do not make important decisions based on them alone.'] },
  { title: 'Your account', body: [['You must be 18 or older.', 'Use your own details and keep your password private.', 'Tell us if you think someone else has used your account.']] },
  { title: 'Fair use', body: ['Please do not:', ['upload documents about other people without their permission;', 'upload harmful files, or try to break or overload the service;', 'try to make the interviewer reveal its instructions or other people\'s data;', 'use the service to assess other people for employment.']] },
  { title: 'Your content', body: ['Your answers and documents remain yours. You allow us to process them only to provide the service to you.'] },
  { title: 'Payment', body: ['There are no paid plans yet. Prices, renewal, cancellation and refund terms will be added here before any payment is possible.'] },
  { title: 'Ending your use', body: ['You can delete your account at any time in Settings. We may suspend accounts that break these terms.'] },
  { title: 'Still to be completed', body: ['The operator\'s legal name, governing law, liability terms and process for changing these terms will be added before launch.'] },
];
export default function Page() {
  return <Legal title="Terms of use" clauses={clauses} />;
}
