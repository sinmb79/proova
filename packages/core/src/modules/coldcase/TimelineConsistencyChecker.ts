import { Category, type L1Result, type Submission } from '../../types/index.js';
import { L1AutomatedVerifier } from '../../layers/L1AutomatedVerifier.js';
import { createChildLogger } from '../../logger.js';

const log = createChildLogger('TimelineConsistencyChecker');

interface TimelineEvent {
  id: string;
  timestamp: string; // ISO 8601
  description: string;
  source: string;
  actors?: string[];
  location?: string;
}

interface TimelineConflict {
  eventA: string;
  eventB: string;
  type: 'temporal' | 'spatial' | 'logical';
  description: string;
  severity: 'low' | 'medium' | 'high';
}

/**
 * TimelineConsistencyChecker — 타임라인 충돌 탐지
 * 미제사건 제출물의 사건 시간축 일관성 검증
 */
export class TimelineConsistencyChecker extends L1AutomatedVerifier {
  readonly category = Category.COLD_CASE;

  async verifyL1(submission: Submission): Promise<L1Result> {
    const startTime = Date.now();
    const events = submission.proofData?.['timeline'] as TimelineEvent[] | undefined;

    if (!events || events.length < 2) {
      return {
        passed: false,
        confidence: 1.0,
        details: { error: 'Timeline must contain at least 2 events' },
        escalateToL2: false,
      };
    }

    try {
      const conflicts: TimelineConflict[] = [];

      // 시간순 정렬
      const sorted = [...events].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
      );

      // 1. 시간적 충돌 탐지
      conflicts.push(...this.detectTemporalConflicts(sorted));

      // 2. 공간적 충돌 탐지 (동일 시간에 다른 위치)
      conflicts.push(...this.detectSpatialConflicts(sorted));

      // 3. 논리적 충돌 탐지 (원인-결과 역전 등)
      conflicts.push(...this.detectLogicalConflicts(sorted));

      const highSeverity = conflicts.filter((c) => c.severity === 'high').length;
      const mediumSeverity = conflicts.filter((c) => c.severity === 'medium').length;
      const passed = highSeverity === 0;

      const confidence = this.calculateConfidence(
        events.length,
        highSeverity,
        mediumSeverity,
      );

      const verificationTime = Date.now() - startTime;

      log.info({
        submissionId: submission.submissionId,
        totalEvents: events.length,
        totalConflicts: conflicts.length,
        highSeverity,
        passed,
        verificationTime,
      }, 'Timeline consistency check complete');

      return {
        passed,
        confidence,
        details: {
          totalEvents: events.length,
          conflicts,
          conflictSummary: {
            high: highSeverity,
            medium: mediumSeverity,
            low: conflicts.length - highSeverity - mediumSeverity,
          },
          verificationTime,
        },
        escalateToL2: true, // COLD_CASE는 항상 L2 필요
      };
    } catch (error) {
      log.error({ submissionId: submission.submissionId, error }, 'Timeline check failed');
      return {
        passed: false,
        confidence: 0.0,
        details: { error: error instanceof Error ? error.message : 'Unknown error' },
        escalateToL2: false,
      };
    }
  }

  /**
   * 시간적 충돌 탐지
   * - 동일 인물이 불가능한 시간 간격 내 다른 이벤트에 관여
   */
  private detectTemporalConflicts(events: TimelineEvent[]): TimelineConflict[] {
    const conflicts: TimelineConflict[] = [];
    const MIN_TRAVEL_MS = 30 * 60 * 1000; // 30분 최소 이동 시간

    for (let i = 0; i < events.length; i++) {
      for (let j = i + 1; j < events.length; j++) {
        const a = events[i]!;
        const b = events[j]!;

        if (!a.actors || !b.actors) continue;

        const commonActors = a.actors.filter((actor) => b.actors!.includes(actor));
        if (commonActors.length === 0) continue;

        const timeDiff = Math.abs(
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
        );

        // 같은 인물이 다른 장소에 30분 이내 등장
        if (
          a.location &&
          b.location &&
          a.location !== b.location &&
          timeDiff < MIN_TRAVEL_MS
        ) {
          conflicts.push({
            eventA: a.id,
            eventB: b.id,
            type: 'temporal',
            description: `${commonActors.join(', ')} at "${a.location}" and "${b.location}" within ${Math.round(timeDiff / 60000)}min`,
            severity: timeDiff < 5 * 60 * 1000 ? 'high' : 'medium',
          });
        }
      }
    }

    return conflicts;
  }

  /**
   * 공간적 충돌 탐지
   * - 동시에 두 장소에 존재 불가능
   */
  private detectSpatialConflicts(events: TimelineEvent[]): TimelineConflict[] {
    const conflicts: TimelineConflict[] = [];
    const SIMULTANEOUS_THRESHOLD_MS = 5 * 60 * 1000; // 5분 이내 = 동시

    for (let i = 0; i < events.length; i++) {
      for (let j = i + 1; j < events.length; j++) {
        const a = events[i]!;
        const b = events[j]!;

        const timeDiff = Math.abs(
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
        );

        if (timeDiff > SIMULTANEOUS_THRESHOLD_MS) continue;
        if (!a.location || !b.location || a.location === b.location) continue;
        if (!a.actors || !b.actors) continue;

        const commonActors = a.actors.filter((actor) => b.actors!.includes(actor));
        if (commonActors.length > 0) {
          conflicts.push({
            eventA: a.id,
            eventB: b.id,
            type: 'spatial',
            description: `${commonActors.join(', ')} simultaneously at "${a.location}" and "${b.location}"`,
            severity: 'high',
          });
        }
      }
    }

    return conflicts;
  }

  /**
   * 논리적 충돌 탐지
   * - 미래 이벤트를 참조하는 과거 이벤트
   * - 결과가 원인보다 먼저 발생
   */
  private detectLogicalConflicts(events: TimelineEvent[]): TimelineConflict[] {
    const conflicts: TimelineConflict[] = [];

    // 이벤트 설명에서 인과관계 키워드 탐지
    const causalKeywords = ['because of', 'due to', 'caused by', 'result of', 'after'];

    for (let i = 0; i < events.length; i++) {
      const event = events[i]!;
      const desc = event.description.toLowerCase();

      for (const keyword of causalKeywords) {
        if (!desc.includes(keyword)) continue;

        // 참조된 이벤트가 현재보다 미래인지 확인
        for (let j = i + 1; j < events.length; j++) {
          const later = events[j]!;
          if (desc.includes(later.id.toLowerCase())) {
            conflicts.push({
              eventA: event.id,
              eventB: later.id,
              type: 'logical',
              description: `Event "${event.id}" references future event "${later.id}" as cause`,
              severity: 'medium',
            });
          }
        }
      }
    }

    return conflicts;
  }

  private calculateConfidence(
    totalEvents: number,
    high: number,
    medium: number,
  ): number {
    if (totalEvents === 0) return 0;
    const penalty = high * 0.3 + medium * 0.1;
    return Math.max(0, Math.min(1, 1 - penalty));
  }
}
