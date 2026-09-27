import { useEffect, useState } from 'react';

export function usePhoneLayout() {
  const [phone, setPhone] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 1000px)').matches
  );

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1000px)');
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return phone;
}
