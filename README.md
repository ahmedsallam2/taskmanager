# Task Manager on Azure App Service

A hands-on project for learning **Azure App Service** end to end. A small Java (Spring Boot) task manager app is deployed to App Service, then extended step by step to cover the platform's main features: CI/CD, a managed database, passwordless access with managed identity, deployment slots, authentication, monitoring, autoscaling, and networking.

Each step is documented in [`docs/`](docs/) with the concept, the exact Azure Portal settings, and screenshots.

**Live app:** https://sallam-taskmanager-app-dcfdbsfpb8ghchgv.eastus-01.azurewebsites.net

## Architecture

Current state:

```mermaid
flowchart LR
    dev[Developer<br/>VS Code] -- git push --> gh[GitHub repo]
    gh -- GitHub Actions<br/>OIDC, no passwords --> app
    user[Browser] -- "HTTPS, sign-in with<br/>GBG account (Easy Auth)" --> app
    subgraph rg[Resource Group: sallam-RG]
        subgraph plan[App Service Plan: sallam-taskmanager-ASP<br/>Linux, Basic B1, East US]
            app[Web App: sallam-taskmanager-app<br/>Java 21, Java SE<br/>Health check: /health]
        end
        subgraph sqlsrv[SQL Server: sallam-taskmanager-sql<br/>Central US]
            db[(taskmanager-db<br/>free offer)]
        end
        ai[Application Insights:<br/>sallam-taskmanager-ai]
    end
    app -- "Managed Identity<br/>no password" --> db
    app -- telemetry --> ai
```

During steps 7 and 10 the plan ran on Premium v3 P0v3 with a **staging slot** (releases promoted by swap) and **autoscale**. Both were removed when the plan went back to Basic B1, which supports neither.

## Azure resources

| Resource | Name | Notes |
|---|---|---|
| Resource Group | `sallam-RG` | East US |
| App Service Plan | `sallam-taskmanager-ASP` | Linux, Basic B1 (1 core, 1.75 GB RAM). Temporarily Premium v3 P0v3 for steps 7 and 10 |
| Web App | `sallam-taskmanager-app` | Java 21, Java SE (embedded Tomcat) |
| Managed Identity (user-assigned) | Created by Deployment Center | Used by GitHub Actions to deploy (OIDC) |
| Managed Identity (system-assigned) | On `sallam-taskmanager-app` | Used by the app to log in to Azure SQL |
| App registration | `sallam-taskmanager-auth` | Microsoft Entra ID. Used by Easy Auth for sign-in (single tenant) |
| SQL Server (logical) | `sallam-taskmanager-sql` | Central US. Microsoft Entra authentication only (no SQL passwords) |
| SQL Database | `taskmanager-db` | Free offer, General Purpose serverless, auto-pause at limit |
| Application Insights | `sallam-taskmanager-ai` | East US. Java agent, daily cap 0.1 GB |
| Log Analytics workspace | Default workspace (East US) | Storage behind Application Insights |

All resources are tagged `project: task manager`.

## Roadmap

| # | Phase | Azure concepts | Status |
|---|---|---|---|
| 1 | [Resource Group](docs/01-resource-group.md) | Resource groups, tags, naming conventions | ✅ Done |
| 2 | [App Service Plan](docs/02-app-service-plan.md) | Plans vs apps, pricing tiers | ✅ Done |
| 3 | [Web App](docs/03-web-app.md) | Runtime stacks, default domain, basic auth | ✅ Done |
| 4 | [CI/CD from GitHub](docs/04-cicd-github.md) | Deployment Center, GitHub Actions, OIDC identity | ✅ Done |
| 5 | [Database](docs/05-database.md) | Azure SQL free offer, connection strings, app settings | ✅ Done |
| 6 | [Passwordless database access](docs/06-managed-identity.md) | Managed Identity, control vs data plane, least privilege | ✅ Done |
| 7 | [Zero-downtime releases](docs/07-deployment-slots.md) | Scale up, deployment slots, swap, rollback, incident response | ✅ Done |
| 8 | [Sign-in](docs/08-authentication.md) | Easy Auth with Microsoft Entra ID, single tenant | ✅ Done |
| 9 | [Monitoring](docs/09-monitoring.md) | Health check, Application Insights, golden signals | ✅ Done |
| 10 | [Scaling](docs/10-scaling.md) | Scale out, load balancing, rule-based autoscale | ✅ Done (with step 7, while on Premium) |
| 11 | Background jobs | WebJobs | ⬜ |
| 12 | Networking (optional) | VNet integration, private endpoints | ⬜ |
| 13 | Secrets (optional) | Key Vault references, for secrets an identity can't replace | ⬜ |

## The application

A REST API for tasks plus a small web frontend, packaged as a single JAR.

| Path | What it is |
|---|---|
| `/` | Web frontend (served from `src/main/resources/static`) |
| `/api/tasks` | REST API: `GET`, `POST`, `PUT /{id}`, `DELETE /{id}` |
| `/api/info` | Returns the release number, the App Service instance ID that served the request, the connected database, and the signed-in user |
| `/health` | Health check endpoint. Returns `{"status":"UP"}` without querying the database |

**What the app needs from the platform**

| Need | Value |
|---|---|
| Build artifact | `target/taskmanager-0.0.1-SNAPSHOT.jar` (built with `mvn package`) |
| Runtime | Java 21, Java SE |
| Port | Listens on 8080 locally; App Service routes traffic to it automatically |
| Logs | Written to stdout, visible in App Service **Log stream** |
| State | Stored in Azure SQL, so the app is stateless and scales out to any number of instances |
| Release number | `app.release` in `application.properties`, shown in `/api/info` and the page footer |
| Sign-in | Done by Easy Auth in front of the app. The app reads the user from `X-MS-CLIENT-PRINCIPAL-NAME` and allows request headers up to 64 KB |
| Health | App Service calls `/health` every minute. Telemetry goes to Application Insights through the Java agent, with no code change |
| Configuration | `SPRING_DATASOURCE_URL` from App Settings, with `authentication=ActiveDirectoryManagedIdentity`. Without it the app uses an in-memory H2 database |
| Identity | System-assigned managed identity, mapped to a database user with read, write and DDL roles |

### Run locally

Requires JDK 21 and Maven.

```bash
mvn spring-boot:run
```

Then open http://localhost:8080. Locally the app uses an in-memory H2 database, so no database setup is needed.

## Tech stack

- Java 21, Spring Boot 4, Spring Data JPA, Maven
- Azure SQL Database (H2 locally)
- Plain HTML, CSS and JavaScript (no build step)
- Azure App Service (Linux), GitHub, GitHub Actions
