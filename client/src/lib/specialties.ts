export const specialties = [
  ['Cardiology','heart',/\b(?:cardio|cardiac|heart)/i,'Heart rhythm and blood pressure.'],
  ['Dentistry','tooth',/\b(?:dent|orthodont|endodont|periodont|oral surgery)/i,'Tooth pain and gum care.'],
  ['Neurology','brain',/\b(?:neuro|brain)/i,'Migraines and nerve problems.'],
  ['Eye care','eye',/\b(?:ophthalm|opthalm|eye|optometr)/i,'Vision checks and cataracts.'],
  ['Orthopedics','bone',/\b(?:orthop|ortho\b|bone|joint)/i,'Joint pain and fractures.'],
  ['Pulmonology','lungs',/\b(?:pulmon|respiratory|lung|chest)/i,'Asthma and breathing problems.']
] as const;

export function doctorCover(specialization: string, isSurgeon: boolean) {
  const match = specialties.find(([, , pattern]) => pattern.test(specialization));
  const image = match?.[1] ?? (isSurgeon ? 'surgery' : 'clinic');
  return `/care/${image}.jpg`;
}
