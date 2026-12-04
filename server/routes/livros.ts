import { Hono } from "hono";
import {
  atualizarLivro,
  contarPorCapa,
  contarPorIsbn,
  db,
  definirCapaEdicao,
  encontrarEdicaoEquivalente,
  estatisticas,
  excluirLivro,
  importarLivro,
  listarLivros,
  type NovoLivro,
  obterEdicaoIdDoItem,
  obterLivro,
} from "../db.ts";
import {
  baixarEProcessarCapa,
  CAPA_PATH_VALIDA,
  removerCapa,
  salvarCapaEnviada,
} from "../imagem.ts";

const ESTADOS_VALIDOS = ["Novo", "Como Novo", "Muito Bom", "Bom", "Aceitável"];
const TIPOS_VALIDOS = ["livro", "manga", "hq"] as const;
const FONTES_VALIDAS = ["manual", "google_books", "anilist"] as const;
const ORDENACOES_VALIDAS = [
  "titulo_asc",
  "criado_em_desc",
  "preco_asc",
  "preco_desc",
];

function validarLivro(
  body: Record<string, unknown>,
  parcial: boolean,
): { erro: string } | { dados: Partial<NovoLivro> } {
  const dados: Partial<NovoLivro> = {};

  if (body.tipo !== undefined) {
    if (
      typeof body.tipo !== "string" ||
      !TIPOS_VALIDOS.includes(body.tipo as typeof TIPOS_VALIDOS[number])
    ) {
      return { erro: `tipo deve ser um de: ${TIPOS_VALIDOS.join(", ")}` };
    }
    dados.tipo = body.tipo as NovoLivro["tipo"];
  } else if (!parcial) {
    dados.tipo = "livro";
  }

  if (body.isbn !== undefined) {
    if (body.isbn !== null && typeof body.isbn !== "string") {
      return { erro: "isbn deve ser uma string ou nulo" };
    }
    const isbn = body.isbn === null ? "" : body.isbn.replace(/[\s-]/g, "");
    if (isbn && !/^(?:\d{8,14}|\d{9}[\dXx])$/.test(isbn)) {
      return { erro: "isbn deve conter um ISBN/EAN válido" };
    }
    dados.isbn = isbn ? isbn.toUpperCase() : null;
  } else if (!parcial) {
    dados.isbn = null;
  }

  if (body.titulo !== undefined) {
    if (typeof body.titulo !== "string" || !body.titulo.trim()) {
      return { erro: "titulo deve ser uma string não vazia" };
    }
    dados.titulo = body.titulo.trim();
  } else if (!parcial) {
    return { erro: "titulo é obrigatório" };
  }

  if (body.preco !== undefined) {
    if (
      typeof body.preco !== "number" || !Number.isFinite(body.preco) ||
      body.preco < 0
    ) {
      return { erro: "preco deve ser um número não negativo" };
    }
    dados.preco = body.preco;
  } else if (!parcial) {
    return { erro: "preco é obrigatório" };
  }

  if (body.quantidade !== undefined) {
    if (
      typeof body.quantidade !== "number" ||
      !Number.isSafeInteger(body.quantidade) ||
      body.quantidade < 1
    ) {
      return { erro: "quantidade deve ser um inteiro >= 1" };
    }
    dados.quantidade = body.quantidade;
  } else if (!parcial) {
    dados.quantidade = 1;
  }

  if (body.estado_conservacao !== undefined) {
    if (
      typeof body.estado_conservacao !== "string" ||
      !ESTADOS_VALIDOS.includes(body.estado_conservacao)
    ) {
      return {
        erro: `estado_conservacao deve ser um de: ${
          ESTADOS_VALIDOS.join(", ")
        }`,
      };
    }
    dados.estado_conservacao = body.estado_conservacao;
  } else if (!parcial) {
    return { erro: "estado_conservacao é obrigatório" };
  }

  if (body.autores !== undefined) {
    if (
      !Array.isArray(body.autores) ||
      !body.autores.every((autor) => typeof autor === "string")
    ) return { erro: "autores deve ser uma lista de textos" };
    dados.autores = body.autores.map((autor) => autor.trim()).filter(Boolean);
  } else if (!parcial) {
    dados.autores = [];
  }

  if (body.categorias !== undefined) {
    if (
      !Array.isArray(body.categorias) ||
      !body.categorias.every((categoria) => typeof categoria === "string")
    ) {
      return { erro: "categorias deve ser uma lista de textos" };
    }
    dados.categorias = body.categorias.map((categoria) => categoria.trim())
      .filter(Boolean);
  } else if (!parcial) {
    dados.categorias = [];
  }

  for (
    const campo of [
      "subtitulo",
      "editora",
      "idioma",
      "variante_capa",
      "observacoes",
      "external_id",
      "serie",
      "volume",
    ] as const
  ) {
    if (body[campo] !== undefined) {
      if (body[campo] !== null && typeof body[campo] !== "string") {
        return { erro: `${campo} deve ser um texto ou nulo` };
      }
      dados[campo] = body[campo] === null ? null : body[campo].trim() || null;
    }
  }

  for (const campo of ["ano_publicacao", "paginas"] as const) {
    if (body[campo] !== undefined) {
      if (
        body[campo] !== null &&
        (typeof body[campo] !== "number" ||
          !Number.isSafeInteger(body[campo]) || body[campo] < 0)
      ) return { erro: `${campo} deve ser um inteiro não negativo ou nulo` };
      dados[campo] = body[campo];
    }
  }

  if (body.fonte !== undefined) {
    if (
      body.fonte !== null &&
      (typeof body.fonte !== "string" ||
        !FONTES_VALIDAS.includes(body.fonte as typeof FONTES_VALIDAS[number]))
    ) {
      return { erro: `fonte deve ser uma de: ${FONTES_VALIDAS.join(", ")}` };
    }
    dados.fonte = body.fonte as NovoLivro["fonte"];
  } else if (!parcial) {
    dados.fonte = "manual";
  }

  if (body.capa_path !== undefined) {
    if (
      body.capa_path !== null &&
      (typeof body.capa_path !== "string" ||
        !CAPA_PATH_VALIDA.test(body.capa_path))
    ) {
      return { erro: "capa_path inválido" };
    }
    dados.capa_path = body.capa_path;
  }

  return { dados };
}

