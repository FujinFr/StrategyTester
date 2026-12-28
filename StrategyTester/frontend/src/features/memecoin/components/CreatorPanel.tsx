// CreatorPanel — what became of the tokens a creator already launched. Information only: it is not part of the token's score.
import { Stack } from '@mui/material';
import { formatInstant } from '@/common/utils/format';
import type { TokenCreatorDto } from '../types';
import { SentenceList } from './SentenceList';

export function CreatorPanel({ creator }: { creator: TokenCreatorDto }) {
  const { knownTokens, observedSince, reputation }: TokenCreatorDto = creator;
  return (
    <Stack spacing={2}>
      <div>
        <strong className="st-num">{knownTokens} {knownTokens > 1 ? 'tokens connus' : 'token connu'}</strong> de ce créateur, celui-ci compris.
        <br />
        Observation depuis le <span className="st-num">{formatInstant(observedSince)}</span> (heure locale) : ce qui précède est inconnu.
      </div>
      {reputation === null
        ? <p>Pas assez de recul pour juger ce créateur.</p>
        : <SentenceList title={`Ses derniers tokens, au ${formatInstant(reputation.computedAt)}`} sentences={reputation.parts.map((part) => part.text)} />}
      <p>Affiché à titre d'information : ne compte pas dans le score du token.</p>
    </Stack>
  );
}
