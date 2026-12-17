---
name: devops
description: Use this for Azure DevOps Server / TFS on-prem tasks such as reviewing pull requests, reviewing code from work items, inspecting test plans and test outcomes, or writing implementation plans and review comments via the configured Azure DevOps MCP server.
---

Använd `/devops` som en tydlig trigger för Azure DevOps Server / TFS on-prem-uppgifter.

När skillen används:

1. Följ reglerna i repoets `AGENTS.md`.
2. Använd i första hand den konfigurerade Azure DevOps-MCP-servern.
3. Håll kommentarer korta och koncisa.
4. Använd skillen särskilt för PR-kodgranskning, work item-granskning och implementation plans.
5. Bevara svenska tecken (`å`, `ä`, `ö`) när texten är på svenska.

Om användaren bara skriver `/devops` eller ger en bred DevOps-uppgift utan att specificera exakt vad som ska göras, börja med en kort förtydligande fråga.

Använd då helst dessa alternativ:

1. `Kodgranska en PR`
2. `Granska och ta fram implementation plan för work item`
3. `Felsök en bugg`
4. `Läsa builds/commits/repoinformation`
5. `Kontrollera testplaner, testfall och testutfall`

Exempel:

- `/devops kodgranska min senaste PR`
- `/devops granska work item 35605 och skriv en implementation plan`
- `/devops kolla vilka tester i testplanen för Sprint 60 som inte är passed`

## Obligatoriskt vid PR-kodgranskning

När användaren ber om kodgranskning av en PR och inte uttryckligen säger "bara analys":

1. Läs PR + diff + relaterade work items via MCP-verktygen.
2. Skriv granskningen.
3. Publicera exakt **en** sammanfattande kommentar via `ado_add_pull_request_comment`.

Om kommentarsskrivning är avstängd med `AllowPostingComments`, presentera i stället resultatet i chatten. Försök inte kringgå spärren.

Använd inte andra kommentarsvägar när MCP-verktyget finns.

För `ado_add_pull_request_comment`:

- använd titel `Kodgranskning av AI` om inte användaren anger annan titel
- skicka endast granskningsinnehållet i `text` (utan eget `AI-genererad kommentar:`-prefix)
- posta inte flera toppnivåkommentarer om det inte efterfrågas uttryckligen
