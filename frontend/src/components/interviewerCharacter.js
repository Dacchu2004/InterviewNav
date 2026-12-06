const specialists = [
  ['maya', ['code', 'debug', 'database', 'api'], /\b(?:software|developer|programmer|full[ -]?stack|data engineer)\b/i],
  ['julian', ['deploy', 'operations'], /\b(?:devops|operations|logistics|procurement|supply chain)\b/i],
  ['anjali', ['accounting', 'audit'], /\b(?:account\w*|b\.?\s?com|commerce|auditor|bookkeep\w*)\b/i],
  ['emil', ['budget', 'markets'], /\b(?:finance|financial|bank\w*|invest\w*)\b/i],
  ['nadia', ['triage', 'medicine', 'diagnosis', 'care'], /\b(?:medic\w*|health\w*|nurs\w*|physician|doctor|clinical|pharma\w*|dent\w*)\b/i],
  ['leena', ['lab', 'experiment', 'analysis'], /\b(?:b\.?\s?sc|research\w*|scientist|chemistry|lab\w*)\b/i],
  ['omar', ['hiring', 'onboarding', 'mediation', 'people'], /\b(?:hr|human resources|recruit\w*|talent|people operations)\b/i],
  ['ren', ['design', 'interface'], /\b(?:design\w*|ux|front[ -]?end)\b/i],
  ['iris', ['teaching', 'sales'], /\b(?:teach\w*|educator|instructor|sales|business development)\b/i],
];

const presenting = new Set(['api', 'deploy', 'budget', 'markets', 'measure', 'teaching', 'design', 'interface', 'sales']);
const examining = new Set(['debug', 'audit', 'diagnosis', 'analysis', 'experiment', 'decision', 'reflection', 'triage']);

export function getInterviewerCharacter(cue, role, question) {
  if (cue === 'measure' && /\b(?:usage grows|latency|throughput|load testing|traffic grows)\b/i.test(question)) return 'julian';
  return specialists.find(([, topics]) => topics.includes(cue))?.[0]
    ?? specialists.find(([, , pattern]) => pattern.test(role))?.[0] ?? 'maya';
}

export function getInterviewerPose(cue, questionNumber, followUp) {
  if (followUp) return questionNumber % 2 ? 'clarify' : 'compare';
  if (examining.has(cue)) return questionNumber % 2 ? 'think' : 'inspect';
  if (presenting.has(cue)) return questionNumber % 2 ? 'explain' : 'illustrate';
  return questionNumber % 2 ? 'ask' : 'invite';
}
