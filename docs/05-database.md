# Step 5: Database

## Goal

Move the tasks out of the app's memory into a managed database, so the app becomes **stateless**: data survives restarts and deploys, and every instance sees the same data when the app scales out.

This step has three parts:

1. **5a.** Create the Azure SQL database ✅
2. **5b.** Change the app to use the database instead of memory ✅
3. **5c.** Connect the web app to the database with App Settings ✅

## 5a. Azure SQL Database

### Concept

**Azure SQL Database** is a fully managed SQL Server (PaaS): Azure handles patching, backups and high availability.

Like App Service, it is split into two resources:

| | SQL Server (logical) | SQL Database |
|---|---|---|
| What it is | The endpoint: DNS name, logins, firewall | The database that holds the data |
| DevOps analogy | The front door and auth in front of the data | The storage and compute |
| Billed? | No | Yes |

We use the **free offer**: one General Purpose serverless database per month for the life of the subscription, within fixed limits (100,000 vCore seconds and 32 GB). When the limit is reached, the database **auto-pauses** until the next month instead of billing.

### Settings

Portal → **SQL databases** → **+ Create** → **Apply offer**

**Basics**

| Field | Value | Why |
|---|---|---|
| Resource group | `sallam-RG` | |
| Database name | `taskmanager-db` | |
| Server | `sallam-taskmanager-sql` (new) | Must be unique across Azure |
| Authentication | SQL and Microsoft Entra authentication | Start with a SQL login and password, then switch to Managed Identity in step 6 |
| Server admin login | `sqladmin` | Password kept outside the repo |
| Compute + storage | General Purpose, Serverless, Gen5, 2 vCores, 32 GB | Set by the free offer |
| Behavior when free limit reached | Auto-pause until next month | No charges. This choice cannot be changed later |
| Backup storage redundancy | Locally-redundant | Cheapest, enough for learning |

**Networking**

| Field | Value | Why |
|---|---|---|
| Connectivity | Public endpoint | |
| Allow Azure services and resources to access this server | Yes | Lets the web app reach the database |

> ⚠️ "Allow Azure services" allows connections from **any** Azure resource, including other customers'. Only the login protects the server. Fine for learning; in production the server would be closed to the internet and reached through a VNet and a private endpoint.

**Security**

| Field | Value | Why |
|---|---|---|
| Microsoft Defender for SQL | Not now | Billed separately, not needed |

### Review

The cost summary confirms the free offer: $0 compute, $0 storage, and overage billing disabled.

![Review page with free offer](images/05-sql-review.png)

### Result

The deployment created three resources: the logical server, the database, and the firewall rule `AllowAllWindowsAzureIps` (the "Allow Azure services" setting).

![SQL deployment complete](images/05-sql-deployment-complete.png)

### Note on region

The database is in **Central US** while the web app is in **East US**. With the free offer, the first free database in a subscription fixes the region for all free databases in it, and this subscription is shared. The effect is small for this project: a few milliseconds of extra latency per query and a negligible cross-region data transfer charge. In production, keep the app and database in the same region.

## 5b. App changes

### The contract with the platform

The app reads its database connection from three environment variables:

| Variable | Contains |
|---|---|
| `SPRING_DATASOURCE_URL` | JDBC URL of the database |
| `SPRING_DATASOURCE_USERNAME` | Login name |
| `SPRING_DATASOURCE_PASSWORD` | Password |

- **When they are set**, the app connects to that database (Azure SQL on Azure).
- **When they are not set**, the app starts an in-memory **H2** database. This is what runs on a developer machine and in the CI tests.

The same JAR runs everywhere and only the configuration changes. This is the **12-Factor App** rule "store config in the environment", the same idea that lets one Docker image run in dev and prod.

### What changed in the code

| Change | Why |
|---|---|
| Added `spring-boot-starter-data-jpa`, `mssql-jdbc` and `h2` to `pom.xml` | Database access, the Azure SQL driver, and the local in-memory database |
| `Task` became a JPA entity and `TaskRepository` was added | Tasks are rows in a `tasks` table instead of entries in a Java map |
| `spring.jpa.hibernate.ddl-auto=update` | The app creates the table on startup, so no SQL scripts are needed |
| `spring.datasource.hikari.connection-timeout=90000` | The free database pauses when idle and takes up to a minute to resume. The app waits instead of failing the first request |
| `/api/info` returns `database` | Shows which database the app is connected to. The page footer displays it |

### Deployed through CI/CD

A single `git push` to `main` built and deployed the change, without opening the portal:

![Workflow runs](images/05-actions-runs-db-change.png)

![Run for the database change](images/05-actions-run-db-change.png)

With no App Settings yet, the app on Azure fell back to H2, as designed:

![App on Azure using H2](images/05-app-using-h2.png)

## 5c. App Settings

### Concept

**App Settings** are the web app's environment variables. App Service stores them encrypted and injects them into the app process at startup, like `env:` in a Kubernetes Deployment or `-e` in `docker run`.

- Changing them **restarts the app** so it reads the new values.
- No code change and no redeploy: only configuration changes.

The **Connection strings** tab next to it adds a type prefix to the variable name (for example `SQLAZURECONNSTR_`), which Spring does not read. App settings pass the name through unchanged.

### Settings

Web App → **Settings** → **Environment variables** → **App settings**

| Name | Value |
|---|---|
| `SPRING_DATASOURCE_URL` | `jdbc:sqlserver://sallam-taskmanager-sql.database.windows.net:1433;database=taskmanager-db;encrypt=true;trustServerCertificate=false;hostNameInCertificate=*.database.windows.net;loginTimeout=60` |
| `SPRING_DATASOURCE_USERNAME` | `sqladmin` |
| `SPRING_DATASOURCE_PASSWORD` | The SQL admin password (not stored in the repo) |

Parts of the URL:

| Part | Meaning |
|---|---|
| `sallam-taskmanager-sql.database.windows.net:1433` | Server DNS name and SQL Server port |
| `database=taskmanager-db` | Database name |
| `encrypt=true;trustServerCertificate=false` | TLS, with the server certificate validated |
| `loginTimeout=60` | Gives a paused free database time to resume |

![App settings](images/05-app-settings.png)

### Result

Before and after adding the settings:

| Before | After |
|---|---|
| ![Before: H2](images/05-app-h2-before-settings.png) | ![After: Microsoft SQL Server](images/05-app-using-sql-server.png) |
| Footer shows **H2**. Tasks live in memory | Footer shows **Microsoft SQL Server**. Tasks live in Azure SQL |

The tasks created before the change disappeared. They were in memory, and applying the settings restarted the app. From now on, restarts, deploys and scale-out keep the data: the app is **stateless**.

### Security problem left to solve

The database password sits in the App Settings. Anyone with access to the web app can click **Show value** and read it, and rotating it means updating every place it is stored. Step 6 removes the password completely with a **managed identity**.
