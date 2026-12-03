# Step 9: Monitoring with Health check and Application Insights

## Goal

The incident in [step 7](07-deployment-slots.md#incident-production-down-503) showed two gaps:

1. **Nobody noticed the outage.** The portal showed production as **Running** while it answered 503.
2. **The logs had no root cause.** The SQL driver dropped the original exception.

This step closes both:

| Tool | Question it answers | DevOps analogy |
|---|---|---|
| **Health check** | Is the app alive? | Kubernetes liveness probe |
| **Application Insights** | What exactly is the app doing? | APM such as Datadog, New Relic or OpenTelemetry |

## 9a. Health check

### Concept

App Service calls a path on every instance about once a minute. If an instance stops answering with 200:

- With **two or more instances**, it is removed from the load balancer within minutes, so users stop reaching it.
- With **one instance** (this project), it cannot be removed, but after an hour of failed pings it is replaced.
- The **Instances** page and the `HealthCheckStatus` metric show the state, so alerts can be set on it.

### App change (Release 6)

A `/health` endpoint that returns `{"status":"UP"}`:

```java
@GetMapping("/health")
public Map<String, String> health() {
    return Map.of("status", "UP");
}
```

**It deliberately does not query the database.** The free Azure SQL database pauses when idle and has a monthly compute allowance. A health check that queried it every minute would keep it awake permanently and use up the free allowance within days, after which the database pauses until the next month. This is a **liveness** check ("is the process up?"), not a **readiness** check ("can it reach everything it depends on?").

Release 6 also fixed the known gap from [step 8](08-authentication.md#known-gap): the page now reloads on 403 as well as 401 when the sign-in session expires.

### Configuration

Web App → **Monitoring** → **Health check**

| Field | Value |
|---|---|
| Health check | Enabled |
| Path | `/health` |
| Load balancing threshold | 10 minutes (default) |

![Health check enabled](images/09-health-check-enabled.png)

App Service sends health probes from inside the platform, so **Easy Auth does not block them** even though every outside request needs a sign-in. No exclusion was needed.

### Result

Web App → **Settings** → **Instances**:

![Instance healthy](images/09-instance-healthy.png)

### Second startup failure

Right after the Release 6 deploy, the instance failed to start:

![Container startup failure](images/09-container-startup-failure.png)

| Time (UTC) | Event |
|---|---|
| 20:07:12 | Release 6 deploy finished |
| 20:07:23 | `ContainerStartupFailure`: the container did not complete startup |
| a few minutes later | App Service retried on its own and the instance came back as **Started** |

App Service healed itself this time. It is the **second** startup failure in the project, after the [step 7 incident](07-deployment-slots.md#incident-production-down-503), which points to an intermittent problem at startup rather than one bad build. See [the clue found in the Application map](#a-clue-slow-managed-identity-tokens).

## 9b. Application Insights

### Concept

Application Insights records every request, every call the app makes to other services (dependencies), every exception with its full stack trace, and the app's logs. For Java on App Service it needs **no code change**: App Service attaches a Java agent to the app at startup.

It stores its data in a **Log Analytics workspace**: the workspace is the storage, Application Insights is the view on top. This is the same split as the plan and the web app, or the SQL server and the database.

### Configuration

Web App → **Monitoring** → **Application Insights** → **Turn on Application Insights**

| Field | Value | Why |
|---|---|---|
| Application Insights | Create new resource: `sallam-taskmanager-ai` | |
| Location | East US | Same region as the app |
| Log Analytics workspace | New default workspace | Where the data is stored |
| Instrument your application | **Java** | Attaches the Java agent |
| `applicationinsights.json` | Empty | The agent's defaults are enough. It accepts settings such as sampling or the role name |

![Enable Application Insights](images/09-app-insights-enable.png)

![Java instrumentation](images/09-app-insights-java.png)

Turning it on adds App Settings with the connection string and restarts the app.

### Cost control: daily cap

The first **5 GB per month** of data are free, but that allowance is per billing account, so it is **shared by everyone on this subscription**. A daily cap stops data collection for the rest of the day once reached:

`sallam-taskmanager-ai` → **Usage and estimated costs** → **Daily cap** → **0.1 GB/day**

![Daily cap](images/09-app-insights-daily-cap.png)

## Reading the data

### The four golden signals

Google's SRE book names four numbers to watch for any service. Every problem shows up in at least one:

| Signal | Question | Where |
|---|---|---|
| **Traffic** | Is anyone using it? | Request rate |
| **Errors** | Is anything failing? | Request and dependency failure rate, exceptions |
| **Latency** | Is it fast? | Request and dependency duration |
| **Saturation** | Is it running out of resources? | CPU, memory |

### Live metrics

`sallam-taskmanager-ai` → **Investigate** → **Live metrics**: the last 60 seconds, second by second.

![Live metrics with traffic](images/09-live-metrics-with-traffic.png)

| Chart | Value | Meaning |
|---|---|---|
| Request rate | Peaks up to 1/s | Each peak is a user action: open the page, add, tick or delete a task |
| Request duration | 200–450 ms | These requests query the database. The health check alone answers in about 20 ms |
| Request failure rate | 0 | No failed requests |
| Dependency call rate | Up to 3/s | One user action makes several SQL queries (read the task, update it, reload the list) |
| Dependency call duration | **30–45 ms per query** | The database is in **Central US** and the app in **East US** ([step 5](05-database.md#note-on-region)). In the same region this would be a few milliseconds |
| Dependency failure rate | 0 | Every query succeeded, so the managed identity login works |
| Committed memory | ~240 MB | Of 1.75 GB on B1: plenty of room |
| CPU total | ~0% | Why the CPU autoscale rule in [step 10](10-scaling.md) never scaled out |
| Exception rate | 0 | No exceptions |

The **Sample telemetry** panel repeats one log line:

```
Azure Identity => Managed Identity environment: Managed Identity
```

This is the managed identity from [step 6](06-managed-identity.md) at work: each time the app opens a new database connection, it asks Azure for a token instead of sending a password.

**Golden signals summary:** traffic present, zero errors, latency acceptable but inflated by the cross-region database, resources mostly idle.

### Application map

`sallam-taskmanager-ai` → **Investigate** → **Application map**: everything the project built, in one picture.

![Application map](images/09-application-map.png)

| Element | Value | Meaning |
|---|---|---|
| Center node | 1 instance, green ring | The web app on its single B1 instance. Green: no failed requests |
| Arrow to `sallam-taskmanager-sql` | 38 calls, 37.9 ms average | SQL queries in the last hour, with the cross-region latency |
| Arrow to `169.254.129.6:8081` | 2 calls, **8.8 s average** | The App Service managed identity endpoint, which issues the token used to log in to SQL |

### A clue: slow managed identity tokens

Getting a managed identity token took about **9 seconds** per call. It normally takes well under a second. Tokens are cached, so this costs nothing during normal use (2 calls in an hour), but every startup has to fetch one before it can reach the database.

**Hypothesis, not yet proven:** at startup the token request sometimes takes even longer or fails, the first database connection fails, and the app does not finish starting. That matches both startup failures:

| When | Symptom |
|---|---|
| [Step 7](07-deployment-slots.md#incident-production-down-503) | `Failed to load MSAL4J ... ActiveDirectoryManagedIdentity` |
| Release 6 deploy | `ContainerStartupFailure`, recovered by itself |

**Next time it happens:** Application Insights → **Failures** → **Exceptions** shows the full exception with its inner cause, which the step 7 logs did not have.

## Lessons

1. **Liveness checks must be cheap.** A health check that touches the database can cost money, wake paused resources and fail for reasons that have nothing to do with the app.
2. **Monitoring finds what you were not looking for.** The Application map exposed slow token requests, a possible lead on an incident that the logs could not explain.
3. **Monitoring data costs money.** Set a daily cap, especially on a shared subscription.