export const itensRoutes = new Hono();
// Mantém a API anterior durante a migração de clientes.
export const livrosRoutes = itensRoutes;

itensRoutes.get("/estatisticas", (c) => {
  return c.json(estatisticas());
});

itensRoutes.get("/", (c) => {
  const busca = c.req.query("busca");
  const ordenar = c.req.query("ordenar");
  const tipo = c.req.query("tipo");
  const limite = Number(c.req.query("limite") ?? 50);
  const deslocamento = Number(c.req.query("deslocamento") ?? 0);
  if (
    !Number.isSafeInteger(limite) || limite < 1 ||
    !Number.isSafeInteger(deslocamento) || deslocamento < 0
  ) {
    return c.json(
      { erro: "limite deve ser >= 1 e deslocamento deve ser >= 0" },
      400,
    );
  }
  if (tipo && !TIPOS_VALIDOS.includes(tipo as typeof TIPOS_VALIDOS[number])) {
    return c.json(
      { erro: `tipo deve ser um de: ${TIPOS_VALIDOS.join(", ")}` },
      400,
    );
  }
  if (ordenar && !ORDENACOES_VALIDAS.includes(ordenar)) {
    return c.json({
      erro: `ordenar deve ser um de: ${ORDENACOES_VALIDAS.join(", ")}`,
    }, 400);
  }
  const resultado = listarLivros({
    busca,
    ordenar,
    tipo,
    limite,
    deslocamento,
  });
  c.header("X-Total-Count", String(resultado.total));
  return c.json(resultado);
});

itensRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ erro: "corpo inválido" }, 400);
  }
  const resultado = validarLivro(body, false);
  if ("erro" in resultado) return c.json({ erro: resultado.erro }, 400);
  const dados = resultado.dados as NovoLivro;

  // Unicidade de edição (ROADMAP §2): se já existe uma edição equivalente,
  // `importarLivro` reaproveita ela (somando quantidade ou criando um novo
  // item sob ela) em vez de duplicar a edição. Só baixamos a capa remota
  // quando o cadastro vai de fato criar uma edição nova — reaproveitar uma
  // existente não mexe na capa dela, então baixar seria só desperdício e
  // arquivo órfão. Candidatos da busca por título trazem só a URL da capa.
  const reaproveitaEdicao = encontrarEdicaoEquivalente(dados) !== null;
  if (
    !reaproveitaEdicao && typeof body.capa_url === "string" && body.capa_url
  ) {
    dados.capa_path = await baixarEProcessarCapa(
      body.capa_url,
      crypto.randomUUID(),
    );
  }

  const { livro, criado } = importarLivro(dados);
  return c.json(livro, criado ? 201 : 200);
});

