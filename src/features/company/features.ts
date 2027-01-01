// Feature switches per company: the Settings card, the gate around optional pages and the side menu badges.
export { default as FeatureSettings } from './components/FeatureSettings'
export { useFeatures, featureAllows, moduleAllows, FeatureGate, useModuleBadgeSplit } from './components/Features'
export { useModulesKnown, useModulesOff } from './hooks/useModulesOff'
