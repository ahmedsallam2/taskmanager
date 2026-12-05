# Step 7: Zero-downtime releases with deployment slots

## Goal

Before this step, every `git push` deployed straight to production: users saw new code immediately, bugs included, and the app restarted during each deploy. Deployment slots add a **staging** copy of the app where each release is deployed and tested first, then **swapped** into production without downtime. A bad release is rolled back with one more swap.

```mermaid
flowchart LR
    push[git push] --> staging[staging slot<br/>new release]
    staging -- test --> swap{Swap}
    swap --> prod[production slot]
    prod -. "problem? swap again = rollback" .-> swap
```

A swap does not deploy or copy files. It switches the routing between the two slots, which is why it takes seconds and causes no downtime. This is **blue/green deployment**.

## Parts

| Part | What | Who |
|---|---|---|
| 7a | Scale the plan up to a tier that supports slots | Portal |
| 7b | Create the staging slot | Portal |
| 7c | Give the staging slot database access | Portal + SQL |
| 7d | Point the pipeline at the staging slot | Workflow change |
| 7e | Release with a swap, roll back with a swap | Portal |
| 7f | Remove the slot and scale back to Basic B1 | Portal + workflow change |

## 7a. Scale up

### Scale up vs scale out

| | Scale up (vertical) | Scale out (horizontal) |
|---|---|---|
| What changes | A bigger server: more CPU, RAM and features | More servers of the same size |
| DevOps analogy | Bigger VM instance type | More replicas |
| Used in | This step | [Step 10](10-scaling.md) |

Deployment slots are not available on Basic. The cheapest tier that has them is **Premium v3 P0v3**, which is also cheaper than Standard S1 and has more memory:

| Tier | Slots | vCPU | RAM | Price per month (East US) |
|---|---|---|---|---|
| Basic B1 | ❌ | 1 | 1.75 GB | $12.41 |
| Standard S1 (legacy) | 5 | 1 | 1.75 GB | $69.35 |
| **Premium v3 P0v3** | 20 | 1 | 4 GB | **$56.58** |

Plan → **Scale up (App Service plan)** → **Premium v3 P0V3**

![Scale up to P0v3](images/07-scale-up-p0v3.png)

The scale-up moved the app to a new server: the instance ID shown in the page footer changed. No data was lost because the tasks live in Azure SQL, not on the server.

> ⚠️ P0v3 costs about 4.5 times B1. The plan stayed on it only for steps 7 and 10, then went back to B1 the same day (7f).

## 7b. Create the staging slot

A slot is a **complete web app** running on the same plan, with its own URL, App Settings, managed identity and deployed code. Production is itself a slot named `production`. Slots cost nothing extra: they share the plan's compute.

Web App → **Deployment** → **Deployment slots** → **+ Add slot**

| Field | Value | Why |
|---|---|---|
| Name | `staging` | |
| Clone settings from | `sallam-taskmanager-app` (production) | Copies the App Settings (`SPRING_DATASOURCE_URL`) |

Cloning copies App Settings but **not** the managed identity or tags.

![Deployment slots](images/07-deployment-slots.png)

![Staging slot overview](images/07-staging-slot-overview.png)

With no code deployed yet, the staging URL shows the Azure placeholder page:

![Staging default page](images/07-staging-default-page.png)

## 7c. Database access for staging

Each slot has its **own** managed identity, so the staging slot could not log in to the database even though it had the URL. Two changes fixed that:

1. Staging slot → **Identity** → **System assigned** → **On**

   ![Staging identity on](images/07-staging-identity-on.png)

2. A database user for the staging identity, whose name in Entra ID is `<app>/slots/<slot>`:

   ```sql
   CREATE USER [sallam-taskmanager-app/slots/staging] FROM EXTERNAL PROVIDER;
   ALTER ROLE db_datareader ADD MEMBER [sallam-taskmanager-app/slots/staging];
   ALTER ROLE db_datawriter ADD MEMBER [sallam-taskmanager-app/slots/staging];
   ALTER ROLE db_ddladmin ADD MEMBER [sallam-taskmanager-app/slots/staging];
   ```

   ![SQL user for the staging identity](images/07-sql-staging-user.png)

### Trade-off: shared database

Staging uses the **same database** as production, so test data created on staging appears in production.

| | Same database (used here) | Separate database (real production) |
|---|---|---|
| Effort | None | A second database |
| Cost | Free | The free offer may not cover it in a shared subscription |
| Risk | Staging can change real data | Fully isolated |

## 7d. Pipeline deploys to staging

One line in the workflow:

```yaml
- name: Deploy to Azure Web App (staging slot)
  uses: azure/webapps-deploy@v3
  with:
    app-name: 'sallam-taskmanager-app'
    slot-name: 'staging'      # was 'Production'
    package: '*.jar'
```

