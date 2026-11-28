/** @jsxRuntime automatic */
/** @jsxImportSource react */
// Email com o código de login (OTP), em react-email, no mesmo papel de cupom do jogo: logo no topo, linhas
// tracejadas, o código grande (num texto só, para copiar inteiro), validade e o aviso de "se não foi você".
// O logo vem do site (public/email/logo.png): cliente de email não mostra SVG nem fonte da web. Sem o endereço do
// site (antes de ter domínio), o nome sai em texto.
import { Body, Container, Head, Heading, Html, Img, Link, Preview, Section, Text } from 'react-email';

const INK = '#2b2a2e';
const MUTED = '#77736c';
const PAPER = '#fbf8ef';
const BG = '#dcecec';
const BLUE = '#1d4fa0';
// impressora de cupom: a Space Mono não chega no email, então cai nas monoespaçadas do sistema
const MONO = "'Space Mono', 'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace";

export interface LoginCodeProps {
  code: string;
  /** Endereço do site (o logo vem de lá). Vazio: o nome sai em texto. */
  siteUrl: string;
}

const line = '--------------------------------';

function Dashes() {
  return <Text style={{ fontFamily: MONO, fontSize: 13, color: INK, opacity: 0.35, margin: '10px 0', overflow: 'hidden', whiteSpace: 'nowrap', textAlign: 'center' }}>{line}</Text>;
}

export function LoginCodeEmail({ code, siteUrl }: LoginCodeProps) {
  return (
    <Html lang="pt-BR">
      <Head />
      <Preview>{`Seu código do Gatobu: ${code}`}</Preview>
      <Body style={{ margin: 0, padding: '32px 12px', backgroundColor: BG, fontFamily: MONO, color: INK }}>
        <Container style={{ maxWidth: 380, margin: '0 auto', backgroundColor: PAPER, padding: '26px 28px 22px', borderBottom: `3px dashed ${BG}` }}>
          <Text style={{ fontFamily: MONO, fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: MUTED, textAlign: 'center', margin: 0 }}>Cadastro de passageiro</Text>
          <Section style={{ padding: '10px 0 2px' }}>
            {siteUrl ? (
              <Img src={`${siteUrl}/email/logo.png`} alt="Gatobu" width={160} height={54} style={{ display: 'block', margin: '0 auto' }} />
            ) : (
              <Heading as="h1" style={{ fontFamily: 'Helvetica, Arial, sans-serif', fontWeight: 800, fontSize: 40, margin: 0, textAlign: 'center', color: INK }}>
                Gatobu
              </Heading>
            )}
          </Section>
          <Dashes />
          <Text style={{ fontFamily: MONO, fontSize: 13, textTransform: 'uppercase', textAlign: 'center', margin: '0 0 14px' }}>Seu código para entrar</Text>
          {/* o código num texto só (espaçado com letter-spacing, sem espaços de verdade): copia inteiro de uma vez */}
          <table role="presentation" cellPadding={0} cellSpacing={0} style={{ margin: '0 auto' }}>
            <tbody>
              <tr>
                <td
                  style={{
                    padding: '8px 4px 8px 16px', // o letter-spacing deixa espaço depois do último dígito: compensa à esquerda
                    fontFamily: MONO,
                    fontWeight: 700,
                    fontSize: 36,
                    lineHeight: '46px',
                    letterSpacing: 12,
                    color: INK,
                    borderTop: `2px solid ${INK}`,
                    borderBottom: `2px solid ${INK}`,
                    whiteSpace: 'nowrap',
                    userSelect: 'all',
                    WebkitUserSelect: 'all',
                  }}
                >
                  {code}
                </td>
              </tr>
            </tbody>
          </table>
          <Text style={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', color: MUTED, textAlign: 'center', margin: '14px 0 0' }}>Vale por 10 minutos</Text>
          <Dashes />
          <Text style={{ fontFamily: MONO, fontSize: 12, lineHeight: '19px', color: MUTED, margin: 0, textAlign: 'center' }}>
            Se não foi você que pediu, é só ignorar este email: ninguém entra na sua conta sem o código.
          </Text>
          <Text style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', color: MUTED, textAlign: 'center', margin: '18px 0 0' }}>
            {siteUrl ? (
              <Link href={siteUrl} style={{ color: BLUE, textDecoration: 'none' }}>
                obrigado, volte sempre
              </Link>
            ) : (
              'obrigado, volte sempre'
            )}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

/** A versão em texto simples (o código inteiro numa linha). */
export const loginCodeText = ({ code, siteUrl }: LoginCodeProps) =>
  `Gatobu\n\nSeu código para entrar: ${code}\n\nVale por 10 minutos. Se não foi você que pediu, é só ignorar este email: ninguém entra na sua conta sem o código.${siteUrl ? `\n\n${siteUrl}` : ''}`;

LoginCodeEmail.PreviewProps = { code: '483920', siteUrl: 'http://localhost:5173' } satisfies LoginCodeProps;

export default LoginCodeEmail;
