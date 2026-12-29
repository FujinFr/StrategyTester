// The e-mails of the account life cycle, in French like the front. Plain text: nothing to escape, no tracking.
import type { IMail } from '../../../integrations/smtp/send-mail';

export function verificationMail(to: string, url: string): IMail {
  return {
    to,
    subject: 'Confirmez votre adresse e-mail',
    text: `Bienvenue sur StrategyTester.\n\nConfirmez votre adresse en ouvrant ce lien :\n${url}\n\nVous n’avez pas créé de compte ? Ignorez ce message.`,
  };
}

export function resetPasswordMail(to: string, url: string): IMail {
  return {
    to,
    subject: 'Choisir un nouveau mot de passe',
    text: `Pour choisir un nouveau mot de passe, ouvrez ce lien (valable une heure) :\n${url}\n\nVous n’avez rien demandé ? Ignorez ce message : votre mot de passe ne change pas.`,
  };
}