After this change, `git push` never touched production. Production changed only through a swap, a manual decision after testing. The pipeline moved from **continuous deployment** to **continuous delivery**.

To see which release each slot runs, the app reports a release number from `application.properties` (`app.release`) in `/api/info` and in the page footer.

![Pipeline deploying to staging](images/07-actions-runs-staging.png)

![Staging running Release 2](images/07-staging-release-2.png)

## 7e. Swap and rollback

### What moves in a swap

| Moves with the code | Stays with the slot |
|---|---|
| The deployed code (JAR) | The managed identity |
| Normal App Settings | App Settings marked **Deployment slot setting** ("sticky") |
| | Custom domains, scale settings |

Settings that must not follow the code, such as a staging-only database connection string, are marked **Deployment slot setting** so they stay in their slot. Here both slots use the same database, so nothing was marked sticky.

### Release: swap staging into production

Deployment slots → **Swap** → source `staging`, target `production` → **Start Swap**. App Service first warms up the staging slot, then switches the routing.

| | production | staging |
|---|---|---|
| **Before** | ![Before: production Release 2](images/07-before-swap-production-release-2.png) | ![Before: staging Release 3](images/07-before-swap-staging-release-3.png) |
| **After** | ![After: production Release 3](images/07-after-swap-production-release-3.png) | ![After: staging Release 2](images/07-after-swap-staging-release-2.png) |

After the swap, the previous release stays running and warm in the staging slot, so a **rollback is another swap**: seconds, with no rebuild or redeploy. A rollback by redeploying from GitHub would take 3 to 5 minutes (build, upload, restart).

## Incident: production down (503)

### Timeline

| Time (UTC) | Event |
|---|---|
| 15:11 | Production restarts. Startup fails while connecting to the database. Production returns **503** |
| 15:20 | 503 noticed while checking both slots. The portal still shows production as **Running** |
| ~15:25 | **Mitigation:** swap the healthy staging slot (Release 2) into production. Production back with **200** in about a minute |
| ~15:40 | Investigation on the failed build, now isolated in the staging slot. A restart does not fix it |
| ~15:55 | **Fix:** deploy a new build (Release 3) to staging. Staging healthy again |

### What the logs showed

```
HikariPool-1 - Starting...
Failed to load MSAL4J Java library for performing ActiveDirectoryManagedIdentity authentication.
HHH100046: Could not obtain connection to query JDBC database metadata
```

The SQL driver could not use the library that fetches the managed identity token, so the app could not connect to the database and never finished starting.

### What was ruled out

| Check | Result |
|---|---|
| Are all libraries inside the JAR? (`msal4j`, `azure-identity` and their dependencies) | ✅ All present |
| Does the same JAR load the library locally with managed identity login? | ✅ Loads and requests a token (fails only because a laptop has no managed identity) |
| Does production work with the same login method on a newer build? | ✅ Yes |
| Does a restart fix the failed build? | ❌ No, it fails every time |

### Status: root cause unknown

The SQL driver reports "Failed to load MSAL4J" for any class-loading failure inside the authentication library and drops the original exception, so the logs had no `Caused by:` line. The failure was tied to that one build: the same code built again works.

**How it would be caught next time:**
- **Health check** ([step 9](09-monitoring.md#9a-health-check)) would mark the instance unhealthy and restart or replace it automatically.
- **Application Insights** ([step 9](09-monitoring.md#9b-application-insights)) records full exception details, including the inner cause.

**Update from step 9:** a second, self-healing startup failure happened after a later deploy, and the Application map showed managed identity token requests taking about 9 seconds. A slow or failing token request at startup is now the leading hypothesis. See [A clue: slow managed identity tokens](09-monitoring.md#a-clue-slow-managed-identity-tokens).

### Lessons

1. **"Running" in the portal is not "healthy".** The portal shows whether the site is started, not whether the app answers requests, just like a Kubernetes pod in `Running` state with a hung process. Health checks close this gap.
2. **Mitigate first, then investigate.** The swap restored service in a minute. The investigation then happened on the isolated slot without users being affected.
3. **Slots are a rollback tool, not only a release tool.** Having a known-good release warm in another slot turned an outage into a one-minute fix.

## 7f. Clean up

Basic B1 supports neither slots nor rule-based autoscale, so the order matters:

1. Plan → **Scale out** → **Manual**, 1 instance (turns autoscale off, see [step 10](10-scaling.md))
2. Web App → **Deployment slots** → delete `staging`
3. Plan → **Scale up** → **Basic B1**

![Scale down to B1](images/07-scale-down-b1.png)

The workflow was changed back to `slot-name: 'Production'`, because deploying to a deleted slot would fail. The comment in the workflow explains how to switch back to staging on a Premium plan.

The database user `[sallam-taskmanager-app/slots/staging]` is left behind with no identity behind it. It can be removed with `DROP USER [sallam-taskmanager-app/slots/staging];`.