itensRoutes.post("/excluir-lote", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || !Array.isArray(body.ids)) {
    return c.json({ erro: "ids deve ser uma lista" }, 400);
  }

  const idsRecebidos = [...new Set(body.ids)];
  const ids = idsRecebidos.filter((id): id is number =>
    typeof id === "number" && Number.isSafeInteger(id) && id > 0
  );
  if (ids.length !== idsRecebidos.length) {
    return c.json({ erro: "ids deve conter apenas identificadores válidos" }, 400);
  }

  const excluidos: number[] = [];
  db.exec("BEGIN");
  try {
    for (const id of ids) {
      if (excluirLivro(id)) excluidos.push(id);
    }
    db.exec("COMMIT");
  } catch (erro) {
    db.exec("ROLLBACK");
    throw erro;
  }

  return c.json({ excluidos });
});

itensRoutes.get("/duplicidade/:isbn", (c) => {
  const isbn = c.req.param("isbn").replace(/[\s-]/g, "");
  return c.json(contarPorIsbn(isbn));
});

itensRoutes.get("/:id", (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) {
    return c.json({ erro: "id inválido" }, 400);
  }
  const item = obterLivro(id);
  if (!item) return c.json({ erro: "item não encontrado" }, 404);
  return c.json(item);
});

itensRoutes.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) {
    return c.json({ erro: "id inválido" }, 400);
  }
  const atual = obterLivro(id);
  if (!atual) return c.json({ erro: "item não encontrado" }, 404);

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ erro: "corpo inválido" }, 400);
  }
  const resultado = validarLivro(body, true);
  if ("erro" in resultado) return c.json({ erro: resultado.erro }, 400);

  const { id: _id, criado_em: _criadoEm, ...dadosAtuais } = atual;
  const edicaoAtual = obterEdicaoIdDoItem(id);
  const equivalente = encontrarEdicaoEquivalente(
    { ...dadosAtuais, ...resultado.dados },
    edicaoAtual ?? undefined,
  );
  if (equivalente) {
    return c.json(
      { erro: "já existe uma edição com esses dados e variante de capa" },
      409,
    );
  }
  const livro = atualizarLivro(id, resultado.dados);
  return c.json(livro);
});

itensRoutes.post("/:id/capa", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) {
    return c.json({ erro: "id inválido" }, 400);
  }
  const edicaoId = obterEdicaoIdDoItem(id);
  if (!edicaoId) return c.json({ erro: "item não encontrado" }, 404);

  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ erro: "corpo inválido" }, 400);

  const arquivo = form.get("arquivo");
  const capaUrl = form.get("capa_url");

  let novaCapaPath: string | null = null;
  if (arquivo instanceof File) {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    novaCapaPath = await salvarCapaEnviada(bytes, edicaoId);
  } else if (typeof capaUrl === "string" && capaUrl) {
    novaCapaPath = await baixarEProcessarCapa(capaUrl, edicaoId);
  }

  if (!novaCapaPath) {
    return c.json({ erro: "não foi possível processar a capa enviada" }, 400);
  }

  const capaAntiga = obterLivro(id)?.capa_path ?? null;
  definirCapaEdicao(edicaoId, novaCapaPath);
  if (
    capaAntiga && capaAntiga !== novaCapaPath && contarPorCapa(capaAntiga) === 0
  ) {
    await removerCapa(capaAntiga);
  }

  return c.json(obterLivro(id));
});

itensRoutes.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) {
    return c.json({ erro: "id inválido" }, 400);
  }
  const livro = excluirLivro(id);
  if (!livro) return c.json({ erro: "item não encontrado" }, 404);
  if (livro.capa_path && contarPorCapa(livro.capa_path) === 0) {
    await removerCapa(livro.capa_path);
  }
  return c.body(null, 204);
});
