// VerifyTweetForm — check a tweet BEFORE buying (spec §10.6). react-hook-form + zod resolver.
// Docs: https://react-hook-form.com/get-started#SchemaValidation
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/shared/ui';
import { VerifyTweetSchema, type VerifyTweetValues } from './verifyTweet.schema';

export interface VerifyTweetFormProps {
  onSubmit: (values: VerifyTweetValues) => void;
}

export function VerifyTweetForm(props: VerifyTweetFormProps) {
  void [props, useForm, zodResolver, Button, VerifyTweetSchema];
  return null; // TODO
}
