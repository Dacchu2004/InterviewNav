// Put specific topics ahead of broad signals such as teamwork and outcomes.
const questionTopics = [
  ['debug', /\b(?:debug\w*|regression|stack trace|root cause|production incident)\b/i],
  ['database', /\b(?:sql|database\w*|index(?:es|ing)?|schema|query plan|transaction isolation)\b/i],
  ['api', /\b(?:apis?|rest endpoints?|graphql|webhooks?|http status|microservices?)\b/i],
  ['interface', /\b(?:react(?:\.js| components?| hooks?)|front[ -]?end|accessibility|user interface|responsive layout)\b/i],
  ['deploy', /\b(?:deploy\w*|rollbacks?|ci\/cd|release pipeline|containers?)\b/i],
  ['accounting', /\b(?:accounting|ledgers?|journal entr(?:y|ies)|trial balance|bookkeeping|reconcil\w+|debits?|credits?)\b/i],
  ['audit', /\b(?:audits?|tax returns?|compliance checks?|internal controls?|gst)\b/i],
  ['budget', /\b(?:budgets?|cash flow|working capital|expenses?|variance analysis|(?:financial|revenue) forecast\w*)\b/i],
  ['markets', /\b(?:investments?|portfolios?|valuations?|financial ratios?|market risks?|returns on investment)\b/i],
  ['triage', /\b(?:triage|emergency care|prioriti[sz]\w* patients|deteriorat\w+ patient)\b/i],
  ['medicine', /\b(?:medications?|prescrib\w*|dosages?|drug interactions?|adverse effects?)\b/i],
  ['diagnosis', /\b(?:diagnos\w+|symptoms?|clinical assessment|differentiate conditions)\b/i],
  ['care', /\b(?:patients?|care plans?|clinical|treatment|infection control)\b/i],
  ['hiring', /\b(?:recruit\w+|hiring|sourc\w+ candidates|screen\w+ candidates|job openings?)\b/i],
  ['onboarding', /\b(?:onboard\w*|new hire|orientation program\w*)\b/i],
  ['mediation', /\b(?:conflicts?|grievances?|mediat\w+|employee relations|difficult feedback)\b/i],
  ['experiment', /\b(?:hypothes\w+|experiment\w*|control groups?|test protocols?|quality control)\b/i],
  ['lab', /\b(?:lab(?:oratory)?|sample prep\w*|specimens?|titration|microscop\w+)\b/i],
  ['analysis', /\b(?:data analysis|statistic\w*|datasets?|interpret\w+ (?:the |your )?(?:data|findings))\b/i],
  ['teaching', /\b(?:classrooms?|lesson plans?|curriculum|student engagement|learning objectives?|teach\w+ students)\b/i],
  ['operations', /\b(?:supply chains?|inventory|logistics|fulfil\w+|vendor management|warehous\w*)\b/i],
  ['sales', /\b(?:sales pipelines?|prospect\w*|sales quotas?|close a deal|customer objections?|sales targets?)\b/i],
  ['design', /\b(?:design brief|prototyp\w*|usability test\w*|user research|wireframes?)\b/i],
  ['measure', /\b(?:measur\w+|metrics?|results?|outcomes?|latency|impact|usage grows|scale|load[ -]test)\b/i],
  ['people', /\b(?:collaborat\w+|stakeholders?|customers?|teamwork|teams?)\b/i],
  ['decision', /\b(?:decision\w*|trade[ -]?offs?|prioriti[sz]\w*|alternatives?)\b/i],
  ['reflection', /\b(?:lessons?|learn\w*|mistakes?|challenge\w*|what would you do differently)\b/i],
];

const roleTopics = [
  [/\b(?:medic\w*|clinical|nurs\w*|doctor|physician|pharma\w*|health\w*|dent\w*|physiotherap\w*)\b/i, ['care', 'decision', 'reflection']],
  [/\b(?:hr|human resources|recruit\w*|talent|people operations)\b/i, ['people', 'decision', 'reflection']],
  [/\b(?:account\w*|financ\w*|b\.?\s?com|commerce|bank\w*|auditor)\b/i, ['accounting', 'measure', 'decision']],
  [/\b(?:scientist|science|b\.?\s?sc|research\w*|lab(?:oratory)?|chemist)\b/i, ['analysis', 'measure', 'reflection']],
  [/\b(?:developer|software|full[ -]?stack|programmer|devops|front[ -]?end|back[ -]?end|web|data engineer)\b/i, ['code', 'decision', 'reflection']],
  [/\b(?:teacher|educator|instructor)\b/i, ['teaching', 'people', 'reflection']],
  [/\b(?:operations|logistics|supply chain|procurement)\b/i, ['operations', 'measure', 'decision']],
  [/\b(?:sales|business development|account executive)\b/i, ['sales', 'people', 'measure']],
  [/\b(?:design\w*|ux)\b/i, ['design', 'reflection', 'decision']],
];

export function getInterviewerCue(question, role, followUp, questionNumber = 1) {
  const topic = questionTopics.find(([, pattern]) => pattern.test(question));
  if (topic) return topic[0];
  if (followUp) return 'probe';

  const roleRotation = roleTopics.find(([pattern]) => pattern.test(role))?.[1];
  const rotation = roleRotation ?? ['prompt', 'decision', 'reflection'];
  return rotation[(questionNumber - 1) % rotation.length];
}
