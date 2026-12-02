# Step 4: CI/CD from GitHub

## Goal

Every `git push` to `main` builds the app and deploys it to the web app, with no manual steps and no stored passwords.

## Concept

**Deployment Center** in the portal sets up the whole pipeline. It does three things:

1. **Writes a GitHub Actions workflow** and commits it to the repo as [`.github/workflows/main_sallam-taskmanager-app.yml`](../.github/workflows/main_sallam-taskmanager-app.yml).
2. **Creates an identity for GitHub.** Basic authentication is disabled on the web app (step 3), so GitHub cannot log in with a password. Azure creates a **user-assigned managed identity** and a **federated credential** that trusts tokens issued by GitHub for this repo and branch. This is **OIDC federation**: GitHub presents a short-lived token, Azure verifies it, and no long-lived secret exists anywhere.
3. **Grants the identity a role on the web app only**, so it can deploy to this app and nothing else (least privilege).

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant GH as GitHub Actions
    participant Entra as Microsoft Entra ID
    participant App as Web App
    Dev->>GH: git push to main
    GH->>GH: build job: mvn clean install, upload JAR
    GH->>Entra: deploy job: request token with GitHub OIDC token
    Entra-->>GH: short-lived Azure access token
    GH->>App: deploy JAR
    App->>App: restart with new JAR
```

## Settings

Web App → **Deployment** → **Deployment Center**

| Field | Value | Why |
|---|---|---|
| Source | GitHub | Code lives on GitHub |
| Organization / Repository / Branch | `ahmedsallam2` / `taskmanager` / `main` | Pushes to `main` deploy |
| Build provider | GitHub Actions | Build runs on GitHub's runners, not on the web app |
| Runtime | Java SE, Java 21 | Detected from the web app |
| Authentication type | User-assigned identity (Create new) | OIDC, no passwords. Required because basic auth is disabled |

## The workflow

Two jobs:

| Job | What it does |
|---|---|
| `build` | Checks out the code, installs Java 21 (Microsoft build), runs `mvn clean install` (compiles and runs the tests), and uploads the JAR as a workflow artifact |
| `deploy` | Downloads the JAR, logs in to Azure with OIDC (`azure/login`), and deploys it with `azure/webapps-deploy` |

Details worth noticing:

- `permissions: id-token: write` on the deploy job lets it request the GitHub OIDC token. Without it, the Azure login fails.
- The client ID, tenant ID and subscription ID are stored as **GitHub repository secrets**, not in the file. They are identifiers, not passwords, but are kept out of the public repo.
- The build happens once and the same JAR is deployed: **build once, deploy the artifact**.
- `workflow_dispatch` allows running the pipeline manually from the Actions tab.

## Result

The first run was triggered by the workflow commit itself and finished in about 1.5 minutes:

![Workflow runs](images/04-actions-runs.png)

![Successful run with build and deploy jobs](images/04-actions-run-success.png)

The default domain now serves the app instead of the Azure placeholder page:

| Path | Response |
|---|---|
| `/` | Task Manager frontend |
| `/api/info` | `{"app":"taskmanager","instance":"cd2af413…","javaVersion":"21.0.13.1"}` |
| `/api/tasks` | `[]` |

The `instance` value is the App Service instance ID. Locally it is `local`.

## Notes

- The workflow commit was made on GitHub, so run `git pull` on `main` locally to get it.
- Any push to `main` now redeploys, including documentation-only changes. Path filters can skip deploys for `docs/**` changes.
- Data is still in memory, so every deploy restarts the app and clears all tasks.
