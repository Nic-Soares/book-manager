# Roadmap — Estante

Mapeamento das próximas mudanças, a partir da branch `development`.

## Checklist geral

Uma linha por branch da seção "Ordem sugerida e branches" mais abaixo.

- [x] **`feature/schema-edicoes-itens`** — schema `edicoes`/`itens`, NanoID,
      migração, `localizacao` removida, tabela legada descartada em vez de
      renomeada. Commitado.
- [x] **`feature/remover-compressao-capa`** — capa gravada como recebida
      (sem resize/reencode), extensão detectada pelo Content-Type real,
      `sharp` removido do projeto e `--allow-ffi` não é mais necessário em
      nenhuma task.
- [ ] `feature/api-edicoes-itens`
- [ ] `feature/trocar-capa`
- [ ] `feature/status-item` — colunas `status`/`vendido_em` já existem no
      schema (vieram junto da branch acima), mas sem rota, sem lógica de
      split de quantidade, sem UI. Falta tudo além do campo.
- [ ] `feature/adicionar-manual-direto`
- [ ] `feature/frontend-edicoes-itens`

## Decisões em aberto (bloqueiam branches futuras)

1. **Split de quantidade ao vender** (afeta `feature/status-item`): item com
   `quantidade: 3`, vende 1 — divide a linha automaticamente (recomendo) ou
   força quantidade sempre 1 por cópia? Ver seção 6.
2. **Status `reservado`**: entra como terceiro estado ou fica só
   disponível/vendido? Ver seção 6.

## Decisões já fechadas

- Exclusão de item **não** apaga a edição (capa e catálogo sobrevivem com
  estoque zerado, sem cascata).
- `localizacao` saiu do modelo inteiro — não era campo usado na prática.
  `observacoes` cobre qualquer anotação livre que substitua isso.
- Migração de bancos legados agora **descarta** a tabela `livros` antiga
  (`DROP TABLE`) em vez de mantê-la como backup renomeado.
- Prioridade de `edicoes` (repositório local) sobre as APIs externas no
  lookup fica pra `feature/api-edicoes-itens` — mexe em `server/lookup.ts`,
  fora do escopo da branch de schema.

---

## 0. Mudança de modelo: Edição × Item — ✅ feito

Hoje a tabela `livros` mistura duas coisas que são conceitualmente
diferentes:

- **O que o livro é**: título, autores, editora, idioma, capa, ISBN — dados
  que descrevem uma edição específica de uma obra.
- **O que você tem para vender**: preço, quantidade, condição, status —
  dados sobre o seu estoque daquela edição.

Isso é o que trava os pedidos #2, #4, #5 e #6: capa hoje pertence à linha de
estoque (`livros.capa_path`), então "trocar a capa" ou "vincular a capa à
unicidade do livro" não tem onde morar sem duplicar a capa em cada cópia.
Status de venda também não tem onde morar de forma limpa. A solução é
separar em duas tabelas.

### `edicoes` (o que o livro é)

| Campo | Tipo | Observação |
|---|---|---|
| `id` | TEXT (NanoID) PK | Identificador único da edição/variante — **não** é o ISBN. Ver seção 1. |
| `isbn` | TEXT, nullable, indexado | ID agrupador. Pode ser nulo (mangá sem match, item cadastrado manual sem código). |
| `tipo` | `livro` \| `manga` \| `hq` | |
| `titulo`, `subtitulo`, `autores`, `editora`, `idioma`, `ano_publicacao`, `paginas`, `categorias`, `serie`, `volume` | — | Igual ao que já existe hoje |
| `capa_path` | TEXT, nullable | Arquivo local. Agora pertence à edição, não à cópia. |
| `variante_capa` | TEXT, nullable | Rótulo livre pra variante que metadado não descreve (ex: "capa alternativa B", "1ª tiragem") |
| `fonte`, `external_id` | — | Proveniência do metadado (Google Books / AniList / manual) |
| `criado_em` | — | |

### `itens` (o que você tem pra vender)

