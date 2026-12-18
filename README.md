# Exor DevOps Onprem MCP

MCP-server för **Azure DevOps Server / TFS on-prem**.

## Vad den används till

Servern gör det möjligt för AI-agenter med MCP-stöd att:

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

- Windows, Node.js 20+ och en AI-klient med stöd för lokala MCP-servrar (stdio)
- Nätverksåtkomst till Azure DevOps Server / TFS och ett konto med rättigheter i miljön

**GitHub Copilot CLI krävs inte för att använda MCP-servern.** Den kan anslutas till andra MCP-klienter. Den valfria automatiska PR-granskningen använder däremot Copilot CLI som standard; se avsnittet om automatisk granskning nedan.

## Kom igång med en MCP-klient

1. Klona och bygg servern i PowerShell:

   ```powershell
   git clone https://github.com/LudvigExor/Exor-devops-onprem-mcp.git
   cd Exor-devops-onprem-mcp
   npm install
   npm run build
   ```

2. Lägg till servern i AI-klientens MCP-konfiguration. Använd `examples\.mcp.json` som exempel och anpassa formatet och platsen efter klienten: vissa använder `servers`, andra `mcpServers`. Kopiera inte över en befintlig konfiguration; slå ihop serverposten med det som redan finns.
3. Ändra sökvägen i `args` till den absoluta sökvägen till din klons `dist\index.js`. Ange collection-adressen i `ADO_BASE_URL` och vid behov projektnamnet i `ADO_DEFAULT_PROJECT`. I JSON måste backslash skrivas som `\\`.
4. Exemplet använder Windows-inloggningen (`ADO_USE_DEFAULT_CREDENTIALS=true`). Kontakta administratören om annan autentisering behövs. Lägg aldrig PAT eller andra hemligheter i ett repo.
5. Starta om klienten eller MCP-servern och be agenten exempelvis: `Visa work item 12345`.

Vissa klienter läser projektets `.mcp.json`; andra behöver konfigureras via klientens inställningar eller en annan fil. Följ klientens instruktioner. Om du använder en lokal konfigurationsfil med personliga inställningar, undvik att checka in den i repo:t.

För att uppdatera en lokal klon, kör i pluginets mapp och starta sedan om MCP-servern eller klienten:

```powershell
git pull
npm install
npm run build
```

## Valfritt: skill och plugin för Copilot CLI

Repo:t innehåller även en `/devops`-skill i `skills/devops`. Hur skills installeras och anropas beror på klienten; MCP-servern fungerar utan skillen. Om klienten stöder egna skills kan den konfigureras enligt klientens instruktioner.

I **Copilot CLI** kan skillen och pluginet installeras via marketplace:

```powershell
copilot plugin marketplace add LudvigExor/Exor-devops-onprem-mcp
copilot plugin install exor-devops-onprem@exor-devops-onprem
```

Uppdatera en sådan installation med `copilot plugin update exor-devops-onprem`. Om din MCP-konfiguration dessutom pekar på en separat lokal klon behöver även den uppdateras och byggas enligt ovan.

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

Instruktionsblocket anger att agenten ska använda serverns kommentarverktyg när en kommentar ska postas, och att den ska svara i chatten om kommentarsskrivning är avstängd eller verktyget inte fungerar. Kör setup igen för att uppdatera blocket i projekt där det redan finns. Servern skickar även motsvarande instruktioner vid MCP-anslutning, men hur de används beror på klienten.

Setup skriver även användarkonfiguration för flera klienter som standard. Kontrollera resultatet och klientens krav på filplats och format. Om du uttryckligen vill styra flaggan:

```powershell
npm run setup:prod -- --repo-root C:\path\to\your-project --write-user-config true
```

Setup skriver inte autentiseringshemligheter till repoets `.mcp.json`. Om du behöver PAT, basic auth eller eget auth-header ska det ligga i användarens lokala miljö eller klientkonfig, inte i projektets repo.

Om du vill hoppa över skrivning till lokal klientkonfig:

```powershell
npm run setup:prod -- --repo-root C:\path\to\your-project --write-user-config false
```

## Valfritt: automatisk PR-granskning

Personliga inställningar för automatisk PR-kodgranskning ska ligga i **din egen lokala MCP-config**, inte i projektets repo.

Använd:

- `pluginSettings.exor-devops-onprem.automaticCodeReviewPR: true|false`
- `pluginSettings.exor-devops-onprem.automaticCodeReviewPRCommand` bara om du vill skriva över standardbeteendet med ett eget kommando

Funktionen är experimentell och standardbeteendet kräver den lokalt installerade **GitHub Copilot CLI** för att generera review-texten. Ett annat kommando kan anges med `automaticCodeReviewPRCommand`. Vanliga MCP-verktyg och manuella granskningar kräver inte Copilot CLI.

När `automaticCodeReviewPR=true` använder pluginet en hanterad `pre-push`-hook för att försöka trigga review efter push och närliggande PR-skapande.

## Konfigurationsfiler

| Fil | Rekommenderat innehåll |
|---|---|
| Klientens MCP-konfiguration | Serverkommando, anslutning och eventuell personlig konfiguration. Filens plats och format beror på klienten. |
| `<repo>\.mcp.json` | Projektlokal serverkonfiguration om klienten stöder filen. |

