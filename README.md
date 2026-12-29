<img src="docs/home.png" alt="Sentinel home page: a round chart with the security scores of 1,000 popular MCP servers" width="100%">

# Sentinel

**Inspect the server before your agent connects.** Sentinel reads the source code of an MCP server and scores what it can access, leak or spend.

An MCP server runs with your permissions. If a hidden prompt takes over your agent, it can use every file, key and wallet that the server can reach. Sentinel shows you that reach first.

- **Scan a repository.** Paste a GitHub address to get a score from 0 to 100, with permissions, leaked secrets, vulnerable dependencies and a fix for each finding.
- **Check a config.** Paste your MCP config to find keys in plain text, unpinned packages and tools that run without asking. The check runs in your browser and the file never leaves it.
- **Compare servers.** The ranking scores the 1,000 most-starred MCP servers on GitHub.
- **Show the score.** `/badge/owner/repo` returns an SVG for a README.

Scans never run the code they read, and no language model is involved.

<table>
  <tr>
    <td width="50%"><img src="docs/report.png" alt="Report for github/github-mcp-server with a score of 92"><br><b>Report.</b> 100 ticks, one per point. Each gap is a finding.</td>
    <td width="50%"><img src="docs/permissions.png" alt="List of permissions beside the chart, with the servers that run generated code singled out"><br><b>Permissions.</b> Pick one to find the servers that have it.</td>
  </tr>
  <tr>
    <td><img src="docs/ranking.png" alt="Ranking table with a score distribution and filters"><br><b>Ranking.</b> Search, then filter by grade or permission.</td>
    <td><img src="docs/config.png" alt="Config checker with a sample file on the left and its findings on the right"><br><b>Config check.</b> Results update as you type.</td>
  </tr>
</table>

## Run it

You need Node 24 and pnpm. There is no database and no required environment variable.

```sh
git clone https://github.com/joaoolucas/sentinel.git
cd sentinel
pnpm install
pnpm build
pnpm start      # http://localhost:3000
```

You can also scan from the terminal:

```sh
pnpm scan github/github-mcp-server          # add --json for the full report
```

If you host it outside Vercel, set `SITE_URL` (for example `https://sentinel.example`) so badge links use the right address.

## How the score works

Every server starts with 100 points in four categories. Each finding removes a share of its category.

| Category | Points | What it looks for |
| --- | --- | --- |
| Secrets | 30 | API keys, tokens, private keys and `.env` files left in the code |
| Permissions | 25 | Shell commands built from variables, generated code, open ports, hidden instructions |
| Dependencies | 25 | Direct packages with advisories in [OSV](https://osv.dev), and install scripts |
| Wallet access | 20 | Raw private keys, unlimited token approvals, missing spending limits |

| Severity | Share of the category lost | Highest possible total |
| --- | --- | --- |
| Critical | 100% | 40 |
| High | 60% | 75 |
| Medium | 25% | 100 |
| Low | 8% | 100 |

Grades: A from 90, B from 75, C from 60, D from 40, F below 40.

### What a scan can miss

A high score means that these checks found little. It is not proof that a server is safe.

- Rules match patterns. They cannot follow data through a program, so a flagged line may be harmless and a real problem may go unseen.
- Git history and indirect dependencies are not checked.
- JavaScript, TypeScript and Python have the best coverage. Go and Rust have fewer rules, and other languages get little beyond the secret check.
- The published package can differ from the code on GitHub.

## Project map

| Path | Purpose |
| --- | --- |
| `lib/scanner/github.ts` | Streams the public tarball in memory, with size limits |
| `lib/scanner/source.ts` | Permission, wallet and code rules |
| `lib/scanner/secrets.ts` | Secret formats, placeholders and masking |
| `lib/scanner/dependencies.ts` | Reads manifests and lockfiles, then queries OSV |
| `lib/scanner/config.ts` | MCP config rules. Runs in the browser, so keep it free of network code. |
| `lib/scanner/score.ts` | Weights, penalties and caps |
| `lib/iris.ts` | Geometry of the round chart, shared by the canvas, the SVGs and the share images |
| `styles/tokens.css` | Design tokens |
| `scripts/refresh-ranking.ts` | Builds `data/ranking.json` |

Built with Next.js, React and TypeScript. Reports are cached for one hour, and the ranking is a JSON file.

## Contributing

```sh
pnpm test
pnpm typecheck
pnpm lint
```

### Changing a rule

Rules produce public scores about other people's projects, so check them on real code first:

```sh
GITHUB_TOKEN=... pnpm ranking --limit 20 --max-stars 300 --out /tmp/trial.json --reports /tmp/reports.jsonl
```

Read the matches in `reports.jsonl`, and add a test for each false positive you fix. Do not publish that file: it lists where secrets are.

### Changing the interface

- Use the role tokens in `styles/tokens.css`, never raw colors. The class `instrument` switches a section to the dark roles.
- Amber, orange and red mean risk and nothing else. Always pair them with a word or a grade.
- The iris is the only round shape. Everything else has square corners, thin rules and no shadow.
- Only the home iris moves by itself. It has a pause button and stops with `prefers-reduced-motion`.

## $SNTL

No token contract has been published in this repository. Treat any address you see elsewhere as unverified.
