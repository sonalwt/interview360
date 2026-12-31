import { ModelError, type ModelProvider, type ModelReply, type ModelRequest } from '@interview360/ai';
import type { Language } from '@interview360/contracts';
import { repeats, unsuitable } from './guards.js';
import type { CompetencyTarget, InterviewPlan, InterviewSetup, InterviewState, Move, TurnReply } from './types.js';

interface Script {
  introduction: string;
  opening: string;
  closing: string;
  questions: string[];
  followUps: string[];
  thanks: string;
  rephrase: string;
  hint: string;
  feedback: string;
}
const scripts: Record<Language, Script> = {
  EN: {
    introduction: 'Hello, and welcome. I am a scripted interviewer used for development. I will ask one question at a time, and you can ask me to explain any of them.',
    opening: 'To begin, please introduce yourself and say what interests you about this role.',
    closing: 'That brings us to the end. Thank you for your time.',
    questions: [
      'What does good {c} look like for a {r}?',
      'Describe a situation where you had to rely on {c}. What did you do first?',
      'Suppose a deadline moves forward by a week. How would {c} shape your plan?',
      'Which mistake do people often make with {c}, and how would you avoid it?',
      'How would you explain {c} to someone completely new to this field?',
      'Two priorities conflict on the same day. Use {c} to decide between them.',
      'How do you check that your own work shows strong {c}?',
      'Tell me about something you learnt recently that improved your {c}.',
      'Imagine the information you receive is incomplete. Where does {c} help?',
      'What would you measure to know whether {c} is improving?',
      'Someone disagrees with your approach to {c}. How do you respond?',
      'If you had one month to strengthen {c}, what would you practise?',
    ],
    followUps: [
      'You mentioned "{q}". Why did you choose that, and what was the alternative?',
      'Going back to "{q}", what result would show that it worked?',
      'About "{q}": which part would be hardest, and how would you handle it?',
    ],
    thanks: 'Thank you.',
    rephrase: 'Let me put it another way.',
    hint: 'Give one concrete example and say what you decided.',
    feedback: 'Scripted feedback: this simulator does not assess the content of your answer.',
  },
  HI: {
    introduction: 'नमस्ते, आपका स्वागत है। मैं विकास के लिए बनाया गया एक स्क्रिप्टेड इंटरव्यूअर हूँ। मैं एक समय में एक प्रश्न पूछूँगा, और आप किसी भी प्रश्न को समझाने के लिए कह सकते हैं।',
    opening: 'शुरुआत में अपना परिचय दीजिए और बताइए कि इस भूमिका में आपकी रुचि क्यों है।',
    closing: 'हमारी बातचीत यहीं समाप्त होती है। आपके समय के लिए धन्यवाद।',
    questions: [
      '{r} के लिए अच्छी {c} कैसी दिखती है?',
      'ऐसी स्थिति बताइए जहाँ {c} आपके काम आई। सबसे पहले क्या किया?',
      'मान लीजिए समय-सीमा एक हफ़्ता पहले आ गई। {c} से योजना कैसे बदलेगी?',
      'लोग {c} में अक्सर कौन सी गलती करते हैं और आप उससे कैसे बचेंगे?',
      'इस क्षेत्र में बिल्कुल नए व्यक्ति को {c} कैसे समझाएँगे?',
      'एक ही दिन दो प्राथमिकताएँ टकराएँ, तो {c} की मदद से निर्णय कैसे लेंगे?',
      'आप कैसे जाँचते हैं कि आपका कार्य मज़बूत {c} दिखाता है?',
      'हाल में सीखी कोई बात बताइए जिसने {c} को बेहतर बनाया।',
      'जब जानकारी अधूरी मिले, तब {c} कहाँ सहायता करती है?',
      '{c} सुधर रही है या नहीं, यह जानने हेतु क्या मापेंगे?',
      'कोई व्यक्ति {c} पर आपके तरीके से असहमत हो, तो क्या उत्तर देंगे?',
      'अगर {c} मज़बूत करने हेतु एक महीना मिले, तो किसका अभ्यास करेंगे?',
    ],
    followUps: [
      'आपने कहा "{q}"। यह क्यों चुना, और दूसरा विकल्प क्या था?',
      '"{q}" पर लौटें, तो किस परिणाम से पता चलेगा कि यह सफल रहा?',
      '"{q}" के बारे में: सबसे कठिन हिस्सा कौन सा होगा और उसे कैसे सँभालेंगे?',
    ],
    thanks: 'धन्यवाद।',
    rephrase: 'मैं इसे दूसरी तरह से पूछता हूँ।',
    hint: 'एक ठोस उदाहरण दीजिए और बताइए कि आपने क्या निर्णय लिया।',
    feedback: 'स्क्रिप्टेड प्रतिक्रिया: यह सिम्युलेटर आपके उत्तर की सामग्री का मूल्यांकन नहीं करता।',
  },
  MR: {
    introduction: 'नमस्कार, तुमचे स्वागत आहे. मी विकासासाठी तयार केलेला स्क्रिप्टेड मुलाखतकार आहे. मी एका वेळी एक प्रश्न विचारेन, आणि तुम्ही कोणताही प्रश्न समजावून सांगायला सांगू शकता.',
    opening: 'सुरुवातीला तुमची ओळख करून द्या आणि या भूमिकेत तुम्हाला रस का आहे ते सांगा.',
    closing: 'आपली चर्चा इथे संपते. तुमच्या वेळेबद्दल धन्यवाद.',
    questions: [
      '{r} साठी चांगले {c} कसे दिसते?',
      '{c} उपयोगी पडले अशी परिस्थिती सांगा. सर्वात आधी काय केले?',
      'समजा अंतिम मुदत एक आठवडा अलीकडे आली. {c} मुळे नियोजन कसे बदलेल?',
      'लोक {c} बाबत नेहमी कोणती चूक करतात आणि ती कशी टाळाल?',
      'या क्षेत्रात अगदी नवीन व्यक्तीला {c} कसे समजावाल?',
      'एकाच दिवशी दोन प्राधान्ये आली, तर {c} वापरून निर्णय कसा घ्याल?',
      'आपल्या कामात भक्कम {c} आहे हे कसे तपासता?',
      'अलीकडे शिकलेली अशी गोष्ट सांगा जिने {c} सुधारले.',
      'माहिती अपूर्ण मिळाली, तेव्हा {c} कुठे मदत करते?',
      '{c} सुधारत आहे का, हे कळण्यासाठी काय मोजाल?',
      'एखादी व्यक्ती {c} बद्दल असहमत असेल, तर काय उत्तर द्याल?',
      '{c} बळकट करायला एक महिना मिळाला, तर कशाचा सराव कराल?',
    ],
    followUps: [
      'तुम्ही म्हणालात "{q}". हेच का निवडले, आणि दुसरा पर्याय कोणता होता?',
      '"{q}" कडे परत येऊया. ते यशस्वी झाले हे कोणत्या परिणामावरून कळेल?',
      '"{q}" बद्दल: सर्वात अवघड भाग कोणता असेल आणि तो कसा हाताळाल?',
    ],
    thanks: 'धन्यवाद.',
    rephrase: 'मी वेगळ्या पद्धतीने विचारतो.',
    hint: 'एक ठोस उदाहरण द्या आणि तुम्ही काय ठरवले ते सांगा.',
    feedback: 'स्क्रिप्टेड अभिप्राय: हा सिम्युलेटर तुमच्या उत्तराच्या आशयाचे मूल्यमापन करत नाही.',
  },
};

