const cuePaths = {
  code: 'm8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 16',
  debug: 'M15.5 15.5 21 21M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zm0 4v3m0 3h.01',
  database: 'M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3-3.6-3-8-3-8 1.3-8 3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  api: 'M8 8 5 5m3 11-3 3m11-11 3-3m-3 11 3 3M8 8h8v8H8zM3 3h3v3H3zm15 0h3v3h-3zM3 18h3v3H3zm15 0h3v3h-3z',
  interface: 'M3 4h18v16H3zm0 5h18m-12 0v11m3-7h5m-5 3h3',
  deploy: 'M5 18v2h14v-2M12 16V4m-5 5 5-5 5 5',
  accounting: 'M5 3h14v18H5zm4 1v16m3-13h4m-4 5h4m-4 5h4',
  audit: 'M11 21H5V3h14v10M8 7h8m-8 4h6m0 6 2 2 5-5',
  budget: 'M3 6h18v14H3zm2-3h12m4 8h-6v4h6m-3-2h.01',
  markets: 'M4 5v15h16M7 15l4-5 4 2 5-6m-4 0h4v4',
  triage: 'M3 12h4l3-6 4 12 3-6h4',
  medicine: 'M5 12 12 5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7zm4-4 7 7',
  diagnosis: 'M5 5v5a4 4 0 0 0 8 0V5m-8 0 2-2m6 2-2-2m2 11v2a4 4 0 0 0 8 0v-2m0-4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  care: 'M12 20S3 15 3 9a4 4 0 0 1 9-1 4 4 0 0 1 9 1c0 6-9 11-9 11z',
  people: 'M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-6a4 4 0 0 1 4 4v2M9 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm8 0a3 3 0 0 1 0 6',
  hiring: 'M3 7h18v13H3zm5 0V4h8v3M3 12h18m-11 0v3h4v-3',
  onboarding: 'M9 20H4V4h12v5m-7 5h12m-4-4 4 4-4 4',
  mediation: 'M3 4h13v8H9l-4 3v-3H3zm18 6v8h-2v3l-4-3h-5v-3',
  lab: 'M9 3h6m-5 0v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8',
  experiment: 'M7 4h10m-5 0v5m-6 0h12m-12 0v5m12-5v5M3 14h6v6H3zm12 0h6v6h-6z',
  analysis: 'M3 5h18M3 12h18M3 19h18M7 3v4m9 3v4m-6 3v4',
  teaching: 'M12 7c-2-2-5-3-9-2v13c4-1 7 0 9 2 2-2 5-3 9-2V5c-4-1-7 0-9 2zm0 0v13',
  operations: 'M3 8l9-5 9 5-9 5zm0 0v9l9 5 9-5V8m-9 5v9M7.5 5.5l9 5v4',
  sales: 'M4 4h16v12H9l-5 4zm4 8 3-3 2 2 3-3',
  design: 'M4 4h16v16H4zm4 4h8m-8 4h4m1 4h3',
  measure: 'M4 4v16h16M8 16v-3m4 3V9m4 7V6',
  decision: 'M12 21v-8m0 0L5 6m7 7 7-7M5 11V6h5m4 0h5v5',
  reflection: 'M8 17c0-3-3-4-3-8a7 7 0 1 1 14 0c0 4-3 5-3 8zm1 4h6m-3-4v-5m-2-2 2 2 2-2',
  probe: 'M4 5h16v11h-8l-4 4v-4H4zm4 5h8',
  prompt: 'M4 5h16v11h-8l-4 4v-4H4zM8 9h8m-8 3h5',
};

export function QuestionCue({ cue }) {
  return <span className="maya-cue" data-cue={cue} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round"><path d={cuePaths[cue]} /></svg>
  </span>;
}

export default function MayaCoach({ celebrating = false }) {
  return <span className={'maya-coach' + (celebrating ? ' maya-celebrating' : '')} aria-hidden="true" />;
}
