export const SKILLS = {
  'paper-math': {
    id: 'paper-math',
    label: 'Paper Math',
    promptPrefix: 'Résous étape par étape avec notations claires : ',
  },
  'world-timezones': {
    id: 'world-timezones',
    label: 'World Timezones',
    promptPrefix: 'Compare les fuseaux horaires et décalages UTC pour : ',
  },
  'chart-plotter': {
    id: 'chart-plotter',
    label: 'Chart Plotter',
    promptPrefix: 'Structure les données en tableau exploitable pour graphique : ',
  },
};

export function getSkillLabel(skillId) {
  return SKILLS[skillId]?.label || skillId || '';
}

export function isValidSkill(skillId) {
  return Boolean(skillId && Object.prototype.hasOwnProperty.call(SKILLS, skillId));
}
