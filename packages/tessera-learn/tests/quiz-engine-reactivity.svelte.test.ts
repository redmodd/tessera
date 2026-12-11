// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { flushSync } from 'svelte';
import type { Interaction } from '../src/runtime/interaction.js';
import type { QuizConfig } from '../src/runtime/types.js';
import { QuizEngine } from '../src/runtime/quiz-engine.svelte.js';

function makeEngine(
  quizConfig: QuizConfig,
  restore: NonNullable<ConstructorParameters<typeof QuizEngine>[0]['restore']>,
) {
  return new QuizEngine({
    quizConfig,
    passingScore: () => 70,
    report: () => {},
    onComplete: () => {},
    restore,
  });
}

function register(engine: QuizEngine, ...ids: string[]) {
  return ids.map((id) =>
    engine.registerQuestion({
      id,
      checkAnswer: () => true,
      interaction: (): Interaction => ({
        type: 'true-false',
        response: true,
        correct: true,
      }),
      restore: (response) => response,
    }),
  );
}

// A shell that reads the quiz above `{@render children()}` reads it before any question registers.
function track<T>(read: () => T) {
  const seen: T[] = [];
  const cleanup = $effect.root(() => {
    $effect(() => {
      seen.push(read());
    });
  });
  flushSync();
  return { seen, cleanup };
}

describe('a drawn attempt read before its questions register', () => {
  it('enables Submit once a saved draw is answered', async () => {
    const engine = makeEngine(
      { graded: true, shuffle: true },
      { attempts: 0, score: 0, responses: new Map(), drawn: ['b', 'a'] },
    );
    const { seen, cleanup } = track(() => engine.canSubmit);

    const handles = register(engine, 'a', 'b');
    await Promise.resolve();
    for (const q of handles) q.setAnswer(true);
    flushSync();

    expect(seen.at(-1)).toBe(true);
    cleanup();
  });

  it('clears restored once every saved answer comes back', () => {
    const engine = makeEngine(
      { graded: true, shuffle: true },
      {
        attempts: 1,
        score: 100,
        responses: new Map([
          ['a', true],
          ['b', true],
        ]),
        questionIds: ['b', 'a'],
      },
    );
    const { seen, cleanup } = track(() => engine.restored);

    register(engine, 'a', 'b');
    flushSync();

    expect(seen.at(-1)).toBe(false);
    cleanup();
  });
});

describe('inAttempt, read by an inline widget that renders only while it is true', () => {
  it('turns on for the drawn questions once the draw lands', async () => {
    const engine = makeEngine({ draw: 1 }, { attempts: 0, score: 0 });
    const handles = register(engine, 'a', 'b');
    const { seen, cleanup } = track(() => handles.map((q) => q.inAttempt));

    await Promise.resolve();
    flushSync();

    expect(seen[0]).toEqual([false, false]);
    expect(seen.at(-1)?.filter(Boolean)).toHaveLength(1);
    cleanup();
  });
});