const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w)\}/g, (_, key: string) => values[key] ?? '');
const asksForMeaning = /what do you mean|clarif|rephrase|repeat the question|explain the question|क्या मतलब|समझ नहीं|म्हणजे काय|समजल[ेा] नाही/iu;
const declines = /^\W*(?:i (?:do not|don'?t) know|no idea|skip|pass|पता नहीं|माहित नाही)(?![\p{L}\p{M}])/iu;

function planReply({ setup, targets }: { setup: InterviewSetup; targets: readonly CompetencyTarget[] }): InterviewPlan {
  const script = scripts[setup.language];
  return {
    introduction: script.introduction,
    openingQuestion: script.opening,
    topics: targets.map(({ slug, name }, index) => ({
      competency: slug,
      focus: name,
      question: fill(script.questions[index % script.questions.length]!, { c: name, r: setup.roleTitle }),
    })),
    closing: script.closing,
  };
}

interface TurnContext { setup: InterviewSetup; plan: InterviewPlan; state: InterviewState; answer: string; moves: readonly Move[] }
function turnReply({ setup, plan, state, answer, moves }: TurnContext): TurnReply {
  const script = scripts[setup.language];
  const words = answer.trim().split(/\s+/);
  const reply = (move: Move, question: string, change: Partial<TurnReply> = {}): TurnReply => ({
    candidateIntent: 'ANSWER',
    assessment: { relevance: 2, depth: 2, accuracy: null, vague: false, evidence: null, missing: [] },
    move, question, acknowledgement: script.thanks,
    hint: setup.operatingMode === 'PRACTICE' && move !== 'CLOSE' ? script.hint : null,
    feedback: setup.operatingMode === 'PRACTICE' ? script.feedback : null,
    ...change,
  });
  if (moves.includes('CLARIFY') && asksForMeaning.test(answer)) {
    return reply('CLARIFY', state.current.text.slice(0, 500), { candidateIntent: 'ASKS_CLARIFICATION', acknowledgement: script.rephrase, feedback: null });
  }
  const declined = declines.test(answer);
  if (!declined && moves.includes('FOLLOW_UP') && state.topic >= 0 && state.followUps === 0 && words.length < 25) {
    const question = fill(script.followUps[state.asked.length % script.followUps.length]!, { q: words.slice(0, 8).join(' ').slice(0, 120).replace(/[.,;:!?।]+$/u, '') });
    if (!repeats(question, state.asked) && !unsuitable(question, setup)) return reply('FOLLOW_UP', question);
  }
  const next = plan.topics[state.topic + 1];
  const intent = { candidateIntent: declined ? 'CANNOT_ANSWER' as const : 'ANSWER' as const };
  return next && moves.includes('NEXT_TOPIC') ? reply('NEXT_TOPIC', next.question, intent) : reply('CLOSE', '', intent);
}

const framework = {
  competencies: [
    { name: 'Role knowledge', description: 'Understands the methods, tools and standards this work depends on.', importance: 9 },
    { name: 'Practical judgement', description: 'Chooses a sensible approach and explains the trade-offs behind it.', importance: 8 },
    { name: 'Safety and quality', description: 'Checks work, spots risk and corrects problems before they spread.', importance: 6 },
    { name: 'Working with others', description: 'Shares information clearly and handles disagreement constructively.', importance: 5 },
  ],
  skills: ['Planning', 'Record keeping', 'Problem solving'],
};

// Every answer gets the same placeholder score, so nobody can mistake it for a judgement.
const sampleReview = (answer: string, number: number) => ({
  number, score: answer.trim().length >= 3 ? 5 : null, confidence: 'LOW',
  evidence: [answer.trim().slice(0, 80)].filter((quote) => quote.length >= 3),
  correctPoints: ['Sample point: what the answer got right appears here.'],
  missingPoints: ['Sample point: what was missing appears here.'],
  improvements: ['Sample point: one practical improvement appears here.'],
  improvedAnswer: 'Sample text: an improved version of this answer appears here.',
  idealApproach: 'Sample text: a strong way to structure this answer appears here.',
  learningTopics: ['Sample topic'],
});
const sampleSummary = {
  summary: 'This is a sample report from the development simulator. The scores are placeholders and say nothing about the answers.',
  strengths: ['Sample strength'],
  weaknesses: ['Sample area to work on'],
};

// Copies a "Skills: a, b" line. It does not try to understand the rest of the document.
const skillsLine = (context: unknown) =>
  (/^\s*(?:[\w ]* )?skills\s*:\s*(.+)$/im.exec((context as { text: string }).text)?.[1] ?? '').split(',').map((skill) => skill.trim().replace(/\.$/, '')).filter((skill) => skill.length > 0 && skill.length <= 160).slice(0, 30);

/** Follows a fixed script so the product can be developed and tested offline. It never assesses anyone. */
export class SimulatorProvider implements ModelProvider {
  readonly name = 'simulator';
  readonly model = 'scripted';
  readonly simulated = true;

  async complete({ task, context }: ModelRequest): Promise<ModelReply> {
    const replies: Record<string, () => object> = {
      'interview.plan': () => planReply(context as Parameters<typeof planReply>[0]),
      'interview.turn': () => turnReply(context as TurnContext),
      'catalog.framework': () => framework,
      'evaluation.answers': () => ({ reviews: (context as { batch: { answer: string }[] }).batch.map(({ answer }, index) => sampleReview(answer, index + 1)) }),
      'evaluation.summary': () => sampleSummary,
      'resume.parse': () => ({ education: [], experience: [], projects: [], certifications: [], achievements: [], skills: skillsLine(context) }),
      'job.parse': () => ({ responsibilities: [], preferredSkills: [], experience: null, requiredSkills: skillsLine(context) }),
    };
    const reply = replies[task];
    if (!reply) throw new ModelError('invalid_request', `The simulator has no script for ${task}`);
    return { text: JSON.stringify(reply()), model: this.model, usage: { inputTokens: 0, outputTokens: 0 } };
  }
}
