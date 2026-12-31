import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider, createStore } from 'jotai';
import {
  PollChoicePost,
  usePollChoiceLabel,
} from '../../components/PollChoiceMark';
import { publishedPollChoicesAtom } from '../../state/global/polls';

function Choice({ name }: { name: string }) {
  return <span data-testid={`choice-${name}`}>{usePollChoiceLabel(name)}</span>;
}

const renderWithChoices = (
  choices: Record<string, Record<string, string>>,
  ui: React.ReactNode
) => {
  const store = createStore();
  store.set(publishedPollChoicesAtom, choices);
  return render(<Provider store={store}>{ui}</Provider>);
};

describe('usePollChoiceLabel', () => {
  it('shows the top poll choice on replies to replies', () => {
    renderWithChoices(
      { poll: { alice: 'Yes' } },
      <PollChoicePost postId="poll">
        <Choice name="Alice" />
        <PollChoicePost postId="reply">
          <PollChoicePost postId="reply-to-reply">
            <Choice name="alice" />
          </PollChoicePost>
        </PollChoicePost>
      </PollChoicePost>
    );

    expect(screen.getAllByText('Yes')).toHaveLength(2);
  });

  it('prefers the nearest poll the author voted in', () => {
    renderWithChoices(
      { poll: { alice: 'Yes', bob: 'No' }, 'reply-poll': { alice: 'Blue' } },
      <PollChoicePost postId="poll">
        <PollChoicePost postId="reply-poll">
          <Choice name="alice" />
          <Choice name="bob" />
        </PollChoicePost>
      </PollChoicePost>
    );

    expect(screen.getByTestId('choice-alice')).toHaveTextContent('Blue');
    expect(screen.getByTestId('choice-bob')).toHaveTextContent('No');
  });

  it('shows nothing outside a poll thread', () => {
    renderWithChoices({ poll: { alice: 'Yes' } }, <Choice name="alice" />);

    expect(screen.getByTestId('choice-alice')).toBeEmptyDOMElement();
  });
});