| Campo | Tipo | Observação |
|---|---|---|
| `id` | INTEGER PK autoincrement | Interno, como hoje |
| `edicao_id` | TEXT, FK → `edicoes.id` | |
| `preco`, `quantidade`, `estado_conservacao`, `observacoes` | — | Igual ao que já existe hoje (sem `localizacao` — removida, ver decisões fechadas) |
| `status` | `disponivel` \| `reservado` \| `vendido` | Coluna existe; rota/lógica/UI ainda não — ver seção 6 |
| `vendido_em` | TEXT, nullable | Preenchido quando `status` vira `vendido` |
| `criado_em` | — | |

Cadastrar um livro passa a ser: encontrar ou criar a `edicao` (por ISBN, ou
nova se não existir), depois criar o `item` de estoque apontando pra ela. Se
você escaneia o mesmo ISBN de novo, o fluxo de duplicidade que já existe
(`contarPorIsbn`) continua funcionando, só que agora resolve pra "edição já
catalogada, criar novo item ou somar quantidade" — o que é mais preciso do
que hoje.

**Migração:** cada linha de `livros` atual vira 1 `edicao` (com um NanoID
novo) + 1 `item` apontando pra ela. A tabela antiga é descartada em seguida.
Testado com um banco simulando o schema pré-split.

---

## 1. NanoID como identificador de edição — ✅ feito

Cada edição — inclusive a "padrão", sem nenhuma variante especial — recebe
um NanoID (`edicoes.id`) gerado no cadastro. É esse ID, não o ISBN, que
outras tabelas referenciam (`itens.edicao_id`, capa, futuro histórico de
preço, etc). O ISBN continua existindo como campo de busca/agrupamento, mas
deixa de ser o identificador primário — o que já é necessário hoje pra
itens sem ISBN (mangá via AniList, cadastro manual).

Pacote: `nanoid` (via `npm:nanoid` no Deno), alfabeto sem caracteres
ambíguos (sem 0/O, 1/I/l), 12 caracteres.

## 2. O que determina uma variante — 🟡 parcialmente implementado

Regra aplicada na importação de CSV (`server/db.ts`, `mesmaEdicao` /
`encontrarEdicaoEquivalente`, usada por `importarLivro`). Ainda falta
aplicar o mesmo critério no fluxo de cadastro manual/lookup por ISBN
(`inserirLivro` em `server/routes/livros.ts` sempre cria edição nova, sem
checar equivalência) — isso entra em `feature/api-edicoes-itens`, que
reescreve as rotas de busca/criação de edição.

Dimensões **estruturadas** (participam de comparação automática):

1. **ISBN** — sinal mais forte; se só um dos dois lados tem ISBN, nunca
   casa (evita fundir um item sem ISBN com um que tem).
2. **Idioma** — PT-BR vs. EN vs. JP é sempre edição diferente, mesmo que o
   ISBN internacional agrupe todos (caso comum em obras japonesas
   catalogadas por serviços como AniList, que não distinguem por país).
3. **Editora** — cobre mesma língua, editoras diferentes por país/região
   (ex. edição PT de Portugal vs. edição BR).
4. **`ano_publicacao`** — reimpressão/nova edição com ano diferente conta
   como edição diferente. **Decisão revista**: originalmente ficava fora do
   modelo (ver nota abaixo), mas na prática o ano nem sempre vem acompanhado
   de ISBN diferente, então virou dimensão estruturada.
5. **`variante_capa`** — texto livre pro valor (capa alternativa, tiragem
   especial, edição de colecionador — o que nenhuma API de metadado
   descreve), mas agora **participa da comparação automática** como as
   demais: dois valores diferentes (ou um preenchido e outro vazio) contam
   como edições diferentes. Só não há ainda formulário de cadastro/edição
   pra preenchê-lo — hoje só chega via coluna `variante_capa` no
   CSV de importação/exportação.

Fica **fora** do modelo (não vira campo estruturado, pelo menos por agora):
encadernação (capa dura/brochura) — não tem coluna própria; quem quiser
diferenciar por enquanto usa `variante_capa` como campo livre pra isso.

