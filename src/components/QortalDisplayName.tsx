import { styled } from '@mui/system';
import { nameHasCancelMark } from '../utils/mentionSearch';

const CancelledName = styled('span')(({ theme }) => ({
  color: theme.palette.error.main,
  textDecoration: 'line-through',
  textDecorationColor: theme.palette.error.main,
  textDecorationThickness: '2px',
}));

interface QortalDisplayNameProps {
  name: string;
  prefix?: string;
}

export function QortalDisplayName({
  name,
  prefix = '',
}: QortalDisplayNameProps) {
  const text = `${prefix}${name}`;
  if (!nameHasCancelMark(name)) {
    return <>{text}</>;
  }

  return <CancelledName data-cancelled-name="true">{text}</CancelledName>;
}
