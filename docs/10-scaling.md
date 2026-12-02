# Step 10: Scale out and autoscale

> Done right after [step 7](07-deployment-slots.md), while the plan was still on Premium v3 P0v3, so the plan was scaled up only once. Rule-based autoscale needs Standard or higher.

## Goal

[Step 7](07-deployment-slots.md) scaled **up** (a bigger server). This step scales **out** (more servers), first by hand and then automatically based on load.

```mermaid
flowchart LR
    user[Browser] --> lb[App Service<br/>load balancer]
    lb --> i1[instance 1]
    lb --> i2[instance 2]
    i1 --> sql[(Azure SQL)]
    i2 --> sql
```

App Service has a built-in load balancer. Adding instances is enough: requests are spread across them with no extra setup. Because the app has been **stateless** since [step 5](05-database.md), every instance sees the same data.

Scaling is set on the **plan**, not the web app, so every app and slot on the plan runs on every instance.

## Three ways to scale out

| | Manual | Automatic | Rules Based |
|---|---|---|---|
| Who decides | You | Azure | Rules you write |
| Based on | A fixed count | HTTP traffic | Any metric (CPU, memory, queue length) or a schedule |
| Control | Full | Little | Full |
| Tiers | Basic and up | Premium only | Standard and up |
| DevOps analogy | `kubectl scale --replicas=2` | Serverless | Kubernetes HPA, AWS Auto Scaling Group |

This step used **Manual** to see load balancing, then **Rules Based**, the model used across clouds and orchestrators.

## 10a. Manual scale out

Plan → **Scale out (App Service plan)** → **Manual** → Instance count **2**

![Manual scale out to 2](images/10-manual-scale-out-2.png)

Two browser windows on the same URL were served by different instances, with the same tasks in both:

| Instance `0c7edb2d` | Instance `e2c5f3b0` |
|---|---|
| ![Instance 1](images/10-instance-1.png) | ![Instance 2](images/10-instance-2.png) |

20 requests without cookies were split 13 / 7 between the two instances.

**ARR affinity:** by default App Service sets a cookie that pins a browser to one instance (session affinity, like `sessionAffinity: ClientIP` in a Kubernetes Service). Refreshing the same window keeps hitting the same instance, so a new incognito window was needed to reach the other one.

## 10b. Rule-based autoscale

### Concepts

| Term | Meaning |
|---|---|
| Minimum / Maximum | Fewest and most instances. **Maximum is the cost ceiling** |
| Threshold | The metric value that triggers the rule |
| Duration | How long the metric must stay past the threshold, so a one-second spike does not add an instance |
| Cooldown | Wait time after a scale action before the next one, so the new instance can start and take load |

**Scale out fast, scale in slowly.** If both directions react equally fast, the instance count keeps going up and down (**flapping**). Scale-in rules use a longer duration.

Every scale-out rule needs a matching scale-in rule. Without one, the plan grows to the maximum and stays there.

### First attempt: memory rules

The app is light, so CPU stays near zero and a CPU rule would never fire. Memory was used to see a scale-out happen:

| Rule | Condition | Action |
|---|---|---|
| Scale out | Memory > **20%** for 5 min | +1 instance, cooldown 5 min |
| Scale in | Memory < **10%** for 10 min | −1 instance, cooldown 5 min |

Limits: minimum 1, maximum 2, default 1.

Plan → **Scale out** → **Rules Based** → **Manage rules based scaling** → **Custom autoscale**

![Scale-out rule on memory](images/10-autoscale-rule-scale-out.png)

![Scale-in rule on memory](images/10-autoscale-rule-scale-in.png)

#### Gotcha: two save buttons

After 17 minutes the app was still on one instance, both in the portal and when counting instances from outside:

![Still one instance](images/10-instances-one.png)

Each rule panel has an **Update** button that only saves the rule into the page. The **Save** button at the top of the Autoscale setting page sends the configuration to Azure, and it had not been clicked. After **Save**, the second instance started within minutes, in a different availability zone (`eastus-az1` and `eastus-az3`):

![Autoscale scaled out to two instances](images/10-autoscale-two-instances.png)

Counting instances from outside confirmed it: 20 requests split 9 / 11 between `0c7edb2d` and the new `37b82201`.

#### Why memory is a poor metric for Java

Memory sat at about **60%** with no traffic. The JVM reserves memory and rarely gives it back, so a memory scale-in rule (< 10%) would never fire and the plan would stay at the maximum, paying for an idle instance.

### Final rules: CPU

| Rule | Condition | Action |
|---|---|---|
| Scale out | CPU > **70%** for 5 min | +1 instance, cooldown 5 min |
| Scale in | CPU < **30%** for 10 min | −1 instance, cooldown 5 min |

![Scale-out rule on CPU](images/10-cpu-rule-scale-out.png)

![Scale-in rule on CPU](images/10-cpu-rule-scale-in.png)

CPU was around 5%, so the scale-in rule fired. A script counting the instances that answered requests every minute recorded:

| Time (local) | Instances answering |
|---|---|
| 20:14 | `0c7edb2d`, `37b82201` |
| 20:15 | `0c7edb2d` |
| 20:16 | `0c7edb2d` |

The scale-in came sooner than the 10-minute duration suggests because autoscale looks at the **last** 10 minutes of the metric, and CPU had already been below 30% before the rules were saved.

![Back to one instance](images/10-instances-after-scale-in.png)

## Clean up

Rule-based autoscale is not available on Basic, so before scaling the plan back down to B1 ([step 7f](07-deployment-slots.md#7f-clean-up)) the scale-out method was set back to **Manual** with 1 instance. The rules stay saved but inactive.

![Manual, 1 instance](images/10-manual-1-autoscale-off.png)

## Lessons

1. **Stateless apps scale out for free.** Three server moves in this project (scale up, scale out, scale down) never lost a task.
2. **Pick a metric that goes down when load goes down.** CPU does; JVM memory does not.
3. **Verify from outside.** The portal said the rules were configured; counting the instances that actually answered requests showed they were not saved.
4. **Maximum instances is the cost ceiling.** Every extra instance is another full P0v3.
