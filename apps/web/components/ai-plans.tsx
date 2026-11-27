import type { AiPlan } from '../features/ai-plans';
import { AI_PLAN_COLORS } from '../features/ai-plans';

export function AiPlans({
  id,
  plans,
  message,
  partial,
  strength,
}: {
  id: string;
  plans: readonly AiPlan[];
  message?: string;
  partial: boolean;
  strength: string;
}) {
  return (
    <section id={id} className="ai-plans" aria-label="AI plans">
      <h2>Possible AI replies</h2>
      <div aria-live="polite">
        {plans.length ? (
          <>
            <p className="subtle">
              Each arrow depends on your next move. {strength} coaching
              analysis; these are possible replies, not guaranteed moves.
            </p>
            <ol>
              {plans.map((plan, index) => (
                <li
                  key={plan.aiUci}
                  data-player-uci={plan.playerUci}
                  data-ai-uci={plan.aiUci}
                >
                  <span
                    className="plan-swatch"
                    style={{ backgroundColor: AI_PLAN_COLORS[index] }}
                    aria-hidden="true"
                  />
                  <span>
                    If you play <strong>{plan.playerSan}</strong>, AI may play{' '}
                    <strong>{plan.aiSan}</strong>{' '}
                    <span className="subtle">
                      ({plan.from} → {plan.to})
                    </span>
                    .
                  </span>
                </li>
              ))}
            </ol>
            {partial && (
              <p className="subtle">
                Partial search — these plans are provisional.
              </p>
            )}
          </>
        ) : (
          <p className="subtle">{message}</p>
        )}
      </div>
    </section>
  );
}