**Efeito prático (hoje, só na importação):** duas linhas de CSV só se
fundem em uma única edição (somando quantidade) se ISBN (ou
título+autores+série+volume, na ausência de ISBN) **e**
idioma+editora+ano_publicacao+variante_capa baterem todos. Qualquer uma
dessas quatro última divergindo — mesmo com ISBN igual — vira edição nova
(evita, por exemplo, uma edição PT-BR ganhar por engano o idioma de uma
edição EN que compartilha ISBN internacional, ou uma reimpressão de ano
diferente ser tratada como a mesma cópia).

---

## 3. Remover compressão de capa — ✅ feito

`server/imagem.ts` reamostrava pra ~500px e reencodava em JPEG qualidade 78
antes de gravar em `capas/`. Isso saiu — a capa é gravada como recebida,
byte a byte. A extensão do arquivo (`.jpg`/`.png`/`.webp`/`.gif`) é
detectada pelo `Content-Type` real da resposta, não mais fixa em `.jpg`;
`CAPA_PATH_VALIDA` (agora exportada de `imagem.ts` e reaproveitada em
`routes/livros.ts`, sem duplicar o regex) aceita as quatro. `sharp` saiu do
projeto — nenhuma task precisa mais de `--allow-ffi`.

**Trade-off que fica registrado:** sem compressão, capas de API em alta
resolução ou fotos de celular (upload manual) podem passar de alguns MB
cada. Num acervo de centenas de itens isso é dezenas a centenas de MB extra
em `capas/` e carregamento mais lento na listagem (que já usa thumbnail via
CSS, não via arquivo redimensionado — então o navegador baixa o arquivo
inteiro pra exibir pequeno). Aceitável pra uso pessoal local; se algum dia a
listagem ficar perceptivelmente lenta, a mitigação é servir um thumbnail
gerado sob demanda (endpoint `/capas/:id/thumb`) sem tocar no arquivo
original — mantém "sem compressão no que é salvo" intacto.

## 4. Trocar a capa (API ou upload local) — ⬜ não implementado

Nova rota `POST /api/edicoes/:id/capa`, aceitando:
- `capa_url` (string) — mesmo caminho que já existe hoje pro fluxo de busca
  por título, sem compressão (ver item 3).
- `arquivo` (multipart, upload direto) — caso novo: foto/scan da capa real
  daquela cópia física.

Grava em `capas/`, atualiza `edicoes.capa_path`, remove o arquivo antigo se
não estiver referenciado por nenhuma outra edição (reaproveita a lógica que
já existe em `contarPorCapa`/`removerCapa`). UI: botão "Trocar capa" no
formulário de edição, com as duas opções (colar URL ou selecionar arquivo).

## 5. Adicionar item direto, sem buscar primeiro — ⬜ não implementado

Botão "Adicionar manualmente" na tela de Captura, ao lado do campo de
busca. Abre o formulário zerado direto em modo revisão (sem passar por
`buscando`/`selecionando`), sem ISBN nem edição pré-vinculada — ao salvar,
cria uma `edicao` nova (sem ISBN, `fonte: "manual"`) e o `item`
correspondente.

## 6. Status do item (vendido / não vendido) — 🚧 schema pronto, resto não

Campo `itens.status`: `disponivel` | `reservado` | `vendido`, e
`itens.vendido_em` — colunas já existem (seção 0). Falta a rota, a lógica
de split e a UI na tela de Acervo.

Sugestão de incluir `reservado` além do par óbvio — cobre o caso real de
"combinei com alguém, ainda não recebi" sem precisar decidir na hora entre
vendido e disponível. Se não fizer sentido pro seu fluxo, tiro e fica só o
par. **Decisão em aberto, ver checklist geral.**

**Decisão em aberto — como isso interage com `quantidade`:** se um item tem
`quantidade: 3` (três cópias idênticas, mesma condição/preço) e você vende
1, o que acontece com a linha? Duas opções:

- **(A) Divide a linha automaticamente**: `quantidade` do item original cai
  pra 2 (continua `disponivel`), e nasce um novo item com `quantidade: 1` e
  `status: vendido`. Mantém o cadastro rápido em lote (escaneia uma vez pra
  N cópias) e o histórico de venda fica exato. Mais lógica pra escrever.
