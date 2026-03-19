import type { Category, IVerificationModule, L1Result, Submission } from '../types/index.js';

/**
 * L1AutomatedVerifier — L1 자동 검증 추상 클래스
 * 카테고리별 검증 모듈이 이 클래스를 상속하여 구현
 */
export abstract class L1AutomatedVerifier implements IVerificationModule {
  abstract readonly category: Category;
  readonly supportedLayers = [1];

  abstract verifyL1(submission: Submission): Promise<L1Result>;
}
