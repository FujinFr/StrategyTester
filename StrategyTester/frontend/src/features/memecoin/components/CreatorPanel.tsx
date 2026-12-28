// CreatorPanel — what became of the tokens a creator already launched. Information only: it is not part of the token's score.
import { Stack } from '@mui/material';
import { formatInstant } from '@/common/utils/format';
import type { AnnouncedXAccountDto, TokenCreatorDto } from '../types';
import { SentenceList } from './SentenceList';

export function CreatorPanel({ creator }: { creator: TokenCreatorDto }) {
  const { knownTokens, observedSince, reputation, xAccount }: TokenCreatorDto = creator;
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
      <p>{xAccount === null ? 'Aucun compte X connu pour ce token.' : <XAccountUse account={xAccount} />}</p>
      <p>Affiché à titre d'information : ne compte pas dans le score du token.</p>
    </Stack>
  );
}

function XAccountUse({ account }: { account: AnnouncedXAccountDto }) {
  const { handle, otherCreators, otherTokens }: AnnouncedXAccountDto = account;
  return (
    <>
      Compte X annoncé : <strong>@{handle}</strong>.{' '}
      {otherCreators === 0
        ? 'Aucun autre créateur connu ne l\'annonce.'
        : <>
          Aussi annoncé par <strong className="st-num">{otherCreators} {otherCreators > 1 ? 'autres créateurs' : 'autre créateur'}</strong> ({otherTokens}{' '}
          {otherTokens > 1 ? 'tokens' : 'token'}) : même équipe, ou compte connu copié.
        </>}
    </>
  );
}
