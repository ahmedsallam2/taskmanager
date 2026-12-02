# Step 5: Database

## Goal

Move the tasks out of the app's memory into a managed database, so the app becomes **stateless**: data survives restarts and deploys, and every instance sees the same data when the app scales out.

This step has three parts:

1. **5a.** Create the Azure SQL database ✅
2. **5b.** Change the app to use the database instead of memory
3. **5c.** Connect the web app to the database with App Settings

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

> ⚠️ "Allow Azure services" allows connections from **any** Azure resource, including other customers'. Only the login protects the server. Fine for learning; replaced with a private endpoint in the networking step.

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
