import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { HashtagLinkRedirect } from '../../routes/HashtagLinkRedirect';

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/hashtag/:tag" element={<HashtagLinkRedirect />} />
        <Route path="/search/hashtags" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
  return screen.getByTestId('where').textContent;
}

describe('HashtagLinkRedirect', () => {
  it("opens the tag's page from Q-Search's link", () => {
    expect(open('/hashtag/coffee')).toBe('/search/hashtags?q=coffee');
  });

  it('drops a # that came along in the link', () => {
    expect(open('/hashtag/%23Coffee')).toBe('/search/hashtags?q=Coffee');
  });
});
