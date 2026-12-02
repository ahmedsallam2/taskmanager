# Step 6: Passwordless database access with Managed Identity

## Goal

Remove the database password. After step 5 the password sat in the App Settings, where anyone with access to the web app could read it, and rotating it meant updating every place it was stored. Here the web app logs in to Azure SQL with its own identity and no secret exists anywhere.

The step has five parts:

1. **App change:** add the library the SQL driver needs to use an identity ✅
2. **6a.** Turn on the web app's managed identity ✅
3. **6b.** Create a database user for that identity and grant it permissions ✅
4. **6c.** Switch the App Settings to identity login and delete the password ✅
5. **6d.** Disable SQL passwords on the server completely ✅

## Concept

A **managed identity** is an identity in **Microsoft Entra ID** that Azure creates for a resource. The app asks Azure for a token when it needs one; there is no secret to store or rotate. It is the Azure equivalent of an **IAM role on an EC2 instance** or a **Kubernetes service account**.

| | System-assigned | User-assigned |
|---|---|---|
| Created | Together with the resource | As a separate resource |
| Lifecycle | Deleted with the resource | Survives the resource |
| Shared? | No, one resource only | Yes, several resources can use it |
| Used in this project | **Web app → database** (this step) | GitHub Actions → web app deploys (step 4) |

### Two layers of permissions

Azure separates permissions into two planes. The identity needs data-plane access, which is granted inside the database, not in the portal's Access control (IAM) page.

| | Control plane | Data plane |
|---|---|---|
| Controls | The resource itself: create, delete, configure | The data inside: read and write rows |
| Managed with | Azure RBAC (Access control / IAM) | The service's own permissions (SQL users and roles here) |
| Example | Delete the SQL server in the portal | `SELECT` from the `tasks` table |

### How the login works

```mermaid
sequenceDiagram
    participant App as Web App (Java)
    participant IdEp as App Service identity endpoint
    participant Entra as Microsoft Entra ID
    participant SQL as Azure SQL
    App->>IdEp: request token for Azure SQL
    IdEp->>Entra: get token for the web app's identity
    Entra-->>App: short-lived access token
    App->>SQL: connect with the token (no password)
    SQL->>Entra: validate token
    SQL-->>App: logged in as user [sallam-taskmanager-app]
```

## App change

One dependency in `pom.xml`, no code changes:

```xml
<dependency>
    <groupId>com.azure</groupId>
    <artifactId>azure-identity</artifactId>
    <version>1.16.2</version>
    <scope>runtime</scope>
</dependency>
```

The SQL driver uses it to fetch the token when the database URL contains `authentication=ActiveDirectoryManagedIdentity`. Until that URL changes, the app keeps using the password, so this change was deployed first with no effect on the running app.

## 6a. Turn on the identity

Web App → **Settings** → **Identity** → **System assigned** → Status **On** → **Save**

![System-assigned identity on](images/06-webapp-identity-on.png)

## 6b. Database user for the identity

SQL database `taskmanager-db` → **Query editor** → sign in with **Microsoft Entra authentication** (as the server's Entra admin):

```sql
CREATE USER [sallam-taskmanager-app] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader ADD MEMBER [sallam-taskmanager-app];
ALTER ROLE db_datawriter ADD MEMBER [sallam-taskmanager-app];
ALTER ROLE db_ddladmin ADD MEMBER [sallam-taskmanager-app];
```

| Statement | Meaning |
|---|---|
| `CREATE USER ... FROM EXTERNAL PROVIDER` | A database user for the Entra identity with this name. No password: Entra verifies who it is |
| `db_datareader` | Read all tables |
| `db_datawriter` | Insert, update, delete |
| `db_ddladmin` | Create and alter tables. Needed because the app creates its table on startup |

The user is **not** an admin: it cannot drop the database or create other users (least privilege). In production, `db_ddladmin` is usually removed and tables are created by migration scripts in the pipeline.

![CREATE USER succeeded](images/06-sql-create-user.png)

The same editor shows the rows the app wrote:

![SELECT from tasks](images/06-sql-select-tasks.png)

## 6c. Switch the App Settings

Web App → **Settings** → **Environment variables** → **App settings**

| Setting | Change |
|---|---|
| `SPRING_DATASOURCE_URL` | Append `;authentication=ActiveDirectoryManagedIdentity` |
| `SPRING_DATASOURCE_USERNAME` | **Deleted.** With managed identity login, the driver reads a username as the client ID of a user-assigned identity, so leaving it breaks the login |
| `SPRING_DATASOURCE_PASSWORD` | **Deleted** |

Final URL:

```
jdbc:sqlserver://sallam-taskmanager-sql.database.windows.net:1433;database=taskmanager-db;encrypt=true;trustServerCertificate=false;hostNameInCertificate=*.database.windows.net;loginTimeout=60;authentication=ActiveDirectoryManagedIdentity
```

Only one setting is left, and it contains no secret:

![App settings with the URL only](images/06-app-settings-url-only.png)

**Rollback plan:** add the username and password back and remove the `authentication` part of the URL. Each part of this step was done separately so every change had a simple rollback.

## Result

The app reads the existing tasks and saves new ones, connected to Microsoft SQL Server with no password:

![App working with managed identity](images/06-app-working-with-identity.png)

| Before (step 5) | After (step 6) |
|---|---|
| Password stored in App Settings | No password anywhere |
| Readable by anyone with access to the web app | Nothing to read |
| Manual rotation in every place it is stored | Short-lived tokens, renewed automatically |
| Logs in as `sqladmin`, admin of the whole server | Logs in as a user with read, write and DDL on one database only |
| SQL passwords accepted by the server | Only Microsoft Entra logins accepted (after 6d) |

## 6d. Microsoft Entra authentication only

### Why

After 6c the app no longer used a password, but the `sqladmin` SQL login still worked on the server. Anyone who knew the password could connect, and the firewall allows all Azure traffic.

Setting the server to **Microsoft Entra authentication only** disables SQL logins completely. Every login then goes through Entra ID, either as a managed identity or as a user account with MFA, conditional access and sign-in logs. It is the database equivalent of `PasswordAuthentication no` in `sshd_config`.

| Login method | Before | After |
|---|---|---|
| SQL authentication (`sqladmin` + password) | Allowed | **Refused** |
| Microsoft Entra (managed identity, user accounts) | Allowed | Allowed |

### Settings

SQL **server** `sallam-taskmanager-sql` → **Settings** → **Microsoft Entra ID**

| Field | Value | Why |
|---|---|---|
| Microsoft Entra admin | Unchanged (the developer's account) | The only way left to administer the server. Removing it would lock everyone out of admin tasks |
| Support only Microsoft Entra authentication for this server | ✅ Checked | Disables SQL logins |

![Entra-only authentication enabled](images/06-sql-entra-only.png)

**Rollback:** uncheck the box and save. SQL logins work again.

### Tests

| Test | Expected | Result |
|---|---|---|
| App reads and writes tasks | Works, since it logs in with its managed identity | ✅ New task saved |
| `sqladmin` logs in from the Query editor (**negative test**) | Refused | ✅ Refused |

A negative test checks that what was locked is actually locked:

![SQL login refused](images/06-sql-login-refused.png)

The `sqladmin` password is now useless, even if it leaks.

## About Key Vault

The original roadmap paired this step with **Key Vault references**: keeping the password in Key Vault and pointing the App Setting at it. Removing the secret entirely is better than storing it safely, so Key Vault was not needed here. It stays an option for secrets that cannot be replaced by an identity, such as third-party API keys.
