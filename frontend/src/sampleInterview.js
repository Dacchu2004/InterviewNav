export const sampleInterview = [
  {
    topic: 'Performance',
    question: 'Tell me about a time you made a slow feature faster.',
    answer: 'I profiled our search API and traced the delay to a full table scan. I added an index and measured p95 latency before and after the change. It fell from 800 ms to 220 ms.',
    feedback: 'Name the measurement and give a before-and-after result. Add how you checked for unexpected effects on writes.',
  },
  {
    topic: 'Scale',
    followUp: true,
    question: 'How would you check that the improvement holds as usage grows?',
    answer: 'I would load-test with realistic query patterns, compare p95 latency at several traffic levels, and watch for slower writes during peak traffic.',
    feedback: 'Explain the traffic assumptions. Define when you would roll the change back and who would monitor it.',
  },
];
