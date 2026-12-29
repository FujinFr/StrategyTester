// CreatorPanel — what became of the tokens a creator already launched. Information only: it is not part of the token's score.
import { Stack } from '@mui/material';
import { Badge } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import { useIsXContact } from '../context/x-contacts';
import type { AnnouncedXAccountDto, TokenCreatorDto } from '../types';
import { SentenceList } from './SentenceList';

export function CreatorPanel({ creator }: { creator: TokenCreatorDto }) {
  const { knownTokens, observedSince, reputation, xAccount }: TokenCreatorDto = creator;
  return (
    <Stack spacing={2}>
      <div>
        <strong className="st-num">{knownTokens} {knownTokens > 1 ? 'known tokens' : 'known token'}</strong> from this creator, this one included.
        <br />
        Watched since <span className="st-num">{formatInstant(observedSince)}</span> (local time): what came before is unknown.
      </div>
      {reputation === null
        ? <p>Not enough history to judge this creator.</p>
        : <SentenceList title={`Their latest tokens, as of ${formatInstant(reputation.computedAt)}`} sentences={reputation.parts.map((part) => part.text)} />}
      <p>{xAccount === null ? 'No X account known for this token.' : <XAccountUse account={xAccount} />}</p>
      <p>Shown for information: it does not count in the token's score.</p>
    </Stack>
  );
}

function XAccountUse({ account }: { account: AnnouncedXAccountDto }) {
  const { handle, otherCreators, otherTokens }: AnnouncedXAccountDto = account;
  const isContact: boolean = useIsXContact(handle);
  return (
    <>
      X account announced: <strong>@{handle}</strong>.{' '}
      {isContact && <><Badge tone="accent">In your X contacts</Badge> Anyone can name an account: check on X that it really talks about this token.{' '}</>}
      {otherCreators === 0
        ? 'No other known creator announces it.'
        : <>
          Also announced by <strong className="st-num">{otherCreators} {otherCreators > 1 ? 'other creators' : 'other creator'}</strong> ({otherTokens}{' '}
          {otherTokens > 1 ? 'tokens' : 'token'}): the same team, or a known account being copied.
        </>}
    </>
  );
}
