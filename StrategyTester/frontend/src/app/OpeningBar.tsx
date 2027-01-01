// OpeningBar — a thin bar at the very top while the code of the next page is downloaded: until then the old page stays on screen.
import { useNavigation } from 'react-router-dom';
import { Loader } from '@/common/components';

export function OpeningBar() {
  const { state }: ReturnType<typeof useNavigation> = useNavigation();
  return <div className="st-opening"><Loader active={state === 'loading'} label="Opening the page" /></div>;
}
