import { randomInt } from "node:crypto";
import { fold } from "@sm/shared";

// Palavras comuns, sem acento e sem letras que se confundem ao ditar ou copiar (a senha vai pelo WhatsApp).
const words =
  `abacate abelha acerola agua aipim alegria algodao alho alvorada amendoim amigo amora anel anjo arara areia arroz
aurora avental azeite azul bacia baleia balde banana banco bandeira barco batata beija beterraba bicicleta biscoito
bolacha bolo bolsa bombom borboleta bosque botao brisa cacau cadeira cafe caju calcada caminho campo caneca caneta
canoa capim caqui carambola carinho carro casa castanha cavalo cebola cenoura cereja chave chuva cidade cinema circo
coco coelho colher colina cometa coqueiro coracao corda coruja cravo cristal dente doce domingo dourado elefante
escada escola espelho estrela farinha farol feijao feira festa figo flauta floresta flor fogueira folha formiga
fruta fubica gaivota galho garfo gato gaveta gelo girafa girassol goiaba golfinho grama horta janela jardim jasmim
jornal lagoa lapis laranja leite leque limao livro lua macaco mamao manga manteiga mapa mar margarida maracuja
martelo mel melancia mesa milho mochila moeda montanha morango musica navio neblina ninho nuvem oceano onda orvalho
ovelha padaria palmeira panela papel parque passaro pato pente pera peteca pipoca piano pinheiro planeta pomar ponte
porta praia prato quintal radio raio rede relogio remo rio rosa sabao saco sapato semente serra sino sol sorvete
tapete tartaruga teclado telhado tesoura tigela tijolo tomate trem trigo trilha trovao tucano uva vagalume vela
veleiro vento verao viola violeta xicara zebra`.split(/\s+/);

/** Senha provisória legível, ex.: "girassol-trigo-472". Vale poucos dias e precisa ser trocada no primeiro acesso. */
export function readablePassword() {
  const pick = () => words[randomInt(words.length)]!;
  const first = pick();
  let second = pick();
  while (second === first) second = pick();
  return `${first}-${second}-${String(randomInt(1000)).padStart(3, "0")}`;
}

// Senhas que aparecem no topo das listas de vazamentos (inclusive as brasileiras).
const common = new Set([
  "12345678",
  "123456789",
  "1234567890",
  "87654321",
  "11111111",
  "00000000",
  "12341234",
  "11223344",
  "123123123",
  "password",
  "password1",
  "senha123",
  "senha1234",
  "senhasenha",
  "qwertyui",
  "qwerty123",
  "abcd1234",
  "abc12345",
  "iloveyou",
  "brasil123",
  "deusefiel",
  "jesus123",
  "jesuscristo",
  "mudar123",
  "trocar123",
  "admin123",
  "teste123",
]);

/** Regras da senha da pessoa: só tamanho e não ser das mais comuns (sem exigir símbolo ou maiúscula). */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (password.length > 128) return "A senha pode ter no máximo 128 caracteres.";
  if (common.has(password.toLowerCase()) || /^(.)\1+$/.test(password))
    return "Essa senha é muito comum. Escolha outra.";
  return null;
}

/** Login sugerido a partir do nome: primeiro e último nome, ex.: "Ana Beatriz Souza" → "ana.souza". */
export function usernameFromName(fullName: string) {
  const parts = fold(fullName)
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((p) => p && !["da", "de", "do", "das", "dos", "e"].includes(p));
  const base = parts.length > 1 ? `${parts[0]}.${parts.at(-1)}` : (parts[0] ?? "socio");
  return base.slice(0, 26);
}

/** Endereço que nunca recebe e-mail, para contas sem e-mail (o Better Auth exige um e-mail por conta). */
export const noEmailFor = (username: string) => `${username}@sem-email.invalid`;
export const isNoEmail = (email: string) => email.endsWith("@sem-email.invalid");
