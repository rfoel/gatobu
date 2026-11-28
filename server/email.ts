// Envio do email com o código de login: o HTML sai do template em react-email (emails/login-code.tsx), com uma
// versão em texto simples junto.
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { render } from '@react-email/render';
import type { Mailer } from './app';
import { LoginCodeEmail, loginCodeText } from './emails/login-code';

/** O site (de onde vem o logo do email). Sem domínio ainda: vazio, e o email usa o nome em texto. */
const SITE = (process.env.SITE_URL ?? '').replace(/\/$/, '');

export async function loginCodeEmail(code: string) {
  const props = { code, siteUrl: SITE };
  return { subject: `Seu código do Gatobu: ${code}`, html: await render(LoginCodeEmail(props)), text: loginCodeText(props) };
}

/** Amazon SES (produção). from: "Gatobu <noreply@dominio>". */
export function sesMailer(from: string): Mailer {
  const ses = new SESv2Client({});
  return {
    async sendLoginCode(email, code) {
      const m = await loginCodeEmail(code);
      await ses.send(
        new SendEmailCommand({
          FromEmailAddress: from,
          Destination: { ToAddresses: [email] },
          Content: {
            Simple: {
              Subject: { Data: m.subject, Charset: 'UTF-8' },
              Body: { Html: { Data: m.html, Charset: 'UTF-8' }, Text: { Data: m.text, Charset: 'UTF-8' } },
            },
          },
        }),
      );
    },
  };
}

/** Servidor local: não manda email, só mostra o código no terminal. */
export const consoleMailer: Mailer = {
  async sendLoginCode(email, code) {
    console.log(`código de login para ${email}: ${code}`);
  },
};
