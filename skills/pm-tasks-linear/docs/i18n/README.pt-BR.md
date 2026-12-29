<!-- readme-selector:start -->
<p align="center">
  <a href="https://github.com/llodev/skills/blob/main/skills/pm-tasks-linear/README.md"><img src="https://raw.githubusercontent.com/lloliveiradev/public-assets/main/images/usa.svg" width="30" alt="English"></a>&nbsp;&nbsp;
  <a href="https://github.com/llodev/skills/blob/main/skills/pm-tasks-linear/docs/i18n/README.pt-BR.md"><img src="https://raw.githubusercontent.com/lloliveiradev/public-assets/main/images/brazil.svg" width="30" alt="Português"></a>&nbsp;&nbsp;
  <a href="https://github.com/llodev/skills/blob/main/skills/pm-tasks-linear/docs/i18n/README.es-ES.md"><img src="https://raw.githubusercontent.com/lloliveiradev/public-assets/main/images/spain.svg" width="30" alt="Español"></a>
</p>
<!-- readme-selector:end -->

# @llodev/pm-tasks-linear

[![npm](https://img.shields.io/npm/v/@llodev/pm-tasks-linear?color=blue)](https://www.npmjs.com/package/@llodev/pm-tasks-linear)
[![Licença: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](../../LICENSE)

Adaptador do Linear para a família `@llodev/pm-tasks-*`. Publica cards genéricos como issues do Linear e despacha operações CRUD via [Linear MCP](https://linear.app/docs/mcp). O **primeiro** adaptador da família pm-tasks a implementar `task.sprint.set` (via ciclos do Linear).

## Instalação

```bash
npm install @llodev/pm-tasks-linear @llodev/pm-tasks-core
# ou
pnpm add @llodev/pm-tasks-linear @llodev/pm-tasks-core
```

## Setup do MCP

O Linear utiliza o **Linear MCP** via Streamable-HTTP em `https://mcp.linear.app/mcp`. O MCP gerencia o OAuth — o adaptador nunca acessa tokens.

Para qualquer agente compatível com MCP (Claude Code, Cursor, Codex, Windsurf, Cline, Roo Code):

- **Claude Code**: `claude mcp add --transport http linear https://mcp.linear.app/mcp` e depois `/mcp` para entrar (veja também o [guia de setup do MCP do Linear](https://linear.app/docs/mcp)).
- **Cursor / Windsurf / Cline / Roo Code**: adicione uma entrada MCP nas configurações do agente apontando para `https://mcp.linear.app/mcp`.
- **Codex**: adicione uma entrada `[mcp_servers.linear]` em `~/.codex/config.toml`.

No Claude Code, verifique com `claude mcp list` — `linear` deve aparecer como autenticado.

## Setup da config

O `init` lê o time, os estados, as labels, os membros e as configurações de estimativa do Linear e escreve o `.linear.json`. Crie uma chave de API pessoal em [linear.app/settings/api](https://linear.app/settings/api) e depois:

```bash
export LINEAR_API_KEY=lin_api_...
npx @llodev/pm-tasks-linear init
```

A chave serve só para essa leitura e nunca é gravada no arquivo.

**Sem chave:** peça ao seu agente, com o Linear MCP conectado, para criar o `.linear.json` do seu time. Em código, `runInit({ mcp, locale, pick, yesNo })` faz o mesmo pelo MCP; os três últimos respondem às perguntas, que sem eles vão para o terminal.

O arquivo vai para `./.linear.json`; use `--output <caminho>` para outro lugar. A skill também lê a config global: `$XDG_CONFIG_HOME/llodev/pm-tasks/linear.json` ou `~/.config/llodev/pm-tasks/linear.json` no macOS e no Linux, `%APPDATA%\llodev\pm-tasks\linear.json` no Windows. `LLODEV_PM_TASKS_CONFIG_HOME` muda essa pasta.

Execute verificações de saúde do workspace a qualquer momento com:

```bash
npx @llodev/pm-tasks-linear init --doctor
```

> [!IMPORTANTE]
> A chave de API é usada **apenas** pelo `init` para descobrir os metadados do time. O Linear MCP usa OAuth — nunca coloque a chave de API no `.linear.json`.

## Uso

| Exemplo de prompt                                                         | O que o agente faz                                                         |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `"publique este plano como issues do Linear"`                             | Publicação Phase 5 — issue pai + sub-issues + labels em lote               |
| `"marque a sub-issue LEO-43"`                                             | CRUD Phase 6 — `checklist.check` (move a sub-issue para estado completado) |
| `"feche LEO-42"`                                                          | CRUD Phase 6 — `task.close` (estado resolvido por tipo `completed`)        |
| `"defina a estimativa de LEO-42 como 5 pontos"`                           | CRUD Phase 6 — `task.estimate.set` (esforço → pontos + label `est:`)       |
| `"mova LEO-42 para baixo de LEO-12"`                                      | CRUD Phase 6 — `task.parent.set` (profundidade arbitrária)                 |
| `"atribua o ciclo 3 a LEO-42"`                                            | CRUD Phase 6 — `task.sprint.set` (resolve ciclo por número)                |
| `"[autonomous] crie issues do Linear a partir do plano @docs/plans/X.md"` | Phase 5b autônomo (requer `autonomous.enabled: true`)                      |

## Notas específicas do Linear

**Sub-issues como checklists:** O Linear não tem checklists nativas. Os itens de checklist do card genérico se tornam **sub-issues** (`CreateIssue` + `parent`). `checklist.check` move a sub-issue para o estado completado.

**Estados por tipo:** O adaptador resolve estados por tipo (`unstarted`, `started`, `completed`, `canceled`), porque os times renomeiam e traduzem os nomes dos estados. Um nome só funciona quando você o digita exatamente como está no time.

**Atribuição única:** O Linear suporta apenas um responsável por issue. `task.assignee.add` é uma operação de definição — substitui o responsável atual.

**Labels são operações:** As atualizações adicionam e removem labels por id, então as labels que o adapter não cita continuam na issue. Só as labels `est:<slug>` são substituídas.

**Ciclos = sprints:** `task.sprint.set` atribui uma issue a um ciclo do Linear. Ciclos são específicos do time — ative-os nas Configurações do time antes de usar. Retorna `NOT_APPLICABLE` quando ciclos estão desabilitados.

**Chaves e UUIDs:** `ENG-42` e URLs de issues funcionam como referência. O adapter as resolve para o UUID que o Linear exige nas escritas.

## Documentação

- [`SKILL.md`](../../SKILL.md) — referência completa do skill (roteamento, modelo do Linear, todas as fases, verbos CRUD, envelope de resultado)
- [`references/operations.md`](../../references/operations.md) — mapeamento verbo → ferramenta MCP, resolução de task-ref, códigos de erro
- [`references/estimation.md`](../../references/estimation.md) — estratégias de estimativa, idempotência da label `est:<slug>`
- [`references/autonomous.md`](../../references/autonomous.md) — escopo do modo autônomo do Linear e lista de permissões
- [`anti-patterns/linear.md`](../../anti-patterns/linear.md) — regras NUNCA para o Linear
- [`schemas/config.json`](../../schemas/config.json) — schema do `.linear.json`

## Licença

MIT
