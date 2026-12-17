# Exor DevOps Onprem MCP

MCP-server för **Azure DevOps Server / TFS on-prem**.

## Vad den används till

Servern gör det möjligt för Copilot/AI-agenter att:

- läsa work items, repositories, pull requests, commits, diffar, källkodsfiler, builds samt testplaner, testsviter, testfall och testutfall (outcomes)
- posta kommentarer i work items samt svara i PR-trådar
- posta kodgranskning som kommentar i pull requests
- hitta associerad kod från ett work item och posta kodgranskningen i work itemet
- söka work items och granska ändringshistorik
- felsöka misslyckade CI-byggen med felloggar och tidslinjer
- inspektera testplaner och snabbt hitta testfall/test points som inte är `Passed` samt se teststeg och testkörningsresultat

Servern får **inte**:

- ändra work item-fält
- approve:a eller decline:a pull requests
- sätta vote
- ändra reviewers
- merge:a eller på annat sätt ändra PR-status

## Krav

- Windows
- Node.js 20+
- Nätverksåtkomst till Azure DevOps Server / TFS
- Ett konto som har rättigheter i miljön

## Installation

Klona repo:t och kör:

```powershell
npm install
npm test
npm run build
```

Om du använder **Copilot CLI** och vill ha den inbyggda `/devops`-skillen kan du installera pluginet via marketplace:

```powershell
copilot plugin marketplace add LudvigExor/Exor-devops-onprem-mcp
copilot plugin install exor-devops-onprem@exor-devops-onprem
```

Det här steget krävs för `/devops`-skillen.

När pluginet väl är installerat kan det uppdateras med:

```powershell
copilot plugin update exor-devops-onprem
```

För lokal utveckling eller test går det fortfarande att installera direkt från sökväg:

```powershell
copilot plugin install C:\path\to\Exor-devops-onprem-mcp
```

Direkt installation från lokal sökväg är främst för utveckling och test.

### Enkelt att komma igång

Plugininstallationen behövs för `/devops`-skillen.

För MCP-serverns anslutningsinställningar gäller:

- **global klientkonfig** (`C:\Users\<din user>\.copilot\mcp-config.json`): rekommenderad plats för standardvärden (URL, auth, auto-review-inställningar)
- **repo-lokal konfig** (`.mcp.json`): projektunika värden eller overrides

Pluginet läser båda. Repo-lokal konfig kan override:a globala värden.

Vid uppdatering - i pluginets sökväg kör du:

```powershell
git pull
npm install
npm run build
```

## Kom igång

Det enklaste är oftast att:

1. kopiera `examples\.mcp.json` till projektets root - måste heta `.mcp.json`
2. ändra sökvägen i .mcp.json-filen till din mapp där pluginet lagrats
3. ändra `ADO_BASE_URL` och eventuellt `ADO_DEFAULT_PROJECT` (till devops on prem URL och projectname i devops)
4. lägg `.mcp.json` i projektets `.gitignore`

Om du vill använda **(experimental)** automatisk PR-granskning eller vill ha all DevOps-konfig i klientfilen, kopiera:

```text
examples\copilot-cli-mcp-config.json
```

till din lokala klientmapp, till exempel (lägg även i mapparna `.claude`, `.codex`, `.cursor` beroende på vilka du vill använda pluginen i):

```text
C:\Users\<din user>\.copilot\mcp-config.json
```

## Setup i ett projekt (valfritt)

Om du hellre vill låta pluginet skapa grundfilerna kan du köra:

```powershell
node C:\path\to\Exor-devops-onprem-mcp\dist\index.js setup
```

Kör du kommandot från plugin-repot i stället för målrepoet:

```powershell
npm run setup:prod -- --repo-root C:\path\to\your-project
```

Det skapar eller uppdaterar repoets `.mcp.json` och ett hanterat block i `AGENTS.md`.

Setup skriver även lokal klientkonfig som standard. Om du uttryckligen vill styra flaggan:

```powershell
npm run setup:prod -- --repo-root C:\path\to\your-project --write-user-config true
```

Setup skriver inte autentiseringshemligheter till repoets `.mcp.json`. Om du behöver PAT, basic auth eller eget auth-header ska det ligga i användarens lokala miljö eller klientkonfig, inte i projektets repo.

Om du vill hoppa över skrivning till lokal klientkonfig:

```powershell
npm run setup:prod -- --repo-root C:\path\to\your-project --write-user-config false
```

## Personlig klientkonfig

Personliga inställningar för automatisk PR-kodgranskning ska ligga i **din egen lokala MCP-config**, inte i projektets repo.

Använd:

- `pluginSettings.exor-devops-onprem.automaticCodeReviewPR: true|false`
- `pluginSettings.exor-devops-onprem.automaticCodeReviewPRCommand` bara om du vill skriva över standardbeteendet med ett eget kommando

Standardbeteendet använder den lokalt installerade **GitHub Copilot CLI** för att generera review-texten.

