# Step 3: Web App

## Concept

The web app is the application itself. It runs on the plan from step 2 and costs nothing extra. Creating it means choosing:

| Setting | Meaning in DevOps terms |
|---|---|
| Publish: **Code** | We upload a build artifact (a JAR) and Azure provides the runtime. The alternative, **Container**, runs your own Docker image |
| Runtime stack: **Java 21** | The base environment Azure runs the code on, like a base image |
| Web server stack: **Java SE** | The JAR contains its own web server (embedded Tomcat), so Azure runs it with `java -jar` |
| Plan | Which compute the app runs on |

Every web app gets its own URL on `azurewebsites.net` with HTTPS, without any DNS setup.

## Settings

Portal → **App Services** → **+ Create** → **Web App**

**Basics**

| Field | Value | Why |
|---|---|---|
| Resource Group | `sallam-RG` | |
| Name | `sallam-taskmanager-app` | Must be unique across Azure |
| Secure unique default hostname | Enabled | Adds a random suffix to the URL so it can't be guessed |
| Publish | Code | We deploy a JAR, not an image |
| Runtime stack | Java 21 | Same version as local development |
| Java web server stack | Java SE (Embedded Web Server) | Spring Boot's JAR includes Tomcat |
| Operating System | Linux | Must match the plan |
| Region | East US | Must match the plan |
| Linux Plan | `sallam-taskmanager-ASP` | The existing plan from step 2. Not a new one |

**Other tabs**

| Tab | Setting | Why |
|---|---|---|
| Database | None | Added on its own in a later phase |
| Deployment | Continuous deployment disabled | Set up separately from Deployment Center in step 4 |
| Networking | Public access on | |
| Monitoring + secure | Application Insights off | Added on its own in a later phase |
| Tags | `project: task manager` | |

## Review

The review page summarized the choices above and showed one more setting: **Basic authentication: Disabled**.

### Basic authentication: Disabled

This blocks deployments that use a username and password: FTP and the older "publish profile" with a stored password.

This is the secure default. Deployments use an **identity** instead (OIDC from GitHub Actions, set up in step 4), much like disabling password SSH and allowing key-based login only.

### Security defaults in the configuration

Web App → **Settings** → **Configuration** → **General settings** shows the defaults the web app was created with:

![Platform settings](images/03-webapp-config-platform.png)

| Setting | Value | Meaning |
|---|---|---|
| SCM / FTP Basic Auth Publishing Credentials | Off | No password-based deployment (see above) |
| FTP state | FTPS only | If FTP were used, only encrypted FTPS would be allowed |
| Always on | On | Keeps the app loaded even with no traffic, so the first request after a quiet period is not slow. Not available on Free |

![HTTPS and TLS settings](images/03-webapp-config-tls.png)

| Setting | Value | Meaning |
|---|---|---|
| HTTPS only | On | HTTP requests are redirected to HTTPS |
| Minimum inbound TLS version | 1.2 | Older, weaker TLS versions are refused |

## Result

The portal runs the creation as an ARM deployment:

![Deployment complete](images/03-webapp-deployment-complete.png)

![Web App overview](images/03-webapp-overview.png)

Before any code is deployed, the default domain shows the Azure placeholder page:

![Default page before deployment](images/03-webapp-default-page.png)
