// Core Engine
export { VerificationEngine } from './engine/VerificationEngine.js';
export { VerdictResolver } from './engine/VerdictResolver.js';
export { FeeCalculator } from './engine/FeeCalculator.js';

// Layers
export { L1AutomatedVerifier } from './layers/L1AutomatedVerifier.js';
export { L2CrossVerifier } from './layers/L2CrossVerifier.js';
export { L3ExpertVerifier } from './layers/L3ExpertVerifier.js';

// Modules — Math
export { Lean4Verifier } from './modules/math/Lean4Verifier.js';
export { CounterexampleSearcher } from './modules/math/CounterexampleSearcher.js';

// Modules — Research
export { ReproducibilityChecker } from './modules/research/ReproducibilityChecker.js';
export { StatisticalValidator } from './modules/research/StatisticalValidator.js';
export { PlagiarismDetector } from './modules/research/PlagiarismDetector.js';

// Modules — Cold Case
export { TimelineConsistencyChecker } from './modules/coldcase/TimelineConsistencyChecker.js';
export { EvidenceCrossReferencer } from './modules/coldcase/EvidenceCrossReferencer.js';
export { PIIFilter } from './modules/coldcase/PIIFilter.js';

// Blockchain
export { KoinaraOracle } from './blockchain/KoinaraOracle.js';

// Types
export * from './types/index.js';

// Logger
export { logger, createChildLogger } from './logger.js';
