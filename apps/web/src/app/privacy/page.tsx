import { type Clause, Legal } from '@/components/site/legal';
import { siteTitle } from '@/components/site/shell';

export const generateMetadata = () => siteTitle('privacy');

const clauses: Clause[] = [
  { title: 'What we store', body: [[
    'Account: your name, email address, a protected form of your password, and sign-in sessions with their IP address and browser name.',
    'Profile: country, languages, education, skills, experience level, target role and responsibilities.',
    'Documents: the details taken from resumes, and the text of job descriptions you add.',
    'Interviews: questions, your answers, scores, reports and saved setups.',
    'Choices and messages: consents you give or withdraw, and messages you send us.',
    'Usage: how much AI processing each interview used.',
  ]] },
  { title: 'What we do not do', body: [[
    'We do not analyse faces, accents, emotions or personality.',
    'We do not guess your gender, religion, caste, health or other private characteristics.',
    'We do not record audio or video. If recording is ever offered, it will need separate consent.',
    'We do not sell your data or show advertising.',
  ]] },
  { title: 'AI processing', body: [
    'Questions, feedback and document reading use an AI service. The interview setup page names the service in use. Your answers, profile, resume details and job descriptions are sent to it only after you agree.',
    'We remove your name, email addresses and phone numbers first where we can detect them. This is not perfect, so please leave out anything you do not want processed.',
    'You can withdraw your agreement in Settings. New interviews and document reading then stop.',
  ] },
  { title: 'How long we keep it', body: [[
    'Uploaded files are encrypted, and deleted as soon as they have been read. A file that could not be read is deleted within a day.',
    'Prepared PDF reports are encrypted, and deleted within a day.',
    'Interviews, documents and profile details stay until you delete them or your account.',
    'If you have paid for something, the billing record is kept after deletion without your name or email address, because tax rules require it.',
  ]] },
  { title: 'Your choices', body: ['In Settings you can download your data, withdraw consent and delete your account. You can also delete single interviews and documents at any time. For anything else, use the contact form and choose Privacy.'] },
  { title: 'Cookies and browser storage', body: ['We use one cookie to keep you signed in and one to remember your language. Your browser also stores your colour theme and any answer you have not sent yet. We use no advertising or tracking cookies.'] },
  { title: 'Age', body: ['The service is for people aged 18 or older.'] },
  { title: 'Still to be completed', body: ['The legal name and address of the operator, the grievance contact, the list of service providers and the countries where data is processed will be added before launch.'] },
];
export default function Page() {
  return <Legal title="Privacy" clauses={clauses} />;
}