När `automaticCodeReviewPR=true` använder pluginet en hanterad `pre-push`-hook för att försöka trigga review efter push och närliggande PR-skapande.

## Vilken fil ska innehålla vad?

| Fil | Rekommenderat innehåll |
|---|---|
| `C:\Users\<din user>\.copilot\mcp-config.json` | Standard `mcpServers.exor-devops-onprem` med `env` + `pluginSettings.exor-devops-onprem.*` |
| `<repo>\.mcp.json` | Repo-lokal `mcpServers/servers`-entry för samma servernamn med projektunika overrides |

Exempel: ha `ADO_BASE_URL` och auth globalt, och bara `ADO_DEFAULT_PROJECT` repo-lokalt om olika repo ska peka på olika projekt.

## Konfiguration

Servern läser sin anslutning från miljövariabler:

- `ADO_BASE_URL`
- `ADO_DEFAULT_PROJECT`
- `ADO_API_VERSION`
- `ADO_COMMENTS_API_VERSION`
- `ADO_USE_DEFAULT_CREDENTIALS`
- `ADO_PAT`
- `ADO_BASIC_USERNAME`
- `ADO_BASIC_PASSWORD`
- `ADO_AUTH_HEADER`
- `ADO_REQUEST_TIMEOUT_MS` (valfri, standard 45000 ms)

Vanligt minimum är:

- `ADO_BASE_URL`
- någon form av autentisering

## Tillåt kommentarer

Sätt `pluginSettings.exor-devops-onprem.AllowPostingComments` till `false` i din lokala MCP-konfiguration för att hindra pluginet från att skapa eller uppdatera kommentarer i ärenden och PR:er, inklusive svar i trådar och automatisk PR-granskning. Agenten ska då svara i chatten. Standardvärdet är `true` för befintliga installationer.

```json
{
  "pluginSettings": {
    "exor-devops-onprem": {
      "AllowPostingComments": false
    }
  }
}
```

Inställningen kan också anges som `ADO_ALLOW_POSTING_COMMENTS=false` i serverns `env` eller i miljön. Ett `false` i någon lokal projekt- eller användarkonfiguration eller miljövariabel spärrar kommentarer även om en annan källa anger `true`. Starta om MCP-servern efter ändringen.

## Kodgranskning i PR

Du kan be agenten kodgranska en PR och posta resultatet i PR:n.

Om du använder Copilot CLI och har installerat pluginet är det ofta effektivare att börja prompten med `/devops`, till exempel `/devops kodgranska min senaste PR`. Det fungerar även utan `/devops`, men skillen gör det tydligare att rätt DevOps-flöde och plugin ska användas.

Exempel:

- `Granska PR 123 i repo Backend och posta en kodgranskning i PR:n`
- `Läs diffen i PR 456 och skriv en sammanfattande kommentar`

Granskningen fokuserar på buggar, logiska fel, säkerhetsrisker, ohanterade exceptions, valideringsbrister och misstänkt kod.

Om PR:n har relaterade work items vägs den kontexten också in i granskningen.

## Kodgranskning från work item

Om commits och pull requests är länkade till ett work item kan agenten utgå från work itemet, granska associerad kod och posta resultatet i work itemet.

Exempel:

- `Granska associerad kod för work item 35605 och posta resultatet som kommentar i work itemet`
- `Hitta completed PR:er kopplade till work item 35605 och skriv en kodgranskning i ärendet`

## Kommentarer och granskning: identitet

Kommentarer skapas som den autentiserade identiteten:

- med `ADO_USE_DEFAULT_CREDENTIALS=true` blir det Windows-användaren som kör processen
- med PAT/basic auth blir det kontot bakom autentiseringen

## Testplaner, tester och outcomes

Servern har skrivskyddade verktyg för att inspektera testplaner via Azure DevOps Test Plan API (`_apis/testplan/...` samt `_apis/test/Runs/.../Results` för körningsdetaljer):

- `ado_list_test_plans` – listar testplaner i projektet (kan filtreras på aktiva planer eller ägare)
- `ado_list_test_suites` – listar testsviter i en testplan som trädstruktur eller platt lista
- `ado_list_test_points` – listar test points och deras `outcome` (`passed`, `failed`, `blocked`, `notApplicable`, `unspecified` m.fl.) för en suite eller hela testplanen, med summering per outcome och filter som `onlyNotPassed: true`
- `ado_list_test_cases` – listar testfall i en testsvit med parsade teststeg (`action` och `expectedResult`), prioritet och testtilldelningar
- `ado_get_test_run_results` – hämtar detaljerade testresultat (`errorMessage`, `comment`, körningstid m.m.) från en testkörning (`lastTestRunId` / `lastResultId`)

Exempel på frågor till agenten:

- `Lista aktiva testplaner i projektet`
- `Kolla vilka tester i testplan 4921 som inte är passed`
- `Visa teststegen för testfallen i suite 4990 under plan 4921`
