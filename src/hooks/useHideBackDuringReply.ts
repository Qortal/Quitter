import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  isKeyboardOpen,
  subscribeKeyboardViewport,
} from '../utils/pageScroll';
import {
  backButtonHiddenDuringReply,
  replyComposerWriting,
  subscribeReplyComposer,
} from '../utils/replyComposerFocus';

function phoneWidth(): boolean {
  return typeof window !== 'undefined' && window.innerWidth <= 1000;
}

/** Floating back button would sit on the reply Post button. */
export function useHideBackDuringReply(): boolean {
  const writing = useSyncExternalStore(
    subscribeReplyComposer,
    replyComposerWriting,
    () => false
  );
  const [keyboard, setKeyboard] = useState(false);
  const [phone, setPhone] = useState(phoneWidth);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const updateKeyboard = () => setKeyboard(isKeyboardOpen());
    const updatePhone = () => setPhone(phoneWidth());
    updateKeyboard();
    updatePhone();
    const stopKeyboard = subscribeKeyboardViewport(updateKeyboard);
    window.addEventListener('resize', updatePhone);
    return () => {
      stopKeyboard();
      window.removeEventListener('resize', updatePhone);
    };
  }, []);

  useEffect(() => {
    setHidden((current) =>
      backButtonHiddenDuringReply(phone, writing, keyboard, current)
    );
  }, [phone, writing, keyboard]);

  return hidden;
}