Servern läser även inställningar från kända användarfiler och från `.mcp.json` eller `.github/mcp.json` i arbetskatalogen och dess överordnade kataloger. Hur själva servern registreras och startas bestäms av MCP-klienten. För Copilot CLI finns ett exempel i `examples\copilot-cli-mcp-config.json`.

## Inställningar

Exemplen innehåller två format eftersom olika klienter använder olika servernycklar: [examples/.mcp.json](examples/.mcp.json) använder `servers`, medan [examples/copilot-cli-mcp-config.json](examples/copilot-cli-mcp-config.json) använder `mcpServers` och visar de valfria plugininställningarna. Välj ett format som klienten stöder; båda behövs inte. Tomma strängar visar värden som inte är konfigurerade. Ange collection-URL och ändra sökvägen till servern innan du använder ett exempel.

### Serverns miljövariabler

Ange dessa i serverpostens `env` eller i processens miljö. Exemplet visar standardvärden för Windows; tomma fält är inte konfigurerade. Servern kombinerar kända användarfiler, projektkonfiguration och processmiljön, där processmiljön normalt har företräde. För kommentarspärren gäller det särskilda undantaget nedan.

| Inställning | Standardvärde | Beskrivning |
|---|---|---|
| `ADO_BASE_URL` | Saknas, måste anges | Collection-URL till Azure DevOps Server/TFS. |
| `ADO_DEFAULT_PROJECT` | Saknas | Standardprojekt när verktygsanropet inte anger något projekt. |
| `ADO_API_VERSION` | `5.1` | API-version för vanliga anrop. |
| `ADO_COMMENTS_API_VERSION` | API-versionen följd av `-preview.3` | API-version för ärendekommentarer, normalt `5.1-preview.3`. Om den anges uttryckligen måste den ändras separat när API-versionen ändras. |
| `ADO_USE_DEFAULT_CREDENTIALS` | Windows-inloggning på Windows om ingen annan autentisering anges | `true` väljer Windows-inloggning före alla andra autentiseringsalternativ. |
| `ADO_AUTH_HEADER` | Saknas | Fullständig Authorization-header. |
| `ADO_PAT` | Saknas | Personal access token. |
| `ADO_BASIC_USERNAME` | Saknas | Användarnamn för basic-autentisering. |
| `ADO_BASIC_PASSWORD` | Tomt | Lösenord för basic-autentisering. |
| `ADO_REQUEST_TIMEOUT_MS` | `45000` | Timeout per anrop i millisekunder. |
| `ADO_ALLOW_POSTING_COMMENTS` | `true` | `false` spärrar kommentarer och uppdateringar av kommentarer. |

Vid annan autentisering än Windows: ändra `ADO_USE_DEFAULT_CREDENTIALS` i exemplet till `false` och ange önskade autentiseringsuppgifter. Ordningen är uttrycklig header, PAT och därefter basic; utan dessa används Windows-inloggning på Windows. Spara hemligheter i användarens miljö eller lokala klientkonfiguration, aldrig i repo:t.

### Plugin- och automationsinställningar

I en konfigurationsfil som servern läser anges dessa under `pluginSettings.exor-devops-onprem` som i Copilot-exemplet. Klienter som inte stöder extra fält i sin MCP-konfiguration kan använda miljövariablerna i stället.

| Inställning | Standardvärde | Beskrivning |
|---|---|---|
| `allowPostingComments` | `true` | `false` spärrar skrivning av kommentarer, även automatisk PR-granskning. |
| `automaticCodeReviewPR` | Inte konfigurerad; automatisk granskning är av | `true` aktiverar den experimentella automatiska PR-granskningen; `false` avaktiverar den och tar bort en hanterad hook. |
| `automaticCodeReviewPRCommand` | Inte konfigurerat | Eget kommando för granskning. Utan kommando används Copilot CLI. Kommandot får sökvägen till promptfilen via `ADO_REVIEW_PROMPT_FILE` och ska skriva granskningsresultatet till standardutmatningen. |

`ADO_AUTOMATIC_CODE_REVIEW_PR` och `ADO_AUTOMATIC_CODE_REVIEW_PR_COMMAND` kan användas som processmiljövariabler och har företräde framför motsvarande plugininställningar. `ADO_WORKSPACE_REPO_ROOT` kan ange arbetsrepo för hook-synkronisering; annars försöker servern med `INIT_CWD` och aktuell arbetskatalog.

## Tillåt kommentarer

Sätt `ADO_ALLOW_POSTING_COMMENTS` till `false` i MCP-serverns `env` för att hindra servern från att skapa eller uppdatera kommentarer i ärenden och PR:er, inklusive svar i trådar och automatisk PR-granskning. Agenten ska då svara i chatten. Standardvärdet är `true` för befintliga installationer.

Alternativt kan serverns kända lokala konfigurationsfiler använda:

```json
{
  "pluginSettings": {
    "exor-devops-onprem": {
      "allowPostingComments": false
    }
  }
}
```

Det tidigare namnet `AllowPostingComments` stöds fortfarande för befintliga installationer. Ett `false` i någon av dessa inställningar, i en lokal projekt- eller användarkonfiguration eller i miljövariabeln spärrar kommentarer även om en annan källa anger `true`. Ändra båda namnen om de finns i konfigurationen och kommentarer ska tillåtas. Starta om MCP-servern efter ändringen.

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
