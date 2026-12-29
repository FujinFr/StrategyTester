// VerifyTweetForm — paste the link of a tweet about a token to have it checked BEFORE buying (spec §10.6).
import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { TextField } from '@mui/material';
import { Button, ErrorMessage, HttpErrorMessage } from '@/common/components';
import { HttpError } from '@/common/api/http';
import { useVerifyTweet } from '../hooks/useTweets';

export function VerifyTweetForm({ mint }: { mint: string }) {
  const [url, setUrl]: [string, Dispatch<SetStateAction<string>>] = useState('');
  const verify = useVerifyTweet(mint);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    verify.mutate(url.trim(), { onSuccess: () => setUrl('') });
  };
  return (
    <form className="st-stack" onSubmit={submit}>
      <div className="st-fields">
        <TextField id="tweetUrl" label="Link of a tweet about this token" placeholder="https://x.com/name/status/123" value={url}
          onChange={(event) => setUrl(event.target.value)} required slotProps={{ htmlInput: { maxLength: 2048, pattern: '.*\\S.*', readOnly: verify.isPending } }} />
        <div><Button type="submit" busy={verify.isPending}>Check the tweet</Button></div>
      </div>
      <div role="status" className="st-label">{verify.data && outcome(verify.data.status)}</div>
      {verify.isError && <VerifyError error={verify.error} />}
    </form>
  );
}

/** The API serves a report of less than ten minutes as it is, instead of asking X again. */
function outcome(status: 'pending' | 'done'): string {
  return status === 'pending' ? 'Check asked: the verdict will show in the list below.' : 'Already checked a few minutes ago: see the list below.';
}

function VerifyError({ error }: { error: Error }) {
  const status: number | undefined = error instanceof HttpError ? error.status : undefined;
  if (status === 400) return <ErrorMessage title="Not the link of a tweet" message="It looks like https://x.com/name/status/123." />;
  return <HttpErrorMessage error={error} />;
}