- **(B) Quantidade sempre 1**: cada cópia física vira sua própria linha de
  item desde o cadastro — sem "quantidade N", sem split. Mais simples de
  implementar e de raciocinar, mas cadastrar 5 cópias idênticas vira 5
  saves em vez de 1.

Minha recomendação é (A) — o cadastro rápido em lote é o princípio nº1 do
projeto, não vale abrir mão dele pra simplificar a implementação de status.
Mas quero confirmar com você antes de implementar, porque muda a superfície
da API (`PATCH /itens/:id/status` precisa de lógica de split em vez de só
trocar um campo). **Decisão em aberto, ver checklist geral.**

---

## Ordem sugerida e branches

Tudo a partir de `development`, uma PR por branch, merge sequencial (cada
uma depende da anterior, exceto onde marcado):

1. **`feature/schema-edicoes-itens`** ✅ — tabelas novas, NanoID, migração
   dos dados de `livros` existentes, ajuste de `server/db.ts`. Base de tudo
   abaixo; sem ela os itens 2, 4 e 6 não têm onde encostar.
2. **`feature/remover-compressao-capa`** ✅ — mexeu em `server/imagem.ts`
   e `server/routes/livros.ts` (regex de validação compartilhado).
3. **`feature/api-edicoes-itens`** — reescreve `server/routes/livros.ts`
   (e possivelmente separa em `routes/edicoes.ts` + `routes/itens.ts`) pra
   refletir o schema novo, incluindo a regra de variante da seção 2 e a
   prioridade de `edicoes` sobre as APIs externas no lookup.
4. **`feature/trocar-capa`** — rota de upload + UI, depende de #1 (capa
   agora vive em `edicoes`) e #2.
5. **`feature/status-item`** — lógica de split (se confirmado o caminho A),
   rota, UI de marcar vendido/reservado na tela de Acervo. Depende de #1 e
   #3.
6. **`feature/adicionar-manual-direto`** — botão + fluxo direto na
   Captura. Depende de #3 (precisa da rota de criar edição solta).
7. **`feature/frontend-edicoes-itens`** — ajusta `client/src/lib/types.ts`,
   `api.ts` e as telas (Captura, Acervo, formulários) pro shape novo de uma
   vez, na sequência que fizer mais sentido conforme as PRs de backend forem
   fechando — pode ser dividida por tela em vez de uma PR única, a decidir
   quando chegar lá.

`main` continua só recebendo merge de `development` quando um conjunto de
mudanças estiver testado ponta a ponta — sem commit direto.

---

## Bug corrigido: capa não aparecia após o scan

Reportado depois do commit do schema: escanear um livro funcionava (título,
autor etc. vinham certos), mas a capa parecia não ter sido encontrada.
Investigado ponta a ponta — a API sempre trouxe e salvou `capa_path`
corretamente (confirmado via curl direto e via rede no navegador). A causa
real: `LivroForm.tsx` nunca renderizava nenhuma imagem, então não havia
como o usuário confirmar visualmente que a capa tinha sido baixada. Corrigi
adicionando a prévia da capa (ou um placeholder "Sem capa") no topo do
formulário de revisão. Confirmado no navegador com "O Hobbit".

## Commit pendente

Branch atual `feature/remover-compressao-capa`, criada a partir da tip de
`feature/schema-edicoes-itens` (já commitada). Rode isto na raiz do
projeto:

```bash
git add -A
git commit -m "Remove compressão de capa e mostra prévia no formulário

- Capa gravada como recebida (sem resize/reencode); extensão
  detectada pelo Content-Type real em vez de fixa em .jpg
- Remove a dependência sharp e --allow-ffi de todas as tasks
- Compartilha CAPA_PATH_VALIDA entre imagem.ts e routes/livros.ts
  em vez de duplicar o regex
- Corrige LivroForm.tsx, que nunca renderizava a capa encontrada
  pela busca — o dado chegava certo do servidor, mas sem feedback
  visual parecia que a capa tinha falhado"
```
