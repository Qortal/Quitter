import { describe, it, expect } from 'vitest';
import {
  addHiddenUsers,
  addHiddenWords,
  currentHiddenUserQuery,
  isHiddenUser,
  isOwnName,
  isReplyUnderUser,
  parseHiddenUserInput,
  parseHiddenWordInput,
  postContainsHiddenWord,
  postIsFromHiddenUser,
  sameUserName,
  removeHiddenUser,
  removeHiddenWord,
  stripLastHiddenUserToken,
} from '../../utils/contentFilters';

describe('contentFilters', () => {
  it('parses and trims comma-separated words', () => {
    expect(parseHiddenWordInput('  spam,  buy now , ')).toEqual([
      'spam',
      'buy now',
    ]);
  });

  it('adds unique words without changing existing casing', () => {
    expect(addHiddenWords(['Spam'], 'spam, scams')).toEqual(['Spam', 'scams']);
  });

  it('removes a hidden word case-insensitively', () => {
    expect(removeHiddenWord(['Spam', 'scams'], 'spam')).toEqual(['scams']);
  });

  it('hides posts that contain a hidden word as its own token', () => {
    expect(postContainsHiddenWord('This is spam today', ['spam'])).toBe(true);
    expect(postContainsHiddenWord('classic post', ['ass'])).toBe(false);
    expect(postContainsHiddenWord('Buy now or else', ['buy now'])).toBe(true);
  });

  it('ignores empty text and empty filters', () => {
    expect(postContainsHiddenWord('', ['spam'])).toBe(false);
    expect(postContainsHiddenWord('spam', [])).toBe(false);
  });

  it('reads the current hide-user query from the last comma token', () => {
    expect(currentHiddenUserQuery('@Qortal')).toBe('Qortal');
    expect(currentHiddenUserQuery('bob, @Qortal Justin')).toBe('Qortal Justin');
    expect(stripLastHiddenUserToken('bob, Qor')).toBe('bob');
  });

  it('parses hidden usernames and strips @', () => {
    expect(parseHiddenUserInput(' @Qortal Justin, bob ')).toEqual([
      'Qortal Justin',
      'bob',
    ]);
  });

  it('adds and removes hidden users without duplicates', () => {
    expect(addHiddenUsers(['bob'], '@Bob, carol')).toEqual(['bob', 'carol']);
    expect(removeHiddenUser(['bob', 'carol'], 'Bob')).toEqual(['carol']);
  });

  it('hides posts by a hidden author or reposter', () => {
    expect(isHiddenUser('Bob', ['bob'])).toBe(true);
    expect(
      postIsFromHiddenUser(
        { qortalMetadata: { name: 'carol' }, data: { name: 'carol' } },
        ['bob']
      )
    ).toBe(false);
    expect(
      postIsFromHiddenUser(
        {
          qortalMetadata: { name: 'alice' },
          reposterName: 'bob',
          data: { name: 'alice' },
        },
        ['bob']
      )
    ).toBe(true);
  });

  it('treats a reply whose parent author is the viewer as under that user', () => {
    expect(sameUserName('Alice', 'alice')).toBe(true);
    expect(
      isReplyUnderUser({ data: { location: { name: 'alice' } } }, 'Alice')
    ).toBe(true);
    expect(
      isReplyUnderUser({ data: { location: { name: 'bob' } } }, 'alice')
    ).toBe(false);
    expect(
      isReplyUnderUser({ data: { location: { name: 'torq' } } }, [
        'alice',
        'Torq',
      ])
    ).toBe(true);
    expect(isOwnName('TORQ', ['alice', 'Torq'])).toBe(true);
    expect(isOwnName('bob', ['alice', 'Torq'])).toBe(false);
    expect(isOwnName(undefined, ['alice'])).toBe(false);
  });
});
